import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const markup = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('each featured example links to a test in the matching repository at a fixed commit', () => {
  const cards = [...markup.matchAll(/<article class="card project-card [^"]*" id="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)];
  const repos = {
    'ticket-triage': 'ticket-triage-service',
    'invoice-reconciliation': 'invoice-reconciliation',
    'status-monitor-project': 'status-monitor',
    'project-playwright-qa-demo': 'playwright-qa-demo',
    'ci-regression-report': 'ci-regression-report',
    'project-workshop-booking': 'workshop-booking',
    'project-flaskappenhanced': 'FlaskAppEnhanced',
    'project-sla-breach-radar': 'sla-breach-radar',
    'project-http-security-auditor': 'http-security-auditor',
    'project-webhook-replay-debugger': 'webhook-replay-debugger',
  };
  assert.deepEqual(cards.map(([, id]) => id), Object.keys(repos));
  for (const [, id, body] of cards) {
    const check = body.match(/<div class="project-check">([\s\S]*?)<\/div>/)?.[1];
    assert.ok(check, id);
    const test = new URL(check.match(/href="([^"]+)"/)[1]);
    assert.equal(test.origin, 'https://github.com');
    const [, owner, project, type, sha, ...parts] = test.pathname.split('/');
    assert.equal(owner, 'dkupratis-debug');
    assert.equal(project, repos[id]);
    assert.equal(type, 'blob');
    assert.match(sha, /^[0-9a-f]{40}$/);
    assert.match(parts.at(-1), /^(test_\w+\.py|\w+\.test\.(mjs|ts))$/);
    assert.match(test.hash, /^#L\d+-L\d+$/);
    assert.match(check, /<p>[^<>]+<\/p>/);
  }
});
