import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { HONEYPOT_FIELD, PUBLIC_INTAKE_LIMIT, isHoneypotFilled } from "./intakeGuard";
import { POST } from "../app/api/leads/route";

const intake = vi.hoisted(() => ({
  createLead: vi.fn(async () => ({
    ok: true,
    leadId: "lead-1",
    score: 87,
    temperature: "hot",
    assignedAgentId: "agent-9",
    routingReason: "Round robin: agent-9",
    duplicate: false,
  })),
}));
vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("@/lib/leadService", async (original) => ({
  ...(await original<typeof import("./leadService")>()),
  createLead: intake.createLead,
}));


const validBody = {
  productType: "auto",
  firstName: "Test",
  lastName: "Visitor",
  email: "visitor@example.test",
  phone: "6175550123",
  state: "MA",
  details: {},
  consent: { agencyName: "Thrust Insurance", tcpaConsent: true, emailConsent: true, phoneConsent: true },
};

function post(body: unknown, ip: string) {
  return POST(
    new NextRequest("https://insurance.example.test/api/leads", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => intake.createLead.mockClear());

describe("POST /api/leads (public)", () => {
  it("returns only ok and leadId, not scoring or routing details", async () => {
    const res = await post(validBody, "203.0.113.1");
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, leadId: "lead-1" });
  });

  it("answers a filled honeypot like a success but stores nothing", async () => {
    const res = await post({ ...validBody, [HONEYPOT_FIELD]: "https://spam.example" }, "203.0.113.2");
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });
    expect(intake.createLead).not.toHaveBeenCalled();
  });

  it("accepts an empty honeypot from the real form", async () => {
    const res = await post({ ...validBody, [HONEYPOT_FIELD]: "" }, "203.0.113.3");
    expect(res.status).toBe(201);
    expect(intake.createLead).toHaveBeenCalledTimes(1);
  });

  it("rejects an invalid body with field messages in the same wording as before", async () => {
    const { firstName: _omit, ...noFirstName } = validBody;
    const res = await post(
      { ...noFirstName, state: "MAS", consent: { ...validBody.consent, agencyName: "", tcpaConsent: "yes" } },
      "203.0.113.6",
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      ok: false,
      errors: [
        "firstName: Required",
        "state: String must contain at most 2 character(s)",
        "consent.agencyName: Agency name is required for one-to-one consent",
        "consent.tcpaConsent: Expected boolean, received string",
      ],
    });
    expect(intake.createLead).not.toHaveBeenCalled();
  });

  it("rate-limits one IP address after the limit", async () => {
    for (let i = 0; i < PUBLIC_INTAKE_LIMIT; i++) {
      expect((await post(validBody, "203.0.113.4")).status).toBe(201);
    }
    const blocked = await post(validBody, "203.0.113.4");
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThan(0);
    // A different address is not affected.
    expect((await post(validBody, "203.0.113.5")).status).toBe(201);
  });
});

describe("isHoneypotFilled", () => {
  it("only flags a non-empty honeypot value", () => {
    expect(isHoneypotFilled({})).toBe(false);
    expect(isHoneypotFilled({ [HONEYPOT_FIELD]: "" })).toBe(false);
    expect(isHoneypotFilled({ [HONEYPOT_FIELD]: "   " })).toBe(false);
    expect(isHoneypotFilled({ [HONEYPOT_FIELD]: "x" })).toBe(true);
    expect(isHoneypotFilled({ [HONEYPOT_FIELD]: 1 })).toBe(true);
    expect(isHoneypotFilled(null)).toBe(false);
  });
});
