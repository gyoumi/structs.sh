// @vitest-environment jsdom
import '@/test/setup';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { assertNever, createRequestGate, useMachine } from './useMachine';

type LoaderState =
  | { status: 'idle' }
  | { status: 'running'; count: number }
  | { status: 'done'; total: number };

type LoaderEvent =
  | { type: 'start'; initial: number }
  | { type: 'step'; by: number }
  | { type: 'finish' };

function loaderReducer(state: LoaderState, event: LoaderEvent): LoaderState {
  switch (event.type) {
    case 'start':
      return { status: 'running', count: event.initial };
    case 'step':
      return state.status === 'running'
        ? { status: 'running', count: state.count + event.by }
        : state;
    case 'finish':
      return state.status === 'running' ? { status: 'done', total: state.count } : state;
    default: {
      const unreachable: never = event;
      return unreachable;
    }
  }
}

type LazyState = { status: 'idle'; count: number } | { status: 'incremented'; count: number };
type LazyEvent = { type: 'increment' } | { type: 'reset' };

function lazyReducer(state: LazyState, event: LazyEvent): LazyState {
  switch (event.type) {
    case 'increment':
      return { status: 'incremented', count: state.count + 1 };
    case 'reset':
      return { status: 'idle', count: 0 };
    default: {
      const unreachable: never = event;
      return unreachable;
    }
  }
}

describe('useMachine', () => {
  it('initializes with a direct initial state and transitions via dispatch', () => {
    const initial: LoaderState = { status: 'idle' };
    const { result } = renderHook(() => useMachine(initial, loaderReducer));

    expect(
      result.current[0],
      'useMachine({ status: "idle" }, loaderReducer): initial state tuple[0] should equal { status: "idle" }'
    ).toEqual({ status: 'idle' });
    expect(
      typeof result.current[1],
      'useMachine({ status: "idle" }, loaderReducer): tuple[1] should be a dispatch function'
    ).toBe('function');

    act(() => {
      result.current[1]({ type: 'start', initial: 2 });
    });
    expect(
      result.current[0],
      'after dispatch({ type: "start", initial: 2 }): state should transition to { status: "running", count: 2 }'
    ).toEqual({ status: 'running', count: 2 });

    act(() => {
      result.current[1]({ type: 'step', by: 3 });
    });
    expect(
      result.current[0],
      'after dispatch({ type: "step", by: 3 }): state should transition to { status: "running", count: 5 }'
    ).toEqual({ status: 'running', count: 5 });

    act(() => {
      result.current[1]({ type: 'finish' });
    });
    expect(
      result.current[0],
      'after dispatch({ type: "finish" }): state should transition to { status: "done", total: 5 }'
    ).toEqual({ status: 'done', total: 5 });
  });

  it('supports a lazy initializer function and invokes it only once across re-renders', () => {
    const init = vi.fn((): LazyState => ({ status: 'idle', count: 0 }));
    const { result, rerender } = renderHook(() => useMachine(init, lazyReducer));

    expect(
      result.current[0],
      'useMachine(init, lazyReducer): initial state from lazy initializer should equal { status: "idle", count: 0 }'
    ).toEqual({ status: 'idle', count: 0 });
    expect(
      init,
      'useMachine(init, lazyReducer): lazy initializer should be called once on initial render'
    ).toHaveBeenCalledTimes(1);

    rerender();
    expect(
      init,
      'after rerender(): lazy initializer must not be re-invoked (still 1 call)'
    ).toHaveBeenCalledTimes(1);

    act(() => {
      result.current[1]({ type: 'increment' });
    });
    rerender();

    expect(
      result.current[0],
      'after dispatch({ type: "increment" }) and rerender(): state should be { status: "incremented", count: 1 }'
    ).toEqual({ status: 'incremented', count: 1 });
    expect(
      init,
      'after dispatch and second rerender(): lazy initializer must still have been called exactly once'
    ).toHaveBeenCalledTimes(1);
  });

  it('keeps the dispatch reference stable across re-renders and transitions', () => {
    const initial: LoaderState = { status: 'idle' };
    const { result, rerender } = renderHook(() => useMachine(initial, loaderReducer));
    const initialDispatch = result.current[1];

    rerender();
    expect(
      result.current[1],
      'after rerender() with no transition: dispatch reference must remain strictly identical'
    ).toBe(initialDispatch);

    act(() => {
      result.current[1]({ type: 'start', initial: 1 });
    });
    expect(
      result.current[1],
      'after dispatching { type: "start", initial: 1 }: dispatch reference must remain strictly identical'
    ).toBe(initialDispatch);

    rerender();
    expect(
      result.current[1],
      'after transition and rerender(): dispatch reference must still remain strictly identical'
    ).toBe(initialDispatch);
  });
});

describe('assertNever', () => {
  it('throws an Error whose message includes the unexpected object value', () => {
    let caught: unknown;
    try {
      assertNever({ status: 'bogus' } as never);
    } catch (error) {
      caught = error;
    }

    expect(
      caught,
      'assertNever({ status: "bogus" } as never): must throw an Error instance'
    ).toBeInstanceOf(Error);
    expect(
      (caught as Error).message,
      'assertNever({ status: "bogus" } as never): thrown Error.message must include the unexpected value "bogus"'
    ).toContain('bogus');
  });

  it('throws an Error whose message includes an unexpected primitive value', () => {
    let caught: unknown;
    try {
      assertNever('unexpected-stage' as never);
    } catch (error) {
      caught = error;
    }

    expect(
      caught,
      'assertNever("unexpected-stage" as never): must throw an Error instance'
    ).toBeInstanceOf(Error);
    expect(
      (caught as Error).message,
      'assertNever("unexpected-stage" as never): thrown Error.message must include "unexpected-stage"'
    ).toContain('unexpected-stage');
  });
});

describe('createRequestGate', () => {
  it('next() returns strictly increasing positive integers starting from 1', () => {
    const gate = createRequestGate();
    const id1 = gate.next();
    const id2 = gate.next();
    const id3 = gate.next();

    expect(
      [id1, id2, id3],
      'createRequestGate().next() called three times: expected strictly increasing positive integers [1, 2, 3]'
    ).toEqual([1, 2, 3]);
    expect(
      [id1, id2, id3].every((id) => Number.isInteger(id) && id > 0),
      `every ID from next() must be a positive integer, got [${id1}, ${id2}, ${id3}]`
    ).toBe(true);
  });

  it('isCurrent(id) returns true only for the latest next() ID and false for older or unissued IDs', () => {
    const gate = createRequestGate();

    expect(gate.isCurrent(0), 'before any next() call: isCurrent(0) should be false').toBe(false);
    expect(gate.isCurrent(1), 'before any next() call: isCurrent(1) should be false').toBe(false);

    const id1 = gate.next();
    expect(
      gate.isCurrent(id1),
      `after first next() returned ${id1}: isCurrent(${id1}) should be true`
    ).toBe(true);

    const id2 = gate.next();
    expect(
      gate.isCurrent(id1),
      `after second next() returned ${id2}: older ID isCurrent(${id1}) should be false`
    ).toBe(false);
    expect(
      gate.isCurrent(id2),
      `after second next() returned ${id2}: latest ID isCurrent(${id2}) should be true`
    ).toBe(true);

    const id3 = gate.next();
    expect(
      gate.isCurrent(id1),
      `after third next() returned ${id3}: oldest ID isCurrent(${id1}) should be false`
    ).toBe(false);
    expect(
      gate.isCurrent(id2),
      `after third next() returned ${id3}: previous ID isCurrent(${id2}) should be false`
    ).toBe(false);
    expect(
      gate.isCurrent(id3),
      `after third next() returned ${id3}: latest ID isCurrent(${id3}) should be true`
    ).toBe(true);
  });

  it('invalidate() marks the current ID stale and the next next() returns a strictly larger ID', () => {
    const gate = createRequestGate();
    const id1 = gate.next();

    expect(gate.isCurrent(id1), `before invalidate(): isCurrent(${id1}) should be true`).toBe(true);

    gate.invalidate();

    expect(
      gate.isCurrent(id1),
      `after invalidate(): previous current ID isCurrent(${id1}) must become false`
    ).toBe(false);

    const id2 = gate.next();
    expect(
      id2,
      `next() after invalidate(): expected ID strictly greater than ${id1}, got ${id2}`
    ).toBeGreaterThan(id1);
    expect(
      Number.isInteger(id2),
      `next() after invalidate(): expected an integer ID, got ${id2}`
    ).toBe(true);
    expect(
      gate.isCurrent(id1),
      `after post-invalidate next() (${id2}): old ID isCurrent(${id1}) must remain false`
    ).toBe(false);
    expect(
      gate.isCurrent(id2),
      `after post-invalidate next() (${id2}): new ID isCurrent(${id2}) must be true`
    ).toBe(true);

    gate.invalidate();
    gate.invalidate();
    const id3 = gate.next();
    expect(
      id3,
      `next() after repeated invalidate(): expected ID strictly greater than ${id2}, got ${id3}`
    ).toBeGreaterThan(id2);
    expect(
      gate.isCurrent(id2),
      `after second invalidate and next() (${id3}): previous ID isCurrent(${id2}) must be false`
    ).toBe(false);
    expect(
      gate.isCurrent(id3),
      `after second invalidate and next() (${id3}): latest ID isCurrent(${id3}) must be true`
    ).toBe(true);
  });

  it('keeps independent gates isolated from each other', () => {
    const gateA = createRequestGate();
    const gateB = createRequestGate();

    const a1 = gateA.next();
    const b1 = gateB.next();
    gateA.invalidate();

    expect(
      gateA.isCurrent(a1),
      `gateA after gateA.invalidate(): isCurrent(${a1}) should be false`
    ).toBe(false);
    expect(
      gateB.isCurrent(b1),
      `gateB after gateA.invalidate(): gateB.isCurrent(${b1}) must still be true`
    ).toBe(true);
  });
});
