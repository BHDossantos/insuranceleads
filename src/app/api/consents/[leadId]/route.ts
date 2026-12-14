export const dynamic = "force-dynamic";
import { requireOperator } from "@/lib/operatorAccess";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

// GET /api/consents/:leadId — compliance retrieval of the stored consent record.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ leadId: string }> }) {
  const denied = requireOperator(_req);
  if (denied) return denied;
  const { leadId } = await params;
  const consent = await prisma.consentRecord.findUnique({
    where: { leadId },
  });
  if (!consent) return NextResponse.json({ error: "Consent record not found" }, { status: 404 });
  return NextResponse.json(consent);
}
