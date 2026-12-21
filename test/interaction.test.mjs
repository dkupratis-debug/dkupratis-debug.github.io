import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { mountTour } from "../tour.mjs";

const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");

// Deliver synthetic events to the same handlers the page registers. Keep the
// return value so a test can await a clipboard handler without a real timer.
function element(dataset = {}) {
  const listeners = new Map();
  const parts = new Map();
  return {
    dataset, textContent: "", classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
    },
    removeEventListener(name, fn) { listeners.get(name)?.delete(fn); },
    emit(name, event = {}) {
      let result;
      for (const fn of listeners.get(name) ?? []) result = fn(event);
      return result;
    },
    click() { return this.emit("click"); },
    setAttribute(name, value) { this[name] = value; },
    querySelector(selector) {
      if (!parts.has(selector)) parts.set(selector, element());
      return parts.get(selector);
    },
    querySelectorAll() { return []; },
    append() {}, replaceChildren() {},
    select() { this.selected = this.value; },
    focus() { this.focused = true; },
    scrollIntoView() { this.scrolled = true; },
    getBoundingClientRect() { return { top: 0 }; },
  };
}

function workbench(additionalNodes = []) {
  const video = element();
  const toggle = element();
  const nodes = new Map([
    ...additionalNodes,
    ["workbench-animation", video], ["workbench-toggle", toggle], ["workbench-status", element()],
  ]);
  const document = Object.assign(element(), {
    documentElement: element(), hidden: false, getElementById: id => nodes.get(id),
  });
  let playback;
  class IntersectionObserver {
    constructor(callback) { this.deliver = callback; }
    observe(target) { if (target === video) playback = this; }
    disconnect() { this.disconnected = true; }
  }
  const reduce = Object.assign(element(), { matches: false });
  const connection = Object.assign(element(), { saveData: false });
  const window = { IntersectionObserver, matchMedia: q => q.includes("reduced-motion") ? reduce : element() };
  const log = [];
  video.paused = true;
  video.play = async () => { log.push("play"); video.paused = false; video.emit("play"); };
  video.pause = () => { log.push("pause"); video.paused = true; video.emit("pause"); };
  runInNewContext(main, { document, window, navigator: { connection }, IntersectionObserver });
  return {
    log, toggle, connection, reduce,
    visible(...ratios) {
      if (playback.disconnected) return;
      playback.deliver(ratios.map(intersectionRatio => ({
        target: video, intersectionRatio, isIntersecting: intersectionRatio > 0,
      })));
    },
    hide(hidden) { document.hidden = hidden; document.emit("visibilitychange"); },
  };
}

test("the dispatch movie waits for 55% visibility and follows the latest observation", () => {
  const view = workbench();
  view.visible(.01);
  view.visible(.9, .54);
  assert.deepEqual(view.log, []);
  view.visible(.55);
  view.visible(.9);
  view.hide(true);
  view.visible(.95);
  assert.deepEqual(view.log, ["play", "pause"]);
  view.hide(false);
  view.visible(.4);
  assert.deepEqual(view.log, ["play", "pause", "play", "pause"]);
});

test("the movie respects manual pause after scrolling away and returning", () => {
  const view = workbench();
  view.visible(1);
  view.toggle.click();
  view.visible(0);
  view.visible(1);
  view.hide(true);
  view.hide(false);
  assert.deepEqual(view.log, ["play", "pause"]);
});

test("enabling reduced motion or data saving stops automatic playback", () => {
  for (const [setting, flag] of [["reduce", "matches"], ["connection", "saveData"]]) {
    const view = workbench();
    view.visible(1);
    view[setting][flag] = true;
    view[setting].emit("change");
    view.visible(1);
    assert.deepEqual(view.log, ["play", "pause"], setting);
  }
});

function mobileTour(t, writeText) {
  const location = new URL("https://preview.example/?source=test#tour-triage");
  const history = { replaceState(_, __, url) { location.href = new URL(url, location); } };
  const window = element();
  const get = id => window.querySelector("#" + id);
  const document = Object.assign(element(), { getElementById: get, createElement: () => element() });
  const stops = ["home", "triage", "outage", "coverage"].map(stop => element({ stop }));
  get("tour-nav").querySelectorAll = () => stops;
  const globals = {
    window, document, location, history, innerHeight: 700,
    navigator: { clipboard: { writeText } }, matchMedia: () => ({ matches: true }),
  };
  // mountTour is an ES module. Restore every browser global at the end of each test.
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }
  mountTour();
  return { get, stops, window, location };
}

test("keyboard Home returns to the overview while an explicit case still scrolls to its result", t => {
  const { get, stops, window, location } = mobileTour(t);
  assert.equal(get("top").dataset.view, "triage");
  stops[1].emit("keydown", { key: "Home", preventDefault() {} });
  assert.equal(location.href, "https://preview.example/?source=test#top");
  assert.equal(stops[0].focused, true);
  assert.equal(get("tour-intro").hidden, false);
  window.emit("hashchange");
  assert.ok(!get("run-card").scrolled);
  location.hash = "#case-tests/result";
  window.emit("hashchange");
  assert.equal(get("run-card").scrolled, true);
  assert.equal(get("compare-runs").textContent, "Reset");
});

for (const outcome of ["resolve", "reject"]) {
  test("late clipboard " + outcome + " cannot affect another tour stop", async t => {
    const deferred = Promise.withResolvers();
    const copied = [];
    const { get, stops } = mobileTour(t, url => { copied.push(url); return deferred.promise; });
    const copy = get("share-stop");
    const pending = copy.click();
    assert.deepEqual(copied, ["https://preview.example/#tour-triage"]);
    stops[3].click();
    deferred[outcome]();
    await pending;
    assert.equal(get("top").dataset.view, "coverage");
    assert.equal(copy.querySelector("span").textContent, "Copy link");
    assert.equal(get("share-url").hidden, true);
    assert.ok(!get("share-url").focused);
  });
}

test("a current clipboard rejection still selects the right link for manual copying", async t => {
  const { get } = mobileTour(t, async () => { throw new Error("denied"); });
  get("advance-example").click();
  await get("share-stop").click();
  const input = get("share-url");
  assert.equal(input.hidden, false);
  assert.equal(input.focused, true);
  assert.equal(input.selected, "https://preview.example/#tour-triage/1");
});

for (const olderOutcome of ["resolve", "reject"]) {
  test("case copy ignores an older " + olderOutcome + " after the latest attempt finishes", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const older = Promise.withResolvers();
    const newer = Promise.withResolvers();
    const attempts = [older, newer];
    const { get } = mobileTour(t, () => attempts.shift().promise);
    const copy = get("copy-case"), fallback = get("case-url");
    const oldPending = copy.click();
    const newPending = copy.click();
    const newerOutcome = olderOutcome === "resolve" ? "reject" : "resolve";
    newer[newerOutcome]();
    await newPending;
    const expectedLabel = newerOutcome === "resolve" ? "Copied \u2713" : "Copy case";
    assert.equal(copy.textContent, expectedLabel);
    assert.equal(fallback.hidden, newerOutcome === "resolve");
    const newestFocus = fallback.focused;
    older[olderOutcome]();
    await oldPending;
    assert.equal(copy.textContent, expectedLabel);
    assert.equal(fallback.hidden, newerOutcome === "resolve");
    assert.equal(fallback.focused, newestFocus, "an older rejection must not steal focus");
  });
}

test("case copy retry clears the previous manual-copy fallback and confirmation", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const attempts = [];
  const { get } = mobileTour(t, () => {
    const attempt = Promise.withResolvers();
    attempts.push(attempt);
    return attempt.promise;
  });
  const copy = get("copy-case"), fallback = get("case-url");
  let pending = copy.click();
  attempts[0].reject();
  await pending;
  assert.equal(fallback.hidden, false);
  assert.equal(fallback.selected, fallback.value);
  pending = copy.click();
  assert.equal(fallback.hidden, true, "a retry hides the obsolete failure input");
  attempts[1].resolve();
  await pending;
  assert.equal(copy.textContent, "Copied \u2713");
  pending = copy.click();
  assert.equal(copy.textContent, "Copy case", "a pending retry cannot retain a success claim");
  t.mock.timers.tick(2000);
  assert.equal(copy.textContent, "Copy case");
  attempts[2].reject();
  await pending;
  assert.equal(fallback.hidden, false);
  assert.equal(copy.textContent, "Copy case");
});

const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("changing motion preferences preserves pause and only moves focus off a disappearing control", () => {
  const train = element(), pause = element(), sky = element(), bar = element();
  const reduce = Object.assign(element(), { matches: false });
  const stage = Object.assign(element(), { nextElementSibling: bar });
  train.closest = () => stage;
  train.classList.toggle = (key, on) => { train[key] = on; };
  const nodes = {
    "tour-nav": bar, "animas-evening": sky, "train-motion": pause,
    landscape: element(), snow: { getContext: () => null },
  };
  const document = Object.assign(element(), {
    documentElement: element(), getElementById: id => nodes[id],
    querySelector: selector => selector === ".sunset" ? train : null,
  });
  sky.focus = options => {
    assert.equal(pause.hidden, false);
    assert.equal(options.preventScroll, true);
    document.activeElement = sky;
  };
  const window = { matchMedia: query => query.includes("reduced-motion") ? reduce : element() };
  runInNewContext(main, { document, window, navigator: {} });
  function setPreference(reduced) { reduce.matches = reduced; reduce.emit("change"); }
  assert.equal(train.running, true);
  document.activeElement = pause;
  pause.click();
  setPreference(true);
  assert.equal(pause.hidden, true);
  assert.equal(document.activeElement, sky);
  setPreference(false);
  assert.equal(document.activeElement, sky);
  assert.equal(train.running, false);
  pause.click();
  assert.equal(train.running, true);
  document.activeElement = bar;
  setPreference(true);
  assert.equal(train.running, false);
  assert.equal(document.activeElement, bar);
});

function yard() {
  const scene = Object.assign(element(), { hidden: false });
  const plan = Object.assign(element(), { hidden: true });
  const pause = Object.assign(element(), { hidden: true });
  const view = Object.assign(element(), { hidden: false, parentElement: element() });
  const canvas = Object.assign(element(), { getContext: () => ({}) });
  const train = element(), bar = element(), other = element();
  const stage = Object.assign(element(), { nextElementSibling: bar });
  train.closest = () => stage;
  scene.classList.toggle = (key, on) => { scene[key] = on; };
  const reduce = Object.assign(element(), { matches: false });
  const nodes = {
    "tour-nav": bar, "train-motion": element(), "animas-evening": element(),
    landscape: scene, plan, snow: canvas, "yard-motion": pause, "switch-view": view,
  };
  const document = Object.assign(element(), {
    documentElement: element(), hidden: false, activeElement: other,
    getElementById: id => nodes[id],
    querySelector: selector => selector === ".sunset" ? train : null,
  });
  let focusMoves = 0, observation, nextFrame = 0;
  const frames = new Map();
  view.focus = options => {
    assert.equal(pause.hidden, false, "move focus before hiding the old control");
    assert.equal(view.hidden || view.parentElement.hidden, false);
    assert.equal(options.preventScroll, true);
    focusMoves++;
    document.activeElement = view;
  };
  class IntersectionObserver {
    constructor(callback) { this.deliver = callback; }
    observe(target) { if (target === scene) observation = this; }
    disconnect() {}
  }
  const window = { IntersectionObserver, matchMedia: q => q.includes("reduced-motion") ? reduce : element() };
  runInNewContext(main, {
    document, window, navigator: {}, IntersectionObserver,
    requestAnimationFrame(callback) { const id = ++nextFrame; frames.set(id, callback); return id; },
    cancelAnimationFrame(id) { frames.delete(id); },
  });
  return {
    scene, plan, pause, view, canvas, document, other,
    get frames() { return frames.size; },
    get focusMoves() { return focusMoves; },
    visible(...states) { observation.deliver(states.map(isIntersecting => ({ isIntersecting }))); },
    reduce(matches) { reduce.matches = matches; reduce.emit("change"); },
    hide(hidden) { document.hidden = hidden; document.emit("visibilitychange"); },
  };
}

for (const latestVisible of [false, true]) {
  test("yard uses the latest batched visibility when it becomes " + (latestVisible ? "visible" : "hidden"), () => {
    const yardView = yard();
    yardView.visible(!latestVisible, latestVisible);
    assert.equal(yardView.frames, latestVisible ? 1 : 0);
    assert.equal(yardView.scene["scenery-paused"], !latestVisible);
    assert.equal(yardView.focusMoves, 0);
  });
}

test("yard ignores an empty visibility batch without changing its motion state", () => {
  const yardView = yard();
  for (const visible of [true, false]) {
    yardView.visible(visible);
    assert.doesNotThrow(() => yardView.visible());
    assert.equal(yardView.frames, visible ? 1 : 0);
    assert.equal(yardView.scene["scenery-paused"], !visible);
  }
});

test("yard reduced motion moves focus before hiding its focused control and preserves a deliberate pause", () => {
  const yardView = yard();
  yardView.visible(true);
  assert.equal(yardView.frames, 1);
  yardView.document.activeElement = yardView.pause;
  yardView.pause.click();
  assert.equal(yardView.frames, 0);
  yardView.reduce(true);
  assert.equal(yardView.pause.hidden, true);
  assert.equal(yardView.canvas.hidden, true);
  assert.equal(yardView.document.activeElement, yardView.view);
  assert.equal(yardView.focusMoves, 1);
  yardView.reduce(false);
  assert.equal(yardView.pause.hidden, false);
  assert.equal(yardView.pause["aria-label"], "Resume scenery");
  assert.equal(yardView.scene["scenery-paused"], true);
  assert.equal(yardView.frames, 0);
  assert.equal(yardView.document.activeElement, yardView.view);
  yardView.pause.click();
  assert.equal(yardView.frames, 1);
  assert.equal(yardView.focusMoves, 1);
});

test("yard environmental pauses leave other focus alone and resume only when visible", () => {
  const yardView = yard();
  yardView.visible(true);
  yardView.reduce(true);
  assert.equal(yardView.frames, 0);
  assert.equal(yardView.document.activeElement, yardView.other);
  yardView.visible(false);
  yardView.reduce(false);
  assert.equal(yardView.frames, 0);
  assert.equal(yardView.pause.hidden, false);
  yardView.document.activeElement = yardView.pause;
  yardView.hide(true);
  yardView.visible(true);
  assert.equal(yardView.frames, 0);
  assert.equal(yardView.document.activeElement, yardView.pause);
  yardView.hide(false);
  assert.equal(yardView.frames, 1);
  yardView.document.activeElement = yardView.view;
  yardView.view.click();
  assert.equal(yardView.plan.hidden, false);
  assert.equal(yardView.pause.hidden, true);
  assert.equal(yardView.frames, 0);
  yardView.view.click();
  assert.equal(yardView.frames, 1);
  assert.equal(yardView.document.activeElement, yardView.view);
  assert.equal(yardView.focusMoves, 0);
});

function compactNav(media = Object.assign(element(), { matches: true })) {
  const button = element(), links = element(), first = links.querySelector("a");
  button.getAttribute = name => button[name];
  button.contains = node => node === button;
  links.contains = node => node === first || node === links;
  const document = Object.assign(element(), {
    documentElement: element(),
    getElementById: id => ({ "portfolio-menu": button, "portfolio-links": links })[id],
    querySelector: () => null,
  });
  const window = Object.assign(element(), {
    matchMedia: query => query === "(max-width: 59rem)" ? media : element(),
  });
  runInNewContext(main, { document, window, navigator: {} });
  return { button, links, first, media, document };
}

test("the compact menu has a named disclosure and keeps every destination without JS", () => {
  assert.match(page, /<button[^>]+hidden[^>]+id="portfolio-menu"[^>]+aria-label="Portfolio menu"[^>]+aria-controls="portfolio-links"/);
  const nav = page.match(/<nav class="site-nav" id="portfolio-links" aria-label="Portfolio">([\s\S]*?)<\/nav>/);
  assert.ok(nav);
  assert.deepEqual([...nav[1].matchAll(/href="([^"]+)"/g)].map(m => m[1]), [
    "#projects", "#labs", "#case-studies", "#more-projects", "#security-projects",
    "#exp", "#about", "#contact", "/journal/",
  ]);
});

test("menu closes on a destination, outside tap or focus, and Escape restores the trigger", () => {
  const { button, links, first, document } = compactNav();
  assert.equal(button.hidden, false);
  assert.equal(button["aria-expanded"], "false");
  for (const event of ["focusin", "pointerdown"]) {
    button.click();
    document.emit(event, { target: first });
    assert.equal(button["aria-expanded"], "true");
    document.emit(event, { target: element() });
    assert.equal(button["aria-expanded"], "false");
  }
  button.click();
  links.emit("click", { target: { closest: tag => tag === "a" ? first : null } });
  assert.equal(button["aria-expanded"], "false");
  button.click();
  document.emit("keydown", { key: "Escape" });
  assert.equal(button["aria-expanded"], "false");
  assert.equal(button.focused, true);
});

test("the menu still responds to rotation with a legacy media listener", () => {
  let rotate;
  const { button, media } = compactNav({ matches: true, addListener(fn) { rotate = fn; } });
  assert.equal(button.hidden, false);
  button.click();
  assert.equal(button["aria-expanded"], "true");
  media.matches = false;
  rotate();
  assert.equal(button.hidden, true);
  assert.equal(button["aria-expanded"], "false");
});

test("changing between wide and narrow navigation preserves access for keyboard users", () => {
  const { document, button, media, first } = compactNav();
  document.activeElement = button;
  media.matches = false;
  media.emit("change");
  assert.equal(button.hidden, true);
  assert.equal(first.focused, true);
  document.activeElement = first;
  media.matches = true;
  media.emit("change");
  assert.equal(button.hidden, false);
  assert.equal(button["aria-expanded"], "true");
});

test("wrapped navigation gives the page room and sticks again when it fits", () => {
  const bar = element(), link = element(), section = element(), root = element();
  const window = Object.assign(element(), { innerHeight: 600, scrollY: 0 });
  let update, height = 125, tall;
  root.scrollHeight = 2300;
  link.hash = "#featured";
  root.classList.toggle = (name, on) => { if (name === "tall-nav") tall = on; };
  bar.getBoundingClientRect = () => ({ height, bottom: height });
  section.getBoundingClientRect = () => ({ top: 960 });
  window.requestAnimationFrame = fn => { update = fn; return 1; };
  window.matchMedia = () => element();
  const document = Object.assign(element(), {
    documentElement: root,
    querySelector: name => name === ".site-bar" ? bar : null,
    querySelectorAll: name => name.startsWith(".site-nav a[") ? [link] : [],
    getElementById: id => id === "featured" ? section : null,
  });
  runInNewContext(main, { document, window, navigator: {} });
  update();
  assert.equal(tall, false);
  height = 502;
  window.emit("resize");
  update();
  assert.equal(tall, true);
  height = 125;
  window.emit("resize");
  update();
  assert.equal(tall, false);
});

test("a rerun keeps High and preserves the original Urgent request, then resets", () => {
  const card = page.split('id="priority-trace"')[1].split("</details>")[0];
  const values = [...card.matchAll(/<strong>([^<]+)<\/strong>/g)].slice(0, 3).map(m => m[1]);
  assert.deepEqual(values, ["Urgent", "Low", "High"]);
  const root = element();
  const next = root.querySelector("#trace-next");
  const message = root.querySelector("#trace-outcome");
  const agent = root.querySelector(".decision-flow div:last-child strong");
  agent.textContent = values[2];
  workbench([["priority-trace", root]]);
  assert.equal(root.querySelector(".trace-step").hidden, false);
  for (let i = 0; i < 2; i++) {
    assert.equal(agent.textContent, "Pending");
    assert.match(message.textContent, /Urgent.*Low/);
    assert.equal(next.textContent, "Set to High");
    next.click();
    assert.equal(agent.textContent, "High");
    assert.equal(next.textContent, "Rerun triage");
    next.click();
    assert.equal(agent.textContent, "High");
    assert.match(message.textContent, /Still High.*original Urgent/);
    assert.equal(next.textContent, "Start over");
    next.click();
  }
});

test("the three invoice examples preserve the public sample and have distinct findings", () => {
  const card = page.split('<fieldset class="invoice-check">')[1].split("</fieldset>")[0];
  assert.equal((card.match(/type="radio"/g) || []).length, 3);
  assert.equal((card.match(/\bchecked\b/g) || []).length, 1);
  for (const [id, source, ledger, reason] of [
    ["101", "USD 89.03", "USD 89.30", "27 cents higher"],
    ["102", "EUR 410.00", "USD 410.00", "Different currencies"],
    ["105", "USD 450.00 each", "USD 450.00", "Duplicate ID"]
  ]) {
    const option = card.split('id="source-' + id + '"')[1].split(">")[0];
    const ref = option.match(/aria-describedby="([^"]+)"/)[1];
    const example = card.split('id="' + ref + '"')[1].split("</div>")[0];
    assert.ok(card.includes('for="source-' + id + '">INV-' + id + '</label>'));
    assert.ok(example.includes("<b>" + source + "</b>"));
    assert.ok(example.includes("<b>" + ledger + "</b>"));
    assert.ok(card.includes('<p class="invoice-' + id + '"><strong>' + reason));
  }
  assert.ok(card.includes("33c6a8ec586bb99bd44afbdc35c6da913cd9d3e8/app.mjs#L12-L28"));
  assert.equal(Math.round(89.30 * 100) - Math.round(89.03 * 100), 27);
});


test("a queued reveal observation is harmless after reduced motion disconnects it", () => {
  const reduce = Object.assign(element(), { matches: false });
  const root = element(), reveal = element();
  const classes = new Set();
  reveal.classList = {
    add: name => classes.add(name), remove: name => classes.delete(name),
    contains: name => classes.has(name),
  };
  reveal.getBoundingClientRect = () => ({ top: 1000, bottom: 1100 });
  const observers = [];
  class IntersectionObserver {
    constructor(callback) { this.deliver = callback; observers.push(this); }
    observe() {}
    unobserve() {}
    disconnect() { this.disconnected = true; }
  }
  const document = Object.assign(element(), {
    documentElement: root, getElementById: () => null, querySelector: () => null,
    querySelectorAll: selector => selector === ".reveal" ? [reveal] : [],
  });
  const window = {
    IntersectionObserver, innerHeight: 600,
    matchMedia: query => query.includes("reduced-motion") ? reduce : element(),
  };
  runInNewContext(main, { document, window, navigator: {}, IntersectionObserver });
  assert.equal(classes.has("pending"), true);
  reduce.matches = true;
  reduce.emit("change");
  assert.equal(observers[0].disconnected, true);
  assert.equal(classes.has("pending"), false);
  assert.equal(classes.has("is-in"), true);
  // Disconnect removes observations, but an already queued delivery can still arrive.
  assert.doesNotThrow(() => observers[0].deliver([{ target: reveal, isIntersecting: true }]));
  assert.equal(classes.has("is-in"), true, "content must remain available without motion");
});


test("a delayed close event cannot empty a newly reopened project preview or steal focus", () => {
  const dialog = Object.assign(element(), {
    open: false,
    showModal() { this.open = true; },
    close() { this.open = false; },
  });
  const media = element(), title = element(), original = element(), close = element();
  media.replaceChildren = (...children) => { media.children = children; };
  const links = ["First project", "Second project"].map((name, index) => {
    const link = element({ projectTitle: name });
    link.href = "https://portfolio.example/screenshot-" + index + ".png";
    link.querySelector("img").alt = name + " screenshot";
    return link;
  });
  const nodes = {
    "project-preview": dialog, "project-preview-title": title, "project-preview-media": media,
    "project-preview-original": original, "project-preview-close": close,
  };
  const document = Object.assign(element(), {
    documentElement: element(), getElementById: id => nodes[id], querySelector: () => null,
    querySelectorAll: selector => selector === ".project-image" ? links : [],
  });
  const window = { matchMedia: () => Object.assign(element(), { matches: true }) };
  runInNewContext(main, { document, window, navigator: {}, Image: class {} });
  const activate = link => {
    let prevented = false;
    link.emit("click", { button: 0, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
  };
  activate(links[0]);
  close.click();
  assert.equal(dialog.open, false);
  activate(links[1]);
  assert.equal(dialog.open, true);
  // Native dialog.close() queues its close event; reopening can precede delivery.
  dialog.emit("close");
  assert.equal(media.children.length, 1);
  assert.equal(media.children[0].src, links[1].href);
  assert.equal(media.children[0].alt, links[1].querySelector("img").alt);
  assert.equal(title.textContent, "Second project");
  assert.equal(original.href, links[1].href);
  assert.equal(links[1].focused, undefined);
  close.click();
  dialog.emit("close");
  assert.equal(media.children.length, 0);
  assert.equal(links[1].focused, true, "the actual close still returns focus to its opener");
});
