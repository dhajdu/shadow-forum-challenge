import { NextResponse, type NextRequest } from "next/server";
import { requireMember } from "@/lib/api";
import { decisionsConfigured } from "@/lib/decide/crypto";
import { optionsTable } from "@/lib/decide/ev";
import { STEP_LABEL, progress, stepsFor } from "@/lib/decide/method";
import { RESUME_AFTER_MS, getDecision, listMessages } from "@/lib/decide/session";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Ctx = { params: Promise<{ id: string }> };

/** GET — one decision: the record, the chat, the step strip, and whether a resume recap is due. */
export async function GET(req: NextRequest, { params }: Ctx) {
  const gate = await requireMember(req);
  if (!gate.ok) return gate.res;
  if (!decisionsConfigured()) return NextResponse.json({ error: "Decide is not configured." }, { status: 500 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { supabase, user } = gate.auth;
  const record = await getDecision(supabase, user.id, id);
  if (!record) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const items = await listMessages(supabase, user.id, id);
  const last = items[items.length - 1];
  const resumeDue = record.status === "open" && !!last && Date.now() - new Date(last.created_at).getTime() > RESUME_AFTER_MS;
  let table = null;
  try {
    table = record.options.length ? optionsTable(record.criteria, record.options) : null;
  } catch {}
  return NextResponse.json({
    decision: record,
    items,
    steps: stepsFor(record.tier).map((k) => ({ key: k, label: STEP_LABEL[k] })),
    progress: progress(record),
    table,
    resumeDue,
  });
}

/** PATCH { status: "dropped" | "open" } — set a decision aside, or pick it up again. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const gate = await requireMember(req);
  if (!gate.ok) return gate.res;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { status?: unknown };
  if (body.status !== "dropped" && body.status !== "open") return NextResponse.json({ error: "Bad status." }, { status: 400 });
  const { supabase, user } = gate.auth;
  const { error } = await supabase.from("decisions").update({ status: body.status, updated_at: new Date().toISOString() }).eq("user_id", user.id).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/**
 * DELETE — remove the decision with its messages and briefs. Permanent; not a soft delete.
 * DELETE ?messages=1 — remove only the conversation; the decision card stays.
 */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const gate = await requireMember(req);
  if (!gate.ok) return gate.res;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { supabase, user } = gate.auth;
  const onlyChat = req.nextUrl.searchParams.get("messages") === "1";
  const { error } = onlyChat
    ? await supabase.from("decision_messages").delete().eq("user_id", user.id).eq("decision_id", id)
    : await supabase.from("decisions").delete().eq("user_id", user.id).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
