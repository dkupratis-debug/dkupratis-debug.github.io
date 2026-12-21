import { compare as compareAccess } from "./labs/recovery-review/model.mjs";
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

// The same fixtures and rules power the full labs and these short examples.
export function casePreview(key, revealed) {
  if (key === "tests") {
    return {
      heading: "Which tests disappeared?",
      label: "Recorded Chromium runs", summary: "Both passed",
      action: "Compare test IDs", reset: "Reset comparison",
      href: "/labs/ci-coverage/",
      message: revealed
        ? diff.missing + " checkout tests are missing. They checked order completion, first name and postal code."
        : "Same commit, fewer tests. I left one group out of Run B. Which part of the store lost coverage?",
      rows: overviewRows(revealed),
    };
  }
  if (key === "outage") {
    const incident = trace.find(step => step.signal === "open").incident;
    return {
      heading: "When did the outage start?",
      label: "Simulated checks · UTC", summary: "Every 5 min",
      action: "Apply the rule", reset: "Reset timeline",
      href: "/labs/signal-replay/",
      message: revealed
        ? "The incident starts at " + clock(incident.start) + ". The second failure confirms it at " + clock(incident.detected) + ", five minutes later."
        : "The monitor needs two failures in a row. Which check starts the incident and which confirms it?",
      rows: trace.map(event => ({
        name: clock(event.time), value: event.result,
        highlight: !revealed ? "" : event.time === incident.start ? "Start" :
          event.time === incident.detected ? "Alert" : "",
      })),
    };
  }
  if (key !== "access") throw new RangeError("Unknown portfolio example");
  const access = compareAccess("access");
  const role = access.entries.find(row => row.status === "Role changed");
  return {
    heading: "Did access stay the same?",
    label: "Fictional access review", summary: access.before + " grants each",
    action: "Compare roles", reset: "Reset roles",
    href: "/labs/recovery-review/#access",
    message: revealed
      ? role.name + " gained " + role.current + " access. Replacing " + role.before + " counts as two of the " + access.count + " grant differences."
      : "The totals agree. Compare the grants for this account to see what a count alone would miss.",
    rows: [
      {name: role.name, value: role.scope},
      {name: "Approved", value: role.before},
      {name: "Current", value: revealed ? role.current : "Hidden"},
    ],
  };
}

const evidence = {
  tests: "ci-regression-report/blob/bef981d3384a412dc64123065d3b153e62292c5d/examples/playwright/README.md",
  outage: "dkupratis-debug.github.io/blob/main/labs/signal-replay/model.mjs",
  access: "access-review-diff/blob/317438106688aff28ede7a1e24e5621bf261cd86/tests/test_published_example.py",
};

export function caseLink(key, result = false) {
  if (!Object.hasOwn(evidence, key)) throw new RangeError("Unknown investigation");
  return "#case-" + key + (result ? "/result" : "");
}

export function parseCase(hash) {
  const match = /^#case-(tests|outage|access)(\/result)?$/.exec(hash);
  return match ? { key: match[1], result: !!match[2] } : null;
}

export function caseLinks(key, result) {
  return {
    share: "https://dkupratis-debug.github.io/" + caseLink(key, result),
    evidence: "https://github.com/dkupratis-debug/" + evidence[key],
  };
}

function mountComparison(byId) {
  const grid = byId("run-grid");
  const note = byId("run-note");
  const compare = byId("compare-runs");
  const group = byId("case-options");
  const choices = Array.from(group.querySelectorAll("button"));
  const selected = new Set();
  const next = byId("case-next");
  const copy = byId("copy-case");
  const fallback = byId("case-url");
  let notification;
  let revision = 0;
  let key = "tests";
  function make(type, value, className) {
    const el = document.createElement(type);
    if (className) el.className = className;
    el.textContent = value;
    return el;
  }
  function draw() {
    const aligned = selected.has(key);
    const view = casePreview(key, aligned);
    revision++;
    clearTimeout(notification);
    fallback.hidden = true;
    copy.textContent = aligned ? "Copy result" : "Copy case";
    byId("case-source").href = caseLinks(key, aligned).evidence;
    for (const button of choices) {
      const id = button.dataset.case;
      button.setAttribute("aria-pressed", String(id === key));
      button.classList.toggle("inspected", selected.has(id));
      button.setAttribute("aria-label", button.textContent.trim() + (selected.has(id) ? ", reviewed" : ""));
    }
    byId("case-label").textContent = view.label;
    byId("case-status").textContent = view.summary;
    byId("run-question").textContent = view.heading;
    byId("case-lab").href = view.href;
    byId("run-card").classList.toggle("aligned", aligned);
    grid.className = "run-grid " + key + "-preview";
    grid.replaceChildren(...view.rows.map(row => {
      const line = document.createElement("div");
      if (key === "outage") {
        line.className = row.value;
        const mark = make("b", row.value === "pass" ? "✓" : "×");
        mark.setAttribute("aria-hidden", "true");
        line.append(mark, make("time", row.name), make("small", row.highlight || row.value));
        if (row.highlight) line.classList.add("marked");
      } else if (key === "access") {
        line.append(make("small", row.name), make("b", row.value));
      } else {
        line.append(make("span", row.label + " · " + row.passed));
        for (const present of row.slots) {
          const cell = make("span", present ? "✓" : "−", present ? "present" : "absent");
          cell.setAttribute("aria-hidden", "true");
          line.append(cell);
        }
      }
      return line;
    }));
    note.textContent = view.message;
    compare.textContent = aligned ? "Reset" : view.action;
    compare.setAttribute("aria-label", aligned ? view.reset : view.action);
    const pending = choices.find(button => !selected.has(button.dataset.case));
    next.hidden = !aligned || !pending;
    next.dataset.next = pending?.dataset.case || "";
    next.textContent = pending ? "Next · " + pending.textContent.trim() + " →" : "";
    byId("case-finish").hidden = !!pending;
  }
  function choose(id) {
    key = id;
    draw();
    const hash = caseLink(key, selected.has(key));
    history.replaceState(history.state, "", location.pathname + location.search + hash);
  }
  copy.addEventListener("click", async () => {
    const before = ++revision;
    const label = selected.has(key) ? "Copy result" : "Copy case";
    const url = caseLinks(key, selected.has(key)).share;
    clearTimeout(notification);
    fallback.hidden = true;
    copy.textContent = label;
    try {
      await navigator.clipboard.writeText(url);
      if (before !== revision) return;
      copy.textContent = "Copied ✓";
      clearTimeout(notification);
      notification = setTimeout(() => { copy.textContent = label; }, 2000);
    } catch {
      if (before !== revision) return;
      fallback.hidden = false;
      fallback.value = url;
      fallback.focus();
      fallback.select();
    }
  });
  choices.forEach(button => button.addEventListener("click", () => choose(button.dataset.case)));
  compare.addEventListener("click", () => {
    if (selected.has(key)) selected.delete(key);
    else selected.add(key);
    choose(key);
  });
  next.addEventListener("click", () => {
    choose(next.dataset.next);
    choices.find(button => button.dataset.case === key).focus({ preventScroll: true });
  });
  draw();
  group.hidden = compare.hidden = grid.hidden = copy.hidden = false;
  return {
    show({ key: id, result }) {
      key = id;
      if (result) selected.add(id);
      else selected.delete(id);
      draw();
    },
  };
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
  let copyRevision = 0;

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

  function drawCoverage() {
    const lines = overviewRows(Boolean(step)).map(({ label, passed, slots }) => {
      const line = document.createElement("div");
      const name = document.createElement("span");
      name.textContent = label + " · " + passed + " passed";
      line.append(name);
      for (const present of slots) {
        const slot = document.createElement("i");
        if (!present) slot.className = "test-missing";
        line.append(slot);
      }
      return line;
    });
    project.querySelector(".test-bars").replaceChildren(...lines);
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
      drawCoverage();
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
    copyRevision++;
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
      const url = location.pathname + location.search + (home ? "#top" : stopLink(stop, step));
      history.replaceState(history.state, "", url);
    }
  }

  function setPlaying(on) {
    clearTimeout(timer);
    playing = on;
    play.setAttribute("aria-label", on ? "Pause project tour" : "Play tour");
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
    const revision = ++copyRevision;
    clearTimeout(copyTimer);
    input.hidden = true;
    try {
      await navigator.clipboard.writeText(url);
      if (revision !== copyRevision) return;
      label.textContent = "Copied";
      copyTimer = setTimeout(() => { label.textContent = "Copy link"; }, 2300);
    } catch {
      if (revision !== copyRevision) return;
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
    const entry = parseCase(location.hash);
    if (entry) {
      render("home", 0, false);
      comparison.show(entry);
      if (matchMedia("(max-width: 51rem)").matches) {
        byId("run-card").scrollIntoView({ block: "start" });
      } else {
        showIntro();
      }
    } else if (target) {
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
  const comparison = mountComparison(byId);
  nav.hidden = false;
  restore();
}
