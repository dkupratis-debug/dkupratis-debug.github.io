import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const origin = "https://dkupratis-debug.github.io";
const paths = ["/software-engineer/", "/qa-automation/", "/support-engineer/",
  "/cybersecurity/", "/about-david-kupratis/"];
const links = html => [...html.matchAll(/<a\s[^>]*?\bhref="([^"]+)"/gi)].map(match => match[1]);

test("the live demos appear once in the sitemap", () => {
  const locations = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  for (const path of ["/ticket-triage-service/", "/status-monitor/", "/invoice-reconciliation/"]) {
    assert.equal(locations.filter(url => url === origin + path).length, 1, path);
  }
});

test("the homepage links directly to every guide and each appears once in the sitemap", () => {
  const home = links(read("index.html"));
  const locations = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  for (const path of paths) {
    assert.ok(home.includes(path), path);
    assert.equal(locations.filter(url => url === origin + path).length, 1, path);
  }
});

test("each guide has distinct search text, a matching share URL and direct links to follow", () => {
  const titles = new Set();
  const descriptions = new Set();
  for (const path of paths) {
    const html = read(path.slice(1) + "index.html");
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1].trim();
    const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1].trim();
    assert.ok(title && !titles.has(title), path);
    assert.ok(description && !descriptions.has(description), path);
    titles.add(title);
    descriptions.add(description);
    assert.equal(html.match(/<h1\b/g)?.length, 1, path);
    assert.ok(html.includes('property="og:url" content="' + origin + path + '"'), path);
    assert.doesNotMatch(html, /<meta\b[^>]*\bnoindex\b/i);
    const destinations = links(html);
    assert.ok(destinations.includes("https://github.com/dkupratis-debug"), path);
    assert.ok(destinations.includes("/journal/"), path);
  }
});
