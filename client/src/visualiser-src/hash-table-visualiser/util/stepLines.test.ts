import { describe, expect, test } from 'vitest';
import type { HashOp, HashStep } from '@/Services/challenges/challenges';
import { lineForStep } from './stepLines';

describe('lineForStep', () => {
  test('computeSecondHash highlights line 3 in insert, search and delete', () => {
    const step: HashStep = { kind: 'computeSecondHash', key: 23, modulus: 7, step: 5 };
    const kinds: HashOp['kind'][] = ['insert', 'search', 'delete'];
    kinds.forEach((kind) => {
      const line = lineForStep(kind, step, null);
      expect(
        line,
        `lineForStep('${kind}', ${JSON.stringify(step)}, null) should be line 3 (the second hash), got ${line}`
      ).toBe(3);
    });
  });
});
