// The programs the Configure spec (2c.3) opens, with the types its Types
// section must list. annotate.c holds three structs: a list with two self
// pointers, one that cannot be a list, and a plain list. Pure, so it is unit
// tested in Node.
import { PROGRAM_SOURCES } from './programs.ts';

/** A field as a select shows it, such as `int id` or `struct item * next`. */
export type FieldName = string;

/** A type row: its name, the fields Node Data offers and the fields Next Node offers. */
export type TypeInfo = { name: string; values: readonly FieldName[]; nexts: readonly FieldName[] };

export const ANNOTATE_SOURCE: string = PROGRAM_SOURCES['annotate.c'];

/** From this line on annotate.c no longer changes the heap. */
export const SETTLED_LINE = 37;

const ITEM: TypeInfo = {
  name: 'struct item',
  values: ['int id', 'double weight', 'struct item * next', 'struct item * prev'],
  nexts: ['struct item * next', 'struct item * prev'],
};

// The page offers no fields for a type that cannot be a list.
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

/** A function definition's first line, such as `struct item *add(struct item *head, int id) {`: unindented, with no `;`. */
const SIGNATURE = /^[A-Za-z_][\w\s*]*?\b(\w+)\s*\([^;]*$/;

/**
 * The C function this line (from 1) is in, from its signature to its closing
 * `}`, or null outside one. Only a function's closing `}` may be unindented
 * inside it, as in every program above.
 */
export function functionAtLine(source: string, line: number): string | null {
  let name: string | null = null;
  for (const [i, text] of source.split('\n').entries()) {
    name ??= SIGNATURE.exec(text)?.[1] ?? null;
    if (i + 1 === line) return name;
    if (text.startsWith('}')) name = null;
  }
  return null;
}

/** The function whose variables the page lists at this line of a program above, or null for an unknown program or no line. */
export function frameAtLine(program: string | null, line: number | null): string | null {
  if (program === null || line === null || !Object.hasOwn(ANNOTATE_PROGRAMS, program)) return null;
  return functionAtLine(ANNOTATE_PROGRAMS[program].source, line);
}

/** Whether the type can be a list: it has a value and a next field. */
export const canBeList = (type: TypeInfo): boolean => type.values.length > 0 && type.nexts.length > 0;
