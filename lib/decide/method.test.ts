import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { record } from "./fixtures.test-helper";
import { checkStep, nextStepAfter, progress, stepsFor } from "./method";
import { runTool } from "./tools";

const T = "2026-12-18";

describe("the method's order", () => {
  it("tier 1 walks all seven steps, tier 2 five, tier 3 one", () => {
    assert.deepEqual(stepsFor(1), ["noise", "goals", "points", "options", "odds", "premortem", "decide"]);
    assert.deepEqual(stepsFor(2), ["goals", "points", "options", "odds", "decide"]);
    assert.deepEqual(stepsFor(3), ["decide"]);
    assert.equal(nextStepAfter(2, "odds"), "decide");
    assert.equal(nextStepAfter(1, "decide"), null);
    assert.deepEqual(progress(record({ step: "options" })), { index: 4, total: 7 });
  });
});

describe("the server holds the step", () => {
  it("refuses next_step until the step's record is complete", () => {
    const r = record();
    const refused = runTool("next_step", {}, r, T);
    assert.ok(refused.isError);
    assert.match(refused.result, /Refused: Noise is not complete/);
    assert.equal(refused.record.step, "noise");
    const saved = runTool("save_noise", { note: "Ruled out partners; fears losing the brand." }, r, T).record;
    const moved = runTool("next_step", {}, saved, T);
    assert.equal(moved.record.step, "goals");
    assert.deepEqual(moved.card, { kind: "step", step: "goals", label: "Goals" });
  });
  it("save_points refuses a total that is not 100 and changes nothing", () => {
    const r = record({ step: "points" });
    const out = runTool("save_points", { criteria: [{ label: "Growth", points: 50 }, { label: "Cash", points: 45 }] }, r, T);
    assert.ok(out.isError);
    assert.match(out.result, /95, not 100/);
    assert.equal(out.changed, false);
  });
  it("save_points posts the bars card and the step passes", () => {
    const out = runTool("save_points", { criteria: [{ label: "Growth", points: 60 }, { label: "Family", points: 40 }] }, record({ step: "points" }), T);
    assert.deepEqual(out.card, { kind: "points", criteria: [{ label: "Growth", points: 60 }, { label: "Family", points: 40 }] });
    assert.ok(checkStep(out.record, "points").ok);
  });
  it("tier 2 keeps the top three", () =>
    assert.ok(runTool("save_points", { criteria: [25, 25, 25, 25].map((p, i) => ({ label: `c${i}`, points: p })) }, record({ tier: 2, step: "points" }), T).isError));
  it("options need three, one of them new", () => {
    let r = runTool("save_options", { options: [{ label: "Own office" }, { label: "Partner" }] }, record({ step: "options" }), T).record;
    assert.match((checkStep(r, "options") as { missing: string }).missing, /three/);
    r = runTool("save_options", { options: [{ label: "Own office" }, { label: "Partner" }, { label: "Do nothing" }] }, r, T).record;
    assert.match((checkStep(r, "options") as { missing: string }).missing, /new to the member/);
    r = runTool("save_options", { options: [{ label: "Own office" }, { label: "Partner" }, { label: "Do nothing" }, { label: "Remote team", fresh: true }] }, r, T).record;
    assert.ok(checkStep(r, "options").ok);
  });
  it("odds: probabilities must add to 1, then the table card appears", () => {
    const base = record({
      step: "odds",
      criteria: [{ id: "growth", label: "Growth", points: 100 }],
      options: [{ id: "own", label: "Own office" }],
    });
    const bad = runTool("save_odds", { option_id: "own", scores: { growth: 8 }, outcomes: [{ label: "best", value: 1, p: 0.5 }, { label: "worst", value: -1, p: 0.4 }] }, base, T);
    assert.ok(bad.isError);
    assert.match(bad.result, /0\.9, not 1/);
    const good = runTool("save_odds", { option_id: "own", scores: { growth: 8 }, outcomes: [{ label: "best", value: 100, p: 0.5 }, { label: "worst", value: -20, p: 0.5 }] }, base, T);
    assert.equal(good.card?.kind, "options");
    assert.deepEqual(good.card?.kind === "options" ? good.card.rows[0] : null, { id: "own", label: "Own office", fit: 8, ev: 40, gut: null });
    assert.ok(checkStep(good.record, "odds").ok);
  });
  it("changing points drops scores for criteria that no longer exist", () => {
    const r = record({ step: "points", criteria: [{ id: "a", label: "A", points: 100 }], options: [{ id: "o", label: "O", scores: { a: 5 } }] });
    const out = runTool("save_points", { criteria: [{ id: "b", label: "B", points: 100 }] }, r, T);
    assert.deepEqual(out.record.options[0].scores, {});
  });
  it("reopen goes back only, and only within the tier", () => {
    const r = record({ step: "odds" });
    assert.equal(runTool("reopen_step", { step: "points" }, r, T).record.step, "points");
    assert.ok(runTool("reopen_step", { step: "decide" }, r, T).isError);
    assert.ok(runTool("reopen_step", { step: "noise" }, record({ tier: 2, step: "odds" }), T).isError);
  });
  it("tier 3: a choice with a tripwire decides it, with a 90-day look-back", () => {
    const out = runTool("save_choice", { choice: "Switch CRM", tripwire: "Team hates it after a month" }, record({ tier: 3, step: "decide" }), T);
    assert.equal(out.record.status, "decided");
    assert.equal(out.record.reviewOn, "2027-03-18");
    assert.equal(out.card?.kind, "decided");
  });
  it("a choice without a tripwire is not a decision yet", () => {
    const out = runTool("save_choice", { choice: "Partner" }, record({ step: "decide" }), T);
    assert.equal(out.record.status, "open");
    assert.match(out.result, /Still missing/);
  });
});
