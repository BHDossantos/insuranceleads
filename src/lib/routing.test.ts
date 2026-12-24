import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  findMany: vi.fn(async (_args: unknown) => [] as unknown[]),
  groupBy: vi.fn(async () => [] as unknown[]),
}));
vi.mock("./db", () => ({ prisma: { agent: { findMany: db.findMany }, lead: { groupBy: db.groupBy } } }));
import { routeLead } from "./routing";

const agent = (id: string, agencyId: string, name: string, weight = 1) => ({
  id, agencyId, status: "active", licenseStates: "MA", productsEnabled: "auto",
  routingWeight: weight, capacityPerDay: 10, agency: { name, status: "active" },
});
const params = { productType: "auto", state: "MA", consentAgencyId: "named", consentAgencyName: "Named Agency" };
beforeEach(() => { db.findMany.mockClear(); db.groupBy.mockClear(); db.groupBy.mockResolvedValue([]); });
describe("seller-scoped routing", () => {
  it("cannot route to another agency even if that agent has a higher weight", async () => {
    db.findMany.mockResolvedValue([agent("wrong-agent", "other", "Other Agency", 99), agent("right-agent", "named", "Named Agency")]);
    expect(await routeLead(params)).toMatchObject({ agentId: "right-agent", agencyId: "named" });
    expect(db.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { status: "active", agencyId: "named" } }));
  });
  it("holds a lead when only mismatched seller IDs or names are available", async () => {
    db.findMany.mockResolvedValue([agent("other", "other", "Named Agency"), agent("renamed", "named", "Different Agency")]);
    expect(await routeLead(params)).toMatchObject({ agentId: null, agencyId: null });
  });
  it("does not query routing candidates for missing or ambiguous agency ID", async () => {
    expect(await routeLead({ ...params, consentAgencyId: null })).toMatchObject({ agentId: null, agencyId: null });
    expect(db.findMany).not.toHaveBeenCalled();
  });
});
