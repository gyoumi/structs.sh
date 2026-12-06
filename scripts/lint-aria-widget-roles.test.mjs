import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { ESLint } from 'eslint';

// Regression tests for structs/no-raw-aria-widget-roles in client/eslint.config.mjs:
// raw ARIA widget roles (dialog, alertdialog, menu, listbox, combobox) must be
// rejected whether written as a plain string attribute, a JSXExpressionContainer
// with a string literal, or a JSXExpressionContainer with a static template literal.

const repoRoot = path.resolve(import.meta.dirname, '..');
const clientDir = path.join(repoRoot, 'client');
const probeFile = path.join(clientDir, 'src/ui/Probe.tsx');

const eslint = new ESLint({
  cwd: clientDir,
  overrideConfigFile: path.join(clientDir, 'eslint.config.mjs'),
  overrideConfig: [
    {
      languageOptions: {
        parserOptions: {
          tsconfigRootDir: clientDir,
          projectService: { allowDefaultProject: ['src/ui/Probe.tsx'] },
        },
      },
    },
  ],
});

const show = (messages) =>
  messages.length
    ? JSON.stringify(messages.map(({ ruleId, line, message }) => ({ ruleId, line, message })))
    : '[]';

async function lintRoleViolations(code) {
  const [result] = await eslint.lintText(code, { filePath: probeFile });
  const fatal = result.messages.filter((m) => m.fatal);
  assert.deepEqual(
    fatal,
    [],
    `ESLint failed to parse \`${code}\` at ${probeFile}: ${show(fatal)}`,
  );
  return result.messages.filter((m) => m.ruleId === 'no-restricted-syntax');
}

describe('client/eslint.config.mjs: structs/no-raw-aria-widget-roles', () => {
  const invalidCases = [
    [
      'JSXExpressionContainer with string literal role={\'dialog\'}',
      "export const Modal = () => <div role={'dialog'} />;",
    ],
    [
      'JSXExpressionContainer with static template literal role={`dialog`}',
      'export const Modal = () => <div role={`dialog`} />;',
    ],
    [
      'plain string attribute role="dialog" (control)',
      'export const Modal = () => <div role="dialog" />;',
    ],
  ];

  for (const [label, code] of invalidCases) {
    it(`flags ${label}`, async () => {
      const violations = await lintRoleViolations(code);
      assert.equal(
        violations.length,
        1,
        `${label} (\`${code}\`) in src/ui/Probe.tsx should report 1 no-restricted-syntax violation for raw ARIA widget role, got ${violations.length}: ${show(violations)}`,
      );
      assert.match(
        violations[0].message,
        /raw ARIA widget role|@ui-sdk\/react/,
        `${label} (\`${code}\`) violation message should mention raw ARIA widget role / @ui-sdk/react, got ${JSON.stringify(violations[0].message)}`,
      );
    });
  }

  it('allows non-widget role in JSXExpressionContainer role={\'status\'} (control)', async () => {
    const code = "export const Banner = () => <div role={'status'} />;";
    const violations = await lintRoleViolations(code);
    assert.deepEqual(
      violations,
      [],
      `non-widget role in \`${code}\` (src/ui/Probe.tsx) should produce no no-restricted-syntax violations, got ${show(violations)}`,
    );
  });
});
