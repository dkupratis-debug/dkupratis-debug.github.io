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
  assert.throws(() => parseLogs("x\n".repeat(501)), /500 lines/);
});

test("accepts 500 terminated log records consistently across supported line endings", () => {
  const line = "2026-12-11T18:00:00Z INFO api Sample event";
  for (const ending of ["\n", "\r\n", "\r"]) {
    const records = Array(500).fill(line).join(ending);
    assert.deepEqual(parseLogs(records + ending), parseLogs(records));
    assert.equal(parseLogs(records + ending).events.length, 500);
    assert.throws(() => parseLogs(records + ending + line + ending), /500 lines/);
  }
});

test("ignored blank lines retain skipped-line positions when the input has a final terminator", () => {
  const result = parseLogs("2026-12-11T18:00:00Z INFO api Sample\r\n\r\ninvalid\r\n");
  assert.equal(result.events.length, 1);
  assert.deepEqual(result.skipped.map(({ line }) => line), [3]);
});

async function mountTimeline(t) {
  const controls = new Map();
  function element() {
    return {
      value: "", children: [], classList: { toggle() {} },
      focus() { document.activeElement = this; }, click() {}, remove() {},
      addEventListener(type, fn) { this[type] = fn; },
      append(...items) { this.children.push(...items); },
      replaceChildren(...items) { this.children = items; },
    };
  }
  function get(id) {
    if (!controls.has(id)) {
      const control = element();
      let hidden = false;
      Object.defineProperty(control, "hidden", {
        get() { return hidden; },
        set(value) {
          hidden = value;
          const childIds = id === "timeline-export" ? ["export-content", "download-export"]
            : id === "timeline-export-actions" ? ["prepare-export"] : [];
          if (value && childIds.some(child => controls.get(child) === document.activeElement)) {
            document.activeElement = document.body;
          }
        },
      });
      controls.set(id, control);
    }
    return controls.get(id);
  }
  globalThis.document = { getElementById: get, createElement: element, body: element() };
  globalThis.window = { location: { search: "" }, setTimeout() {} };
  globalThis.Option = class { constructor(text, value) { Object.assign(this, { text, value }); } };
  t.after(() => { delete globalThis.document; delete globalThis.window; delete globalThis.Option; });
  const download = t.mock.method(URL, "createObjectURL", () => "blob:test");
  t.mock.method(globalThis, "setTimeout", () => {});
  await import(`../labs/incident-timeline/timeline.mjs?case=${encodeURIComponent(t.name)}`);
  return { get, download };
}

test("editing logs clears the previous timeline and prevents stale downloads until a rebuild", async (t) => {
  const { get, download } = await mountTimeline(t);

  const logs = get("log-input");
  const preview = get("export-content");
  get("load-sample").click();
  get("prepare-export").click();
  assert.match(preview.value, /Export timed out/);
  get("level-filter").value = "ERROR";
  get("level-filter").change();
  assert.match(preview.value, /Showing 1 of 9/);
  logs.value = "2026-12-11T18:00:00Z INFO queue New event";
  logs.input();
  assert.equal(preview.value, "");
  assert.equal(get("timeline-export").hidden, true);
  assert.equal(get("timeline-export-actions").hidden, true);
  assert.equal(get("timeline-events").children.length, 0);
  assert.equal(get("skipped-details").children.length, 0);
  assert.equal(get("source-filter").children.length, 1);
  assert.match(get("timeline-summary").textContent, /Build the timeline again/);
  get("prepare-export").click();
  get("download-export").click();
  assert.equal(download.mock.callCount(), 0);

  get("timeline-form").submit({ preventDefault() {} });
  get("prepare-export").click();
  assert.match(preview.value, /New event/);
  assert.doesNotMatch(preview.value, /Export timed out/);
  get("download-export").click();
  assert.equal(await download.mock.calls[0].arguments[0].text(), preview.value);
  logs.value = ""; // Simulate a restored field with no input event.
  get("download-export").click();
  assert.equal(preview.value, "");
  assert.equal(download.mock.callCount(), 1);

  for (const [filter, value] of [["level-filter", "ERROR"], ["source-filter", "worker"]]) {
    get("source-filter").value = "";
    get("load-sample").click();
    get("prepare-export").click();
    assert.match(preview.value, /Export timed out/);
    logs.value = "2026-12-11T18:00:00Z INFO queue Restored input without an event";
    get(filter).value = value;
    get(filter).change();
    assert.equal(preview.value, "", filter + " must not regenerate a stale preview");
    assert.equal(get("timeline-export").hidden, true);
    assert.equal(get("timeline-export-actions").hidden, true);
    assert.equal(get("timeline-events").children.length, 0);
    assert.match(get("timeline-summary").textContent, /Build the timeline again/);
  }
});

test("restored filters are reconciled before preparing or downloading the timeline", async t => {
  const { get, download } = await mountTimeline(t);
  get("load-sample").click();
  get("level-filter").value = "ERROR"; // No change event from browser restoration.
  get("prepare-export").click();
  assert.match(get("export-content").value, /Showing 1 of 9/);
  assert.equal(get("timeline-events").children.length, 1);
  assert.match(get("timeline-summary").textContent, /Showing 1 of 9/);
  get("level-filter").value = "WARN";
  get("download-export").click();
  const report = await download.mock.calls[0].arguments[0].text();
  assert.equal(report, get("export-content").value);
  assert.doesNotMatch(report, /Export timed out/);
  assert.match(report, /WARN/);
});

test("a restored empty filter selection clears the export and keeps keyboard focus visible", async t => {
  const { get, download } = await mountTimeline(t);
  get("load-sample").click();
  get("level-filter").value = "ERROR";
  get("level-filter").change();
  get("prepare-export").click();
  get("source-filter").value = "queue";
  get("download-export").focus();
  get("download-export").click();
  assert.equal(download.mock.callCount(), 0);
  assert.equal(get("export-content").value, "");
  assert.equal(get("timeline-export").hidden, true);
  assert.equal(get("timeline-export-actions").hidden, true);
  assert.equal(get("timeline-events").children.length, 0);
  assert.equal(get("timeline-empty").hidden, false);
  assert.equal(document.activeElement, get("level-filter"));
  get("prepare-export").click();
  assert.equal(get("timeline-export").hidden, true);
});

test("a failed timeline download retains the current report for manual copying", async t => {
  const { get } = await mountTimeline(t);
  get("load-sample").click();
  get("prepare-export").click();
  const report = get("export-content").value;
  t.mock.method(URL, "createObjectURL", () => { throw new Error("Browser unavailable"); });
  assert.doesNotThrow(() => get("download-export").click());
  assert.equal(get("export-content").value, report);
  assert.equal(get("timeline-export").hidden, false);
  assert.match(get("download-status").textContent, /could not start.*copy/i);
  get("level-filter").value = "ERROR";
  get("level-filter").change();
  assert.equal(get("download-status").textContent, "");
});

test("export controls move focus before hiding after stale logs or an empty restored filter", async t => {
  const { get, download } = await mountTimeline(t);
  get("load-sample").click();
  get("prepare-export").click();
  get("download-export").focus();
  get("log-input").value = "";
  get("download-export").click();
  assert.equal(document.activeElement, get("log-input"));
  assert.equal(download.mock.callCount(), 0);
  get("load-sample").click();
  get("level-filter").value = "CRITICAL";
  get("prepare-export").focus();
  get("prepare-export").click();
  assert.equal(document.activeElement, get("level-filter"));
  assert.equal(get("timeline-export-actions").hidden, true);
});
