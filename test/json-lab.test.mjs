import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../labs/json-echo/echo-lab.js', import.meta.url), 'utf8');
const examples = [
  ['false', {}], ['0', {}], ['null', {}], ['""', {}], ['[]', {}],
  ['{"ok":false}', { ok: false }],
];

// Each test starts with a fresh page. Only the operations used by the lab are needed.
function loadLab(clipboard, selection = null) {
  const controls = new Map();
  const requests = [];
  const element = (textContent = '') => ({
    textContent, dataset: {}, attributes: new Map(),
    addEventListener(type, listener) { this[type] = listener; },
    setAttribute(name, value) { this.attributes.set(name, String(value)); },
    removeAttribute(name) { this.attributes.delete(name); },
    set innerHTML(_) { assert.fail('Render user data as text'); },
    focus() {}, scrollIntoView() {},
  });
  const samples = examples.map(([body]) => element(body));
  function get(selector) {
    if (!controls.has(selector)) controls.set(selector, element());
    return controls.get(selector);
  }
  const input = get('#input');
  input.value = input.defaultValue = 'false';
  runInNewContext(script, {
    navigator: { clipboard },
    window: { innerHeight: 568, getSelection: () => selection },
    document: {
      createRange: () => ({ selectNodeContents(el) { this.text = el.textContent; } }),
      querySelector: get,
      querySelectorAll: selector => selector === '.samples button' ? samples : [],
    },
    fetch(...args) { requests.push(args); throw Error('Offline demo attempted a request'); },
  }, { filename: 'echo-lab.js' });
  function edit(body) {
    input.value = body;
    input.input();
  }
  const response = id => JSON.parse(get(id + ' pre').textContent);
  return { get, edit, response, samples, requests };
}

test('only top-level falsy samples lose their value under the old handler', () => {
  const { get, samples, response } = loadLab();
  for (const [index, sample] of samples.entries()) {
    sample.click();
    const value = JSON.parse(sample.textContent);
    assert.equal(get('#input').value, sample.textContent);
    assert.deepEqual(response('#old'), { received: examples[index][1] });
    assert.deepEqual(response('#now'), { received: value });
    assert.deepEqual(samples.filter(s => s.attributes.get('aria-pressed') === 'true'), [sample]);
  }
});

test('custom JSON is shown as text and nested values survive in both versions', () => {
  const { edit, response } = loadLab();
  const body = [{ trail: 'Animas', tag: '<b>Durango</b>', values: [false, null, 0, [], ''] }];
  edit(JSON.stringify(body));
  for (const id of ['#old', '#now']) assert.deepEqual(response(id), { received: body });
});

test('invalid or oversized input clears the previous test until a valid request returns', () => {
  const { get, edit, response } = loadLab();
  for (const bad of ['', '{', '1e400', '9007199254740992', '['.repeat(32) + ']'.repeat(32),
    JSON.stringify('a'.repeat(800))]) {
    edit('{"ok":false}');
    assert.match(get('#snippet').textContent, /def test_/);
    edit(bad);
    assert.equal(get('#input').attributes.get('aria-invalid'), 'true');
    assert.equal(get('#error').hidden, false);
    assert.equal(get('#responses').hidden, true);
    assert.equal(get('#run').disabled, true);
    assert.equal(get('#copy').disabled, true);
    assert.doesNotMatch(get('#snippet').textContent, /def test_/);
  }
  get('#reset').click();
  assert.equal(get('#error').hidden, true);
  assert.equal(get('#responses').hidden, false);
  assert.equal(get('#copy').disabled, false);
  assert.equal(get('#run').disabled, false);
  assert.deepEqual(response('#now'), { received: false });
});

test('generated pytest keeps original JSON and checks both status and typed content offline', async () => {
  const { get, edit, requests } = loadLab();
  for (const body of ['false', '0.0', '{\n  "quote": "Durango \\"train\\""\n}']) {
    edit(body);
    await get('#run').click();
    assert.equal(get('#python').open, true);
    const code = get('#snippet').textContent;
    assert.equal(JSON.parse(code.match(/^    body = (.+)$/m)[1]), body);
    assert.match(code, /client\.post\("\/api\/echo", data=body/);
    assert.match(code, /expected = \{"received": json\.loads\(body\)\}/);
    assert.match(code, /assert response\.status_code == 200/);
    assert.match(code, /assert json\.dumps\(response\.get_json\(\), sort_keys=True\) == json\.dumps\(\s*expected, sort_keys=True/);
  }
  assert.deepEqual(requests, []);
});

test('oversized pastes cannot turn a longer request into a different valid number', () => {
  const html = readFileSync(new URL('../labs/json-echo/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html.match(/<textarea[^>]*>/)[0], /\bmaxlength\b/i);
  const { edit, get, response } = loadLab();
  edit(' '.repeat(798) + '12');
  assert.deepEqual(response('#now'), { received: 12 });
  edit(' '.repeat(799) + '12');
  assert.match(get('#error').textContent, /800/);
  assert.equal(get('#run').disabled, true);
  assert.equal(get('#copy').disabled, true);
  assert.doesNotMatch(get('#snippet').textContent, /def test_/);
});

test('reject numeric changes before displaying a rounded or zero value', () => {
  const { edit, get, samples } = loadLab();
  for (const bad of ['1e-400', '-1e-400', '9007199254740991.1', '0.100000000000000001',
    '[1.2000000000000001]', '{"n":[0,{"a":1e-324}]}', '1.00000000000000001e+0']) {
    edit(bad);
    assert.match(get('#error').textContent, /number/i, bad);
    assert.equal(get('#responses').hidden, true);
    assert.equal(get('#copy').disabled, true);
    assert.equal(get('#run').disabled, true);
    assert.ok(samples.every(s => s.attributes.get('aria-pressed') === 'false'));
  }
});

test('a standalone float keeps its spelling, even for negative zero', () => {
  const { edit, get } = loadLab();
  for (const body of ['0.0', '-0.0', '1.200', '1.25e+2']) {
    edit(body);
    assert.equal(get('#now pre').textContent, '{\n  "received": ' + body + '\n}');
    if (Number(body) !== 0) assert.equal(get('#old pre').textContent, get('#now pre').textContent);
  }
});

test('nested numbers keep float type and negative zero in the displayed response', () => {
  const { edit, get } = loadLab();
  edit('[0.0,-0.0,1e0,{"amount":2.00,"plain":2}]');
  const expected = '{\n  "received": [\n    0.0,\n    -0.0,\n    1e0,\n    {\n      "amount": 2.00,\n      "plain": 2\n    }\n  ]\n}';
  assert.equal(get('#now pre').textContent, expected);
  assert.equal(get('#old pre').textContent, expected);
});

test('duplicate decoded keys show only their final value with its numeric type', () => {
  const { edit, get } = loadLab();
  edit('{"x":0.0,"x":1,"y":2,"\\u0079":-0.0}');
  assert.equal(get('#now pre').textContent, '{\n  "received": {\n    "x": 1,\n    "y": -0.0\n  }\n}');
});

test('numeric formatting cannot change marker-shaped strings, keys or prototype names', () => {
  const { edit, get, response } = loadLab();
  const body = '{"~json-echo-number-0":"\\u007ejson-echo-number-1","value":0.0,"__proto__":{"constructor":-0.0},"quoted":"a \\"1e0\\" b"}';
  edit(body);
  assert.deepEqual(response('#now'), { received: JSON.parse(body) });
  assert.match(get('#now pre').textContent, /"value": 0\.0/);
  assert.match(get('#now pre').textContent, /"constructor": -0\.0/);
  assert.match(get('#now pre').textContent, /"~json-echo-number-0": "~json-echo-number-1"/);
});

test('equivalent decimal spellings and number-like strings keep the exact test body', () => {
  const { edit, get, response } = loadLab();
  for (const body of ['-0.0', '0.0e-400', '5e-324', '1.2300', '-1.2300E+05',
    '9007199254740991', '90071992547409910e-1', '1.2e-7', '[10.0,0.0000001,1e0]',
    '{"9007199254740992":"1e400","route":"a \\"1e-400\\" b","a":0.10}',
    '"\\\\ 9007199254740991.1"', '"9\u20281e9999"']) {
    edit(body);
    assert.equal(get('#copy').disabled, false, body);
    assert.equal(JSON.parse(get('#snippet').textContent.match(/^    body = (.+)$/mu)[1]), body);
    assert.equal(JSON.stringify(response('#now')), JSON.stringify({ received: JSON.parse(body) }));
  }
});

test('invalid edits clear hidden results, then a preset recovers the comparison and test', () => {
  const { edit, get, samples, response } = loadLab();
  for (const invalid of ['\u00a0false', 'false\u2028', '{', ' '.repeat(800) + 'false']) {
    edit('{"prior":"old example"}');
    edit(invalid);
    assert.equal(get('#input').attributes.get('aria-invalid'), 'true');
    assert.ok(samples.every(s => s.attributes.get('aria-pressed') === 'false'));
    for (const selector of ['#old pre', '#now pre']) assert.equal(get(selector).textContent, '');
    samples[0].click();
    assert.deepEqual(response('#now'), { received: false });
    assert.equal(get('#copy').disabled, false);
    assert.equal(get('#error').hidden, true);
    assert.match(get('#snippet').textContent, /body = "false"/);
  }
  edit(' \t\r\n false \t\r\n');
  assert.equal(samples[0].attributes.get('aria-pressed'), 'true');
});

test('a late clipboard result cannot confirm a copy after reset or a new edit', async () => {
  let finish;
  const { edit, get } = loadLab({ writeText: () => new Promise(resolve => { finish = resolve; }) });
  const old = get('#copy').click();
  edit('0');
  get('#reset').click();
  finish();
  await old;
  assert.equal(get('#copied').textContent, '');
  const current = get('#copy').click();
  finish();
  await current;
  assert.equal(get('#copied').textContent, 'Test copied.');
  edit('{');
  assert.equal(get('#copied').textContent, '');
});

test('manual copy instructions match whether a test was actually selected', async () => {
  let selected = '';
  const selection = {
    removeAllRanges() { selected = ''; },
    addRange(range) { selected = range.text; },
    toString() { return selected.trimEnd(); },
  };
  const { get } = loadLab(undefined, selection);
  get('#run').click();
  await get('#copy').click();
  assert.equal(selected, get('#snippet').textContent);
  assert.match(get('#copied').textContent, /selected.*copy/i);
  const unavailable = loadLab().get;
  unavailable('#run').click();
  await unavailable('#copy').click();
  assert.match(unavailable('#copied').textContent, /^Select the test/);
});

test('closing the test before copy fails leaves the current selection alone', async () => {
  let fail;
  const { get } = loadLab({ writeText: () => new Promise((_, reject) => { fail = reject; }) });
  get('#run').click();
  const pending = get('#copy').click();
  get('#python').open = false;
  fail(new Error('Clipboard permission unavailable'));
  await pending;
  assert.equal(get('#copied').textContent, '');
});

test('the static example has real output and the same test as the interactive default', () => {
  const html = readFileSync(new URL('../labs/json-echo/index.html', import.meta.url), 'utf8');
  const { get } = loadLab();
  const fallback = html.match(/<section id="worked-example"[^>]*>([\s\S]*?)<\/section>/)?.[1];
  assert.match(fallback, /"received": \{\}/);
  assert.match(fallback, /"received": false/);
  assert.match(html, /id="interactive" hidden/);
  assert.match(html, /id="copy" hidden/);
  assert.equal(html.match(/<pre id="snippet"[^>]*>([\s\S]*?)<\/pre>/)[1], get('#snippet').textContent);
  assert.equal(get('#interactive').hidden, false);
  assert.equal(get('#copy').hidden, false);
  assert.equal(get('#worked-example').hidden, true);
  assert.equal(get('#mode').textContent, 'Browser simulation');
});

test('PowerShell instructions reveal clipped steps without moving a fully visible panel', () => {
  const { get, requests } = loadLab();
  const panel = get('#powershell');
  const scrolls = [];
  panel.scrollIntoView = ({ block }) => scrolls.push(block);
  panel.open = true;
  for (const [top, bottom] of [[20, 495], [-60, 800], [600, 900], [456, 864]]) {
    panel.getBoundingClientRect = () => ({ top, bottom });
    panel.toggle();
  }
  panel.open = false;
  panel.toggle();
  assert.deepEqual(scrolls, ['start']);
  assert.deepEqual(requests, []);
});

test('a silent field change requires reviewing the refreshed test before copying it', async () => {
  const writes = [];
  const { get, edit, requests } = loadLab({ writeText: text => writes.push(text) });
  edit('{"example":"previous"}');
  get('#run').click();
  get('#input').value = 'false'; // Field restoration can occur without an input event.
  await get('#copy').click();
  assert.equal(writes.length, 0);
  assert.match(get('#copied').textContent, /review/i);
  assert.match(get('#snippet').textContent, /body = "false"/);
  assert.doesNotMatch(get('#snippet').textContent, /previous/);
  await get('#copy').click();
  assert.deepEqual(writes, [get('#snippet').textContent]);
  get('#input').value = '{';
  await get('#copy').click();
  assert.equal(writes.length, 1);
  assert.equal(get('#copy').disabled, true);
  assert.equal(get('#error').hidden, false);
  assert.equal(get('#responses').hidden, true);
  assert.doesNotMatch(get('#snippet').textContent, /def test_/);
  assert.deepEqual(requests, []);
});

test('silent changes during copying cannot confirm or select the previous request', async () => {
  for (const success of [true, false]) {
    let finish;
    let selected = false;
    const { get } = loadLab({
      writeText: () => new Promise((resolve, reject) => { finish = success ? resolve : reject; }),
    }, { removeAllRanges() {}, addRange() { selected = true; } });
    get('#run').click();
    const started = get('#copy').click();
    get('#input').value = '0';
    finish();
    await started;
    assert.equal(selected, false);
    assert.doesNotMatch(get('#copied').textContent, /Test copied\./);
    assert.match(get('#snippet').textContent, /body = "0"/);
    assert.match(get('#copied').textContent, /review/i);
  }
});

test('the request has a local-only sample reminder and a clipboard warning', () => {
  const html = readFileSync(new URL('../labs/json-echo/index.html', import.meta.url), 'utf8');
  const field = html.match(/<textarea id="input"[^>]+>/)[0];
  for (const attribute of ['spellcheck="false"', 'autocomplete="off"', 'aria-describedby="hint error"']) {
    assert.ok(field.includes(attribute));
  }
  const help = html.match(/<p id="hint">([\s\S]+?)<\/p>/)[1];
  assert.match(help, /sample|fictional/i);
  assert.match(help, /800 characters/);
  assert.match(help, /copied test includes your JSON/i);
  assert.match(html, /id="copy"[^>]*aria-describedby="hint"/);
});
