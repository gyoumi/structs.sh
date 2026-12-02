import { describe, expect, test } from 'vitest';
import type { HashSlot, HashStep } from '@/Services/challenges/challenges';
import {
  INITIAL_VISUAL_STATE,
  advanceVisualState,
  pointerForStep,
  slotRoleAt,
  targetForStep,
  transitionPointer,
} from './visualState';

/**
 * The pure step → visual-state logic: which bucket has which role, whether the pointer shows and
 * how it moves, and whether the wrap arc shows. Since step R (docs/hash-table.md) every pointer
 * move, including the wrap from 10 to 0 and the jump back to a remembered DEL, is sorting's
 * straight 300 ms move, so there is no 'snap' transition any more: those moves are 'slide's.
 */

const show = (value: unknown) => JSON.stringify(value);

const EMPTY: HashSlot = { kind: 'empty' };
const TOMB: HashSlot = { kind: 'tombstone' };
const occ = (key: number): HashSlot => ({ kind: 'occupied', key });

describe('visualState helpers', () => {
  test('pointerForStep maps all 9 HashStep variants', () => {
    const cases: [HashStep, ReturnType<typeof pointerForStep>][] = [
      [{ kind: 'computeHash', key: 21, capacity: 11, index: 10 }, { status: 'hidden' }],
      [{ kind: 'computeSecondHash', key: 23, modulus: 7, step: 5 }, { status: 'hidden' }],
      [{ kind: 'notFound', key: 21 }, { status: 'hidden' }],
      [{ kind: 'tableFull', key: 21 }, { status: 'hidden' }],
      [
        { kind: 'probe', index: 4, slot: EMPTY, probeNumber: 2, firstTombstone: 2 },
        { status: 'shown', index: 4, role: 'probe' },
      ],
      [
        { kind: 'place', key: 45, index: 2, replacedTombstone: true },
        { status: 'shown', index: 2, role: 'success' },
      ],
      [
        { kind: 'found', key: 34, index: 3 },
        { status: 'shown', index: 3, role: 'success' },
      ],
      [
        { kind: 'alreadyPresent', key: 23, index: 2 },
        { status: 'shown', index: 2, role: 'success' },
      ],
      [
        { kind: 'markTombstone', key: 23, index: 2 },
        { status: 'shown', index: 2, role: 'danger' },
      ],
    ];
    cases.forEach(([step, expected]) => {
      expect(pointerForStep(step), `pointerForStep(${show(step)})`).toEqual(expected);
    });
  });

  test('targetForStep remembers firstTombstone only on subsequent probes', () => {
    expect(
      targetForStep({ kind: 'probe', index: 2, slot: TOMB, probeNumber: 2, firstTombstone: 2 }),
      'targetForStep(probe bucket 2, the first DEL itself): not remembered yet, it is being probed'
    ).toEqual({ status: 'none' });
    expect(
      targetForStep({ kind: 'probe', index: 3, slot: occ(34), probeNumber: 3, firstTombstone: 2 }),
      'targetForStep(probe bucket 3, firstTombstone 2): DEL in bucket 2 remembered'
    ).toEqual({ status: 'remembered', index: 2 });
    expect(
      targetForStep({ kind: 'place', key: 45, index: 2, replacedTombstone: true }),
      'targetForStep(place 45 in bucket 2): nothing remembered once placed'
    ).toEqual({
      status: 'none',
    });
  });

  test('transitionPointer: appear, hide, none, recolor, and a slide for every move (wrap and jump-back included)', () => {
    expect(
      transitionPointer({ status: 'hidden' }, { status: 'hidden' }),
      `transitionPointer({ status: 'hidden' }, { status: 'hidden' })`
    ).toEqual({ kind: 'none' });
    expect(
      transitionPointer({ status: 'hidden' }, { status: 'shown', index: 1, role: 'probe' }),
      `transitionPointer({ status: 'hidden' }, { status: 'shown', index: 1, role: 'probe' })`
    ).toEqual({ kind: 'appear', index: 1, role: 'probe' });
    expect(
      transitionPointer({ status: 'shown', index: 1, role: 'probe' }, { status: 'hidden' }),
      `transitionPointer({ status: 'shown', index: 1, role: 'probe' }, { status: 'hidden' })`
    ).toEqual({ kind: 'hide' });
    expect(
      transitionPointer(
        { status: 'shown', index: 2, role: 'probe' },
        { status: 'shown', index: 2, role: 'probe' }
      ),
      `transitionPointer( { status: 'shown', index: 2, role: 'probe' }, { status: 'shown', index: 2, role: 'probe' } )`
    ).toEqual({ kind: 'none' });
    expect(
      transitionPointer(
        { status: 'shown', index: 2, role: 'probe' },
        { status: 'shown', index: 2, role: 'danger' }
      ),
      `transitionPointer( { status: 'shown', index: 2, role: 'probe' }, { status: 'shown', index: 2, role: 'danger' } )`
    ).toEqual({ kind: 'recolor', role: 'danger' });
    expect(
      transitionPointer(
        { status: 'shown', index: 1, role: 'probe' },
        { status: 'shown', index: 2, role: 'probe' }
      ),
      `transitionPointer( { status: 'shown', index: 1, role: 'probe' }, { status: 'shown', index: 2, role: 'probe' } )`
    ).toEqual({ kind: 'slide', index: 2, role: 'probe', colorChanged: false });
    expect(
      transitionPointer(
        { status: 'shown', index: 1, role: 'probe' },
        { status: 'shown', index: 2, role: 'success' }
      ),
      `transitionPointer( { status: 'shown', index: 1, role: 'probe' }, { status: 'shown', index: 2, role: 'success' } )`
    ).toEqual({ kind: 'slide', index: 2, role: 'success', colorChanged: true });
    expect(
      transitionPointer(
        { status: 'shown', index: 10, role: 'probe' },
        { status: 'shown', index: 0, role: 'probe' }
      ),
      `transitionPointer( { status: 'shown', index: 10, role: 'probe' }, { status: 'shown', index: 0, role: 'probe' } )`
    ).toEqual({ kind: 'slide', index: 0, role: 'probe', colorChanged: false });
    expect(
      transitionPointer(
        { status: 'shown', index: 4, role: 'probe' },
        { status: 'shown', index: 2, role: 'success' }
      ),
      `transitionPointer( { status: 'shown', index: 4, role: 'probe' }, { status: 'shown', index: 2, role: 'success' } )`
    ).toEqual({ kind: 'slide', index: 2, role: 'success', colorChanged: true });
  });
});

describe('advanceVisualState sequences', () => {
  test('insert reusing a remembered tombstone exercises slot role transitions and the jump-back slide', () => {
    let state = INITIAL_VISUAL_STATE;

    const hash = advanceVisualState(state, {
      kind: 'computeHash',
      key: 45,
      capacity: 11,
      index: 1,
    });
    expect(
      hash.pointerTransition,
      `insert(45) on [-, 12, DEL, 34, …] (hash 1, probe 1, 2, 3, 4, place in 2): hash.pointerTransition`
    ).toEqual({ kind: 'none' });
    expect(
      hash.wrapTransition,
      `insert(45) on [-, 12, DEL, 34, …] (hash 1, probe 1, 2, 3, 4, place in 2): hash.wrapTransition`
    ).toBe('unchanged');
    expect(
      hash.slotChanges,
      `insert(45) on [-, 12, DEL, 34, …] (hash 1, probe 1, 2, 3, 4, place in 2): hash.slotChanges`
    ).toEqual([]);
    state = hash.next;

    const probe1 = advanceVisualState(state, {
      kind: 'probe',
      index: 1,
      slot: occ(12),
      probeNumber: 1,
      firstTombstone: null,
    });
    expect(
      probe1.pointerTransition,
      `insert(45) on [-, 12, DEL, 34, …] (hash 1, probe 1, 2, 3, 4, place in 2): probe1.pointerTransition`
    ).toEqual({ kind: 'appear', index: 1, role: 'probe' });
    expect(
      probe1.slotChanges,
      `insert(45) on [-, 12, DEL, 34, …] (hash 1, probe 1, 2, 3, 4, place in 2): probe1.slotChanges`
    ).toEqual([{ index: 1, prev: { kind: 'idle' }, next: { kind: 'active', role: 'probe' } }]);
    expect(
      probe1.next.lastProbed,
      `insert(45) on [-, 12, DEL, 34, …] (hash 1, probe 1, 2, 3, 4, place in 2): probe1.next.lastProbed`
    ).toEqual({ status: 'probed', slot: occ(12) });
    state = probe1.next;

    const probe2 = advanceVisualState(state, {
      kind: 'probe',
      index: 2,
      slot: TOMB,
      probeNumber: 2,
      firstTombstone: 2,
    });
    expect(
      probe2.pointerTransition,
      `insert(45) on [-, 12, DEL, 34, …] (hash 1, probe 1, 2, 3, 4, place in 2): probe2.pointerTransition`
    ).toEqual({
      kind: 'slide',
      index: 2,
      role: 'probe',
      colorChanged: false,
    });
    expect(
      probe2.slotChanges,
      `insert(45) on [-, 12, DEL, 34, …] (hash 1, probe 1, 2, 3, 4, place in 2): probe2.slotChanges`
    ).toEqual([
      { index: 1, prev: { kind: 'active', role: 'probe' }, next: { kind: 'idle' } },
      { index: 2, prev: { kind: 'idle' }, next: { kind: 'active', role: 'probe' } },
    ]);
    state = probe2.next;

    const probe3 = advanceVisualState(state, {
      kind: 'probe',
      index: 3,
      slot: occ(34),
      probeNumber: 3,
      firstTombstone: 2,
    });
    expect(
      probe3.pointerTransition,
      `insert(45) on [-, 12, DEL, 34, …] (hash 1, probe 1, 2, 3, 4, place in 2): probe3.pointerTransition`
    ).toEqual({
      kind: 'slide',
      index: 3,
      role: 'probe',
      colorChanged: false,
    });
    expect(
      probe3.slotChanges,
      `insert(45) on [-, 12, DEL, 34, …] (hash 1, probe 1, 2, 3, 4, place in 2): probe3.slotChanges`
    ).toEqual([
      { index: 2, prev: { kind: 'active', role: 'probe' }, next: { kind: 'target' } },
      { index: 3, prev: { kind: 'idle' }, next: { kind: 'active', role: 'probe' } },
    ]);
    expect(
      slotRoleAt(probe3.next, 2),
      `insert(45) on [-, 12, DEL, 34, …] (hash 1, probe 1, 2, 3, 4, place in 2): slotRoleAt(probe3.next, 2)`
    ).toEqual({ kind: 'target' });
    state = probe3.next;

    const probe4 = advanceVisualState(state, {
      kind: 'probe',
      index: 4,
      slot: EMPTY,
      probeNumber: 4,
      firstTombstone: 2,
    });
    expect(
      probe4.slotChanges,
      `insert(45) on [-, 12, DEL, 34, …] (hash 1, probe 1, 2, 3, 4, place in 2): probe4.slotChanges`
    ).toEqual([
      { index: 3, prev: { kind: 'active', role: 'probe' }, next: { kind: 'idle' } },
      { index: 2, prev: { kind: 'target' }, next: { kind: 'target' } },
      { index: 4, prev: { kind: 'idle' }, next: { kind: 'active', role: 'probe' } },
    ]);
    state = probe4.next;

    const placed = advanceVisualState(state, {
      kind: 'place',
      key: 45,
      index: 2,
      replacedTombstone: true,
    });
    expect(
      placed.pointerTransition,
      `insert(45) on [-, 12, DEL, 34, …] (hash 1, probe 1, 2, 3, 4, place in 2): placed.pointerTransition`
    ).toEqual({ kind: 'slide', index: 2, role: 'success', colorChanged: true });
    expect(
      placed.slotChanges,
      `insert(45) on [-, 12, DEL, 34, …] (hash 1, probe 1, 2, 3, 4, place in 2): placed.slotChanges`
    ).toEqual([
      { index: 4, prev: { kind: 'active', role: 'probe' }, next: { kind: 'idle' } },
      { index: 2, prev: { kind: 'target' }, next: { kind: 'active', role: 'success' } },
    ]);
  });

  test('wrap probe transitions wrap show and hide and target -> idle on alreadyPresent', () => {
    let state = advanceVisualState(INITIAL_VISUAL_STATE, {
      kind: 'computeHash',
      key: 21,
      capacity: 11,
      index: 10,
    }).next;

    const probe10 = advanceVisualState(state, {
      kind: 'probe',
      index: 10,
      slot: TOMB,
      probeNumber: 1,
      firstTombstone: 10,
    });
    expect(
      probe10.wrapTransition,
      `insert(21) on [21, …, DEL] (hash 10, probe 10 then wraps to 0, already present): probe10.wrapTransition`
    ).toBe('unchanged');
    state = probe10.next;

    const wrapProbe = advanceVisualState(state, {
      kind: 'probe',
      index: 0,
      slot: occ(21),
      probeNumber: 2,
      firstTombstone: 10,
    });
    expect(
      wrapProbe.wrapTransition,
      `insert(21) on [21, …, DEL] (hash 10, probe 10 then wraps to 0, already present): wrapProbe.wrapTransition`
    ).toBe('show');
    expect(
      wrapProbe.pointerTransition,
      `insert(21) on [21, …, DEL] (hash 10, probe 10 then wraps to 0, already present): wrapProbe.pointerTransition`
    ).toEqual({ kind: 'slide', index: 0, role: 'probe', colorChanged: false });
    expect(
      wrapProbe.slotChanges,
      `insert(21) on [21, …, DEL] (hash 10, probe 10 then wraps to 0, already present): wrapProbe.slotChanges`
    ).toEqual([
      { index: 10, prev: { kind: 'active', role: 'probe' }, next: { kind: 'target' } },
      { index: 0, prev: { kind: 'idle' }, next: { kind: 'active', role: 'probe' } },
    ]);
    state = wrapProbe.next;

    const duplicate = advanceVisualState(state, { kind: 'alreadyPresent', key: 21, index: 0 });
    expect(
      duplicate.wrapTransition,
      `insert(21) on [21, …, DEL] (hash 10, probe 10 then wraps to 0, already present): duplicate.wrapTransition`
    ).toBe('hide');
    expect(
      duplicate.pointerTransition,
      `insert(21) on [21, …, DEL] (hash 10, probe 10 then wraps to 0, already present): duplicate.pointerTransition`
    ).toEqual({ kind: 'recolor', role: 'success' });
    expect(
      duplicate.slotChanges,
      `insert(21) on [21, …, DEL] (hash 10, probe 10 then wraps to 0, already present): duplicate.slotChanges`
    ).toEqual([
      {
        index: 0,
        prev: { kind: 'active', role: 'probe' },
        next: { kind: 'active', role: 'success' },
      },
      { index: 10, prev: { kind: 'target' }, next: { kind: 'idle' } },
    ]);
  });

  test('notFound preserves lastProbed from the final probe and hides pointer', () => {
    let state = advanceVisualState(INITIAL_VISUAL_STATE, {
      kind: 'computeHash',
      key: 99,
      capacity: 11,
      index: 0,
    }).next;
    state = advanceVisualState(state, {
      kind: 'probe',
      index: 0,
      slot: EMPTY,
      probeNumber: 1,
      firstTombstone: null,
    }).next;

    const miss = advanceVisualState(state, { kind: 'notFound', key: 99 });
    expect(
      miss.pointerTransition,
      `search(99) on an empty bucket 0 (hash 0, probe 0, not found): miss.pointerTransition`
    ).toEqual({ kind: 'hide' });
    expect(
      miss.next.lastProbed,
      `search(99) on an empty bucket 0 (hash 0, probe 0, not found): miss.next.lastProbed`
    ).toEqual({ status: 'probed', slot: EMPTY });
    expect(
      miss.slotChanges,
      `search(99) on an empty bucket 0 (hash 0, probe 0, not found): miss.slotChanges`
    ).toEqual([{ index: 0, prev: { kind: 'active', role: 'probe' }, next: { kind: 'idle' } }]);
  });

  test('computeSecondHash leaves the table untouched and the next probe shows the pointer', () => {
    const run = `double-hash insert(23) (hash 1, second hash 7 - 23 % 7 = 5, probe 1)`;
    const hashed = advanceVisualState(INITIAL_VISUAL_STATE, {
      kind: 'computeHash',
      key: 23,
      capacity: 11,
      index: 1,
    }).next;

    const second = advanceVisualState(hashed, {
      kind: 'computeSecondHash',
      key: 23,
      modulus: 7,
      step: 5,
    });
    expect(
      second.next.pointer,
      `${run}: computeSecondHash should keep the pointer hidden, got ${show(second.next.pointer)}`
    ).toEqual({ status: 'hidden' });
    expect(
      second.pointerTransition,
      `${run}: computeSecondHash should not move the pointer, got ${show(second.pointerTransition)}`
    ).toEqual({ kind: 'none' });
    expect(
      second.next.probes,
      `${run}: computeSecondHash is not a probe, so probes should stay 0, got ${second.next.probes}`
    ).toBe(0);
    expect(
      second.next.wrap,
      `${run}: computeSecondHash should keep the wrap arc hidden, got ${second.next.wrap}`
    ).toBe('hidden');
    expect(
      second.wrapTransition,
      `${run}: computeSecondHash should not change the wrap arc, got ${second.wrapTransition}`
    ).toBe('unchanged');
    expect(
      second.slotChanges,
      `${run}: computeSecondHash should change no bucket roles, got ${show(second.slotChanges)}`
    ).toEqual([]);
    expect(
      second.next.lastProbed,
      `${run}: nothing has been probed yet, so lastProbed should be none, got ${show(second.next.lastProbed)}`
    ).toEqual({ status: 'none' });

    const probe1 = advanceVisualState(second.next, {
      kind: 'probe',
      index: 1,
      slot: EMPTY,
      probeNumber: 1,
      firstTombstone: null,
    });
    expect(
      probe1.pointerTransition,
      `${run}: the first probe after computeSecondHash should make the pointer appear at bucket 1, got ${show(probe1.pointerTransition)}`
    ).toEqual({ kind: 'appear', index: 1, role: 'probe' });
    expect(
      probe1.next.probes,
      `${run}: the first probe should advance probes to 1, got ${probe1.next.probes}`
    ).toBe(1);
  });
});
