import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { CONTACT_PHONES, INTAKE_NETWORK_MESSAGE, INTAKE_UNAVAILABLE_MESSAGE } from "./constants";
import { POST } from "../app/api/leads/route";

const intake = vi.hoisted(() => ({ createLead: vi.fn() }));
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

function post(ip: string) {
  return POST(
    new NextRequest("https://insurance.example.test/api/leads", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify(validBody),
    }),
  );
}

beforeEach(() => intake.createLead.mockReset());

describe("POST /api/leads when the lead can't be saved", () => {
  it("answers 503 JSON with a phone number instead of crashing", async () => {
    intake.createLead.mockRejectedValueOnce(new Error("database unreachable: visitor@example.test"));
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await post("198.51.100.10");
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toEqual({ ok: false, errors: [INTAKE_UNAVAILABLE_MESSAGE] });
    expect(body.errors[0]).toContain(CONTACT_PHONES[0].display);
    // Only a fixed marker is logged: no error text, no contact details.
    expect(errorLog).toHaveBeenCalledWith("leads.intake_failed");
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("visitor@example.test");
    errorLog.mockRestore();
  });

  it("still returns 201 when the lead is saved", async () => {
    intake.createLead.mockResolvedValueOnce({ ok: true, leadId: "lead-2" });
    const res = await post("198.51.100.11");
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, leadId: "lead-2" });
  });
});

describe("quote form failure copy", () => {
  it("both failure messages offer the public phone number", () => {
    expect(INTAKE_UNAVAILABLE_MESSAGE).toContain(CONTACT_PHONES[0].display);
    expect(INTAKE_NETWORK_MESSAGE).toContain(CONTACT_PHONES[0].display);
  });

  it("the form tolerates a non-JSON error response and uses the shared messages", () => {
    const src = readFileSync("src/app/quote/QuoteForm.tsx", "utf8");
    expect(src).toContain("await res.json().catch(() => ({}))");
    expect(src).toContain("INTAKE_UNAVAILABLE_MESSAGE");
    expect(src).toContain("setError(INTAKE_NETWORK_MESSAGE)");
    expect(src).not.toContain('"Something went wrong."');
  });
});
