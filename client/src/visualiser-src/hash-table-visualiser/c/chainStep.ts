/** What one step of an operation on a table of chains does. A `position` counts nodes from the first, 0. */
export type ChainStep =
  | { kind: 'computeHash'; key: number; capacity: number; index: number }
  /** `curr` is at a node, which holds `key`. */
  | { kind: 'visit'; bucket: number; position: number; key: number }
  | { kind: 'append'; key: number; bucket: number; position: number }
  | { kind: 'alreadyPresent'; key: number; bucket: number; position: number }
  | { kind: 'found'; key: number; bucket: number; position: number }
  | { kind: 'notFound'; key: number; bucket: number }
  /** The arrow to the node goes past it. */
  | { kind: 'unlink'; key: number; bucket: number; position: number }
  /** `position` is where the node was. */
  | { kind: 'free'; key: number; bucket: number; position: number };

export type ChainedTableStep = {
  /** The line of the operation's `code` to highlight, from 1. */
  line: number;
  /** Each bucket's keys, first node first, once the step is done. */
  chains: readonly (readonly number[])[];
} & ChainStep;
