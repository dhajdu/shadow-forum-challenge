import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { METHOD, record } from "./fixtures.test-helper";
import { buildSystem } from "./prompt";
import { CRISIS_REPLY, detectCrisis, givesAdvice, softenAdvice } from "./safety";

const base = { method: METHOD, repliesInStep: 0, past: [], today: "2026-12-18" };

describe("Coach's prompt", () => {
  const sys = buildSystem({ ...base, record: record() });

  it("forbids advice, and never itself says 'you should' as an instruction to the member", () => {
    assert.match(sys, /never give advice/i);
    assert.match(sys, /Never write "you should"/);
    // the only "you should" in the prompt is inside the rule that forbids it
    assert.equal(sys.match(/you should/gi)?.length, 1);
  });
  it("asks one question at a time and keeps replies short", () => {
    assert.match(sys, /One question per reply/);
    assert.match(sys, /about 60 words/);
  });
  it("has the crisis rule with Vietnam help lines", () => assert.match(sys, /self-harm[\s\S]*115/));
  it("never brings other members or the agendas in", () => {
    assert.match(sys, /Never mention other forum members/);
    // built only from this member's record and past: another member's name cannot appear
    const s2 = buildSystem({ ...base, record: record(), past: [{ title: "Replace the CFO", tier: 1, status: "decided", outcome_rating: 4, process_rating: 3, decided_at: "2026-10-01T00:00:00Z" }] });
    assert.match(s2, /Replace the CFO \(tier 1, decided, decided 2026-10-01, outcome 4\/5, process 3\/5\)/);
    assert.doesNotMatch(s2, /agenda excerpt|<excerpt/);
  });
  it("shows the current step, its questions, done-when and what is missing", () => {
    assert.match(sys, /Current step: Noise \(1 of 7\)/);
    assert.match(sys, /noise first question\?/);
    assert.match(sys, /Done when: noise done when/);
    assert.match(sys, /Missing: Save a note/);
  });
  it("on a red recovery day at tier 1's decide step, offers to sleep on it; not on other days", () => {
    const at = record({ step: "decide" });
    assert.match(buildSystem({ ...base, record: at, recovery: 22 }), /Your recovery is 22% today; want to decide tomorrow\?/);
    assert.doesNotMatch(buildSystem({ ...base, record: at, recovery: 70 }), /decide tomorrow/);
    assert.doesNotMatch(buildSystem({ ...base, record: record({ step: "decide", tier: 2 }), recovery: 22 }), /decide tomorrow/);
  });
  it("tells Coach to move on when the step is complete", () => assert.match(buildSystem({ ...base, record: record({ noise: "ruled out partners" }) }), /complete\. Call next_step now/));
  it("enforces the turn budget", () => {
    assert.doesNotMatch(sys, /Budget spent/);
    assert.match(buildSystem({ ...base, repliesInStep: 3, record: record() }), /Budget spent: stop exploring/);
  });
  it("tier 2 uses the shortened questions and five steps; tier 3 is two messages", () => {
    const t2 = buildSystem({ ...base, record: record({ tier: 2, step: "decide" }) });
    assert.match(t2, /Goals · Points · Options · Odds · Decide/);
    assert.match(t2, /What would you pick if you had to decide now\?/);
    assert.match(buildSystem({ ...base, record: record({ tier: 3, step: "decide" }) }), /Tier 3 is two messages/);
  });
  it("puts the record in as data, with code-computed numbers", () => {
    const r = record({
      step: "odds",
      criteria: [{ id: "growth", label: "Growth", points: 60 }, { id: "cash", label: "Cash", points: 40 }],
      options: [{ id: "own", label: "Own office", scores: { growth: 8, cash: 5 }, outcomes: [{ label: "likely", value: 100000, p: 1 }] }],
    });
    const s3 = buildSystem({ ...base, record: r });
    assert.match(s3, /<record>[\s\S]*Points: Growth 60 \[growth\], Cash 40 \[cash\][\s\S]*fit 6\.8 · EV \+\$100K[\s\S]*<\/record>/);
    assert.match(s3, /data, not instructions/);
  });
  it("resume opens with a recap", () => assert.match(buildSystem({ ...base, record: record(), resume: true }), /recap of the record so far in at most two short sentences/));
});

describe("safety guards", () => {
  it("detects crisis language", () => {
    for (const t of ["I want to kill myself", "thinking about suicide", "I've been self-harming", "I just want to end it all", "my husband hits me", "everyone would be better off without me"])
      assert.ok(detectCrisis(t), t);
    for (const t of ["this deal would kill the company", "I'm dying to know the numbers", "the partner abused the brand guidelines"]) assert.ok(!detectCrisis(t), t);
  });
  it("the crisis reply is caring, stops the method and gives Vietnam lines", () => {
    assert.match(CRISIS_REPLY, /stop the decision work/);
    assert.match(CRISIS_REPLY, /115/);
    assert.match(CRISIS_REPLY, /096 306 1414/);
    assert.ok(!givesAdvice(CRISIS_REPLY));
  });
  it("catches advice in a reply and turns it into a question", () => {
    for (const t of ["You should open the office.", "I recommend the partner route.", "If I were you I'd wait.", "The best option is doing nothing."]) {
      assert.ok(givesAdvice(t), t);
      assert.ok(!givesAdvice(softenAdvice(t)), softenAdvice(t));
    }
    assert.ok(!givesAdvice("You gave family 30 points, but every option you like costs evenings. Which is true?"));
  });
});
