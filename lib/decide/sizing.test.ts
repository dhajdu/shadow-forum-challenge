import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { overrule, parseSizing, sizeDecision, type Sizing } from "./sizing";

const s = (over: Partial<Sizing>): Sizing => ({ undo: "costly", stake: "medium", affected: ["me"], deadline: "month", ...over });

describe("sizing", () => {
  it("hard to undo is tier 1, whatever else", () => assert.equal(sizeDecision(s({ undo: "hard", stake: "small" })).tier, 1));
  it("over 10% at stake is tier 1", () => assert.equal(sizeDecision(s({ undo: "easy", stake: "large" })).tier, 1));
  it("costly, real money and family is tier 1", () => assert.equal(sizeDecision(s({ affected: ["me", "family"] })).tier, 1));
  it("costly, real money, just me is tier 2", () => assert.equal(sizeDecision(s({})).tier, 2));
  it("easy, small, mostly me is tier 3", () => assert.equal(sizeDecision(s({ undo: "easy", stake: "small", affected: ["me", "team"] })).tier, 3));
  it("easy and small but touching family is tier 2", () => assert.equal(sizeDecision(s({ undo: "easy", stake: "small", affected: ["family"] })).tier, 2));
  it("explains itself in one line", () =>
    assert.equal(sizeDecision(s({ undo: "hard", stake: "large", affected: ["team", "family"] })).why, "Hard to undo, over 10% at stake, touches team and family."));
  it("a tier 1 due today says it will keep it tight", () => assert.match(sizeDecision(s({ undo: "hard", deadline: "today" })).why, /keep it tight/));
  it("overrule moves one tier and stops at the ends", () => {
    assert.equal(overrule(1, "smaller"), 2);
    assert.equal(overrule(3, "smaller"), 3);
    assert.equal(overrule(2, "bigger"), 1);
    assert.equal(overrule(1, "bigger"), 1);
  });
  it("parseSizing refuses missing, unknown or empty answers and dedupes", () => {
    assert.equal(parseSizing(null), null);
    assert.equal(parseSizing({ undo: "never", stake: "small", affected: ["me"], deadline: "today" }), null);
    assert.equal(parseSizing({ undo: "easy", stake: "small", affected: [], deadline: "today" }), null);
    assert.equal(parseSizing({ undo: "easy", stake: "small", affected: ["me", "boss"], deadline: "today" }), null);
    assert.deepEqual(parseSizing({ undo: "easy", stake: "small", affected: ["me", "me"], deadline: "today" })?.affected, ["me"]);
  });
});
