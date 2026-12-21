import assert from 'node:assert/strict';
import test from 'node:test';
import { requestDownload } from '../labs/download.mjs';

function browser(t, failure) {
  const blobs = [], revoked = [], timers = [];
  const calls = { created: 0, appended: 0, clicked: 0, removed: 0 };
  const fail = stage => {
    if (failure === stage) throw new DOMException('Download unavailable', 'NotAllowedError');
  };
  const link = {
    click() { fail('click'); calls.clicked++; },
    remove() { calls.removed++; },
  };
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'a');
      fail('createElement');
      calls.created++;
      return link;
    },
    body: {
      append(node) {
        assert.equal(node, link);
        fail('append');
        calls.appended++;
      },
    },
  };
  t.after(() => {
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else delete globalThis.document;
  });
  const NativeBlob = Blob;
  t.mock.method(globalThis, 'Blob', function (parts, options) {
    fail('Blob');
    return new NativeBlob(parts, options);
  });
  t.mock.method(URL, 'createObjectURL', blob => {
    fail('createObjectURL');
    blobs.push(blob);
    return 'blob:local/' + blobs.length;
  });
  t.mock.method(URL, 'revokeObjectURL', url => revoked.push(url));
  t.mock.method(globalThis, 'setTimeout', (callback, delay) => {
    timers.push({ callback, delay });
  });
  return { blobs, revoked, timers, calls, link };
}

test('requests the exact report and defers URL release after removing its temporary link', async t => {
  const page = browser(t);
  const text = '# Fictional report\nOne result: café 月\n';
  assert.equal(requestDownload(text, 'handoff.md', 'text/markdown;charset=utf-8'), true);
  assert.equal(await page.blobs[0].text(), text);
  assert.equal(page.blobs[0].type, 'text/markdown;charset=utf-8');
  assert.equal(page.link.href, 'blob:local/1');
  assert.equal(page.link.download, 'handoff.md');
  assert.equal(page.link.hidden, true);
  assert.deepEqual(page.calls, { created: 1, appended: 1, clicked: 1, removed: 1 });
  assert.deepEqual(page.revoked, []);
  assert.equal(page.timers.length, 1);
  assert.equal(page.timers[0].delay, 1000);
  page.timers[0].callback();
  assert.deepEqual(page.revoked, ['blob:local/1']);
});

test('defaults to UTF-8 plain text', t => {
  const page = browser(t);
  assert.equal(requestDownload('Sample', 'report.txt'), true);
  assert.equal(page.blobs[0].type, 'text/plain;charset=utf-8');
  page.timers[0].callback();
});

for (const stage of ['Blob', 'createObjectURL', 'createElement', 'append', 'click']) {
  test('returns false and releases any allocated resources when ' + stage + ' fails', t => {
    const page = browser(t, stage);
    assert.equal(requestDownload('Fictional report', 'report.txt'), false);
    assert.equal(page.calls.clicked, 0);
    assert.equal(page.timers.length, 0, 'a failed request releases its URL immediately');
    const allocated = !['Blob', 'createObjectURL'].includes(stage);
    assert.deepEqual(page.revoked, allocated ? ['blob:local/1'] : []);
    assert.equal(page.calls.removed, ['append', 'click'].includes(stage) ? 1 : 0);
  });
}
