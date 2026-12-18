// The look-back: outcome and process rated apart, since a good decision can meet
// bad luck. Also the member's own pattern across reviewed decisions, and the
// WHOOP recovery band used for the red-day "sleep on it" prompt.

export type Band = "red" | "yellow" | "green";

/** WHOOP's recovery bands: red 0–33, yellow 34–66, green 67–100. */
export function band(recovery: number | null | undefined): Band | null {
  if (recovery == null || !Number.isFinite(recovery)) return null;
  return recovery < 34 ? "red" : recovery < 67 ? "yellow" : "green";
}

export type LookBack = { outcome: string; outcomeRating: number; processRating: number };

export function parseLookBack(v: unknown): LookBack | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const outcome = typeof o.outcome === "string" ? o.outcome.trim().slice(0, 4000) : "";
  const rating = (x: unknown) => (Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 5 ? (x as number) : null);
  const outcomeRating = rating(o.outcomeRating);
  const processRating = rating(o.processRating);
  if (!outcome || outcomeRating == null || processRating == null) return null;
  return { outcome, outcomeRating, processRating };
}

/** One line that separates the way they decided from how it turned out. */
export function verdict(outcome: number, process: number): string {
  const good = (n: number) => n >= 4;
  const bad = (n: number) => n <= 2;
  if (good(process) && bad(outcome)) return "Good process, bad luck. That's allowed.";
  if (good(process) && !good(outcome)) return "Good process, average luck. That's allowed.";
  if (good(process)) return "Good process, good outcome.";
  if (bad(process) && good(outcome)) return "A good outcome from a rushed process. Worth noticing what you skipped.";
  if (bad(process)) return "The process let you down. What would you do differently?";
  return "A middling call, either way. What would have made the process better?";
}

export type PatternRow = { label: string; count: number; outcome: number | null; process: number | null };
type Reviewed = { tier: number; outcome_rating: number | null; process_rating: number | null; recovery_on_decision: number | null; created_at: string; decided_at: string | null };

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

function row(label: string, xs: Reviewed[]): PatternRow {
  return {
    label,
    count: xs.length,
    outcome: avg(xs.map((x) => x.outcome_rating!).filter((n) => n != null)),
    process: avg(xs.map((x) => x.process_rating!).filter((n) => n != null)),
  };
}

/**
 * The member's own pattern across reviewed decisions: tier 1s decided within a day
 * versus slower, and decisions made on red recovery days versus the rest. Rows with
 * no decisions are left out.
 */
export function pattern(decisions: Reviewed[]): PatternRow[] {
  const reviewed = decisions.filter((d) => d.outcome_rating != null && d.process_rating != null);
  const t1 = reviewed.filter((d) => d.tier === 1 && d.decided_at);
  const fast = (d: Reviewed) => new Date(d.decided_at!).getTime() - new Date(d.created_at).getTime() < 86_400_000;
  const withRecovery = reviewed.filter((d) => d.recovery_on_decision != null);
  return [
    row("Tier 1, decided within a day", t1.filter(fast)),
    row("Tier 1, slept on it", t1.filter((d) => !fast(d))),
    row("Decided on a red recovery day", withRecovery.filter((d) => band(d.recovery_on_decision) === "red")),
    row("Decided on a yellow or green day", withRecovery.filter((d) => band(d.recovery_on_decision) !== "red")),
  ].filter((r) => r.count > 0);
}
