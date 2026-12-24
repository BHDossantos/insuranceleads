export const dynamic = "force-dynamic";
import { requireOperator } from "@/lib/operatorAccess";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { routeLead } from "@/lib/routing";

// POST /api/leads/:id/assign  { agentId? }
// With agentId -> manual assignment. Without -> run the routing engine.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireOperator(req);
  if (denied) return denied;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const lead = await prisma.lead.findUnique({ where: { id }, include: { consent: true } });
  if (!lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  // Do not infer authorization from Lead.agencyId; older leads may have been misrouted.
  const consent = lead.consent;
  if (!consent?.tcpaConsent || !consent.agencyId || !consent.agencyName) {
    return NextResponse.json({ error: "Named agency consent requires review before assignment." }, { status: 409 });
  }

  let agentId: string | null = body.agentId ?? null;
  let agencyId: string | null = null;
  let reason = "";

  if (agentId) {
    const agent = await prisma.agent.findUnique({ where: { id: agentId }, include: { agency: true } });
    if (!agent) return NextResponse.json({ error: "Agent not found" }, { status: 404 });
    if (agent.agencyId !== consent.agencyId || agent.agency?.name !== consent.agencyName || agent.agency.status !== "active" || agent.status !== "active") {
      return NextResponse.json({ error: "Agent does not belong to the active agency named in consent." }, { status: 409 });
    }
    agencyId = agent.agencyId;
    reason = "Manual assignment.";
  } else {
    const routing = await routeLead({ productType: lead.productType, state: lead.state,
      consentAgencyId: consent.agencyId, consentAgencyName: consent.agencyName });
    agentId = routing.agentId;
    agencyId = routing.agencyId;
    reason = routing.reason;
  }

  const updated = await prisma.lead.update({
    where: { id: lead.id },
    data: { assignedAgentId: agentId, agencyId },
  });

  await prisma.activityLog.create({
    data: { leadId: lead.id, agentId, type: "assignment", notes: reason },
  });

  return NextResponse.json({ lead: updated, agentId, agencyId, reason });
}
