import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildHandoff, checkState, evaluateRelease, invoiceExportRelease, invoiceRetestEvidence, sampleRelease,
} from '../labs/release-readiness/model.mjs';

const pass = (id, evidence) => ({ ...sampleRelease.checks.find(check => check.id === id), status: 'pass', evidence });

test('a required block takes precedence over pending gates in the sample', () => {
  assert.deepEqual(evaluateRelease(sampleRelease.checks), {
    verdict: 'blocked', cleared: 2, total: 4, blocked: 1, optionalOpen: 1,
  });
});

test('required passes with whitespace-only evidence are still waiting', () => {
  const checks = sampleRelease.checks.map(check => check.id === 'permissions' ? pass(check.id, ' \n\t ') : check);
  assert.equal(checkState(checks[1]), 'needs-evidence');
  assert.deepEqual(evaluateRelease(checks), {
    verdict: 'waiting', cleared: 2, total: 4, blocked: 0, optionalOpen: 1,
  });
});

test('all required gates with evidence are ready even when an advisory gate is blocked', () => {
  const checks = sampleRelease.checks.map(check => check.required ? pass(check.id, 'Retested in staging.') : { ...check, status: 'block' });
  assert.deepEqual(evaluateRelease(checks), {
    verdict: 'ready', cleared: 4, total: 4, blocked: 0, optionalOpen: 1,
  });
  checks[4] = pass('docs', 'Copy reviewed.');
  assert.equal(evaluateRelease(checks).optionalOpen, 0);
});

test('an empty release cannot become ready', () => {
  assert.deepEqual(evaluateRelease([]), {
    verdict: 'waiting', cleared: 0, total: 0, blocked: 0, optionalOpen: 0,
  });
});

test('the handoff records current evidence, responsibilities, and advisory checks', () => {
  const release = structuredClone(sampleRelease);
  release.checks[1] = pass('permissions', 'Viewer role verified.\r\nSecond check passed.');
  release.checks[3].evidence = '';
  release.checks[4].evidence = '[External resource](https://example.com)\n<img src=external>';
  const markdown = buildHandoff(release);
  assert.match(markdown, /^# Release handoff \| Support portal v1\.4\.0\n/);
  assert.match(markdown, /\*\*Verdict\*\* Waiting for evidence/);
  assert.match(markdown, /\*\*Required gates\*\* 3 of 4 cleared/);
  assert.ok(markdown.includes('**Agent permissions** · Cleared · Engineering\n  > Viewer role verified.\n  > Second check passed.'));
  assert.ok(markdown.includes('**Mobile smoke test** · Pending · QA\n  > No evidence recorded.'));
  assert.ok(markdown.includes('## Advisory checks\n\n- **Help center copy** · Pending · Support'));
  assert.ok(markdown.includes('\\[External resource\\](https://example.com)\n  > \\<img src=external\\>'));
});

test('the invoice export patch requires separate staging evidence beyond a successful initial retry', () => {
  assert.deepEqual(evaluateRelease(invoiceExportRelease.checks), {
    verdict: 'blocked', cleared: 2, total: 4, blocked: 1, optionalOpen: 1,
  });

  const checks = invoiceExportRelease.checks.map(check => {
    const evidence = invoiceRetestEvidence(check);
    return evidence ? { ...check, status: 'pass', evidence } : check;
  });
  assert.deepEqual(evaluateRelease(checks), {
    verdict: 'ready', cleared: 4, total: 4, blocked: 0, optionalOpen: 1,
  });
  assert.match(buildHandoff({ ...invoiceExportRelease, checks }), /Fictional staging retest: replayed the same export request/);
  assert.match(buildHandoff({ ...invoiceExportRelease, checks }), /Fictional staging retest: the requesting account/);
});

test('the fictional retest does not replace a result with verified evidence already recorded', () => {
  const idempotency = invoiceExportRelease.checks.find(check => check.id === 'idempotency');
  assert.equal(invoiceRetestEvidence({
    ...idempotency, status: 'pass', evidence: 'Verified manually in staging.',
  }), undefined);
});

async function mountRelease(t) {
  const controls = new Map();
  const cards = [];
  function element() {
    return {
      dataset: {}, append() {}, setAttribute() {}, click() {}, remove() {},
      addEventListener(type, handler) { this[type] = handler; },
    };
  }
  function get(selector) {
    if (!controls.has(selector)) controls.set(selector, element());
    return controls.get(selector);
  }
  get('#gate-template').content = {
    cloneNode() {
      const card = { select: element(), textarea: element() };
      cards.push(card);
      return { querySelector: selector => card[selector] ?? element() };
    },
  };
  globalThis.document = { querySelector: get, createElement: element, body: element() };
  globalThis.window = { location: { search: '' } };
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  const download = t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  t.mock.method(globalThis, 'setTimeout', () => {});
  await import(`../labs/release-readiness/release.mjs?case=${encodeURIComponent(t.name)}`);
  return { get, cards, download };
}

test('restored form values require review before exporting a release handoff', async t => {
  const { get, cards, download } = await mountRelease(t);

  // The result changed without an event. Evidence from the old block cannot clear the gate.
  cards[1].select.value = 'pass';
  get('#download-handoff').click();
  assert.equal(download.mock.callCount(), 0);
  assert.equal(cards[1].textarea.value, '');
  assert.equal(get('#release-verdict').textContent, 'Waiting for evidence');
  assert.match(get('#action-status').textContent, /Review the updated results/);

  cards[1].textarea.value = 'Fictional retest passed.';
  get('#download-handoff').click();
  assert.equal(download.mock.callCount(), 0);
  assert.equal(get('#release-progress').value, 3);
  get('#download-handoff').click();
  const report = await download.mock.calls[0].arguments[0].text();
  assert.match(report, /Fictional retest passed/);
  assert.doesNotMatch(report, /A viewer can see the assignment control/);
  get('#reset-release').click();
  assert.equal(get('#release-verdict').textContent, 'Blocked');
});

test('failed release downloads retain manual text and invalidate it on edits or restored values', async t => {
  const { get, cards } = await mountRelease(t);
  t.mock.method(URL, 'createObjectURL', () => { throw new Error('Download unavailable'); });
  assert.doesNotThrow(() => get('#download-handoff').click());
  assert.match(get('#action-status').textContent, /could not start.*copy/i);
  assert.equal(get('#report-copy').hidden, false);
  assert.equal(get('#report-copy').open, true);
  assert.equal(get('#report-content').value, buildHandoff(sampleRelease));
  cards[0].textarea.value = 'Updated evidence';
  cards[0].textarea.input();
  assert.equal(get('#report-content').value, '');
  assert.equal(get('#report-copy').hidden, true);
  get('#download-handoff').click();
  assert.match(get('#report-content').value, /Updated evidence/);
  cards[1].select.value = 'pass';
  get('#download-handoff').click();
  assert.match(get('#action-status').textContent, /Review the updated results/);
  assert.equal(get('#report-content').value, '');
  assert.equal(get('#report-copy').hidden, true);
  get('#download-handoff').click();
  get('#reset-release').click();
  assert.equal(get('#report-content').value, '');
});
