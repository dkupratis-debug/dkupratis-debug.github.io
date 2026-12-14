import { replay, clock } from "./labs/signal-replay/model.mjs";
import { sample, compareIds } from "./labs/ci-coverage/model.mjs";

const stops = ["home", "triage", "outage", "coverage"];
const examples = {
  triage: {
    name: "Ticket Triage Service",
    title: ["Does the agent’s", "edit stick?"],
    summary: "The agent confirmed the invoices were safe. The customer just needed help finding them. Rerun triage to see if the correction sticks.",
    demo: ["/ticket-triage-service/?walkthrough=1", "Try the full demo"],
    proof: ["#case-ticket-triage", "Case study"],
    label: "Fictional ticket",
  },
  outage: {
    name: "Signal Replay",
    title: ["When did the", "outage start?"],
    summary: "One failed check can be a blip. Step through the timeline to see why the incident begins before the monitor declares an outage.",
    demo: ["/labs/signal-replay/", "Change the rule"],
    proof: ["/status-monitor/", "Status Monitor"],
    label: "Simulation · UTC",
  },
  coverage: {
    name: "CI Coverage Diff",
    title: ["All tests passed.", "What’s missing?"],
    summary: "Two test runs finished green. Compare the IDs to find the checkout checks that quietly disappeared from the second run.",
    demo: ["/labs/ci-coverage/", "Open comparison"],
    proof: ["#ci-regression-report", "Saved runs"],
    label: "Recorded test IDs",
  },
};

const trace = replay("outage");
const diff = compareIds(sample.baseline, sample.candidate);

export function parseStop(hash) {
  const match = /^#tour-(triage|outage|coverage)(?:\/([0-9]))?$/.exec(hash);
  if (!match) return null;
  const [, stop, position] = match;
  const step = Number(position || 0);
  if (step > (stop === "outage" ? trace.length - 1 : 1)) return null;
  return { stop, step };
}

export function stopLink(stop, step) {
  if (stop === "home") return "";
  return "#tour-" + stop + (step ? "/" + step : "");
}

export function nextFrame(stop, step) {
  if (stop === "home") return ["triage", 0];
  if (stop === "outage" && step < trace.length - 1) return [stop, step + 1];
  if (!step) return [stop, 1];
  return stop === "coverage" ? null : [stops[stops.indexOf(stop) + 1], 0];
}

// Start in run order, then line up the same IDs. A gap means unobserved, not failed.
export function overviewRows(aligned) {
  const checks = diff.rows.map(row => row.state !== "missing");
  return [
    { label: "Run A", passed: diff.before, slots: diff.rows.map(row => row.state !== "added") },
    { label: "Run B", passed: diff.after, slots: aligned ? checks : checks.filter(Boolean) },
  ];
}

function mountComparison(byId) {
  const grid = byId("run-grid");
  const note = byId("run-note");
  const compare = byId("compare-runs");
  let aligned = false;
  function draw() {
    const lines = overviewRows(aligned).map(({ label, passed, slots }) => {
      const line = document.createElement("div");
      const caption = document.createElement("span");
      caption.textContent = label + " · " + passed;
      line.append(caption);
      for (const present of slots) {
        const cell = document.createElement("span");
        cell.className = present ? "present" : "absent";
        cell.setAttribute("aria-hidden", "true");
        cell.textContent = present ? "✓" : "−";
        line.append(cell);
      }
      return line;
    });
    grid.replaceChildren(...lines);
    byId("run-card").classList.toggle("aligned", aligned);
    note.textContent = aligned
      ? diff.missing + " checkout tests missing — order completion, first name and postal code."
      : "I left one group of tests out of Run B. See if you can identify it.";
    compare.textContent = aligned ? "Reset comparison" : "Compare test IDs";
  }
  compare.addEventListener("click", () => {
    aligned = !aligned;
    draw();
  });
  draw();
  compare.hidden = grid.hidden = false;
}

export function mountTour() {
  const byId = id => document.getElementById(id);
  const hero = byId("top");
  const nav = byId("tour-nav");
  const project = byId("tour-project");
  const buttons = Array.from(nav.querySelectorAll("[data-stop]"));
  const play = byId("play-tour");
  const advance = byId("advance-example");
  const result = byId("sample-result");
  const copy = byId("share-stop");
  const input = byId("share-url");
  const lead = byId("tour-title");
  const panels = { triage: byId("ticket-sample"), outage: byId("outage-sample"), coverage: byId("coverage-sample") };
  const originalTitle = document.title;
  let stop = "home";
  let step = 0;
  let timer;
  let playing = false;
  let copyTimer;

  const checks = trace.map((observation, index) => {
    const tick = document.createElement("button");
    tick.type = "button";
    tick.setAttribute("aria-label", clock(observation.time) + " UTC, " + observation.result);
    tick.dataset.state = observation.result;
    const mark = document.createElement("span");
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = observation.result === "pass" ? "✓" : "×";
    tick.append(mark, clock(observation.time));
    tick.addEventListener("click", () => select("outage", index));
    project.querySelector(".sample-ticks").append(tick);
    return tick;
  });

  for (const [name, count] of [["Baseline", diff.before], ["Candidate", diff.after]]) {
    const line = document.createElement("div");
    const label = document.createElement("span");
    label.textContent = name + " · " + count + " passed";
    line.append(label);
    for (const row of diff.rows) {
      const slot = document.createElement("i");
      if (name === "Candidate") slot.className = "test-" + row.state;
      line.append(slot);
    }
    project.querySelector(".test-bars").append(line);
  }

  function updateSample() {
    if (stop === "triage") {
      byId("rerun-result").textContent = step ? "How-to / Low" : "Pending";
      advance.textContent = step ? "Reset example" : "Rerun triage";
      result.textContent = step ? "Both agent edits were preserved." : "Will the original rules overwrite the edit?";
    }
    if (stop === "outage") {
      const { time, signal, incident } = trace[step];
      const label = incident?.resolved ? "Recovered" : signal === "open" ? "Incident open"
        : signal === "watch" ? "First failure" : "Service online";
      byId("outage-label").textContent = clock(time) + " · " + label;
      checks.forEach((item, i) => item.setAttribute("aria-pressed", String(i === step)));
      advance.textContent = step === trace.length - 1 ? "Restart" : "Next check";
      result.textContent = !incident
        ? (step ? "Waiting for a second failure." : "The first check passed.")
        : incident.resolved ? "Recovered at " + clock(incident.resolved) + " after " + (incident.resolved - incident.start) + " minutes."
          : "Detected at " + clock(incident.detected) + ". Started at " + clock(incident.start) + ".";
    }
    if (stop === "coverage") {
      advance.textContent = step ? "Reset example" : "Compare IDs";
      byId("missing-list").textContent = step
        ? "Missing checkout tests cover completion, first name and postal code."
        : "Each square represents one test ID.";
      result.textContent = step ? diff.missing + " checkout tests are missing." : "Did both runs test the same things?";
    }
  }

  function render(next, position, writeUrl = true) {
    const changed = next !== stop;
    stop = next;
    step = position;
    const item = examples[stop];
    const home = stop === "home";
    hero.dataset.view = stop;
    hero.classList.toggle("has-outcome", step > 0);
    byId("tour-intro").hidden = !home;
    byId("run-card").hidden = !home;
    project.hidden = home;
    buttons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.stop === stop)));
    clearTimeout(copyTimer);
    copy.querySelector("span").textContent = "Copy link";
    input.hidden = true;
    if (changed) {
      document.title = home ? originalTitle : item.name + " · David Kupratis";
      byId("tour-announcement").textContent = home ? "Portfolio overview" : item.name;
      if (!home) {
        byId("tour-kicker").textContent = "0" + stops.indexOf(stop) + " / " + item.name;
        const accent = document.createElement("em");
        accent.textContent = item.title[1];
        lead.replaceChildren(item.title[0] + " ", accent);
        byId("tour-summary").textContent = item.summary;
        byId("sample-title").textContent = item.label;
        for (const [id, [href, text]] of [["tour-demo", item.demo], ["tour-source", item.proof]]) {
          byId(id).href = href;
          byId(id).textContent = text;
        }
        for (const [key, panel] of Object.entries(panels)) panel.hidden = stop !== key;
      }
    }
    updateSample();
    if (writeUrl) {
      const url = location.pathname + location.search + stopLink(stop, step);
      history.replaceState(history.state, "", url);
    }
  }

  function setPlaying(on) {
    clearTimeout(timer);
    playing = on;
    play.setAttribute("aria-label", on ? "Pause project tour" : "Play project tour");
    play.querySelector("span").textContent = on ? "Pause" : "Play tour";
    play.querySelector("path").setAttribute("d", on ? "M3 2h4v12H3zm6 0h4v12H9z" : "M4 2 14 8 4 14Z");
    hero.classList.toggle("playing", on);
  }

  function autoplay() {
    const frame = nextFrame(stop, step);
    if (!frame) return setPlaying(false);
    timer = setTimeout(() => {
      render(...frame);
      autoplay();
    }, !step ? 5400 : stop === "outage" && step < trace.length - 1 ? 3000 : 4200);
  }

  function select(next, position) {
    setPlaying(false);
    render(next, position);
  }

  function showIntro() {
    const rect = hero.getBoundingClientRect();
    if (rect.top < 0 || rect.top > innerHeight / 2) hero.scrollIntoView({ block: "start" });
  }

  play.addEventListener("click", () => {
    setPlaying(!playing);
    if (!playing) return;
    if (stop === "home" || !nextFrame(stop, step)) render("triage", 0);
    showIntro();
    autoplay();
  });
  buttons.forEach((button, index) => {
    button.addEventListener("click", () => {
      select(button.dataset.stop, 0);
      showIntro();
    });
    button.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const offset = event.key === "ArrowLeft" ? -1 : 1;
      const i = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
        : (index + offset + buttons.length) % buttons.length;
      buttons[i].focus({ preventScroll: true });
      buttons[i].click();
    });
  });

  advance.addEventListener("click", () => select(stop, stop === "outage" ? (step + 1) % trace.length : 1 - step));
  copy.addEventListener("click", async () => {
    const url = new URL(location.pathname + stopLink(stop, step), location.origin).href;
    const label = copy.querySelector("span");
    clearTimeout(copyTimer);
    try {
      await navigator.clipboard.writeText(url);
      label.textContent = "Copied";
      copyTimer = setTimeout(() => { label.textContent = "Copy link"; }, 2300);
    } catch {
      input.hidden = false;
      input.value = url;
      input.focus();
      input.select();
    }
  });

  const start = byId("start-tour");
  start.href = "#tour-triage";
  start.addEventListener("click", event => {
    if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    select("triage", 0);
    showIntro();
    lead.tabIndex = -1;
    lead.focus({ preventScroll: true });
  });
  function restore() {
    setPlaying(false);
    const target = parseStop(location.hash);
    if (target) {
      render(target.stop, target.step, false);
      showIntro();
    } else if (!location.hash || location.hash === "#top") {
      render("home", 0, false);
    }
  }
  function interrupt() { if (playing) setPlaying(false); }
  project.addEventListener("focusin", interrupt);
  project.addEventListener("pointerdown", interrupt);
  document.addEventListener("visibilitychange", interrupt);
  document.addEventListener("keydown", event => { if (event.key === "Escape") interrupt(); });
  document.addEventListener("focusin", event => { if (!hero.contains(event.target)) interrupt(); });
  window.addEventListener("hashchange", restore);
  window.addEventListener("pagehide", interrupt);
  if ("IntersectionObserver" in window) {
    const watcher = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) interrupt(); });
    watcher.observe(hero);
  }
  mountComparison(byId);
  nav.hidden = false;
  restore();
}
