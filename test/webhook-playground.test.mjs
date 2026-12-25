import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DEMO_PAYLOAD,
  DEMO_PREVIOUS_SECRET,
  DEMO_SECRET,
  MAX_ATTEMPTS,
  buildRetrySchedule,
  parseSignatureHeader,
  signWebhook,
  timingSafeEqualBytes,
  verifyWebhook,
} from "../assets/js/webhook-playground.mjs";

const NOW = 1_735_689_600;
const html = readFileSync(new URL("../playground/index.html", import.meta.url), "utf8");
const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const walkthrough = readFileSync(new URL("../software-engineer/index.html", import.meta.url), "utf8");
const sitemap = readFileSync(new URL("../sitemap.xml", import.meta.url), "utf8");
const hrefs = markup => [...markup.matchAll(/<a\b[^>]*?\shref="([^"]+)"/gi)].map(match => match[1]);

function isDebuggerRepoLink(href) {
  try {
    const url = new URL(href);
    return url.origin === "https://github.com"
      && url.pathname === "/dkupratis-debug/webhook-replay-debugger";
  } catch {
    return false;
  }
}

test("the playground page is local, fictional, and linked from the portfolio", () => {
  assert.match(html, /script-src 'self'/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/);
  assert.doesNotMatch(html, /\son[a-z]+=/i);
  assert.ok(html.includes('src="/assets/js/webhook-playground.js"'));
  assert.ok(html.includes("whsec_demo_fictional_only"));
  assert.ok(html.includes("100% locally"));
  assert.ok(hrefs(html).some(isDebuggerRepoLink));
  assert.equal(isDebuggerRepoLink("https://github.com.example.org/dkupratis-debug/webhook-replay-debugger"), false);
  assert.equal(isDebuggerRepoLink("https://evil.example/?next=https://github.com/dkupratis-debug/webhook-replay-debugger"), false);
  assert.ok(html.includes('href="/software-engineer/#webhook-replay-debugger"'));
  assert.ok(html.includes('id="max-attempts"') && html.includes('max="25"'));
  assert.equal(MAX_ATTEMPTS, 25);
  assert.ok(html.includes("Sign payload"));
  assert.ok(html.includes("Tampered body"));
  assert.ok(html.includes("Expired timestamp (+600s)"));
  assert.ok(home.includes('href="/playground/"'));
  assert.ok(walkthrough.includes('href="/playground/"'));
  assert.ok(walkthrough.includes("static client-side"));
  assert.ok(walkthrough.includes("does not publish a hosted demo"));
  assert.equal(
    [...sitemap.matchAll(/<loc>https:\/\/dkupratis-debug\.github\.io\/playground\/<\/loc>/g)].length,
    1,
  );
});

test("signing produces a Stripe-style header that verifies inside the window", async () => {
  const header = await signWebhook({
    secret: DEMO_SECRET,
    payload: DEMO_PAYLOAD,
    timestamp: NOW,
  });
  assert.match(header, /^t=\d+,v1=[0-9a-f]{64}$/);
  const parsed = parseSignatureHeader(header);
  assert.equal(parsed.timestamp, NOW);
  const result = await verifyWebhook({
    header,
    payload: DEMO_PAYLOAD,
    secrets: DEMO_SECRET,
    nowSeconds: NOW,
  });
  assert.equal(result.ok, true);
  assert.equal(result.status, "valid");
});

test("a tampered body fails as bad_signature and an old timestamp expires", async () => {
  const header = await signWebhook({
    secret: DEMO_SECRET,
    payload: DEMO_PAYLOAD,
    timestamp: NOW,
  });
  const tampered = await verifyWebhook({
    header,
    payload: DEMO_PAYLOAD.replace("invoice.paid", "invoice.voided"),
    secrets: DEMO_SECRET,
    nowSeconds: NOW,
  });
  assert.equal(tampered.status, "bad_signature");
  assert.equal(tampered.reason, "invalid_signature");

  const staleHeader = await signWebhook({
    secret: DEMO_SECRET,
    payload: DEMO_PAYLOAD,
    timestamp: NOW - 600,
  });
  const expired = await verifyWebhook({
    header: staleHeader,
    payload: DEMO_PAYLOAD,
    secrets: DEMO_SECRET,
    nowSeconds: NOW,
    toleranceSeconds: 300,
  });
  assert.equal(expired.status, "replay_window_expired");
  assert.equal(expired.reason, "timestamp_expired");
});

test("rotation accepts the previous secret and malformed headers stay explicit", async () => {
  const header = await signWebhook({
    secret: DEMO_PREVIOUS_SECRET,
    payload: DEMO_PAYLOAD,
    timestamp: NOW,
  });
  const rotated = await verifyWebhook({
    header,
    payload: DEMO_PAYLOAD,
    secrets: [DEMO_SECRET, DEMO_PREVIOUS_SECRET],
    nowSeconds: NOW,
  });
  assert.equal(rotated.ok, true);
  assert.equal(rotated.matchedSecretIndex, 1);

  for (const headerValue of ["", "v1=abcd", "t=notanumber,v1=" + "a".repeat(64), "t=123,v1=zz"]) {
    const result = await verifyWebhook({
      header: headerValue,
      payload: DEMO_PAYLOAD,
      secrets: DEMO_SECRET,
      nowSeconds: NOW,
    });
    assert.equal(result.status, "malformed_header", headerValue);
  }
});

test("length-mismatched comparisons do not throw", () => {
  assert.equal(timingSafeEqualBytes(Uint8Array.of(1, 2, 3, 4), Uint8Array.of(1, 2)), false);
  assert.equal(timingSafeEqualBytes(new Uint8Array(), new Uint8Array()), true);
});

test("retry schedules are deterministic and honor jitter modes", () => {
  const none = buildRetrySchedule({
    baseDelayMs: 200,
    maxDelayMs: 5000,
    maxAttempts: 4,
    jitter: "none",
    seed: 42,
  });
  assert.deepEqual(none.map((row) => row.delayMs), [0, 200, 400, 800]);
  assert.deepEqual(none.map((row) => row.cumulativeMs), [0, 200, 600, 1400]);
  assert.equal(none.at(-1).outcome, "delivered");
  assert.ok(none.slice(0, -1).every((row) => row.outcome === "retryable"));

  const fullA = buildRetrySchedule({
    baseDelayMs: 200, maxDelayMs: 5000, maxAttempts: 4, jitter: "full", seed: 42,
  });
  const fullB = buildRetrySchedule({
    baseDelayMs: 200, maxDelayMs: 5000, maxAttempts: 4, jitter: "full", seed: 42,
  });
  assert.deepEqual(fullA, fullB);
  assert.ok(fullA[1].delayMs <= 200);
  assert.ok(fullA[2].delayMs <= 400);

  const equal = buildRetrySchedule({
    baseDelayMs: 200, maxDelayMs: 5000, maxAttempts: 3, jitter: "equal", seed: 7,
  });
  assert.ok(equal[1].delayMs >= 100 && equal[1].delayMs <= 200);

  assert.throws(() => buildRetrySchedule({
    baseDelayMs: 0, maxDelayMs: 5000, maxAttempts: 3, jitter: "none", seed: 1,
  }), RangeError);
  assert.equal(buildRetrySchedule({
    baseDelayMs: 200, maxDelayMs: 5000, maxAttempts: 25, jitter: "none", seed: 1,
  }).length, 25);
  for (const maxAttempts of [26, 1_000_000]) {
    assert.throws(() => buildRetrySchedule({
      baseDelayMs: 200, maxDelayMs: 5000, maxAttempts, jitter: "none", seed: 1,
    }), RangeError, String(maxAttempts));
  }
});
