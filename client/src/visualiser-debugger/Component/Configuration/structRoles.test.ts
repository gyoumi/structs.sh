import { describe, expect, it } from 'vitest';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import {
  type DataStructureAnnotation,
  DataStructureType,
  StructRole,
} from '../../Types/annotationType';
import { annotationFor, defaultAnnotation } from './structRoles';
import { TYPES, typeNamed } from './__tests__/rolesProgram';

// structRoles.ts (docs/structs-compiler.md, section 11, "Which structs are
// drawn, and as what"): what a struct is drawn as by default, and with its
// first choice of fields for a role. TYPES is what the recorder gives for
// ./__tests__/roles_program.c; the two below are hand-written in the same shape.

const DLIST: TypeDeclaration = {
  typeName: 'struct dlist',
  fields: [
    { name: 'value', typeName: 'int' },
    { name: 'prev', typeName: 'struct dlist *' },
    { name: 'next', typeName: 'struct dlist *' },
  ],
  tree: {
    values: [{ name: 'value', typeName: 'int', isChar: false }],
    links: [
      { name: 'prev', typeName: 'struct dlist *', isChar: false },
      { name: 'next', typeName: 'struct dlist *', isChar: false },
    ],
    found: null,
  },
};

const PARENTED: TypeDeclaration = {
  typeName: 'struct parented',
  fields: [
    { name: 'parent', typeName: 'struct parented *' },
    { name: 'left', typeName: 'struct parented *' },
    { name: 'right', typeName: 'struct parented *' },
    { name: 'value', typeName: 'int' },
  ],
  tree: {
    values: [{ name: 'value', typeName: 'int', isChar: false }],
    links: [
      { name: 'parent', typeName: 'struct parented *', isChar: false },
      { name: 'left', typeName: 'struct parented *', isChar: false },
      { name: 'right', typeName: 'struct parented *', isChar: false },
    ],
    found: { value: 'value', left: 'left', right: 'right' },
  },
};

const describeType = ({ typeName, fields, tree }: TypeDeclaration) =>
  `${typeName} { ${fields.map((f) => `${f.typeName} ${f.name};`).join(' ')} }${
    tree ? ` with tree.found ${JSON.stringify(tree.found)}` : ' (no tree)'
  }`;

/** An annotation as `kind value / left, right` or `kind value / next`, or `null`. */
const show = (annotation: DataStructureAnnotation | null | undefined) => {
  if (annotation === undefined) return 'undefined';
  if (annotation === null) return 'null';
  switch (annotation.type) {
    case DataStructureType.BinaryTree:
      return `${annotation.typeName} as tree: value ${annotation.value.name}, left ${annotation.left.name}, right ${annotation.right.name}`;
    case DataStructureType.LinkedList:
      return `${annotation.typeName} as list: value ${annotation.value.name}, next ${annotation.next.name}`;
    default:
      return JSON.stringify(annotation);
  }
};

const tree = (typeName: string, value: string, left: string, right: string) =>
  `${typeName} as tree: value ${value}, left ${left}, right ${right}`;
const list = (typeName: string, value: string, next: string) =>
  `${typeName} as list: value ${value}, next ${next}`;

describe('StructRole', () => {
  it('has a Binary Tree Node role beside the list’s', () => {
    expect(StructRole.BinaryTree, 'StructRole.BinaryTree, the role the panel shows').toBe(
      'Binary Tree Node'
    );
    expect(StructRole.LinkedList, 'StructRole.LinkedList, as today').toBe('Linked List Node');
    expect(StructRole.Empty, 'StructRole.Empty, as today').toBe('Not Visualized');
  });
});

describe('defaultAnnotation: what a struct is drawn as when the program is compiled', () => {
  it.each([
    [
      'a tree when tree.found is set, with its fields',
      typeNamed('struct node'),
      tree('struct node', 'height', 'left', 'right'),
    ],
    [
      'nothing for a typedef of a tree struct, as the heap has the struct’s own name',
      typeNamed('Node'),
      'null',
    ],
    [
      'a list when there’s no tree but a list can be found',
      typeNamed('struct list'),
      list('struct list', 'value', 'next'),
    ],
    [
      'a list when tree options exist but nothing was found, first value and first pointer as today',
      typeNamed('struct pair'),
      list('struct pair', 'tag', 'a'),
    ],
    [
      'a list for prev and next, as today (its first pointer)',
      DLIST,
      list('struct dlist', 'value', 'prev'),
    ],
    ['nothing for a struct with no links', typeNamed('struct point'), 'null'],
    [
      'a tree with found’s links, not the first two',
      PARENTED,
      tree('struct parented', 'value', 'left', 'right'),
    ],
  ])('%s', (behaviour, type, expected) => {
    expect(
      show(defaultAnnotation(type)),
      `defaultAnnotation(${describeType(type)}): ${behaviour}`
    ).toBe(expected);
  });

  it('gives a whole annotation: typeName, type and each field’s name', () => {
    const annotation = defaultAnnotation(typeNamed('struct node'));
    expect(
      annotation,
      `defaultAnnotation(${describeType(typeNamed('struct node'))}): a BinaryTreeAnnotation`
    ).toMatchObject({
      typeName: 'struct node',
      type: DataStructureType.BinaryTree,
      value: { name: 'height' },
      left: { name: 'left' },
      right: { name: 'right' },
    });
  });
});

describe('annotationFor: the struct drawn as a role, with its first choice of fields', () => {
  it.each([
    [
      'struct node',
      StructRole.BinaryTree,
      'tree.found',
      tree('struct node', 'height', 'left', 'right'),
    ],
    [
      'struct pair',
      StructRole.BinaryTree,
      'no found: the first value and the first two links',
      tree('struct pair', 'tag', 'a', 'b'),
    ],
    ['struct list', StructRole.BinaryTree, 'one link, no tree options: it can’t be', 'null'],
    ['struct point', StructRole.BinaryTree, 'no links: it can’t be', 'null'],
    ['struct point', StructRole.LinkedList, 'no links: it can’t be', 'null'],
    [
      'struct node',
      StructRole.LinkedList,
      'links typed `Tree` aren’t found as a list’s next, as today',
      'null',
    ],
    [
      'struct pair',
      StructRole.LinkedList,
      'the list’s first choice, as today',
      list('struct pair', 'tag', 'a'),
    ],
    [
      'struct list',
      StructRole.LinkedList,
      'the list’s first choice, as today',
      list('struct list', 'value', 'next'),
    ],
    ['struct node', StructRole.Empty, 'Not Visualized is never drawn', 'null'],
    ['struct list', StructRole.Empty, 'Not Visualized is never drawn', 'null'],
  ])('%s as %s: %s', (typeName, role, behaviour, expected) => {
    const type = typeNamed(typeName);
    expect(
      show(annotationFor(type, role)),
      `annotationFor(${describeType(type)}, '${role}'): ${behaviour}`
    ).toBe(expected);
  });

  it.each([
    [
      DLIST,
      'no found: value, then prev and next, the first two links',
      tree('struct dlist', 'value', 'prev', 'next'),
    ],
    [
      PARENTED,
      'found’s left and right, though parent is the first link',
      tree('struct parented', 'value', 'left', 'right'),
    ],
  ])('%s as Binary Tree Node: %s', (type, behaviour, expected) => {
    expect(
      show(annotationFor(type, StructRole.BinaryTree)),
      `annotationFor(${describeType(type)}, 'Binary Tree Node'): ${behaviour}`
    ).toBe(expected);
  });

  it('agrees with defaultAnnotation for each struct’s default role', () => {
    const disagreements = TYPES.flatMap((type) => {
      const byDefault = defaultAnnotation(type);
      if (byDefault === null) return [];
      const role =
        byDefault.type === DataStructureType.BinaryTree
          ? StructRole.BinaryTree
          : StructRole.LinkedList;
      const chosen = annotationFor(type, role);
      return show(chosen) === show(byDefault)
        ? []
        : [
            `${type.typeName}: default ${show(byDefault)}, annotationFor('${role}') ${show(chosen)}`,
          ];
    });
    expect(
      disagreements,
      'roles_program.c’s types: defaultAnnotation(type) is annotationFor(type, its role)'
    ).toEqual([]);
  });
});
