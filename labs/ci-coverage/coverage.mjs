import { compareIds, reportText, sample } from './model.mjs';

const byId = id => document.getElementById(id);
const labels = { missing: '− Missing', added: '+ Added', shared: '= Shared' };
const origins = {
  sample: 'Recorded Chromium runs',
  restored: 'Simulation · checkout included',
  custom: 'Your test lists',
};
const notes = {
  sample: 'The candidate has no results for the missing checks. Review the suite filter before relying on this run.',
  restored: 'This simulation adds the three checkout IDs back to the list. No tests were executed.',
  custom: 'This comparison checks ID membership only. Matching lists tell you nothing about pass rates or code coverage.',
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

function renderTracks(rows) {
  // Match columns by ID. Large lists keep a compact overview and a complete list below.
  const preview = rows.slice(0, 32);
  for (const [track, absent] of [['baseline-track', 'added'], ['candidate-track', 'missing']]) {
    byId(track).replaceChildren(...preview.map(({ state }) => {
      const cell = document.createElement('span');
      cell.className = state === absent ? 'gap' : state;
      return cell;
    }));
  }
  const label = rows.length > preview.length ? 'First 32 IDs shown. ' : '';
  byId('key').textContent = label + 'Each column is one test. Dashed slots mark absent IDs.';
}

function setEditing(editing) {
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
  current = { origin, baseline, candidate, result };
  const { before, after, rows, missing, added, shared } = result;
  byId('origin').textContent = origins[origin];
  byId('verdict').textContent = missing
    ? `${missing} ${missing === 1 ? 'check' : 'checks'} missing`
    : 'No checks missing';
  byId('counts').textContent = `${shared} shared · ${added} added · ${missing} missing`;
  byId('selection-note').textContent = notes[origin];
  byId('before').textContent = origin === 'sample' ? `${before} passed` : `${before} IDs`;
  byId('after').textContent = origin === 'sample' ? `${after} passed` : `${after} IDs`;
  byId('simulate').hidden = origin === 'custom';
  byId('simulate').textContent = origin === 'restored' ? 'Show recorded runs' : 'What if checkout ran too?';
  byId('shared').checked = false;
  byId('shared').disabled = shared === 0;
  renderTracks(rows);
  renderRows();
  setEditing(false);
}

byId('shared').addEventListener('change', renderRows);
byId('simulate').addEventListener('click', () => {
  if (current.origin === 'sample') {
    show('restored', { baseline: sample.baseline, candidate: sample.baseline });
  } else {
    show('sample', sample);
  }
  byId('notice').textContent = `${origins[current.origin]}. ${byId('verdict').textContent}.`;
});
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
  const report = reportText(current.result, origins[current.origin]);
  const url = URL.createObjectURL(new Blob([report], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ci-coverage-diff.txt';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  byId('notice').textContent = 'Report prepared with all test IDs.';
});

show('sample', sample);
byId('edit-actions').hidden = false;
