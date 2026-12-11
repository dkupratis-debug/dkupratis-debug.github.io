import { clock, replay } from "./model.mjs";

const byId = id => document.getElementById(id);
const panel = document.querySelector(".console");
const times = document.querySelector(".times");
const scenario = byId("scenario");
const threshold = byId("threshold");
const cursor = byId("cursor");
const play = byId("play");
let frames;
let timer;

function describe(frame, index) {
  const { incident, age, signal, streak } = frame;
  if (signal === "overdue") {
    return ["Check overdue", "The last result is 15 minutes old. Its age takes the service out of current health totals. Check the scheduler before drawing conclusions about the service."];
  }
  if (signal === "waiting") {
    return ["Awaiting a check", `The last result is ${age} minutes old. A missed check adds no failures. At 15 minutes, the dashboard will mark the reading overdue.`];
  }
  if (signal === "open") {
    const reason = incident.detected === frame.time
      ? `The failure count just reached the threshold. The incident starts at ${clock(incident.start)} UTC, the time of the first failure.`
      : `Another failed check keeps the same incident open. It began at ${clock(incident.start)} UTC.`;
    return ["Incident open", reason];
  }
  if (signal === "watch") {
    const remaining = Number(threshold.value) - streak;
    return ["Watching failures", `The latest check failed. It will take ${remaining} more consecutive ${remaining === 1 ? "failure" : "failures"} to open an incident.`];
  }
  if (index === 0) {
    return ["Service up", "The first check passed. Play the next four stops to see how the monitoring rule handles each result."];
  }
  if (scenario.value === "gap") {
    return ["Checks resumed", "A fresh passing check clears the overdue flag. Service health during the gap remains unknown, regardless of the threshold."];
  }
  if (incident) {
    const elapsed = incident.resolved - incident.start;
    return incident.resolved === frame.time
      ? ["Service recovered", `The first passing check closes the incident. It lasted ${elapsed} minutes from the first failure, including the time before detection.`]
      : ["Recovery confirmed", `Two checks have now passed. The incident lasted ${elapsed} minutes. Try a threshold of three to see whether an incident would still open.`];
  }
  return ["No incident opened", "The service passed its next check before the third failure. Both failed checks remain in the history. Try a threshold of two to compare."];
}

function render(animate = false) {
  const index = cursor.valueAsNumber;
  const frame = frames[index];
  const { signal, time, lastCheck, streak, incident } = frame;
  panel.dataset.signal = signal;
  panel.dataset.step = index;
  panel.dataset.playing = String(timer !== undefined);
  panel.dataset.animate = String(animate);
  const finalStep = index === frames.length - 1;
  play.textContent = timer !== undefined ? "Pause" : finalStep ? "Replay" : "Play";
  const stamp = `${clock(time)} UTC`;
  cursor.setAttribute("aria-valuetext", stamp);
  Array.from(times.children).forEach((tick, i) => tick.toggleAttribute("data-current", i === index));
  const [heading, detail] = describe(frame, index);
  byId("stamp").textContent = `${stamp} · Stop ${index + 1} of ${frames.length}`;
  byId("signal").textContent = heading;
  byId("reason").textContent = detail;
  byId("last").textContent = `${clock(lastCheck)} · ${streak ? "Failed" : "Passed"}`;
  byId("streak").textContent = `${streak} / ${threshold.value} threshold`;
  byId("incident").textContent = !incident ? "None"
    : incident.resolved === null ? `Open since ${clock(incident.start)}`
    : `${clock(incident.start)}–${clock(incident.resolved)} UTC`;
}

function pause() {
  clearInterval(timer);
  timer = undefined;
}

function load() {
  pause();
  frames = replay(scenario.value, Number(threshold.value));
  times.replaceChildren(...frames.map(({ time }) => {
    const tick = document.createElement("span");
    tick.textContent = clock(time);
    return tick;
  }));
  cursor.max = frames.length - 1;
  render();
}

function advance() {
  cursor.stepUp();
  if (cursor.value === cursor.max) pause();
  render(true);
}

play.addEventListener("click", () => {
  if (timer !== undefined) {
    pause();
    render();
  } else {
    timer = setInterval(advance, 3200);
    if (cursor.value === cursor.max) {
      cursor.value = "0";
      render();
    } else {
      advance();
    }
  }
});
cursor.addEventListener("input", () => { pause(); render(); });
threshold.addEventListener("change", load);
scenario.addEventListener("change", () => { cursor.value = "0"; load(); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden && timer !== undefined) { pause(); render(); }
});
load();
panel.hidden = false;
