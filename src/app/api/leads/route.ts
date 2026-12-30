export const dynamic = "force-dynamic";
import { requireOperator } from "@/lib/operatorAccess";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createLead, leadInputSchema } from "@/lib/leadService";
import { createRateLimiter } from "@/lib/rateLimit";
import { PUBLIC_INTAKE_LIMIT, PUBLIC_INTAKE_WINDOW_MS, isHoneypotFilled } from "@/lib/intakeGuard";
import { INTAKE_UNAVAILABLE_MESSAGE } from "@/lib/constants";

// Best-effort per-IP limit for the public intake endpoint (per server instance).
const intakeLimiter = createRateLimiter({ limit: PUBLIC_INTAKE_LIMIT, windowMs: PUBLIC_INTAKE_WINDOW_MS });

function clientIp(req: NextRequest): string | undefined {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    undefined
  );
}

// GET /api/leads?status=&temperature=&product=&agentId=&q=
export async function GET(req: NextRequest) {
  const denied = requireOperator(req);
  if (denied) return denied;
  const sp = req.nextUrl.searchParams;
  const where: Record<string, unknown> = {};
  if (sp.get("status")) where.leadStatus = sp.get("status");
  if (sp.get("temperature")) where.temperature = sp.get("temperature");
  if (sp.get("product")) where.productType = sp.get("product");
  if (sp.get("agentId")) where.assignedAgentId = sp.get("agentId");
  const q = sp.get("q");
  if (q) {
    where.OR = [
      { firstName: { contains: q } },
      { lastName: { contains: q } },
      { email: { contains: q } },
      { phone: { contains: q } },
    ];
  }

  const leads = await prisma.lead.findMany({
    where,
    orderBy: [{ leadScore: "desc" }, { createdAt: "desc" }],
    take: 200,
    include: {
      assignedAgent: { include: { user: true } },
      agency: true,
    },
  });

  return NextResponse.json({ count: leads.length, leads });
}

// POST /api/leads — public intake endpoint.
// Anonymous callers get back only { ok, leadId } (or { ok: false, errors }); the
// lead's score, temperature, assigned agent and routing reason stay internal.
export async function POST(req: NextRequest) {
  const ipAddress = clientIp(req);
  const limited = intakeLimiter.check(ipAddress ?? "unknown");
  if (!limited.allowed) {
    return NextResponse.json(
      { ok: false, errors: ["Too many requests. Please try again in a few minutes."] },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, errors: ["Invalid JSON body"] }, { status: 400 });
  }

  // Honeypot: a person never fills the hidden field. Answer like a success so the
  // bot learns nothing, but store nothing and notify no one.
  if (isHoneypotFilled(body)) {
    return NextResponse.json({ ok: true }, { status: 201 });
  }

  const parsed = leadInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) },
      { status: 422 },
    );
  }

  const userAgent = req.headers.get("user-agent") ?? undefined;

  let result: Awaited<ReturnType<typeof createLead>>;
  try {
    result = await createLead(parsed.data, { ipAddress, userAgent });
  } catch {
    // Storage or routing failed. Never log the error or the request: both can
    // hold the visitor's contact details. Tell the form plainly what to do.
    console.error("leads.intake_failed");
    return NextResponse.json({ ok: false, errors: [INTAKE_UNAVAILABLE_MESSAGE] }, { status: 503 });
  }
  if (!result.ok) {
    return NextResponse.json({ ok: false, errors: result.errors ?? [] }, { status: 422 });
  }
  return NextResponse.json({ ok: true, leadId: result.leadId }, { status: 201 });
}
