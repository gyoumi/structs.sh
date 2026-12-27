export type HeapStep = {
  /** The line of the operation's `code` to highlight, from 1. */
  line: number;
  /** The heap's array once the step is done. */
  keys: readonly number[];
} & HeapEvent;

/** What a step does, by the places in the array it touches. */
export type HeapEvent =
  | { kind: 'append'; key: number; index: number }
  | { kind: 'compareParent'; index: number; parent: number }
  | { kind: 'compareChildren'; index: number; left: number; right: number | null; best: number }
  | { kind: 'swap'; parent: number; child: number }
  /** The key stopped at `index`. A rebuild sends `reinserted` for each of its keys. */
  | { kind: 'settled' | 'reinserted'; index: number }
  | {
      kind:
        | 'takeRoot'
        | 'moveLastToRoot'
        | 'poppedLast'
        | 'startRebuild'
        | 'rebuilt'
        | 'empty'
        | 'heapFull';
    };
