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
function finder(extraSources = [], hash = "", clipboard) {
  const stack = Array.from(html.matchAll(/<a href="([^"]+)"><img src="\/assets\/stack\/[^>]+><span>([^<]+)<small>/g),
    ([, href, name]) => source(href, name));
  const cards = Array.from(html.matchAll(/<a class="lab-route [^>]+>[\s\S]*?<\/a>|<article class="[^"]*(?:project-card|studio-security-item|studio-archive-item)[^"]*"[^>]*>[\s\S]*?<\/article>/g), ([card]) => ({
    id: card.match(/ id="([^"]+)"/)?.[1],
    textContent: card.replace(/<[^>]*>/g, ""),
    matches: () => card.startsWith("<a "),
    getAttribute: () => card.match(/href="([^"]+)"/)[1],
    querySelector: () => ({ textContent: card.match(/<h3[^>]*>([^<]+)/)[1] }),
    querySelectorAll: () => Array.from(card.matchAll(/<a href="([^"]+)"/g), ([, href]) => ({ href })),
    closest: () => ({ querySelector: () => ({
      textContent: card.includes("studio-security-item") ? "Defensive security" :
        card.includes("studio-archive-item") ? "More projects" : "Selected work",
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
      select() { this.selected = this.value; },
      addEventListener(name, fn) { this["on" + name] = fn; },
      replaceChildren() { this.children = []; },
      append(...items) { this.children.push(...items); },
      querySelectorAll() { return this.children.map(li => li.children[0]); },
      click() { if (this.onclick) return this.onclick(); opened = this.href; },
    };
  }
  const controls = new Map(["finder", "open-finder", "close-finder", "project-query", "project-group",
    "finder-clear", "matches", "match-count", "copy-role", "role-url", "browse-roles"].map(id => [id, node()]));
  const picks = Array.from(html.matchAll(/data-role-query="([^"]+)"/g),
    ([, roleQuery]) => Object.assign(node(), { dataset: { roleQuery } }));
  const examples = Array.from(html.matchAll(/data-focus-role="([^"]+)"/g),
    ([, focusRole]) => Object.assign(node(), { dataset: { focusRole }, hidden: true }));
  const document = {
    documentElement: { classList: { remove() {} } }, addEventListener() {},
    getElementById: id => controls.get(id),
    createElement: node,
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
  const paths = ["software-engineer", "qa-automation", "support-engineer", "cybersecurity"];
  const view = finder();
  assert.equal(view.picks.length, paths.length);
  view.picks.forEach((button, i) => {
    button.click();
    const name = button.dataset.roleQuery;
    assert.deepEqual(view.current(), [name]);
    const section = html.split('data-focus-role="' + name + '"')[1].split("</section>")[0];
    assert.ok(section.includes('href="/' + paths[i] + '/"'), name);
    assert.ok(section.includes("https://github.com/dkupratis-debug/"), name);
    assert.ok(section.includes(i === 3 ? 'href="/labs/recovery-review/#access"' : 'href="https://dkupratis-debug.github.io/'));
  });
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

test("security variants surface the same cards, respect the filter and retain access-specific links", () => {
  const { search, enter } = finder();
  const all = search("Defensive security");
  assert.equal(all[0], "#access-review-diff");
  assert.equal(enter(), "#access-review-diff");
  const cards = search("cybersecurity", "Defensive security");
  assert.equal(cards.length, 8);
  assert.ok(cards.includes("#mfa-coverage-review"));
  assert.equal(new Set(all).size, cards.length + 1);
  for (const word of ["security", "CYBER SECURITY", "cyber-security", "cybersecurity analyst"]) {
    assert.deepEqual(search(word), all, word);
  }
  assert.deepEqual(search("cybersecurity access", "Interactive labs"), ["/labs/recovery-review/#access"]);
  assert.deepEqual(search("cybersecurity", "More projects"), []);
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
    assert.deepEqual(search(phrase), ["#ticket-triage", "#status-monitor-project", "#project-flaskappenhanced"]);
  }
  assert.deepEqual(search("backend", "Interactive labs"), []);
  assert.deepEqual(search("backend Flask"), ["#project-flaskappenhanced"]);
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
