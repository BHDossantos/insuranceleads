// Notification service (MVP).
//
// Delivery is disabled until a real provider is configured.
// Keep consent and suppression checks in place without claiming a send.

import { prisma } from "./db";
import { normalizeEmail, normalizePhone } from "./util";

export type Channel = "email" | "sms";

export interface NotificationInput {
  channel: Channel;
  to: string; // email address or phone number
  subject?: string;
  body: string;
}

export interface NotificationResult {
  sent: boolean;
  channel: Channel;
  to: string;
  reason?: string;
}

// Returns true if the recipient has opted out for this channel.
async function isSuppressed(channel: Channel, to: string): Promise<boolean> {
  const value = channel === "email" ? normalizeEmail(to) : normalizePhone(to);
  const hit = await prisma.suppression.findUnique({
    where: { channel_value: { channel, value } },
  });
  return Boolean(hit);
}

const NO_PROVIDER = "notification provider not configured";

export async function sendNotification(input: NotificationInput): Promise<NotificationResult> {
  if (await isSuppressed(input.channel, input.to)) {
    return { sent: false, channel: input.channel, to: input.to, reason: "recipient suppressed (opt-out)" };
  }
  return { sent: false, channel: input.channel, to: input.to, reason: NO_PROVIDER };
}

interface LeadNotifyContext {
  leadId: string;
  firstName: string;
  email: string;
  phone: string;
  productType: string;
  agencyName: string;
  emailConsent: boolean;
  smsConsent: boolean;
  agentUserId?: string | null;
}

// Fire the standard notifications for a freshly created lead.
export async function notifyOnNewLead(ctx: LeadNotifyContext): Promise<NotificationResult[]> {
  const results: NotificationResult[] = [];

  // 1. Consumer confirmation (respect channel consent).
  if (ctx.emailConsent) {
    results.push(
      await sendNotification({
        channel: "email",
        to: ctx.email,
        subject: `We received your ${ctx.productType} insurance request`,
        body: `Hi ${ctx.firstName}, a licensed professional from ${ctx.agencyName} may contact you shortly. Reply STOP to opt out of texts or unsubscribe from emails anytime.`,
      }),
    );
  } else if (ctx.smsConsent) {
    results.push(
      await sendNotification({
        channel: "sms",
        to: ctx.phone,
        body: `${ctx.agencyName}: thanks ${ctx.firstName}, we received your ${ctx.productType} request and an agent may text you. Reply STOP to opt out.`,
      }),
    );
  }

  // 2. Agent new-lead alert.
  if (ctx.agentUserId) {
    const agentUser = await prisma.user.findUnique({ where: { id: ctx.agentUserId } });
    if (agentUser?.email) {
      results.push(
        await sendNotification({
          channel: "email",
          to: agentUser.email,
          subject: `New ${ctx.productType} lead assigned`,
          body: `New lead ${ctx.firstName} (${ctx.productType}). Open the dashboard to review and contact.`,
        }),
      );
    }
  }

  // Summarize outcomes without copying recipient details into the activity log.
  const summary = results
    .map((r) => `${r.channel}: ${r.sent ? "sent" : `skipped (${r.reason})`}`)
    .join("; ");
  if (summary) {
    await prisma.activityLog.create({
      data: { leadId: ctx.leadId, type: "system", notes: `Notifications: ${summary}` },
    });
  }

  return results;
}
