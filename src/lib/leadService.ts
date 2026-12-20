// Lead intake orchestration: validate -> dedupe -> score -> persist lead +
// consent -> route -> log activity. Shared by the public form and POST /leads.

import { z } from "zod";
import { prisma } from "./db";
import { scoreLead } from "./scoring";
import { routeLead } from "./routing";
import { getProduct } from "./products";
import { notifyOnNewLead } from "./notifications";
import { normalizeEmail, normalizePhone, isValidEmail, isValidPhone } from "./util";
import {
  DEFAULT_AGENCY_NAME,
  PRIVACY_POLICY_VERSION,
  TERMS_VERSION,
  TCPA_VERSION,
  buildConsentRecordText,
} from "./constants";

export const consentSchema = z.object({
  agencyName: z.string().min(1, "Agency name is required for one-to-one consent"),
  // Accepted for backwards compatibility but never stored: the server builds the
  // stored wording itself from the consent version (see serverConsentText).
  consentText: z.string().optional(),
  // Required: one-to-one consent to calls and email about this quote request.
  tcpaConsent: z.boolean().default(false),
  // Optional and separate: set only by the consumer's own SMS checkbox. Never
  // required, never inferred from tcpaConsent, defaults to no consent.
  smsConsent: z.boolean().default(false),
  emailConsent: z.boolean().default(false),
  phoneConsent: z.boolean().default(false),
  tcpaVersion: z.string().default(TCPA_VERSION),
  privacyPolicyVersion: z.string().default(PRIVACY_POLICY_VERSION),
  termsVersion: z.string().default(TERMS_VERSION),
  landingPageUrl: z.string().optional(),
  campaignSource: z.string().optional(),
});

export const leadInputSchema = z.object({
  productType: z.string().min(1).max(40),
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  email: z.string().min(3).max(254),
  phone: z.string().min(7).max(32),
  state: z.string().min(2).max(2),
  zip: z.string().max(10).optional(),
  // Public endpoint: cap the free-form details object so one request cannot
  // store an arbitrarily large blob.
  details: z
    .record(z.any())
    .default({})
    .refine((d) => Object.keys(d).length <= 50 && JSON.stringify(d).length <= 10_000, {
      message: "details is too large",
    }),
  campaignId: z.string().max(100).optional(),
  sourceId: z.string().max(100).optional(),
  consent: consentSchema,
});

export type LeadInput = z.infer<typeof leadInputSchema>;

/** True when the request carries the consent/policy versions this server currently shows. */
export function isCurrentConsentVersion(consent: z.infer<typeof consentSchema>): boolean {
  return (
    consent.tcpaVersion === TCPA_VERSION &&
    consent.privacyPolicyVersion === PRIVACY_POLICY_VERSION &&
    consent.termsVersion === TERMS_VERSION
  );
}

/**
 * The consent wording to store, built on the server from the consent version the
 * form showed. Returns null when the request names a version or an agency this
 * server has no wording for, so a tampered or stale request cannot store its own
 * text as the legal record.
 */
export function serverConsentText(
  consent: z.infer<typeof consentSchema>,
  allowedAgencyNames: readonly string[] = [DEFAULT_AGENCY_NAME],
): string | null {
  if (!allowedAgencyNames.includes(consent.agencyName)) return null;
  if (!isCurrentConsentVersion(consent)) return null;
  return buildConsentRecordText(consent.agencyName, consent.smsConsent === true);
}

export interface IntakeContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface IntakeResult {
  ok: boolean;
  leadId?: string;
  score?: number;
  temperature?: string;
  assignedAgentId?: string | null;
  routingReason?: string;
  duplicate?: boolean;
  errors?: string[];
}

export async function createLead(input: LeadInput, ctx: IntakeContext = {}): Promise<IntakeResult> {
  const errors: string[] = [];

  if (!getProduct(input.productType)) errors.push(`Unknown product type: ${input.productType}`);
  if (!isValidEmail(input.email)) errors.push("Invalid email address");
  if (!isValidPhone(input.phone)) errors.push("Invalid US phone number");
  // Only the call/email consent is a condition of submitting; SMS consent is never required.
  if (!input.consent.tcpaConsent) errors.push("Consent to be contacted by phone call and email is required");
  if (!isCurrentConsentVersion(input.consent)) {
    errors.push("The consent wording has changed. Please reload the page and submit again.");
  }
  if (errors.length) return { ok: false, errors };

  const email = normalizeEmail(input.email);
  const phone = normalizePhone(input.phone);

  // Duplicate detection: same email or phone for same product in last 30 days.
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000);
  const existing = await prisma.lead.findFirst({
    where: {
      productType: input.productType,
      createdAt: { gte: thirtyDaysAgo },
      OR: [{ email }, { phone }],
    },
    orderBy: { createdAt: "desc" },
  });
  const isDuplicate = Boolean(existing);

  // Determine states this platform can serve (union of active agencies).
  const agencies = await prisma.agency.findMany({ where: { status: "active" } });
  const servedStates = Array.from(
    new Set(
      agencies.flatMap((a) =>
        a.licenseStates.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean),
      ),
    ),
  );

  // The stored consent wording is built here from the version, never taken from
  // the request. The named agency must be the site's own or an active agency.
  const consentText = serverConsentText(input.consent, [
    DEFAULT_AGENCY_NAME,
    ...agencies.map((a) => a.name),
  ]);
  if (consentText === null) {
    return { ok: false, errors: ["The consent names an agency this site does not represent."] };
  }

  const scored = scoreLead({
    productType: input.productType,
    email,
    phone,
    state: input.state,
    zip: input.zip,
    details: input.details,
    servedStates,
    isDuplicate,
  });

  // Route before/independent of creation so we can store assignment atomically.
  const routing = await routeLead({ productType: input.productType, state: input.state });

  const lead = await prisma.lead.create({
    data: {
      productType: input.productType,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      email,
      phone,
      state: input.state.toUpperCase(),
      zip: input.zip,
      details: JSON.stringify(input.details ?? {}),
      leadScore: scored.score,
      scoreBreakdown: JSON.stringify(scored.breakdown),
      temperature: scored.temperature,
      leadStatus: "new",
      duplicateOf: existing?.id ?? null,
      assignedAgentId: routing.agentId,
      agencyId: routing.agencyId,
      campaignId: input.campaignId,
      sourceId: input.sourceId,
      consent: {
        create: {
          agencyName: input.consent.agencyName,
          agencyId: routing.agencyId,
          // Server-built wording for this version, never the text the browser sent.
          consentText,
          tcpaConsent: input.consent.tcpaConsent,
          smsConsent: input.consent.smsConsent === true,
          emailConsent: input.consent.emailConsent,
          phoneConsent: input.consent.phoneConsent,
          tcpaVersion: input.consent.tcpaVersion,
          privacyPolicyVersion: input.consent.privacyPolicyVersion,
          termsVersion: input.consent.termsVersion,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          landingPageUrl: input.consent.landingPageUrl,
          campaignSource: input.consent.campaignSource,
        },
      },
    },
  });

  // Activity trail.
  await prisma.activityLog.create({
    data: {
      leadId: lead.id,
      agentId: routing.agentId,
      type: "system",
      notes: `Lead created. Score ${scored.score} (${scored.temperature}). ${routing.reason}${
        isDuplicate ? " Flagged as possible duplicate." : ""
      }`,
    },
  });

  // Consumer confirmation + agent alert (suppression- and consent-aware).
  const assignedAgent = routing.agentId
    ? await prisma.agent.findUnique({ where: { id: routing.agentId }, select: { userId: true } })
    : null;
  await notifyOnNewLead({
    leadId: lead.id,
    firstName: lead.firstName,
    email: lead.email,
    phone: lead.phone,
    productType: lead.productType,
    agencyName: input.consent.agencyName,
    emailConsent: input.consent.emailConsent,
    smsConsent: input.consent.smsConsent === true,
    agentUserId: assignedAgent?.userId ?? null,
  });

  return {
    ok: true,
    leadId: lead.id,
    score: scored.score,
    temperature: scored.temperature,
    assignedAgentId: routing.agentId,
    routingReason: routing.reason,
    duplicate: isDuplicate,
  };
}
