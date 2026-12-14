import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { cases, compare } from '../labs/recovery-review/model.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const report = key => JSON.parse(read('assets/examples/' + cases[key].repo + '.json'));

test('file differences reproduce Restore Drill output', () => {
  const { before, after, count, entries } = compare('files');
  const paths = label => entries.filter(e => e.status === label).map(e => e.name);
  assert.deepEqual([before, after, count], [3, 3, 3]);
  assert.deepEqual({
    changed: paths('Changed'), unexpected: paths('Unexpected'),
    missing: paths('Missing'), status: count ? 'different' : 'match',
  }, report('files'));
});

test('changing roles removes one approved grant and adds a different one', () => {
  const { before, after, count, entries } = compare('access');
  const changed = entries.filter(e => e.before !== e.current);
  const grants = attr => changed.filter(e => e[attr] !== null)
    .map(e => ({ principal: e.name, scope: e.scope, role: e[attr] }));
  const added = grants('current');
  assert.deepEqual([before, after, count, changed.length], [3, 3, 4, 3]);
  assert.deepEqual({
    unapproved_privileged_grants: added.filter(g => g.role === 'owner'),
    other_unapproved_grants: added.filter(g => g.role !== 'owner'),
    missing_approved_grants: grants('before'),
  }, report('access'));
  assert.equal(compare('access', new Set([0])).count, 2);
});

for (const key of ['files', 'access']) {
  test(key + ' handles every correction combination, including undo and reset', () => {
    const original = compare(key);
    for (let bits = 0; bits < 8; ++bits) {
      const changes = new Set([0, 1, 2].filter(i => bits & (1 << i)));
      const result = compare(key, changes);
      assert.equal(result.count, original.count - changes.size -
        Number(key === 'access' && changes.has(0)));
      assert.equal(result.after, 3 + Number(changes.has(1)) - Number(changes.has(2)));
      assert.equal(result.before, 3);
      assert.equal(result.entries[3].status, 'Match');
      assert.equal(result.entries[2].status, changes.has(2) ? 'Removed' : 'Unexpected');
      assert.equal(result.count === 0, bits === 7);
      changes.clear();
      assert.deepEqual(compare(key, changes), original);
    }
  });
}

test('investigations are linked from the portfolio and use local samples only', () => {
  const home = read('index.html');
  const js = read('labs/recovery-review/review.mjs');
  const lab = read('labs/recovery-review/index.html');
  assert.match(home, /labs\/recovery-review\//);
  for (const { repo } of Object.values(cases)) {
    assert.ok(home.includes('https://github.com/dkupratis-debug/' + repo));
    assert.ok(lab.includes('/assets/examples/' + repo + '.json'));
  }
  assert.match(lab, /aria-live="polite"/);
  assert.match(lab, /href="https:\/\/github\.com\/dkupratis-debug"/);
  assert.doesNotMatch(js, /(?:innerHTML|insertAdjacentHTML|fetch\(|localStorage|sessionStorage|document\.cookie)/);
});
