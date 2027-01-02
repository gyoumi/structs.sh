import { describe, expect, it } from 'vitest';
import { compileAndInstrument } from './instrumenter';
import { recordRun, Recording } from './recording';
import { readVisualSection, VisualSection } from './visualSection';
import { CLANG_TIMEOUT, describeStep, program, stepsOf } from './__tests__/recordingTestKit';

// The structs.visual section, step 1b in docs/structs-compiler.md, read from
// a program compiled, instrumented and recorded the way the debugger does it.
// Needs the instrumenter built first: `pnpm run instrumenter` from the repo root.

const TREE = '//@structs tree(struct node, value: value, left: left, right: right)';
const INSERT = '//@structs op(insert, "Insert", value: int)';
const ROOT = '    //@structs root(tree)';

/**
 * e2e/programs/bst.c with tree and op(insert) on lines 1 and 2, and root(tree)
 * as the first line of insert's body.
 */
const annotatedBst = (() => {
  const lines = [TREE, INSERT, ...program('bst.c').split('\n')];
  const insertStart = lines.findIndex((line) => line.startsWith('struct node *insert('));
  lines.splice(insertStart + 1, 0, ROOT);
  return lines.join('\n');
})();
const annotatedLines = annotatedBst.split('\n');

/** The same program with each annotation turned into an ordinary comment, on the same line. */
const commentedBst = annotatedBst.replaceAll('//@structs', '// structs');

type Compiled = { section: VisualSection | null; recording: Recording };

const compiled = new Map<string, Promise<Compiled>>();

/** Compiles, instruments and records `source` once, however many tests use it. */
const compile = (what: string, source: string) => {
  let result = compiled.get(source);
  if (!result) {
    result = (async () => {
      const instrumented = await compileAndInstrument('bst.c', source);
      if (!instrumented.ok) {
        throw new Error(`${what}: compile and instrument failed: ${instrumented.errors}`);
      }
      return {
        section: readVisualSection(await WebAssembly.compile(instrumented.wasm)),
        recording: await recordRun(instrumented.wasm),
      };
    })();
    compiled.set(source, result);
  }
  return result;
};

const annotated = () => compile('bst.c with annotations', annotatedBst);
const commented = () => compile('bst.c with its annotations as ordinary comments', commentedBst);

/** insert's definition: from its first line to the first `}` alone on a line after it. */
const insertFrom = annotatedLines.findIndex((line) => line.startsWith('struct node *insert(')) + 1;
const insertTo = annotatedLines.indexOf('}', insertFrom - 1) + 1;
const rootLine = annotatedLines.indexOf(ROOT) + 1;
const insertLines = Array.from(
  { length: insertTo - insertFrom + 1 },
  (_, i) => insertFrom + i
).filter((line) => line !== rootLine);

describe('readVisualSection', () => {
  it(
    'gives the tree, root and operation an annotated BST declares',
    async () => {
      const { section } = await annotated();
      const expected: VisualSection = {
        tree: { struct: 'struct node', value: 'value', left: 'left', right: 'right' },
        root: 'tree',
        list: null,
        array: null,
        start: null,
        operations: [
          {
            function: 'insert',
            label: 'Insert',
            arguments: [{ name: 'value', type: 'int' }],
            params: ['root', 'int'],
            rootAt: 0,
            code: insertLines.map((line) => annotatedLines[line - 1]).join('\n'),
            lines: insertLines,
          },
        ],
      };

      expect(
        section,
        `bst.c with tree and op(insert) on lines 1-2 and root(tree) on line ${rootLine}, inside ` +
          `insert (lines ${insertFrom}-${insertTo}): structs.visual, with insert's code ` +
          `leaving out line ${rootLine}`
      ).toEqual(expected);
    },
    CLANG_TIMEOUT
  );

  it(
    "names the tree's struct as the recording names its heap entries",
    async () => {
      const { section, recording } = await annotated();
      const heapTypes = new Set(
        recording.steps.flatMap((step) => Object.values(step.heap).map((entry) => entry.typeName))
      );

      expect(
        [...heapTypes],
        `annotated bst.c: the typeName of every heap entry recordRun records should be ` +
          `structs.visual's tree.struct, ${JSON.stringify(section?.tree?.struct)}`
      ).toEqual([section?.tree?.struct]);
    },
    CLANG_TIMEOUT
  );

  it(
    "maps every step in insert to a line of insert's code",
    async () => {
      const { section, recording } = await annotated();
      const insert = section?.operations.find((operation) => operation.function === 'insert');
      const codeLines = insert?.code.split('\n') ?? [];
      const { steps } = recording;
      const inInsert = steps.flatMap((step, index) => (step.function === 'insert' ? [index] : []));
      const mismatches = inInsert.flatMap((index) => {
        const { line } = steps[index];
        const shown = insert?.lines.indexOf(line) ?? -1;
        if (shown === -1) return [`${describeStep(steps, index)}: line ${line} isn't in lines`];
        if (codeLines[shown] === annotatedLines[line - 1]) return [];
        return [
          `${describeStep(steps, index)}: code line ${shown + 1} is ` +
            `${JSON.stringify(codeLines[shown])}, source line ${line} is ` +
            `${JSON.stringify(annotatedLines[line - 1])}`,
        ];
      });

      expect(inInsert.length, 'annotated bst.c: steps recorded in insert').toBeGreaterThan(0);
      expect(
        mismatches,
        `annotated bst.c: each step in insert should be on a line in op(insert)'s lines, ` +
          `whose line of code is that source line; op(insert) is ${JSON.stringify(insert)}`
      ).toEqual([]);
    },
    CLANG_TIMEOUT
  );

  it(
    'gives null for a program without annotations',
    async () => {
      const { section } = await commented();

      expect(
        section,
        'bst.c with `// structs ...` comments in place of its annotations: structs.visual'
      ).toBeNull();
    },
    CLANG_TIMEOUT
  );
});

describe('compileAndInstrument with annotations', () => {
  it(
    'records exactly what the program records without them',
    async () => {
      const [withAnnotations, withComments] = await Promise.all([annotated(), commented()]);

      expect(
        stepsOf(withAnnotations.recording),
        'bst.c with annotations: steps, compared with its annotations as ordinary comments'
      ).toEqual(stepsOf(withComments.recording));
      expect(
        withAnnotations.recording,
        'bst.c with annotations: the whole recording (variables, heap, output, end), compared ' +
          'with its annotations as ordinary comments'
      ).toEqual(withComments.recording);
    },
    CLANG_TIMEOUT
  );

  it(
    'fails to compile a program with an annotation it cannot use, naming its line',
    async () => {
      const source = [TREE, '//@structs op(remove, "Delete")', program('bst.c')].join('\n');
      const result = await compileAndInstrument('bst.c', source);

      expect(
        result,
        'bst.c with op(remove) on line 2, a function it does not define: compile result'
      ).toMatchObject({ ok: false });
      if (result.ok) return;
      expect(result.errors, 'bst.c with op(remove) on line 2: errors, naming line 2').toMatch(
        /\bline 2: /
      );
      expect(result.errors, 'bst.c with op(remove) on line 2: errors, naming remove').toContain(
        'remove'
      );
    },
    CLANG_TIMEOUT
  );
});
