import test from "node:test";
import assert from "node:assert/strict";
import { clock, replay } from "../labs/signal-replay/model.mjs";

test("default rule detects at the second failure but starts at the first", () => {
  const frames = replay("outage");
  assert.deepEqual(frames.map(f => clock(f.time)), ["08:55", "09:00", "09:05", "09:10", "09:15"]);
  assert.deepEqual(frames.map(f => f.signal), ["clear", "watch", "open", "clear", "clear"]);
  assert.equal(frames[1].incident, null);
  assert.deepEqual(frames[2].incident, { start: 540, detected: 545, resolved: null });
  assert.deepEqual(frames[3].incident, { start: 540, detected: 545, resolved: 550 });
  assert.equal(frames[4].incident.resolved, 550);
  assert.equal(frames[3].streak, 0);
});

test("the threshold changes detection without changing the observations", () => {
  const early = replay("outage", 1);
  const high = replay("outage", 3);
  assert.deepEqual(early.map(f => f.result), high.map(f => f.result));
  assert.equal(early[1].incident.detected, 540);
  assert.equal(early[2].incident.detected, 540);
  assert.equal(early[3].incident.resolved - early[3].incident.start, 10);
  assert.equal(high[2].signal, "watch");
  assert.ok(high.every(frame => frame.incident === null));
});

test("missing checks go overdue exactly at 15 minutes and never count as failures", () => {
  const frames = replay("gap", 1);
  assert.deepEqual(frames.map(f => f.age), [0, 5, 10, 15, 0]);
  assert.deepEqual(frames.map(f => f.signal), ["clear", "waiting", "waiting", "overdue", "clear"]);
  assert.ok(frames.every(f => f.streak === 0 && f.incident === null));
  assert.equal(clock(frames[3].lastCheck), "08:55");
  assert.equal(clock(frames[4].lastCheck), "09:15");
});

test("invalid inputs fail explicitly", () => {
  for (const threshold of [0, 4, 1.5, "2", NaN]) {
    assert.throws(() => replay("outage", threshold), RangeError);
  }
  assert.throws(() => replay("constructor"), RangeError);
});
