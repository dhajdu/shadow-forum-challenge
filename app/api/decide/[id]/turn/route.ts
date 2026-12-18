import { NextResponse, type NextRequest } from "next/server";
import { requireMember } from "@/lib/api";
import { decisionsConfigured } from "@/lib/decide/crypto";
import { optionsTable } from "@/lib/decide/ev";
import { progress } from "@/lib/decide/method";
import { runTurn } from "@/lib/decide/session";

export const dynamic = "force-dynamic";
export const maxDuration = 120; // a turn can take several tool rounds

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * POST { message?, start?, resume? } — one turn with Coach. `start` opens a new
 * decision, `resume` opens a sitting after a pause with a recap. Returns the new
 * chat items (the member's message, any cards, Coach's reply) and the record.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireMember(req);
  if (!gate.ok) return gate.res;
  if (!process.env.ANTHROPIC_API_KEY || !decisionsConfigured()) return NextResponse.json({ error: "Decide is not configured." }, { status: 500 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { message?: unknown; start?: unknown; resume?: unknown };
  const message = typeof body.message === "string" ? body.message : "";
  const start = body.start === true;
  const resume = body.resume === true;
  if (!message.trim() && !start && !resume) return NextResponse.json({ error: "Say something." }, { status: 400 });

  const { supabase, user } = gate.auth;
  try {
    const res = await runTurn(supabase, user.id, id, { message, start, resume });
    if (!res) return NextResponse.json({ error: "Not found." }, { status: 404 });
    let table = null;
    try {
      table = res.record.options.length ? optionsTable(res.record.criteria, res.record.options) : null;
    } catch {}
    return NextResponse.json({ items: res.items, decision: res.record, progress: progress(res.record), table });
  } catch (e) {
    console.error("decide turn", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Coach could not reply. Try again." }, { status: 502 });
  }
}
