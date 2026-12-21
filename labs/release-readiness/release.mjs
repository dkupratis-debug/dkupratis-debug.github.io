import {
  buildHandoff, checkState, evaluateRelease, invoiceExportRelease,
  invoiceRetestEvidence, sampleRelease, stateLabels, verdictLabels,
} from './model.mjs';
import { requestDownload } from '../download.mjs';

const guided = new URLSearchParams(window.location.search).get('scenario') === 'invoice-export';
const initialRelease = guided ? invoiceExportRelease : sampleRelease;
const release = structuredClone(initialRelease);
const gateList = document.querySelector('#gate-list');
const template = document.querySelector('#gate-template');
const signal = document.querySelector('#release-signal');
const verdict = document.querySelector('#release-verdict');
const progress = document.querySelector('#release-progress');
const progressText = document.querySelector('#release-progress-text');
const summary = document.querySelector('#release-summary');
const actionStatus = document.querySelector('#action-status');

if (guided) {
  document.querySelector('#release-intro').textContent = 'Review a fictional invoice export patch, record the staging evidence, and export the verdict for the team.';
  document.querySelector('#invoice-export-stage').hidden = false;
  document.querySelector('#invoice-retest').hidden = false;
  document.querySelector('#release-name').textContent = release.name;
}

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

function setGateResult(gate, status, evidence) {
  gate.check.status = status;
  gate.check.evidence = evidence;
  gate.notesByResult.set(status, evidence);
  gate.select.value = status;
  gate.note.value = evidence;
}

function resetInputs() {
  for (const [index, gate] of gates.entries()) {
    const original = initialRelease.checks[index];
    gate.notesByResult.clear();
    setGateResult(gate, original.status, original.evidence);
  }
}

function render() {
  document.querySelector('#report-copy').hidden = true;
  document.querySelector('#report-copy').open = false;
  document.querySelector('#report-content').value = '';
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

document.querySelector('#load-retest').addEventListener('click', () => {
  if (!guided) return;
  actionStatus.textContent = '';
  for (const gate of gates) {
    const evidence = invoiceRetestEvidence(gate.check);
    if (evidence) setGateResult(gate, 'pass', evidence);
  }
  render();
});

document.querySelector('#download-handoff').addEventListener('click', () => {
  // A browser may restore form controls without dispatching input or change.
  // Never attach evidence to a different result without a review.
  let changed = false;
  for (const gate of gates) {
    const status = gate.select.value;
    if (status !== gate.check.status) {
      setGateResult(gate, status, gate.notesByResult.get(status) ?? '');
      changed = true;
    } else if (gate.note.value !== gate.check.evidence) {
      setGateResult(gate, status, gate.note.value);
      changed = true;
    }
  }
  if (changed) {
    render();
    actionStatus.textContent = 'The form changed. Review the updated results and evidence, then download again.';
    return;
  }
  const markdown = buildHandoff(release);
  document.querySelector('#report-content').value = markdown;
  document.querySelector('#report-copy').hidden = false;
  const requested = requestDownload(markdown, 'release-readiness-handoff.md', 'text/markdown;charset=utf-8');
  document.querySelector('#report-copy').open = !requested;
  actionStatus.textContent = requested
    ? 'Download requested. You can also copy the handoff below.'
    : 'Download could not start. You can copy the handoff below.';
});

resetInputs();
render();
