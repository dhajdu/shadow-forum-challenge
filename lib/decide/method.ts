// The method's order and each step's "done when" test. The server holds the
// current step and refuses next_step until this says the step is complete, so
// the method holds even if the model wanders. The words (questions, nudges,
// turn budget) live in the decision_method_steps table.
import type { DecisionStep } from "@/lib/database.types";
import { EvError, checkPGC, checkPoints } from "@/lib/decide/ev";
import type { DecisionRecord } from "@/lib/decide/record";
import type { Tier } from "@/lib/decide/sizing";

export const ALL_STEPS: DecisionStep[] = ["noise", "goals", "points", "options", "odds", "premortem", "decide"];

export const STEP_LABEL: Record<DecisionStep, string> = {
  noise: "Why", // key stays "noise": the why, with the emotion taken out
  goals: "Goals",
  points: "Points",
  options: "Options",
  odds: "Odds",
  premortem: "Premortem",
  decide: "Decide",
};

const BY_TIER: Record<Tier, DecisionStep[]> = {
  1: ALL_STEPS,
  2: ["noise", "goals", "points", "options", "odds", "decide"],
  3: ["decide"],
};

export const stepsFor = (tier: Tier) => BY_TIER[tier];
export const firstStep = (tier: Tier) => BY_TIER[tier][0];

export function nextStepAfter(tier: Tier, step: DecisionStep): DecisionStep | null {
  const s = BY_TIER[tier];
  const i = s.indexOf(step);
  return i >= 0 && i < s.length - 1 ? s[i + 1] : null;
}

export type Check = { ok: true } | { ok: false; missing: string };

const has = (s: string | null | undefined) => !!s && s.trim().length > 0;

/** Whether a step's record is complete, and if not, what is missing (shown to the model). */
export function checkStep(r: DecisionRecord, step: DecisionStep): Check {
  const fail = (missing: string): Check => ({ ok: false, missing });
  switch (step) {
    case "noise":
      if (r.tier === 1 && !has(r.noise)) return fail("Save the story the member is telling themselves and the fear underneath it (save_why, note).");
      if (!has(r.why)) return fail("Ladder to the why: ask why it matters until the answer is a value or a need, then save it (save_why, why).");
      if (!has(r.neutral)) return fail("Name any emotional triggers you heard, then have the member restate the decision without the emotion (save_why, triggers and neutral).");
      return { ok: true };
    case "goals":
      return has(r.goals) ? { ok: true } : fail("Save what success looks like and which goals this serves and risks (save_goals).");
    case "points": {
      if (r.criteria.length < 2) return fail("Name at least two things that matter (save_points).");
      if (r.tier === 2 && r.criteria.length > 3) return fail("Tier 2 keeps the top three things that matter.");
      try {
        checkPoints(r.criteria);
      } catch (e) {
        return fail((e as EvError).message);
      }
      return { ok: true };
    }
    case "options": {
      if (r.options.length < 3) return fail(`At least three options; there are ${r.options.length}.`);
      if (!r.options.some((o) => o.fresh)) return fail("One option must be new to the member (mark it fresh).");
      return { ok: true };
    }
    case "odds": {
      for (const o of r.options) {
        if (r.tier === 1) {
          const unscored = r.criteria.filter((c) => o.scores?.[c.id] == null);
          if (unscored.length) return fail(`"${o.label}" has no 0–10 score for ${unscored.map((c) => `"${c.label}"`).join(", ")}.`);
        }
        try {
          checkPGC(o);
        } catch (e) {
          return fail((e as EvError).message);
        }
      }
      return { ok: true };
    }
    case "premortem": {
      if (r.premortem.length === 0) return fail("At least one risk from the premortem (save_premortem).");
      const noSign = r.premortem.filter((x) => !has(x.sign));
      return noSign.length ? fail(`Every risk needs an early sign; missing for "${noSign[0].risk}".`) : { ok: true };
    }
    case "decide": {
      if (has(r.decidingFact) && !has(r.choice)) return { ok: true };
      if (!has(r.choice) || !has(r.tripwire)) return fail("A choice with a tripwire, or the one fact that would decide it (save_choice).");
      if (has(r.why) && !has(r.servesWhy)) return fail(`Ask how the choice serves the why ("${r.why}") and save the answer (save_choice, serves_why).`);
      if (r.triggers.length && !has(r.emotionCheck))
        return fail(`Ask whether any of the feelings named earlier (${r.triggers.map((t) => t.trigger).join(", ")}) is driving this choice, and save the answer (save_choice, emotion_check).`);
      return { ok: true };
    }
  }
}

/** Where the member is: "step 4 of 7". */
export function progress(r: Pick<DecisionRecord, "tier" | "step">): { index: number; total: number } {
  const s = BY_TIER[r.tier];
  return { index: Math.max(0, s.indexOf(r.step)) + 1, total: s.length };
}
