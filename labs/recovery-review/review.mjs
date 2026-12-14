import { cases, compare } from './model.mjs';

const el = id => document.getElementById(id);
const states = { files: new Set(), access: new Set() };
const write = (id, text) => { el(id).textContent = text; };
let key;

function render(focusIndex) {
  const spec = cases[key];
  const state = states[key];
  const result = compare(key, state);
  const next = key === 'access' ? 'files' : 'access';
  for (const id of Object.keys(cases)) {
    if (id === key) el(id + '-link').setAttribute('aria-current', 'page');
    else el(id + '-link').removeAttribute('aria-current');
  }
  write('mode', (state.size ? 'Simulation' : 'Original example') + ' · ' + spec.project);
  write('verdict', result.count === 0 ? 'Baseline matched' :
    result.count + (key === 'files' ? ' file' : ' grant') +
    (result.count === 1 ? ' difference' : ' differences'));
  el('verdict').classList.toggle('match', result.count === 0);
  write('advice', result.advice);
  write('before', result.before);
  write('after', result.after);
  write('before-title', spec.before);
  write('after-title', spec.after);
  write('what', spec.item);
  write('tool', spec.project + ' · Python');
  write('method', spec.method);
  el('source').href = 'https://github.com/dkupratis-debug/' + spec.repo;
  el('report').href = '/assets/examples/' + spec.repo + '.json';
  el('next').href = '#' + next;
  write('next', 'Try ' + cases[next].project + ' →');
  const rows = result.entries.map((row, i) => {
    const tr = document.createElement('tr');
    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = row.name;
    if (row.scope) {
      const small = document.createElement('small');
      small.textContent = row.scope;
      name.append(small);
    }
    tr.append(name);
    const add = (text, title) => {
      const cell = tr.insertCell();
      cell.dataset.title = title;
      cell.textContent = text ?? 'Absent';
      return cell;
    };
    add(row.before, 'Baseline');
    add(row.current, 'Current');
    const status = add(row.status, 'Review');
    status.className = row.before === row.current ? 'match' : 'attention';
    const action = add('', 'Simulation');
    if (row.before !== row.initial) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = state.has(i) ? 'Undo' : 'Use baseline';
      button.setAttribute('aria-label', button.textContent + ' for ' + row.name);
      button.addEventListener('click', () => {
        if (state.has(i)) state.delete(i);
        else state.add(i);
        render(i);
      });
      action.append(button);
    } else action.textContent = 'No change';
    return tr;
  });
  el('rows').replaceChildren(...rows);
  el('work').hidden = false;
  if (focusIndex !== undefined) rows[focusIndex].querySelector('button').focus({ preventScroll: true });
}

function route(event) {
  key = location.hash === '#access' ? 'access' : 'files';
  render();
  if (event) {
    el(key + '-link').focus({ preventScroll: true });
    el(key + '-link').scrollIntoView({ block: 'nearest' });
  }
}
el('reset').addEventListener('click', () => { states[key].clear(); render(); });
window.addEventListener('hashchange', route);
route();
