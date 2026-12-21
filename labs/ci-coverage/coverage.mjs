import { compareIds, reportText, sample } from './model.mjs';
import { requestDownload } from '../download.mjs';

const byId = id => document.getElementById(id);
const labels = { missing: '− Missing', added: '+ Added', shared: '= Shared' };
const origins = {
  sample: 'Recorded Chromium runs',
  restored: 'Simulation · checkout included',
  swap: 'Simulation · new cart tests',
  custom: 'Your test lists',
};
const notes = {
  sample: 'The second run has no checkout results. Check the suite filter before relying on this build.',
  restored: 'All three checkout IDs are back. Both lists now cover the same tests. No tests were executed.',
  swap: 'Three fictional cart tests bring the total back to 12. Order completion, first name and postal code still have no results. No tests were executed.',
  custom: 'This comparison checks ID membership only. Matching lists tell you nothing about pass rates or code coverage.',
};
// Only the demo uses these illustrative IDs. The saved runs stay unchanged.
const scenarios = {
  sample,
  restored: { baseline: sample.baseline, candidate: sample.baseline },
  swap: {
    baseline: sample.baseline,
    candidate: [
      sample.candidate,
      'demo.cart::test_empty_cart[chromium]',
      'demo.cart::test_cart_subtotal[chromium]',
      'demo.cart::test_cart_survives_reload[chromium]',
    ].join('\n'),
  },
};
let current;

function renderRows() {
  const rows = document.createDocumentFragment();
  for (const state of ['missing', 'added', 'shared']) {
    if (state === 'shared' && !byId('shared').checked) continue;
    for (const row of current.result.rows) {
      if (row.state !== state) continue;
      const item = document.createElement('li');
      item.className = state;
      const label = document.createElement('span');
      label.textContent = labels[state];
      const id = document.createElement('code');
      id.textContent = row.id;
      item.append(label, id);
      rows.append(item);
    }
  }
  byId('no-changes').hidden = rows.childElementCount !== 0;
  byId('ids').replaceChildren(rows);
}

function renderTracks(rows, previous) {
  // Match columns by ID. Large lists keep a compact overview and a complete list below.
  const preview = rows.slice(0, 32);
  for (const [track, absent] of [['baseline-track', 'added'], ['candidate-track', 'missing']]) {
    byId(track).replaceChildren(...preview.map(({ id, state }) => {
      const cell = document.createElement('span');
      cell.className = state === absent ? 'gap' : state;
      if (previous?.get(id) === state) cell.className += ' steady';
      return cell;
    }));
  }
  const label = rows.length > preview.length ? 'First 32 IDs shown. ' : '';
  byId('key').textContent = label + 'One test per column. Dashed slots mark absent IDs.';
}

function setEditing(editing) {
  byId('report-copy').hidden = true;
  byId('report-copy').open = false;
  byId('report-content').value = '';
  byId('notice').textContent = '';
  byId('error').textContent = '';
  byId('editor').hidden = !editing;
  byId('comparison').hidden = editing;
  byId('download').disabled = editing;
  byId('edit').setAttribute('aria-expanded', String(editing));
  byId('edit').textContent = editing ? 'Cancel editing' : 'Compare your own lists';
  if (editing) {
    byId('baseline').value = current.baseline;
    byId('candidate').value = current.candidate;
    byId('baseline').focus();
  } else {
    byId('baseline').value = byId('candidate').value = '';
  }
}

function show(origin, { baseline, candidate }, result = compareIds(baseline, candidate)) {
  const previous = current && current.origin !== 'custom' && origin !== 'custom'
    ? new Map(current.result.rows.map(row => [row.id, row.state])) : null;
  current = { origin, baseline, candidate, result };
  const { before, after, rows, missing, added, shared } = result;
  byId('origin').textContent = origins[origin];
  byId('verdict').textContent = missing
    ? `${missing} ${missing === 1 ? 'check' : 'checks'} missing`
    : 'No checks missing';
  byId('counts').textContent = `${shared} shared · ${added} added · ${missing} missing`;
  byId('selection-note').textContent = notes[origin];
  const total = count => origin === 'sample' ? `${count} passed` : `${count} ${count === 1 ? 'ID' : 'IDs'}`;
  byId('before').textContent = total(before);
  byId('after').textContent = total(after);
  byId('scenarios').hidden = origin === 'custom';
  byId('swap').textContent = origin === 'swap' ? 'Show recorded runs' : 'Try 3 new cart tests';
  byId('simulate').textContent = origin === 'restored' ? 'Show recorded runs' : 'What if checkout ran too?';
  byId('shared').checked = false;
  byId('shared').disabled = shared === 0;
  renderTracks(rows, previous);
  renderRows();
  setEditing(false);
}

byId('shared').addEventListener('change', renderRows);
for (const [id, scenario] of [['simulate', 'restored'], ['swap', 'swap']]) {
  byId(id).addEventListener('click', () => {
    const next = current.origin === scenario ? 'sample' : scenario;
    show(next, scenarios[next]);
    byId('notice').textContent = `${origins[next]}. ${byId('after').textContent} in the candidate. ${byId('counts').textContent}.`;
  });
}
byId('edit').addEventListener('click', () => setEditing(byId('editor').hidden));
byId('reset').addEventListener('click', () => {
  show('sample', sample);
  byId('notice').textContent = 'Recorded runs restored.';
});
byId('compare').addEventListener('click', () => {
  const baseline = byId('baseline').value;
  const candidate = byId('candidate').value;
  let result;
  try {
    result = compareIds(baseline, candidate);
  } catch (error) {
    byId('error').textContent = error.message;
    return;
  }
  show('custom', { baseline, candidate }, result);
  byId('verdict').focus();
});
byId('download').addEventListener('click', () => {
  if (byId('download').disabled) return;
  const report = reportText(current.result, origins[current.origin]);
  byId('report-content').value = report;
  byId('report-copy').hidden = false;
  const requested = requestDownload(report, 'ci-coverage-diff.txt');
  byId('report-copy').open = !requested;
  byId('notice').textContent = requested
    ? 'Download requested with all test IDs. You can also copy the report below.'
    : 'Download could not start. You can copy the full report below.';
});

show('sample', sample);
byId('edit-actions').hidden = false;
