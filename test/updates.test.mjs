import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const feed = readFileSync(new URL("../dave/feed.xml", import.meta.url), "utf8");
const items = [...feed.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(match => match[1]);
const channel = feed.split("<item>")[0];

test("selected work leads with the pinned repos, ahead of the labs", () => {
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const header = home.split("<header")[1].split("</header>")[0];
  assert.match(header, /href="#projects">View projects</);
  assert.match(header, /a software engineer/i);
  assert.match(header, /Python and TypeScript, APIs, testing and QA, and automation/);
  assert.match(header, /About 22 years in IT/);
  assert.match(header, /id="run-card"/);
  assert.ok(header.indexOf('id="run-card"') < header.indexOf('class="sunset"'));
  assert.doesNotMatch(header.slice(0, header.indexOf('id="run-card"')), /<details/);
  assert.doesNotMatch(home, /class="case-pocket"/);
  assert.match(home, /"jobTitle": "Software Engineer"/);
  const main = home.split("<main")[1].split("</main>")[0];
  const projectsAt = main.indexOf('id="projects"');
  const labsAt = main.indexOf('id="labs"');
  assert.ok(projectsAt > 0 && projectsAt < labsAt);
  const selected = main.slice(main.indexOf('class="section portfolio-projects"'), main.indexOf('class="section labs-section"'));
  const pins = ["ticket-triage", "invoice-reconciliation", "status-monitor-project", "project-playwright-qa-demo", "ci-regression-report", "project-flaskappenhanced"];
  let cursor = -1;
  for (const id of pins) {
    const at = selected.indexOf('id="' + id + '"');
    assert.ok(at > cursor, id);
    cursor = at;
  }
  const archive = main.slice(main.indexOf('id="more-projects"'));
  assert.equal(archive.includes("project-playwright-qa-demo"), false);
  assert.equal(archive.includes("project-flaskappenhanced"), false);
  assert.match(home, /releases\/tag\/v1/);
  assert.match(home, /The free host can take about a minute to wake up\./);
  assert.doesNotMatch(home, /In progress\. A GitHub Action/);
});

test("the homepage offers hiring actions, Follow and RSS without repeated instructions", () => {
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const intro = home.split('id="tour-intro"')[1].split('id="run-card"')[0];
  const actions = intro.match(/<div class="cta">([\s\S]*?)<\/div>/)[1];
  assert.match(actions, /href="#projects">View projects</);
  assert.match(actions, /href="https:\/\/github\.com\/dkupratis-debug\/dkupratis-debug\/raw\/main\/assets\/david-kupratis-project-brief\.pdf" type="application\/pdf">Project brief \(PDF\)</);
  assert.match(actions, /href="#contact">Contact</);
  assert.match(intro, /href="https:\/\/github\.com\/dkupratis-debug"[^>]*>Follow on GitHub/);
  assert.match(intro, /id="github-hint"/);
  assert.doesNotMatch(home, /Select <strong>Follow<\/strong> under my photo/);
  assert.equal((home.match(/>Follow on GitHub</g) || []).length, 1);
  assert.match(intro, /id="start-tour" href="\/ticket-triage-service\/\?walkthrough=1"/);
  const notes = readFileSync(new URL("../dave/index.html", import.meta.url), "utf8");
  assert.match(intro, /href="\/dave\/#updates-title">Project notes/);
  assert.match(intro, /href="\/dave\/#rss">RSS/);
  for (const id of ["updates-title", "rss", "copy-feed"]) {
    assert.ok(notes.includes('id="' + id + '"'), id);
  }
});

test("all valid notes appear, and the reader rejects off-site or credentialed links", async () => {
  const script = readFileSync(new URL("../dave/follow.js", import.meta.url), "utf8");
  const element = () => ({
    children: [], addEventListener() {}, setAttribute(name, value) { this[name] = value; },
    get childElementCount() { return this.children.length; },
    append(...children) { this.children.push(...children); },
    replaceChildren(fragment) { this.children = fragment.children; },
  });
  const stories = element();
  const page = field(channel, "link");
  const withUser = new URL(page);
  withUser.username = "fictional";
  const extra = ["http://dkupratis-debug.github.io/", "https://example.org/",
    withUser.href, "data:text/plain,fictional"];
  const rows = [...items, ...extra.map(url => items[0].replace(field(items[0], "link"), url))];
  const context = {
    URL, navigator: {},
    document: {
      querySelector: () => ({ href: page }),
      getElementById: id => id === "stories" ? stories : element(),
      createDocumentFragment: element, createElement: element,
    },
    DOMParser: class {
      parseFromString() {
        return {
          querySelector: () => null,
          querySelectorAll: () => rows.map(item => ({
            querySelector: tag => ({ textContent: field(item, tag) }),
          })),
        };
      }
    },
    fetch: async (url, options) => {
      assert.equal(url, "./feed.xml");
      assert.equal(options.redirect, "error");
      assert.equal(options.credentials, "omit");
      return { ok: true, text: async () => feed };
    },
  };
  await runInNewContext(script, context);
  assert.deepEqual(stories.children.map(post => post.children[1].children[0].href),
    items.map(item => field(item, "link")));
  assert.deepEqual(stories.children.map(post => post.children[3]?.href),
    items.map(item => item.includes('isPermaLink="true"') ? undefined : field(item, "guid")));
  for (const bad of ["https://github.com/other/project/pull/1",
    "https://github.com/dkupratis-debug/../pull/1",
    "https://github.com/dkupratis-debug/demo/pull/1?next=elsewhere",
    "https://github.com@invalid.example/dkupratis-debug/demo/pull/1",
    "javascript:void(0)", undefined]) {
    assert.equal(context.sourceLink(bad), null);
  }
});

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
    assert.equal(link.origin, "https://dkupratis-debug.github.io");
    assert.equal(link.username + link.password, "");
    const id = field(item, "guid");
    if (item.includes('<guid isPermaLink="true">')) {
      assert.equal(id, link.href);
      assert.match(link.pathname, /^\/journal\/[a-z0-9-]+\/$/);
      assert.equal(link.search + link.hash, "");
    } else {
      assert.match(id, /^https:\/\/github\.com\/dkupratis-debug\/[\w.-]+\/pull\/\d+$/);
    }
    assert.ok(!ids.has(id), `Duplicate update ${id}`);
    ids.add(id);
    const date = field(item, "pubDate");
    assert.equal(new Date(date).toUTCString(), date);
    assert.ok(Date.parse(date) <= previous);
    previous = Date.parse(date);
  }
});

test("all five labs offer a direct GitHub profile and discoverable project notes", () => {
  for (const name of ["ci-coverage", "incident-timeline", "release-readiness", "signal-replay", "recovery-review"]) {
    const page = readFileSync(new URL("../labs/" + name + "/index.html", import.meta.url), "utf8");
    const nav = page.match(/<nav class="lab-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    assert.ok(nav?.includes('href="https://github.com/dkupratis-debug"'), name);
    assert.ok(nav.includes("Follow Dave on GitHub") && nav.includes('href="/dave/"'), name);
    assert.ok(page.split("</head>")[0].includes('type="application/rss+xml" title="David Kupratis project notes" href="/dave/feed.xml"'), name);
  }
});

test("both comparison labs lead to a runnable Python example and back to the project feed", () => {
  const page = path => readFileSync(new URL("../" + path + "/index.html", import.meta.url), "utf8");
  const notes = page("dave");
  const intro = notes.split('id="stories"')[0];
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const [lab, slug, code] of [
    ["json-echo", "triage-rerun", 'assert ticket["requested"] == "Urgent"'],
    ["ci-coverage", "missing-tests", "def missing_ids("],
  ]) {
    const demo = page("labs/" + lab);
    const article = page("journal/" + slug);
    assert.ok(home.includes('href="/labs/' + lab + '/"'), lab);
    assert.ok(intro.includes('href="/labs/' + lab + '/"'), "available even after feed renders");
    assert.ok(demo.includes('href="/journal/' + slug + '/#example"'), lab);
    const reading = demo.match(/<aside\b[^>]*>[\s\S]*?<\/aside>\s*<\/main>/)?.[0];
    assert.ok(reading, "reading link follows the interactive area");
    assert.ok(reading.includes('href="/journal/' + slug + '/#example"'), "example remains outside interactive sections");
    assert.doesNotMatch(reading, /<[^>]+\shidden\b[=\s>]/, "reading link visible without scripts");
    assert.ok(demo.includes('href="https://github.com/dkupratis-debug"'), lab);
    assert.ok(demo.includes('href="/dave/"'), lab);
    assert.ok(demo.includes('type="application/rss+xml" title="David Kupratis project notes" href="/dave/feed.xml"'), lab);
    assert.ok(article.split('id="example"')[1].split("</section>")[0].includes(code), slug);
    assert.ok(article.includes('href="/dave/#rss"'), slug);
    assert.ok(article.includes('href="https://github.com/dkupratis-debug"'), slug);
    assert.ok(feed.includes('https://dkupratis-debug.github.io/journal/' + slug + '/'), slug);
  }
  assert.ok(page("labs/json-echo").includes('href="/dave/#rss"'));
  assert.ok(notes.includes('id="rss"') && notes.includes('href="./feed.xml"'));
});

test("project notes include static fallback links even when scripts are unavailable", () => {
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const html = readFileSync(new URL("../dave/index.html", import.meta.url), "utf8");
  const fallback = html.split('id="stories">')[1].split("</div>")[0];
  const targets = [...fallback.matchAll(/href="\/#([^"]+)"/g)].map(m => m[1]);
  assert.equal(targets.length, 5);
  for (const id of targets) assert.ok(home.includes('id="' + id + '"'), id);
  assert.ok(fallback.includes('href="/labs/ci-coverage/"'));
});

function sharingHarness({ clipboard = true } = {}) {
  const page = field(channel, "link");
  const urls = { page, feed: new URL("feed.xml", page).href };
  const writes = [];
  const shares = [];
  const elements = new Map();
  let active = null;
  const get = id => {
    if (!elements.has(id)) elements.set(id, {
      id, hidden: true, value: "", textContent: "", selection: null, listeners: {},
      addEventListener(type, callback) { this.listeners[type] = callback; },
      focus() { active = id; },
      select() { this.selection = [0, this.value.length]; },
    });
    return elements.get(id);
  };
  function deferred(queue, value) {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    queue.push({ value, resolve, reject });
    return promise;
  }
  runInNewContext(readFileSync(new URL("../dave/follow.js", import.meta.url), "utf8"), {
    URL,
    navigator: {
      ...(clipboard ? { clipboard: { writeText: value => deferred(writes, value) } } : {}),
      share: value => deferred(shares, value),
    },
    document: {
      title: "Fictional portfolio test", querySelector: () => ({ href: page }),
      getElementById: get,
    },
    fetch: async () => ({ ok: false }),
  });
  return {
    get, writes, shares, urls,
    click(id) { get(id).focus(); return get(id).listeners.click(); },
    snapshot() {
      return {
        active,
        fields: ["page", "feed"].map(key => ({
          hidden: get(key + "-url").hidden, value: get(key + "-url").value,
          selection: get(key + "-url").selection,
          notice: get(key + "-notice").textContent,
        })),
      };
    },
  };
}

function assertManual(harness, key) {
  const field = harness.get(key + "-url");
  assert.equal(field.hidden, false);
  assert.equal(field.value, harness.urls[key]);
  assert.deepEqual(field.selection, [0, harness.urls[key].length]);
  assert.equal(harness.snapshot().active, key + "-url");
  assert.equal(harness.get(key + "-notice").textContent, "Select Copy to save the highlighted link.");
}

for (const [key, message] of [
  ["page", "Profile link copied."],
  ["feed", "RSS link copied. Paste it into your reader."],
]) {
  test(`sharing feedback: ${key} copy succeeds with the canonical URL`, async () => {
    const h = sharingHarness();
    assert.equal(h.get("copy-" + key).hidden, false);
    const action = h.click("copy-" + key);
    assert.equal(h.writes[0].value, h.urls[key]);
    h.writes[0].resolve();
    await action;
    assert.equal(h.get(key + "-notice").textContent, message);
    assert.equal(h.get(key + "-url").hidden, true);
    assert.equal(h.snapshot().active, "copy-" + key);
  });

  test(`sharing feedback: current ${key} failure selects the exact manual URL`, async () => {
    const h = sharingHarness();
    const action = h.click("copy-" + key);
    h.writes[0].reject(new Error("Fictional clipboard denial"));
    await action;
    assertManual(h, key);
  });

  test(`sharing feedback: missing clipboard still permits manual ${key} copying`, async () => {
    const h = sharingHarness({ clipboard: false });
    await h.click("copy-" + key);
    assert.equal(h.writes.length, 0);
    assertManual(h, key);
  });

  test(`sharing feedback: old ${key} rejection cannot replace newer success`, async () => {
    const h = sharingHarness();
    const old = h.click("copy-" + key);
    const latest = h.click("copy-" + key);
    h.writes[1].resolve();
    await latest;
    assert.equal(h.get(key + "-notice").textContent, message);
    const before = h.snapshot();
    h.writes[0].reject(new Error("Older fictional denial"));
    await old;
    assert.deepEqual(h.snapshot(), before);
  });

  test(`sharing feedback: old ${key} success cannot hide the newer manual fallback`, async () => {
    const h = sharingHarness();
    const old = h.click("copy-" + key);
    const latest = h.click("copy-" + key);
    h.writes[1].reject(new Error("Latest fictional denial"));
    await latest;
    assertManual(h, key);
    const before = h.snapshot();
    h.writes[0].resolve();
    await old;
    assert.deepEqual(h.snapshot(), before);
  });

  for (const outcome of ["resolve", "reject"]) {
    test(`sharing feedback: old ${key} ${outcome} stays silent while a newer copy is pending`, async () => {
      const h = sharingHarness();
      const old = h.click("copy-" + key);
      const latest = h.click("copy-" + key);
      const before = h.snapshot();
      h.writes[0][outcome](new Error("Older fictional result"));
      await old;
      assert.deepEqual(h.snapshot(), before);
      h.writes[1].resolve();
      await latest;
      assert.equal(h.get(key + "-notice").textContent, message);
    });
  }

  test(`sharing feedback: older ${key} copy cannot steal focus from the other copy button`, async () => {
    const h = sharingHarness();
    const other = key === "page" ? "feed" : "page";
    const old = h.click("copy-" + key);
    const latest = h.click("copy-" + other);
    h.writes[1].resolve();
    await latest;
    const before = h.snapshot();
    h.writes[0].reject(new Error("Older fictional denial"));
    await old;
    assert.deepEqual(h.snapshot(), before);
    assert.equal(h.snapshot().active, "copy-" + other);
  });
}

test("sharing feedback: an older Share failure cannot replace a newer RSS copy", async () => {
  const h = sharingHarness();
  const old = h.click("share");
  const latest = h.click("copy-feed");
  h.writes[0].resolve();
  await latest;
  const before = h.snapshot();
  h.shares[0].reject(new Error("Older fictional share failure"));
  await old;
  assert.deepEqual(h.snapshot(), before);
});

for (const cancelled of [false, true]) {
  test(`sharing feedback: a newer ${cancelled ? "cancelled" : "successful"} Share supersedes old copy feedback`, async () => {
    const h = sharingHarness();
    const old = h.click("copy-page");
    const latest = h.click("share");
    assert.equal(h.shares[0].value.url, h.urls.page);
    if (cancelled) h.shares[0].reject(Object.assign(new Error("Fictional cancellation"), { name: "AbortError" }));
    else h.shares[0].resolve();
    await latest;
    const before = h.snapshot();
    if (cancelled) h.writes[0].reject(new Error("Older fictional clipboard denial"));
    else h.writes[0].resolve();
    await old;
    assert.deepEqual(h.snapshot(), before);
  });
}

test("sharing feedback: current Share failure preserves manual profile copying", async () => {
  const h = sharingHarness();
  const action = h.click("share");
  h.shares[0].reject(new Error("Fictional share failure"));
  await action;
  assertManual(h, "page");
});

test("sharing feedback: current Share cancellation stays silent", async () => {
  const h = sharingHarness();
  const action = h.click("share");
  const before = h.snapshot();
  h.shares[0].reject(Object.assign(new Error("Fictional cancellation"), { name: "AbortError" }));
  await action;
  assert.deepEqual(h.snapshot(), before);
});
