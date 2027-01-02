// The programs the Configure spec (2c.3) opens, with the types its Types
// section must list. annotate.c holds three structs: a list with two self
// pointers (can also be a binary tree), one that cannot be visualized, and a
// plain list. bst.c defaults to Binary Tree Node. Pure, unit tested in Node.
import { PROGRAM_SOURCES } from './programs.ts';

/** A field as a select shows it, such as `int id` or `struct item * next`. */
export type FieldName = string;

/** Binary tree field options for a struct with at least one value and two self-links. */
export type TreeInfo = {
  values: readonly FieldName[];
  links: readonly FieldName[];
  /** Whether the client defaults this struct to Binary Tree Node (left/right pair). */
  defaultTree: boolean;
};

/** A type row: its name, Linked List select options, and optional Binary Tree select options. */
export type TypeInfo = {
  name: string;
  values: readonly FieldName[];
  nexts: readonly FieldName[];
  tree?: TreeInfo;
};

export const ANNOTATE_SOURCE: string = PROGRAM_SOURCES['annotate.c'];

/** From this line on annotate.c no longer changes the heap. */
export const SETTLED_LINE = 37;

const ITEM: TypeInfo = {
  name: 'struct item',
  values: ['int id', 'double weight', 'struct item * next', 'struct item * prev'],
  nexts: ['struct item * next', 'struct item * prev'],
  tree: {
    values: ['int id', 'double weight'],
    links: ['struct item * next', 'struct item * prev'],
    defaultTree: false,
  },
};

// The page offers no fields for a type that cannot be a list or tree.
const PAIR: TypeInfo = { name: 'struct pair', values: [], nexts: [] };

const LIST_NODE: TypeInfo = {
  name: 'struct node',
  values: ['int value', 'struct node * next'],
  nexts: ['struct node * next'],
};

const TREE_NODE: TypeInfo = {
  name: 'struct node',
  values: ['int value', 'struct node * left', 'struct node * right'],
  nexts: ['struct node * left', 'struct node * right'],
  tree: {
    values: ['int value'],
    links: ['struct node * left', 'struct node * right'],
    defaultTree: true,
  },
};

const program = (name: string, types: readonly TypeInfo[]) => ({ source: PROGRAM_SOURCES[name], types });

/** The programs this spec opens, with the types the Types section must list, in order. */
export const ANNOTATE_PROGRAMS: Record<string, { source: string; types: readonly TypeInfo[] }> = {
  'annotate.c': program('annotate.c', [ITEM, PAIR, LIST_NODE]),
  'linked_list.c': program('linked_list.c', [LIST_NODE]),
  'delete.c': program('delete.c', [LIST_NODE]),
  'bst.c': program('bst.c', [TREE_NODE]),
  'functions.c': program('functions.c', []),
};

/** Whether the type can be a list: it has a value and a next field. */
export const canBeList = (type: TypeInfo): boolean => type.values.length > 0 && type.nexts.length > 0;

/** Whether the type can be a binary tree: it has a value and at least two self-pointer fields. */
export const canBeTree = (type: TypeInfo): boolean =>
  type.tree !== undefined && type.tree.values.length > 0 && type.tree.links.length >= 2;
