// Test IDs from the two saved Chromium snapshots linked in index.html.
// Each row records whether the ID also appeared in the reduced run.
const recorded = [
  ['tests.test_cart::test_cart_lists_added_items[chromium]', true],
  ['tests.test_cart::test_removing_item_from_cart_updates_contents[chromium]', true],
  ['tests.test_checkout::test_checkout_completes_with_thank_you[chromium]', false],
  ['tests.test_checkout::test_checkout_requires_first_name[chromium]', false],
  ['tests.test_checkout::test_checkout_requires_postal_code[chromium]', false],
  ['tests.test_inventory::test_add_and_remove_items_updates_cart_badge[chromium]', true],
  ['tests.test_inventory::test_problem_user_catalog_images_are_broken[chromium]', true],
  ['tests.test_inventory::test_sort_by_price_low_to_high[chromium]', true],
  ['tests.test_login::test_invalid_password_shows_error[chromium]', true],
  ['tests.test_login::test_locked_out_user_sees_error[chromium]', true],
  ['tests.test_login::test_logout_returns_to_login[chromium]', true],
  ['tests.test_login::test_standard_user_can_log_in[chromium]', true],
];

export const sample = {
  baseline: recorded.map(([id]) => id).join('\n'),
  candidate: recorded.filter(([, present]) => present).map(([id]) => id).join('\n'),
};

export function parseIds(text, label) {
  if (text.length > 120000) throw new Error(`${label} exceeds 120,000 characters.`);
  const ids = new Set();
  for (const [index, line] of text.split(/\r\n?|\n/).entries()) {
    const id = line.trim();
    if (!id) continue;
    if (id.length > 512 || /[\p{Cc}\p{Bidi_Control}\u2028\u2029]/u.test(id)) {
      throw new Error(`${label} line ${index + 1} needs a plain ID of up to 512 characters.`);
    }
    if (ids.has(id)) throw new Error(`${label} repeats an ID on line ${index + 1}.`);
    ids.add(id);
    if (ids.size > 1000) throw new Error(`${label} exceeds 1,000 test IDs.`);
  }
  if (!ids.size) throw new Error(`Enter at least one test ID for the ${label.toLowerCase()}.`);
  return ids;
}

export function compareIds(baseline, candidate) {
  const before = parseIds(baseline, 'Baseline');
  const after = parseIds(candidate, 'Candidate');
  const rows = [...new Set([...before, ...after])].map(id => ({
    id, state: !after.has(id) ? 'missing' : !before.has(id) ? 'added' : 'shared',
  }));
  return {
    before: before.size, after: after.size, rows,
    missing: rows.filter(row => row.state === 'missing').length,
    added: rows.filter(row => row.state === 'added').length,
    shared: rows.filter(row => row.state === 'shared').length,
  };
}

export function reportText(result, source) {
  const lines = [
    'CI Coverage Diff', source,
    'Compared test IDs only. Outcomes and code coverage were not evaluated.',
    '', `Baseline: ${result.before}   Candidate: ${result.after}`,
  ];
  for (const section of ['missing', 'added', 'shared']) {
    lines.push('', `${section.toUpperCase()} (${result[section]})`);
    for (const row of result.rows) {
      if (row.state === section) lines.push('  ' + row.id);
    }
  }
  return lines.join('\n') + '\n';
}
