import { useReducer } from 'react';

export type TaggedState<Tag extends string = string> = {
  readonly status: Tag;
};

export const assertNever = (value: never): never => {
  throw new Error(`Unexpected state or event: ${JSON.stringify(value)}`);
};

export interface RequestGate {
  readonly next: () => number;
  readonly isCurrent: (id: number) => boolean;
  readonly invalidate: () => void;
}

type GateState = { readonly status: 'idle' } | { readonly status: 'active'; readonly id: number };

export const createRequestGate = (): RequestGate => {
  let current = 0;
  let state: GateState = { status: 'idle' };
  return {
    next: () => {
      current += 1;
      state = { status: 'active', id: current };
      return current;
    },
    isCurrent: (id: number) => state.status === 'active' && id === state.id,
    invalidate: () => {
      state = { status: 'idle' };
    },
  };
};

const resolveInitial = <S extends TaggedState>(initial: S | (() => S)): S =>
  typeof initial === 'function' ? (initial as () => S)() : initial;

export const useMachine = <S extends TaggedState, E>(
  initial: S | (() => S),
  transition: (state: S, event: E) => S
): readonly [S, (event: E) => void] => useReducer(transition, initial, resolveInitial);
