// The tools Coach fills the record with. Each runs in code against the record and
// returns a result for the model (and sometimes a card for the chat). next_step is
// the gate: it is refused until the current step's done-when test passes.
import type Anthropic from "@anthropic-ai/sdk";
import type { DecisionStep } from "@/lib/database.types";
import { EvError, checkPoints, optionsTable, type Criterion, type Option, type Row } from "@/lib/decide/ev";
import { ALL_STEPS, STEP_LABEL, checkStep, nextStepAfter, stepsFor } from "@/lib/decide/method";
import type { DecisionRecord, Risk, Trigger } from "@/lib/decide/record";

export type Card =
  | { kind: "points"; criteria: { label: string; points: number }[] }
  | { kind: "options"; unit: string; tier: number; rows: Row[] }
  | { kind: "step"; step: DecisionStep; label: string }
  | { kind: "decided"; choice: string | null; tripwire: string | null; decidingFact: string | null; reviewOn: string | null; recovery?: number | null };

export type ToolOutcome = { record: DecisionRecord; result: string; isError?: boolean; card?: Card; changed: boolean };

const str = { type: "string" } as const;
const num = { type: "number" } as const;

export const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: "save_why",
    description:
      "Why step. Merges whatever is given: why = the real reason underneath, as a value or need, in the member's words (only once laddering reaches a value, not a fact); note = the story, the fear, why now, and anything ruled out; triggers = emotional triggers you named, each with the words you heard it in (replaces the list; send [] once you have listened and heard none); neutral = the decision restated in one plain sentence without the emotion, in the member's words.",
    input_schema: {
      type: "object",
      properties: {
        why: str,
        note: str,
        triggers: {
          type: "array",
          items: { type: "object", properties: { trigger: { type: "string", description: "e.g. fear, anger, pride, guilt, urgency, sunk cost, excitement" }, heard: str }, required: ["trigger"] },
        },
        neutral: str,
      },
    },
  },
  {
    name: "save_goals",
    description: "Goals step: save what success looks like in three years and which goals this decision serves and puts at risk. Replaces the note.",
    input_schema: { type: "object", properties: { goals: str }, required: ["goals"] },
  },
  {
    name: "save_points",
    description:
      "Points step: save what matters, with whole-number points that must add to exactly 100. Replaces the list. Keep ids stable when relabelling. Posts the points card. Refused if the total is not 100.",
    input_schema: {
      type: "object",
      properties: {
        criteria: {
          type: "array",
          items: { type: "object", properties: { id: { type: "string", description: "short slug, e.g. growth" }, label: str, points: { type: "integer" } }, required: ["label", "points"] },
        },
      },
      required: ["criteria"],
    },
  },
  {
    name: "save_options",
    description: "Options step: save the options being considered. Replaces the list but keeps scores and odds for ids that remain. Mark fresh=true on an option the member had not thought of before.",
    input_schema: {
      type: "object",
      properties: {
        options: {
          type: "array",
          items: { type: "object", properties: { id: { type: "string", description: "short slug" }, label: str, fresh: { type: "boolean" } }, required: ["label"] },
        },
      },
      required: ["options"],
    },
  },
  {
    name: "save_odds",
    description:
      "Odds step, one option at a time; merges into the option and posts the options card. Expected value = p × gain − cost, computed in code. p = probability it works (0..1); gain = what it gains if it works; cost = what it costs either way (0 or more); both in the decision's currency. Tier 1 also: scores (criterion id → 0..10).",
    input_schema: {
      type: "object",
      properties: {
        option_id: str,
        p: num,
        gain: num,
        cost: num,
        scores: { type: "object", additionalProperties: num },
      },
      required: ["option_id"],
    },
  },
  {
    name: "save_premortem",
    description: "Premortem step: save the risks, each with an early sign that would show it starting. Replaces the list.",
    input_schema: {
      type: "object",
      properties: { risks: { type: "array", items: { type: "object", properties: { risk: str, sign: str }, required: ["risk"] } } },
      required: ["risks"],
    },
  },
  {
    name: "save_choice",
    description:
      "Decide step: save the choice and its tripwire, or the one fact that would decide it. serves_why = the member's answer to how the choice serves their why (required when a why is saved). emotion_check = their answer to whether a feeling named earlier is driving the choice (required when triggers were named). review_in_days sets the look-back (default 90). The decision completes once all required parts are saved.",
    input_schema: {
      type: "object",
      properties: { choice: str, tripwire: str, serves_why: str, emotion_check: str, deciding_fact: str, review_in_days: { type: "integer" } },
    },
  },
  {
    name: "next_step",
    description: "Move to the next step of the method. Refused, with what is missing, until the current step's record is complete.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "reopen_step",
    description: "Go back to an earlier step because the member changed an answer (e.g. 'brand matters more' reopens points).",
    input_schema: { type: "object", properties: { step: { type: "string", enum: ALL_STEPS } }, required: ["step"] },
  },
];

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24) || "x";

function uniqueIds<T extends { id?: string; label: string }>(items: T[]): (T & { id: string })[] {
  const seen = new Set<string>();
  return items.map((it) => {
    let id = slug(it.id || it.label);
    for (let n = 2; seen.has(id); n++) id = `${slug(it.id || it.label)}-${n}`;
    seen.add(id);
    return { ...it, id };
  });
}

const text = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const addDays = (today: string, days: number) => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export function pointsCard(r: DecisionRecord): Card {
  return { kind: "points", criteria: r.criteria.map((c) => ({ label: c.label, points: c.points })) };
}

export function optionsCard(r: DecisionRecord): Card | undefined {
  try {
    return { kind: "options", unit: r.unit, tier: r.tier, rows: optionsTable(r.criteria, r.options) };
  } catch {
    return undefined;
  }
}

/** Runs one tool call against the record. Pure: the caller saves the returned record. */
export function runTool(name: string, input: Record<string, unknown>, r: DecisionRecord, today: string): ToolOutcome {
  const err = (result: string): ToolOutcome => ({ record: r, result, isError: true, changed: false });
  const ok = (record: DecisionRecord, result: string, card?: Card): ToolOutcome => ({ record, result, card, changed: true });

  switch (name) {
    case "save_why": {
      const next: DecisionRecord = { ...r };
      if (text(input.why)) next.why = text(input.why, 500);
      if (text(input.note)) next.noise = text(input.note);
      if (Array.isArray(input.triggers)) {
        next.triggers = (input.triggers as { trigger?: unknown; heard?: unknown }[])
          .map((t): Trigger => ({ trigger: text(t.trigger, 40).toLowerCase(), heard: text(t.heard, 300) }))
          .filter((t) => t.trigger);
      }
      if (text(input.neutral)) next.neutral = text(input.neutral, 500);
      if (next.why === r.why && next.noise === r.noise && next.neutral === r.neutral && !Array.isArray(input.triggers)) return err("Nothing to save.");
      const check = checkStep(next, "noise");
      return ok(next, check.ok ? "Saved. The why is complete." : `Saved. Still missing: ${check.missing}`);
    }
    case "save_goals": {
      const goals = text(input.goals);
      return goals ? ok({ ...r, goals }, "Saved.") : err("Goals are empty.");
    }
    case "save_points": {
      const raw = Array.isArray(input.criteria) ? (input.criteria as { id?: string; label?: unknown; points?: unknown }[]) : [];
      const items = raw.map((c) => ({ id: typeof c.id === "string" ? c.id : undefined, label: text(c.label, 80), points: Number(c.points) })).filter((c) => c.label);
      const criteria: Criterion[] = uniqueIds(items);
      if (criteria.length === 0) return err("No criteria given.");
      if (r.tier === 2 && criteria.length > 3) return err("Tier 2 keeps the top three things that matter. Ask which three.");
      try {
        checkPoints(criteria);
      } catch (e) {
        return err((e as EvError).message);
      }
      // scores for criteria that no longer exist are dropped
      const ids = new Set(criteria.map((c) => c.id));
      const options = r.options.map((o) => (o.scores ? { ...o, scores: Object.fromEntries(Object.entries(o.scores).filter(([k]) => ids.has(k))) } : o));
      const next = { ...r, criteria, options };
      return ok(next, "Saved. The points card is in the chat; ask the member to confirm or adjust.", pointsCard(next));
    }
    case "save_options": {
      const raw = Array.isArray(input.options) ? (input.options as { id?: string; label?: unknown; fresh?: unknown }[]) : [];
      const items = raw.map((o) => ({ id: typeof o.id === "string" ? o.id : undefined, label: text(o.label, 120), fresh: o.fresh === true })).filter((o) => o.label);
      if (items.length === 0) return err("No options given.");
      const options: Option[] = uniqueIds(items).map((o) => {
        const prev = r.options.find((p) => p.id === o.id);
        return { ...prev, id: o.id, label: o.label, fresh: o.fresh || undefined };
      });
      const next = { ...r, options };
      const check = checkStep(next, "options");
      return ok(next, check.ok ? "Saved. Options are complete." : `Saved. Still missing: ${check.missing}`);
    }
    case "save_odds": {
      const id = text(input.option_id, 40);
      const i = r.options.findIndex((o) => o.id === id);
      if (i < 0) return err(`No option with id "${id}". Ids: ${r.options.map((o) => o.id).join(", ")}.`);
      const o = { ...r.options[i] };
      if (input.scores && typeof input.scores === "object") {
        const scores = { ...(o.scores ?? {}) };
        for (const [k, v] of Object.entries(input.scores as Record<string, unknown>)) {
          if (!r.criteria.some((c) => c.id === k)) return err(`No criterion "${k}". Ids: ${r.criteria.map((c) => c.id).join(", ")}.`);
          const n = Number(v);
          if (!Number.isFinite(n) || n < 0 || n > 10) return err(`Scores are 0 to 10; "${k}" was ${String(v)}.`);
          scores[k] = n;
        }
        o.scores = scores;
      }
      if (input.p != null) {
        const p = Number(input.p);
        if (!Number.isFinite(p) || p < 0 || p > 1) return err(`p is a probability between 0 and 1; got ${String(input.p)}. If the member said a percentage, divide by 100.`);
        o.p = p;
      }
      if (input.gain != null) {
        const g = Number(input.gain);
        if (!Number.isFinite(g)) return err("gain must be a number in the decision's currency.");
        o.gain = g;
      }
      if (input.cost != null) {
        const c = Number(input.cost);
        if (!Number.isFinite(c) || c < 0) return err("cost is 0 or more: what the option costs whether or not it works.");
        o.cost = c;
      }
      // the new formula replaces any old-style numbers on this option
      if (o.p != null || o.gain != null || o.cost != null) {
        delete o.outcomes;
        delete o.gut;
      }
      const options = r.options.slice();
      options[i] = o;
      const next = { ...r, options };
      const check = checkStep(next, "odds");
      return ok(next, check.ok ? "Saved. All options have their numbers; the table is in the chat." : `Saved. Still missing: ${check.missing}`, optionsCard(next));
    }
    case "save_premortem": {
      const raw = Array.isArray(input.risks) ? (input.risks as { risk?: unknown; sign?: unknown }[]) : [];
      const premortem: Risk[] = raw.map((x) => ({ risk: text(x.risk, 300), sign: text(x.sign, 300) })).filter((x) => x.risk);
      if (!premortem.length) return err("No risks given.");
      const next = { ...r, premortem };
      const check = checkStep(next, "premortem");
      return ok(next, check.ok ? "Saved." : `Saved. Still missing: ${check.missing}`);
    }
    case "save_choice": {
      const choice = text(input.choice, 300) || r.choice;
      const tripwire = text(input.tripwire, 300) || r.tripwire;
      const decidingFact = text(input.deciding_fact, 300) || r.decidingFact;
      const servesWhy = text(input.serves_why, 500) || r.servesWhy;
      const emotionCheck = text(input.emotion_check, 500) || r.emotionCheck;
      const days = Number.isInteger(input.review_in_days) && (input.review_in_days as number) > 0 && (input.review_in_days as number) <= 730 ? (input.review_in_days as number) : 90;
      let next: DecisionRecord = { ...r, choice, tripwire, decidingFact, servesWhy, emotionCheck, reviewOn: addDays(today, days) };
      const check = checkStep(next, "decide");
      if (!check.ok) return ok(next, `Saved. Still missing: ${check.missing}`);
      if (r.step !== "decide") return ok(next, "Saved. The decide step is not current yet; finish the current step first.");
      next = { ...next, status: choice && tripwire ? "decided" : next.status, decidedAt: choice && tripwire ? new Date().toISOString() : next.decidedAt };
      return ok(next, `Saved. Look back on ${next.reviewOn}. Close in one line.`, {
        kind: "decided",
        choice: next.choice,
        tripwire: next.tripwire,
        decidingFact: next.decidingFact,
        reviewOn: next.reviewOn,
      });
    }
    case "next_step": {
      const check = checkStep(r, r.step);
      if (!check.ok) return err(`Refused: ${STEP_LABEL[r.step]} is not complete. ${check.missing}`);
      const step = nextStepAfter(r.tier, r.step);
      if (!step) return err("This is the last step. Save the choice with save_choice.");
      const next = { ...r, step };
      return ok(next, `Now on ${STEP_LABEL[step]}. Ask its first question.`, { kind: "step", step, label: STEP_LABEL[step] });
    }
    case "reopen_step": {
      const step = input.step as DecisionStep;
      const order = stepsFor(r.tier);
      if (!order.includes(step)) return err(`"${String(input.step)}" is not a step in this tier.`);
      if (order.indexOf(step) > order.indexOf(r.step)) return err("You can only reopen an earlier step. Use next_step to go forward.");
      const next = { ...r, step };
      return ok(next, `Reopened ${STEP_LABEL[step]}. Save the change, then carry on.`, { kind: "step", step, label: STEP_LABEL[step] });
    }
    default:
      return err(`Unknown tool ${name}.`);
  }
}
