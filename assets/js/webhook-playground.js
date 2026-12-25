import {
  DEMO_PAYLOAD,
  DEMO_PREVIOUS_SECRET,
  DEMO_SECRET,
  DEFAULT_TOLERANCE_SECONDS,
  buildRetrySchedule,
  signWebhook,
  verifyWebhook,
} from "./webhook-playground.mjs";

const $ = (selector) => document.querySelector(selector);

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function readInt(input, fallback) {
  const value = Number(input.value);
  return Number.isInteger(value) ? value : fallback;
}

function setStatus(status, detail) {
  const badge = $("#verify-status");
  const reason = $("#verify-reason");
  badge.dataset.status = status;
  badge.textContent = status;
  reason.textContent = detail;
}

function secretsFromForm() {
  const primary = $("#secret").value;
  const previous = $("#previous-secret").value.trim();
  return previous ? [primary, previous] : [primary];
}

async function signCurrent(secret = $("#secret").value) {
  const timestamp = readInt($("#timestamp"), nowSeconds());
  $("#timestamp").value = String(timestamp);
  const header = await signWebhook({
    secret,
    payload: $("#payload").value,
    timestamp,
  });
  $("#header").value = header;
  return header;
}

async function verifyCurrent() {
  const result = await verifyWebhook({
    header: $("#header").value,
    payload: $("#payload").value,
    secrets: secretsFromForm(),
    toleranceSeconds: readInt($("#tolerance"), DEFAULT_TOLERANCE_SECONDS),
    nowSeconds: nowSeconds(),
  });
  setStatus(result.status, result.detail);
  return result;
}

function fillDefaults() {
  $("#payload").value = DEMO_PAYLOAD;
  $("#secret").value = DEMO_SECRET;
  $("#previous-secret").value = "";
  $("#timestamp").value = String(nowSeconds());
  $("#tolerance").value = String(DEFAULT_TOLERANCE_SECONDS);
  $("#header").value = "";
  setStatus("ready", "Sign a fictional payload, then verify the header.");
}

async function applyPreset(name) {
  fillDefaults();
  if (name === "valid") {
    await signCurrent();
    await verifyCurrent();
    return;
  }
  if (name === "tampered") {
    await signCurrent();
    $("#payload").value = DEMO_PAYLOAD.replace("invoice.paid", "invoice.voided");
    await verifyCurrent();
    return;
  }
  if (name === "expired") {
    $("#timestamp").value = String(nowSeconds() - 600);
    await signCurrent();
    await verifyCurrent();
    return;
  }
  if (name === "rotation") {
    $("#previous-secret").value = DEMO_PREVIOUS_SECRET;
    await signCurrent(DEMO_PREVIOUS_SECRET);
    await verifyCurrent();
  }
}

function renderSchedule() {
  const body = $("#retry-body");
  const error = $("#retry-error");
  body.replaceChildren();
  error.hidden = true;
  error.textContent = "";
  try {
    const rows = buildRetrySchedule({
      baseDelayMs: readInt($("#base-delay"), 200),
      maxDelayMs: readInt($("#max-delay"), 5000),
      maxAttempts: readInt($("#max-attempts"), 5),
      jitter: $("#jitter").value,
      seed: readInt($("#seed"), 42),
    });
    for (const row of rows) {
      const tr = document.createElement("tr");
      for (const value of [row.attempt, row.delayMs, row.cumulativeMs, row.outcome]) {
        const td = document.createElement("td");
        td.textContent = String(value);
        tr.append(td);
      }
      body.append(tr);
    }
  } catch (caught) {
    error.hidden = false;
    error.textContent = caught instanceof Error ? caught.message : "Could not build the retry schedule.";
  }
}

function selectTab(name) {
  for (const tab of document.querySelectorAll("[role='tab']")) {
    const selected = tab.id === `tab-${name}`;
    tab.setAttribute("aria-selected", selected ? "true" : "false");
    tab.tabIndex = selected ? 0 : -1;
  }
  $("#panel-sign").hidden = name !== "sign";
  $("#panel-retry").hidden = name !== "retry";
}

function bind() {
  fillDefaults();
  renderSchedule();

  $("#sign").addEventListener("click", async () => {
    try {
      await signCurrent();
      setStatus("signed", "Header computed locally with HMAC-SHA256. Verify it next.");
    } catch (caught) {
      setStatus("malformed_header", caught instanceof Error ? caught.message : "Could not sign the payload.");
    }
  });
  $("#verify").addEventListener("click", () => {
    verifyCurrent().catch((caught) => {
      setStatus("bad_signature", caught instanceof Error ? caught.message : "Could not verify the header.");
    });
  });
  $("#use-now").addEventListener("click", () => {
    $("#timestamp").value = String(nowSeconds());
  });

  for (const button of document.querySelectorAll("[data-preset]")) {
    button.addEventListener("click", () => {
      applyPreset(button.dataset.preset).catch((caught) => {
        setStatus("bad_signature", caught instanceof Error ? caught.message : "Preset failed.");
      });
    });
  }

  for (const input of ["#base-delay", "#max-delay", "#max-attempts", "#jitter", "#seed"]) {
    $(input).addEventListener("input", renderSchedule);
    $(input).addEventListener("change", renderSchedule);
  }

  for (const tab of document.querySelectorAll("[role='tab']")) {
    tab.addEventListener("click", () => selectTab(tab.dataset.panel));
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") {
        return;
      }
      event.preventDefault();
      const next = tab.dataset.panel === "sign" ? "retry" : "sign";
      selectTab(next);
      $(`#tab-${next}`).focus();
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bind);
} else {
  bind();
}
