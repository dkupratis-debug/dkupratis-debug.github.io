import test from 'node:test';
import assert from 'node:assert/strict';
import { compareIds, parseIds, reportText, sample } from '../labs/ci-coverage/model.mjs';

test('the recorded runs lose exactly three checkout IDs', () => {
  const result = compareIds(sample.baseline, sample.candidate);
  assert.deepEqual([result.before, result.after, result.shared, result.added, result.missing],
    [12, 9, 9, 0, 3]);
  assert.deepEqual(result.rows.filter(row => row.state === 'missing').map(row => row.id), [
    'tests.test_checkout::test_checkout_completes_with_thank_you[chromium]',
    'tests.test_checkout::test_checkout_requires_first_name[chromium]',
    'tests.test_checkout::test_checkout_requires_postal_code[chromium]',
  ]);
});

test('simulation restores every ID', () => {
  const result = compareIds(sample.baseline, sample.baseline);
  assert.equal(result.shared, 12);
  assert.equal(result.missing, 0);
});

test('aligns by case-sensitive ID even when order and line endings change', () => {
  const result = compareIds('  A\r\n  \r\nB\rC', 'C\nB\na');
  assert.deepEqual(result.rows, [
    { id: 'A', state: 'missing' }, { id: 'B', state: 'shared' },
    { id: 'C', state: 'shared' }, { id: 'a', state: 'added' },
  ]);
  assert.equal(result.shared, 2);
  assert.equal(result.missing, 1);
  assert.equal(result.added, 1);
});

test('allows punctuation, Unicode and IDs that happen to match Object properties', () => {
  const result = compareIds('constructor\n__proto__\norder[月 1]', 'order[月 1]\nconstructor');
  assert.equal(result.missing, 1);
  assert.equal(result.shared, 2);
});

test('invalid lists identify the affected side and line where possible', () => {
  assert.throws(() => compareIds('  \n', 'a'), /baseline/);
  assert.throws(() => compareIds('a', '\r\n'), /candidate/);
  assert.throws(() => compareIds('x\n x ', 'a'), /Baseline repeats an ID on line 2/);
  assert.throws(() => compareIds('a', 'b\n\n b'), /Candidate repeats an ID on line 3/);
  for (const value of ['a\0b', 'foo\u202Ebar', 'a'.repeat(513)]) {
    assert.throws(() => parseIds(value, 'Baseline'), /Baseline line 1/);
  }
  assert.throws(() => parseIds('a'.repeat(120001), 'Baseline'), /120,000/);
  const maxList = Array.from({ length: 1000 }, (_, i) => String(i)).join('\n');
  assert.equal(parseIds(maxList, 'Baseline').size, 1000);
  assert.throws(() => parseIds(maxList + '\ntoo-many', 'Candidate'), /1,000/);
});

test('report includes source, scope, and every ID grouped by state', () => {
  const result = compareIds('a\nb', 'b\nc');
  const report = reportText(result, 'Simulation');
  assert.match(report, /Simulation\nCompared test IDs only/);
  assert.match(report, /Baseline: 2   Candidate: 2/);
  assert.match(report, /MISSING \(1\)\n  a\n\nADDED \(1\)\n  c\n\nSHARED \(1\)\n  b\n$/);
});

test('an unfinished or invalid comparison cannot export the previous test IDs', async t => {
  const controls = new Map();
  const element = () => ({
    append() {}, replaceChildren() {}, setAttribute() {}, focus() {}, remove() {}, click() {},
    addEventListener(type, handler) { this[type] = handler; },
  });
  function get(id) {
    if (!controls.has(id)) controls.set(id, element());
    return controls.get(id);
  }
  globalThis.document = { getElementById: get, createElement: element, createDocumentFragment: element, body: element() };
  t.after(() => { delete globalThis.document; });
  const download = t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  t.mock.method(globalThis, 'setTimeout', () => {});
  await import('../labs/ci-coverage/coverage.mjs');

  get('edit').click();
  assert.equal(get('download').disabled, true);
  get('baseline').value = 'fictional-a';
  get('candidate').value = '';
  get('compare').click();
  assert.match(get('error').textContent, /candidate/);
  assert.equal(get('download').disabled, true);
  get('candidate').value = 'fictional-b';
  get('compare').click();
  assert.equal(get('download').disabled, false);
  assert.equal(get('verdict').textContent, '1 check missing');
  assert.equal(get('baseline').value, '');
  assert.equal(get('candidate').value, '');
  get('edit').click();
  assert.equal(get('candidate').value, 'fictional-b');
  get('candidate').value = 'abandoned-edit';
  get('edit').click();
  assert.equal(get('candidate').value, '');
  get('download').click();
  const report = await download.mock.calls[0].arguments[0].text();
  assert.match(report, /fictional-b/);
  assert.doesNotMatch(report, /abandoned-edit|chromium/);
  get('edit').click();
  assert.equal(get('candidate').value, 'fictional-b');
});
