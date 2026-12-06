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

export const createRequestGate = (): RequestGate => {
  let current = 0;
  let active: number | null = null;
  return {
    next: () => {
      current += 1;
      active = current;
      return current;
    },
    isCurrent: (id: number) => active !== null && id === active,
    invalidate: () => {
      active = null;
    },
  };
};

const resolveInitial = <S extends TaggedState>(initial: S | (() => S)): S =>
  typeof initial === 'function' ? (initial as () => S)() : initial;

export const useMachine = <S extends TaggedState, E>(
  initial: S | (() => S),
  transition: (state: S, event: E) => S
): readonly [S, (event: E) => void] => useReducer(transition, initial, resolveInitial);
