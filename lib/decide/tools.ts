// The tools Coach fills the record with. Each runs in code against the record and
// returns a result for the model (and sometimes a card for the chat). next_step is
// the gate: it is refused until the current step's done-when test passes.
import type Anthropic from "@anthropic-ai/sdk";
import type { DecisionStep } from "@/lib/database.types";
import { EvError, checkPoints, checkProbabilities, optionsTable, type Criterion, type Option, type Row } from "@/lib/decide/ev";
import { ALL_STEPS, STEP_LABEL, checkStep, nextStepAfter, stepsFor } from "@/lib/decide/method";
import type { DecisionRecord, Risk } from "@/lib/decide/record";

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
    name: "save_noise",
    description: "Noise step: save a short note of the story the member is telling themselves, the main fear, and what they have ruled out and why. Replaces the note.",
    input_schema: { type: "object", properties: { note: str }, required: ["note"] },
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
      "Odds step, one option at a time. Tier 1: scores (criterion id → 0..10) and outcomes (best, likely, worst: value in the decision's currency, probability p; p must add to 1). Tier 2: gut, the probability it works (0..1). Merges into the option. Posts the options card.",
    input_schema: {
      type: "object",
      properties: {
        option_id: str,
        scores: { type: "object", additionalProperties: num },
        outcomes: { type: "array", items: { type: "object", properties: { label: str, value: num, p: num }, required: ["label", "value", "p"] } },
        gut: num,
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
      "Decide step: save the choice and its tripwire, or the one fact that would decide it. review_in_days sets the look-back (default 90). Saving a choice with a tripwire, or a deciding fact, completes the decision.",
    input_schema: {
      type: "object",
      properties: { choice: str, tripwire: str, deciding_fact: str, review_in_days: { type: "integer" } },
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
    case "save_noise": {
      const note = text(input.note);
      return note ? ok({ ...r, noise: note }, "Saved.") : err("The note is empty.");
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
      if (Array.isArray(input.outcomes)) {
        const outcomes = (input.outcomes as { label?: unknown; value?: unknown; p?: unknown }[]).map((x) => ({ label: text(x.label, 80) || "outcome", value: Number(x.value), p: Number(x.p) }));
        if (outcomes.some((x) => !Number.isFinite(x.value))) return err("Every outcome needs a numeric value.");
        try {
          checkProbabilities(outcomes, `"${o.label}"`);
        } catch (e) {
          return err((e as EvError).message);
        }
        o.outcomes = outcomes;
      }
      if (input.gut != null) {
        const g = Number(input.gut);
        if (!Number.isFinite(g) || g < 0 || g > 1) return err("gut is a probability between 0 and 1.");
        o.gut = g;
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
      const days = Number.isInteger(input.review_in_days) && (input.review_in_days as number) > 0 && (input.review_in_days as number) <= 730 ? (input.review_in_days as number) : 90;
      let next: DecisionRecord = { ...r, choice, tripwire, decidingFact, reviewOn: addDays(today, days) };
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
