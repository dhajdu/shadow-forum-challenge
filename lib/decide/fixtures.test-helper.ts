// Shared fixtures for the decide tests (not a test file itself).
import type { MethodStep } from "./prompt";
import type { DecisionRecord } from "./record";

export const METHOD: MethodStep[] = (["noise", "goals", "points", "options", "odds", "premortem", "decide"] as const).map((key) => ({
  key,
  label: key,
  method: `${key} method`,
  purpose: `${key} purpose`,
  done_when: `${key} done when`,
  questions: [`${key} first question?`, `${key} second question?`],
  tier2_questions: key === "decide" ? ["What would you pick if you had to decide now?"] : [],
  nudges: [`${key} nudge`],
  turn_budget: 3,
}));

export const record = (over: Partial<DecisionRecord> = {}): DecisionRecord => ({
  id: "d1",
  title: "Open a Hanoi office",
  tier: 1,
  status: "open",
  step: "noise",
  sizing: { undo: "hard", stake: "large", affected: ["team", "family"], deadline: "month", computed_tier: 1 },
  unit: "USD",
  noise: null,
  why: null,
  triggers: [],
  neutral: null,
  goals: null,
  criteria: [],
  options: [],
  premortem: [],
  choice: null,
  tripwire: null,
  decidingFact: null,
  servesWhy: null,
  emotionCheck: null,
  recovery: null,
  decidedAt: null,
  reviewOn: null,
  outcome: null,
  outcomeRating: null,
  processRating: null,
  createdAt: "2026-12-18T00:00:00Z",
  updatedAt: "2026-12-18T00:00:00Z",
  ...over,
});
