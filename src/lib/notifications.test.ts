import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "./db";
import { notifyOnNewLead, sendNotification } from "./notifications";

vi.mock("./db", () => ({ prisma: {
  suppression: { findUnique: vi.fn() },
  user: { findUnique: vi.fn() },
  activityLog: { create: vi.fn() },
} }));

const email = "test@example.test";
const ctx = {
  leadId: "synthetic", firstName: "Demo", email, phone: "2025550142",
  productType: "home", agencyName: "Demo", emailConsent: true, smsConsent: false,
};

describe("notification status without a provider", () => {
  beforeEach(() => vi.resetAllMocks());

  it("retains the opt-out reason for a suppressed address", async () => {
    vi.mocked(prisma.suppression.findUnique).mockImplementationOnce(async () => ({}) as never);
    await expect(sendNotification({ channel: "email", to: email, body: "Synthetic" }))
      .resolves.toMatchObject({ sent: false, reason: "recipient suppressed (opt-out)" });
  });

  it("does not claim delivery or copy the address into the activity entry", async () => {
    const result = await notifyOnNewLead(ctx);
    expect(result).toEqual([{ channel: "email", to: email, sent: false, reason: "notification provider not configured" }]);
    expect(prisma.activityLog.create).toHaveBeenCalledWith({
      data: { leadId: "synthetic", type: "system", notes: "Notifications: email: skipped (notification provider not configured)" },
    });
  });

  it("does not attempt a consumer notification without opted-in channels", async () => {
    await expect(notifyOnNewLead({ ...ctx, emailConsent: false })).resolves.toEqual([]);
    expect(prisma.suppression.findUnique).not.toHaveBeenCalled();
    expect(prisma.activityLog.create).not.toHaveBeenCalled();
  });
});
