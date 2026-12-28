import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  type DebugSection,
  readDebugSection,
  type TypeDeclaration,
} from '../debugger/wasm/debugSection';
import { structDeclarations } from '../debugger/wasm/structDeclarations';
import { compileAndInstrument } from '../debugger/wasm/instrumenter';
import { recordRun } from '../debugger/wasm/recording';
import { CLANG_TIMEOUT } from '../debugger/wasm/__tests__/recordingTestKit';
import { readVisualSection, type VisualTree } from '../debugger/wasm/visualSection';
import {
  readSource as readRolesSource,
  SOURCE_NAME as ROLES_NAME,
  TYPES as ROLES_TYPES,
} from '../../visualiser-debugger/Component/Configuration/__tests__/rolesProgram';
import { treeOptions } from './findTrees';

// treeOptions on real C (docs/structs-compiler.md, section 11, "What the page
// is told"): for each struct that could be drawn as a tree, the fields that
// can be its value, the links, and what findTrees picked. Most structs are in
// ./fixtures/tree_structs.c (findTrees' own fixture) and ./fixtures/tree_options.c.

type Options = NonNullable<TypeDeclaration['tree']>;
type Field = Options['values'][number];

const compile = async (name: string, source: string) => {
  const compiled = await compileAndInstrument(name, source);
  if (!compiled.ok) throw new Error(compiled.errors);
  const module = await WebAssembly.compile(compiled.wasm);
  return {
    wasm: compiled.wasm,
    debug: readDebugSection(module),
    annotated: readVisualSection(module)?.tree ?? null,
  };
};

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

const showField = ({ name, typeName, isChar }: Field) =>
  `${typeName} ${name}${isChar ? ' (char)' : ''}`;

const showOptions = (options: Options | undefined) =>
  options === undefined
    ? '(not in the map)'
    : `values [${options.values.map(showField).join(', ')}], links [${options.links
        .map(showField)
        .join(', ')}], found ${JSON.stringify(options.found)}`;

/**
 * What treeOptions should give `struct`: each field named, with its type as the
 * struct's TypeDeclaration has it (the name C writes for the field's type).
 */
const expectedOptions = (
  debug: DebugSection,
  struct: string,
  values: [string, boolean][],
  links: string[],
  found: Options['found']
): Options => {
  const declaration = structDeclarations(debug).find(({ typeName }) => typeName === struct);
  if (!declaration) throw new Error(`precondition: ${struct} is a declared struct`);
  const field = (name: string, isChar: boolean): Field => {
    const declared = declaration.fields.find((each) => each.name === name);
    if (!declared) throw new Error(`precondition: ${struct} has a field ${name}`);
    return { name, typeName: declared.typeName, isChar };
  };
  return {
    values: values.map(([name, isChar]) => field(name, isChar)),
    links: links.map((name) => field(name, false)),
    found,
  };
};

const found = (value: string, left: string, right: string) => ({ value, left, right });

type Case = [string, string, [string, boolean][], string[], Options['found']];

const TREE_STRUCTS_CASES: Case[] = [
  [
    'a plain tree node',
    'struct plain',
    [['value', false]],
    ['left', 'right'],
    found('value', 'left', 'right'),
  ],
  [
    'links through a typedef’d pointer, `Link left;`',
    'struct linked',
    [['value', false]],
    ['left', 'right'],
    found('value', 'left', 'right'),
  ],
  [
    'a const value and const and volatile links',
    'struct qualified',
    [['value', false]],
    ['left', 'right'],
    found('value', 'left', 'right'),
  ],
  [
    'right declared before left: fields in the order they’re declared',
    'struct backwards',
    [['value', false]],
    ['right', 'left'],
    found('value', 'left', 'right'),
  ],
  [
    'int height before int key: both can be the value, height is found',
    'struct heights',
    [
      ['height', false],
      ['key', false],
    ],
    ['left', 'right'],
    found('height', 'left', 'right'),
  ],
  [
    'a parent link is a link too, though not found',
    'struct parented',
    [['value', false]],
    ['parent', 'left', 'right'],
    found('value', 'left', 'right'),
  ],
  [
    'four links, left and right found',
    'struct four_links',
    [['value', false]],
    ['left', 'right', 'lchild', 'rchild'],
    found('value', 'left', 'right'),
  ],
  [
    'a char value is a char',
    'struct letter',
    [['letter', true]],
    ['left', 'right'],
    found('letter', 'left', 'right'),
  ],
  [
    'an enum before an int: both can be the value',
    'struct coloured',
    [
      ['colour', false],
      ['value', false],
    ],
    ['left', 'right'],
    found('value', 'left', 'right'),
  ],
  [
    'two bools and a float',
    'struct threaded',
    [
      ['lthread', false],
      ['rthread', false],
      ['weight', false],
    ],
    ['left', 'right'],
    found('weight', 'left', 'right'),
  ],
  [
    'an unnamed enum and a char array (an array isn’t a char)',
    'struct tinted',
    [
      ['tint', false],
      ['name', false],
    ],
    ['left', 'right'],
    found('name', 'left', 'right'),
  ],
  [
    'bit-fields and an int',
    'struct bits',
    [
      ['tag', false],
      ['more', false],
      ['value', false],
    ],
    ['left', 'right'],
    found('tag', 'left', 'right'),
  ],
  [
    'a const typedef of int',
    'struct keyed',
    [['key', false]],
    ['left', 'right'],
    found('key', 'left', 'right'),
  ],
  [
    'a char * is never a value; two char arrays are',
    'struct named',
    [
      ['name', false],
      ['other', false],
    ],
    ['left', 'right'],
    found('name', 'left', 'right'),
  ],
  [
    'a signed char array',
    'struct signed_name',
    [['name', false]],
    ['left', 'right'],
    found('name', 'left', 'right'),
  ],
  [
    'prev / next: options, but not a tree node by itself',
    'struct dlist',
    [['value', false]],
    ['prev', 'next'],
    null,
  ],
  [
    'links a and b: options, but not a tree node by itself',
    'struct pair',
    [['value', false]],
    ['a', 'b'],
    null,
  ],
];

const NOT_IN_TREE_STRUCTS: [string, string][] = [
  ['struct slist', 'one link, next'],
  ['struct only_left', 'one link, left'],
  ['struct elsewhere', 'its left and right point to another struct'],
  ['struct indirect', 'its left and right are pointers to pointers'],
  ['union overlaid', 'a union never is'],
  ['struct no_value', 'no field can be the value: a char *, an int array and a struct'],
];

describe('treeOptions on fixtures/tree_structs.c, with no annotation', () => {
  let debug: DebugSection;
  let options: Map<string, Options>;
  beforeAll(async () => {
    ({ debug } = await compile('tree_structs.c', fixture('tree_structs.c')));
    options = treeOptions(debug, null);
  }, CLANG_TIMEOUT);

  it.each(TREE_STRUCTS_CASES)('%s (%s)', (behaviour, struct, values, links, picked) => {
    expect(
      showOptions(options.get(struct)),
      `tree_structs.c ${struct}: ${behaviour}. treeOptions(debug, null).get('${struct}')`
    ).toBe(showOptions(expectedOptions(debug, struct, values, links, picked)));
    expect(
      options.get(struct),
      `tree_structs.c ${struct}: the whole TreeOptions object`
    ).toStrictEqual(expectedOptions(debug, struct, values, links, picked));
  });

  it.each(NOT_IN_TREE_STRUCTS)('%s isn’t in the map: %s', (struct, behaviour) => {
    expect(
      options.has(struct),
      `tree_structs.c ${struct}: ${behaviour}, so it can’t be a tree and treeOptions leaves it out. It gave ${showOptions(options.get(struct))}`
    ).toBe(false);
  });

  it('is a Map keyed by each struct’s own name, and found is what findTrees picks', () => {
    expect(options, 'treeOptions(debug, null) returns a Map').toBeInstanceOf(Map);
    const keys = [...options.keys()];
    expect(
      keys.filter((key) => !key.startsWith('struct ')),
      `tree_structs.c: keys that aren’t a struct’s own name (\`struct x\`), of [${keys.join(', ')}]`
    ).toEqual([]);
  });
});

describe('treeOptions on fixtures/tree_options.c: chars and structs that aren’t trees', () => {
  let debug: DebugSection;
  let options: Map<string, Options>;
  beforeAll(async () => {
    ({ debug } = await compile('tree_options.c', fixture('tree_options.c')));
    options = treeOptions(debug, null);
  }, CLANG_TIMEOUT);

  it('a plain char is a char through a typedef or const; signed and unsigned char are numbers', () => {
    const expected = expectedOptions(
      debug,
      'struct chars',
      [
        ['plain', true],
        ['constant', true],
        ['typedefd', true],
        ['const_typedefd', true],
        ['typedef_of_const', true],
        ['small', false],
        ['byte', false],
        ['typedef_small', false],
        ['text', false],
      ],
      ['left', 'right'],
      found('plain', 'left', 'right')
    );
    expect(
      showOptions(options.get('struct chars')),
      'tree_options.c struct chars: `char plain; const char constant; Letter typedefd; const Letter const_typedefd; ConstLetter typedef_of_const;` (typedef char Letter, typedef const char ConstLetter) are chars; `signed char small; unsigned char byte; Small typedef_small;` (typedef signed char Small) and `char text[4]` are not; `char *pointer` isn’t a value; the links are `CharsLink left, right` (typedef struct chars *CharsLink)'
    ).toBe(showOptions(expected));
  });

  it.each([
    ['union letters_union', 'a union never is, even with a char and two links'],
    ['struct one_link', 'one link'],
    ['struct no_value', 'its only other field is a char *'],
    ['struct other_links', 'its left and right point to struct chars'],
  ])('%s isn’t in the map: %s', (struct, behaviour) => {
    expect(
      options.has(struct),
      `tree_options.c ${struct}: ${behaviour}. treeOptions gave ${showOptions(options.get(struct))}`
    ).toBe(false);
  });
});

describe('treeOptions with a //@structs tree annotation', () => {
  const PROGRAM = (annotation: string) => `#include <stddef.h>
struct labelled { char *label; int count; struct labelled *left; struct labelled *right; };
struct dlist { int value; struct dlist *prev; struct dlist *next; };
${annotation}
int main(void) {
    struct labelled *labelled = NULL;
    struct dlist *dlist = NULL;
    return 0;
}
`;

  it.each([
    [
      'names a char * as the value: the field it names is in the options, and found is the annotation',
      '//@structs tree(struct labelled, value: label, left: left, right: right)',
      'struct labelled',
      [
        ['label', false],
        ['count', false],
      ] as [string, boolean][],
      ['left', 'right'],
      found('label', 'left', 'right'),
    ],
    [
      'names prev and next of a doubly linked list: found is the annotation',
      '//@structs tree(struct dlist, value: value, left: prev, right: next)',
      'struct dlist',
      [['value', false]] as [string, boolean][],
      ['prev', 'next'],
      found('value', 'prev', 'next'),
    ],
  ])(
    'an annotation that %s',
    async (behaviour, annotation, struct, values, links, picked) => {
      const { debug, annotated } = await compile('annotated.c', PROGRAM(annotation));
      expect(annotated, `precondition: the section has \`${annotation}\``).not.toBeNull();
      const options = treeOptions(debug, annotated as VisualTree);
      expect(
        showOptions(options.get(struct)),
        `\`${annotation}\` on ${struct}: ${behaviour}. treeOptions(debug, annotated).get('${struct}')`
      ).toBe(showOptions(expectedOptions(debug, struct, values, links, picked)));
    },
    CLANG_TIMEOUT
  );
});

describe('recordRun’s types carry tree', () => {
  it(
    `on ${ROLES_NAME}: tree on struct node and struct pair only, left out (not null) on the typedef Node and the others`,
    async () => {
      const { wasm } = await compile(ROLES_NAME, readRolesSource());
      const { types } = await recordRun(wasm);
      const show = (all: TypeDeclaration[]) =>
        all
          .map(
            (type) =>
              `${type.typeName}: ${'tree' in type ? showOptions(type.tree) : '(no tree key)'}`
          )
          .join('\n    ');
      expect(
        show(types),
        `${ROLES_NAME} (Configuration/__tests__): recordRun(wasm).types, each with its tree. struct node has height and key as values and Tree links; the typedef Node gets no tree, as the heap has the struct’s own name; struct list (one link) and struct point (no links) get none`
      ).toBe(show(ROLES_TYPES));
      expect(
        types,
        `${ROLES_NAME}: recordRun’s types are exactly rolesProgram.ts’s TYPES, which the panel’s tests use`
      ).toStrictEqual(ROLES_TYPES);
    },
    CLANG_TIMEOUT
  );

  it(
    'from the program’s annotation: found is what it names',
    async () => {
      const source = `#include <stddef.h>
struct dlist { int value; struct dlist *prev; struct dlist *next; };
//@structs tree(struct dlist, value: value, left: prev, right: next)
int main(void) {
    struct dlist *dlist = NULL;
    return 0;
}
`;
      const { wasm } = await compile('annotated_dlist.c', source);
      const { types } = await recordRun(wasm);
      const dlist = types.find((type) => type.typeName === 'struct dlist');
      expect(
        dlist?.tree?.found,
        '`struct dlist { int value; struct dlist *prev, *next; }` annotated `//@structs tree(struct dlist, value: value, left: prev, right: next)`: recordRun’s struct dlist has tree.found from the annotation, as findTrees can’t pair prev and next'
      ).toEqual(found('value', 'prev', 'next'));
    },
    CLANG_TIMEOUT
  );
});
