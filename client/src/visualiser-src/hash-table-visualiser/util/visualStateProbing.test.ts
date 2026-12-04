import { describe, expect, test } from 'vitest';
import type { HashSlot, HashStep } from '@/Services/challenges/challenges';
import { INITIAL_VISUAL_STATE, advanceVisualState, type TableVisualState } from './visualState';

/**
 * The wrap arc for quadratic probing and double hashing (docs/hash-table-v2.md, step 2b): it fades
 * in on a probe whose bucket is left of the bucket the pointer was under (`step.index <
 * prev.pointer.index`), and hides on every other step, so it can show, hide and show again within
 * one operation. Double hashing's computeSecondHash step keeps the pointer and the arc hidden.
 */

const show = (value: unknown) => JSON.stringify(value);
const occ = (key: number): HashSlot => ({ kind: 'occupied', key });
const EMPTY: HashSlot = { kind: 'empty' };
const TOMB: HashSlot = { kind: 'tombstone' };

const probe = (
  index: number,
  probeNumber: number,
  slot: HashSlot,
  firstTombstone: number | null = null
): HashStep => ({ kind: 'probe', index, slot, probeNumber, firstTombstone });

type Want = {
  wrap: TableVisualState['wrap'];
  wrapTransition: 'unchanged' | 'show' | 'hide';
  pointer: number | null;
  probes: number;
};

const describeStep = (step: HashStep) =>
  step.kind === 'probe' ? `probe bucket ${step.index} (probe ${step.probeNumber})` : step.kind;

/** Advances through `steps` from the initial state, listing every step whose result differs from `wants`. */
const sequenceProblems = (steps: HashStep[], wants: Want[]) => {
  let state = INITIAL_VISUAL_STATE;
  return steps.flatMap((step, i) => {
    const before = state.pointer.status === 'shown' ? state.pointer.index : null;
    const { next, wrapTransition } = advanceVisualState(state, step);
    state = next;
    const got: Want = {
      wrap: next.wrap,
      wrapTransition,
      pointer: next.pointer.status === 'shown' ? next.pointer.index : null,
      probes: next.probes,
    };
    return show(got) === show(wants[i])
      ? []
      : [
          `step ${i} ${describeStep(step)} (pointer was under ${before ?? 'nothing'}): got ${show(got)}, want ${show(wants[i])}`,
        ];
  });
};

const want = (
  wrap: Want['wrap'],
  wrapTransition: Want['wrapTransition'],
  pointer: number | null,
  probes: number
): Want => ({ wrap, wrapTransition, pointer, probes });

describe('quadratic probing: insert(66) into a table where every bucket it can reach is full', () => {
  // 0, 11, 55, 22, 44, 33 in buckets 0, 1, 3, 4, 5, 9 (q0011--552244------33--). 66 hashes to 0
  // and quadratic probing visits 0 + i² mod 11: 0, 1, 4, 9, 5, 3, 3, 5, 9, 4, 1, then gives up.
  const order = [0, 1, 4, 9, 5, 3, 3, 5, 9, 4, 1];
  const keyAt: Record<number, number> = { 0: 0, 1: 11, 3: 55, 4: 22, 5: 44, 9: 33 };
  const steps: HashStep[] = [
    { kind: 'computeHash', key: 66, capacity: 11, index: 0 },
    ...order.map((index, i) => probe(index, i + 1, occ(keyAt[index]))),
    { kind: 'tableFull', key: 66 },
  ];

  test('the wrap arc shows on 9 → 5, stays on 5 → 3, hides on 3 → 3, 3 → 5 and 5 → 9, shows again on 9 → 4, stays on 4 → 1 and hides at tableFull', () => {
    const wants: Want[] = [
      want('hidden', 'unchanged', null, 0),
      want('hidden', 'unchanged', 0, 1),
      want('hidden', 'unchanged', 1, 2),
      want('hidden', 'unchanged', 4, 3),
      want('hidden', 'unchanged', 9, 4),
      want('shown', 'show', 5, 5),
      want('shown', 'unchanged', 3, 6),
      want('hidden', 'hide', 3, 7),
      want('hidden', 'unchanged', 5, 8),
      want('hidden', 'unchanged', 9, 9),
      want('shown', 'show', 4, 10),
      want('shown', 'unchanged', 1, 11),
      want('hidden', 'hide', null, 11),
    ];
    expect(
      sequenceProblems(steps, wants),
      `quadratic insert(66) from bucket 0, probes ${show(order)} then tableFull: wrap (state and transition), pointer bucket and probe count after each step`
    ).toEqual([]);
  });

  test('the repeated probe of bucket 3 keeps the pointer where it is', () => {
    let state = INITIAL_VISUAL_STATE;
    steps.slice(0, 7).forEach((step) => {
      state = advanceVisualState(state, step).next;
    });
    const { pointerTransition } = advanceVisualState(state, steps[7]);
    expect(
      pointerTransition,
      'quadratic insert(66): probe 7 looks at bucket 3 again straight after probe 6 did, so the pointer does not move'
    ).toEqual({ kind: 'none' });
  });
});

describe('double hashing: 23 hashes to 1 and steps by 7 - 23 % 7 = 5', () => {
  // Buckets 0, 1, 5 and 10 hold keys, 6 is DEL and 4 is empty: insert(23) probes 1, 6, 0, 5, 10, 4
  // (each + 5 mod 11). It remembers the first DEL, in bucket 6, and the empty bucket 4 stops it, so
  // it places 23 in 6.
  const steps: HashStep[] = [
    { kind: 'computeHash', key: 23, capacity: 11, index: 1 },
    { kind: 'computeSecondHash', key: 23, modulus: 7, step: 5 },
    probe(1, 1, occ(12)),
    probe(6, 2, TOMB, 6),
    probe(0, 3, occ(0), 6),
    probe(5, 4, occ(5), 6),
    probe(10, 5, occ(10), 6),
    probe(4, 6, EMPTY, 6),
    { kind: 'place', key: 23, index: 6, replacedTombstone: true },
  ];

  test('computeSecondHash keeps the pointer and wrap arc hidden and the probe count at 0', () => {
    const hash = advanceVisualState(INITIAL_VISUAL_STATE, steps[0]);
    const second = advanceVisualState(hash.next, steps[1]);
    expect(
      {
        pointer: second.next.pointer,
        wrap: second.next.wrap,
        wrapTransition: second.wrapTransition,
        pointerTransition: second.pointerTransition,
        probes: second.next.probes,
      },
      `double insert(23): after computeHash then ${show(steps[1])}`
    ).toEqual({
      pointer: { status: 'hidden' },
      wrap: 'hidden',
      wrapTransition: 'unchanged',
      pointerTransition: { kind: 'none' },
      probes: 0,
    });
  });

  test('the wrap arc shows on 6 → 0 and 10 → 4, hides when the pointer moves right, and hides when place jumps back to the remembered DEL', () => {
    const wants: Want[] = [
      want('hidden', 'unchanged', null, 0),
      want('hidden', 'unchanged', null, 0),
      want('hidden', 'unchanged', 1, 1),
      want('hidden', 'unchanged', 6, 2),
      want('shown', 'show', 0, 3),
      want('hidden', 'hide', 5, 4),
      want('hidden', 'unchanged', 10, 5),
      want('shown', 'show', 4, 6),
      want('hidden', 'hide', 6, 6),
    ];
    expect(
      sequenceProblems(steps, wants),
      'double insert(23), h1 = 1, h2 = 5, probes 1, 6 (DEL), 0, 5, 10, 4 (empty), then place in 6: wrap (state and transition), pointer bucket and probe count after each step'
    ).toEqual([]);
  });

  test('place jumping left to a remembered DEL hides the arc even though it moves the pointer left', () => {
    // Same probes, but the first DEL is bucket 0, so place moves the pointer from 4 back to 0.
    const lowDel: HashStep[] = [
      { kind: 'computeHash', key: 23, capacity: 11, index: 1 },
      { kind: 'computeSecondHash', key: 23, modulus: 7, step: 5 },
      probe(1, 1, occ(12)),
      probe(6, 2, occ(6)),
      probe(0, 3, TOMB, 0),
      probe(5, 4, occ(5), 0),
      probe(10, 5, occ(10), 0),
      probe(4, 6, EMPTY, 0),
      { kind: 'place', key: 23, index: 0, replacedTombstone: true },
    ];
    let state = INITIAL_VISUAL_STATE;
    lowDel.slice(0, -1).forEach((step) => {
      state = advanceVisualState(state, step).next;
    });
    expect(
      state.wrap,
      'double insert(23) with DEL in 0: after probing 10 → 4 the arc is shown'
    ).toBe('shown');
    const placed = advanceVisualState(state, lowDel[lowDel.length - 1]);
    expect(
      { wrap: placed.next.wrap, wrapTransition: placed.wrapTransition },
      'double insert(23) with DEL in 0: place 23 in bucket 0 (pointer 4 → 0, but not a probe) hides the arc'
    ).toEqual({ wrap: 'hidden', wrapTransition: 'hide' });
  });
});

describe('linear probing keeps its 10 → 0 wrap', () => {
  test('insert(21) past 10 in 10 and 32 in 0: shows on 10 → 0 and hides on 0 → 1', () => {
    const steps: HashStep[] = [
      { kind: 'computeHash', key: 21, capacity: 11, index: 10 },
      probe(10, 1, occ(10)),
      probe(0, 2, occ(32)),
      probe(1, 3, EMPTY),
      { kind: 'place', key: 21, index: 1, replacedTombstone: false },
    ];
    const wants: Want[] = [
      want('hidden', 'unchanged', null, 0),
      want('hidden', 'unchanged', 10, 1),
      want('shown', 'show', 0, 2),
      want('hidden', 'hide', 1, 3),
      want('hidden', 'unchanged', 1, 3),
    ];
    expect(
      sequenceProblems(steps, wants),
      'linear insert(21) probing 10, 0, 1 then place in 1: wrap, pointer and probes after each step'
    ).toEqual([]);
  });

  test('a first probe of bucket 0 never shows the arc (search(0) on an empty table)', () => {
    const hash = advanceVisualState(INITIAL_VISUAL_STATE, {
      kind: 'computeHash',
      key: 0,
      capacity: 11,
      index: 0,
    });
    const first = advanceVisualState(hash.next, probe(0, 1, EMPTY));
    expect(
      { wrap: first.next.wrap, wrapTransition: first.wrapTransition },
      'search(0): the first probe, bucket 0, comes after computeHash with the pointer hidden'
    ).toEqual({ wrap: 'hidden', wrapTransition: 'unchanged' });
  });
});
