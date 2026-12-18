import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EvError, checkPGC, checkPoints, checkProbabilities, expectedValue, fit, formatMoney, optionsTable, type Criterion, type Option } from "./ev";

const criteria: Criterion[] = [
  { id: "growth", label: "Growth", points: 35 },
  { id: "cash", label: "Cash", points: 25 },
  { id: "family", label: "Family", points: 20 },
  { id: "team", label: "Team", points: 15 },
  { id: "brand", label: "Brand", points: 5 },
];
const own: Option = {
  id: "own",
  label: "Own office",
  scores: { growth: 9, cash: 4, family: 3, team: 7, brand: 9 },
  p: 0.6,
  gain: 500_000,
  cost: 120_000,
};
// a decision saved before 0043, valued the old way
const legacy: Option = {
  id: "old",
  label: "Old office",
  outcomes: [
    { label: "best", value: 600_000, p: 0.2 },
    { label: "likely", value: 200_000, p: 0.5 },
    { label: "worst", value: -120_000, p: 0.3 },
  ],
};

describe("points", () => {
  it("accept exactly 100", () => assert.doesNotThrow(() => checkPoints(criteria)));
  it("refuse a total under 100, saying how many are missing", () =>
    assert.throws(() => checkPoints([{ label: "A", points: 60 }, { label: "B", points: 35 }]), (e: Error) => e instanceof EvError && /95, not 100.*other 5/.test(e.message)));
  it("refuse a total over 100", () => assert.throws(() => checkPoints([{ label: "A", points: 70 }, { label: "B", points: 40 }]), /110, not 100.*extra 10/));
  it("refuse fractions and negatives", () => {
    assert.throws(() => checkPoints([{ label: "A", points: 50.5 }, { label: "B", points: 49.5 }]), /whole number/);
    assert.throws(() => checkPoints([{ label: "A", points: 110 }, { label: "B", points: -10 }]), /whole number/);
  });
  it("refuse an empty list", () => assert.throws(() => checkPoints([]), EvError));
});

describe("probabilities", () => {
  it("accept a total of 1, allowing float noise", () => assert.doesNotThrow(() => checkProbabilities([{ p: 0.1 }, { p: 0.2 }, { p: 0.7 }])));
  it("refuse a total that is not 1", () => {
    assert.throws(() => checkProbabilities([{ p: 0.5 }, { p: 0.3 }]), /0\.8, not 1/);
    assert.throws(() => checkProbabilities([{ p: 0.6 }, { p: 0.6 }]), /1\.2, not 1/);
  });
  it("refuse a probability outside 0..1", () => assert.throws(() => checkProbabilities([{ p: 1.5 }, { p: -0.5 }]), /between 0 and 1/));
  it("refuse no outcomes", () => assert.throws(() => checkProbabilities([]), /no outcomes/));
});

describe("fit and expected value", () => {
  it("fit is the points-weighted score out of 10", () => {
    // (35*9 + 25*4 + 20*3 + 15*7 + 5*9) / 100 = 6.25 → 6.3
    assert.equal(fit(own, criteria), 6.3);
  });
  it("fit refuses a missing score", () => assert.throws(() => fit({ ...own, scores: { growth: 9 } }, criteria), /no 0–10 score for "Cash"/));
  it("fit refuses when points do not add to 100", () => assert.throws(() => fit(own, criteria.slice(1)), /not 100/));
  it("EV is probability × gain − cost", () => assert.equal(expectedValue(own), 180_000)); // 0.6 × 500k − 120k
  it("EV can be negative when the cost outweighs the odds", () => assert.equal(expectedValue({ ...own, p: 0.1, gain: 500_000, cost: 120_000 }), -70_000));
  it("EV needs all three numbers, in range", () => {
    assert.throws(() => expectedValue({ ...own, p: undefined }), /probability it works/);
    assert.throws(() => expectedValue({ ...own, p: 1.2 }), /between 0 and 1/);
    assert.throws(() => expectedValue({ ...own, gain: undefined }), /gain if it works/);
    assert.throws(() => expectedValue({ ...own, cost: -5 }), /cost \(0 or more\)/);
    assert.doesNotThrow(() => checkPGC({ label: "x", p: 0, gain: 0, cost: 0 }));
  });
  it("a decision from before the formula keeps its best/likely/worst value", () => assert.equal(expectedValue(legacy), 184_000));
  it("legacy EV still refuses probabilities that do not add to 1", () =>
    assert.throws(() => expectedValue({ ...legacy, outcomes: [{ label: "a", value: 1, p: 0.5 }] }), /not 1/));
  it("the table leaves blanks instead of guessing", () => {
    const rows = optionsTable(criteria, [own, { id: "none", label: "Do nothing" }]);
    assert.deepEqual(rows[0], { id: "own", label: "Own office", fit: 6.3, ev: 180_000, p: 0.6, gain: 500_000, cost: 120_000 });
    assert.deepEqual(rows[1], { id: "none", label: "Do nothing", fit: null, ev: null, p: null, gain: null, cost: null });
  });
  it("the table refuses to run until points add to 100", () => assert.throws(() => optionsTable(criteria.slice(0, 2), [own]), /not 100/));
  it("formats money compactly with a sign", () => {
    assert.equal(formatMoney(180_000), "+$180K");
    assert.equal(formatMoney(-40_000), "−$40K");
    assert.equal(formatMoney(0), "$0");
  });
});
