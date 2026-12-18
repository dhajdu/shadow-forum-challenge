import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { record } from "./fixtures.test-helper";
import { checkStep, nextStepAfter, progress, stepsFor } from "./method";
import { runTool } from "./tools";

const T = "2026-12-18";

describe("the method's order", () => {
  it("tier 1 walks all seven steps, tier 2 six (the why included), tier 3 one", () => {
    assert.deepEqual(stepsFor(1), ["noise", "goals", "points", "options", "odds", "premortem", "decide"]);
    assert.deepEqual(stepsFor(2), ["noise", "goals", "points", "options", "odds", "decide"]);
    assert.deepEqual(stepsFor(3), ["decide"]);
    assert.equal(nextStepAfter(2, "odds"), "decide");
    assert.equal(nextStepAfter(1, "decide"), null);
    assert.deepEqual(progress(record({ step: "options" })), { index: 4, total: 7 });
  });
});

describe("the why step", () => {
  it("needs the why and the neutral restatement; a note alone is not enough", () => {
    let r = runTool("save_why", { note: "Fears losing the brand." }, record(), T).record;
    assert.match((checkStep(r, "noise") as { missing: string }).missing, /Ladder to the why/);
    r = runTool("save_why", { why: "Freedom: time at home." }, r, T).record;
    assert.match((checkStep(r, "noise") as { missing: string }).missing, /without the emotion/);
    r = runTool("save_why", { triggers: [{ trigger: "Anger", heard: "sick of my partner" }], neutral: "Whether to end the partnership by June." }, r, T).record;
    assert.ok(checkStep(r, "noise").ok);
    assert.deepEqual(r.triggers, [{ trigger: "anger", heard: "sick of my partner" }]);
    assert.equal(r.noise, "Fears losing the brand.");
  });
  it("a surface answer cannot finish the step: tier 1 needs the story and fear as well as the why", () => {
    const r = runTool("save_why", { why: "Freedom", neutral: "Whether to open Hanoi." }, record(), T).record;
    assert.match((checkStep(r, "noise") as { missing: string }).missing, /story/);
    assert.ok(checkStep({ ...r, tier: 2 }, "noise").ok);
  });
  it("refuses an empty save", () => assert.ok(runTool("save_why", {}, record(), T).isError));
});

describe("the server holds the step", () => {
  it("refuses next_step until the step's record is complete", () => {
    const r = record();
    const refused = runTool("next_step", {}, r, T);
    assert.ok(refused.isError);
    assert.match(refused.result, /Refused: Why is not complete/);
    assert.equal(refused.record.step, "noise");
    const saved = runTool("save_why", { note: "Fears losing the brand.", why: "You want the business to run without you so you can be home.", neutral: "Whether to open a Hanoi office this year." }, r, T).record;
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
  it("odds: probability × gain − cost, one number at a time, then the table card appears", () => {
    const base = record({
      step: "odds",
      criteria: [{ id: "growth", label: "Growth", points: 100 }],
      options: [{ id: "own", label: "Own office" }],
    });
    const pct = runTool("save_odds", { option_id: "own", p: 60 }, base, T);
    assert.ok(pct.isError);
    assert.match(pct.result, /divide by 100/);
    assert.ok(runTool("save_odds", { option_id: "own", cost: -5 }, base, T).isError);
    let r = runTool("save_odds", { option_id: "own", p: 0.6 }, base, T).record;
    assert.match((checkStep(r, "odds") as { missing: string }).missing, /score for "Growth"/);
    r = runTool("save_odds", { option_id: "own", scores: { growth: 8 }, gain: 500 }, r, T).record;
    assert.match((checkStep(r, "odds") as { missing: string }).missing, /needs a cost/);
    const good = runTool("save_odds", { option_id: "own", cost: 120 }, r, T);
    assert.equal(good.card?.kind, "options");
    assert.deepEqual(good.card?.kind === "options" ? good.card.rows[0] : null, { id: "own", label: "Own office", fit: 8, ev: 180, p: 0.6, gain: 500, cost: 120 });
    assert.ok(checkStep(good.record, "odds").ok);
  });
  it("tier 2 odds need probability, gain and cost but no scores", () => {
    const base = record({ tier: 2, step: "odds", criteria: [{ id: "growth", label: "Growth", points: 100 }], options: [{ id: "own", label: "Own office" }] });
    const out = runTool("save_odds", { option_id: "own", p: 0.5, gain: 100, cost: 10 }, base, T);
    assert.ok(checkStep(out.record, "odds").ok);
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
    assert.ok(runTool("reopen_step", { step: "premortem" }, record({ tier: 2, step: "decide" }), T).isError);
  });
  it("tier 3: a choice with a tripwire decides it, with a 90-day look-back", () => {
    const out = runTool("save_choice", { choice: "Switch CRM", tripwire: "Team hates it after a month" }, record({ tier: 3, step: "decide" }), T);
    assert.equal(out.record.status, "decided");
    assert.equal(out.record.reviewOn, "2027-03-18");
    assert.equal(out.card?.kind, "decided");
  });
  it("the why and the emotion check must be answered before a choice stands", () => {
    const r = record({ step: "decide", why: "To be home more", triggers: [{ trigger: "pride", heard: "prove them wrong" }] });
    let out = runTool("save_choice", { choice: "Partner", tripwire: "Partner misses two quarters" }, r, T);
    assert.equal(out.record.status, "open");
    assert.match(out.result, /serves the why \("To be home more"\)/);
    out = runTool("save_choice", { serves_why: "The partner runs Hanoi, so I travel less." }, out.record, T);
    assert.equal(out.record.status, "open");
    assert.match(out.result, /pride/);
    out = runTool("save_choice", { emotion_check: "No; proving them wrong would have meant my own office." }, out.record, T);
    assert.equal(out.record.status, "decided");
    assert.equal(out.card?.kind, "decided");
  });
  it("a choice without a tripwire is not a decision yet", () => {
    const out = runTool("save_choice", { choice: "Partner" }, record({ step: "decide" }), T);
    assert.equal(out.record.status, "open");
    assert.match(out.result, /Still missing/);
  });
});
