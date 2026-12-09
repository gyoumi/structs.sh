import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

// Tests of scripts/check-workflows.mjs: every external GitHub Action `uses:`
// line must be pinned to a 40-char lowercase hex SHA with an inline `# <comment>`.

let checkWorkflowText;
let loadError;
try {
  ({ checkWorkflowText } = await import('./check-workflows.mjs'));
} catch (error) {
  loadError = error;
}

const lines = (...rows) => rows.join('\n');
const show = (findings) => (findings.length ? JSON.stringify(findings) : '[]');
const WORKFLOW = '.github/workflows/pre-merge.yml';
const SHA = '3d3c42e5aac5ba805825da76410c181273ba90b1';

function runCheck(filePath, content) {
  if (loadError) {
    assert.fail(`could not import scripts/check-workflows.mjs: ${loadError.message}`);
  }
  assert.equal(
    typeof checkWorkflowText,
    'function',
    `named export checkWorkflowText from scripts/check-workflows.mjs should be a function, got ${typeof checkWorkflowText}`,
  );
  return checkWorkflowText(filePath, content);
}

function assertSingleFinding(filePath, content, expectedLine, label) {
  const findings = runCheck(filePath, content);
  assert.equal(
    findings.length,
    1,
    `${label} in ${filePath}: expected 1 finding (pin-action-sha at line ${expectedLine}), got ${findings.length}: ${show(findings)}`,
  );
  const [finding] = findings;
  assert.equal(
    finding.path,
    filePath,
    `${label}: finding.path should be ${filePath}, got ${JSON.stringify(finding.path)} (finding: ${show(findings)})`,
  );
  assert.equal(
    finding.rule,
    'pin-action-sha',
    `${label}: finding.rule should be 'pin-action-sha', got ${JSON.stringify(finding.rule)} (finding: ${show(findings)})`,
  );
  assert.equal(
    finding.line,
    expectedLine,
    `${label}: finding.line should be ${expectedLine}, got ${JSON.stringify(finding.line)} (finding: ${show(findings)})`,
  );
  assert.ok(
    typeof finding.message === 'string' && finding.message.trim().length > 0,
    `${label}: finding.message should be a non-empty string, got ${JSON.stringify(finding.message)}`,
  );
}

describe('check-workflows: pin-action-sha valid uses', () => {
  it('accepts external actions pinned to a 40-char lowercase hex SHA with a version comment', () => {
    const yaml = lines(
      'jobs:',
      '  check:',
      '    steps:',
      `      - uses: actions/checkout@${SHA} # v7.0.1`,
      '      - name: Install Rust',
      `        uses: dtolnay/rust-toolchain@e97e2d8cc328f1b50210efc529dca0028893a2d9 # no versioning scheme currently`,
    );
    const findings = runCheck(WORKFLOW, yaml);
    assert.deepEqual(
      findings,
      [],
      `external actions pinned to 40-char lowercase hex SHAs with inline comments in ${WORKFLOW} should pass, got ${show(findings)}`,
    );
  });

  it('accepts subpath actions pinned to a 40-char lowercase hex SHA with a comment', () => {
    const yaml = lines(
      'steps:',
      `  - uses: github/codeql-action/upload-sarif@${SHA} # v3.28.0`,
    );
    const findings = runCheck(WORKFLOW, yaml);
    assert.deepEqual(
      findings,
      [],
      `subpath action pinned to 40-char lowercase hex SHA with comment should pass, got ${show(findings)}`,
    );
  });

  it('accepts pinned external actions in flow-mapping steps and with quoted uses keys', () => {
    const yaml = lines(
      'jobs:',
      '  ci:',
      '    steps:',
      `      - { uses: actions/checkout@${SHA} } # v7.0.1`,
      `      - "uses": actions/checkout@${SHA} # v7.0.1`,
      `      - 'uses': actions/setup-node@${SHA} # v4.0.0`,
    );
    const findings = runCheck(WORKFLOW, yaml);
    assert.deepEqual(
      findings,
      [],
      `pinned flow-mapping and quoted uses keys in ${WORKFLOW} should pass, got ${show(findings)}`,
    );
  });

  it('accepts a multi-entry flow sequence when the external action is pinned with a comment alongside a local action', () => {
    const yaml = lines(
      'jobs:',
      '  ci:',
      '    steps: [{ uses: actions/checkout@de0fac2e4500dabe0009e67214ff5f5447ce83dd }, { uses: ./.github/actions/setup }] # v6',
    );
    const findings = runCheck(WORKFLOW, yaml);
    assert.deepEqual(
      findings,
      [],
      `multi-entry flow sequence with pinned external action + inline comment and local action in ${WORKFLOW} should pass, got ${show(findings)}`,
    );
  });

  it('ignores local actions (./.github/actions/...), docker:// images, and commented # uses: lines', () => {
    const yaml = lines(
      'steps:',
      '  - uses: ./.github/actions/setup-node',
      '  - name: Build wasm',
      '    uses: ./.github/actions/build-wasm',
      '  - uses: docker://alpine:3.20',
      '  # - uses: actions/checkout@v4',
      '  # uses: actions/setup-node@main',
    );
    const findings = runCheck(WORKFLOW, yaml);
    assert.deepEqual(
      findings,
      [],
      `local actions, docker:// images, and commented uses: lines in ${WORKFLOW} should be ignored, got ${show(findings)}`,
    );
  });
});

describe('check-workflows: pin-action-sha invalid uses', () => {
  const invalidCases = [
    ['version tag (- uses:)', '      - uses: actions/checkout@v4'],
    ['branch name (uses: without leading dash)', '        uses: actions/checkout@main'],
    ['short 7-char SHA with comment', '      - uses: actions/checkout@3d3c42e # v7.0.1'],
    ['uppercase hex SHA with comment', `      - uses: actions/checkout@${SHA.toUpperCase()} # v7.0.1`],
    ['40-char lowercase SHA missing inline comment', `      - uses: actions/checkout@${SHA}`],
    ['40-char lowercase SHA with empty inline comment (# only)', `      - uses: actions/checkout@${SHA} #   `],
    ['flow-mapping step with unpinned tag', '      - { uses: actions/checkout@v4 }'],
    ['flow-mapping step with no space after opening brace', '      - {uses: actions/checkout@v4}'],
    ['flow-mapping step with 40-char SHA missing comment', `      - { uses: actions/checkout@${SHA} }`],
    ['double-quoted uses key with unpinned tag', '      - "uses": actions/checkout@v4'],
    ['single-quoted uses key with unpinned tag', "      - 'uses': actions/checkout@v4"],
  ];

  for (const [label, usesLine] of invalidCases) {
    it(`flags ${label}`, () => {
      const yaml = lines('jobs:', '  build:', '    steps:', usesLine);
      assertSingleFinding(WORKFLOW, yaml, 4, `${label}: ${usesLine.trim()}`);
    });
  }

  it('flags an unpinned external action before a local action in a multi-entry flow sequence', () => {
    const yaml = lines(
      'jobs:',
      '  build:',
      '    steps: [{ uses: actions/checkout@v4 }, { uses: ./.github/actions/setup }]',
    );
    assertSingleFinding(
      WORKFLOW,
      yaml,
      3,
      'multi-entry flow sequence with unpinned actions/checkout@v4 before local ./.github/actions/setup',
    );
  });

  it('reports every unpinned or uncommented uses: line in a workflow with exact line numbers', () => {
    const yaml = lines(
      'jobs:',
      '  ci:',
      '    steps:',
      `      - uses: actions/checkout@${SHA} # v7.0.1`,
      '      - uses: ./.github/actions/setup',
      '      - uses: actions/setup-node@v4',
      '      # uses: actions/cache@main',
      '      - name: Upload',
      `        uses: actions/upload-artifact@${SHA}`,
      '      - uses: docker://node:22',
      '      - uses: actions/cache@main',
    );
    const findings = runCheck(WORKFLOW, yaml);
    assert.deepEqual(
      findings.map((f) => `${f.rule}@${f.line}`),
      ['pin-action-sha@6', 'pin-action-sha@9', 'pin-action-sha@11'],
      `mixed workflow in ${WORKFLOW} should report only lines 6 (tag), 9 (missing comment), and 11 (branch), got ${show(findings)}`,
    );
  });
});
