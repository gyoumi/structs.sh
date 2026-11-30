import { describe, expect, it } from 'vitest';
import type { HeapOp, HeapStep } from '@/Services/challenges/challenges';
import { insertCodeSnippet, popCodeSnippet, rebuildCodeSnippet } from './codeSnippets';
import { lineForStep, snippetFor } from './stepLines';

/** util/codeSnippets.ts and util/stepLines.ts against docs/heap.md step 2c: the C snippets and their step lines. */

const show = (value: unknown) => JSON.stringify(value);

const lines = (code: string) => code.replace(/\n+$/, '').split('\n');

const INSERT_LINES = (cmp: string) => [
  'void insert(Heap *h, int key) {',
  '    if (h->size == CAPACITY) {',
  '        return;',
  '    }',
  '    int i = h->size++;',
  '    h->a[i] = key;',
  '    while (i > 0) {',
  '        int p = (i - 1) / 2;',
  `        if (h->a[i] ${cmp} h->a[p]) {`,
  '            swap(&h->a[i], &h->a[p]);',
  '            i = p;',
  '        } else {',
  '            break;',
  '        }',
  '    }',
  '}',
];

const POP_LINES = (cmp: string) => [
  'int pop(Heap *h) {',
  '    if (h->size == 0) {',
  '        return -1;',
  '    }',
  '    int root = h->a[0];',
  '    h->size--;',
  '    if (h->size == 0) {',
  '        return root;',
  '    }',
  '    h->a[0] = h->a[h->size];',
  '    int i = 0;',
  '    while (2 * i + 1 < h->size) {',
  '        int best = 2 * i + 1;',
  '        int right = best + 1;',
  `        if (right < h->size && h->a[right] ${cmp} h->a[best]) {`,
  '            best = right;',
  '        }',
  `        if (h->a[best] ${cmp} h->a[i]) {`,
  '            swap(&h->a[i], &h->a[best]);',
  '            i = best;',
  '        } else {',
  '            break;',
  '        }',
  '    }',
  '    return root;',
  '}',
];

const REBUILD_LINES = (cmp: string) => [
  'void rebuild(Heap *h) {',
  '    int n = h->size;',
  '    int old[CAPACITY];',
  '    for (int k = 0; k < n; k++) {',
  '        old[k] = h->a[k];',
  '    }',
  '    h->size = 0;',
  '    for (int k = 0; k < n; k++) {',
  '        int i = h->size++;',
  '        h->a[i] = old[k];',
  '        while (i > 0) {',
  '            int p = (i - 1) / 2;',
  `            if (h->a[i] ${cmp} h->a[p]) {`,
  '                swap(&h->a[i], &h->a[p]);',
  '                i = p;',
  '            } else {',
  '                break;',
  '            }',
  '        }',
  '    }',
  '}',
];

const ORDERS = [
  { order: 'max', cmp: '>' },
  { order: 'min', cmp: '<' },
] as const;

const SNIPPETS = ORDERS.flatMap(({ order, cmp }) =>
  [
    { kind: 'insert', name: 'insertCodeSnippet', code: insertCodeSnippet, want: INSERT_LINES(cmp) },
    { kind: 'pop', name: 'popCodeSnippet', code: popCodeSnippet, want: POP_LINES(cmp) },
    {
      kind: 'rebuild',
      name: 'rebuildCodeSnippet',
      code: rebuildCodeSnippet,
      want: REBUILD_LINES(cmp),
    },
  ].map((s) => ({ ...s, order, cmp, kind: s.kind as HeapOp['kind'] }))
);

describe('C snippets', () => {
  it.each(SNIPPETS)(
    "$name('$order') is the $want.length-line 0-indexed C function from docs/heap.md, comparing with $cmp",
    ({ name, code, order, want }) => {
      const got = lines(code(order));
      expect(
        got.length,
        `${name}('${order}') line count, want ${want.length}; got ${show(got)}`
      ).toBe(want.length);
      expect(
        got,
        `${name}('${order}') line by line, want the ${want.length}-line C from docs/heap.md step 2c comparing with ${order === 'max' ? '>' : '<'}`
      ).toEqual(want);
    }
  );

  it.each(ORDERS)(
    "rebuildCodeSnippet('$order') declares old[] and copies h->a into it before h->size = 0",
    ({ order }) => {
      const got = lines(rebuildCodeSnippet(order)).map((l) => l.trim());
      const at = (line: string) => got.indexOf(line);
      const firstUse = got.findIndex((l) => /\bold\[/.test(l) && !l.startsWith('int old['));
      const where = `rebuildCodeSnippet('${order}') 0-indexed positions in ${show(got)}`;
      expect(
        at('int old[CAPACITY];'),
        `${where}: "int old[CAPACITY];" should be declared (index > -1)`
      ).toBeGreaterThan(-1);
      expect(
        firstUse,
        `${where}: first use of old[] (index ${firstUse}) should come after its declaration (index ${at('int old[CAPACITY];')})`
      ).toBeGreaterThan(at('int old[CAPACITY];'));
      expect(
        at('old[k] = h->a[k];'),
        `${where}: the "old[k] = h->a[k];" copy should be there (index > -1)`
      ).toBeGreaterThan(-1);
      expect(
        at('h->size = 0;'),
        `${where}: "h->size = 0;" (index ${at('h->size = 0;')}) should come after the "old[k] = h->a[k];" copy (index ${at('old[k] = h->a[k];')})`
      ).toBeGreaterThan(at('old[k] = h->a[k];'));
      expect(
        at('h->a[i] = old[k];'),
        `${where}: "h->a[i] = old[k];" (index ${at('h->a[i] = old[k];')}) should read old[] only after "h->size = 0;" (index ${at('h->size = 0;')})`
      ).toBeGreaterThan(at('h->size = 0;'));
    }
  );

  it.each(SNIPPETS)(
    "snippetFor('$kind', '$order') is $name('$order')",
    ({ kind, name, code, order }) => {
      expect(
        snippetFor(kind, order),
        `snippetFor('${kind}', '${order}') should be exactly ${name}('${order}')`
      ).toBe(code(order));
    }
  );
});

const STEP: { [K in HeapStep['kind']]: Extract<HeapStep, { kind: K }> } = {
  append: { kind: 'append', key: 5, index: 3 },
  compareParent: { kind: 'compareParent', index: 3, parent: 1, swap: true },
  takeRoot: { kind: 'takeRoot', key: 9 },
  moveLastToRoot: { kind: 'moveLastToRoot', key: 3, from: 4 },
  compareChildren: { kind: 'compareChildren', index: 0, left: 1, right: 2, best: 1, swap: true },
  swap: { kind: 'swap', parent: 1, child: 3 },
  startRebuild: { kind: 'startRebuild', order: 'min' },
  reinserted: { kind: 'reinserted', key: 5, index: 0 },
  settled: { kind: 'settled', key: 5, index: 1 },
  poppedLast: { kind: 'poppedLast', key: 9 },
  empty: { kind: 'empty' },
  heapFull: { kind: 'heapFull', key: 5 },
  rebuilt: { kind: 'rebuilt', order: 'min' },
};

const LINE_CASES: {
  op: HeapOp['kind'];
  step: HeapStep['kind'];
  swapped: boolean | null;
  line: number;
}[] = [
  { op: 'insert', step: 'heapFull', swapped: null, line: 3 },
  { op: 'insert', step: 'append', swapped: null, line: 6 },
  { op: 'insert', step: 'compareParent', swapped: null, line: 9 },
  { op: 'insert', step: 'swap', swapped: true, line: 10 },
  { op: 'insert', step: 'settled', swapped: false, line: 13 },
  { op: 'insert', step: 'settled', swapped: true, line: 16 },
  { op: 'insert', step: 'settled', swapped: null, line: 16 },
  { op: 'pop', step: 'empty', swapped: null, line: 3 },
  { op: 'pop', step: 'takeRoot', swapped: null, line: 5 },
  { op: 'pop', step: 'poppedLast', swapped: null, line: 8 },
  { op: 'pop', step: 'moveLastToRoot', swapped: null, line: 10 },
  { op: 'pop', step: 'compareChildren', swapped: null, line: 18 },
  { op: 'pop', step: 'swap', swapped: true, line: 19 },
  { op: 'pop', step: 'settled', swapped: false, line: 25 },
  { op: 'pop', step: 'settled', swapped: true, line: 25 },
  { op: 'rebuild', step: 'startRebuild', swapped: null, line: 7 },
  { op: 'rebuild', step: 'append', swapped: null, line: 10 },
  { op: 'rebuild', step: 'compareParent', swapped: true, line: 13 },
  { op: 'rebuild', step: 'swap', swapped: true, line: 14 },
  { op: 'rebuild', step: 'reinserted', swapped: false, line: 17 },
  { op: 'rebuild', step: 'reinserted', swapped: true, line: 20 },
  { op: 'rebuild', step: 'reinserted', swapped: null, line: 20 },
  { op: 'rebuild', step: 'rebuilt', swapped: true, line: 21 },
];

describe('lineForStep', () => {
  it.each(LINE_CASES)(
    '$op: $step with lastCompareSwapped $swapped is line $line',
    ({ op, step, swapped, line }) => {
      const code = lines(snippetFor(op, 'max'));
      const got = lineForStep(op, STEP[step], swapped);
      expect(
        got,
        `lineForStep('${op}', ${show(STEP[step])}, ${swapped}) should be line ${line} "${code[line - 1]?.trim()}", got line ${got} "${code[got - 1]?.trim()}"`
      ).toBe(line);
    }
  );
});
