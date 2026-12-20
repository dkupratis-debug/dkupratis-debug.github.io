import { buildMarkdown, FICTIONAL_LOGS, filterEvents, parseLogs } from "./timeline-core.mjs";

const find = (id) => document.getElementById(id);
const input = find("log-input");
const summary = find("timeline-summary");
const level = find("level-filter");
const source = find("source-filter");
const exportPanel = find("timeline-export");
const exportContent = find("export-content");
const list = find("timeline-events");
const skippedPanel = find("skipped-lines");
const form = find("timeline-form");
let parsed = { events: [], skipped: [] };
let visibleEvents = [];
let builtInput = null;

function renderEvent(event) {
  const row = document.createElement("li");
  row.className = "timeline-event";

  const time = document.createElement("time");
  time.dateTime = event.timestamp;
  time.textContent = event.timestamp.replace("T", " ").replace("Z", "");

  const badge = document.createElement("span");
  badge.className = `timeline-level timeline-level-${event.level.toLowerCase()}`;
  badge.textContent = event.level;

  const label = document.createElement("span");
  label.className = "timeline-source";
  label.textContent = event.source;

  const note = document.createElement("p");
  note.textContent = event.message;
  row.append(time, badge, label, note);
  return row;
}

function renderTimeline({ animate = false, notice } = {}) {
  visibleEvents = filterEvents(parsed.events, level.value, source.value);
  list.classList.toggle("timeline-rebuilt", animate);
  list.replaceChildren(...visibleEvents.map(renderEvent));
  const skippedCount = parsed.skipped.length;
  const skippedText = skippedCount === 1 ? "1 line skipped." : `${skippedCount} lines skipped.`;
  summary.textContent = notice ?? `Showing ${visibleEvents.length} of ${parsed.events.length} events. ${skippedText}`;
  find("timeline-empty").hidden = parsed.events.length === 0 || visibleEvents.length !== 0;
  find("timeline-export-actions").hidden = visibleEvents.length === 0;
  if (visibleEvents.length === 0) exportPanel.hidden = true;
  if (exportPanel.hidden) exportContent.value = "";
  else writeExport();
}

function replaceTimeline(result, notice) {
  parsed = result;
  exportPanel.hidden = true;
  const sources = [...new Set(parsed.events.map((event) => event.source))].sort();
  source.replaceChildren(new Option("Any source", ""), ...sources.map((name) => new Option(name, name)));
  level.value = "";
  find("timeline-filters").hidden = parsed.events.length === 0;
  find("skipped-summary").textContent = `Skipped lines (${parsed.skipped.length})`;
  skippedPanel.open = false;
  skippedPanel.hidden = parsed.skipped.length === 0;
  find("skipped-details").replaceChildren(...parsed.skipped.map(({ line, reason }) => {
    const row = document.createElement("li");
    row.textContent = `Line ${line}: ${reason}`;
    return row;
  }));
  renderTimeline({ animate: parsed.events.length > 0, notice });
}

function buildTimeline() {
  const text = input.value;
  let result;
  try {
    result = parseLogs(text);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    builtInput = null;
    replaceTimeline({ events: [], skipped: [] }, error.message);
    return;
  }
  builtInput = text;
  replaceTimeline(result, text.trim() ? undefined : "Add a log line or load the fictional incident to begin.");
}

// Check again at export in case the browser restored a field without firing input.
function isCurrent() {
  if (builtInput === null) return false;
  if (input.value !== builtInput) {
    builtInput = null;
    replaceTimeline({ events: [], skipped: [] }, "Logs changed. Build the timeline again before exporting.");
    return false;
  }
  return true;
}

function writeExport() {
  exportContent.value = buildMarkdown(visibleEvents, parsed.skipped.length, parsed.events.length);
}

function loadSample() {
  input.value = FICTIONAL_LOGS;
  buildTimeline();
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  buildTimeline();
});
find("load-sample").addEventListener("click", loadSample);
input.addEventListener("input", isCurrent);
level.addEventListener("change", () => { if (isCurrent()) renderTimeline(); });
source.addEventListener("change", () => { if (isCurrent()) renderTimeline(); });
find("prepare-export").addEventListener("click", () => {
  if (!isCurrent() || !visibleEvents.length) return;
  writeExport();
  exportPanel.hidden = false;
  exportContent.focus();
});
find("download-export").addEventListener("click", () => {
  if (!isCurrent() || exportPanel.hidden || !visibleEvents.length) return;
  writeExport();
  const download = document.createElement("a");
  const url = URL.createObjectURL(new Blob([exportContent.value], { type: "text/markdown;charset=utf-8" }));
  download.href = url;
  download.download = "incident-timeline.md";
  document.body.append(download);
  download.click();
  download.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
});

if (new URLSearchParams(window.location.search).get("scenario") === "invoice-export") {
  find("incident-scenario").hidden = false;
  form.before(find("timeline-results"));
  loadSample();
}
