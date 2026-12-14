import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const source = (href, textContent) => ({
  href, querySelector: () => ({ firstChild: { textContent } }),
});

// Run the actual input, category and keyboard handlers against the page's local markup.
function finder(extraSources = []) {
  const stack = Array.from(html.matchAll(/<a href="([^"]+)"><img src="\/assets\/stack\/[^>]+><span>([^<]+)<small>/g),
    ([, href, name]) => source(href, name));
  const cards = Array.from(html.matchAll(/<a class="lab-route [^>]+>[\s\S]*?<\/a>|<article class="[^"]*(?:project-card|studio-security-item|studio-archive-item)[^"]*"[^>]*>[\s\S]*?<\/article>/g), ([card]) => ({
    id: card.match(/ id="([^"]+)"/)?.[1],
    textContent: card.replace(/<[^>]*>/g, ""),
    matches: () => card.startsWith("<a "),
    getAttribute: () => card.match(/href="([^"]+)"/)[1],
    querySelector: () => ({ textContent: card.match(/<h3[^>]*>([^<]+)/)[1] }),
    querySelectorAll: () => Array.from(card.matchAll(/<a href="([^"]+)"/g), ([, href]) => ({ href })),
    closest: () => ({ querySelector: () => ({ textContent: "Projects" }) }),
  }));
  let opened;
  function node() {
    return {
      value: "", children: [], add() {}, setAttribute() {}, showModal() {},
      addEventListener(name, fn) { this["on" + name] = fn; },
      replaceChildren() { this.children = []; },
      append(...items) { this.children.push(...items); },
      querySelectorAll() { return this.children.map(li => li.children[0]); },
      click() { opened = this.href; },
    };
  }
  const controls = new Map(["finder", "open-finder", "close-finder", "project-query", "project-group",
    "finder-clear", "matches", "match-count"].map(id => [id, node()]));
  const document = {
    documentElement: { classList: { remove() {} } }, addEventListener() {},
    getElementById: id => controls.get(id),
    createElement: node,
    querySelectorAll(selector) {
      if (selector === ".stack-directory a[href]") return stack.concat(extraSources);
      return selector.includes(".lab-route") ? cards : [];
    },
  };
  runInNewContext(main, { document, window: { matchMedia: () => ({ matches: true }) }, Option: class {} });
  const query = controls.get("project-query");
  return {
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
    "Python", "TypeScript", "JavaScript", "SQL", "HTML", "CSS", "React", "FastAPI",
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

test("role searches respect extra terms and category filters", () => {
  const { search } = finder();
  const query = "QA automation Playwright";
  const demo = "#project-playwright-qa-demo";
  assert.ok(search(query).includes(demo));
  assert.ok(!search(query, "Interactive labs").includes(demo));
  assert.deepEqual(search(query + " nonexistent"), []);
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
  assert.equal(search("", labs).length, 5);
  assert.deepEqual(search("javascript:alert(1)", labs), []);
});
