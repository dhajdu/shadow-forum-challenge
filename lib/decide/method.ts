// The method's order and each step's "done when" test. The server holds the
// current step and refuses next_step until this says the step is complete, so
// the method holds even if the model wanders. The words (questions, nudges,
// turn budget) live in the decision_method_steps table.
import type { DecisionStep } from "@/lib/database.types";
import { EvError, checkPoints, checkProbabilities } from "@/lib/decide/ev";
import type { DecisionRecord } from "@/lib/decide/record";
import type { Tier } from "@/lib/decide/sizing";

export const ALL_STEPS: DecisionStep[] = ["noise", "goals", "points", "options", "odds", "premortem", "decide"];

export const STEP_LABEL: Record<DecisionStep, string> = {
  noise: "Noise",
  goals: "Goals",
  points: "Points",
  options: "Options",
  odds: "Odds",
  premortem: "Premortem",
  decide: "Decide",
};

const BY_TIER: Record<Tier, DecisionStep[]> = {
  1: ALL_STEPS,
  2: ["goals", "points", "options", "odds", "decide"],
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
      return has(r.noise) ? { ok: true } : fail("Save a note of the story, the fear and what was ruled out (save_noise).");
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
      if (r.tier === 2) {
        const missing = r.options.filter((o) => o.gut == null || o.gut < 0 || o.gut > 1);
        return missing.length ? fail(`No gut probability yet for: ${missing.map((o) => `"${o.label}"`).join(", ")}.`) : { ok: true };
      }
      for (const o of r.options) {
        const unscored = r.criteria.filter((c) => o.scores?.[c.id] == null);
        if (unscored.length) return fail(`"${o.label}" has no 0–10 score for ${unscored.map((c) => `"${c.label}"`).join(", ")}.`);
        try {
          checkProbabilities(o.outcomes ?? [], `"${o.label}"`);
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
      if (has(r.choice) && has(r.tripwire)) return { ok: true };
      if (has(r.decidingFact)) return { ok: true };
      return fail("A choice with a tripwire, or the one fact that would decide it (save_choice).");
    }
  }
}

/** Where the member is: "step 4 of 7". */
export function progress(r: Pick<DecisionRecord, "tier" | "step">): { index: number; total: number } {
  const s = BY_TIER[r.tier];
  return { index: Math.max(0, s.indexOf(r.step)) + 1, total: s.length };
}
