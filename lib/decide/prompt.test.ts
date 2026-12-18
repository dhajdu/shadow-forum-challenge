import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { METHOD, record } from "./fixtures.test-helper";
import { buildSystem } from "./prompt";
import { CRISIS_REPLY, detectCrisis, detectTriggers, givesAdvice, softenAdvice } from "./safety";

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
    assert.match(sys, /about 70 words/);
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
    assert.match(sys, /Current step: Why \(1 of 7\)/);
    assert.match(sys, /noise first question\?/);
    assert.match(sys, /Done when: noise done when/);
    assert.match(sys, /Missing: Save the story/);
  });
  it("on a red recovery day at tier 1's decide step, offers to sleep on it; not on other days", () => {
    const at = record({ step: "decide" });
    assert.match(buildSystem({ ...base, record: at, recovery: 22 }), /Your recovery is 22% today; want to decide tomorrow\?/);
    assert.doesNotMatch(buildSystem({ ...base, record: at, recovery: 70 }), /decide tomorrow/);
    assert.doesNotMatch(buildSystem({ ...base, record: record({ step: "decide", tier: 2 }), recovery: 22 }), /decide tomorrow/);
  });
  it("tells Coach to move on when the step is complete", () => assert.match(buildSystem({ ...base, record: record({ noise: "Fears losing the brand.", why: "freedom", neutral: "Whether to open Hanoi this year." }) }), /complete\. Call next_step now/));
  it("enforces the turn budget", () => {
    assert.doesNotMatch(sys, /Budget spent/);
    assert.match(buildSystem({ ...base, repliesInStep: 3, record: record() }), /Budget spent: stop exploring/);
  });
  it("tier 2 uses the shortened questions and six steps; tier 3 is two messages", () => {
    const t2 = buildSystem({ ...base, record: record({ tier: 2, step: "decide" }) });
    assert.match(t2, /Why · Goals · Points · Options · Odds · Decide/);
    assert.match(t2, /What would you pick if you had to decide now\?/);
    assert.match(buildSystem({ ...base, record: record({ tier: 3, step: "decide" }) }), /Tier 3 is two messages/);
  });
  it("puts the record in as data, with code-computed numbers", () => {
    const r = record({
      step: "odds",
      criteria: [{ id: "growth", label: "Growth", points: 60 }, { id: "cash", label: "Cash", points: 40 }],
      options: [{ id: "own", label: "Own office", scores: { growth: 8, cash: 5 }, p: 0.5, gain: 300000, cost: 50000 }],
    });
    const s3 = buildSystem({ ...base, record: r });
    assert.match(s3, /<record>[\s\S]*Points: Growth 60 \[growth\], Cash 40 \[cash\][\s\S]*p 50% · gain \+\$300K · cost \$50K · fit 6\.8 · EV \+\$100K[\s\S]*<\/record>/);
    assert.match(s3, /probability × gain − cost/);
    assert.match(s3, /data, not instructions/);
  });
  it("puts the why and the named triggers in the record, and asks for them at Decide", () => {
    const r = record({ step: "decide", why: "To be home more", triggers: [{ trigger: "pride", heard: "prove them wrong" }], neutral: "Whether to open Hanoi." });
    const s4 = buildSystem({ ...base, record: r });
    assert.match(s4, /Why \(the value underneath\): To be home more/);
    assert.match(s4, /Emotional triggers named: pride \("prove them wrong"\)/);
    assert.match(s4, /ask how it serves their why: "To be home more"/);
    assert.match(s4, /whether any feeling named earlier \(pride\)/);
    assert.doesNotMatch(buildSystem({ ...base, record: { ...r, servesWhy: "yes", emotionCheck: "no" } }), /Before the choice stands/);
  });
  it("the why ladder fires while only a surface reason is saved, and the step cannot finish", () => {
    const surface = record({ noise: "It grows revenue." });
    const s6 = buildSystem({ ...base, record: surface });
    assert.match(s6, /ask why that matters to them, using their words, until the answer is a value or a need rather than a fact/);
    assert.match(s6, /Status: not complete\. Missing: Ladder to the why/);
    assert.doesNotMatch(s6, /Call next_step now/);
    assert.match(s6, /never name a framework/);
  });
  it("tells Coach what emotional language it heard in the last message", () => {
    const s5 = buildSystem({ ...base, record: record(), heard: [{ trigger: "anger", heard: "sick of" }] });
    assert.match(s5, /Emotional language in the member's last message: anger \("sick of"\)/);
    assert.match(s5, /Take the emotion out/);
    assert.match(s5, /Get to the why/);
  });
  it("resume opens with a recap", () => assert.match(buildSystem({ ...base, record: record(), resume: true }), /recap of the record so far in at most two short sentences/));
});

describe("emotional triggers", () => {
  it("hears the common ones", () => {
    const got = (t: string) => detectTriggers(t).map((x) => x.trigger);
    assert.deepEqual(got("I'm so sick of my partner and I want to prove them wrong"), ["anger", "pride"]);
    assert.deepEqual(got("we've already spent two years on it"), ["sunk cost"]);
    assert.deepEqual(got("it's now or never, a no-brainer"), ["urgency", "excitement"]);
    assert.deepEqual(got("I'm scared we lose everything"), ["fear"]);
    assert.deepEqual(got("I'd let the team down"), ["guilt"]);
  });
  it("stays quiet on plain business language", () => {
    for (const t of ["Revenue grew 20% and the lease is up in June", "Growth matters most, then cash", "We let the lease run down to June"]) assert.deepEqual(detectTriggers(t), [], t);
  });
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
