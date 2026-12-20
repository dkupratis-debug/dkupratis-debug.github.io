import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createHash } from "node:crypto";

const script = readFileSync(new URL("../main.js", import.meta.url), "utf8");
const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function element() {
  const events = new Map();
  return {
    dataset: {}, style: {}, hidden: false, textContent: "",
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(name, fn) {
      if (!events.has(name)) events.set(name, []);
      events.get(name).push(fn);
    },
    emit(name, event = {}) { for (const fn of events.get(name) || []) fn(event); },
    setAttribute(name, value) { this[name] = value; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
}

function mount({ reduced = false, saveData = false, observer = true } = {}) {
  const route = element(), toggle = element(), status = element(), trace = element(), art = element();
  let statusText = "", statusUpdates = 0;
  Object.defineProperty(status, "textContent", {
    get() { return statusText; },
    set(value) { statusText = value; statusUpdates++; },
  });
  const reduce = Object.assign(element(), { matches: reduced });
  const connection = Object.assign(element(), { saveData });
  const nodes = { "evidence-route": route, "evidence-route-toggle": toggle,
    "evidence-route-status": status, "evidence-route-art": art };
  route.querySelector = selector => selector === ".evidence-route__trace" ? trace : null;
  let resets = 0, observation;
  Object.defineProperty(route, "offsetWidth", { get() { resets++; return 1000; } });
  const document = Object.assign(element(), {
    documentElement: element(), hidden: false, getElementById: id => nodes[id],
    activeElement: toggle,
  });
  class IntersectionObserver {
    constructor(fn) { this.fn = fn; }
    observe(target) { if (target === art) observation = this; }
    disconnect() {}
  }
  const window = { matchMedia: q => q.includes("reduced-motion") ? reduce : element() };
  if (observer) window.IntersectionObserver = IntersectionObserver;
  runInNewContext(script, { document, window, navigator: { connection }, IntersectionObserver });
  return {
    route, toggle, status, document,
    get statusUpdates() { return statusUpdates; },
    get resets() { return resets; },
    visible(...ratios) { observation.fn(ratios.map(ratio => ({ isIntersecting: ratio > 0, intersectionRatio: ratio }))); },
    intersection(isIntersecting, intersectionRatio) { observation.fn([{ isIntersecting, intersectionRatio }]); },
    hide(value) { document.hidden = value; document.emit("visibilitychange"); },
    reduce(value) { reduce.matches = value; reduce.emit("change"); },
    saveData(value) { connection.saveData = value; connection.emit("change"); },
    click() { toggle.emit("click"); },
    finish(name = "evidence-route-trace", target = trace) { trace.emit("animationend", { target, animationName: name }); },
  };
}

test("the route starts only at sufficient visibility, using the last observer entry", () => {
  const view = mount();
  assert.equal(view.route.dataset.motion, "idle");
  view.visible(.54);
  view.visible(.9, .1);
  assert.equal(view.route.dataset.motion, "idle");
  view.visible(.55);
  assert.equal(view.route.dataset.motion, "running");
  assert.equal(view.toggle.textContent, "Pause route");
});

test("environment pauses preserve progress and a deliberate pause survives every return", () => {
  const view = mount();
  view.visible(1);
  view.visible(0);
  assert.equal(view.route.dataset.motion, "paused");
  view.hide(true);
  view.visible(1);
  assert.equal(view.route.dataset.motion, "paused");
  view.hide(false);
  assert.equal(view.route.dataset.motion, "running");
  view.click();
  view.visible(0);
  view.hide(true);
  view.visible(1);
  view.hide(false);
  assert.equal(view.route.dataset.motion, "paused");
  assert.equal(view.resets, 0);
  view.click();
  assert.equal(view.route.dataset.motion, "running");
  assert.equal(view.resets, 0);
});

test("manual playback can start at the viewport edge without meeting the autoplay threshold", () => {
  const view = mount();
  view.visible(.1);
  assert.equal(view.route.dataset.motion, "idle");
  view.click();
  assert.equal(view.route.dataset.motion, "running");
  view.visible(0);
  assert.equal(view.route.dataset.motion, "paused");
  view.visible(.1);
  assert.equal(view.route.dataset.motion, "running");
});

test("an intersecting zero-ratio edge permits manual play until a fully outside observation", () => {
  const view = mount();
  view.intersection(false, 0);
  view.intersection(true, 0);
  assert.equal(view.route.dataset.motion, "idle", "edge adjacency must not trigger autoplay");
  view.click();
  assert.equal(view.route.dataset.motion, "running");
  // Entering farther below .55 may deliver no new event: manual play already runs.
  view.intersection(false, 0);
  assert.equal(view.route.dataset.motion, "paused");
  view.intersection(true, 0);
  assert.equal(view.route.dataset.motion, "running");
  assert.equal(view.resets, 0);
  view.click();
  view.intersection(false, 0);
  view.intersection(true, 0);
  assert.equal(view.route.dataset.motion, "paused", "edge entry preserves an explicit pause");
});

test("only the route's completion event ends playback, and replay is deliberate", () => {
  const view = mount();
  view.visible(1);
  view.finish("evidence-route-signal");
  view.finish("evidence-route-trace", {});
  assert.equal(view.route.dataset.motion, "running");
  view.finish();
  assert.equal(view.route.dataset.motion, "complete");
  assert.equal(view.toggle.textContent, "Replay route");
  view.visible(0);
  view.hide(true);
  view.visible(1);
  view.hide(false);
  assert.equal(view.route.dataset.motion, "complete");
  view.click();
  assert.equal(view.route.dataset.motion, "running");
  assert.equal(view.resets, 1);
});

test("reduced motion stops the route without hiding its focused control or later autoplay", () => {
  const view = mount();
  view.visible(1);
  view.reduce(true);
  assert.equal(view.route.dataset.motion, "complete");
  assert.equal(view.toggle.hidden, false);
  assert.equal(view.document.activeElement, view.toggle);
  assert.equal(view.toggle["aria-disabled"], "true");
  view.click();
  assert.equal(view.resets, 0);
  view.reduce(false);
  assert.equal(view.route.dataset.motion, "complete");
  assert.equal(view.toggle["aria-disabled"], "false");
  view.click();
  assert.equal(view.route.dataset.motion, "running");
});

test("completed route visibility events do not repeat announcements, but real changes still announce", () => {
  const view = mount();
  view.visible(1);
  view.finish();
  const completedUpdates = view.statusUpdates;
  assert.equal(view.status.textContent, "Route complete. Explore the evidence below.");
  for (let repeat = 0; repeat < 2; repeat++) {
    view.visible(0);
    view.visible(1);
    view.hide(true);
    view.hide(false);
    view.finish();
  }
  assert.equal(view.statusUpdates, completedUpdates);
  view.click();
  assert.equal(view.statusUpdates, completedUpdates + 1);
  assert.equal(view.status.textContent, "Four-second route playing. Evidence stays available.");
  view.click();
  assert.equal(view.statusUpdates, completedUpdates + 2);
  assert.equal(view.status.textContent, "Route paused. Evidence stays available.");
  view.visible(0);
  view.visible(1);
  assert.equal(view.statusUpdates, completedUpdates + 2);
});

test("an initial reduced-motion preference keeps a still view until an explicit request", () => {
  const view = mount({ reduced: true });
  view.visible(1);
  view.click();
  assert.equal(view.route.dataset.motion, "idle");
  view.reduce(false);
  assert.equal(view.route.dataset.motion, "idle");
  view.click();
  assert.equal(view.route.dataset.motion, "running");
});

test("data saving blocks automatic motion but permits deliberate playback", () => {
  const view = mount({ saveData: true });
  view.visible(1);
  assert.equal(view.route.dataset.motion, "idle");
  view.click();
  assert.equal(view.route.dataset.motion, "running");
  view.hide(true);
  assert.equal(view.route.dataset.motion, "paused");
  view.hide(false);
  assert.equal(view.route.dataset.motion, "running");
  const automatic = mount();
  automatic.visible(1);
  automatic.saveData(true);
  assert.equal(automatic.route.dataset.motion, "paused");
});

test("without IntersectionObserver the route waits for a manual request", () => {
  const view = mount({ observer: false });
  assert.equal(view.route.dataset.motion, "idle");
  view.click();
  assert.equal(view.route.dataset.motion, "running");
});

test("every evidence step is ordinary readable HTML with local and revision-specific links", () => {
  const route = page.split('id="evidence-route"')[1].split("</section>")[0];
  assert.deepEqual([...route.matchAll(/<h3>([^<]+)<\/h3>/g)].map(match => match[1]), ["Reproduce", "Protect", "Verify"]);
  const steps = route.split('<ol class="evidence-route__steps">')[1].split("</ol>")[0];
  assert.equal((steps.match(/<li>/g) || []).length, 3);
  assert.equal((steps.match(/<a href=/g) || []).length, 6);
  assert.doesNotMatch(steps, /\shidden\b|<(?:li|h3|p|a)[^>]*aria-hidden|<details/);
  assert.match(steps, /\/labs\/json-echo\//);
  assert.match(steps, /pull\/118/);
  assert.match(steps, /97077cd00d52f4619c87888d8fce3b7f968539ba\/tests\/test_json_echo.py/);
  assert.match(route, /does not run the API/);
});

test("stylesheet preload and applied stylesheet share the current bytes on both entry pages", () => {
  const bytes = readFileSync(new URL("../style.css", import.meta.url));
  const digest = createHash("sha384").update(bytes).digest();
  const url = "/style.css?v=" + digest.toString("hex").slice(0, 12);
  const integrity = "sha384-" + digest.toString("base64");
  for (const name of ["index.html", "404.html"]) {
    const html = readFileSync(new URL("../" + name, import.meta.url), "utf8");
    const links = [...html.matchAll(/<link\b[^>]*href="\/style\.css\?v=[^"]+"[^>]*>/g)].map(match => match[0]);
    assert.equal(links.length, 2, name);
    for (const link of links) {
      assert.ok(link.includes('href="' + url + '"'), name + " stale stylesheet URL");
      assert.ok(link.includes('integrity="' + integrity + '"'), name + " stale stylesheet integrity");
    }
  }
});
