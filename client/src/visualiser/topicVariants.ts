import { isChainedTableState } from '@/visualiser-src/hash-table-visualiser/util/chainedState';
import {
  isHashSlotList,
  isProbingTableState,
} from '@/visualiser-src/hash-table-visualiser/util/probingState';
import { readHeapState } from '@/visualiser-src/heap-visualiser/util/heapState';

/** One version of a structure: its name in the picker, and the command that switches to it. */
export interface TopicVariant {
  value: string;
  label: string;
  command: string;
}

export interface TopicVariants {
  /** The picker's accessible name. */
  label: string;
  options: TopicVariant[];
  /** The option the structure is in, from its `snapshotState`, or undefined when it can't tell. */
  current(state: unknown): string | undefined;
}

export const heapOrders: TopicVariants = {
  label: 'Heap order',
  options: [
    { value: 'max', label: 'Max-heap', command: 'switchToMax' },
    { value: 'min', label: 'Min-heap', command: 'switchToMin' },
  ],
  current: (state) => readHeapState(state)?.order,
};

export const hashTableStrategies: TopicVariants = {
  label: 'Collision strategy',
  options: [
    { value: 'linear', label: 'Linear probing', command: 'switchToLinear' },
    { value: 'quadratic', label: 'Quadratic probing', command: 'switchToQuadratic' },
    { value: 'double', label: 'Double hashing', command: 'switchToDouble' },
    { value: 'chaining', label: 'Separate chaining', command: 'switchToChaining' },
  ],
  current: (state) => {
    if (isChainedTableState(state) || isProbingTableState(state)) return state.strategy;
    return isHashSlotList(state) ? 'linear' : undefined;
  },
};
