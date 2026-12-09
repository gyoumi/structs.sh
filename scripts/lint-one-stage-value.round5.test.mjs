import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Linter, RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

let oneStageValue;
let noExhaustiveDepsDisable;
let loadError;
try {
  const mod = await import('./lint-one-stage-value.mjs');
  oneStageValue = mod.default;
  noExhaustiveDepsDisable = mod.noExhaustiveDepsDisable;
} catch (error) {
  loadError = error;
}

const lines = (...rows) => rows.join('\n');

const noExhaustiveDepsValid = [
  {
    name: 'noExhaustiveDepsDisable (control): inline /* eslint no-console: "off" -- fine */ turns off an unrelated rule with a -- description, so it must pass with 0 errors',
    code: lines('/* eslint no-console: "off" -- fine */', "console.log('ok');"),
  },
];

const noExhaustiveDepsInvalid = [
  {
    name: 'noExhaustiveDepsDisable: inline /* eslint "react-hooks/exhaustive-deps": "off" -- temporary */ still applies the config despite the -- description, so it must report noExhaustiveDepsDisable on line 1',
    code: lines('/* eslint "react-hooks/exhaustive-deps": "off" -- temporary */', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable', line: 1 }],
  },
  {
    name: 'noExhaustiveDepsDisable: inline /* eslint react-hooks/exhaustive-deps: 0 -- why */ (unquoted, numeric off, -- description) must report noExhaustiveDepsDisable on line 1',
    code: lines('/* eslint react-hooks/exhaustive-deps: 0 -- why */', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable', line: 1 }],
  },
  {
    name: 'noExhaustiveDepsDisable (control): // eslint-disable-next-line react-hooks/exhaustive-deps -- reason must report noExhaustiveDepsDisable on line 1',
    code: lines('// eslint-disable-next-line react-hooks/exhaustive-deps -- reason', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable', line: 1 }],
  },
];

const mixedHooksValid = [
  {
    name: 'mixedLifecycleHooks (control): type Count = number (non-nullable, non-boolean alias); useState<Count>(0) + one useState<string | null>(null), checkMultipleNullableStates off, is a single lifecycle hook and must pass with 0 errors',
    code: lines(
      'type Count = number;',
      'function Counter() {',
      '  const [count, setCount] = useState<Count>(0);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [count, setCount, error, setError];',
      '}',
    ),
  },
];

const mixedHooksInvalid = [
  {
    name: "mixedLifecycleHooks (control): inline useState<boolean>(false) + useState<string | null>(null) in one component reports names 'loading, error'",
    code: lines(
      'function Loader() {',
      '  const [loading, setLoading] = useState<boolean>(false);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks', data: { names: 'loading, error' } }],
  },
  {
    name: "mixedLifecycleHooks: type Flag = boolean; useState<Flag>(false) + useState<string | null>(null) in one component must report names 'loading, error' (the alias is a boolean flag)",
    code: lines(
      'type Flag = boolean;',
      'function Loader() {',
      '  const [loading, setLoading] = useState<Flag>(false);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks', data: { names: 'loading, error' } }],
  },
  {
    name: "mixedLifecycleHooks: type Flag = boolean | undefined; useState<Flag>(false) + useState<string | null>(null) in one component must report names 'loading, error' (the alias is a boolean flag)",
    code: lines(
      'type Flag = boolean | undefined;',
      'function Loader() {',
      '  const [loading, setLoading] = useState<Flag>(false);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks', data: { names: 'loading, error' } }],
  },
];

const flatStageValid = [
  {
    name: "flatStageWithNullables (control): type Text = string (non-nullable alias); interface X { stage: 'a' | 'b'; data: Text; error: Text } has no nullable fields, so it must pass with 0 errors",
    code: lines('type Text = string;', "interface X { stage: 'a' | 'b'; data: Text; error: Text }"),
  },
];

const flatStageInvalid = [
  {
    name: "flatStageWithNullables (control): inline interface Loader { stage: 'idle' | 'done'; data: string | null; error: string | null } reports stage with fields 'data, error'",
    code: "interface Loader { stage: 'idle' | 'done'; data: string | null; error: string | null }",
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'stage', fields: 'data, error' } }],
  },
  {
    name: "flatStageWithNullables: type MaybeString = string | null; interface Loader { stage: 'idle' | 'done'; data: MaybeString; error: MaybeString } must report stage with fields 'data, error'",
    code: lines('type MaybeString = string | null;', "interface Loader { stage: 'idle' | 'done'; data: MaybeString; error: MaybeString }"),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'stage', fields: 'data, error' } }],
  },
  {
    name: "flatStageWithNullables: class properties typed through a nullable alias, type MaybeString = string | null; class Loader { stage: 'idle' | 'done' = 'idle'; data: MaybeString = null; error: MaybeString = null } must report stage with fields 'data, error'",
    code: lines(
      'type MaybeString = string | null;',
      "class Loader { stage: 'idle' | 'done' = 'idle'; data: MaybeString = null; error: MaybeString = null }",
    ),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'stage', fields: 'data, error' } }],
  },
  {
    name: "flatStageWithNullables: alias of a nullable alias, type Maybe = string | undefined; type MaybeString = Maybe; type Loader = { status: 'idle' | 'done'; data: MaybeString; error: MaybeString } must report status with fields 'data, error'",
    code: lines(
      'type Maybe = string | undefined;',
      'type MaybeString = Maybe;',
      "type Loader = { status: 'idle' | 'done'; data: MaybeString; error: MaybeString };",
    ),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'status', fields: 'data, error' } }],
  },
];

const ruleTester = new RuleTester({
  languageOptions: { parser: tseslint.parser },
  linterOptions: { reportUnusedDisableDirectives: 'off' },
});

const oneStageValid = [...mixedHooksValid, ...flatStageValid];
const oneStageInvalid = [...mixedHooksInvalid, ...flatStageInvalid];

if (loadError || !oneStageValue) {
  describe('one-stage-value (review round 5: aliases in lifecycle hooks and nullable fields)', () => {
    for (const { name } of [...oneStageValid, ...oneStageInvalid]) {
      it(name, () =>
        assert.fail(
          `could not load default export from scripts/lint-one-stage-value.mjs, so this case could not run: ${loadError?.message ?? 'default export is missing'}`,
        ),
      );
    }
  });
} else {
  ruleTester.run('one-stage-value (review round 5: aliases in lifecycle hooks and nullable fields)', oneStageValue, {
    valid: oneStageValid,
    invalid: oneStageInvalid,
  });
}

const guardLinter = new Linter();
const guardConfig = noExhaustiveDepsDisable
  ? [
      {
        languageOptions: { parser: tseslint.parser },
        plugins: { structs: { rules: { 'no-exhaustive-deps-disable': noExhaustiveDepsDisable } } },
        rules: { 'structs/no-exhaustive-deps-disable': 'error' },
      },
    ]
  : [];
const summarise = (messages) => JSON.stringify(messages.map(({ ruleId, messageId, line, message }) => ({ ruleId, messageId, line, message })));

describe('no-exhaustive-deps-disable (review round 5: -- descriptions on inline configs)', () => {
  for (const { name, code } of noExhaustiveDepsValid) {
    it(name, () => {
      if (loadError || !noExhaustiveDepsDisable) {
        assert.fail(`named export noExhaustiveDepsDisable is missing from scripts/lint-one-stage-value.mjs, so this case could not run: ${loadError?.message ?? 'export is undefined'}`);
      }
      const messages = guardLinter.verify(code, guardConfig, { allowInlineConfig: false });
      assert.equal(messages.length, 0, `${name}\n  code: ${JSON.stringify(code)}\n  expected 0 messages, got ${messages.length}: ${summarise(messages)}`);
    });
  }
  for (const { name, code, errors } of noExhaustiveDepsInvalid) {
    it(name, () => {
      if (loadError || !noExhaustiveDepsDisable) {
        assert.fail(`named export noExhaustiveDepsDisable is missing from scripts/lint-one-stage-value.mjs, so this case could not run: ${loadError?.message ?? 'export is undefined'}`);
      }
      const messages = guardLinter.verify(code, guardConfig, { allowInlineConfig: false });
      assert.deepEqual(
        messages.map(({ messageId, line }) => ({ messageId, line })),
        errors,
        `${name}\n  code: ${JSON.stringify(code)}\n  expected ${JSON.stringify(errors)}, got ${messages.length} message(s): ${summarise(messages)}`,
      );
    });
  }
});
