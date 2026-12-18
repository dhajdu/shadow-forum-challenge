import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { band, parseLookBack, pattern, verdict } from "@/lib/decide/lookback";
import { draftBrief, parseBrief } from "@/lib/decide/brief";

describe("look-back", () => {
  it("WHOOP bands: red under 34, yellow under 67, green above", () => {
    assert.equal(band(0), "red");
    assert.equal(band(33), "red");
    assert.equal(band(34), "yellow");
    assert.equal(band(66), "yellow");
    assert.equal(band(67), "green");
    assert.equal(band(null), null);
  });

  it("needs the outcome and both ratings as whole numbers 1–5", () => {
    assert.deepEqual(parseLookBack({ outcome: " Sold. ", outcomeRating: 2, processRating: 5 }), { outcome: "Sold.", outcomeRating: 2, processRating: 5 });
    assert.equal(parseLookBack({ outcome: "x", outcomeRating: 0, processRating: 5 }), null);
    assert.equal(parseLookBack({ outcome: "x", outcomeRating: 3.5, processRating: 5 }), null);
    assert.equal(parseLookBack({ outcome: "", outcomeRating: 3, processRating: 3 }), null);
  });

  it("keeps outcome and process apart", () => {
    assert.match(verdict(1, 5), /Good process, bad luck/);
    assert.match(verdict(5, 1), /rushed process/);
  });

  it("pattern: fast tier 1s versus slept-on, red days versus the rest", () => {
    const at = (h: number) => new Date(Date.UTC(2026, 0, 1, h)).toISOString();
    const rows = pattern([
      { tier: 1, outcome_rating: 2, process_rating: 2, recovery_on_decision: 20, created_at: at(0), decided_at: at(2) },
      { tier: 1, outcome_rating: 4, process_rating: 5, recovery_on_decision: 80, created_at: at(0), decided_at: at(50) },
      { tier: 2, outcome_rating: 4, process_rating: 4, recovery_on_decision: null, created_at: at(0), decided_at: at(1) },
      { tier: 1, outcome_rating: null, process_rating: null, recovery_on_decision: 10, created_at: at(0), decided_at: at(1) }, // not reviewed: left out
    ]);
    assert.deepEqual(
      rows.map((r) => [r.label, r.count, r.outcome, r.process]),
      [
        ["Tier 1, decided within a day", 1, 2, 2],
        ["Tier 1, slept on it", 1, 4, 5],
        ["Decided on a red recovery day", 1, 2, 2],
        ["Decided on a yellow or green day", 1, 4, 5],
      ]
    );
  });
});

describe("forum brief", () => {
  const r = {
    title: "Sell the warehouse",
    goals: "Free cash for the new line.",
    sizing: { undo: "hard" as const, stake: "large" as const, affected: ["me" as const, "family" as const], deadline: "month" as const },
    options: [{ label: "Sell" }, { label: "Keep" }, { label: "Lease it out" }],
    choice: "Lease it out",
  };

  it("drafts only the title, goals, sizing, option names and choice", () => {
    const b = draftBrief(r);
    assert.equal(b.issue, "Sell the warehouse?");
    assert.equal(b.background, "Free cash for the new line.");
    assert.equal(b.stake, "Hard to undo, over 10% of the company or my wealth, affects my family.");
    assert.equal(b.considered, "Sell; Keep; Lease it out");
    assert.equal(b.leaning, "Lease it out");
    assert.equal(b.ask, "");
    assert.equal(b.deadline, "This month");
  });

  it("needs the issue and the ask; trims and caps every field", () => {
    assert.equal(parseBrief({ ...draftBrief(r) }), null);
    const ok = parseBrief({ ...draftBrief(r), ask: "  Who has leased a building?  ", background: "x".repeat(5000), extra: "dropped" });
    assert.equal(ok?.ask, "Who has leased a building?");
    assert.equal(ok?.background.length, 1200);
    assert.equal((ok as Record<string, unknown>).extra, undefined);
  });
});
