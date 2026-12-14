import { describe, it, expect, vi } from "vitest";
// These are pure schema/domain validation tests. Fail if they unexpectedly
// touch persistence rather than requiring a generated database client.
vi.mock("./db", () => ({
  prisma: new Proxy({}, { get() { throw new Error("Validation must not query the database"); } }),
}));
import {
  validateAgentDomain,
  agentCreateSchema,
  agentUpdateSchema,
  campaignCreateSchema,
  campaignUpdateSchema,
} from "./adminService";

describe("validateAgentDomain", () => {
  it("accepts valid states and products", () => {
    expect(validateAgentDomain({ licenseStates: ["MA", "NH"], productsEnabled: ["auto", "home"] })).toEqual([]);
  });
  it("flags unknown state codes", () => {
    const errs = validateAgentDomain({ licenseStates: ["MA", "ZZ"], productsEnabled: [] });
    expect(errs.join(" ")).toMatch(/ZZ/);
  });
  it("flags unknown products", () => {
    const errs = validateAgentDomain({ licenseStates: [], productsEnabled: ["auto", "spaceship"] });
    expect(errs.join(" ")).toMatch(/spaceship/);
  });
});

describe("agentCreateSchema", () => {
  it("normalizes states/products from arrays (upper/lowercase, trimmed)", () => {
    const out = agentCreateSchema.parse({
      firstName: "A",
      lastName: "B",
      email: "a@b.com",
      agencyId: "ag1",
      licenseStates: [" ma ", "nh"],
      productsEnabled: [" Auto ", "HOME"],
    });
    expect(out.licenseStates).toEqual(["MA", "NH"]);
    expect(out.productsEnabled).toEqual(["auto", "home"]);
    expect(out.capacityPerDay).toBe(25); // default
    expect(out.routingWeight).toBe(1); // default
  });

  it("accepts CSV strings for states/products", () => {
    const out = agentCreateSchema.parse({
      firstName: "A",
      lastName: "B",
      email: "a@b.com",
      agencyId: "ag1",
      licenseStates: "MA, NH ,RI",
      productsEnabled: "auto,commercial",
    });
    expect(out.licenseStates).toEqual(["MA", "NH", "RI"]);
    expect(out.productsEnabled).toEqual(["auto", "commercial"]);
  });
});

describe("campaignCreateSchema", () => {
  it("coerces numeric budget/costPerLead and defaults status", () => {
    const out = campaignCreateSchema.parse({ name: "Google", budget: "5000", costPerLead: "22" });
    expect(out.budget).toBe(5000);
    expect(out.costPerLead).toBe(22);
    expect(out.status).toBe("active");
  });
  it("requires a name", () => {
    expect(() => campaignCreateSchema.parse({})).toThrow();
  });
});

describe("update schemas", () => {
  it("leave out every field the request does not send (no defaults on update)", () => {
    expect(agentUpdateSchema.parse({})).toEqual({});
    expect(agentUpdateSchema.parse({ capacityPerDay: "10" })).toEqual({ capacityPerDay: 10 });
    expect(campaignUpdateSchema.parse({ budget: "100" })).toEqual({ budget: 100 });
  });
  it("still validate and normalize the fields that are sent", () => {
    expect(agentUpdateSchema.parse({ licenseStates: "ma, nh" }).licenseStates).toEqual(["MA", "NH"]);
    expect(() => agentUpdateSchema.parse({ status: "gone" })).toThrow();
    expect(() => campaignUpdateSchema.parse({ budget: "-1" })).toThrow();
  });
  it("do not accept an email change on agents", () => {
    expect(agentUpdateSchema.parse({ email: "new@example.test" })).toEqual({});
  });
});

describe("validation messages", () => {
  it("keep the wording the admin screens showed before", () => {
    const res = agentCreateSchema.safeParse({
      lastName: "",
      email: "a@b.co",
      agencyId: "g",
      capacityPerDay: "2.5",
      routingWeight: "0",
      status: "gone",
    });
    expect(res.success).toBe(false);
    expect(res.error?.issues.map((i) => `${i.path.join(".")}: ${i.message}`)).toEqual([
      "firstName: Required",
      "lastName: String must contain at least 1 character(s)",
      "capacityPerDay: Expected integer, received float",
      "routingWeight: Number must be greater than or equal to 1",
      "status: Invalid enum value. Expected 'active' | 'paused', received 'gone'",
    ]);
  });
});
