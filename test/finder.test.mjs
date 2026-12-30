import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

// Read text runs from checked-in, tag-delimited fixture markup for the DOM stub.
// This is not an HTML parser or sanitizer, and its result is never rendered as HTML.
const staticFixtureText = markup => Array.from(markup.matchAll(/>([^<]*)</g),
  ([, text]) => text).join("");
const staticFixtureLinks = markup => Array.from(markup.matchAll(/<a\b[^>]*?\shref="([^"]+)"/gi),
  ([, href]) => href);

function repositoryEvidenceLink(href, repository) {
  try {
    const url = new URL(href);
    const [, owner, name, kind, revision, ...file] = url.pathname.split("/");
    return url.origin === "https://github.com" && !url.username && !url.password && !url.search &&
      owner === "dkupratis-debug" && name === repository && kind === "blob" &&
      /^[a-f0-9]{40}$/.test(revision ?? "") && file.length > 0 && file.every(Boolean);
  } catch {
    return false;
  }
}

test("the DOM stub reads visible fixture text without indexing attributes", () => {
  const fixture = '<article data-search="Unrelated"><h3>Visible <span>title</span></h3>' +
    '<p>Tail &amp; text</p></article>';
  assert.equal(staticFixtureText(fixture), "Visible titleTail &amp; text");
});

test("role evidence requires the exact GitHub host, owner and repository", () => {
  const revision = "a".repeat(40);
  const path = "/dkupratis-debug/ticket-triage-service/blob/" + revision + "/tests/test_tickets.py";
  assert.equal(repositoryEvidenceLink("https://github.com" + path + "#L1-L2", "ticket-triage-service"), true);
  for (const href of [
    "https://github.com.example.org" + path,
    "https://example.org/https://github.com" + path,
    "https://github.com@evil.example" + path,
    "http://github.com" + path,
    "https://github.com:444" + path,
    "https://visitor@github.com" + path,
    "https://github.com" + path.replace("/dkupratis-debug/", "/dkupratis-debug-extra/"),
    "https://github.com" + path.replace("/ticket-triage-service/", "/ticket-triage-service-extra/"),
    "https://github.com" + path.replace("/blob/", "/tree/"),
    "https://github.com" + path.replace(revision, "main"),
    "https://github.com" + path + "?redirect=https://evil.example",
    "/dkupratis-debug/ticket-triage-service",
  ]) {
    assert.equal(repositoryEvidenceLink(href, "ticket-triage-service"), false, href);
  }
  const plainText = '<p>https://github.com' + path + '</p>';
  assert.deepEqual(staticFixtureLinks(plainText), []);
});

test("project queries opt out of completion, capitalization and spelling suggestions", () => {
  const input = html.match(/<input\b[^>]*\bid="project-query"[^>]*>/)[0];
  for (const field of ['autocomplete="off"', 'autocapitalize="off"', 'spellcheck="false"']) {
    assert.ok(input.includes(field), field);
  }
});

const source = (href, textContent) => ({
  href, querySelector: () => ({ firstChild: { textContent } }),
});

// Run the actual input, category and keyboard handlers against the page's local markup.
function finder(extraSources = [], hash = "", clipboard) {
  const stack = Array.from(html.matchAll(/<a href="([^"]+)"><img src="\/assets\/stack\/[^>]+><span>([^<]+)<small>/g),
    ([, href, name]) => source(href, name));
  const cards = Array.from(html.matchAll(/<a class="lab-route [^>]+>[\s\S]*?<\/a>|<article class="[^"]*(?:project-card|studio-security-item|studio-archive-item)[^"]*"[^>]*>[\s\S]*?<\/article>/g), ([card]) => ({
    id: card.match(/ id="([^"]+)"/)?.[1],
    textContent: staticFixtureText(card),
    matches: () => card.startsWith("<a "),
    getAttribute: () => card.match(/href="([^"]+)"/)[1],
    querySelector: () => ({ id: card.match(/<h3 id="([^"]+)"/)?.[1], textContent: card.match(/<h3[^>]*>([^<]+)/)[1] }),
    querySelectorAll: () => Array.from(card.matchAll(/<a href="([^"]+)"/g), ([, href]) => ({ href })),
    closest: () => ({ querySelector: () => ({
      textContent: card.includes("studio-security-item") ? "Defensive security" :
        card.includes("studio-archive-item") ? "More projects" : "Featured work",
    }) }),
  }));
  let opened;
  let focused;
  function node() {
    return {
      value: "", children: [], add() {}, open: false,
      setAttribute(name, value) { this[name] = value; },
      getAttribute(name) { return this[name]; },
      showModal() { assert.equal(this.open, false); this.open = true; },
      close() { this.open = false; this.onclose?.(); },
      focus() { focused = this; },
      contains(other) { return this === other || this.children.includes(other); },
      scrollIntoView(options) { this.scrolledTo = options.block; },
      select() { this.selected = this.value; },
      addEventListener(name, fn) { this["on" + name] = fn; },
      replaceChildren() { this.children = []; },
      append(...items) { this.children.push(...items); },
      querySelector(selector) { return this.querySelectorAll(selector)[0]; },
      querySelectorAll() { return this.children.map(li => li.children[0]); },
      click() { if (this.onclick) return this.onclick(); opened = this.href; },
    };
  }
  const controls = new Map(["portfolio-menu", "portfolio-links", "finder", "open-finder", "close-finder", "project-query", "project-group",
    "finder-clear", "matches", "match-count", "copy-role", "role-url", "browse-roles", "role-options", "finder-contact"].map(id => [id, node()]));
  controls.get("portfolio-links").append(node());
  const picks = Array.from(html.matchAll(/data-role-query="([^"]+)"/g),
    ([, roleQuery]) => Object.assign(node(), { dataset: { roleQuery } }));
  const examples = Array.from(html.matchAll(/data-focus-role="([^"]+)"/g),
    ([, focusRole]) => Object.assign(node(), { dataset: { focusRole }, hidden: true }));
  const document = {
    get activeElement() { return focused; },
    documentElement: { classList: { remove() {} } }, addEventListener() {},
    getElementById: id => controls.get(id),
    createElement: node,
    querySelector() { return null; },
    querySelectorAll(selector) {
      if (selector === ".stack-directory a[href]") return stack.concat(extraSources);
      if (selector === "#finder [data-role-query]") return picks;
      if (selector === "#finder [data-focus-role]") return examples;
      return selector.includes(".lab-route") ? cards : [];
    },
  };
  const window = { matchMedia: () => ({ matches: true }), addEventListener(name, fn) { this["on" + name] = fn; } };
  const location = new URL("https://preview.example/?via=private" + hash);
  const history = { replaceState(_, __, path) { location.href = new URL(path, location); } };
  runInNewContext(main, {
    document, window, location, history, navigator: { clipboard }, Option: class {},
    clearTimeout() {}, setTimeout() {},
  });
  const query = controls.get("project-query");
  return {
    controls, location, picks,
    focused: () => focused,
    navigate(fragment) { location.hash = fragment; window.onhashchange(); },
    current: () => examples.filter(example => !example.hidden).map(example => example.dataset.focusRole),
    search(text, group = "") {
      query.value = text;
      controls.get("project-group").value = group;
      query.oninput();
      return controls.get("matches").querySelectorAll().map(a => a.href);
    },
    enter() {
      controls.get("finder").onkeydown({ key: "Enter", target: query, preventDefault() {} });
      return opened;
    },
  };
}

test("compact searches make room for results but role navigation exposes the selected button", () => {
  const view = finder();
  const get = id => view.controls.get(id);
  get("open-finder").click();
  assert.equal(get("role-options").open, false);
  assert.equal(get("project-query").placeholder, "Try Flask or SDET");
  get("role-options").open = true;
  assert.deepEqual(view.search("JSON echo"), ["/labs/json-echo/"]);
  assert.equal(get("role-options").open, false);
  get("finder").close();
  get("browse-roles").click();
  assert.equal(get("role-options").open, true);
  assert.equal(view.focused(), view.picks[0]);
  const shared = finder([], "#role-software");
  assert.equal(shared.controls.get("role-options").open, true);
  assert.equal(shared.focused(), shared.picks[0]);
});

test("search launched from a collapsible menu remembers a visible return target", () => {
  const view = finder();
  const menu = view.controls.get("portfolio-menu");
  const link = view.controls.get("portfolio-links").children[0];
  const opener = view.controls.get("open-finder");
  link.focus();
  opener.click();
  assert.equal(view.focused(), menu);
  view.controls.get("finder").close();
  menu.hidden = true;
  link.focus();
  opener.click();
  assert.equal(view.focused(), link);
});

test("the match count comes before the example and jumps to the current list without opening a project", () => {
  const view = finder();
  const count = view.controls.get("match-count");
  assert.match(html, /<button[^>]+id="match-count"[^>]+aria-controls="matches"/);
  assert.ok(html.indexOf('id="match-count"') < html.indexOf('class="role-example"'));
  for (const [term, group, first] of [
    ["test automation", "", "#ci-regression-report"],
    ["monitoring", "Interactive labs", "/labs/signal-replay/"],
    ["incident response", "Defensive security", "#incident-timeline"],
  ]) {
    const hits = view.search(term, group);
    assert.equal(count.textContent, "Show " + hits.length + (hits.length > 1 ? " matches" : " match"));
    assert.equal(count.disabled, false);
    count.click();
    assert.equal(view.focused().href, first);
    assert.equal(view.focused().scrolledTo, "start");
  }
  view.search("no-such-project");
  assert.equal(count.disabled, true);
  assert.match(count.textContent, /No matches/);
  view.controls.get("finder-clear").click();
  assert.equal(count.disabled, false);
  assert.equal(view.focused(), view.controls.get("project-query"));
});

test("direct role links open the right recommendations and share only canonical URLs", async () => {
  const copied = [];
  for (const [hash, name, first] of [
    ["#role-software", "Software engineering", "#ticket-triage"],
    ["#role-qa", "QA automation", "#ci-regression-report"],
    ["#role-support", "Support engineering", "#status-monitor-project"],
    ["#role-security", "Defensive security", "#access-review-diff"],
  ]) {
    const view = finder([], hash, { writeText: async url => copied.push(url) });
    assert.equal(view.controls.get("finder").open, true);
    assert.deepEqual(view.current(), [name]);
    assert.equal(view.focused().dataset.roleQuery, name);
    const copy = view.controls.get("copy-role");
    assert.equal(copy.hidden, false);
    await copy.click();
    assert.equal(copied.at(-1), "https://dkupratis-debug.github.io/" + hash);
    assert.equal(copy.textContent, "Copied ✓");
    assert.equal(view.enter(), first);
  }
});

test("each role links to its standalone guide and still offers the interactive demo", () => {
  const roles = [
    ["/software-engineer/", "ticket-triage-service", "https://dkupratis-debug.github.io/ticket-triage-service/?walkthrough=1"],
    ["/qa-automation/", "ci-regression-report", "https://dkupratis-debug.github.io/labs/ci-coverage/"],
    ["/support-engineer/", "status-monitor", "https://dkupratis-debug.github.io/status-monitor/#example"],
    ["/cybersecurity/", "access-review-diff", "/labs/recovery-review/#access"],
  ];
  const view = finder();
  assert.equal(view.picks.length, roles.length);
  view.picks.forEach((button, i) => {
    button.click();
    const name = button.dataset.roleQuery;
    assert.deepEqual(view.current(), [name]);
    const section = html.split('data-focus-role="' + name + '"')[1].split("</section>")[0];
    const [guide, repository, demo] = roles[i];
    const destinations = new Set(staticFixtureLinks(section));
    assert.ok(destinations.has(guide), name + " guide");
    assert.ok(destinations.has(demo), name + " demo");
    assert.equal([...destinations].filter(href => repositoryEvidenceLink(href, repository)).length,
      1, name + " evidence");
  });
});

test("contact closes the finder for normal navigation only and keeps the destination", () => {
  assert.match(html, /<a id="finder-contact" href="#contact">Contact<\/a>/);
  assert.match(html, /<h2 id="contact" tabindex="-1">Get in touch<\/h2>/);
  const view = finder([], "#role-qa");
  const dialog = view.controls.get("finder");
  const contact = view.controls.get("finder-contact");
  const target = { closest: s => s === "a" && contact };
  assert.equal(dialog.open, true);
  for (const key of ["ctrlKey", "metaKey", "altKey", "shiftKey", "defaultPrevented"]) {
    contact.onclick({ target, [key]: true });
    assert.equal(dialog.open, true, key);
    assert.equal(view.location.hash, "#role-qa");
  }
  contact.onclick({ target });
  assert.equal(dialog.open, false);
  view.navigate("#contact");
  dialog.onclose();
  assert.equal(view.location.hash, "#contact");
  assert.equal(view.location.search, "?via=private");
});

test("hash changes select a role, leave other sections alone and clear the deep link on Escape", () => {
  const view = finder([], "#case-tests/result");
  const dialog = view.controls.get("finder");
  assert.equal(dialog.open, false);
  view.controls.get("browse-roles").click();
  assert.deepEqual(view.current(), ["Software engineering"]);
  view.picks[1].click();
  assert.equal(view.location.hash, "#case-tests/result");
  view.navigate("#role-support");
  assert.deepEqual(view.current(), ["Support engineering"]);
  view.navigate("#role-qa");
  assert.deepEqual(view.current(), ["QA automation"]);
  view.picks[0].click();
  assert.equal(view.location.hash, "#role-software");
  dialog.onkeydown({ key: "Escape", preventDefault() {} });
  assert.equal(dialog.open, false);
  assert.equal(view.location.href, "https://preview.example/?via=private");
  view.navigate("#role-qa");
  view.navigate("#tour-coverage");
  assert.equal(dialog.open, false);
  assert.equal(view.location.hash, "#tour-coverage");
  for (const fragment of ["#role-qa/result", "#role-qa?x=1", "#role-%71a", "#role-constructor"]) {
    view.navigate(fragment);
    assert.equal(dialog.open, false);
    assert.equal(view.location.hash, fragment);
  }
});

test("manual copy selects a safe role URL and changing the filters clears the fallback", async () => {
  const view = finder([], "#role-qa", { writeText: async () => { throw new Error("denied"); } });
  const copy = view.controls.get("copy-role");
  const fallback = view.controls.get("role-url");
  await copy.click();
  assert.equal(fallback.hidden, false);
  assert.equal(view.focused(), fallback);
  assert.equal(fallback.selected, "https://dkupratis-debug.github.io/#role-qa");
  view.search("QA automation", "Interactive labs");
  assert.equal(copy.hidden, true);
  assert.equal(fallback.hidden, true);
  view.search("test automation");
  assert.equal(copy.hidden, false);
  view.search("Playwright");
  assert.equal(copy.hidden, true);
});

test("a late clipboard response cannot relabel another role or expose a stale URL", async () => {
  let reject;
  const view = finder([], "#role-support", {
    writeText: () => new Promise((_, fail) => { reject = fail; }),
  });
  const copy = view.controls.get("copy-role");
  const pending = copy.click();
  view.navigate("#role-qa");
  reject(new Error("denied"));
  await pending;
  assert.equal(copy.textContent, "Copy role link");
  assert.equal(view.controls.get("role-url").hidden, true);
});

test("technology searches use exact repository links in the developer stack", () => {
  const { search } = finder();
  assert.deepEqual(search("Docker"), ["#ticket-triage"]);
  assert.deepEqual(search("SQLAlchemy"), ["#ticket-triage"]);
  assert.deepEqual(search("Linux"), ["#status-monitor-project"]);
  assert.ok(search("GitHub Actions").includes("#status-monitor-project"));
});

test("every developer stack technology has a match, including the portfolio itself", () => {
  const { search, enter } = finder();
  const technologies = [
    "Python", "TypeScript", "JavaScript", "SQL", "Go", "HTML", "CSS", "React", "FastAPI",
    "Flask", "PostgreSQL", "SQLAlchemy", "pytest", "Playwright", "GitHub Actions", "Docker", "Linux",
  ];
  for (const name of technologies) {
    assert.ok(search(name).length, "Missing search result for " + name);
  }
  assert.match(html, /id="portfolio-source"/);
  for (const name of ["HTML", "CSS"]) {
    assert.equal(search(name)[0], "#portfolio-source");
    assert.equal(enter(), "#portfolio-source");
    assert.deepEqual(search(name, "Interactive labs"), []);
  }
});

test("role names and their variants put the recommended project first", () => {
  const { search, enter } = finder();
  for (const [role, target] of [
    ["software engineering", "#ticket-triage"],
    ["software engineer", "#ticket-triage"],
    ["QA automation", "#ci-regression-report"],
    ["quality assurance", "#ci-regression-report"],
    ["support engineering", "#status-monitor-project"],
    ["support engineer", "#status-monitor-project"],
  ]) {
    assert.equal(search(role)[0], target, role);
    assert.equal(enter(), target, role);
  }
});

test("security variants surface the same cards, respect the filter and retain access-specific links", () => {
  const { search, enter } = finder();
  const all = search("Defensive security");
  assert.equal(all[0], "#access-review-diff");
  assert.equal(enter(), "#access-review-diff");
  const cards = search("cybersecurity", "Defensive security");
  assert.equal(cards.length, 8);
  assert.ok(cards.includes("#mfa-coverage-review"));
  assert.equal(new Set(all).size, cards.length + 3);
  assert.ok(all.includes("#project-http-security-auditor"));
  assert.ok(all.includes("#project-domain-exposure-review"));
  for (const word of ["security", "CYBER SECURITY", "cyber-security", "cybersecurity analyst"]) {
    assert.deepEqual(search(word), all, word);
  }
  assert.deepEqual(search("cybersecurity access", "Interactive labs"), ["/labs/recovery-review/#access"]);
  assert.deepEqual(search("cybersecurity", "More projects"), ["#project-domain-exposure-review"]);
  assert.deepEqual(search("cybersecurity nonexistent"), []);
});

test("API testing, SDET and backend queries point to relevant work", () => {
  const { search, enter } = finder();
  for (const phrase of ["api testing", "API tests", "API-testing pytest", "contract testing"]) {
    assert.equal(search(phrase)[0], "#project-api-test-suite", phrase);
    assert.equal(enter(), "#project-api-test-suite");
  }
  assert.deepEqual(search("SDET"), search("QA automation"));
  assert.ok(search("SDET Playwright").includes("#project-playwright-qa-demo"));
  for (const phrase of ["backend", "Back-End", "back end developer"]) {
    const matches = search(phrase);
    assert.deepEqual(matches.filter(id => id !== "#project-workshop-booking" && id !== "#project-sla-breach-radar" && id !== "#project-webhook-replay-debugger"),
      ["#ticket-triage", "#status-monitor-project", "#project-flaskappenhanced"]);
    assert.ok(matches.includes("#project-workshop-booking"));
    assert.ok(matches.includes("#project-sla-breach-radar"));
    assert.ok(matches.includes("#project-webhook-replay-debugger"));
  }
  assert.deepEqual(search("backend", "Interactive labs"), []);
  assert.deepEqual(new Set(search("backend Flask")),
    new Set(["#project-flaskappenhanced", "#project-workshop-booking"]));
  assert.deepEqual(search("API testing", "Defensive security"), []);
});

test("role searches respect extra terms and category filters", () => {
  const { search } = finder();
  const query = "QA automation Playwright";
  const demo = "#project-playwright-qa-demo";
  assert.ok(search(query).includes(demo));
  assert.ok(!search(query, "Interactive labs").includes(demo));
  assert.deepEqual(search(query + " nonexistent"), []);
});

test("short technology names do not pick up pieces of unrelated words", () => {
  const { search } = finder();
  const ci = search("CI");
  assert.equal(ci[0], "#ci-regression-report");
  assert.ok(ci.includes("#project-playwright-qa-demo"));
  assert.ok(ci.includes("#project-api-test-suite"));
  assert.deepEqual(search("continuous integration"), ci);
  assert.deepEqual(search("CI", "Interactive labs"), ["/labs/ci-coverage/"]);
  assert.deepEqual(search("CI", "Defensive security"), []);
  assert.deepEqual(search("AI"), []);
  assert.deepEqual(search("TS"), search("TypeScript"));
  assert.deepEqual(search("JS"), search("JavaScript"));
});

test("everyday variations still respect the selected category and specific project", () => {
  const { search } = finder();
  for (const term of ["automated tests", "automated testing", "automation testing", "automated QA"]) {
    assert.deepEqual(search(term), search("test automation"));
    assert.deepEqual(search(term, "Interactive labs"), search("test automation", "Interactive labs"));
  }
  assert.deepEqual(search("monitoring logs"), ["#project-log-watcher"]);
  assert.deepEqual(search("incident timeline lab"), ["/labs/incident-timeline/"]);
  assert.equal(search("incident timeline")[0], "#incident-timeline");
  assert.equal(search("json payload")[0], "/labs/json-echo/");
});

test("API regression searches distinguish the contract suite, ticket API and JSON example", () => {
  const { search, enter } = finder();
  for (const phrase of ["API regression", "API regression tests", "api-regression testing", "API_regression_test"]) {
    const matches = search(phrase);
    assert.equal(matches[0], "#project-api-test-suite", phrase);
    assert.equal(enter(), matches[0]);
    assert.ok(matches.includes("#ticket-triage"));
    assert.ok(!matches.includes("#ci-regression-report"));
  }
  assert.deepEqual(search("API regression", "Featured work"), ["#ticket-triage"]);
  assert.deepEqual(search("api regression", "Interactive labs"), ["/labs/json-echo/"]);
  assert.deepEqual(search("API regression unknown"), []);
});

test("incident response and monitoring include the hands-on examples and distinguish log monitoring", () => {
  const { search, enter } = finder();
  const incidents = search("incident response");
  assert.equal(enter(), "/labs/incident-timeline/");
  assert.ok(incidents.includes("#incident-timeline"));
  assert.ok(incidents.includes("#status-monitor-project"));
  assert.ok(incidents.includes("/labs/signal-replay/"));
  assert.deepEqual(search("incident-response", "Defensive security"), ["#incident-timeline"]);
  assert.deepEqual(search("incident response severity"), ["/labs/incident-timeline/"]);
  assert.deepEqual(search("monitor incidents"), ["#status-monitor-project", "/labs/signal-replay/"]);
  assert.equal(search("monitoring")[0], "#status-monitor-project");
  assert.equal(enter(), "#status-monitor-project");
  assert.deepEqual(search("uptime monitoring", "Interactive labs"), ["/labs/signal-replay/"]);
  assert.deepEqual(search("log monitoring"), ["#project-log-watcher"]);
});

test("Playwright leads to the real browser suite and both coverage comparisons", () => {
  const { search, enter } = finder();
  const matches = search("Playwright");
  assert.equal(matches[0], "#project-playwright-qa-demo");
  assert.equal(enter(), matches[0]);
  assert.deepEqual(new Set(matches), new Set([
    "#project-playwright-qa-demo", "#ci-regression-report", "/labs/ci-coverage/",
  ]));
  assert.deepEqual(search("Playwright regression"), ["#ci-regression-report"]);
  assert.equal(search("Playwright testing")[0], "#project-playwright-qa-demo");
  assert.deepEqual(search("Playwright", "Interactive labs"), ["/labs/ci-coverage/"]);
});

test("JSON prioritizes the lab and keeps report formats searchable without mixing up JSONL", () => {
  const { search, enter } = finder();
  const matches = search("JSON");
  assert.equal(matches[0], "/labs/json-echo/");
  assert.equal(enter(), matches[0]);
  assert.ok(matches.includes("#project-flaskappenhanced"));
  assert.ok(matches.includes("#ci-regression-report"));
  assert.ok(matches.includes("#project-api-test-suite"));
  assert.ok(!matches.includes("#certificate-renewal-planner"));
  assert.ok(!matches.includes("#incident-timeline"));
  assert.ok(search("JSON report").includes("#access-review-diff"));
  assert.ok(search("JSON", "Defensive security").includes("#certificate-renewal-planner"));
  assert.deepEqual(search("JSONL"), ["#incident-timeline"]);
  assert.equal(search("JSON example")[0], "/labs/json-echo/");
});

test("all roles point to relevant labs, even when a filter was set before picking a role", () => {
  const view = finder();
  for (const [i, lab] of ["/labs/json-echo/", "/labs/ci-coverage/", "/labs/signal-replay/", "/labs/recovery-review/"].entries()) {
    view.search("", "Interactive labs");
    view.picks[i].click();
    assert.equal(view.enter(), lab);
    assert.equal(view.controls.get("project-group").value, "Interactive labs");
    assert.equal(view.controls.get("copy-role").hidden, true);
    assert.deepEqual(view.current(), []);
  }
  assert.equal(view.search("test automation")[0], "#ci-regression-report");
  assert.deepEqual(view.search("test automation", "Interactive labs"), ["/labs/ci-coverage/", "/labs/json-echo/"]);
  assert.ok(view.search("support engineer", "Interactive labs").includes("/labs/incident-timeline/"));
});

test("other owners, lookalike repositories and URL text do not add stack keywords", () => {
  const { search } = finder([
    source("https://github.com/other/ticket-triage-service", "Unrelated"),
    source("https://github.com/dkupratis-debug/ticket-triage-service-extra", "Unrelated"),
    source("https://example.org/?url=https://github.com/dkupratis-debug/status-monitor", "Unrelated"),
    source("https://github.com/dkupratis-debug/ticket_triage_service", "Unrelated"),
  ]);
  assert.deepEqual(search("Unrelated"), []);
});

test("pasted repository names take precedence over related labs when pressing Enter", () => {
  const { search, enter } = finder();
  assert.equal(search("  ticket_TRIAGE-service  ")[0], "#ticket-triage");
  assert.equal(search("invoice-reconciliation")[0], "#invoice-reconciliation");
  assert.equal(search("access-review-diff")[0], "#access-review-diff");
  assert.equal(enter(), "#access-review-diff");
  assert.equal(search("restore_drill")[0], "#restore-drill");
});

test("the single recovery lab opens the requested case without changing its default", () => {
  const { search, enter } = finder();
  const labs = "Interactive labs";
  assert.deepEqual(search("Access", labs), ["/labs/recovery-review/#access"]);
  assert.equal(enter(), "/labs/recovery-review/#access");
  assert.deepEqual(search("restore-drill", labs), ["/labs/recovery-review/#files"]);
  assert.deepEqual(search("recovery review", labs), ["/labs/recovery-review/"]);
  assert.equal(search("", labs).length, 6);
  assert.deepEqual(search("JSON echo", labs), ["/labs/json-echo/"]);
  assert.deepEqual(search("javascript:alert(1)", labs), []);
});

test("clearing or narrowing a forwarded role removes the outdated fragment without sharing search text", () => {
  for (const action of ["clear", "type", "filter"]) {
    const view = finder([], "#role-qa");
    assert.equal(view.location.hash, "#role-qa");
    if (action === "clear") view.controls.get("finder-clear").click();
    if (action === "type") assert.deepEqual(view.search("Linux"), ["#status-monitor-project"]);
    if (action === "filter") view.search("QA automation", "Interactive labs");
    assert.equal(view.controls.get("finder").open, true);
    assert.equal(view.controls.get("copy-role").hidden, true);
    assert.equal(view.location.href, "https://preview.example/?via=private", action);
  }
});


test("Workshop Booking is searchable by its booking contract without replacing primary role recommendations", () => {
  const { search, enter } = finder();
  for (const term of ["Workshop Booking", "workshop_booking", "SQLite concurrency", "reservation idempotency", "retry TypeScript"]) {
    assert.deepEqual(search(term), ["#project-workshop-booking"], term);
    assert.equal(enter(), "#project-workshop-booking");
    assert.deepEqual(search(term, "Interactive labs"), []);
  }
  const projects = search("software engineering");
  assert.deepEqual(projects.slice(0, 4), [
    "#ticket-triage", "#invoice-reconciliation", "#status-monitor-project", "#project-flaskappenhanced",
  ]);
  assert.equal(projects[4], "#project-workshop-booking");
  assert.equal(projects[5], "#project-sla-breach-radar");
  assert.equal(projects[6], "#project-http-security-auditor");
  assert.equal(projects[7], "#project-webhook-replay-debugger");
  assert.ok(projects.includes("/labs/json-echo/"));
  assert.equal(enter(), "#ticket-triage");
});

test("SLA Breach Radar is searchable by its SLA contract without replacing primary role recommendations", () => {
  const { search, enter } = finder();
  for (const term of ["SLA Breach Radar", "sla-breach-radar", "SLA webhook", "escalation handoff"]) {
    assert.deepEqual(search(term), ["#project-sla-breach-radar"], term);
    assert.equal(enter(), "#project-sla-breach-radar");
    assert.deepEqual(search(term, "Interactive labs"), []);
  }
  assert.equal(search("software engineering")[0], "#ticket-triage");
  assert.equal(search("QA automation")[0], "#ci-regression-report");
  assert.equal(search("support engineering")[0], "#status-monitor-project");
  assert.ok(search("support engineering").includes("#project-sla-breach-radar"));
  assert.ok(search("QA automation").includes("#project-sla-breach-radar"));
});

test("HTTP Security Auditor is searchable by its audit contract without replacing primary role recommendations", () => {
  const { search, enter } = finder();
  for (const term of ["HTTP Security Auditor", "http-security-auditor", "SARIF fail-under", "SSRF cookie flags"]) {
    assert.deepEqual(search(term), ["#project-http-security-auditor"], term);
    assert.equal(enter(), "#project-http-security-auditor");
    assert.deepEqual(search(term, "Interactive labs"), []);
  }
  assert.equal(search("software engineering")[0], "#ticket-triage");
  assert.equal(search("QA automation")[0], "#ci-regression-report");
  assert.equal(search("Defensive security")[0], "#access-review-diff");
  assert.ok(search("software engineering").includes("#project-http-security-auditor"));
  assert.ok(search("QA automation").includes("#project-http-security-auditor"));
  assert.ok(search("Defensive security").includes("#project-http-security-auditor"));
});

test("Webhook Replay Debugger is searchable by its webhook contract without replacing primary role recommendations", () => {
  const { search, enter } = finder();
  for (const term of ["Webhook Replay Debugger", "webhook-replay-debugger", "HMAC replay window", "constant-time DLQ"]) {
    assert.deepEqual(search(term), ["#project-webhook-replay-debugger"], term);
    assert.equal(enter(), "#project-webhook-replay-debugger");
    assert.deepEqual(search(term, "Interactive labs"), []);
  }
  assert.equal(search("software engineering")[0], "#ticket-triage");
  assert.equal(search("QA automation")[0], "#ci-regression-report");
  assert.equal(search("support engineering")[0], "#status-monitor-project");
  assert.ok(search("software engineering").includes("#project-webhook-replay-debugger"));
  assert.ok(search("support engineering").includes("#project-webhook-replay-debugger"));
  assert.ok(search("QA automation").includes("#project-webhook-replay-debugger"));
});

test("Domain Exposure Review is searchable by its snapshot contract without replacing primary role recommendations", () => {
  const { search, enter } = finder();
  for (const term of ["Domain Exposure Review", "domain-exposure-review", "dangling CNAME", "lookalike domains"]) {
    assert.deepEqual(search(term), ["#project-domain-exposure-review"], term);
    assert.equal(enter(), "#project-domain-exposure-review");
    assert.deepEqual(search(term, "Interactive labs"), []);
  }
  assert.deepEqual(search("Go"), ["#project-domain-exposure-review"]);
  assert.equal(search("software engineering")[0], "#ticket-triage");
  assert.equal(search("QA automation")[0], "#ci-regression-report");
  assert.equal(search("Defensive security")[0], "#access-review-diff");
  assert.ok(search("Defensive security").includes("#project-domain-exposure-review"));
});
