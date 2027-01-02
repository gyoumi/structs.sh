import { beforeAll, describe, expect, it } from 'vitest';
import { compileAndInstrument } from './instrumenter';
import { recordRun, type Recording, type Step } from './recording';
import { NULL_DEREFERENCE_MESSAGE } from './run';
import { CLANG_TIMEOUT, nodeProgram, record, stepsOf } from './__tests__/recordingTestKit';

// step.reads, "Reads in a recording" (step 1c) in docs/structs-compiler.md:
// the heap allocations each step's statement read from, each once, in the
// order first read, as the allocation's start written like step.heap's keys.
// Needs the instrumenter built first: `pnpm run instrumenter` from the repo root.

const READS_LINES = [
  '#include <stdlib.h>', // 1
  '', // 2
  'struct node {', // 3
  '    int value;', // 4
  '    struct node *left;', // 5
  '    struct node *right;', // 6
  '};', // 7
  '', // 8
  'int global = 7;', // 9
  '', // 10
  'struct node *make(int value) {', // 11
  '    struct node *n = malloc(sizeof(struct node));', // 12
  '    n->value = value;', // 13
  '    n->left = NULL;', // 14
  '    n->right = NULL;', // 15
  '    return n;', // 16
  '}', // 17
  '', // 18
  'int count(struct node *n) {', // 19
  '    if (n == NULL)', // 20
  '        return 0;', // 21
  '    return 1 + count(n->left) + count(n->right);', // 22
  '}', // 23
  '', // 24
  'int peek(struct node *p) {', // 25
  '    return p->value;', // 26
  '}', // 27
  '', // 28
  'int main(void) {', // 29
  '    struct node *a = make(1);', // 30
  '    struct node *b = make(2);', // 31
  '    struct node *c = make(3);', // 32
  '    int local = 4;', // 33
  '    int order = b->value && a->value && b->value && c->value;', // 34
  '    int mixed = local + global + c->value;', // 35
  '    int after = peek(a) + b->value;', // 36
  '    a->left = make(10);', // 37
  '    a->right = make(30);', // 38
  '    int counted = count(a);', // 39
  '    struct node *pool = malloc(3 * sizeof(struct node));', // 40
  '    pool[2].value = 5;', // 41
  '    int last = pool[2].value;', // 42
  '    int *numbers = malloc(10 * sizeof(int));', // 43
  '    numbers[7] = 1;', // 44
  '    int seventh = numbers[7];', // 45
  '    b->right = c;', // 46
  '    int sum = 0;', // 47
  '    for (struct node *p = a; p != NULL; p = p->right) sum += p->value;', // 48
  '    for (struct node *q = b; q != NULL; q = q->right)', // 49
  '        sum += q->value;', // 50
  '    int x = c->value; x += a->value; x += c->value;', // 51
  '    free(c);', // 52
  '    int stale = c->value + b->value;', // 53
  '    return 0;', // 54
  '}', // 55
];

let recording: Recording;

/** "line 34 (int order = ...)", for messages. */
const describeLine = (line: number) => `line ${line} (${READS_LINES[line - 1].trim()})`;

/** main's steps on `line`, failing with every step if there is none. */
const mainStepsOn = (line: number) => {
  const steps = recording.steps.filter((s) => s.function === 'main' && s.line === line);
  if (steps.length === 0)
    throw new Error(
      `reads.c: no step on ${describeLine(line)}; steps: ${stepsOf(recording).join(', ')}`
    );
  return steps;
};

/** A pointer variable's value on a step: the address it holds, as "0x...". */
const pointer = (step: Step, variable: string) => {
  const value = step.variables[variable]?.value;
  if (typeof value !== 'string')
    throw new Error(`no pointer ${variable} on ${step.function}:${step.line}`);
  return value;
};

/** The nodes the program made, by the name main gives them, read from main's variables. */
const nodes = () => {
  const step = mainStepsOn(53)[0];
  const a = step.heap[pointer(step, 'a')];
  return {
    a: pointer(step, 'a'),
    b: pointer(step, 'b'),
    c: pointer(step, 'c'),
    left: a.value.left.value as string,
    right: a.value.right.value as string,
    pool: pointer(step, 'pool'),
    numbers: pointer(step, 'numbers'),
  };
};

/** Reads written with the names main gives the nodes, so a message says "a" not "0x10280". */
const named = (reads: string[] | undefined) => {
  if (!Array.isArray(reads)) return [`step.reads is ${JSON.stringify(reads)}`];
  const names = Object.entries(nodes());
  return reads.map((address) => names.find(([, at]) => at === address)?.[0] ?? address);
};

/** The reads of main's first step on `line`, by name. */
const readsOn = (line: number) => named(mainStepsOn(line)[0].reads);

describe('recordRun: step.reads', () => {
  beforeAll(async () => {
    recording = await record('reads.c', `${READS_LINES.join('\n')}\n`);
    expect(recording.end, 'reads.c: how it ended').toEqual({ exitCode: 0 });
  }, CLANG_TIMEOUT);

  it('lists each allocation read once, in the order first read', () => {
    expect(
      readsOn(34),
      `reads.c ${describeLine(34)}: reads, as main's names for the nodes`
    ).toEqual(['b', 'a', 'c']);
  });

  it('leaves out reads of locals and globals', () => {
    expect(readsOn(35), `reads.c ${describeLine(35)}: reads`).toEqual(['c']);
    expect(
      readsOn(39),
      `reads.c ${describeLine(39)}, where a is a local passed by value: reads`
    ).toEqual([]);
    expect(readsOn(41), `reads.c ${describeLine(41)}, a store: reads`).toEqual([]);
  });

  it('keeps a read made after a call returns on the caller’s step', () => {
    expect(
      readsOn(36),
      `reads.c ${describeLine(36)}: main's reads, b->value read after peek returns`
    ).toEqual(['b']);
    const peeks = recording.steps.filter((s) => s.function === 'peek');
    expect(
      peeks.map((s) => `peek:${s.line} ${JSON.stringify(named(s.reads))}`),
      'reads.c, peek(a) called from line 36: its steps and their reads'
    ).toEqual(['peek:26 ["a"]']);
  });

  it('keeps n->right on the step of count’s return line in that call (the spec’s count example)', () => {
    const counts = recording.steps.filter((s) => s.function === 'count');
    const asText = (s: Step) =>
      `count(n=${named([pointer(s, 'n')])[0]}):${s.line}@${s.depth} ${JSON.stringify(named(s.reads))}`;
    const expected = counts.map((s) => {
      const n = pointer(s, 'n');
      const reads = s.line === 22 ? [n] : [];
      return asText({ ...s, reads });
    });
    expect(
      counts.map(asText),
      'reads.c, count(a) from line 39 with a->left and a->right leaves: each count step as count(n=<node>):line@depth [reads]; ' +
        `only line 22 (${READS_LINES[21].trim()}) reads, and only its own n`
    ).toEqual(expected);
    expect(counts.length, 'reads.c: count steps recorded').toBe(21);
  });

  it('records a read inside an allocation larger than a node as the allocation’s start', () => {
    expect(readsOn(42), `reads.c ${describeLine(42)}, pool holding 3 nodes: reads`).toEqual([
      'pool',
    ]);
    expect(readsOn(45), `reads.c ${describeLine(45)}, numbers holding 10 ints: reads`).toEqual([
      'numbers',
    ]);
  });

  it('gathers every read of a loop on one line onto its one step', () => {
    expect(mainStepsOn(48).length, `reads.c ${describeLine(48)}: steps on it`).toBe(1);
    expect(readsOn(48), `reads.c ${describeLine(48)}, walking a then a->right: reads`).toEqual([
      'a',
      'right',
    ]);
  });

  it('starts a fresh list each time a line runs again as a new step', () => {
    const steps = recording.steps.filter(
      (s) => s.function === 'main' && (s.line === 49 || s.line === 50)
    );
    expect(
      steps.map((s) => `${s.line} ${JSON.stringify(named(s.reads))}`),
      `reads.c, the loop over b and c on ${describeLine(49)} and ${describeLine(50)}: each step's line and reads`
    ).toEqual(['49 []', '50 ["b"]', '49 ["b"]', '50 ["c"]', '49 ["c"]']);
  });

  it('puts the reads of several statements on one line onto its one step, each once', () => {
    expect(readsOn(51), `reads.c ${describeLine(51)}: reads`).toEqual(['c', 'a']);
  });

  it('leaves out reads of freed memory', () => {
    expect(readsOn(53), `reads.c ${describeLine(53)}, c freed on line 52: reads`).toEqual(['b']);
  });
});

describe('recordRun: step.reads at a NULL dereference', () => {
  it(
    'keeps the reads made before it, and records none for it',
    async () => {
      const body = [
        '    struct node *a = malloc(sizeof(struct node));', // 5
        '    a->value = 1;', // 6
        '    struct node *p = NULL;', // 7
        '    int v = a->value && p->value;', // 8
      ].join('\n');
      const crashed = await record('null_read.c', nodeProgram(body));
      const last = crashed.steps.at(-1)!;
      expect(crashed.end, 'null_read.c, p->value with p NULL on line 8: end').toEqual({
        crashed: NULL_DEREFERENCE_MESSAGE,
      });
      expect(last.line, 'null_read.c: line of the last step').toBe(8);
      expect(
        last.reads,
        'null_read.c line 8 (int v = a->value && p->value;): reads, a only'
      ).toEqual([pointer(last, 'a')]);
    },
    CLANG_TIMEOUT
  );
});

describe('recordRun: step.reads and the size limit', () => {
  // The two programs differ only in line 6: one reads 300 separate ints on
  // the heap there, the other none. Their variables, heap and steps are the
  // same, so only the reads can make one recording bigger.
  const cells = (read: string) =>
    [
      '#include <stdlib.h>',
      'int *cells[300];',
      'int main(void) {',
      '    int total = 0;',
      '    for (int i = 0; i < 300; i++) { cells[i] = malloc(sizeof(int)); *cells[i] = i; }',
      `    for (int i = 0; i < 300; i++) total += ${read};`,
      '    return total == 44850 ? 0 : 1;',
      '}',
    ].join('\n');

  it(
    'counts reads towards it',
    async () => {
      const [withoutReads, withReads] = await Promise.all(
        [cells('i'), cells('*cells[i]')].map(async (source) => {
          const compiled = await compileAndInstrument('cells.c', source);
          if (!compiled.ok) throw new Error(compiled.errors);
          return compiled.wasm;
        })
      );
      expect(
        (await recordRun(withReads)).end,
        'cells.c reading *cells[i]: end with default limits'
      ).toEqual({
        exitCode: 0,
      });

      /** The smallest size limit the program reading no heap fits in, between low and high. */
      const smallestFit = async (low: number, high: number): Promise<number> => {
        if (low >= high) return low;
        const middle = Math.floor((low + high) / 2);
        const { end } = await recordRun(withoutReads, { sizeLimit: middle });
        return 'exitCode' in end ? smallestFit(low, middle) : smallestFit(middle + 1, high);
      };
      const low = await smallestFit(1, 1_000_000);
      const fits = (await recordRun(withoutReads, { sizeLimit: low })).end;
      expect(fits, `cells.c adding i: end with sizeLimit ${low}, the smallest it fits in`).toEqual({
        exitCode: 0,
      });

      expect(
        (await recordRun(withReads, { sizeLimit: low })).end,
        `cells.c adding *cells[i], 300 reads of the heap on line 6: end with sizeLimit ${low}, which the same program reading no heap just fits in`
      ).toEqual({ sizeLimit: low });
    },
    CLANG_TIMEOUT
  );
});
