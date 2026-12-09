import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

let oneStageValue;
let loadError;
try {
  oneStageValue = (await import('./lint-one-stage-value.mjs')).default;
} catch (error) {
  loadError = error;
}

const lines = (...rows) => rows.join('\n');

const aliasConstituentValid = [
  {
    name: "flatStageWithNullables: type Count = number; type RunStage = Count | 'running' is not all string literals once resolved, so interface Bad { stage: RunStage; data?: string; error?: string } must pass with 0 errors",
    code: lines(
      'type Count = number;',
      "type RunStage = Count | 'running';",
      'interface Bad { stage: RunStage; data?: string; error?: string }',
    ),
  },
  {
    name: "flatStageWithNullables: type Idle = { kind: 'idle' }; type RunStage = Idle | 'running' mixes an object type into the union, so interface Bad { stage: RunStage; data?: string; error?: string } must pass with 0 errors",
    code: lines(
      "type Idle = { kind: 'idle' };",
      "type RunStage = Idle | 'running';",
      'interface Bad { stage: RunStage; data?: string; error?: string }',
    ),
  },
];

const aliasConstituentInvalid = [
  {
    name: "flatStageWithNullables (control): type RunStage = 'idle' | 'running' inline; interface Bad { stage: RunStage; data?: string; error?: string } reports stage with fields 'data, error'",
    code: lines("type RunStage = 'idle' | 'running';", 'interface Bad { stage: RunStage; data?: string; error?: string }'),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'stage', fields: 'data, error' } }],
  },
  {
    name: "flatStageWithNullables: type Idle = 'idle'; type RunStage = Idle | 'running' (alias member resolved to a string literal); interface Bad { stage: RunStage; data?: string; error?: string } must report stage with fields 'data, error'",
    code: lines(
      "type Idle = 'idle';",
      "type RunStage = Idle | 'running';",
      'interface Bad { stage: RunStage; data?: string; error?: string }',
    ),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'stage', fields: 'data, error' } }],
  },
  {
    name: "flatStageWithNullables: three-level alias chain type A = 'a'; type B = A | 'b'; type C = B | 'c'; type S = { status: C; x?: number; y: string | null } must report status with fields 'x, y'",
    code: lines(
      "type A = 'a';",
      "type B = A | 'b';",
      "type C = B | 'c';",
      'type S = { status: C; x?: number; y: string | null };',
    ),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'status', fields: 'x, y' } }],
  },
  {
    name: "flatStageWithNullables: alias member that is itself a union, type Waiting = 'idle' | 'paused'; type RunStage = Waiting | 'running'; class Runner { phase: RunStage = 'idle'; data?: string; error: string | null = null } must report phase with fields 'data, error'",
    code: lines(
      "type Waiting = 'idle' | 'paused';",
      "type RunStage = Waiting | 'running';",
      "class Runner { phase: RunStage = 'idle'; data?: string; error: string | null = null }",
    ),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'phase', fields: 'data, error' } }],
  },
];

const typeParameterValid = [
  {
    name: "flatStageWithNullables: outer type State = 'idle' | 'ready' is shadowed by type parameter interface Props<State> { state: State; className?: string; onClose?: () => void }, so it must pass with 0 errors",
    code: lines(
      "type State = 'idle' | 'ready';",
      'interface Props<State> { state: State; className?: string; onClose?: () => void }',
    ),
  },
  {
    name: "flatStageWithNullables: outer type State = 'idle' | 'ready' is shadowed by type parameter type P<State> = { state: State; a?: string; b?: string }, so it must pass with 0 errors",
    code: lines("type State = 'idle' | 'ready';", 'type P<State> = { state: State; a?: string; b?: string };'),
  },
  {
    name: "flatStageWithNullables: outer type State = 'idle' | 'ready' is shadowed by type parameter class Store<State> { state!: State; a?: string; b: string | null = null }, so it must pass with 0 errors",
    code: lines("type State = 'idle' | 'ready';", 'class Store<State> { state!: State; a?: string; b: string | null = null }'),
  },
  {
    name: "flatStageWithNullables: type parameter named like a stage type (interface Props<LoadStatus> { status: LoadStatus; a?: string; b?: string }, with outer type LoadStatus = 'idle' | 'done') is a generic, not a stage, so it must pass with 0 errors",
    code: lines(
      "type LoadStatus = 'idle' | 'done';",
      'interface Props<LoadStatus> { status: LoadStatus; a?: string; b?: string }',
    ),
  },
];

const typeParameterInvalid = [
  {
    name: "flatStageWithNullables (control): no type parameter, so outer type State = 'idle' | 'ready' applies to interface Props { state: State; className?: string; onClose?: () => void } and reports state with fields 'className, onClose'",
    code: lines(
      "type State = 'idle' | 'ready';",
      'interface Props { state: State; className?: string; onClose?: () => void }',
    ),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'state', fields: 'className, onClose' } }],
  },
  {
    name: "flatStageWithNullables (control): no type parameter, so outer type State = 'idle' | 'ready' applies to type P = { state: State; a?: string; b?: string } and reports state with fields 'a, b'",
    code: lines("type State = 'idle' | 'ready';", 'type P = { state: State; a?: string; b?: string };'),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'state', fields: 'a, b' } }],
  },
  {
    name: "flatStageWithNullables (control): no type parameter, so outer type State = 'idle' | 'ready' applies to class Store { state!: State; a?: string; b: string | null = null } and reports state with fields 'a, b'",
    code: lines("type State = 'idle' | 'ready';", 'class Store { state!: State; a?: string; b: string | null = null }'),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'state', fields: 'a, b' } }],
  },
  {
    name: "flatStageWithNullables: the type parameter only shadows inside its own declaration; interface Props<State> {...} next to interface Other { state: State; a?: string; b?: string } still resolves the outer type State = 'idle' | 'ready' for Other, reporting exactly once (on Other) with fields 'a, b'",
    code: lines(
      "type State = 'idle' | 'ready';",
      'interface Props<State> { state: State; className?: string; onClose?: () => void }',
      'interface Other { state: State; a?: string; b?: string }',
    ),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'state', fields: 'a, b' }, line: 3 }],
  },
];

const aliasTypeArgumentValid = [
  {
    name: "mixedLifecycleHooks: type Name = string (non-nullable alias); useState(false) + useState<Name>('') in one component must pass with 0 errors",
    code: lines(
      'type Name = string;',
      'function Form() {',
      '  const [loading, setLoading] = useState(false);',
      "  const [name, setName] = useState<Name>('');",
      '  return [loading, setLoading, name, setName];',
      '}',
    ),
  },
];

const aliasTypeArgumentInvalid = [
  {
    name: "mixedLifecycleHooks (control): inline useState(false) + useState<string | null>(null) in one component reports names 'loading, error'",
    code: lines(
      'function Form() {',
      '  const [loading, setLoading] = useState(false);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks', data: { names: 'loading, error' } }],
  },
  {
    name: "mixedLifecycleHooks: type ErrorValue = string | null (nullable alias); useState(false) + useState<ErrorValue>(null) in one component must report names 'loading, error'",
    code: lines(
      'type ErrorValue = string | null;',
      'function Form() {',
      '  const [loading, setLoading] = useState(false);',
      '  const [error, setError] = useState<ErrorValue>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks', data: { names: 'loading, error' } }],
  },
  {
    name: "mixedLifecycleHooks: alias of an alias (type Err = string | null; type ErrorValue = Err); useState(false) + useState<ErrorValue>(null) must report names 'loading, error'",
    code: lines(
      'type Err = string | null;',
      'type ErrorValue = Err;',
      'function Form() {',
      '  const [loading, setLoading] = useState(false);',
      '  const [error, setError] = useState<ErrorValue>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks', data: { names: 'loading, error' } }],
  },
  {
    name: "mixedLifecycleHooks: nullable alias declared inside the component (type ErrorValue = string | undefined); useState(false) + useState<ErrorValue>(undefined) must report names 'loading, error'",
    code: lines(
      'function Form() {',
      '  type ErrorValue = string | undefined;',
      '  const [loading, setLoading] = useState(false);',
      '  const [error, setError] = useState<ErrorValue>(undefined);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks', data: { names: 'loading, error' } }],
  },
];

const valid = [...aliasConstituentValid, ...typeParameterValid, ...aliasTypeArgumentValid];
const invalid = [...aliasConstituentInvalid, ...typeParameterInvalid, ...aliasTypeArgumentInvalid];

const ruleTester = new RuleTester({
  languageOptions: { parser: tseslint.parser },
  linterOptions: { reportUnusedDisableDirectives: 'off' },
});

if (loadError || !oneStageValue) {
  describe('one-stage-value (review round 4: aliases and type parameters)', () => {
    for (const { name } of [...valid, ...invalid]) {
      it(name, () =>
        assert.fail(
          `could not load default export from scripts/lint-one-stage-value.mjs, so this case could not run: ${loadError?.message ?? 'default export is missing'}`,
        ),
      );
    }
  });
} else {
  ruleTester.run('one-stage-value (review round 4: aliases and type parameters)', oneStageValue, { valid, invalid });
}
