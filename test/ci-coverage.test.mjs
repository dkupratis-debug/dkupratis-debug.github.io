import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('the decorative railway has a stationary default and finite optional motion', () => {
  const source = name => readFileSync(new URL('../labs/ci-coverage/' + name, import.meta.url), 'utf8');
  const art = source('index.html').match(/<svg class="railway"[\s\S]*?<\/svg>/)[0];
  assert.match(art, /aria-hidden="true" focusable="false"/);
  assert.doesNotMatch(art, /<(?:animate|script|image|foreignObject)|\shref=/i);
  const css = source('coverage.css');
  const motion = css.match(/@media [^{]*\(prefers-reduced-motion: no-preference\) \{\n  \.local-train[\s\S]*?\n\}/)[0];
  assert.match(motion, /animation: pull-in 4\.5s ease-out both/);
  assert.match(motion, /animation: drift 1\.45s ease-in-out 3/);
  assert.doesNotMatch(css.replace(motion, ''), /animation:[^;]*(?:pull-in|drift|infinite)/);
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

async function mountLab(t) {
  const controls = new Map();
  const element = () => ({
    children: [],
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = items; },
    get childElementCount() { return this.children.length; },
    setAttribute() {}, focus() {}, remove() {}, click() {},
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
  await import(`../labs/ci-coverage/coverage.mjs?case=${encodeURIComponent(t.name)}`);
  return { get, download };
}

test('failed downloads preserve a complete manual report and clear it when the comparison changes', async t => {
  const { get } = await mountLab(t);
  t.mock.method(URL, 'createObjectURL', () => { throw new Error('Download unavailable'); });
  assert.doesNotThrow(() => get('download').click());
  assert.match(get('notice').textContent, /could not start.*copy/i);
  assert.equal(get('report-copy').hidden, false);
  assert.equal(get('report-copy').open, true);
  assert.equal(get('report-content').value, reportText(compareIds(sample.baseline, sample.candidate), 'Recorded Chromium runs'));
  get('swap').click();
  assert.equal(get('report-copy').hidden, true);
  assert.equal(get('report-content').value, '');
  get('download').click();
  assert.match(get('report-content').value, /Simulation/);
  get('edit').click();
  assert.equal(get('report-copy').hidden, true);
  assert.equal(get('report-content').value, '');
  get('download').click();
  assert.equal(get('report-content').value, '');
});

test('an unfinished or invalid comparison cannot export the previous test IDs', async t => {
  const { get, download } = await mountLab(t);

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

test('equal totals retain the exact missing IDs, paired gaps and simulated report', async t => {
  const { get, download } = await mountLab(t);
  const expected = compareIds(sample.baseline, sample.candidate).rows
    .filter(row => row.state === 'missing').map(row => row.id);
  get('swap').click();
  assert.match(get('origin').textContent, /^Simulation/);
  assert.match(get('selection-note').textContent, /fictional cart tests/);
  assert.deepEqual(['before', 'after'].map(id => get(id).textContent), ['12 IDs', '12 IDs']);
  assert.equal(get('counts').textContent, '9 shared · 3 added · 3 missing');
  assert.match(get('notice').textContent, /Simulation.*3 added.*3 missing/);
  const states = id => get(id).children.map(cell => cell.className.split(' ')[0]);
  const baseline = states('baseline-track');
  const candidate = states('candidate-track');
  assert.equal(baseline.length, 15);
  assert.equal(candidate.length, 15);
  const pairs = baseline.map((a, i) => a + '/' + candidate[i]);
  assert.equal(pairs.filter(pair => pair === 'missing/gap').length, 3);
  assert.equal(pairs.filter(pair => pair === 'gap/added').length, 3);
  assert.equal(pairs.filter(pair => pair === 'shared/shared').length, 9);
  const rows = get('ids').children[0].children;
  assert.deepEqual(rows.slice(0, 3).map(row => row.children[1].textContent), expected);
  get('download').click();
  const report = await download.mock.calls[0].arguments[0].text();
  assert.match(report, /Simulation · new cart tests/);
  assert.match(report, /Baseline: 12   Candidate: 12/);
  assert.ok(report.includes('MISSING (3)\n  ' + expected.join('\n  ')));
  assert.equal(report.match(/demo\.cart::/g).length, 3);
  assert.doesNotMatch(report, /passed|Recorded Chromium/);
});

test('both paths back to twelve toggle independently and never leak into a custom comparison', async t => {
  const { get } = await mountLab(t);
  get('swap').click();
  get('simulate').click();
  assert.equal(get('counts').textContent, '12 shared · 0 added · 0 missing');
  assert.equal(get('no-changes').hidden, false);
  get('swap').click();
  assert.equal(get('verdict').textContent, '3 checks missing');
  get('edit').click();
  assert.match(get('candidate').value, /demo\.cart::/);
  get('edit').click();
  assert.match(get('origin').textContent, /cart/);
  get('swap').click();
  assert.equal(get('after').textContent, '9 passed');
  get('edit').click();
  assert.equal(get('candidate').value, sample.candidate);
  get('candidate').value = 'custom';
  get('compare').click();
  assert.equal(get('scenarios').hidden, true);
  assert.equal(get('after').textContent, '1 ID');
  get('reset').click();
  assert.equal(get('scenarios').hidden, false);
  assert.equal(get('after').textContent, '9 passed');
});
