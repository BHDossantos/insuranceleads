import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const db = vi.hoisted(() => ({
  findLead: vi.fn(async (_args: unknown) => ({} as any)),
  findAgent: vi.fn(async (_args: unknown) => ({} as any)),
  update: vi.fn(async (_args: unknown) => ({ id: "lead" })),
  activity: vi.fn(async (_args: unknown) => ({})),
}));
const routing = vi.hoisted(() => vi.fn(async (_args: unknown) => ({ agentId: null, agencyId: null, reason: "held", candidatesConsidered: 0 })));
vi.mock("@/lib/operatorAccess", () => ({ requireOperator: () => null }));
vi.mock("@/lib/db", () => ({ prisma: {
  lead: { findUnique: db.findLead, update: db.update },
  agent: { findUnique: db.findAgent },
  activityLog: { create: db.activity },
}}));
vi.mock("@/lib/routing", () => ({ routeLead: routing }));
import { POST } from "../app/api/leads/[id]/assign/route";

const namedConsent = { tcpaConsent: true, agencyId: "named", agencyName: "Named Agency" };
const lead = { id: "lead", productType: "auto", state: "MA", agencyId: "historically-wrong", consent: namedConsent };
const request = (agentId?: string) => POST(new NextRequest("https://example.test/api/leads/lead/assign", {
  method: "POST", body: JSON.stringify(agentId ? { agentId } : {}), headers: { "content-type": "application/json" }
}), { params: Promise.resolve({ id: "lead" }) });
beforeEach(() => { vi.clearAllMocks(); db.findLead.mockResolvedValue(lead); });
describe("reassignment consent boundary", () => {
  it("rejects manual reassignment to a different agency despite operator access", async () => {
    db.findAgent.mockResolvedValue({ agencyId: "other", status: "active", agency: { name: "Other Agency", status: "active" } });
    expect((await request("other-agent")).status).toBe(409);
    expect(db.update).not.toHaveBeenCalled();
    expect(db.activity).not.toHaveBeenCalled();
  });
  it("allows the active agency named in the evidence, not the older lead assignment", async () => {
    db.findAgent.mockResolvedValue({ agencyId: "named", status: "active", agency: { name: "Named Agency", status: "active" } });
    expect((await request("named-agent")).status).toBe(200);
    expect(db.update).toHaveBeenCalledWith(expect.objectContaining({ data: { assignedAgentId: "named-agent", agencyId: "named" } }));
  });
  it("passes seller scope to automatic reassignment", async () => {
    expect((await request()).status).toBe(200);
    expect(routing).toHaveBeenCalledWith(expect.objectContaining({ consentAgencyId: "named", consentAgencyName: "Named Agency" }));
  });
  it("holds historical leads with no verified consent agency ID", async () => {
    db.findLead.mockResolvedValue({ ...lead, consent: { ...namedConsent, agencyId: null } });
    expect((await request("named-agent")).status).toBe(409);
    expect(db.update).not.toHaveBeenCalled();
  });
});
