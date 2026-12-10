import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

// Regression tests for scripts/lint-css.mjs edge cases: quoted strings,
// url(...) values, and hyphenated CSS custom properties must not trigger
// false positives in no-scale-zero, no-topic-css-class, or no-transition-all.

let checkCssText;
let loadError;
try {
  ({ checkCssText } = await import('./lint-css.mjs'));
} catch (error) {
  loadError = error;
}

const show = (findings) => (findings.length ? JSON.stringify(findings) : '[]');

function runCheck(filePath, content) {
  if (loadError) {
    assert.fail(`could not import scripts/lint-css.mjs: ${loadError.message}`);
  }
  assert.equal(
    typeof checkCssText,
    'function',
    `named export checkCssText from scripts/lint-css.mjs should be a function, got ${typeof checkCssText}`,
  );
  return checkCssText(filePath, content);
}

describe('lint-css: string, URL, and custom-property edge cases', () => {
  const componentFile = 'client/src/components/Badge.module.css';
  const visualiserFile = 'client/src/visualiser/Stage.module.css';

  it('ignores scale(0) inside a quoted content string (no-scale-zero)', () => {
    const css = '.badge::after { content: "scale(0)"; }';
    const findings = runCheck(componentFile, css);
    assert.deepEqual(
      findings,
      [],
      `quoted string in \`${css}\` (${componentFile}) should not trigger no-scale-zero, got ${show(findings)}`,
    );
  });

  it('ignores topic class text inside a quoted content string in visualiser CSS (no-topic-css-class)', () => {
    const css = '.badge::after { content: ".sorting"; }';
    const findings = runCheck(visualiserFile, css);
    assert.deepEqual(
      findings,
      [],
      `quoted string in \`${css}\` (${visualiserFile}) should not trigger no-topic-css-class, got ${show(findings)}`,
    );
  });

  it('ignores scale(0) inside a url(...) value (no-scale-zero)', () => {
    const css = '.icon { background: url("https://example.com/scale(0).svg"); }';
    const findings = runCheck(componentFile, css);
    assert.deepEqual(
      findings,
      [],
      `url(...) value in \`${css}\` (${componentFile}) should not trigger no-scale-zero, got ${show(findings)}`,
    );
  });

  it('ignores hyphenated custom property containing -all- in transition (no-transition-all)', () => {
    const css = '.btn { transition: opacity var(--all-motion-duration); }';
    const findings = runCheck(componentFile, css);
    assert.deepEqual(
      findings,
      [],
      `custom property --all-motion-duration in \`${css}\` (${componentFile}) should not trigger no-transition-all, got ${show(findings)}`,
    );
  });

  it('ignores hyphenated custom property ending in -all in transition (no-transition-all)', () => {
    const css = '.btn { transition: opacity var(--motion-all); }';
    const findings = runCheck(componentFile, css);
    assert.deepEqual(
      findings,
      [],
      `custom property --motion-all in \`${css}\` (${componentFile}) should not trigger no-transition-all, got ${show(findings)}`,
    );
  });

  it('still flags bare all in a comma-separated transition list (no-transition-all control)', () => {
    const css = '.btn { transition: opacity 200ms, all 150ms ease-out; }';
    const findings = runCheck(componentFile, css);
    assert.equal(
      findings.length,
      1,
      `bare \`all\` in \`${css}\` (${componentFile}) should produce 1 no-transition-all finding, got ${findings.length}: ${show(findings)}`,
    );
    const [finding] = findings;
    assert.equal(
      finding.path,
      componentFile,
      `finding.path for \`${css}\` should be ${componentFile}, got ${JSON.stringify(finding.path)}`,
    );
    assert.equal(
      finding.rule,
      'no-transition-all',
      `finding.rule for \`${css}\` should be 'no-transition-all', got ${JSON.stringify(finding.rule)} (findings: ${show(findings)})`,
    );
    assert.equal(
      finding.line,
      1,
      `finding.line for \`${css}\` should be 1, got ${JSON.stringify(finding.line)} (findings: ${show(findings)})`,
    );
    assert.ok(
      typeof finding.message === 'string' && finding.message.trim().length > 0,
      `finding.message for \`${css}\` should be a non-empty string, got ${JSON.stringify(finding.message)}`,
    );
  });
});
