// Each slot is a scheduled check, including those with no recorded result.
const scenarios = {
  outage: ["pass", "fail", "fail", "pass", "pass"],
  gap: ["pass", "missing", "missing", "missing", "pass"]
};
const start = 8 * 60 + 55;
const interval = 5;
const overdueAfter = 15;

export function clock(minutes) {
  const time = [Math.floor(minutes / 60), minutes % 60];
  return time.map(part => String(part).padStart(2, "0")).join(":");
}

export function replay(scenario, threshold = 2) {
  if (!Object.hasOwn(scenarios, scenario)) throw new RangeError("Unknown replay");
  if (![1, 2, 3].includes(threshold)) throw new RangeError("Choose a threshold of 1, 2 or 3");

  let lastCheck = null;
  let firstFailure = null;
  let streak = 0;
  let incident = null;
  return scenarios[scenario].map((result, index) => {
    const time = start + interval * index;
    if (result !== "missing") lastCheck = time;
    if (result === "fail") {
      if (streak === 0) firstFailure = time;
      streak += 1;
      if (streak === threshold) {
        incident = { start: firstFailure, detected: time, resolved: null };
      }
    }
    if (result === "pass") {
      streak = 0;
      firstFailure = null;
      if (incident && incident.resolved === null) incident = { ...incident, resolved: time };
    }
    const age = time - lastCheck;
    const signal = age >= overdueAfter ? "overdue"
      : incident && incident.resolved === null ? "open"
      : result === "missing" ? "waiting"
      : streak ? "watch" : "clear";
    return { time, result, lastCheck, age, streak, incident, signal };
  });
}
