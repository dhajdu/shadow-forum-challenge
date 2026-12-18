// A decision as the server works with it (decrypted), and the mapping to and from
// its row, where every word is ciphertext and every number is plain.
import type { Database, DecisionStatus, DecisionStep, Json } from "@/lib/database.types";
import type { Criterion, Option } from "@/lib/decide/ev";
import type { Sizing, Tier } from "@/lib/decide/sizing";
import { dec, decJson, decOpt, enc, encJson, encOpt } from "@/lib/decide/crypto";

export type Risk = { risk: string; sign: string };
/** An emotional trigger Coach named, and the member's words it heard it in. */
export type Trigger = { trigger: string; heard: string };

export type DecisionRecord = {
  id: string;
  title: string;
  tier: Tier;
  status: DecisionStatus;
  step: DecisionStep;
  sizing: (Partial<Sizing> & { computed_tier?: Tier }) | null;
  unit: string;
  noise: string | null;
  why: string | null; // the real reason underneath: a value or a need
  triggers: Trigger[];
  neutral: string | null; // the decision restated without the emotion
  goals: string | null;
  criteria: Criterion[];
  options: Option[];
  premortem: Risk[];
  choice: string | null;
  tripwire: string | null;
  decidingFact: string | null;
  servesWhy: string | null; // at Decide: how the choice serves the why
  emotionCheck: string | null; // at Decide: whether a named emotion is driving the choice
  recovery: number | null;
  decidedAt: string | null;
  reviewOn: string | null;
  outcome: string | null;
  outcomeRating: number | null;
  processRating: number | null;
  createdAt: string;
  updatedAt: string;
};

export type DecisionRow = Database["public"]["Tables"]["decisions"]["Row"];
export type DecisionUpdate = Database["public"]["Tables"]["decisions"]["Update"];

type StoredCriterion = { id: string; label_enc: string; points: number };
type StoredOption = {
  id: string;
  label_enc: string;
  fresh?: boolean;
  scores?: Record<string, number>;
  p?: number;
  gain?: number;
  cost?: number;
  outcomes?: { label_enc: string; value: number; p: number }[];
  gut?: number;
};

export function fromRow(r: DecisionRow): DecisionRecord {
  const criteria = ((r.criteria ?? []) as StoredCriterion[]).map((c) => ({ id: c.id, label: dec(c.label_enc), points: c.points }));
  const options = ((r.options ?? []) as StoredOption[]).map((o) => ({
    id: o.id,
    label: dec(o.label_enc),
    fresh: o.fresh,
    scores: o.scores,
    p: o.p,
    gain: o.gain,
    cost: o.cost,
    outcomes: o.outcomes?.map((x) => ({ label: dec(x.label_enc), value: x.value, p: x.p })),
    gut: o.gut,
  }));
  return {
    id: r.id,
    title: dec(r.title_enc),
    tier: r.tier,
    status: r.status,
    step: r.step,
    sizing: (r.sizing ?? null) as DecisionRecord["sizing"],
    unit: r.unit,
    noise: decOpt(r.noise_enc),
    why: decOpt(r.why_enc),
    triggers: decJson<Trigger[]>(r.triggers_enc, []),
    neutral: decOpt(r.neutral_enc),
    goals: decOpt(r.goals_enc),
    criteria,
    options,
    premortem: decJson<Risk[]>(r.premortem_enc, []),
    choice: decOpt(r.choice_enc),
    tripwire: decOpt(r.tripwire_enc),
    decidingFact: decOpt(r.deciding_fact_enc),
    servesWhy: decOpt(r.serves_why_enc),
    emotionCheck: decOpt(r.emotion_check_enc),
    recovery: r.recovery_on_decision,
    decidedAt: r.decided_at,
    reviewOn: r.review_on,
    outcome: decOpt(r.outcome_enc),
    outcomeRating: r.outcome_rating,
    processRating: r.process_rating,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/** The row update for a change to the record. Only the keys present in `p` are written. */
export function toUpdate(p: Partial<DecisionRecord>): DecisionUpdate {
  const u: DecisionUpdate = { updated_at: new Date().toISOString() };
  if (p.title !== undefined) u.title_enc = enc(p.title);
  if (p.tier !== undefined) u.tier = p.tier;
  if (p.status !== undefined) u.status = p.status;
  if (p.step !== undefined) u.step = p.step;
  if (p.unit !== undefined) u.unit = p.unit;
  if (p.noise !== undefined) u.noise_enc = encOpt(p.noise);
  if (p.why !== undefined) u.why_enc = encOpt(p.why);
  if (p.triggers !== undefined) u.triggers_enc = p.triggers.length ? encJson(p.triggers) : null;
  if (p.neutral !== undefined) u.neutral_enc = encOpt(p.neutral);
  if (p.goals !== undefined) u.goals_enc = encOpt(p.goals);
  if (p.criteria !== undefined) u.criteria = p.criteria.map((c) => ({ id: c.id, label_enc: enc(c.label), points: c.points })) as NonNullable<Json>;
  if (p.options !== undefined) {
    u.options = p.options.map((o) => ({
      id: o.id,
      label_enc: enc(o.label),
      ...(o.fresh ? { fresh: true } : {}),
      ...(o.scores ? { scores: o.scores } : {}),
      ...(o.p != null ? { p: o.p } : {}),
      ...(o.gain != null ? { gain: o.gain } : {}),
      ...(o.cost != null ? { cost: o.cost } : {}),
      ...(o.outcomes ? { outcomes: o.outcomes.map((x) => ({ label_enc: enc(x.label), value: x.value, p: x.p })) } : {}),
      ...(o.gut != null ? { gut: o.gut } : {}),
    })) as NonNullable<Json>;
  }
  if (p.premortem !== undefined) u.premortem_enc = p.premortem.length ? encJson(p.premortem) : null;
  if (p.choice !== undefined) u.choice_enc = encOpt(p.choice);
  if (p.tripwire !== undefined) u.tripwire_enc = encOpt(p.tripwire);
  if (p.decidingFact !== undefined) u.deciding_fact_enc = encOpt(p.decidingFact);
  if (p.servesWhy !== undefined) u.serves_why_enc = encOpt(p.servesWhy);
  if (p.emotionCheck !== undefined) u.emotion_check_enc = encOpt(p.emotionCheck);
  if (p.recovery !== undefined) u.recovery_on_decision = p.recovery;
  if (p.decidedAt !== undefined) u.decided_at = p.decidedAt;
  if (p.reviewOn !== undefined) u.review_on = p.reviewOn;
  if (p.outcome !== undefined) u.outcome_enc = encOpt(p.outcome);
  if (p.outcomeRating !== undefined) u.outcome_rating = p.outcomeRating;
  if (p.processRating !== undefined) u.process_rating = p.processRating;
  return u;
}
