import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const page = read("index.html");
const css = read("style.css");

test("the mobile intro reuses the single train and follows the existing keyboard order", () => {
  const behavior = read("main.js");
  assert.equal(page.split('class="sunset-stage"').length - 1, 1);
  assert.match(behavior, /var next = compact\.matches \? shortcuts : tourBar/);
  assert.match(behavior, /parent\.moveBefore\(landscape, next\)/);
  assert.match(behavior, /parent\.insertBefore\(landscape, next\)/);
  assert.match(behavior, /focused\.focus\(\{ preventScroll: true \}\)/);
  assert.match(behavior, /compact\.addEventListener\("change", placeLandscape\)/);
});

test("scrolling pauses the railway separately from the visitor's motion choice", () => {
  const behavior = read("main.js");
  const watcher = behavior.split("var viewOfTrain = ")[1].split("viewOfTrain.observe(landscape);")[0];
  assert.match(behavior, /if \(window\.IntersectionObserver\) \{\s+var viewOfTrain/);
  assert.match(behavior, /viewOfTrain\.observe\(landscape\)/);
  assert.match(watcher, /entries\[entries\.length - 1\]/);
  assert.match(watcher, /landscape\.classList\.toggle\("offscreen", !latest\.isIntersecting\)/);
  assert.doesNotMatch(watcher, /stopped\s*=|\.click\(|"running"/);
  assert.match(css, /\.sunset-stage\.offscreen \.sunset \*,\s*\.sunset:not\(\.running\) \* \{ animation-play-state: paused; \}/);
});

test("the lab group has a name and compare/reset do not animate through low contrast", () => {
  assert.match(page, /class="lab-routes" role="group" aria-labelledby="labs"/);
  assert.match(css, /\.editorial-hero \.run-actions \.btn \{ transition-property: transform, box-shadow; \}/);
});

test("the sky switch is a named native control and keeps its pause and focus states", () => {
  const section = page.split('class="sunset-stage"')[1].split('id="tour-nav"')[0];
  assert.match(section, /type="checkbox" id="animas-evening"/);
  assert.match(section, /for="animas-evening"/);
  assert.match(section, /id="train-motion"/);
  assert.match(css, /\.sky-choice:focus-visible \+ \.sky-label/);
  assert.match(css, /\.sky-choice:checked ~ \.sunset :is\(\.valley-blue,\.valley-haze\)/);
  assert.ok(css.lastIndexOf(".sunset:not(.running) *") > css.lastIndexOf("animation:animas"));
  for (const name of ["animasDrift", "animasFly", "animasSpark", "animasTrace"]) {
    const rule = css.search(new RegExp("animation:\\s*" + name + "\\s"));
    assert.ok(rule > 0);
    const context = css.slice(0, rule);
    assert.ok(context.lastIndexOf("@media (prefers-reduced-motion: no-preference)") === context.lastIndexOf("@media "));
  }
});

test("the river lights travel with both train passes behind the banks and trestle", () => {
  const scene = page.split('<svg class="sunset"')[1].split("</svg>")[0];
  const group = (name, symbol) => {
    const at = scene.indexOf('<g class="' + name + '"');
    assert.ok(at >= 0, name);
    const origin = scene.slice(0, at).match(/<g transform="translate\(([^)]+)\)">\s*$/)?.[1];
    const uses = [...scene.slice(at).split("</g>")[0].matchAll(/<use href="#([^"]+)" x="([^"]+)"/g)];
    assert.equal(uses.length, 2);
    assert.ok(uses.every(match => match[1] === symbol));
    return {origin, offsets: uses.map(match => Number(match[2]))};
  };
  const engine = group("train", "locomotive");
  assert.equal(engine.origin, "421 117");
  assert.deepEqual(group("river-lights", "reflected-train"), engine);
  const offsets = id => [...scene.matchAll(/<use href="#([^"]+)" x="([^"]+)"/g)]
    .filter(match => match[1] === id).map(match => Number(match[2]));
  assert.equal(offsets("coach").length, 2);
  assert.deepEqual(offsets("coach-glints"), offsets("coach"));
  const lamp = scene.match(/<circle cx="(\d+)" cy="-51" r="22" fill="url\(#halo\)"/)[1];
  const reflection = scene.split('id="reflected-train"')[1].split("</g>")[0];
  assert.ok(reflection.includes('<ellipse cx="' + lamp + '"'));
  const distance = Number(css.match(/@keyframes across\s*\{[^}]*translateX\(([\d.]+)px\)/)[1]);
  assert.deepEqual(engine.offsets, [0, -distance]);
  const layers = ['fill="#345568"', 'class="river-lights"', '<path fill="#0a1725" d="M0 111', 'href="#bent"', 'class="train"'];
  const order = layers.map(mark => scene.indexOf(mark));
  assert.ok(order.every((at,i) => at >= 0 && (!i || at > order[i-1])));
});

test("the train reflection shares the original motion opt-in and pause rules", () => {
  const pair = css.search(/\.sunset \.river-lights,\s*\.sunset \.train\s*\{\s*animation:\s*across 12s linear infinite/);
  assert.ok(pair >= 0);
  const context = css.slice(0, pair);
  assert.ok(context.includes("@media (prefers-reduced-motion: no-preference)"));
  assert.equal(context.lastIndexOf("@media "), context.lastIndexOf("@media (prefers-reduced-motion: no-preference)"));
  assert.ok(css.lastIndexOf(".sunset:not(.running) *") > pair);
  assert.ok(css.lastIndexOf(".sunset-stage.offscreen .sunset *") > pair);
  assert.doesNotMatch(page.split('id="reflected-train"')[1].split("</g>")[0], /<animate|<image|<script/);
});

test("both examples retain separate priorities and distinct test links", () => {
  const section = page.split('id="case-ticket-triage"')[1].split("</article>")[0];
  assert.match(section, /test_tickets\.py#L177-L201/);
  assert.match(section, /test_tickets\.py#L135-L173/);
  assert.match(section, /<details class="priority-example">/);
  assert.match(section, /<img src="\/assets\/img\/priority-run\.svg"[^>]*alt="[^"]+"/);
  const image = read("assets/img/priority-run.svg");
  assert.match(image, /prefers-reduced-motion: no-preference/);
  assert.doesNotMatch(image, /<script|(?:xlink:)?href="(?!#)/i);
});

test("checkout evidence opens all three cases without disturbing the single test link", () => {
  const url = "https://github.com/dkupratis-debug/playwright-qa-demo/blob/2bc10331dbb5084d280331838ef5af502be4007a/tests/test_checkout.py#L40-";
  assert.equal(page.split(url + "L77").length - 1, 2);
  assert.equal(page.split(url + "L55").length - 1, 1);
  assert.equal(read("qa-automation/index.html").split(url + "L77").length - 1, 1);
});
