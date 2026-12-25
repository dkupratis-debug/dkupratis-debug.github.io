/** Pure helpers for the static webhook playground. Fictional demo data only. */

export const DEMO_SECRET = "whsec_demo_fictional_only";
export const DEMO_PREVIOUS_SECRET = "whsec_demo_fictional_previous";
export const DEMO_PAYLOAD =
  '{"event_id":"evt_demo_invoice_paid","type":"invoice.paid","fictional":true}';
export const DEFAULT_TOLERANCE_SECONDS = 300;
export const MAX_ATTEMPTS = 25;

const HEX_SHA256 = /^[0-9a-f]{64}$/i;
const UNIX_SECONDS = /^(0|[1-9][0-9]*)$/;
const encoder = new TextEncoder();

export function bytesToHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function hexToBytes(hex) {
  if (!HEX_SHA256.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(32);
  for (let index = 0; index < 32; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

/** Constant-time-style compare that still walks every byte after a length mismatch. */
export function timingSafeEqualBytes(left, right) {
  const a = left instanceof Uint8Array ? left : new Uint8Array(left);
  const b = right instanceof Uint8Array ? right : new Uint8Array(right);
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let index = 0; index < length; index += 1) {
    diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return diff === 0;
}

export function timingSafeEqualHex(left, right) {
  const a = hexToBytes(left);
  const b = hexToBytes(right);
  if (a === null || b === null) {
    const fallbackLeft = encoder.encode(String(left));
    const fallbackRight = encoder.encode(String(right));
    timingSafeEqualBytes(fallbackLeft, fallbackRight);
    return false;
  }
  return timingSafeEqualBytes(a, b);
}

export async function hmacSha256Hex(secret, timestamp, payload) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API is unavailable");
  }
  const key = await subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const prefix = encoder.encode(`${timestamp}.`);
  const body = encoder.encode(payload);
  const signed = new Uint8Array(prefix.length + body.length);
  signed.set(prefix, 0);
  signed.set(body, prefix.length);
  const digest = await subtle.sign("HMAC", key, signed);
  return bytesToHex(new Uint8Array(digest));
}

export async function signWebhook({ secret, payload, timestamp }) {
  if (typeof secret !== "string" || secret.length === 0) {
    throw new Error("secret must be a non-empty string");
  }
  if (!Number.isInteger(timestamp) || timestamp < 0) {
    throw new Error("timestamp must be a non-negative integer (unix seconds)");
  }
  const digest = await hmacSha256Hex(secret, timestamp, payload);
  return `t=${timestamp},v1=${digest}`;
}

export function parseSignatureHeader(header) {
  if (typeof header !== "string") {
    return null;
  }
  const trimmed = header.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const parts = trimmed.split(",");
  let timestamp;
  const signatures = [];

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (part.length === 0) {
      return null;
    }
    const eq = part.indexOf("=");
    if (eq <= 0 || eq === part.length - 1) {
      return null;
    }
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key.length === 0 || value.length === 0) {
      return null;
    }

    if (key === "t") {
      if (timestamp !== undefined || !UNIX_SECONDS.test(value)) {
        return null;
      }
      const parsed = Number(value);
      if (!Number.isSafeInteger(parsed)) {
        return null;
      }
      timestamp = parsed;
      continue;
    }

    if (key === "v1") {
      if (!HEX_SHA256.test(value)) {
        return null;
      }
      signatures.push(value.toLowerCase());
    }
  }

  if (timestamp === undefined || signatures.length === 0) {
    return null;
  }
  return { timestamp, signatures };
}

function normalizeSecrets(secrets) {
  const list = Array.isArray(secrets) ? secrets : [secrets];
  return list.filter((secret) => typeof secret === "string" && secret.length > 0);
}

function playgroundStatus(reason) {
  if (reason === "valid") {
    return "valid";
  }
  if (reason === "malformed_header" || reason === "missing_header") {
    return "malformed_header";
  }
  if (reason === "timestamp_expired" || reason === "timestamp_future") {
    return "replay_window_expired";
  }
  return "bad_signature";
}

function reasonText(reason, extras = {}) {
  switch (reason) {
    case "valid":
      return extras.matchedSecretIndex > 0
        ? "The signature matched a previous rotation secret and the timestamp is inside the replay window."
        : "The signature matched and the timestamp is inside the replay window.";
    case "missing_header":
      return "The signature header is missing.";
    case "malformed_header":
      return "The header is not in the form t=<unix_seconds>,v1=<64 hex characters>.";
    case "invalid_signature":
      return "No configured secret produced a matching HMAC-SHA256 digest for this payload.";
    case "timestamp_expired":
      return `The signature matched, but the timestamp is more than ${extras.tolerance} seconds in the past.`;
    case "timestamp_future":
      return `The signature matched, but the timestamp is more than ${extras.tolerance} seconds in the future.`;
    default:
      return "Verification failed.";
  }
}

export async function verifyWebhook({
  header,
  payload,
  secrets,
  toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
  nowSeconds = Math.floor(Date.now() / 1000),
}) {
  if (header === undefined || header === null || String(header).trim() === "") {
    return {
      ok: false,
      status: playgroundStatus("missing_header"),
      reason: "missing_header",
      detail: reasonText("missing_header"),
    };
  }

  const parsed = parseSignatureHeader(String(header));
  if (parsed === null) {
    return {
      ok: false,
      status: playgroundStatus("malformed_header"),
      reason: "malformed_header",
      detail: reasonText("malformed_header"),
    };
  }

  const activeSecrets = normalizeSecrets(secrets);
  const tolerance = Number(toleranceSeconds);
  if (!Number.isFinite(tolerance) || tolerance < 0) {
    return {
      ok: false,
      status: playgroundStatus("malformed_header"),
      reason: "malformed_header",
      detail: "Replay-window tolerance must be a non-negative number of seconds.",
      timestamp: parsed.timestamp,
    };
  }

  let matchedSecretIndex = -1;
  for (let secretIndex = 0; secretIndex < activeSecrets.length; secretIndex += 1) {
    const expected = await hmacSha256Hex(
      activeSecrets[secretIndex],
      parsed.timestamp,
      payload,
    );
    let secretMatched = false;
    for (const candidate of parsed.signatures) {
      if (timingSafeEqualHex(expected, candidate)) {
        secretMatched = true;
      }
    }
    if (secretMatched && matchedSecretIndex === -1) {
      matchedSecretIndex = secretIndex;
    }
  }

  if (matchedSecretIndex === -1) {
    return {
      ok: false,
      status: playgroundStatus("invalid_signature"),
      reason: "invalid_signature",
      detail: reasonText("invalid_signature"),
      timestamp: parsed.timestamp,
    };
  }

  if (parsed.timestamp > nowSeconds + tolerance) {
    return {
      ok: false,
      status: playgroundStatus("timestamp_future"),
      reason: "timestamp_future",
      detail: reasonText("timestamp_future", { tolerance }),
      timestamp: parsed.timestamp,
    };
  }
  if (nowSeconds - parsed.timestamp > tolerance) {
    return {
      ok: false,
      status: playgroundStatus("timestamp_expired"),
      reason: "timestamp_expired",
      detail: reasonText("timestamp_expired", { tolerance }),
      timestamp: parsed.timestamp,
    };
  }

  return {
    ok: true,
    status: "valid",
    reason: "valid",
    detail: reasonText("valid", { matchedSecretIndex }),
    timestamp: parsed.timestamp,
    matchedSecretIndex,
  };
}

export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampDelay(delayMs, maxDelayMs) {
  if (!Number.isFinite(delayMs) || delayMs < 0) {
    return 0;
  }
  return Math.min(Math.floor(delayMs), maxDelayMs);
}

export function exponentialDelayMs(attempt, baseDelayMs, maxDelayMs) {
  const exponent = Math.max(0, attempt - 1);
  return clampDelay(baseDelayMs * 2 ** exponent, maxDelayMs);
}

export function computeBackoffMs(attempt, policy, rng) {
  const cap = exponentialDelayMs(attempt, policy.baseDelayMs, policy.maxDelayMs);
  switch (policy.jitter) {
    case "none":
      return cap;
    case "full":
      return clampDelay(rng() * cap, policy.maxDelayMs);
    case "equal": {
      const half = cap / 2;
      return clampDelay(half + rng() * half, policy.maxDelayMs);
    }
    default:
      throw new RangeError(`unsupported jitter mode: ${String(policy.jitter)}`);
  }
}

function requirePositiveInt(value, label) {
  if (!Number.isInteger(value) || value < 1) {
    throw new RangeError(`${label} must be a positive integer`);
  }
}

export function buildRetrySchedule(policy) {
  requirePositiveInt(policy.baseDelayMs, "base delay");
  requirePositiveInt(policy.maxDelayMs, "max delay");
  requirePositiveInt(policy.maxAttempts, "max attempts");
  if (policy.maxAttempts > MAX_ATTEMPTS) {
    throw new RangeError(`max attempts must be at most ${MAX_ATTEMPTS}`);
  }
  if (policy.maxDelayMs < policy.baseDelayMs) {
    throw new RangeError("max delay must be at least the base delay");
  }
  if (!["none", "full", "equal"].includes(policy.jitter)) {
    throw new RangeError("jitter must be none, full, or equal");
  }
  const seed = Number.isInteger(policy.seed) ? policy.seed : 42;
  const rng = mulberry32(seed);
  const rows = [];
  let cumulativeMs = 0;

  for (let attempt = 1; attempt <= policy.maxAttempts; attempt += 1) {
    const delayMs = attempt === 1 ? 0 : computeBackoffMs(attempt - 1, policy, rng);
    cumulativeMs += delayMs;
    rows.push({
      attempt,
      delayMs,
      cumulativeMs,
      outcome: attempt === policy.maxAttempts ? "delivered" : "retryable",
    });
  }
  return rows;
}
