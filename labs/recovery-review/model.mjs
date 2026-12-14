// These small fixtures mirror the examples in the two Python projects.
// The browser simulates edits. The Python tool computes actual file hashes.
export const cases = {
  files: {
    project: 'Restore Drill', repo: 'restore-drill', item: 'Relative path',
    before: 'Original files', after: 'Restored files',
    method: 'The Python CLI compares SHA-256 hashes. This view shows readable sample values. Matching files alone cannot confirm that the application will start.',
    entries: [
      ['config/service.conf', 'read_only=true', 'read_only=false'],
      ['config/retention.conf', '30 days', null],
      ['notes/extra.txt', null, 'Added note'],
      ['reports/summary.txt', 'Same contents', 'Same contents'],
    ],
  },
  access: {
    project: 'Access Review Diff', repo: 'access-review-diff', item: 'Principal / scope',
    before: 'Approved grants', after: 'Current grants',
    method: 'The Python CLI compares principal, scope and role. A switch from maintainer to owner counts as a missing maintainer grant and a new owner grant. Confirm changes with the resource owner.',
    entries: [
      ['builder-01', 'maintainer', 'owner', 'staging/payments'],
      ['operator-01', 'reader', null, 'staging/payments'],
      ['triager-01', null, 'viewer', 'staging/support'],
      ['analyst-01', 'reader', 'reader', 'staging/reports'],
    ],
  },
};

export function compare(key, corrections = new Set()) {
  const entries = cases[key].entries.map(([name, before, initial, scope], i) => {
    const current = corrections.has(i) ? before : initial;
    const status = before === current ? (current === null ? 'Removed' : 'Match')
      : before === null ? 'Unexpected' : current === null ? 'Missing'
      : key === 'access' ? 'Role changed' : 'Changed';
    return { name, before, initial, current, scope, status };
  });
  const changes = entries.filter(row => row.before !== row.current);
  const count = changes.reduce((n, row) =>
    n + (key === 'access' && row.before !== null && row.current !== null ? 2 : 1), 0);
  const first = changes[0];
  let advice = key === 'files' ? 'All sample files now match the baseline.' : 'All sample grants match the approved list.';
  if (first) {
    if (key === 'access' && first.current === 'owner') advice = 'Review owner access first. Replacing maintainer with owner removes one grant and adds another.';
    else if (key === 'files' && first.status === 'Changed') advice = 'Start with service.conf. The restored setting allows writes.';
    else advice = 'Check the ' + first.status.toLowerCase() + ' entry for ' + first.name + '.';
  }
  return {
    entries, count, advice,
    before: entries.filter(e => e.before !== null).length,
    after: entries.filter(e => e.current !== null).length,
  };
}
