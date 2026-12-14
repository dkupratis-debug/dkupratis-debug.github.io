import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { casePreview } from "../tour.mjs";
import { compare } from "../labs/recovery-review/model.mjs";
import { replay, clock } from "../labs/signal-replay/model.mjs";

const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("the homepage offers the three examples even when a case has been viewed", () => {
  const links = ["ci-coverage/", "signal-replay/", "recovery-review/#access"];
  ["tests", "outage", "access"].forEach((name, index) => {
    assert.ok(home.includes('data-case="' + name + '"'));
    const start = casePreview(name, false);
    const result = casePreview(name, true);
    assert.equal(start.href, "/labs/" + links[index]);
    assert.equal(result.href, start.href);
    assert.notEqual(result.message, start.message);
    assert.deepEqual(casePreview(name, false), start);
  });
  assert.throws(() => casePreview("__proto__", true), RangeError);
});

test("the initial run counts and checkout result match the recorded IDs", () => {
  const initial = casePreview("tests", false);
  assert.deepEqual(initial.rows.map(row => row.slots.length), [12, 9]);
  const result = casePreview("tests", true);
  assert.equal(result.rows[1].slots.filter(slot => !slot).length, 3);
  assert.match(result.message, /3 checkout tests/);
});

test("the timeline distinguishes start from detection at the default threshold", () => {
  const preview = casePreview("outage", false);
  assert.ok(preview.rows.every(r => !r.highlight));
  const { rows } = casePreview("outage", true);
  assert.deepEqual(rows.map(r => r.value), replay("outage").map(x => x.result));
  const event = replay("outage").at(-1).incident;
  assert.equal(rows.find(r => r.highlight === "Start").name, clock(event.start));
  assert.equal(rows.find(r => r.highlight === "Alert").name, clock(event.detected));
});

test("the access case uses the same account, approved role and current role as the lab", () => {
  const issue = compare("access").entries.find(r => r.status === "Role changed");
  const initial = casePreview("access", false);
  assert.equal(initial.rows.at(-1).value, "Hidden");
  const result = casePreview("access", true);
  assert.deepEqual(result.rows.map(r => r.value), [issue.scope, issue.before, issue.current]);
  assert.ok(result.message.includes(issue.name));
  assert.ok(result.message.includes(String(compare("access").count)));
});

test("the page keeps a working lab link before scripts load and offers notes at the end", () => {
  assert.match(home, /href="\/labs\/ci-coverage\/" id="case-lab"/);
  const finish = home.split('id="case-finish"')[1].split("</p>")[0];
  assert.match(finish, /href="\/dave\/"/);
  assert.match(finish, /href="https:\/\/github\.com\/dkupratis-debug"/);
});
