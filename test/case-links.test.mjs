import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { caseLink, caseLinks, parseCase } from "../tour.mjs";

const sources = {
  tests: /^ci-regression-report\/blob\/[0-9a-f]{40}\/examples\/playwright\/README\.md$/,
  outage: /^dkupratis-debug\.github\.io\/blob\/main\/labs\/signal-replay\/model\.mjs$/,
  access: /^access-review-diff\/blob\/[0-9a-f]{40}\/tests\/test_published_example\.py$/,
};

test("a shared case or result reopens the intended question or answer", () => {
  for (const key of Object.keys(sources)) {
    for (const result of [false, true]) {
      const hash = "#case-" + key + (result ? "/result" : "");
      assert.equal(caseLink(key, result), hash);
      assert.deepEqual(parseCase(hash), { key, result });
      assert.equal(caseLinks(key, result).share, "https://dkupratis-debug.github.io/" + hash);
    }
  }
});

test("all six destinations have a readable fallback without JavaScript", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const fallback = [...html.matchAll(/<noscript>([\s\S]*?)<\/noscript>/g)].map(m => m[1]).join("");
  for (const key of Object.keys(sources)) {
    for (const result of [false, true]) {
      assert.ok(fallback.includes('id="' + caseLink(key, result).slice(1) + '"'));
    }
  }
});

test("both states point to the matching source or test within the portfolio", () => {
  const owner = "https://github.com/dkupratis-debug/";
  for (const [key, path] of Object.entries(sources)) {
    const source = caseLinks(key, false).evidence;
    assert.ok(source.startsWith(owner));
    assert.match(source.slice(owner.length), path);
    assert.equal(source, caseLinks(key, true).evidence);
  }
});

test("unrelated fragments, extra paths and untrusted keys cannot select an investigation", () => {
  for (const hash of ["", "#skills", "#tour-coverage", "#case-status-monitor",
    "#case-ticket-triage", "#case-access/", "#case-tests/results", "#case-outage/result/next",
    "#case-access?redirect=x", "#case-access%2Fresult", "https://example.org/#case-tests"]) {
    assert.equal(parseCase(hash), null);
  }
  for (const key of ["other", "constructor", "__proto__", "access/result", "https://example.org"]) {
    assert.throws(() => caseLinks(key, true), RangeError);
  }
});
