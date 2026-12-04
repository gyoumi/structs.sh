import { describe, expect, test } from 'vitest';
import type { HashOp, HashSlot, HashStep, ProbingStrategy } from '@/Services/challenges/challenges';
import { deleteCodeSnippet, insertCodeSnippet, searchCodeSnippet } from './codeSnippets';
import { lineForStep, snippetFor } from './stepLines';

/**
 * The C shown for each probing strategy and the line each step highlights (docs/hash-table-v2.md,
 * step 2b). Quadratic probing is linear's code with the probe `(start + i * i) % ht->size`. Double
 * hashing adds `int step = 7 - (key % 7);` as line 3 and probes `(start + i * step) % ht->size`, so
 * every line after line 2 moves down by one.
 */

type OpKind = HashOp['kind'];

const show = (value: unknown) => JSON.stringify(value);
const OPS: OpKind[] = ['insert', 'search', 'delete'];
const STRATEGIES: ProbingStrategy[] = ['linear', 'quadratic', 'double'];
const LINEAR: Record<OpKind, string> = {
  insert: insertCodeSnippet,
  search: searchCodeSnippet,
  delete: deleteCodeSnippet,
};

const LINEAR_PROBE = '(start + i) % ht->size';
const STEP_LINE = '    int step = 7 - (key % 7);';

/** Linear's code with the probe changed and, for double hashing, the step line put in as line 3. */
const expectedSnippet = (kind: OpKind, strategy: ProbingStrategy): string => {
  const linear = LINEAR[kind];
  if (strategy === 'linear') return linear;
  if (strategy === 'quadratic') return linear.replace(LINEAR_PROBE, '(start + i * i) % ht->size');
  const lines = linear.replace(LINEAR_PROBE, '(start + i * step) % ht->size').split('\n');
  return [...lines.slice(0, 2), STEP_LINE, ...lines.slice(2)].join('\n');
};

describe('snippetFor', () => {
  test('the linear snippets are still exported and contain the linear probe', () => {
    OPS.forEach((kind) => {
      expect(
        LINEAR[kind].includes(`int idx = ${LINEAR_PROBE};`),
        `${kind}CodeSnippet (linear probing) should still contain "int idx = ${LINEAR_PROBE};", got:\n${LINEAR[kind]}`
      ).toBe(true);
    });
  });

  test.each(OPS)("snippetFor('%s') with no strategy is linear's snippet, unchanged", (kind) => {
    expect(
      snippetFor(kind),
      `snippetFor('${kind}') (strategy defaults to 'linear') should be ${kind}CodeSnippet`
    ).toBe(LINEAR[kind]);
  });

  describe.each(STRATEGIES)("strategy '%s'", (strategy) => {
    test.each(OPS)(`snippetFor('%s', '${strategy}') is the expected C`, (kind) => {
      const actual = snippetFor(kind, strategy);
      const want = expectedSnippet(kind, strategy);
      const got = actual.split('\n');
      const wanted = want.split('\n');
      const firstDiff = wanted.findIndex((line, i) => got[i] !== line);
      expect(
        actual,
        `snippetFor('${kind}', '${strategy}'): line ${firstDiff + 1} is ${show(got[firstDiff])}, want ${show(wanted[firstDiff])} (${wanted.length} lines wanted, ${got.length} got). Full C got:\n${actual}`
      ).toBe(want);
    });
  });

  test.each(OPS)(
    "the quadratic and double snippets for '%s' each contain their own probe",
    (kind) => {
      const quadratic = snippetFor(kind, 'quadratic');
      const double = snippetFor(kind, 'double');
      expect(
        quadratic.includes('int idx = (start + i * i) % ht->size;'),
        `snippetFor('${kind}', 'quadratic') should contain "int idx = (start + i * i) % ht->size;"; got:\n${quadratic}`
      ).toBe(true);
      expect(
        quadratic.includes('step'),
        `snippetFor('${kind}', 'quadratic') should not mention a double-hashing step; got:\n${quadratic}`
      ).toBe(false);
      expect(
        double.split('\n')[2],
        `snippetFor('${kind}', 'double') line 3 should be the second hash`
      ).toBe(STEP_LINE);
      expect(
        double.includes('int idx = (start + i * step) % ht->size;'),
        `snippetFor('${kind}', 'double') should contain "int idx = (start + i * step) % ht->size;"; got:\n${double}`
      ).toBe(true);
    }
  );
});

const EMPTY: HashSlot = { kind: 'empty' };
const TOMB: HashSlot = { kind: 'tombstone' };
const KEY: HashSlot = { kind: 'occupied', key: 12 };

const probe = (slot: HashSlot, index: number, firstTombstone: number | null): HashStep => ({
  kind: 'probe',
  index,
  slot,
  probeNumber: 2,
  firstTombstone,
});

type Row = {
  what: string;
  op: OpKind;
  step: HashStep;
  lastProbed: HashSlot | null;
  /** The line in linear's (and quadratic's) snippet. Double hashing's is one more. */
  line: number;
  statement: RegExp;
};

/** Every HashStep variant each operation can log, with the C statement it runs. */
const ROWS: Row[] = [
  {
    what: 'computeHash',
    op: 'insert',
    step: { kind: 'computeHash', key: 12, capacity: 11, index: 1 },
    lastProbed: null,
    line: 2,
    statement: /int start = key % ht->size;/,
  },
  {
    what: 'probe an occupied bucket',
    op: 'insert',
    step: probe(KEY, 1, null),
    lastProbed: null,
    line: 6,
    statement: /ht->state\[idx\] == OCCUPIED && ht->keys\[idx\] == key/,
  },
  {
    what: 'alreadyPresent',
    op: 'insert',
    step: { kind: 'alreadyPresent', key: 12, index: 1 },
    lastProbed: KEY,
    line: 7,
    statement: /^\s*return;$/,
  },
  {
    what: 'probe a DEL after the first DEL',
    op: 'insert',
    step: probe(TOMB, 4, 2),
    lastProbed: null,
    line: 9,
    statement: /ht->state\[idx\] == DELETED && target == -1/,
  },
  {
    what: 'probe the first DEL',
    op: 'insert',
    step: probe(TOMB, 2, 2),
    lastProbed: null,
    line: 10,
    statement: /^\s*target = idx;$/,
  },
  {
    what: 'probe an empty bucket',
    op: 'insert',
    step: probe(EMPTY, 3, null),
    lastProbed: null,
    line: 12,
    statement: /ht->state\[idx\] == EMPTY/,
  },
  {
    what: 'tableFull',
    op: 'insert',
    step: { kind: 'tableFull', key: 12 },
    lastProbed: KEY,
    line: 18,
    statement: /printf\("Table is full\\n"\);/,
  },
  {
    what: 'place',
    op: 'insert',
    step: { kind: 'place', key: 12, index: 3, replacedTombstone: false },
    lastProbed: EMPTY,
    line: 21,
    statement: /ht->keys\[target\] = key;/,
  },
  ...(['search', 'delete'] as const).flatMap((op): Row[] => [
    {
      what: 'computeHash',
      op,
      step: { kind: 'computeHash', key: 12, capacity: 11, index: 1 },
      lastProbed: null,
      line: 2,
      statement: /int start = key % ht->size;/,
    },
    {
      what: 'probe an empty bucket',
      op,
      step: probe(EMPTY, 3, null),
      lastProbed: null,
      line: 5,
      statement: /ht->state\[idx\] == EMPTY/,
    },
    {
      what: 'probe an occupied bucket',
      op,
      step: probe(KEY, 1, null),
      lastProbed: null,
      line: 8,
      statement: /ht->state\[idx\] == OCCUPIED && ht->keys\[idx\] == key/,
    },
    {
      what: 'probe a DEL',
      op,
      step: probe(TOMB, 2, null),
      lastProbed: null,
      line: 8,
      statement: /ht->state\[idx\] == OCCUPIED && ht->keys\[idx\] == key/,
    },
    {
      what: 'notFound after an empty bucket',
      op,
      step: { kind: 'notFound', key: 12 },
      lastProbed: EMPTY,
      line: 6,
      statement: op === 'search' ? /^\s*return false;$/ : /^\s*return;$/,
    },
    {
      what: 'notFound after probing every bucket',
      op,
      step: { kind: 'notFound', key: 12 },
      lastProbed: KEY,
      line: op === 'search' ? 12 : 13,
      statement: op === 'search' ? /^\s*return false;$/ : /printf\("Not found\\n"\);/,
    },
  ]),
  {
    what: 'found',
    op: 'search',
    step: { kind: 'found', key: 12, index: 1 },
    lastProbed: KEY,
    line: 9,
    statement: /^\s*return true;$/,
  },
  {
    what: 'markTombstone',
    op: 'delete',
    step: { kind: 'markTombstone', key: 12, index: 1 },
    lastProbed: KEY,
    line: 9,
    statement: /ht->state\[idx\] = DELETED;/,
  },
];

describe('lineForStep', () => {
  test('computeSecondHash highlights line 3 in insert, search and delete', () => {
    const step: HashStep = { kind: 'computeSecondHash', key: 23, modulus: 7, step: 5 };
    OPS.forEach((kind) => {
      const line = lineForStep(kind, step, null);
      expect(
        line,
        `lineForStep('${kind}', ${JSON.stringify(step)}, null) should be line 3 (the second hash), got ${line}`
      ).toBe(3);
    });
  });

  test.each(STRATEGIES)(
    "computeSecondHash is line 3 with strategy '%s', and in double hashing that line is the second hash",
    (strategy) => {
      const step: HashStep = { kind: 'computeSecondHash', key: 23, modulus: 7, step: 5 };
      OPS.forEach((kind) => {
        const line = lineForStep(kind, step, null, strategy);
        expect(
          line,
          `lineForStep('${kind}', ${show(step)}, null, '${strategy}') should be 3, got ${line}`
        ).toBe(3);
        if (strategy === 'double') {
          const text = snippetFor(kind, 'double').split('\n')[line - 1];
          expect(
            text,
            `lineForStep('${kind}', computeSecondHash, null, 'double') = ${line}: that line of snippetFor('${kind}', 'double')`
          ).toBe(STEP_LINE);
        }
      });
    }
  );

  describe.each(STRATEGIES)("strategy '%s'", (strategy) => {
    test.each(ROWS)(`$op: $what`, ({ what, op, step, lastProbed, line, statement }) => {
      const want = step.kind === 'computeHash' || strategy !== 'double' ? line : line + 1;
      const actual = lineForStep(op, step, lastProbed, strategy);
      const code = snippetFor(op, strategy).split('\n');
      const call = `lineForStep('${op}', ${show(step)}, ${show(lastProbed)}, '${strategy}') (${what})`;
      expect(
        actual,
        `${call} should be line ${want}${strategy === 'double' && want !== line ? ` (linear's ${line} + 1 for the step line)` : ''}; got ${actual}, which is ${show(code[actual - 1])}`
      ).toBe(want);
      expect(
        code[actual - 1] ?? '<past the end>',
        `${call} = ${actual}: that line of snippetFor('${op}', '${strategy}') should run the step, matching ${statement}`
      ).toMatch(statement);
    });
  });

  describe.each(STRATEGIES)(
    "insert: a DEL whose index is firstTombstone, strategy '%s' (hadTombstone, the 5th argument)",
    (strategy) => {
      const shift = strategy === 'double' ? 1 : 0;
      const step = probe(TOMB, 3, 3);
      const cases = [
        {
          hadTombstone: false,
          line: 10 + shift,
          statement: /^\s*target = idx;$/,
          why: 'first DEL reached, target == -1, so target = idx; runs',
        },
        {
          hadTombstone: true,
          line: 9 + shift,
          statement: /^\s*if \(ht->state\[idx\] == DELETED && target == -1\) \{$/,
          why: 'an earlier probe already set target (quadratic probing can revisit the same DEL), so the test fails and target = idx; does not run',
        },
      ];
      test.each(cases)('hadTombstone $hadTombstone', ({ hadTombstone, line, statement, why }) => {
        const actual = lineForStep('insert', step, null, strategy, hadTombstone);
        const code = snippetFor('insert', strategy).split('\n');
        const call = `lineForStep('insert', ${show(step)}, null, '${strategy}', ${hadTombstone})`;
        expect(
          actual,
          `${call} should be line ${line} (${why}); got ${actual}, which is ${show(code[actual - 1])}`
        ).toBe(line);
        expect(
          code[actual - 1] ?? '<past the end>',
          `${call} = ${actual}: that line of snippetFor('insert', '${strategy}') should match ${statement}`
        ).toMatch(statement);
      });

      test('hadTombstone defaults to false', () => {
        expect(
          lineForStep('insert', step, null, strategy),
          `lineForStep('insert', ${show(step)}, null, '${strategy}') with no 5th argument should equal hadTombstone false (line ${10 + shift}, target = idx;)`
        ).toBe(lineForStep('insert', step, null, strategy, false));
      });
    }
  );

  test.each(ROWS)('$op: $what is the same line with no strategy as with linear', (row) => {
    const { op, step, lastProbed } = row;
    expect(
      lineForStep(op, step, lastProbed),
      `lineForStep('${op}', ${show(step)}, ${show(lastProbed)}) with no strategy should equal the 'linear' line`
    ).toBe(lineForStep(op, step, lastProbed, 'linear'));
  });
});
