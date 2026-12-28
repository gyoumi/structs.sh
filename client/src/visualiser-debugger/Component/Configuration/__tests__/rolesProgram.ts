import { readFileSync } from 'node:fs';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';

// What the debugger is told about ./roles_program.c (docs/structs-compiler.md,
// section 11), for the Configure panel's tests. TYPES is recordRun's `types`
// for it and STATE the step on the line marked @state, as toProgramState makes
// it. Both were recorded from the file; treeOptions.test.ts records it again
// and checks they still match, `links`, `list` and `tree` included.

export const SOURCE_NAME = 'roles_program.c';

/** The C source. Read it from a test in Vitest's node environment, where the module's URL is a file. */
export const readSource = () => readFileSync(new URL('./roles_program.c', import.meta.url), 'utf8');

const NODE_FIELDS = [
  { name: 'height', typeName: 'int' },
  { name: 'key', typeName: 'int' },
  { name: 'left', typeName: 'Tree' },
  { name: 'right', typeName: 'Tree' },
];

/** `struct node`'s tree options: two ints that can be the value, and two links. */
export const NODE_TREE: NonNullable<TypeDeclaration['tree']> = {
  values: [
    { name: 'height', typeName: 'int', isChar: false },
    { name: 'key', typeName: 'int', isChar: false },
  ],
  links: [
    { name: 'left', typeName: 'Tree', isChar: false },
    { name: 'right', typeName: 'Tree', isChar: false },
  ],
  found: { value: 'height', left: 'left', right: 'right' },
};

/** `struct pair`'s: links a and b aren't a left and right, so nothing is found. */
export const PAIR_TREE: NonNullable<TypeDeclaration['tree']> = {
  values: [
    { name: 'tag', typeName: 'char', isChar: true },
    { name: 'value', typeName: 'int', isChar: false },
  ],
  links: [
    { name: 'a', typeName: 'struct pair *', isChar: false },
    { name: 'b', typeName: 'struct pair *', isChar: false },
  ],
  found: null,
};

/** What a list's node can show, by struct: every field here, and the first number or `char` to start on. */
const NODE_LIST: NonNullable<TypeDeclaration['list']> = {
  values: [...NODE_TREE.values, ...NODE_TREE.links],
  value: 'height',
};
const PAIR_LIST: NonNullable<TypeDeclaration['list']> = {
  values: [...PAIR_TREE.values, ...PAIR_TREE.links],
  value: 'tag',
};

export const TYPES: TypeDeclaration[] = [
  {
    typeName: 'struct node',
    fields: NODE_FIELDS,
    links: ['left', 'right'],
    list: NODE_LIST,
    tree: NODE_TREE,
  },
  { typeName: 'Node', fields: NODE_FIELDS, links: ['left', 'right'] },
  {
    typeName: 'struct list',
    fields: [
      { name: 'value', typeName: 'int' },
      { name: 'next', typeName: 'struct list *' },
    ],
    links: ['next'],
    list: {
      values: [
        { name: 'value', typeName: 'int', isChar: false },
        { name: 'next', typeName: 'struct list *', isChar: false },
      ],
      value: 'value',
    },
  },
  {
    typeName: 'struct pair',
    fields: [
      { name: 'tag', typeName: 'char' },
      { name: 'value', typeName: 'int' },
      { name: 'a', typeName: 'struct pair *' },
      { name: 'b', typeName: 'struct pair *' },
    ],
    links: ['a', 'b'],
    list: PAIR_LIST,
    tree: PAIR_TREE,
  },
  {
    typeName: 'struct point',
    fields: [
      { name: 'x', typeName: 'int' },
      { name: 'y', typeName: 'int' },
    ],
  },
];

export const typeNamed = (typeName: string): TypeDeclaration => {
  const found = TYPES.find((type) => type.typeName === typeName);
  if (!found) throw new Error(`rolesProgram.ts has no type ${typeName}`);
  return found;
};

/** The tree node `t` and `root` point at, and the list node `l` points at. */
export const TREE_NODE = '0x10290';
export const LIST_NODE = '0x102b0';

export const STATE: ProgramState = {
  location: {
    fileName: SOURCE_NAME,
    lineText: '    return here.x - 1; // @state',
    lineNumber: 35,
    function: 'main',
  },
  variables: {
    t: { addr: '0xfff8', typeName: 'Tree', value: TREE_NODE },
    root: { addr: '0xfff4', typeName: 'Node *', value: TREE_NODE },
    spare: { addr: '0xfff0', typeName: 'struct node *', value: '0x0' },
    l: { addr: '0xffec', typeName: 'struct list *', value: LIST_NODE },
    none: { addr: '0xffe8', typeName: 'struct list *', value: '0x0' },
    p: { addr: '0xffe4', typeName: 'struct pair *', value: '0x0' },
    here: { addr: '0xffd8', typeName: 'struct point', value: { x: 1, y: 2 } },
    x: { addr: '0xffd4', typeName: 'int', value: 3 },
    px: { addr: '0xffd0', typeName: 'int *', value: '0xffd4' },
  },
  heap: {
    [LIST_NODE]: {
      addr: LIST_NODE,
      typeName: 'struct list',
      value: {
        value: { typeName: 'int', value: 4 },
        next: { typeName: 'struct list *', value: '0x0' },
      },
    },
    [TREE_NODE]: {
      addr: TREE_NODE,
      typeName: 'struct node',
      value: {
        height: { typeName: 'int', value: 1 },
        key: { typeName: 'int', value: 7 },
        left: { typeName: 'Tree', value: '0x0' },
        right: { typeName: 'Tree', value: '0x0' },
      },
    },
  },
};
