import { NextResponse, type NextRequest } from "next/server";
import { requireMember } from "@/lib/api";
import { decisionsConfigured } from "@/lib/decide/crypto";
import { parseLookBack, verdict } from "@/lib/decide/lookback";
import { toUpdate } from "@/lib/decide/record";
import { getDecision } from "@/lib/decide/session";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** POST { outcome, outcomeRating 1–5, processRating 1–5 } — look back at a decided decision. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireMember(req);
  if (!gate.ok) return gate.res;
  if (!decisionsConfigured()) return NextResponse.json({ error: "Decide is not configured." }, { status: 500 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { supabase, user } = gate.auth;
  const record = await getDecision(supabase, user.id, id);
  if (!record) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (record.status !== "decided" && record.status !== "reviewed") return NextResponse.json({ error: "Only a decided decision can be looked back at." }, { status: 400 });
  const lb = parseLookBack(await req.json().catch(() => ({})));
  if (!lb) return NextResponse.json({ error: "Say what happened and rate both, 1 to 5." }, { status: 400 });
  const { error } = await supabase
    .from("decisions")
    .update(toUpdate({ outcome: lb.outcome, outcomeRating: lb.outcomeRating, processRating: lb.processRating, status: "reviewed" }))
    .eq("user_id", user.id)
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, verdict: verdict(lb.outcomeRating, lb.processRating) });
}
