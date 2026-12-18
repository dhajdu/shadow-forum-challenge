// A Coach session: reads and writes the member's own decision on their own
// Supabase session (RLS does the scoping; no service-role key here), and runs one
// conversational turn with the model and its tools.
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, DecisionStep } from "@/lib/database.types";
import { dec, decJson, enc, encJson } from "@/lib/decide/crypto";
import { firstStep } from "@/lib/decide/method";
import { buildSystem, type MethodStep, type PastDecision } from "@/lib/decide/prompt";
import { fromRow, toUpdate, type DecisionRecord } from "@/lib/decide/record";
import { CRISIS_REPLY, detectCrisis, detectTriggers, givesAdvice, softenAdvice } from "@/lib/decide/safety";
import type { Sizing, Tier } from "@/lib/decide/sizing";
import { TOOLS, runTool, type Card } from "@/lib/decide/tools";

type DB = SupabaseClient<Database>;

export const MODEL = "claude-opus-5-5";
const HISTORY = 40;
const MAX_TOOL_ROUNDS = 8;
/** A gap this long counts as a pause: the next sitting opens with a recap. */
export const RESUME_AFTER_MS = 6 * 60 * 60 * 1000;

export type ChatItem =
  | { id: string; role: "user" | "assistant"; text: string; step: DecisionStep; created_at: string }
  | { id: string; role: "card"; card: Card; step: DecisionStep; created_at: string };

/** Today in the forum's timezone (Vietnam), YYYY-MM-DD. */
export function today(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(now);
}

export async function loadMethod(db: DB): Promise<MethodStep[]> {
  const { data, error } = await db
    .from("decision_method_steps")
    .select("key, label, method, purpose, done_when, questions, tier2_questions, nudges, turn_budget")
    .order("position");
  if (error) throw new Error(error.message);
  return (data ?? []) as MethodStep[];
}

export type DecisionSummary = {
  id: string;
  title: string;
  tier: Tier;
  status: string;
  step: DecisionStep;
  review_on: string | null;
  decided_at: string | null;
  updated_at: string;
  created_at: string;
  outcome_rating: number | null;
  process_rating: number | null;
  recovery_on_decision: number | null;
};

export async function listDecisions(db: DB, userId: string): Promise<DecisionSummary[]> {
  const { data, error } = await db
    .from("decisions")
    .select("id, title_enc, tier, status, step, review_on, decided_at, updated_at, created_at, outcome_rating, process_rating, recovery_on_decision")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).map(({ title_enc, ...d }) => ({ ...d, title: dec(title_enc) }));
}

export async function getDecision(db: DB, userId: string, id: string): Promise<DecisionRecord | null> {
  const { data, error } = await db.from("decisions").select("*").eq("user_id", userId).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? fromRow(data) : null;
}

export async function createDecision(db: DB, userId: string, input: { title: string; sizing: Sizing; computedTier: Tier; tier: Tier }): Promise<string> {
  const { data, error } = await db
    .from("decisions")
    .insert({
      user_id: userId,
      title_enc: enc(input.title),
      tier: input.tier,
      step: firstStep(input.tier),
      sizing: { ...input.sizing, computed_tier: input.computedTier },
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

export async function saveRecord(db: DB, userId: string, r: DecisionRecord): Promise<void> {
  const { title: _t, ...rest } = r; // the title never changes in a turn
  void _t;
  const { error } = await db.from("decisions").update(toUpdate(rest)).eq("user_id", userId).eq("id", r.id);
  if (error) throw new Error(error.message);
}

export async function listMessages(db: DB, userId: string, decisionId: string): Promise<ChatItem[]> {
  const { data, error } = await db
    .from("decision_messages")
    .select("id, role, content_enc, step, created_at")
    .eq("user_id", userId)
    .eq("decision_id", decisionId)
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map((m) =>
    m.role === "card"
      ? { id: m.id, role: "card", card: decJson<Card>(m.content_enc, { kind: "step", step: m.step, label: m.step }), step: m.step, created_at: m.created_at }
      : { id: m.id, role: m.role, text: dec(m.content_enc), step: m.step, created_at: m.created_at }
  );
}

async function addMessages(db: DB, userId: string, decisionId: string, items: { role: "user" | "assistant" | "card"; content: string | Card; step: DecisionStep }[]): Promise<ChatItem[]> {
  if (!items.length) return [];
  // created_at a millisecond apart keeps the order stable within one insert
  const base = Date.now();
  const rows = items.map((it, i) => ({
    decision_id: decisionId,
    user_id: userId,
    role: it.role,
    step: it.step,
    content_enc: typeof it.content === "string" ? enc(it.content) : encJson(it.content),
    created_at: new Date(base + i).toISOString(),
  }));
  const { data, error } = await db.from("decision_messages").insert(rows).select("id, created_at");
  if (error) throw new Error(error.message);
  return items.map((it, i) =>
    it.role === "card"
      ? { id: data[i].id, role: "card", card: it.content as Card, step: it.step, created_at: data[i].created_at }
      : { id: data[i].id, role: it.role, text: it.content as string, step: it.step, created_at: data[i].created_at }
  );
}

async function pastDecisions(db: DB, userId: string, exceptId: string): Promise<PastDecision[]> {
  const { data } = await db
    .from("decisions")
    .select("title_enc, tier, status, outcome_rating, process_rating, decided_at")
    .eq("user_id", userId)
    .neq("id", exceptId)
    .order("updated_at", { ascending: false })
    .limit(12);
  return (data ?? []).map(({ title_enc, ...p }) => ({ ...p, title: dec(title_enc) }));
}

/** Today's WHOOP recovery for the member, if they have it. */
export async function todayRecovery(db: DB, userId: string, day: string): Promise<number | null> {
  const { data } = await db.from("whoop_days").select("recovery").eq("user_id", userId).eq("day", day).maybeSingle();
  return data?.recovery ?? null;
}

type Model = Pick<Anthropic["beta"]["messages"], "create">;

export type TurnInput = { message?: string; start?: boolean; resume?: boolean };
export type TurnResult = { items: ChatItem[]; record: DecisionRecord };

/**
 * One turn: store the member's message, let Coach fill the record through tools,
 * store its cards and reply. The model is injectable for tests.
 */
export async function runTurn(db: DB, userId: string, decisionId: string, input: TurnInput, model?: Model): Promise<TurnResult | null> {
  let record = await getDecision(db, userId, decisionId);
  if (!record) return null;
  const message = input.message?.trim().slice(0, 4000) ?? "";
  const out: ChatItem[] = [];

  if (message) out.push(...(await addMessages(db, userId, decisionId, [{ role: "user", content: message, step: record.step }])));

  if (message && detectCrisis(message)) {
    out.push(...(await addMessages(db, userId, decisionId, [{ role: "assistant", content: CRISIS_REPLY, step: record.step }])));
    return { items: out, record };
  }

  const day = today();
  const [method, all, past, recovery] = await Promise.all([
    loadMethod(db),
    listMessages(db, userId, decisionId),
    pastDecisions(db, userId, decisionId),
    todayRecovery(db, userId, day),
  ]);
  const repliesInStep = all.filter((m) => m.role === "user" && m.step === record!.step).length;
  const heard = message ? detectTriggers(message) : [];
  const system = buildSystem({ record, method, repliesInStep, past, today: day, recovery, heard, start: input.start, resume: input.resume });
  const wasDecided = record.status === "decided";

  const history: Anthropic.Beta.BetaMessageParam[] = all
    .filter((m): m is Extract<ChatItem, { role: "user" | "assistant" }> => m.role !== "card")
    .slice(-HISTORY)
    .map((m) => ({ role: m.role, content: m.text }));
  while (history.length && history[0].role !== "user") history.shift();
  if (!history.length || history[history.length - 1].role !== "user") {
    history.push({ role: "user", content: input.resume ? "(I'm back.)" : "(I've sized the decision. Let's start.)" });
  }

  const client = model ?? new Anthropic().beta.messages;
  const cards: Card[] = [];
  const texts: string[] = [];
  const messages = history.slice();
  let changed = false;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const res = await client.create({
      model: MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium" },
      system,
      tools: TOOLS,
      messages,
    } as Anthropic.Beta.MessageCreateParamsNonStreaming);

    const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    const said = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text.trim()).filter(Boolean);
    texts.push(...said);
    if (!uses.length || res.stop_reason !== "tool_use") break;

    messages.push({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const u of uses) {
      const r = runTool(u.name, (u.input ?? {}) as Record<string, unknown>, record, day);
      record = r.record;
      changed ||= r.changed;
      if (r.card) cards.push(r.card.kind === "decided" ? { ...r.card, recovery } : r.card);
      results.push({ type: "tool_result", tool_use_id: u.id, content: r.result, ...(r.isError ? { is_error: true } : {}) });
    }
    messages.push({ role: "user", content: results });
  }

  // the body at the moment of deciding: kept so the look-back can compare red days with the rest
  if (!wasDecided && record.status === "decided") record = { ...record, recovery };
  if (changed) await saveRecord(db, userId, record);

  let reply = texts.join("\n\n").trim();
  if (reply && givesAdvice(reply)) reply = await rephrase(client, reply);
  if (!reply) reply = "Say a little more?";

  // only the last card of each kind is worth showing; step markers are kept in order
  const shown = cards.filter((c, i) => c.kind === "step" || !cards.slice(i + 1).some((d) => d.kind === c.kind));
  out.push(
    ...(await addMessages(db, userId, decisionId, [
      ...shown.map((c) => ({ role: "card" as const, content: c, step: record.step })),
      { role: "assistant" as const, content: reply, step: record.step },
    ]))
  );
  return { items: out, record };
}

/** One rewrite when a reply slips into advice; if that still advises, soften it in code. */
async function rephrase(client: Model, reply: string): Promise<string> {
  try {
    const res = await client.create({
      model: MODEL,
      max_tokens: 2000,
      output_config: { effort: "low" },
      system: "Rewrite the coach's reply so it gives no advice: no \"you should\", no recommendation. Keep the meaning as a reflection and end with one question. Reply with the rewritten text only.",
      messages: [{ role: "user", content: reply }],
    } as Anthropic.Beta.MessageCreateParamsNonStreaming);
    const text = res.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    if (text && !givesAdvice(text)) return text;
  } catch {}
  return softenAdvice(reply);
}
