import assert from "node:assert/strict";
import test from "node:test";
import { buildMarkdown, FICTIONAL_LOGS, filterEvents, parseLogs } from "../labs/incident-timeline/timeline-core.mjs";

test("sorts the fictional logs in UTC and preserves input order for equal timestamps", () => {
  const { events, skipped } = parseLogs(FICTIONAL_LOGS);
  assert.equal(events.length, 9);
  assert.equal(skipped.length, 1);
  assert.equal(skipped[0].line, 5);
  assert.equal(events[0].timestamp, "2026-12-11T18:12:00.000Z");
  assert.deepEqual(events.slice(1, 3).map((event) => event.source), ["worker", "api"]);
  assert.equal(events.at(-2).timestamp, "2026-12-11T18:13:06.000Z");
});

test("rejects invalid dates, local time, levels, and source names while normalizing WARNING", () => {
  const { events, skipped } = parseLogs([
    "2026-02-29T18:00:00Z INFO api Calendar rollover",
    "2026-12-11T18:00:00 INFO api Missing zone",
    "2026-12-11T18:00:00+05:99 INFO api Invalid offset",
    "2026-12-11T18:00:00Z NOTICE api Unknown level",
    "2026-12-11T18:00:00Z INFO <api> Invalid source",
    "2024-02-29T18:00:00+05:30 warning queue Backlog",
  ].join("\r\n"));
  assert.deepEqual(skipped.map(({ line }) => line), [1, 2, 3, 4, 5]);
  assert.equal(events[0].timestamp, "2024-02-29T12:30:00.000Z");
  assert.equal(events[0].level, "WARN");
});

test("intersects filters and escapes untrusted text when generating the handoff", () => {
  const { events } = parseLogs([
    "2026-12-11T18:00:00Z WARN queue.jobs [link](javascript:test) <img src=x> _note_ & more",
    "2026-12-11T18:00:01Z ERROR queue.jobs Failure",
    "2026-12-11T18:00:02Z WARN api Retry",
  ].join("\n"));
  const filtered = filterEvents(events, "WARN", "queue.jobs");
  const markdown = buildMarkdown(filtered, 1, events.length);
  assert.equal(filtered.length, 1);
  assert.match(markdown, /Showing 1 of 3 parsed events\. Skipped input lines: 1/);
  assert.ok(markdown.includes(String.raw`\[link\]\(javascript:test\) &lt;img src=x&gt; \_note\_ &amp; more`));
  assert.doesNotMatch(markdown, /Failure|Retry/);
});

test("keeps parsing within the advertised input limits", () => {
  assert.deepEqual(parseLogs("\r\n \r\n"), { events: [], skipped: [] });
  assert.throws(() => parseLogs("x".repeat(120_001)), /120,000 characters/);
  assert.throws(() => parseLogs("x\n".repeat(500)), /500 lines/);
});
