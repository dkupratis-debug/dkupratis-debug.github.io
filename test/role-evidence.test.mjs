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
