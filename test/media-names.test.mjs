import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);

function htmlFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) htmlFiles(path, out);
    else if (entry.name.endsWith(".html")) out.push(path);
  }
  return out;
}

const pages = htmlFiles(fileURLToPath(root)).map(path => ({
  path,
  html: readFileSync(path, "utf8"),
}));

test("every image has an alt attribute and meaningful pictures are described", () => {
  for (const { path, html } of pages) {
    for (const tag of html.match(/<img\b[^>]*>/g) || []) {
      assert.match(tag, /\balt="/, path);
    }
  }
  const home = pages.find(page => page.html.includes('class="sunset"')).html;
  assert.match(home, /alt="Demo ticket list with status, category, and priority filters"/);
  assert.match(home, /alt="A model locomotive in a Colorado mountain rail yard at dusk"/);
  assert.match(home, /alt="Illustrated railroad dispatch studio"/);
  assert.match(home, /alt="Side elevation of a center-cab model switcher showing its cab, wheel trucks and headlight"/);
});

test("adjacent project cards reserve space and use the same responsive screenshot sizes", () => {
  const home = readFileSync(new URL("index.html", root), "utf8");
  const shots = [...home.matchAll(/<a class="project-image"[^>]+>\s*<img ([^>]+)>/g)]
    .map(match => Object.fromEntries(Array.from(match[1].matchAll(/(\w+)="([^"]+)"/g), entry => [entry[1], entry[2]])));
  const invoice = shots.find(image => image.src.endsWith("/invoice-reconciliation.png"));
  const status = shots.find(image => image.src.endsWith("/status-monitor.webp"));
  assert.equal(shots.length, 3);
  for (const image of shots) {
    assert.equal(image.loading, "lazy");
    assert.equal(image.fetchpriority, "low");
    assert.ok(Number(image.width) > 0 && Number(image.height) > 0);
    assert.match(image.sizes, /^auto, \((?:min|max)-width: \d+rem\) [^,]+, .+, calc\(.+\)$/);
    for (const item of image.srcset.split(",")) {
      const [url, width] = item.trim().split(/\s+/);
      assert.match(url, /^\/assets\/img\//);
      assert.match(width, /^\d+w$/);
      assert.ok(readFileSync(new URL("." + url, root)).length > 0);
    }
  }
  assert.match(status.sizes, /\/ 3\)$/);
  assert.equal(status.sizes, invoice.sizes);
});

test("animated scenes are named images and decorative icons stay hidden", () => {
  const home = pages.find(page => page.html.includes('class="sunset"')).html;
  const sunset = home.match(/<svg class="sunset"[^>]*>/)[0];
  assert.match(sunset, /role="img"/);
  assert.match(sunset, /aria-label="Animated steam train crossing a trestle toward a station at sunset\."/);
  assert.doesNotMatch(sunset, /aria-hidden/);
  const engine = home.match(/<svg width="51" height="31"[^>]*>/)[0];
  assert.match(engine, /aria-hidden="true"/);
  assert.doesNotMatch(engine, /role="img"/);
  for (const tag of home.match(/<svg\b[^>]*>/g)) {
    const named = tag.includes('role="img"');
    const hidden = tag.includes('aria-hidden="true"');
    assert.equal(named || hidden, true, tag.slice(0, 80));
    assert.equal(named && hidden, false, tag.slice(0, 80));
    if (named) assert.match(tag, /aria-label="[^"]+"/);
  }
  const lab = pages.find(page => page.path.endsWith(join("labs", "signal-replay", "index.html"))).html;
  const scene = lab.match(/<svg class="scene"[^>]*>/)[0];
  assert.match(scene, /role="img"/);
  assert.match(scene, /aria-label="Animated signal lamp and train on a trestle\. Each check moves the train one stop\."/);
  assert.doesNotMatch(scene, /aria-hidden/);
});

test("videos and their playback controls have accessible names", () => {
  const home = pages.find(page => page.html.includes("<video")).html;
  for (const tag of home.match(/<video\b[^>]*>/g)) {
    assert.match(tag, /aria-label="[^"]+"/);
  }
  assert.match(home, /id="train-motion" aria-label="Pause train"/);
  assert.match(home, /id="yard-motion" aria-label="Pause scenery"/);
  assert.match(home, /id="play-tour" aria-label="Play tour"/);
  assert.match(home, /id="workbench-toggle" aria-controls="workbench-animation"[^>]*>Play animation</);
  const lab = pages.find(page => page.path.endsWith(join("labs", "signal-replay", "index.html"))).html;
  assert.match(lab, /id="play">Play</);
  assert.match(lab, /id="cursor" type="range" aria-label="Replay time in UTC"/);
});

test("screenshot commands start with the visible action and name the project", () => {
  const home = pages.find(page => page.html.includes("<video")).html;
  const links = [...home.matchAll(/<a class="project-image"[^>]*data-project-title="([^"]+)"[^>]*aria-label="([^"]+)"[^>]*>[\s\S]*?class="image-action"[^>]*>(\w+)/g)];
  assert.equal(links.length, 3);
  for (const [, project, name, visible] of links) {
    assert.equal(name, `${visible} ${project} screenshot`);
  }
});

test("More projects keeps local animated demos, reduced-motion posters, and JUnit Triage", () => {
  const home = readFileSync(new URL("index.html", root), "utf8");
  const archive = home.split('id="more-projects"')[1].split('id="security-projects"')[0];
  const attrs = tag => Object.fromEntries(Array.from(tag.matchAll(/(\w+)="([^"]+)"/g), entry => [entry[1], entry[2]]));
  for (const [id, animated, poster, alt] of [
    ["project-support-qa-toolkit", "/assets/img/demos/support-qa-toolkit.webp", "/assets/img/demos/support-qa-toolkit-poster.webp", "Recorded Support QA Toolkit demo."],
    ["project-api-test-suite", "/assets/img/demos/api-test-suite.webp", "/assets/img/demos/api-test-suite-poster.webp", "Recorded API Test Suite demo."],
    ["project-log-watcher", "/assets/img/demos/log-watcher.webp", "/assets/img/demos/log-watcher-poster.webp", "Recorded Log Watcher demo."],
    ["project-log-spike-action", "/assets/img/demos/log-spike-action.webp", "/assets/img/demos/log-spike-action-poster.webp", "Recorded Log Spike Action demo."],
    ["project-junit-triage", "/assets/img/demos/junit-triage.webp", "/assets/img/demos/junit-triage-poster.webp", "Recorded JUnit Triage demo."],
    ["project-email-header-analyzer", "/assets/img/demos/email-header-analyzer.webp", "/assets/img/demos/email-header-analyzer-poster.webp", "Recorded Email Header Analyzer demo."],
  ]) {
    const card = archive.split(`id="${id}"`)[1].split("</article>")[0];
    const source = attrs(card.match(/<source\b[^>]*>/)[0]);
    const image = attrs(card.match(/<img\b[^>]*>/)[0]);
    assert.equal(source.media, "(prefers-reduced-motion: reduce)");
    assert.equal(source.type, "image/webp");
    assert.equal(source.srcset, poster);
    assert.equal(image.src, animated);
    assert.equal(image.alt.startsWith(alt), true);
    assert.ok(readFileSync(new URL("." + animated, root)).length > 0, animated);
    assert.ok(readFileSync(new URL("." + poster, root)).length > 0, poster);
  }
  const junit = archive.split('id="project-junit-triage"')[1].split("</article>")[0];
  assert.equal(junit.includes("<h3>JUnit Triage</h3>"), true);
  assert.equal(junit.includes("Summarizes one JUnit XML run as Markdown or JSON, grouping failures and errors by exception type while omitting raw diagnostic logs."), true);
  assert.deepEqual([...junit.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)].map(match => match[1]), [
    "https://github.com/dkupratis-debug/junit-triage",
  ]);
  const email = archive.split('id="project-email-header-analyzer"')[1].split("</article>")[0];
  assert.equal(email.includes("<h3>Email Header Analyzer</h3>"), true);
  assert.equal(email.includes("A stdlib-only Python CLI for SPF/DKIM/DMARC auth checks, chronological Received hop latency, and spoofing triage."), true);
  assert.deepEqual([...email.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)].map(match => match[1]), [
    "https://github.com/dkupratis-debug/email-header-analyzer",
  ]);
  const domain = archive.split('id="project-domain-exposure-review"')[1].split("</article>")[0];
  assert.equal(domain.includes("<h3>Domain Exposure Review</h3>"), true);
  assert.equal(domain.includes("An offline, standard-library Go CLI that reviews a fictional domain snapshot for lookalike domains, forgotten subdomains, dangling CNAME candidates, and weak email or certificate settings. Each finding includes evidence and a confidence level."), true);
  assert.equal(domain.includes("<img"), false);
  assert.deepEqual([...domain.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)].map(match => match[1]), [
    "https://github.com/dkupratis-debug/domain-exposure-review",
  ]);
  for (const tag of archive.match(/<(?:img|source)\b[^>]*>/g) || []) {
    const media = attrs(tag);
    for (const url of [media.src, media.srcset].filter(Boolean)) {
      assert.equal(url.startsWith("/assets/img/demos/"), true, url);
    }
  }
});

test("Defensive security keeps local animated demos and reduced-motion posters", () => {
  const home = readFileSync(new URL("index.html", root), "utf8");
  const security = home.split('id="security-projects"')[1].split('id="exp"')[0];
  const attrs = tag => Object.fromEntries(Array.from(tag.matchAll(/(\w+)="([^"]+)"/g), entry => [entry[1], entry[2]]));
  for (const [id, animated, poster, alt] of [
    ["certificate-renewal-planner", "/assets/img/demos/certificate-renewal-planner.webp", "/assets/img/demos/certificate-renewal-planner-poster.webp", "Recorded Certificate Renewal Planner demo."],
    ["mfa-coverage-review", "/assets/img/demos/mfa-coverage-review.webp", "/assets/img/demos/mfa-coverage-review-poster.webp", "Recorded MFA Coverage Review demo."],
    ["restore-drill", "/assets/img/demos/restore-drill.webp", "/assets/img/demos/restore-drill-poster.webp", "Recorded Restore Drill demo."],
    ["access-review-diff", "/assets/img/demos/access-review-diff.webp", "/assets/img/demos/access-review-diff-poster.webp", "Recorded Access Review Diff demo."],
  ]) {
    const card = security.split(`id="${id}"`)[1].split("</article>")[0];
    const source = attrs(card.match(/<source\b[^>]*>/)[0]);
    const image = attrs(card.match(/<img\b[^>]*>/)[0]);
    assert.equal(source.media, "(prefers-reduced-motion: reduce)");
    assert.equal(source.type, "image/webp");
    assert.equal(source.srcset, poster);
    assert.equal(image.src, animated);
    assert.equal(image.alt.startsWith(alt), true);
    assert.ok(readFileSync(new URL("." + animated, root)).length > 0, animated);
    assert.ok(readFileSync(new URL("." + poster, root)).length > 0, poster);
  }
  const renewal = security.split('id="certificate-renewal-planner"')[1].split("</article>")[0];
  assert.equal(renewal.includes("<h3 id=\"renewal-heading\">Certificate Renewal Planner</h3>"), true);
  assert.equal(renewal.includes("Sort an offline inventory by expiry date and identify renewals without owners."), true);
  const mfa = security.split('id="mfa-coverage-review"')[1].split("</article>")[0];
  assert.equal(mfa.includes("<h3 id=\"mfa-heading\">MFA Coverage Review</h3>"), true);
  assert.equal(mfa.includes("Compare enrollment with enforcement and check when an exception expires."), true);
  const restore = security.split('id="restore-drill"')[1].split("</article>")[0];
  assert.equal(restore.includes("<h3 id=\"restore-drill-heading\">Restore Drill</h3>"), true);
  assert.equal(restore.includes("Three files went in and three came back. A SHA-256 comparison reveals a change to the read-only setting."), true);
  const access = security.split('id="access-review-diff"')[1].split("</article>")[0];
  assert.equal(access.includes("<h3 id=\"access-review-heading\">Access Review Diff</h3>"), true);
  assert.equal(access.includes("Three grants were approved and three are active. One account has owner access in place of its approved maintainer role."), true);
  for (const tag of security.match(/<(?:img|source)\b[^>]*>/g) || []) {
    const media = attrs(tag);
    for (const url of [media.src, media.srcset].filter(Boolean)) {
      assert.equal(url.startsWith("/assets/img/demos/"), true, url);
    }
  }
});

test("Workshop Booking keeps the local screenshot, recorded demo, and reduced-motion poster", () => {
  const home = readFileSync(new URL("index.html", root), "utf8");
  const card = home.split('id="project-workshop-booking"')[1].split("</article>")[0];
  const attrs = tag => Object.fromEntries(Array.from(tag.matchAll(/(\w+)="([^"]+)"/g), entry => [entry[1], entry[2]]));
  assert.equal(card.includes('src="/assets/img/workshop-booking.png"'), true);
  assert.equal(card.includes("Local app screenshot"), true);
  const source = attrs(card.match(/<source\b[^>]*>/)[0]);
  const images = [...card.matchAll(/<img\b[^>]*>/g)].map(match => attrs(match[0]));
  const demo = images.find(image => image.src === "/assets/img/demos/workshop-booking.webp");
  assert.equal(source.media, "(prefers-reduced-motion: reduce)");
  assert.equal(source.type, "image/webp");
  assert.equal(source.srcset, "/assets/img/demos/workshop-booking-poster.webp");
  assert.equal(demo.alt.startsWith("Recorded Workshop Booking demo."), true);
  assert.ok(readFileSync(new URL("./assets/img/demos/workshop-booking.webp", root)).length > 0);
  assert.ok(readFileSync(new URL("./assets/img/demos/workshop-booking-poster.webp", root)).length > 0);
});

test("the homepage hosts sixteen local recorded demos", () => {
  const home = readFileSync(new URL("index.html", root), "utf8");
  const animated = [...home.matchAll(/<img\b[^>]*\ssrc="(\/assets\/img\/demos\/[^"]+\.webp)"/g)]
    .map(match => match[1])
    .filter(src => !src.endsWith("-poster.webp"));
  assert.equal(animated.length, 16);
  assert.equal(new Set(animated).size, 16);
  assert.equal(animated.includes("/assets/img/demos/workshop-booking.webp"), true);
  for (const src of animated) {
    assert.ok(readFileSync(new URL("." + src, root)).length > 0, src);
    const poster = src.replace(/\.webp$/, "-poster.webp");
    assert.ok(home.includes(poster), poster);
    assert.ok(readFileSync(new URL("." + poster, root)).length > 0, poster);
  }
});
