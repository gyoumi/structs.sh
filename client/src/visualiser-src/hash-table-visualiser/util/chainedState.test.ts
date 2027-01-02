import { describe, expect, it } from 'vitest';
import { chained, chains } from '@/test/chainedTables';
import { table } from '@/test/hashTables';
import { isChainedTableState } from './chainedState';
import { isHashSlotList, isProbingTableState } from './probingState';

// Which saved states are a chained table's ("State and links" of 11b, section 28 of docs/structs-compiler.md):
// { strategy: 'chaining', chains }, with 11 chains of whole numbers. No state is of two kinds.

const CHAINS = chains({ 1: [12, 23], 5: [16] });

const STATES: { what: string; state: unknown; is: boolean }[] = [
  { what: 'three keys', state: chained(CHAINS), is: true },
  { what: 'no keys', state: chained(chains()), is: true },
  { what: 'a key out of its bucket', state: chained(chains({ 3: [12] })), is: true },
  { what: '10 chains', state: chained(CHAINS.slice(1)), is: false },
  { what: '12 chains', state: chained([...CHAINS, []]), is: false },
  { what: 'no chains', state: { strategy: 'chaining' }, is: false },
  { what: 'null chains', state: { strategy: 'chaining', chains: null }, is: false },
  {
    what: 'a null chain',
    state: { strategy: 'chaining', chains: CHAINS.with(3, null as never) },
    is: false,
  },
  {
    what: 'keys instead of chains',
    state: { strategy: 'chaining', chains: CHAINS.map((_, i) => i) },
    is: false,
  },
  {
    what: 'a key that is text',
    state: { strategy: 'chaining', chains: CHAINS.with(1, ['12'] as never) },
    is: false,
  },
  { what: 'a fraction', state: { strategy: 'chaining', chains: CHAINS.with(1, [1.5]) }, is: false },
  {
    what: 'chains with another strategy',
    state: { strategy: 'quadratic', chains: CHAINS },
    is: false,
  },
  { what: 'chains with no strategy', state: { chains: CHAINS }, is: false },
  { what: 'bare chains', state: CHAINS, is: false },
  {
    what: 'slots with the chaining strategy',
    state: { strategy: 'chaining', slots: table() },
    is: false,
  },
  { what: 'null', state: null, is: false },
  { what: 'undefined', state: undefined, is: false },
  { what: 'a string', state: 'chaining', is: false },
];

describe('isChainedTableState', () => {
  it.each(STATES)('$what: $is', ({ what, state, is }) => {
    expect(
      {
        isChainedTableState: isChainedTableState(state),
        isHashSlotList: isHashSlotList(state),
        isProbingTableState: isProbingTableState(state),
      },
      `${what}, ${JSON.stringify(state)}`
    ).toEqual({ isChainedTableState: is, isHashSlotList: false, isProbingTableState: false });
  });
});
