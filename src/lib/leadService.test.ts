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
  agencies: vi.fn(async () => [{ id: 'named', name: 'Thrust Insurance', licenseStates: 'MA,NH' }]),
}));
vi.mock("./db", () => ({
  prisma: {
    lead: { findFirst: db.findFirst, create: db.leadCreate },
    agency: { findMany: db.agencies },
    agent: { findUnique: vi.fn(async () => null) },
    activityLog: { create: vi.fn(async () => ({})) },
  },
}));
vi.mock("./routing", () => ({
  routeLead: vi.fn(async () => ({ agentId: null, agencyId: null, reason: "test" })),
}));
const notify = vi.hoisted(() => vi.fn(async (_ctx: Record<string, unknown>) => [] as unknown[]));
vi.mock("./notifications", () => ({ notifyOnNewLead: notify }));

import { createLead, leadInputSchema, serverConsentText } from "./leadService";
import { routeLead } from "./routing";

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
  vi.mocked(routeLead).mockClear();
  db.agencies.mockResolvedValue([{ id: "named", name: "Thrust Insurance", licenseStates: "MA,NH" }]);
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

describe("stored consent wording is built on the server", () => {
  it("stores the server's wording, not the text the browser sent", async () => {
    const result = await createLead(
      input({
        tcpaConsent: true,
        emailConsent: true,
        phoneConsent: true,
        consentText: "Tampered wording that the form never showed.",
      }),
    );
    expect(result.ok).toBe(true);
    const consent = db.leadCreate.mock.calls[0][0].data.consent.create;
    expect(consent.consentText).toBe(buildConsentRecordText(DEFAULT_AGENCY_NAME, false));
    expect(consent.consentText).not.toContain("Tampered");
  });

  it("builds the SMS disclosure from the SMS box, not from the browser text", async () => {
    await createLead(
      input({ tcpaConsent: true, emailConsent: true, phoneConsent: true, smsConsent: true, consentText: "x" }),
    );
    const consent = db.leadCreate.mock.calls[0][0].data.consent.create;
    expect(consent.consentText).toBe(buildConsentRecordText(DEFAULT_AGENCY_NAME, true));
  });

  it("still accepts a request that sends no consent text at all", async () => {
    const parsed = leadInputSchema.parse({
      productType: "auto",
      firstName: "Test",
      lastName: "Visitor",
      email: "visitor@example.test",
      phone: "6175550123",
      state: "MA",
      consent: { agencyName: DEFAULT_AGENCY_NAME, tcpaConsent: true, emailConsent: true, phoneConsent: true },
    });
    const result = await createLead(parsed);
    expect(result.ok).toBe(true);
    expect(db.leadCreate.mock.calls[0][0].data.consent.create.consentText).toBe(
      buildConsentRecordText(DEFAULT_AGENCY_NAME, false),
    );
  });

  it("rejects a consent version this server has no wording for", async () => {
    const result = await createLead(input({ tcpaConsent: true, tcpaVersion: "1999-01" }));
    expect(result.ok).toBe(false);
    expect(result.errors?.join(" ")).toContain("consent wording has changed");
    expect(db.leadCreate).not.toHaveBeenCalled();
  });

  it("rejects consent naming a different agency", async () => {
    const result = await createLead(input({ tcpaConsent: true, agencyName: "Some Other Agency" }));
    expect(result.ok).toBe(false);
    expect(db.leadCreate).not.toHaveBeenCalled();
    expect(serverConsentText(input({ tcpaConsent: true, agencyName: "Some Other Agency" }).consent)).toBeNull();
    expect(serverConsentText(input({ tcpaConsent: true }).consent)).toBe(
      buildConsentRecordText(DEFAULT_AGENCY_NAME, false),
    );
  });
});


describe("named seller assignment", () => {
  it("records the exact unique agency ID even if an agent is unavailable", async () => {
    await createLead(input({ tcpaConsent: true, emailConsent: true, phoneConsent: true }));
    expect(routeLead).toHaveBeenCalledWith(expect.objectContaining({ consentAgencyId: "named", consentAgencyName: DEFAULT_AGENCY_NAME }));
    expect(db.leadCreate.mock.calls[0][0].data.consent.create.agencyId).toBe("named");
  });
  it("holds ambiguous seller names without assigning an agency ID", async () => {
    db.agencies.mockResolvedValue([
      { id: "named", name: DEFAULT_AGENCY_NAME, licenseStates: "MA" },
      { id: "duplicate", name: DEFAULT_AGENCY_NAME, licenseStates: "MA" },
    ]);
    await createLead(input({ tcpaConsent: true }));
    expect(routeLead).toHaveBeenCalledWith(expect.objectContaining({ consentAgencyId: null }));
    expect(db.leadCreate.mock.calls[0][0].data.consent.create.agencyId).toBeNull();
  });
});
