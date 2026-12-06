import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import { createDisableDirectiveLinter } from './check-exhaustive-deps-disables.mjs';

const repoRoot = path.resolve(import.meta.dirname, '..');
const clientDir = path.resolve(repoRoot, 'client');
const strictTsxFilePath = path.resolve(clientDir, 'src/ui/Probe.tsx');

const eslint = createDisableDirectiveLinter(clientDir);

const lines = (...rows) => rows.join('\n');

async function lintStrictFile(code) {
  const [result] = await eslint.lintText(code, { filePath: strictTsxFilePath });
  const fatal = result.messages.filter((message) => message.fatal);
  assert.equal(
    fatal.length,
    0,
    `createDisableDirectiveLinter() failed to parse test snippet at ${strictTsxFilePath}: ${JSON.stringify(fatal)}`,
  );
  return result.messages;
}

const guardErrors = (messages) =>
  messages.filter((message) => message.ruleId === 'structs/no-exhaustive-deps-disable');

describe('check-exhaustive-deps-disables integration (noInlineConfig: true)', () => {
  it('fails with structs/no-exhaustive-deps-disable on blanket /* eslint-disable */', async () => {
    const code = lines(
      "import { useEffect } from 'react';",
      '/* eslint-disable */',
      'export const Probe = ({ x }: { x: number }) => {',
      '  useEffect(() => {',
      '    console.log(x);',
      '  }, []);',
      '  return null;',
      '};',
    );
    const messages = await lintStrictFile(code);
    const matches = guardErrors(messages);
    assert.ok(
      matches.length >= 1,
      `blanket /* eslint-disable */ in strict folder (${strictTsxFilePath}): expected >= 1 structs/no-exhaustive-deps-disable error, got ${matches.length} (all messages: ${JSON.stringify(messages)})`,
    );
    assert.equal(
      matches[0].severity,
      2,
      `blanket /* eslint-disable */: expected error severity (2), got ${matches[0].severity}`,
    );
  });

  it('fails with structs/no-exhaustive-deps-disable on blanket // eslint-disable-next-line before }, []);', async () => {
    const code = lines(
      "import { useEffect } from 'react';",
      'export const Probe = ({ x }: { x: number }) => {',
      '  useEffect(() => {',
      '    console.log(x);',
      '    // eslint-disable-next-line',
      '  }, []);',
      '  return null;',
      '};',
    );
    const messages = await lintStrictFile(code);
    const matches = guardErrors(messages);
    assert.ok(
      matches.length >= 1,
      `blanket // eslint-disable-next-line before }, []); in strict folder (${strictTsxFilePath}): expected >= 1 structs/no-exhaustive-deps-disable error, got ${matches.length} (all messages: ${JSON.stringify(messages)})`,
    );
    assert.equal(
      matches[0].severity,
      2,
      `blanket // eslint-disable-next-line: expected error severity (2), got ${matches[0].severity}`,
    );
  });

  it('fails with structs/no-exhaustive-deps-disable on self-disabling /* eslint-disable structs/no-exhaustive-deps-disable, react-hooks/exhaustive-deps */', async () => {
    const code = lines(
      "import { useEffect } from 'react';",
      '/* eslint-disable structs/no-exhaustive-deps-disable, react-hooks/exhaustive-deps */',
      'export const Probe = ({ x }: { x: number }) => {',
      '  useEffect(() => {',
      '    console.log(x);',
      '  }, []);',
      '  return null;',
      '};',
    );
    const messages = await lintStrictFile(code);
    const matches = guardErrors(messages);
    assert.ok(
      matches.length >= 1,
      `self-disabling /* eslint-disable structs/no-exhaustive-deps-disable, react-hooks/exhaustive-deps */ in strict folder (${strictTsxFilePath}): expected >= 1 structs/no-exhaustive-deps-disable error, got ${matches.length} (all messages: ${JSON.stringify(messages)})`,
    );
    assert.equal(
      matches[0].severity,
      2,
      `self-disabling comment: expected error severity (2), got ${matches[0].severity}`,
    );
  });

  it('fails with structs/no-exhaustive-deps-disable on blanket // eslint-disable-line', async () => {
    const code = lines(
      "import { useEffect } from 'react';",
      'export const Probe = ({ x }: { x: number }) => {',
      '  useEffect(() => {',
      '    console.log(x);',
      '  }, []); // eslint-disable-line',
      '  return null;',
      '};',
    );
    const messages = await lintStrictFile(code);
    const matches = guardErrors(messages);
    assert.ok(
      matches.length >= 1,
      `blanket // eslint-disable-line in strict folder (${strictTsxFilePath}): expected >= 1 structs/no-exhaustive-deps-disable error, got ${matches.length} (all messages: ${JSON.stringify(messages)})`,
    );
    assert.equal(
      matches[0].severity,
      2,
      `blanket // eslint-disable-line: expected error severity (2), got ${matches[0].severity}`,
    );
  });

  it('fails with structs/no-exhaustive-deps-disable on inline /* eslint "react-hooks/exhaustive-deps": "off" */', async () => {
    const code = lines(
      "import { useEffect } from 'react';",
      '/* eslint "react-hooks/exhaustive-deps": "off" */',
      'export const Probe = ({ x }: { x: number }) => {',
      '  useEffect(() => {',
      '    console.log(x);',
      '  }, []);',
      '  return null;',
      '};',
    );
    const messages = await lintStrictFile(code);
    const matches = guardErrors(messages);
    assert.ok(
      matches.length >= 1,
      `inline /* eslint "react-hooks/exhaustive-deps": "off" */ in strict folder (${strictTsxFilePath}): expected >= 1 structs/no-exhaustive-deps-disable error, got ${matches.length} (all messages: ${JSON.stringify(messages)})`,
    );
    assert.equal(
      matches[0].severity,
      2,
      `inline rule-config disabling exhaustive-deps: expected error severity (2), got ${matches[0].severity}`,
    );
  });

  it('fails with structs/no-exhaustive-deps-disable on inline /* eslint "structs/no-exhaustive-deps-disable": "off", "react-hooks/exhaustive-deps": 0 */', async () => {
    const code = lines(
      "import { useEffect } from 'react';",
      '/* eslint "structs/no-exhaustive-deps-disable": "off", "react-hooks/exhaustive-deps": 0 */',
      'export const Probe = ({ x }: { x: number }) => {',
      '  useEffect(() => {',
      '    console.log(x);',
      '  }, []);',
      '  return null;',
      '};',
    );
    const messages = await lintStrictFile(code);
    const matches = guardErrors(messages);
    assert.ok(
      matches.length >= 1,
      `inline /* eslint "structs/no-exhaustive-deps-disable": "off", "react-hooks/exhaustive-deps": 0 */ in strict folder (${strictTsxFilePath}): expected >= 1 structs/no-exhaustive-deps-disable error, got ${matches.length} (all messages: ${JSON.stringify(messages)})`,
    );
    assert.equal(
      matches[0].severity,
      2,
      `self-disabling inline rule-config comment: expected error severity (2), got ${matches[0].severity}`,
    );
  });

  it('produces 0 errors for specific unrelated disable comments and string literals containing /* eslint-disable */', async () => {
    const code = lines(
      '// eslint-disable-next-line @typescript-eslint/no-use-before-define',
      'export const getProbeLabel = () => LABEL;',
      "const LABEL = '/* eslint-disable */';",
    );
    const messages = await lintStrictFile(code);
    assert.equal(
      messages.length,
      0,
      `unrelated disable (@typescript-eslint/no-use-before-define) and string literal '/* eslint-disable */': expected 0 messages from createDisableDirectiveLinter(), got ${messages.length} (${JSON.stringify(messages)})`,
    );
  });

  it('client/package.json lint script runs check-exhaustive-deps-disables.mjs', () => {
    const pkgPath = path.resolve(clientDir, 'package.json');
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    const lintScript = pkg.scripts?.lint ?? '';
    assert.match(
      lintScript,
      /check-exhaustive-deps-disables\.mjs/,
      `client/package.json scripts.lint must run check-exhaustive-deps-disables.mjs; actual scripts.lint: ${JSON.stringify(lintScript)}`,
    );
  });
});
