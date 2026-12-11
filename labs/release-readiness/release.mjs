import { buildHandoff, checkState, evaluateRelease, sampleRelease, stateLabels, verdictLabels } from './model.mjs';

const release = structuredClone(sampleRelease);
const gateList = document.querySelector('#gate-list');
const template = document.querySelector('#gate-template');
const signal = document.querySelector('#release-signal');
const verdict = document.querySelector('#release-verdict');
const progress = document.querySelector('#release-progress');
const progressText = document.querySelector('#release-progress-text');
const summary = document.querySelector('#release-summary');
const actionStatus = document.querySelector('#action-status');

const gates = release.checks.map(check => {
  const fragment = template.content.cloneNode(true);
  const card = fragment.querySelector('article');
  const heading = fragment.querySelector('[data-gate-title]');
  const meta = fragment.querySelector('[data-gate-meta]');
  const status = fragment.querySelector('[data-gate-state]');
  const select = fragment.querySelector('select');
  const note = fragment.querySelector('textarea');
  const notesByResult = new Map();
  const selectLabel = fragment.querySelector('[data-result-label]');
  const noteLabel = fragment.querySelector('[data-evidence-label]');
  heading.id = `${check.id}-title`;
  heading.textContent = check.title;
  meta.textContent = `${check.required ? 'Required' : 'Advisory'} · ${check.owner}`;
  selectLabel.id = `${check.id}-result-label`;
  noteLabel.id = `${check.id}-evidence-label`;
  select.setAttribute('aria-labelledby', `${heading.id} ${selectLabel.id}`);
  note.setAttribute('aria-labelledby', `${heading.id} ${noteLabel.id}`);

  let marker;
  if (check.required) {
    marker = document.createElement('li');
    marker.textContent = check.title;
    signal.append(marker);
  }

  select.addEventListener('change', () => {
    check.status = select.value;
    check.evidence = notesByResult.get(check.status) ?? '';
    note.value = check.evidence;
    actionStatus.textContent = '';
    render();
  });
  note.addEventListener('input', () => {
    check.evidence = note.value;
    notesByResult.set(check.status, check.evidence);
    actionStatus.textContent = '';
    render();
  });
  gateList.append(fragment);

  return { check, card, select, note, marker, status, notesByResult };
});

function resetInputs() {
  for (const [index, gate] of gates.entries()) {
    const original = sampleRelease.checks[index];
    gate.check.status = original.status;
    gate.check.evidence = original.evidence;
    gate.notesByResult.clear();
    gate.notesByResult.set(original.status, original.evidence);
    gate.select.value = original.status;
    gate.note.value = original.evidence;
  }
}

function render() {
  for (const { check, card, marker, status } of gates) {
    const state = checkState(check);
    if (card.dataset.state === state) continue;
    card.dataset.state = state;
    status.textContent = stateLabels[state];
    if (marker) marker.dataset.state = state;
  }

  const result = evaluateRelease(release.checks);
  if (verdict.dataset.verdict !== result.verdict) {
    verdict.dataset.verdict = result.verdict;
    verdict.textContent = verdictLabels[result.verdict];
  }
  progress.max = result.total || 1;
  progress.value = result.cleared;
  const clearedText = `${result.cleared} of ${result.total} required gates cleared`;
  if (progressText.textContent !== clearedText) progressText.textContent = clearedText;

  const resultText = {
    blocked: result.blocked === 1 ? '1 required gate is blocked.' : `${result.blocked} required gates are blocked.`,
    waiting: 'Required gates still need a passing result and evidence.',
    ready: 'All required gates cleared. Ready for handoff.',
  }[result.verdict];
  const advisoryText = result.optionalOpen === 1 ? '1 advisory check remains open.' : `${result.optionalOpen} advisory checks remain open.`;
  const message = result.optionalOpen ? `${resultText} ${advisoryText}` : resultText;
  if (summary.textContent !== message) summary.textContent = message;
}

document.querySelector('#reset-release').addEventListener('click', () => {
  resetInputs();
  render();
  actionStatus.textContent = 'Sample restored.';
});

document.querySelector('#download-handoff').addEventListener('click', () => {
  const markdown = buildHandoff(release);
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'release-readiness-handoff.md';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  actionStatus.textContent = 'Markdown handoff prepared.';
});

resetInputs();
render();
