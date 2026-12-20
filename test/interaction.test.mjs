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
