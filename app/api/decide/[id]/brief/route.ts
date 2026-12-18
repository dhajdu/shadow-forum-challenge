import { NextResponse, type NextRequest } from "next/server";
import { requireMember } from "@/lib/api";
import { draftBrief, parseBrief } from "@/lib/decide/brief";
import { decisionsConfigured } from "@/lib/decide/crypto";
import { attachBrief, nextForum, ownBriefs, revokeBrief } from "@/lib/decide/forum";
import { getDecision, today } from "@/lib/decide/session";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Ctx = { params: Promise<{ id: string }> };

async function gate(req: NextRequest, params: Ctx["params"]) {
  const g = await requireMember(req);
  if (!g.ok) return g.res;
  if (!decisionsConfigured()) return NextResponse.json({ error: "Decide is not configured." }, { status: 500 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const record = await getDecision(g.auth.supabase, g.auth.user.id, id);
  if (!record) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return { auth: g.auth, record };
}

/** GET — a draft brief from the decision, the next forum, and this decision's briefs. */
export async function GET(req: NextRequest, { params }: Ctx) {
  const g = await gate(req, params);
  if (g instanceof Response) return g;
  const { supabase, user } = g.auth;
  const [forum, briefs] = await Promise.all([nextForum(supabase, today()), ownBriefs(supabase, user.id, g.record.id)]);
  return NextResponse.json({ draft: draftBrief(g.record), nextForum: forum, briefs });
}

/** POST { brief, meetingId? } — attach a frozen snapshot to the next forum (or the forum given). */
export async function POST(req: NextRequest, { params }: Ctx) {
  const g = await gate(req, params);
  if (g instanceof Response) return g;
  const { supabase, user } = g.auth;
  const body = (await req.json().catch(() => ({}))) as { brief?: unknown; meetingId?: unknown };
  const brief = parseBrief(body.brief);
  if (!brief) return NextResponse.json({ error: "The brief needs the issue and what you want from the forum." }, { status: 400 });
  const day = today();
  const meetingId = typeof body.meetingId === "string" && UUID.test(body.meetingId) ? body.meetingId : (await nextForum(supabase, day))?.id;
  if (!meetingId) return NextResponse.json({ error: "No forum is coming up." }, { status: 400 });
  const res = await attachBrief(supabase, user.id, g.record.id, meetingId, brief, day);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
  return NextResponse.json({ ok: true, briefs: await ownBriefs(supabase, user.id, g.record.id) });
}

/** DELETE ?brief=<id> — revoke a brief. It disappears from the forum page at once. */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const g = await gate(req, params);
  if (g instanceof Response) return g;
  const id = req.nextUrl.searchParams.get("brief") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Bad brief." }, { status: 400 });
  const ok = await revokeBrief(g.auth.supabase, g.auth.user.id, id);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found." }, { status: 404 });
}
