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

test("read-next navigation reaches every article from any starting article", () => {
  const paths = posts.map(([, path]) => path);
  const nextByPath = new Map(paths.map(path => {
    const page = read(path.slice(1) + "index.html");
    return [path, page.match(/class="next">.*?<a href="([^"]+)"/)?.[1]];
  }));
  for (const start of paths) {
    const visited = new Set();
    let current = start;
    while (nextByPath.has(current) && !visited.has(current)) {
      visited.add(current);
      current = nextByPath.get(current);
    }
    assert.equal(visited.size, paths.length, `A reader starting at ${start} misses an article`);
    assert.equal(current, start, `The reading sequence from ${start} should return to its start`);
  }
});

test("share previews and RSS preserve the article names, summaries and reading order", () => {
  for (const [, path, title] of posts) {
    const page = read(path.slice(1) + "index.html");
    const heading = page.match(/<title>([^<]+)<\/title>/)[1];
    const intro = page.match(/<p class="standfirst">([^<]+)<\/p>/)[1];
    assert.equal(heading, title + " · Dave Kupratis");
    const item = feed.split("<item>").find(row => row.includes("<link>" + origin + path + "</link>"));
    assert.ok(item.includes("<title>" + title + "</title>"));
    assert.ok(item.includes("<description>" + intro + "</description>"));
    for (const key of ["og:title", "twitter:title"]) {
      assert.ok(page.includes('"' + key + '" content="' + heading + '"'));
    }
    for (const key of ["description", "og:description", "twitter:description"]) {
      assert.ok(page.includes('"' + key + '" content="' + intro + '"'));
    }
    const [, next, label] = page.match(/class="next">.*?<a href="([^"]+)">([^<]+) →<\/a>/);
    assert.equal(label, posts.find(p => p[1] === next)[2]);
  }
});

test("the Python examples are reachable from each byline and have sample output", () => {
  for (const [, path] of posts) {
    const page = read(path.slice(1) + "index.html");
    assert.ok(page.includes('href="#example"'));
    assert.equal(page.split('id="example"').length, 2);
    const section = page.split('id="example"')[1].split("</section>")[0];
    assert.match(section, /<code class="language-python">[^<]+<\/code>/);
    assert.match(section, /<pre class="output"><code>[^<]+<\/code><\/pre>/);
  }
});

test("recorded gaps and five-minute coverage match the example data", () => {
  const page = read("journal/missing-tests/index.html");
  const rows = [...page.matchAll(/<div class="row">([\s\S]+?)<\/div>/g)];
  assert.deepEqual(rows.map(row => [...row[1].matchAll(/<i( class="gap")?>/g)].map(cell => !cell[1])),
    overviewRows(true).map(row => row.slots));
  assert.equal(read("journal/uptime-gaps/index.html").match(/<i><\/i>/g).length, 24 * 60 / 5);
});

test("the hero points to one detailed stack with the language examples", () => {
  const intro = home.split('id="tour-intro"')[1].split('id="run-card"')[0];
  assert.match(intro, /href="#skills">Developer stack/);
  assert.doesNotMatch(intro, /class="language-badges"|src="\/assets\/stack\//);
  const stack = home.split('class="section developer-stack"')[1].split("</section>")[0];
  const languages = stack.split("<h3>Languages</h3>")[1].split("</ul>")[0];
  for (const [name, icon] of [["Python", "python"], ["TypeScript", "typescript"], ["JavaScript", "javascript"], ["SQL", "sql"], ["Go", "go"]]) {
    const image = 'src="/assets/stack/' + icon + '.svg"';
    assert.equal(home.split(image).length - 1, 1, name + " has one detailed example");
    assert.ok(languages.includes(image), name);
    assert.ok(languages.includes("<span>" + name + "<small>"), name);
  }
});
