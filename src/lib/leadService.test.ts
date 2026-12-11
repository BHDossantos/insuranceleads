import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_AGENCY_NAME,
  buildConsentRecordText,
  buildConsentText,
  buildSmsConsentText,
} from "./constants";

const db = vi.hoisted(() => ({
  leadCreate: vi.fn(async (args: any) => ({ id: "lead-1", ...args.data })),
  findFirst: vi.fn(async () => null),
}));
vi.mock("./db", () => ({
  prisma: {
    lead: { findFirst: db.findFirst, create: db.leadCreate },
    agency: { findMany: vi.fn(async () => [{ licenseStates: "MA,NH" }]) },
    agent: { findUnique: vi.fn(async () => null) },
    activityLog: { create: vi.fn(async () => ({})) },
  },
}));
vi.mock("./routing", () => ({
  routeLead: vi.fn(async () => ({ agentId: null, agencyId: null, reason: "test" })),
}));
const notify = vi.hoisted(() => vi.fn(async (_ctx: Record<string, unknown>) => [] as unknown[]));
vi.mock("./notifications", () => ({ notifyOnNewLead: notify }));

import { createLead, leadInputSchema } from "./leadService";

function input(consent: Record<string, unknown>) {
  return leadInputSchema.parse({
    productType: "auto",
    firstName: "Test",
    lastName: "Visitor",
    email: "visitor@example.test",
    phone: "6175550123",
    state: "MA",
    details: {},
    consent: { agencyName: DEFAULT_AGENCY_NAME, consentText: buildConsentText(DEFAULT_AGENCY_NAME), ...consent },
  });
}

beforeEach(() => {
  db.leadCreate.mockClear();
  notify.mockClear();
});

describe("consent wording", () => {
  it("names Thrust Insurance and keeps texts out of the required consent", () => {
    const text = buildConsentText(DEFAULT_AGENCY_NAME);
    expect(DEFAULT_AGENCY_NAME).toBe("Thrust Insurance");
    expect(text).toContain("Thrust Insurance");
    expect(text).toContain("phone call and email");
    expect(text).toContain("does not cover text messages");
    expect(text).not.toMatch(/Beacon/);
  });

  it("gives the SMS box the carrier-required disclosures", () => {
    const sms = buildSmsConsentText(DEFAULT_AGENCY_NAME);
    for (const phrase of [
      "Message frequency varies",
      "Msg & data rates may apply",
      "Reply STOP to opt out",
      "HELP for help",
      "Consent is not a condition of purchase",
    ]) {
      expect(sms).toContain(phrase);
    }
  });

  it("records the SMS disclosure only when the SMS box was ticked", () => {
    const sms = buildSmsConsentText(DEFAULT_AGENCY_NAME);
    expect(buildConsentRecordText(DEFAULT_AGENCY_NAME, false)).not.toContain(sms);
    expect(buildConsentRecordText(DEFAULT_AGENCY_NAME, true)).toContain(sms);
  });
});

describe("createLead consent handling", () => {
  it("rejects a lead without call/email consent, even if SMS was ticked", async () => {
    const result = await createLead(input({ tcpaConsent: false, smsConsent: true }));
    expect(result.ok).toBe(false);
    expect(result.errors?.join(" ")).toContain("phone call and email");
    expect(db.leadCreate).not.toHaveBeenCalled();
  });

  it("accepts a lead without SMS consent and stores SMS as not consented", async () => {
    const result = await createLead(
      input({ tcpaConsent: true, emailConsent: true, phoneConsent: true }),
    );
    expect(result.ok).toBe(true);
    const consent = db.leadCreate.mock.calls[0][0].data.consent.create;
    expect(consent.tcpaConsent).toBe(true);
    expect(consent.smsConsent).toBe(false);
    expect(notify.mock.calls[0][0]).toMatchObject({ smsConsent: false });
  });

  it("stores SMS consent only when the SMS box value says so", async () => {
    await createLead(
      input({
        tcpaConsent: true,
        emailConsent: true,
        phoneConsent: true,
        smsConsent: true,
        consentText: buildConsentRecordText(DEFAULT_AGENCY_NAME, true),
      }),
    );
    const consent = db.leadCreate.mock.calls[0][0].data.consent.create;
    expect(consent.smsConsent).toBe(true);
    expect(consent.consentText).toContain(buildSmsConsentText(DEFAULT_AGENCY_NAME));
  });
});
