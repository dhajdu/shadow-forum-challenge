import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAuthorizedCron } from "@/lib/cron";
import { sendPush } from "@/lib/push";
import { today } from "@/lib/decide/session";

export const dynamic = "force-dynamic";

// Daily: remind members whose decisions are due for a look-back today. Reads only
// user ids and dates (no decision text, no key needed); the push says only
// "Time to look back at a decision".
export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  const day = req.nextUrl.searchParams.get("day") ?? today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return NextResponse.json({ error: "bad day" }, { status: 400 });
  const { data, error } = await admin.from("decisions").select("user_id").eq("status", "decided").eq("review_on", day);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const users = [...new Set((data ?? []).map((d) => d.user_id))];
  if (req.nextUrl.searchParams.get("dry") === "1") return NextResponse.json({ ok: true, dry: true, day, members: users.length });
  const result = users.length ? await sendPush(admin, users, { kind: "decision_lookback" }) : { recipients: 0, sent: 0, revoked: 0 };
  return NextResponse.json({ ok: true, day, members: users.length, ...result });
}
