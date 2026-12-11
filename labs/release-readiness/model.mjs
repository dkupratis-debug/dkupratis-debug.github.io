export const sampleRelease = {
  name: 'Support portal v1.4.0',
  checks: [
    { id: 'submit', title: 'Ticket submission', owner: 'QA', required: true, status: 'pass', evidence: 'A new ticket appears in the agent queue after submission.' },
    { id: 'permissions', title: 'Agent permissions', owner: 'Engineering', required: true, status: 'block', evidence: 'A viewer can see the assignment control. Disable it and retest the viewer role.' },
    { id: 'rollback', title: 'Rollback rehearsal', owner: 'Operations', required: true, status: 'pass', evidence: 'Staging returned to the previous version and existing tickets reopened.' },
    { id: 'mobile', title: 'Mobile smoke test', owner: 'QA', required: true, status: 'pending', evidence: 'Run the ticket submission flow at phone width.' },
    { id: 'docs', title: 'Help center copy', owner: 'Support', required: false, status: 'pending', evidence: 'Confirm that the draft points to the new form.' },
  ],
};

export const invoiceExportRelease = {
  name: 'Invoice export retry patch',
  checks: [
    { id: 'recovery', title: 'Timeout recovery', owner: 'QA', required: true, status: 'pass', evidence: 'In staging, a retry after a forced timeout completed the export.' },
    { id: 'idempotency', title: 'Retry idempotency', owner: 'Engineering', required: true, status: 'block', evidence: 'Replaying the same export request created a duplicate file in staging.' },
    { id: 'export-access', title: 'Export permissions', owner: 'QA', required: true, status: 'pending', evidence: 'Confirm that only the account that requested the export can download it.' },
    { id: 'rollback', title: 'Rollback rehearsal', owner: 'Operations', required: true, status: 'pass', evidence: 'The previous worker version resumed queued exports in staging.' },
    { id: 'handoff', title: 'Support handoff', owner: 'Support', required: false, status: 'pending', evidence: 'Document how support can recognize a successful retry.' },
  ],
};

const invoiceRetests = new Map([
  ['idempotency', 'Fictional staging retest: replayed the same export request three times and found one stored file.'],
  ['export-access', 'Fictional staging retest: the requesting account downloaded the export, and a second account was denied.'],
]);

export function invoiceRetestEvidence(check) {
  return checkState(check) === 'cleared' ? undefined : invoiceRetests.get(check.id);
}

export function checkState(check) {
  if (check.status === 'block') return 'blocked';
  if (check.status === 'pass') return check.evidence.trim() ? 'cleared' : 'needs-evidence';
  return 'pending';
}

export const stateLabels = {
  cleared: 'Cleared',
  blocked: 'Blocked',
  'needs-evidence': 'Evidence needed',
  pending: 'Pending',
};

export function evaluateRelease(checks) {
  const required = checks.filter(check => check.required);
  const requiredStates = required.map(checkState);
  const cleared = requiredStates.filter(state => state === 'cleared').length;
  const blocked = requiredStates.filter(state => state === 'blocked').length;
  const total = required.length;
  const optionalOpen = checks.filter(check => !check.required && checkState(check) !== 'cleared').length;

  let verdict = 'waiting';
  if (blocked > 0) verdict = 'blocked';
  else if (total > 0 && cleared === total) verdict = 'ready';

  return { verdict, cleared, total, blocked, optionalOpen };
}

export const verdictLabels = {
  blocked: 'Blocked',
  waiting: 'Waiting for evidence',
  ready: 'Ready for handoff',
};

export function buildHandoff(release) {
  const result = evaluateRelease(release.checks);
  const sections = [
    `# Release handoff | ${release.name}`,
    'Fictional QA exercise',
    `**Verdict** ${verdictLabels[result.verdict]}`,
    `**Required gates** ${result.cleared} of ${result.total} cleared`,
  ];

  for (const [required, heading] of [[true, 'Required gates'], [false, 'Advisory checks']]) {
    const items = release.checks.filter(check => check.required === required);
    if (!items.length) continue;
    sections.push(`## ${heading}`);
    sections.push(items.map(check => {
      const evidence = check.evidence.trim() || 'No evidence recorded.';
      const quoted = evidence.split(/\r\n?|\n/).map(line => {
        const safeText = line.replace(/[\\`*_[\]<>!&]/g, character => `\\${character}`);
        return `  > ${safeText}`;
      }).join('\n');
      return `- **${check.title}** · ${stateLabels[checkState(check)]} · ${check.owner}\n${quoted}`;
    }).join('\n\n'));
  }

  return `${sections.join('\n\n')}\n`;
}
