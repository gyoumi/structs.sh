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
  // With no operation exported, nothing calls insert, so the linker could drop
  // it and leave no function to check the annotation against.
  it.each([
    ['an unknown annotation', '//@structs opp(insert, "Insert", value: int)', 'opp'],
    ['an op for an undefined function', '//@structs op(isnert, "Insert", value: int)', 'isnert'],
    [
      'a field the struct lacks',
      '//@structs tree(struct node, value: key, left: left, right: right)',
      'key',
    ],
  ])(
    'fails on %s when it is the only annotation, naming its line',
    async (what, annotation, named) => {
      const source = [
        'struct node { int value; struct node *left; struct node *right; };',
        annotation,
        'struct node *insert(struct node *node, int value) { return node; }',
      ].join('\n');
      const result = await compileSession('typo.c', source);

      expect(result, `typo.c with ${what} on line 2: compile result`).toMatchObject({ ok: false });
      if (result.ok) return;
      expect(result.errors, `typo.c with ${what} on line 2: errors, naming the line`).toMatch(
        /\bline 2: /
      );
      expect(result.errors, `typo.c with ${what}: errors, naming ${named}`).toContain(named);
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
