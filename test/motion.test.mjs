import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");
const script = readFileSync(new URL("../main.js", import.meta.url), "utf8");
const header = home.split("<header")[1].split("</header>")[0];
const labs = home.split('class="section labs-section"')[1].split('class="section portfolio-case-studies"')[0];
const about = home.split('id="about"')[1].split('id="skills"')[0];

test("hero motion plays beside the introduction and is not collapsed", () => {
  assert.match(header, /id="run-card"/);
  assert.match(header, /class="sunset"/);
  assert.match(header, /class="train"/);
  assert.match(header, /id="train-motion"/);
  assert.ok(header.indexOf('id="run-card"') < header.indexOf('class="sunset"'));
  assert.doesNotMatch(header.slice(0, header.indexOf('id="run-card"')), /<details/);
  assert.doesNotMatch(css, /\.case-pocket \.run-card \{[^}]*animation:\s*none/);
  assert.match(css, /\.sunset \.train \{animation:across /);
  assert.match(css, /\.sunset \.driver \{animation:turn /);
  assert.match(css, /\.sunset \.wheel \{animation:turn /);
  assert.match(css, /\.sunset \.rod \{animation:piston /);
  assert.match(css, /\.sunset \.puff \{animation:plume /);
  assert.match(css, /\.sunset \.flicker \{animation:glint /);
  assert.match(css, /\.sunset \.comet \{animation:streak /);
  assert.match(css, /\.sunset \.cloud \{animation:veil /);
  assert.match(css, /\.run-card \{ animation: dispatch-intro /);
  assert.match(css, /\.run-grid \.present \{ animation: fill-slot /);
  assert.match(css, /\.run-grid \.absent \{ animation: reveal-slot /);
  assert.match(css, /\.hero-copy > :is\(\.hero-meta, h1, \.hero-intro, \.cta\) \{ animation: dispatch-intro /);
});

test("the dispatch board keeps its drawing and film in the open labs section", () => {
  assert.match(labs, /class="drawing"/);
  assert.match(labs, /id="workbench-animation"/);
  assert.match(labs, /class="art-toggle"/);
  assert.doesNotMatch(labs, /<details[^>]*class="case-pocket"/);
  assert.match(css, /\.motion \.lab-route\.is-in \.drawing \{ animation: plot /);
  assert.match(css, /\.motion \.lab-route\.is-in \.vacant \{ animation: uncover /);
  assert.match(css, /\.motion \.labs-board\.is-in \.dispatch-stages::after \{ animation: dispatch-track /);
  assert.match(script, /getElementById\("workbench-animation"\)/);
  assert.match(script, /if \(!prefersReduce\(\) && !\(navigator\.connection && navigator\.connection\.saveData\)\)/);
});

test("the rail-yard scene still animates and reduced motion stops every homepage animation", () => {
  assert.match(about, /id="snow"/);
  assert.match(about, /id="yard-motion"/);
  assert.match(css, /\.landscape \.beam \{ animation: breathe /);
  assert.match(css, /\.landscape \.yard-light \{ animation: breathe /);
  assert.match(css, /\.landscape \.stack i \{ animation: exhaust /);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after \{ animation: none !important;/);
  assert.match(script, /train\.classList\.toggle\("running", !reduce\.matches && !document\.hidden && !stopped\)/);
  assert.match(script, /function prefersReduce\(\)/);
  assert.match(script, /root\.classList\.remove\("motion"\)/);
});
