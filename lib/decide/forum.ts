// Briefs on the forum: attach, revoke, and read the briefs a member may see for
// one forum. Runs on the member's own session; RLS applies the join-date rule
// (can_see_date(shared_on)) and hides revoked briefs from everyone but the owner.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Brief } from "@/lib/decide/brief";
import { decJson, encJson } from "@/lib/decide/crypto";

type DB = SupabaseClient<Database>;

export type NextForum = { id: string; held_on: string; title: string | null };

/** The next forum the member can see that has not been held yet. */
export async function nextForum(db: DB, today: string): Promise<NextForum | null> {
  const { data } = await db
    .from("meetings")
    .select("id, held_on, title")
    .gte("held_on", today)
    .neq("status", "held")
    .neq("kind", "social")
    .order("held_on")
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

export type OwnBrief = { id: string; meeting_id: string; shared_on: string; revoked_at: string | null; brief: Brief };

export async function ownBriefs(db: DB, userId: string, decisionId: string): Promise<OwnBrief[]> {
  const { data, error } = await db
    .from("decision_briefs")
    .select("id, meeting_id, shared_on, revoked_at, body_enc")
    .eq("user_id", userId)
    .eq("decision_id", decisionId)
    .order("shared_on", { ascending: false });
  if (error) throw new Error(error.message);
  const out: OwnBrief[] = [];
  for (const { body_enc, ...b } of data ?? []) {
    try {
      out.push({ ...b, brief: decJson<Brief>(body_enc, {} as Brief) });
    } catch {
      // unreadable with this key: leave it out rather than fail the whole list
    }
  }
  return out;
}

/**
 * Attach (or re-attach) a frozen snapshot to a forum the member can see and that is
 * still to come. Re-attaching to the same forum replaces the snapshot and un-revokes it.
 */
export async function attachBrief(db: DB, userId: string, decisionId: string, meetingId: string, brief: Brief, today: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: m } = await db.from("meetings").select("id, held_on, status").eq("id", meetingId).maybeSingle();
  if (!m || m.held_on < today || m.status === "held") return { ok: false, error: "That forum is not coming up." };
  const { error } = await db.from("decision_briefs").upsert(
    { decision_id: decisionId, user_id: userId, meeting_id: m.id, body_enc: encJson(brief), shared_on: m.held_on, revoked_at: null, created_at: new Date().toISOString() },
    { onConflict: "decision_id,meeting_id" }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function revokeBrief(db: DB, userId: string, briefId: string): Promise<boolean> {
  const { data, error } = await db
    .from("decision_briefs")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", briefId)
    .select("id");
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

export type ForumBrief = { id: string; author: string; mine: boolean; brief: Brief };

/** "Decisions coming to forum": live briefs for one forum, as the member may see them. */
export async function briefsForMeeting(db: DB, viewerId: string, meetingId: string): Promise<ForumBrief[]> {
  const { data, error } = await db
    .from("decision_briefs")
    .select("id, user_id, body_enc, created_at")
    .eq("meeting_id", meetingId)
    .is("revoked_at", null)
    .order("created_at");
  if (error || !data?.length) return [];
  const ids = [...new Set(data.map((b) => b.user_id))];
  const { data: people } = await db.from("profiles").select("id, full_name").in("id", ids);
  const name = new Map((people ?? []).map((p) => [p.id, p.full_name]));
  const out: ForumBrief[] = [];
  for (const b of data) {
    try {
      out.push({ id: b.id, author: name.get(b.user_id) ?? "A member", mine: b.user_id === viewerId, brief: decJson<Brief>(b.body_enc, {} as Brief) });
    } catch {
      // unreadable with this key: leave it out rather than show ciphertext
    }
  }
  return out;
}
