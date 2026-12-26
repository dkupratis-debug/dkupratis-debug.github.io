import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../main.js', import.meta.url), 'utf8');

function page({ readDenied = false, writeDenied = false, saved = null } = {}) {
  const attributes = new Map([['data-theme', saved || 'dark']]);
  const root = {
    style: {}, classList: { remove() {}, add() {} },
    setAttribute: (name, value) => attributes.set(name, value),
    getAttribute: name => attributes.get(name),
  };
  const toggle = { addEventListener(name, listener) { this[name] = listener; } };
  const scheme = { matches: false, addEventListener(name, listener) { this[name] = listener; } };
  const reduce = { matches: true, addEventListener() {} };
  const localStorage = {
    getItem() { if (readDenied) throw Error('read denied'); return saved; },
    setItem(_, value) { if (writeDenied) throw Error('write denied'); saved = value; },
  };
  runInNewContext(script, {
    localStorage,
    document: {
      documentElement: root, addEventListener() {}, querySelectorAll: () => [], querySelector: () => null,
      getElementById: id => id === 'theme-toggle' ? toggle : null,
    },
    window: { matchMedia: query => query.includes('color-scheme') ? scheme : reduce },
  });
  return {
    toggle,
    theme: () => attributes.get('data-theme'),
    saved: () => saved,
    system(light) { scheme.matches = light; scheme.change(); },
  };
}

for (const [readDenied, writeDenied] of [[true, true], [true, false], [false, true], [false, false]]) {
  test(`manual theme survives system changes (read denied: ${readDenied}, write denied: ${writeDenied})`, () => {
    const view = page({ readDenied, writeDenied });
    view.toggle.click();
    assert.equal(view.theme(), 'light');
    view.system(true);
    view.system(false);
    assert.equal(view.theme(), 'light');
    view.toggle.click();
    view.system(true);
    assert.equal(view.theme(), 'dark');
    assert.equal(view.saved(), writeDenied ? null : 'dark');
  });
}

test('system changes apply before a choice even when storage is unavailable', () => {
  const view = page({ readDenied: true, writeDenied: true });
  view.system(true);
  assert.equal(view.theme(), 'light');
  view.system(false);
  assert.equal(view.theme(), 'dark');
});

test('a saved choice stays preferred without another click', () => {
  const view = page({ saved: 'light' });
  view.system(false);
  assert.equal(view.theme(), 'light');
});
