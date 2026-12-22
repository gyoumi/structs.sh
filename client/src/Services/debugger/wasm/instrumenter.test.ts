import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileAndInstrument, compileSession, instrumentProgram } from './instrumenter';
import { runWasi } from './run';

// Needs the instrumenter built first: `pnpm run instrumenter` from the repo root.

const program = (name: string) =>
  readFileSync(new URL(`../../../../../e2e/programs/${name}`, import.meta.url), 'utf8');

const CLANG_TIMEOUT = 60_000;

describe('compileAndInstrument', () => {
  it(
    'gives a program that still runs and prints its output',
    async () => {
      const result = await compileAndInstrument('hello.c', program('hello.c'));
      expect(result, 'hello.c: compile and instrument result').toMatchObject({ ok: true });
      if (!result.ok) return;

      let output = '';
      const { exitCode } = await runWasi(result.wasm, {
        onOutput: (text) => {
          output += text;
        },
      });

      expect(output, 'hello.c instrumented, run without a recorder: output').toBe(
        'hello from structs\n'
      );
      expect(exitCode, 'hello.c instrumented, run without a recorder: exit code').toBe(0);
    },
    CLANG_TIMEOUT
  );

  it(
    'passes compile errors through unchanged',
    async () => {
      const result = await compileAndInstrument('compile_error.c', program('compile_error.c'));

      expect(result, 'compile_error.c: compile and instrument result').toMatchObject({ ok: false });
      if (result.ok) return;
      expect(result.errors, 'compile_error.c: errors, as clang gave them').toContain(
        'undeclared_variable'
      );
    },
    CLANG_TIMEOUT
  );
});

describe('compileSession', () => {
  it(
    'fails when the only operation names a function the source does not define',
    async () => {
      const source = '//@structs op(isnert, "Insert")\nint insert(int root) { return root; }\n';
      const result = await compileSession('typo.c', source);

      expect(
        result,
        'typo.c, whose only op names isnert but which defines insert: compile result'
      ).toMatchObject({ ok: false });
      if (result.ok) return;
      expect(result.errors, 'typo.c: errors, naming isnert').toContain('isnert');
    },
    CLANG_TIMEOUT
  );
});

describe('instrumentProgram', () => {
  it('reports bytes that are not a wasm program as an error', async () => {
    const notWasm = new TextEncoder().encode('int main(void) { return 0; }');

    await expect(
      instrumentProgram(notWasm, ''),
      'instrumentProgram(C source text as bytes): how it settles'
    ).rejects.toThrow(/instrument/i);
  });
});
