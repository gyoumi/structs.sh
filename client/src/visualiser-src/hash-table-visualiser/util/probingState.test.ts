import { describe, expect, it } from 'vitest';
import { K, T, table } from '@/test/hashTables';
import { isHashSlotList, isProbingTableState } from './probingState';

// Which saved states are a hash table's ("State and links" in section 28 of docs/structs-compiler.md): a linear one is
// its bare 11 slots, and the others are { strategy, slots }.

const SLOTS = table({ 0: K(0), 1: T, 4: K(22) });

const STATES: { what: string; state: unknown; is: 'slots' | 'probing' | 'neither' }[] = [
  { what: '11 slots', state: SLOTS, is: 'slots' },
  { what: '10 slots', state: SLOTS.slice(1), is: 'neither' },
  { what: '12 slots', state: [...SLOTS, T], is: 'neither' },
  { what: 'no slots', state: [], is: 'neither' },
  { what: '11 numbers', state: SLOTS.map((_, i) => i), is: 'neither' },
  {
    what: 'a slot of an unknown kind',
    state: table({ 3: { kind: 'chain' } as never }),
    is: 'neither',
  },
  { what: 'a null slot', state: SLOTS.with(3, null as never), is: 'neither' },
  { what: 'a quadratic table', state: { strategy: 'quadratic', slots: SLOTS }, is: 'probing' },
  { what: 'a double hashing table', state: { strategy: 'double', slots: SLOTS }, is: 'probing' },
  { what: 'a linear strategy', state: { strategy: 'linear', slots: SLOTS }, is: 'neither' },
  { what: 'an unknown strategy', state: { strategy: 'cuckoo', slots: SLOTS }, is: 'neither' },
  { what: 'no strategy', state: { slots: SLOTS }, is: 'neither' },
  {
    what: '10 slots with a strategy',
    state: { strategy: 'double', slots: SLOTS.slice(1) },
    is: 'neither',
  },
  { what: 'null', state: null, is: 'neither' },
  { what: 'undefined', state: undefined, is: 'neither' },
  { what: 'a string', state: 'quadratic', is: 'neither' },
];

describe('isHashSlotList and isProbingTableState', () => {
  it.each(STATES)('$what: $is', ({ what, state, is }) => {
    expect(
      { isHashSlotList: isHashSlotList(state), isProbingTableState: isProbingTableState(state) },
      `${what}, ${JSON.stringify(state)}`
    ).toEqual({ isHashSlotList: is === 'slots', isProbingTableState: is === 'probing' });
  });
});
