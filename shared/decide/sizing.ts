// Step 0: four taps size a decision into a tier, so nobody spends tier 1 thinking
// on a tier 3 call. Code decides the tier; the member can overrule it.

export type Undo = "easy" | "costly" | "hard";
export type Stake = "small" | "medium" | "large"; // <1%, 1–10%, >10% of the company or personal wealth
export type Affected = "me" | "team" | "family";
export type Deadline = "today" | "week" | "month" | "later";
export type Tier = 1 | 2 | 3;

export type Sizing = { undo: Undo; stake: Stake; affected: Affected[]; deadline: Deadline };
export type SizingResult = { tier: Tier; why: string };

export const UNDO: Record<Undo, string> = { easy: "Easily", costly: "Costly", hard: "Hardly" };
export const STAKE: Record<Stake, string> = { small: "<1%", medium: "1–10%", large: ">10%" };
export const AFFECTED: Record<Affected, string> = { me: "Me", team: "Team", family: "Family" };
export const DEADLINE: Record<Deadline, string> = { today: "Today", week: "This week", month: "This month", later: "Later" };

export const TIER_NAME: Record<Tier, string> = { 1: "Full process", 2: "Think lightly", 3: "Just decide" };

const oneOf = <K extends string>(v: unknown, keys: Record<K, string>): v is K => typeof v === "string" && v in keys;

/** Validates untrusted input (a request body). Returns null when anything is missing or unknown. */
export function parseSizing(v: unknown): Sizing | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!oneOf(o.undo, UNDO) || !oneOf(o.stake, STAKE) || !oneOf(o.deadline, DEADLINE)) return null;
  if (!Array.isArray(o.affected) || o.affected.length === 0 || !o.affected.every((a) => oneOf(a, AFFECTED))) return null;
  const affected = [...new Set(o.affected as Affected[])];
  return { undo: o.undo, stake: o.stake, affected, deadline: o.deadline };
}

/**
 * Tier 1: hard to undo, or over 10% at stake, or costly to undo with real money and family affected.
 * Tier 3: easy to undo, under 1% at stake, and family not affected.
 * Everything else is tier 2.
 */
export function sizeDecision(s: Sizing): SizingResult {
  const family = s.affected.includes("family");
  const team = s.affected.includes("team");
  let tier: Tier;
  if (s.undo === "hard" || s.stake === "large" || (s.undo === "costly" && s.stake === "medium" && family)) tier = 1;
  else if (s.undo === "easy" && s.stake === "small" && !family) tier = 3;
  else tier = 2;

  const parts = [
    s.undo === "hard" ? "Hard to undo" : s.undo === "costly" ? "Costly to undo" : "Easy to undo",
    s.stake === "large" ? "over 10% at stake" : s.stake === "medium" ? "1–10% at stake" : "under 1% at stake",
    family && team ? "touches team and family" : family ? "touches family" : team ? "touches the team" : "mostly you",
  ];
  let why = `${parts.join(", ")}.`;
  if (tier === 1 && s.deadline === "today") why += " Due today, so we'll keep it tight.";
  return { tier, why };
}

/** The member overrules the tier by one step at a time ("It's smaller" / "It's bigger"). */
export function overrule(tier: Tier, direction: "smaller" | "bigger"): Tier {
  return (direction === "smaller" ? Math.min(3, tier + 1) : Math.max(1, tier - 1)) as Tier;
}
