import { describe, expect, it } from 'vitest';
import { DataStructureType, type UserAnnotation } from '@/visualiser-debugger/Types/annotationType';
import {
  initialRecomputeState,
  type RecomputeEvent,
  type RecomputeState,
  transition,
} from './listHistoryMachine';

// Pure discriminated-union state machine for chunked list history recomputation
// (docs/structs-compiler.md, section 18). Every input state and event is frozen
// to prove transition() never mutates its inputs.

const freeze = <T extends object>(value: T): Readonly<T> => Object.freeze(value);

const EMPTY_ANN: UserAnnotation = freeze({ typeAnnotation: {}, stackAnnotation: {} });

const TREE_ONLY_ANN: UserAnnotation = freeze({
  typeAnnotation: freeze({
    'struct tnode': freeze({
      typeName: 'struct tnode',
      type: DataStructureType.BinaryTree,
      value: { name: 'key', typeName: 'int', isChar: false },
      left: { name: 'left', typeName: 'struct tnode *', isChar: false },
      right: { name: 'right', typeName: 'struct tnode *', isChar: false },
    }),
  }),
  stackAnnotation: freeze({}),
});

const LIST_ANN_A: UserAnnotation = freeze({
  typeAnnotation: freeze({
    'struct node': freeze({
      typeName: 'struct node',
      type: DataStructureType.LinkedList,
      value: { name: 'value', typeName: 'int', isChar: false },
      next: { name: 'next', typeName: 'struct node *' },
    }),
  }),
  stackAnnotation: freeze({}),
});

const LIST_ANN_B: UserAnnotation = freeze({
  typeAnnotation: freeze({
    'struct node': freeze({
      typeName: 'struct node',
      type: DataStructureType.LinkedList,
      value: { name: 'other', typeName: 'int', isChar: false },
      next: { name: 'next', typeName: 'struct node *' },
    }),
  }),
  stackAnnotation: freeze({}),
});

const step = (state: RecomputeState, event: RecomputeEvent): RecomputeState =>
  transition(freeze(state), freeze(event));

describe('initialRecomputeState', () => {
  it('starts idle with builtCount 0, requestId 0, and the given annotation', () => {
    expect(
      initialRecomputeState(LIST_ANN_A),
      'initialRecomputeState(LIST_ANN_A): starts idle at builtCount 0, requestId 0'
    ).toEqual({
      status: 'idle',
      annotation: LIST_ANN_A,
      builtCount: 0,
      requestId: 0,
    });
  });
});

describe('stepAppended', () => {
  it('updates builtCount when idle without changing requestId', () => {
    const s0 = initialRecomputeState(LIST_ANN_A);
    const s1 = step(s0, { type: 'stepAppended', total: 5 });
    expect(
      s1,
      'idle + stepAppended(total: 5): stays idle with builtCount 5 and unchanged requestId'
    ).toEqual({
      status: 'idle',
      annotation: LIST_ANN_A,
      builtCount: 5,
      requestId: 0,
    });
  });

  it('updates total when recomputing without resetting nextIndex or requestId', () => {
    const recomputing: RecomputeState = {
      status: 'recomputing',
      annotation: LIST_ANN_A,
      nextIndex: 256,
      total: 400,
      requestId: 3,
    };
    const next = step(recomputing, { type: 'stepAppended', total: 401 });
    expect(
      next,
      'recomputing(nextIndex: 256, total: 400, requestId: 3) + stepAppended(total: 401): stays recomputing with total 401'
    ).toEqual({
      status: 'recomputing',
      annotation: LIST_ANN_A,
      nextIndex: 256,
      total: 401,
      requestId: 3,
    });
  });
});

describe('annotationChanged', () => {
  it('stays idle and increments requestId when total === 0 even for a list annotation', () => {
    const s0: RecomputeState = {
      status: 'idle',
      annotation: EMPTY_ANN,
      builtCount: 0,
      requestId: 2,
    };
    const s1 = step(s0, { type: 'annotationChanged', annotation: LIST_ANN_A, total: 0 });
    expect(
      s1,
      'idle(requestId: 2) + annotationChanged(LIST_ANN_A, total: 0): stays idle, builtCount 0, requestId 3'
    ).toEqual({
      status: 'idle',
      annotation: LIST_ANN_A,
      builtCount: 0,
      requestId: 3,
    });
  });

  it.each([
    ['empty annotation', EMPTY_ANN],
    ['tree-only annotation', TREE_ONLY_ANN],
  ])('stays/returns idle and increments requestId for %s when total > 0', (_label, noListAnn) => {
    const fromIdle: RecomputeState = {
      status: 'idle',
      annotation: LIST_ANN_A,
      builtCount: 10,
      requestId: 1,
    };
    expect(
      step(fromIdle, { type: 'annotationChanged', annotation: noListAnn, total: 10 }),
      `idle + annotationChanged(${_label}, total: 10): stays idle with builtCount 10 and requestId 2`
    ).toEqual({
      status: 'idle',
      annotation: noListAnn,
      builtCount: 10,
      requestId: 2,
    });

    const fromRecomputing: RecomputeState = {
      status: 'recomputing',
      annotation: LIST_ANN_A,
      nextIndex: 128,
      total: 500,
      requestId: 4,
    };
    expect(
      step(fromRecomputing, { type: 'annotationChanged', annotation: noListAnn, total: 500 }),
      `recomputing + annotationChanged(${_label}, total: 500): cancels recomputing, goes idle with builtCount 500 and requestId 5`
    ).toEqual({
      status: 'idle',
      annotation: noListAnn,
      builtCount: 500,
      requestId: 5,
    });
  });

  it('enters recomputing at nextIndex 0 and increments requestId for a list annotation with total > 0', () => {
    const fromIdle: RecomputeState = {
      status: 'idle',
      annotation: EMPTY_ANN,
      builtCount: 300,
      requestId: 0,
    };
    const s1 = step(fromIdle, { type: 'annotationChanged', annotation: LIST_ANN_A, total: 300 });
    expect(
      s1,
      'idle + annotationChanged(LIST_ANN_A, total: 300): enters recomputing at nextIndex 0, requestId 1'
    ).toEqual({
      status: 'recomputing',
      annotation: LIST_ANN_A,
      nextIndex: 0,
      total: 300,
      requestId: 1,
    });

    const s2 = step(s1, { type: 'annotationChanged', annotation: LIST_ANN_B, total: 300 });
    expect(
      s2,
      'recomputing(LIST_ANN_A, requestId: 1) + annotationChanged(LIST_ANN_B, total: 300): restarts recomputing at nextIndex 0 with requestId 2'
    ).toEqual({
      status: 'recomputing',
      annotation: LIST_ANN_B,
      nextIndex: 0,
      total: 300,
      requestId: 2,
    });
  });
});

describe('chunkProcessed', () => {
  it('ignores chunkProcessed when idle or when requestId is stale', () => {
    const idleState: RecomputeState = {
      status: 'idle',
      annotation: LIST_ANN_A,
      builtCount: 10,
      requestId: 5,
    };
    expect(
      step(idleState, { type: 'chunkProcessed', requestId: 5, nextIndex: 256 }),
      'idle + chunkProcessed(matching requestId): ignored, state unchanged'
    ).toEqual(idleState);

    const recomputingState: RecomputeState = {
      status: 'recomputing',
      annotation: LIST_ANN_B,
      nextIndex: 0,
      total: 600,
      requestId: 7,
    };
    expect(
      step(recomputingState, { type: 'chunkProcessed', requestId: 6, nextIndex: 256 }),
      'recomputing(requestId: 7) + chunkProcessed(stale requestId: 6): ignored, state unchanged'
    ).toEqual(recomputingState);
  });

  it('advances nextIndex while nextIndex < total, and completes to idle when nextIndex >= total', () => {
    const s0: RecomputeState = {
      status: 'recomputing',
      annotation: LIST_ANN_A,
      nextIndex: 0,
      total: 500,
      requestId: 2,
    };
    const s1 = step(s0, { type: 'chunkProcessed', requestId: 2, nextIndex: 256 });
    expect(
      s1,
      'recomputing(0/500, requestId: 2) + chunkProcessed(nextIndex: 256): stays recomputing at 256/500'
    ).toEqual({
      status: 'recomputing',
      annotation: LIST_ANN_A,
      nextIndex: 256,
      total: 500,
      requestId: 2,
    });

    const s2 = step(s1, { type: 'chunkProcessed', requestId: 2, nextIndex: 500 });
    expect(
      s2,
      'recomputing(256/500, requestId: 2) + chunkProcessed(nextIndex: 500): completes to idle with builtCount 500'
    ).toEqual({
      status: 'idle',
      annotation: LIST_ANN_A,
      builtCount: 500,
      requestId: 2,
    });

    const sOver = step(s1, { type: 'chunkProcessed', requestId: 2, nextIndex: 520 });
    expect(
      sOver,
      'recomputing(256/500, requestId: 2) + chunkProcessed(nextIndex: 520 > total): completes to idle with builtCount clamped to total (500)'
    ).toEqual({
      status: 'idle',
      annotation: LIST_ANN_A,
      builtCount: 500,
      requestId: 2,
    });
  });
});

describe('reset', () => {
  it('always increments requestId (never resets to 0) and clears to idle with builtCount 0', () => {
    const fromIdle: RecomputeState = {
      status: 'idle',
      annotation: LIST_ANN_A,
      builtCount: 42,
      requestId: 3,
    };
    expect(
      step(fromIdle, { type: 'reset' }),
      'idle(builtCount: 42, requestId: 3) + reset: idle with builtCount 0 and requestId 4 (never 0)'
    ).toEqual({
      status: 'idle',
      annotation: LIST_ANN_A,
      builtCount: 0,
      requestId: 4,
    });

    const fromRecomputing: RecomputeState = {
      status: 'recomputing',
      annotation: LIST_ANN_B,
      nextIndex: 256,
      total: 800,
      requestId: 9,
    };
    const afterReset = step(fromRecomputing, { type: 'reset' });
    expect(
      afterReset,
      'recomputing(requestId: 9) + reset: idle with builtCount 0 and requestId 10'
    ).toEqual({
      status: 'idle',
      annotation: LIST_ANN_B,
      builtCount: 0,
      requestId: 10,
    });

    // A stale chunk from before reset must be ignored even after reset
    expect(
      step(afterReset, { type: 'chunkProcessed', requestId: 9, nextIndex: 512 }),
      'chunk from pre-reset requestId 9 arriving after reset: ignored'
    ).toEqual(afterReset);
  });
});
