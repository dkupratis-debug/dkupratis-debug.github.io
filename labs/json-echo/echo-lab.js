(() => {
  "use strict";

  const $ = selector => document.querySelector(selector);
  const samples = [...document.querySelectorAll(".samples button")];
  const input = $("#input");
  const run = $("#run");
  const snippet = $("#snippet");
  const copy = $("#copy");
  const initial = input.defaultValue;
  let copyAttempt = 0;
  let renderedInput = null;
  const jsonTokens = /"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

  // The original Python handler used "or {}". Empty lists are falsy in Python.
  // An empty dictionary already equals the fallback.
  function losesValue(value) {
    return value === false || value === 0 || value === null || value === "" ||
      (Array.isArray(value) && value.length === 0);
  }

  // Compare decimal digits and scale, so 1.20 and 12e-1 match, but a nonzero
  // token that underflows to zero cannot become a misleading passing example.
  function decimalKey(token) {
    const [mantissa, exponent = "0"] = token.replace(/^-/, "").split(/e/i);
    const [whole, fraction = ""] = mantissa.split(".");
    const digits = (whole + fraction).replace(/^0+/, "");
    if (!digits) return "0";
    const significant = digits.replace(/0+$/, "");
    const scale = Number(exponent) - fraction.length + digits.length - significant.length;
    return significant + "e" + scale;
  }

  function checkNumbers(body) {
    // Syntax is already valid. Skip entire quoted strings, including escaped
    // quotes, so an ID in a string or key is never treated as a number.
    for (const [token] of body.matchAll(jsonTokens)) {
      if (token.startsWith('"')) continue;
      const n = Number(token);
      if (!Number.isFinite(n) || (Number.isInteger(n) && !Number.isSafeInteger(n)) ||
          decimalKey(token) !== decimalKey(String(n))) {
        throw Error("This number may change when displayed. Use fewer digits or quote it as text.");
      }
    }
  }

  function expectedResponse(body) {
    // Native parsing keeps duplicate keys' final values. Temporary strings let
    // formatting preserve every numeric token without rounding floats to ints.
    // Check decoded strings too: a Unicode escape must not collide with a marker.
    const strings = new Set([...body.matchAll(jsonTokens)]
      .map(([token]) => token).filter(token => token.startsWith('"')).map(token => JSON.parse(token)));
    const numbers = new Map();
    let counter = 0;
    const tagged = body.replace(jsonTokens, token => {
      if (token.startsWith('"')) return token;
      let marker;
      do { marker = "~json-echo-number-" + counter++; } while (strings.has(marker));
      const quoted = JSON.stringify(marker);
      numbers.set(quoted, token);
      return quoted;
    });
    return JSON.stringify({received: JSON.parse(tagged)}, null, 2)
      .replace(/"(?:[^"\\]|\\.)*"/g, token => numbers.get(token) ?? token);
  }

  function read() {
    const raw = input.value;
    // Validate the entire paste. A maxlength attribute can truncate it into different, valid JSON.
    if (raw.length > 1600 || [...raw].length > 800) {
      throw Error("Use 800 characters or fewer. Your input has not been shortened.");
    }
    if (!raw.trim()) throw Error("Enter a JSON value or choose a sample.");
    let value;
    try {
      value = JSON.parse(raw);
    } catch {
      throw Error('Enter valid JSON. Try false without quotes, or use double quotes for strings.');
    }
    checkNumbers(raw);
    function checkDepth(item, depth = 0) {
      if (depth > 30) throw Error("Try a smaller sample with fewer nested objects or arrays.");
      if (item && typeof item === "object") {
        Object.values(item).forEach(child => checkDepth(child, depth + 1));
      }
    }
    checkDepth(value);
    return {body: raw.trim(), value};
  }

  // Quote the complete request as a string literal. Python parses the original
  // JSON so 0.0, 0 and false remain different even inside objects and arrays.
  function testFor(body) {
    return [
      "import json",
      "",
      "from app import create_app",
      "",
      "",
      "def test_my_echo():",
      "    client = create_app().test_client()",
      "    body = " + JSON.stringify(body).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029"),
      '    response = client.post("/api/echo", data=body, content_type="application/json")',
      '    expected = {"received": json.loads(body)}',
      "    assert response.status_code == 200",
      "    assert json.dumps(response.get_json(), sort_keys=True) == json.dumps(",
      "        expected, sort_keys=True",
      "    )",
      ""
    ].join("\n");
  }

  function result(selector, label, tag, body) {
    $(selector + " strong").textContent = label;
    $(selector + " span").textContent = tag;
    $(selector + " pre").textContent = body;
  }

  function prepare(submitted = false) {
    copyAttempt++;
    renderedInput = null;
    $("#copied").textContent = "";
    let sample;
    try {
      sample = read();
    } catch (error) {
      samples.forEach(button => button.setAttribute("aria-pressed", "false"));
      $("#error").hidden = false;
      if ($("#error").textContent !== error.message) $("#error").textContent = error.message;
      input.setAttribute("aria-invalid", "true");
      $("#source").textContent = "Check input";
      $("#responses").hidden = true;
      $("#old pre").textContent = $("#now pre").textContent = "";
      $("#finding").textContent = "Choose a sample or fix the request body to compare results.";
      snippet.textContent = "Fix the request above to generate a test.";
      copy.disabled = run.disabled = true;
      return;
    }
    input.removeAttribute("aria-invalid");
    $("#error").hidden = true;
    $("#error").textContent = "";
    $("#responses").hidden = false;
    const {body, value} = sample;
    samples.forEach(button => {
      button.setAttribute("aria-pressed", String(button.textContent === body));
    });
    const lost = losesValue(value);
    const expected = expectedResponse(body);
    result("#old", "Old logic", lost ? "Value lost" : "Unchanged",
      lost ? JSON.stringify({received: {}}, null, 2) : expected);
    result("#now", "Expected", "Value kept", expected);
    $("#source").textContent = submitted ? "Simulated" : "Example";
    $("#finding").textContent = lost
      ? "The old handler returned an empty object. The fix keeps the original value."
      : value && typeof value === "object" && Object.keys(value).length
        ? "The outer container has content. The old fallback never ran, even for false inside it."
        : "Both versions give the same result here. Try false or an empty array to reveal the bug.";
    copy.disabled = run.disabled = false;
    snippet.textContent = testFor(body);
    renderedInput = input.value;
    return sample;
  }

  function select(value) {
    input.value = value;
    prepare();
  }
  samples.forEach(button => button.addEventListener("click", () => select(button.textContent)));
  $("#reset").addEventListener("click", () => select(initial));
  input.addEventListener("input", () => prepare());

  run.addEventListener("click", () => {
    if (!prepare(true)) return;
    $("#python").open = true;
    $("#python summary").focus({preventScroll: true});
    $("#python").scrollIntoView({block: "start"});
  });

  const powershell = $("#powershell");
  powershell.addEventListener("toggle", () => {
    if (!powershell.open) return;
    const {top, bottom} = powershell.getBoundingClientRect();
    if (top > 0 && top < window.innerHeight && bottom > window.innerHeight) {
      powershell.scrollIntoView({block: "start"});
    }
  });

  function reportCopy(message) {
    const status = $("#copied");
    status.textContent = message;
    if (document.activeElement === copy) status.scrollIntoView({block: "nearest"});
  }

  // Browsers can restore a field without firing input. Never copy an unseen test.
  function refreshChangedInput(copied = false) {
    if (renderedInput === input.value) return false;
    if (prepare()) {
      reportCopy(copied
        ? "The clipboard holds the previous test. Review the new test before copying again."
        : "The request changed. Review the new test before copying.");
    } else {
      input.focus();
    }
    return true;
  }

  copy.addEventListener("click", async () => {
    if (copy.disabled || refreshChangedInput()) return;
    const code = snippet.textContent;
    const attempt = ++copyAttempt;
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      if (attempt !== copyAttempt || !$("#python").open || refreshChangedInput()) return;
      const selection = window.getSelection();
      if (selection) {
        const range = document.createRange();
        range.selectNodeContents(snippet);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      reportCopy(selection && selection.toString().trimEnd() === code.trimEnd()
        ? "Test selected. Choose Copy or press Ctrl+C or Command+C."
        : "Select the test below and copy it manually.");
      return;
    }
    if (attempt === copyAttempt && !refreshChangedInput(true)) reportCopy("Test copied.");
  });
  // Only expose interactive controls after the first comparison is ready.
  prepare();
  $("#mode").textContent = "Browser simulation";
  $("#worked-example").hidden = true;
  $("#try-samples").hidden = false;
  $("#interactive").hidden = false;
  copy.hidden = false;
})();
