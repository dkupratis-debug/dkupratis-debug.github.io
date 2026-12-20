const LOG_LINE = /^(\S+)\s+(\S+)\s+(\S+)\s+(.+)$/;
const ISO_TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|([+-])(\d{2}):(\d{2}))$/;
const LEVELS = new Set(["DEBUG", "INFO", "WARN", "ERROR", "CRITICAL"]);
const SOURCE = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,63}$/;
const INPUT_LIMIT = 120_000;
const LINE_LIMIT = 500;

export const FICTIONAL_LOGS = `2026-12-11T11:13:06-07:00 INFO api Accepted the retry and confirmed the file was available
2026-12-11T18:12:04.200Z ERROR worker Export timed out before upload completed
2026-12-11T18:12:05Z WARN queue Retry scheduled with a fresh worker
2026-12-11T18:12:00Z INFO api Fictional customer requested an invoice export
worker restarted (missing timestamp and level)
2026-12-11T18:12:06Z INFO worker Picked up a new export attempt
2026-12-11T18:12:04.200Z INFO api Told the UI that the export was still processing
2026-12-11T18:13:05Z INFO worker Uploaded the invoice export
2026-12-11T18:12:11Z WARN storage Upload was delayed in the first region
2026-12-11T18:13:09Z DEBUG queue Removed the completed export job`;

function normalizeTimestamp(value) {
  const parts = ISO_TIMESTAMP.exec(value);
  if (!parts) return null;

  const [, year, month, day, hour, minute, second, , offsetHour, offsetMinute] = parts;
  const calendar = new Date(`${year}-${month}-${day}T00:00:00Z`);
  if (Number.isNaN(calendar.getTime()) || calendar.getUTCMonth() + 1 !== Number(month) ||
      calendar.getUTCDate() !== Number(day) || Number(hour) > 23 || Number(minute) > 59 ||
      Number(second) > 59 || Number(offsetHour) > 23 || Number(offsetMinute) > 59) {
    return null;
  }

  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) ? milliseconds : null;
}

export function parseLogs(input) {
  if (input.length > INPUT_LIMIT) throw new RangeError("Use 120,000 characters or fewer per timeline.");
  const lines = input.split(/\r\n|\n|\r/);
  // A final line terminator ends the last record; it does not create another line.
  if (lines.at(-1) === "") lines.pop();
  if (lines.length > LINE_LIMIT) throw new RangeError("Use 500 lines or fewer per timeline.");

  const events = [];
  const skipped = [];
  lines.forEach((value, index) => {
    const line = value.trim();
    if (!line) return;
    const lineNumber = index + 1;
    const fields = LOG_LINE.exec(line);
    if (!fields) {
      skipped.push({ line: lineNumber, reason: "Expected a timestamp, level, source, and message." });
      return;
    }

    const [, timestamp, rawLevel, source, message] = fields;
    const milliseconds = normalizeTimestamp(timestamp);
    const upperLevel = rawLevel.toUpperCase();
    const level = upperLevel === "WARNING" ? "WARN" : upperLevel;
    if (milliseconds === null) {
      skipped.push({ line: lineNumber, reason: "Use a valid ISO timestamp with a UTC or numeric offset." });
    } else if (!LEVELS.has(level)) {
      skipped.push({ line: lineNumber, reason: "Use DEBUG, INFO, WARN, ERROR, or CRITICAL." });
    } else if (!SOURCE.test(source)) {
      skipped.push({ line: lineNumber, reason: "Use a source name such as api, worker, or queue.jobs." });
    } else {
      events.push({ milliseconds, timestamp: new Date(milliseconds).toISOString(), level, source, message });
    }
  });

  events.sort((left, right) => left.milliseconds - right.milliseconds);
  return { events, skipped };
}

export function filterEvents(events, level, source) {
  return events.filter((event) => (!level || event.level === level) && (!source || event.source === source));
}

function markdownText(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replace(/[\\`*_{}\[\]()!#|~]/g, "\\$&");
}

export function buildMarkdown(events, skippedCount, totalEvents) {
  const lines = [
    "# Incident timeline (UTC)",
    "",
    `Showing ${events.length} of ${totalEvents} parsed events. Skipped input lines: ${skippedCount}.`,
    "",
    ...events.map((event) =>
      `- ${event.timestamp} **${event.level}** · ${markdownText(event.source)} — ${markdownText(event.message)}`),
    "",
  ];
  return lines.join("\n");
}
