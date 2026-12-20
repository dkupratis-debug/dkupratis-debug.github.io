import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = slug => readFileSync(new URL("../" + slug + "/index.html", import.meta.url), "utf8");
const brief = "https://github.com/dkupratis-debug/dkupratis-debug/raw/main/assets/david-kupratis-project-brief.pdf";
const roles = {
  "software-engineer": "ticket-triage-service",
  "qa-automation": "ci-regression-report",
  "support-engineer": "status-monitor",
  cybersecurity: "access-review-diff",
};

test("every role leads to the same project brief as About before the walkthrough", () => {
  assert.ok(page("about-david-kupratis").includes('href="' + brief + '"'));
  for (const slug of Object.keys(roles)) {
    const lead = page(slug).split('<div class="guide">')[0];
    assert.ok(lead.includes('href="' + brief + '" type="application/pdf">Project brief (PDF)</a>'), slug);
  }
});

test("role guides and labs put the contact destination within reach of the example", () => {
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const contact = home.split('id="contact" tabindex="-1">')[1].split('class="river-sky"')[0];
  const actions = Array.from(contact.matchAll(/href="([^"]+)"/g), m => m[1]);
  assert.deepEqual(actions, ["https://www.linkedin.com/in/davidkupratis", brief]);
  for (const slug of Object.keys(roles)) {
    const intro = page(slug).split('<div class="guide">')[0];
    assert.match(intro, /class="button" href="[^"]+"[^>]*>[^<]+<\/a>\s*<a class="role-contact" href="\/#contact">Contact/, slug);
    assert.ok(intro.includes('href="https://github.com/dkupratis-debug/' + roles[slug] + '"'), slug);
  }
  for (const lab of ["ci-coverage","incident-timeline","json-echo","recovery-review","release-readiness","signal-replay"]) {
    assert.match(page("labs/" + lab), /href="\/#contact">Contact Dave<\/a>/, lab);
  }
});

test("CSV validation and log polling link to complete examples at reviewed revisions", () => {
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const owner = "https://github.com/dkupratis-debug/";
  const csv = owner + "invoice-reconciliation/blob/afbbb35e857acd5ae41daf9bfdb8cda5fd59909d/reconcile.test.mjs#L52-L64";
  assert.ok(home.split('href="' + csv + '"')[1]?.split("</a>")[0].includes("CSV validation test"));
  const follow = owner + "log-watcher/blob/04dabd532353bacada09d005bf255448a746ad17/src/logwatcher/follow.py#L82-L106";
  assert.ok(page("journal/windows-log-rotation").includes('href="' + follow + '">actual polling code</a>'));
});

test("each security example links to implementation and test lines on the same revision", () => {
  for (const [slug, repository] of Object.entries(roles)) {
    const block = page(slug).match(/<section class="evidence"[^>]*>([\s\S]*?)<\/section>/)?.[1];
    assert.ok(block, slug);
    const links = Array.from(block.matchAll(/href="([^"]+)"/g), match => new URL(match[1]));
    assert.equal(links.length, 2, slug);
    const [code, test] = links;
    assert.equal(code.pathname.split("/")[4], test.pathname.split("/")[4], slug);
    for (const url of links) {
      assert.ok(url.href.startsWith("https://github.com/dkupratis-debug/" + repository + "/blob/"), slug);
      assert.match(url.pathname, /\/blob\/[a-f0-9]{40}\/.+\.py$/);
      assert.match(url.hash, /^#L[1-9]\d*-L[1-9]\d*$/);
    }
    assert.doesNotMatch(code.pathname, /\/tests\//);
    assert.match(test.pathname, /\/tests\/test_.*\.py$/);
  }
});
