import { NextResponse, type NextRequest } from "next/server";
import { requireMember } from "@/lib/api";
import { decisionsConfigured } from "@/lib/decide/crypto";
import { createDecision, listDecisions } from "@/lib/decide/session";
import { parseSizing, sizeDecision, type Tier } from "@/lib/decide/sizing";

export const dynamic = "force-dynamic";

// Coach: the member's own decisions. Everything runs on the member's session, so
// RLS keeps it owner-only; there is no admin path.

const notConfigured = () => NextResponse.json({ error: "Decide is not configured." }, { status: 500 });

/** GET — the member's decisions, newest first (titles decrypted). */
export async function GET(req: NextRequest) {
  const gate = await requireMember(req);
  if (!gate.ok) return gate.res;
  if (!decisionsConfigured()) return notConfigured();
  const { supabase, user } = gate.auth;
  return NextResponse.json({ decisions: await listDecisions(supabase, user.id) });
}

/**
 * POST { title, sizing: { undo, stake, affected[], deadline }, tier? } — create a decision.
 * Code computes the tier from the sizing; `tier` is the member's overrule.
 */
export async function POST(req: NextRequest) {
  const gate = await requireMember(req);
  if (!gate.ok) return gate.res;
  if (!decisionsConfigured()) return notConfigured();
  const { supabase, user } = gate.auth;
  const body = (await req.json().catch(() => ({}))) as { title?: unknown; sizing?: unknown; tier?: unknown };
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 200) : "";
  if (!title) return NextResponse.json({ error: "What are you deciding?" }, { status: 400 });
  const sizing = parseSizing(body.sizing);
  if (!sizing) return NextResponse.json({ error: "Answer the four sizing questions." }, { status: 400 });
  const computed = sizeDecision(sizing).tier;
  const tier: Tier = body.tier === 1 || body.tier === 2 || body.tier === 3 ? body.tier : computed;
  const id = await createDecision(supabase, user.id, { title, sizing, computedTier: computed, tier });
  return NextResponse.json({ id });
}

/** DELETE ?all=1 — delete every decision of the member's, with its messages and briefs. Permanent. */
export async function DELETE(req: NextRequest) {
  const gate = await requireMember(req);
  if (!gate.ok) return gate.res;
  if (req.nextUrl.searchParams.get("all") !== "1") return NextResponse.json({ error: "Pass all=1." }, { status: 400 });
  const { supabase, user } = gate.auth;
  const { error } = await supabase.from("decisions").delete().eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
