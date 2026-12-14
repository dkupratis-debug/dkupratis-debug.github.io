import test from "node:test";
import assert from "node:assert/strict";
import { nextFrame, overviewRows, parseStop, stopLink } from "../tour.mjs";
import { sample, compareIds } from "../labs/ci-coverage/model.mjs";
import { replay } from "../labs/signal-replay/model.mjs";

test("overview shows only tests that ran until the user compares IDs", () => {
  const [a, b] = overviewRows(false);
  assert.deepEqual([a.passed, b.passed], [12, 9]);
  for (const row of [a, b]) {
    assert.equal(row.slots.length, row.passed);
    assert.ok(row.slots.every(Boolean));
  }
});

test("the overview gaps match the three checkout IDs in the full lab", () => {
  const before = overviewRows(false);
  const [a, b] = overviewRows(true);
  const comparison = compareIds(sample.baseline, sample.candidate);
  assert.equal(a.slots.length, b.slots.length);
  assert.equal(b.slots.filter(Boolean).length, b.passed);
  const missing = comparison.rows.filter((_, index) => !b.slots[index]);
  assert.deepEqual(missing, comparison.rows.filter(row => row.state === "missing"));
  assert.deepEqual(missing.map(row => row.id.split("::")[1]), [
    "test_checkout_completes_with_thank_you[chromium]",
    "test_checkout_requires_first_name[chromium]",
    "test_checkout_requires_postal_code[chromium]",
  ]);
  assert.deepEqual(overviewRows(false), before);
});

test("the tour visits each example and stops on the last comparison", () => {
  const frames = [
    ["triage", 0], ["triage", 1],
    ...replay("outage").map((_, i) => ["outage", i]),
    ["coverage", 0], ["coverage", 1],
  ];
  let current = ["home", 0];
  for (const expected of frames) {
    current = nextFrame(...current);
    assert.deepEqual(current, expected);
    const [stop, step] = current;
    assert.deepEqual(parseStop(stopLink(stop, step)), { stop, step });
  }
  assert.equal(nextFrame(...current), null);
});

test("short links preserve the selected check and omit the default step", () => {
  assert.equal(stopLink("home", 0), "");
  assert.equal(stopLink("triage", 0), "#tour-triage");
  assert.equal(stopLink("outage", 2), "#tour-outage/2");
  assert.equal(stopLink("coverage", 1), "#tour-coverage/1");
  const { step } = parseStop("#tour-outage/2");
  const check = replay("outage")[step];
  assert.equal(check.incident.detected, check.time);
  assert.equal(check.incident.start, check.time - 5);
});

test("regular anchors, malformed steps and unknown projects stay out of the tour", () => {
  for (const hash of ["", "#top", "#labs", "#case-ticket-triage", "#tour-unknown",
    "#tour-coverage/2", "#tour-triage/-1", "#tour-triage/2", "#tour-outage/5",
    "#tour-outage/21", "#tour-outage/1/extra", "#tour-outage/NaN"]) {
    assert.equal(parseStop(hash), null, hash);
  }
});
