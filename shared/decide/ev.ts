// All of Coach's arithmetic. The model never adds anything up: it fills the record
// through tools, and these functions refuse to run until the inputs are whole.

export type Criterion = { id: string; label: string; points: number };
export type Outcome = { label: string; value: number; p: number };
export type Option = {
  id: string;
  label: string;
  fresh?: boolean; // one the member had not thought of
  scores?: Record<string, number>; // criterion id → 0..10
  p?: number; // probability it works, 0..1
  gain?: number; // what it gains if it works, in the decision's currency
  cost?: number; // what it costs either way, 0 or more
  outcomes?: Outcome[]; // legacy (before 0043): best/likely/worst
  gut?: number; // legacy (before 0043): tier 2 probability it works
};
export type Row = { id: string; label: string; fit: number | null; ev: number | null; p: number | null; gain: number | null; cost: number | null };

export class EvError extends Error {}

const EPS = 1e-6;

/** Points must be whole numbers, none negative, adding to exactly 100. */
export function checkPoints(criteria: Pick<Criterion, "label" | "points">[]): void {
  if (criteria.length === 0) throw new EvError("No points yet.");
  for (const c of criteria) {
    if (!Number.isInteger(c.points) || c.points < 0) throw new EvError(`"${c.label}" needs a whole number of points, 0 or more.`);
  }
  const total = criteria.reduce((a, c) => a + c.points, 0);
  if (total !== 100) throw new EvError(`Points total ${total}, not 100. Ask the member where the ${total < 100 ? `other ${100 - total}` : `extra ${total - 100}`} should go.`);
}

/** Probabilities must each be 0..1 and add to exactly 1. */
export function checkProbabilities(outcomes: Pick<Outcome, "p">[], what = "This option"): void {
  if (outcomes.length === 0) throw new EvError(`${what} has no outcomes yet.`);
  for (const o of outcomes) {
    if (!Number.isFinite(o.p) || o.p < 0 || o.p > 1) throw new EvError(`${what}: every probability must be between 0 and 1.`);
  }
  const total = outcomes.reduce((a, o) => a + o.p, 0);
  if (Math.abs(total - 1) > EPS) throw new EvError(`${what}: probabilities add to ${round(total, 2)}, not 1. Ask the member which to change.`);
}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/** Weighted fit, 0..10: each criterion's score weighted by its points. */
export function fit(option: Option, criteria: Criterion[]): number {
  checkPoints(criteria);
  let sum = 0;
  for (const c of criteria) {
    const s = option.scores?.[c.id];
    if (s == null || !Number.isFinite(s) || s < 0 || s > 10) throw new EvError(`"${option.label}" has no 0–10 score for "${c.label}".`);
    sum += c.points * s;
  }
  return round(sum / 100, 1);
}

/** Checks one option's probability, gain and cost; throws with what is wrong. */
export function checkPGC(option: Pick<Option, "label" | "p" | "gain" | "cost">): void {
  const { label, p, gain, cost } = option;
  if (p == null || !Number.isFinite(p) || p < 0 || p > 1) throw new EvError(`"${label}" needs a probability it works, between 0 and 1.`);
  if (gain == null || !Number.isFinite(gain)) throw new EvError(`"${label}" needs a gain if it works.`);
  if (cost == null || !Number.isFinite(cost) || cost < 0) throw new EvError(`"${label}" needs a cost (0 or more).`);
}

/**
 * Expected value, simplified: probability × gain − cost. The cost is paid whether or
 * not the option works; the gain only arrives if it does. Decisions from before this
 * formula keep their best/likely/worst outcomes and are valued the old way.
 */
export function expectedValue(option: Option): number {
  if (option.p != null || option.gain != null || option.cost != null || !option.outcomes?.length) {
    checkPGC(option);
    return round(option.p! * option.gain! - option.cost!, 2);
  }
  const outcomes = option.outcomes;
  checkProbabilities(outcomes, `"${option.label}"`);
  for (const o of outcomes) if (!Number.isFinite(o.value)) throw new EvError(`"${option.label}": every outcome needs a value.`);
  return round(outcomes.reduce((a, o) => a + o.p * o.value, 0), 2);
}

/**
 * The options table, for the card. Fit and EV are null where the member has not
 * given the numbers yet; the table never guesses. Points must already total 100.
 */
export function optionsTable(criteria: Criterion[], options: Option[]): Row[] {
  checkPoints(criteria);
  return options.map((o) => {
    let f: number | null = null;
    let ev: number | null = null;
    try {
      f = fit(o, criteria);
    } catch {}
    try {
      ev = expectedValue(o);
    } catch {}
    const prob = o.p ?? o.gut;
    const p = prob != null && Number.isFinite(prob) && prob >= 0 && prob <= 1 ? prob : null;
    const num = (n: number | undefined) => (n != null && Number.isFinite(n) ? n : null);
    return { id: o.id, label: o.label, fit: f, ev, p, gain: num(o.gain), cost: num(o.cost) };
  });
}

/** "+$180k", "−$40k", "$0", in the decision's currency. */
export function formatMoney(n: number, unit = "USD"): string {
  let s: string;
  try {
    s = new Intl.NumberFormat("en-US", { style: "currency", currency: unit, notation: "compact", maximumFractionDigits: 1 }).format(Math.abs(n));
  } catch {
    s = `${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(Math.abs(n))} ${unit}`;
  }
  return n > 0 ? `+${s}` : n < 0 ? `−${s}` : s;
}
