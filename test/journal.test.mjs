import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { overviewRows } from "../tour.mjs";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const origin = "https://dkupratis-debug.github.io";
const journal = read("journal/index.html");
const home = read("index.html");
const feed = read("dave/feed.xml");
const sitemap = read("sitemap.xml");
const posts = [...journal.matchAll(/<h2><a href="(\/journal\/[a-z0-9-]+\/)">([^<]+)<\/a>/g)];

test("the blog and each article are discoverable from the site and the same feed", () => {
  assert.ok(home.includes('href="/journal/"'));
  assert.ok(read("dave/index.html").includes('href="/journal/"'));
  assert.ok(sitemap.includes("<loc>" + origin + "/journal/</loc>"));
  assert.ok(posts.length >= 3);
  assert.equal(new Set(posts.map(p => p[1])).size, posts.length);
  for (const [, path, title] of posts) {
    const url = origin + path;
    const page = read(path.slice(1) + "index.html");
    assert.ok(page.includes("<h1>" + title + "</h1>"), title);
    assert.ok(page.includes('property="og:url" content="' + url + '"'));
    assert.ok(page.includes('href="/dave/#rss"'));
    assert.ok(page.includes('href="https://github.com/dkupratis-debug"'));
    assert.match(page, /href="https:\/\/github\.com\/dkupratis-debug\/[\w.-]+\/blob\/[0-9a-f]{40}\//);
    assert.ok(sitemap.includes("<loc>" + url + "</loc>"));
    const item = feed.split("<item>").find(row => row.includes("<link>" + url + "</link>"));
    assert.ok(item?.includes('<guid isPermaLink="true">' + url + '</guid>'), path);
    const next = page.match(/class="next">.*?<a href="([^"]+)"/)?.[1];
    assert.ok(next !== path && posts.some(p => p[1] === next));
  }
});

test("recorded gaps and five-minute coverage match the example data", () => {
  const page = read("journal/missing-tests/index.html");
  const rows = [...page.matchAll(/<div class="row">([\s\S]+?)<\/div>/g)];
  assert.deepEqual(rows.map(row => [...row[1].matchAll(/<i( class="gap")?>/g)].map(cell => !cell[1])),
    overviewRows(true).map(row => row.slots));
  assert.equal(read("journal/uptime-gaps/index.html").match(/<i><\/i>/g).length, 24 * 60 / 5);
});

test("the four named badges open the same examples as the full stack", () => {
  const group = home.split('class="language-badges"')[1].split("</div>")[0];
  const badges = [...group.matchAll(/<a href="([^"]+)"[^>]*><img src="(\/assets\/stack\/[^"]+)"[^>]+>([^<]+)<\/a>/g)];
  assert.deepEqual(badges.map(x => x[3]), ["Python", "TypeScript", "JavaScript", "SQL"]);
  for (const [, href, icon, name] of badges) {
    assert.ok(home.includes('<a href="' + href + '"><img src="' + icon + '"'), name);
  }
});
