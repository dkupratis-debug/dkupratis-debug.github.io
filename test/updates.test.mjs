import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const feed = readFileSync(new URL("../dave/feed.xml", import.meta.url), "utf8");
const items = [...feed.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(match => match[1]);
const channel = feed.split("<item>")[0];

test("the offline demonstrations link to public repos and omit account and asset aliases", () => {
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const [project, file] of [["certificate-renewal-planner", "renewal-plan"], ["mfa-coverage-review", "mfa-review"]]) {
    assert.ok(feed.includes("https://dkupratis-debug.github.io/#" + project));
    assert.ok(home.includes('id="' + project + '"'));
    assert.ok(home.includes('href="https://github.com/dkupratis-debug/' + project + '"'));
    const data = readFileSync(new URL("../assets/examples/" + file + ".json", import.meta.url), "utf8");
    assert.doesNotMatch(data, /[AC]-\d{4}|@|https?:/i);
    assert.ok(JSON.parse(data).counts);
  }
});

test("profile, feed reader links and OPML use one canonical feed", () => {
  const html = readFileSync(new URL("../dave/index.html", import.meta.url), "utf8");
  const opml = readFileSync(new URL("../dave/david-kupratis.opml", import.meta.url), "utf8");
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const page = field(channel, "link");
  const rss = new URL("feed.xml", page).href;
  assert.ok(html.includes('rel="canonical" href="' + page + '"'));
  assert.ok(html.includes('https://feedly.com/i/subscription/' + encodeURIComponent("feed/" + rss)));
  assert.ok(html.includes('href="https://github.com/dkupratis-debug"'));
  assert.ok(html.includes('href="./feed.xml"'));
  assert.ok(opml.includes('xmlUrl="' + rss + '"'));
  assert.ok(opml.includes('htmlUrl="' + page + '"'));
  assert.ok(home.includes('href="/dave/"'));
  assert.ok(home.includes('href="/dave/feed.xml"'));
});

function field(xml, name) {
  const matches = [...xml.matchAll(new RegExp(`<${name}(?: [^>]*)?>([^<]*)</${name}>`, "g"))];
  assert.equal(matches.length, 1, `Expected one ${name}`);
  const value = matches[0][1].trim();
  assert.ok(value, `Empty ${name}`);
  return value;
}

test("readers can discover the canonical portfolio update feed", () => {
  assert.match(channel, /<rss version="2\.0" xmlns:atom="http:\/\/www\.w3\.org\/2005\/Atom">/);
  assert.equal(field(channel, "link"), "https://dkupratis-debug.github.io/dave/");
  assert.match(field(channel, "title"), /David Kupratis/);
  field(channel, "description");
  assert.ok(channel.includes('<atom:link href="https://dkupratis-debug.github.io/dave/feed.xml" rel="self" type="application/rss+xml"'));
  assert.match(feed, /<\/channel>\s*<\/rss>\s*$/);
  assert.doesNotMatch(feed, /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/);
});

test("updates have stable public identifiers and newest-first dates", () => {
  assert.ok(items.length >= 3);
  assert.equal(items.length, feed.match(/<item>/g).length);
  const ids = new Set();
  let previous = Date.parse(field(channel, "lastBuildDate"));
  for (const item of items) {
    field(item, "title");
    field(item, "description");
    const link = new URL(field(item, "link"));
    assert.ok(link.origin === "https://dkupratis-debug.github.io" ||
      (link.origin === "https://github.com" && link.pathname.startsWith("/dkupratis-debug/")));
    const id = field(item, "guid");
    assert.match(id, /^https:\/\/github\.com\/dkupratis-debug\/[\w.-]+\/pull\/\d+$/);
    assert.ok(!ids.has(id), `Duplicate update ${id}`);
    ids.add(id);
    const date = field(item, "pubDate");
    assert.equal(new Date(date).toUTCString(), date);
    assert.ok(Date.parse(date) <= previous);
    previous = Date.parse(date);
  }
});
