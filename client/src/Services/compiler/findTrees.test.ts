import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { DebugSection, readDebugSection } from '../debugger/wasm/debugSection';
import { compileAndInstrument } from '../debugger/wasm/instrumenter';
import { CLANG_TIMEOUT } from '../debugger/wasm/__tests__/recordingTestKit';
import { readVisualSection, type VisualTree } from '../debugger/wasm/visualSection';
import { findTrees } from './findTrees';

// findTrees on real C (docs/structs-compiler.md, section 10). Most structs are
// in ./fixtures/tree_structs.c, compiled once; the annotated programs are
// below, as a program can annotate only one tree.

const tree = (struct: string, value: string, left: string, right: string): VisualTree => ({
  struct,
  value,
  left,
  right,
});

const compile = async (name: string, source: string) => {
  const compiled = await compileAndInstrument(name, source);
  if (!compiled.ok) throw new Error(compiled.errors);
  const module = await WebAssembly.compile(compiled.wasm);
  return { debug: readDebugSection(module), annotated: readVisualSection(module)?.tree ?? null };
};

const show = (trees: VisualTree[]) =>
  trees.map((t) => `${t.struct} {${t.value}; ${t.left}, ${t.right}}`).join('\n    ') || '(none)';

/** The structs named, in the order debug.types has them, each once. */
const structsInOrder = (debug: DebugSection, names: string[]) => [
  ...new Set(
    debug.types
      .filter((type) => type.kind === 'struct' && names.includes(type.name))
      .map((type) => type.name)
  ),
];

const TREES: [string, VisualTree][] = [
  ['a plain struct', tree('struct plain', 'value', 'left', 'right')],
  [
    'a typedef’d struct whose links are a typedef’d pointer, `Link left;`',
    tree('struct linked', 'value', 'left', 'right'),
  ],
  [
    'links through a typedef of the struct, `ViaTypedef *left;`',
    tree('struct via_typedef', 'value', 'left', 'right'),
  ],
  [
    'a const value and const and volatile links',
    tree('struct qualified', 'value', 'left', 'right'),
  ],
  [
    'right declared before left, the value between them',
    tree('struct backwards', 'value', 'left', 'right'),
  ],
  ['leftChild / rightChild', tree('struct camel', 'value', 'leftChild', 'rightChild')],
  ['p_left / p_right', tree('struct snake', 'value', 'p_left', 'p_right')],
  ['l / r', tree('struct letters', 'value', 'l', 'r')],
  ['lchild / rchild', tree('struct childs', 'value', 'lchild', 'rchild')],
  [
    'LEFT / Right: case is ignored, and names are kept as written',
    tree('struct shouty', 'value', 'LEFT', 'Right'),
  ],
  ['LeftChild / rightCHILD', tree('struct mixed_case', 'value', 'LeftChild', 'rightCHILD')],
  ['a parent link is ignored', tree('struct parented', 'value', 'left', 'right')],
  [
    'left, right, lchild, rchild: two pairs, and left is the left link declared first',
    tree('struct four_links', 'value', 'left', 'right'),
  ],
  [
    'lchild, left, right, rchild: lchild is the left link declared first, though left / right is complete earlier',
    tree('struct lchild_first', 'value', 'lchild', 'rchild'),
  ],
  [
    'right, lchild, left, rchild: a right link declared before every left, and lchild is the left link declared first',
    tree('struct right_first', 'value', 'lchild', 'rchild'),
  ],
  [
    'rchild, right, left, lchild: both right links declared first, and left is the left link declared first',
    tree('struct rights_first', 'value', 'left', 'right'),
  ],
  [
    'left, lchild, rchild, right: left is the left link declared first, though lchild / rchild is complete earlier',
    tree('struct nested_pairs', 'value', 'left', 'right'),
  ],
  [
    'lchild, left, right: lchild has no rchild, so it isn’t a left link, and left / right is the pair',
    tree('struct lone_lchild', 'value', 'left', 'right'),
  ],
  [
    'int height before int key: the first number, height',
    tree('struct heights', 'height', 'left', 'right'),
  ],
  ['a char value, declared after a link', tree('struct letter', 'letter', 'left', 'right')],
  [
    'an enum before an int: the int, as an enum is usually a flag',
    tree('struct coloured', 'value', 'left', 'right'),
  ],
  [
    'two bools before a float: the float, as a bool is usually a flag',
    tree('struct threaded', 'weight', 'left', 'right'),
  ],
  [
    'an unnamed enum before a char array: the char array',
    tree('struct tinted', 'name', 'left', 'right'),
  ],
  ['only a _Bool', tree('struct flagged', 'flag', 'left', 'right')],
  [
    'only a _Bool and an enum: the first of them, the _Bool',
    tree('struct hued', 'seen', 'left', 'right'),
  ],
  ['a double', tree('struct weighed', 'weight', 'left', 'right')],
  ['a bit-field before an int: the first bit-field', tree('struct bits', 'tag', 'left', 'right')],
  ['a const typedef of int, `const Key key;`', tree('struct keyed', 'key', 'left', 'right')],
  [
    'no number, a char * and two char arrays: the first char array',
    tree('struct named', 'name', 'left', 'right'),
  ],
  [
    'a long after a char array: a number wins',
    tree('struct number_later', 'count', 'left', 'right'),
  ],
  [
    'no number, a char * and a signed char array: the signed char array',
    tree('struct signed_name', 'name', 'left', 'right'),
  ],
  [
    'no number, an unsigned char array before a char array: the unsigned char array',
    tree('struct unsigned_name', 'name', 'left', 'right'),
  ],
];

const NOT_TREES: [string, string][] = [
  ['struct dlist', 'prev / next is a doubly linked list'],
  ['struct slist', 'one link, next, is a singly linked list'],
  ['struct pair', 'two links named a and b don’t pair up'],
  ['struct only_left', 'a left link with no right'],
  ['struct elsewhere', 'left and right point to another struct, struct plain'],
  ['struct indirect', 'left and right are pointers to pointers'],
  ['union overlaid', 'its value and links share the same memory'],
  ['struct no_value', 'no number and no char array: a char *, an int array and a struct'],
];

describe('findTrees on fixtures/tree_structs.c, with no annotation', () => {
  const source = readFileSync(new URL('./fixtures/tree_structs.c', import.meta.url), 'utf8');
  const declaration = (struct: string) =>
    source
      .split('\n')
      .find((line) => line.includes(`${struct} {`))
      ?.trim() ?? `(${struct} not found in tree_structs.c)`;
  let debug: DebugSection;
  let found: VisualTree[];
  beforeAll(async () => {
    ({ debug } = await compile('tree_structs.c', source));
    found = findTrees(debug, null);
  }, CLANG_TIMEOUT);

  it.each(TREES)('finds %s', (behaviour, expected) => {
    expect(
      found.find(({ struct }) => struct === expected.struct),
      `tree_structs.c \`${declaration(expected.struct)}\`: ${behaviour}\n  findTrees found:\n    ${show(found)}`
    ).toEqual(expected);
  });

  it.each(NOT_TREES)('%s isn’t a tree: %s', (struct, behaviour) => {
    expect(
      found.find((t) => t.struct === struct),
      `tree_structs.c \`${declaration(struct)}\`: ${behaviour}, so no tree`
    ).toBeUndefined();
  });

  it('returns each tree struct once, in the order of debug.types, and nothing else', () => {
    const names = TREES.map(([, t]) => t.struct);
    const order = structsInOrder(debug, names);
    expect(order, 'precondition: every tree struct is in tree_structs.c’s debug info').toHaveLength(
      names.length
    );
    expect(
      found.map(({ struct }) => struct),
      `tree_structs.c: the ${names.length} tree structs, in debug.types order\n  findTrees found:\n    ${show(found)}`
    ).toEqual(order);
  });

  it('an annotation passed in wins for its struct, in the same place, and the rest are still found', () => {
    const annotated = tree('struct plain', 'value', 'right', 'left');
    const withAnnotation = findTrees(debug, annotated);
    expect(
      withAnnotation,
      `tree_structs.c with annotation ${show([annotated])}: struct plain swaps its links, the rest are as without it\n  findTrees found:\n    ${show(withAnnotation)}`
    ).toEqual(found.map((t) => (t.struct === 'struct plain' ? annotated : t)));
  });
});

describe('findTrees with a //@structs tree annotation', () => {
  const STRUCTS = `#include <stddef.h>
struct plain { int value; struct plain *left; struct plain *right; };
struct dlist { int value; struct dlist *prev; struct dlist *next; };
struct pair { int value; struct pair *a; struct pair *b; };
struct heights { int height; int key; struct heights *left; struct heights *right; };
struct camel { int value; struct camel *leftChild; struct camel *rightChild; };
`;
  const MAIN = `int main(void) {
    struct plain *plain = NULL;
    struct dlist *dlist = NULL;
    struct pair *pair = NULL;
    struct heights *heights = NULL;
    struct camel *camel = NULL;
    return 0;
}
`;
  const INFERRED = [
    tree('struct plain', 'value', 'left', 'right'),
    tree('struct heights', 'height', 'left', 'right'),
    tree('struct camel', 'value', 'leftChild', 'rightChild'),
  ];

  it.each([
    [
      'names prev / next of a doubly linked list, which inference rejects',
      '//@structs tree(struct dlist, value: value, left: prev, right: next)',
      tree('struct dlist', 'value', 'prev', 'next'),
    ],
    [
      'picks key where inference picks height',
      '//@structs tree(struct heights, value: key, left: left, right: right)',
      tree('struct heights', 'key', 'left', 'right'),
    ],
  ])(
    'an annotation that %s',
    async (behaviour, annotation, expected) => {
      const { debug, annotated } = await compile('annotated.c', `${STRUCTS}${annotation}\n${MAIN}`);
      expect(annotated, `precondition: the section has the annotation \`${annotation}\``).toEqual(
        expected
      );
      const found = findTrees(debug, annotated);
      const all = [...INFERRED.filter((t) => t.struct !== expected.struct), expected];
      const order = structsInOrder(
        debug,
        all.map((t) => t.struct)
      );
      expect(
        found,
        `structs plain, dlist, pair, heights and camel with \`${annotation}\`: ${behaviour}. The annotated struct is in its debug.types place, the others are found as without it (heights with value height), and pair isn’t a tree\n  findTrees found:\n    ${show(found)}`
      ).toEqual(order.map((name) => all.find((t) => t.struct === name)));
    },
    CLANG_TIMEOUT
  );

  it(
    'a struct name two functions each define is found once, as the first that is a tree node',
    async () => {
      const source = `#include <stddef.h>
void first(void) { struct node { int x; }; struct node *a = NULL; }
void second(void) { struct node { int value; struct node *left, *right; }; struct node *b = NULL; }
void third(void) { struct node { int key; struct node *l, *r; }; struct node *c = NULL; }
int main(void) { first(); second(); third(); return 0; }
`;
      const { debug } = await compile('same_name.c', source);
      const nodes = debug.types.filter(
        (type) => type.kind === 'struct' && type.name === 'struct node'
      );
      expect(nodes, 'precondition: debug.types has all three `struct node`s').toHaveLength(3);
      const second = tree('struct node', 'value', 'left', 'right');
      expect(
        findTrees(debug, null),
        'three functions each define `struct node`: not a tree, value/left/right, key/l/r. Only the second is found'
      ).toEqual([second]);
      const annotated = tree('struct node', 'key', 'l', 'r');
      expect(
        findTrees(debug, annotated),
        'the same program with `struct node` annotated as key/l/r: only the annotation, once'
      ).toEqual([annotated]);
    },
    CLANG_TIMEOUT
  );

  it(
    'a program with no structs has no trees',
    async () => {
      const { debug } = await compile(
        'none.c',
        'int main(void) {\n    int x = 1;\n    return x - 1;\n}\n'
      );
      expect(
        findTrees(debug, null),
        '`int main(void) { int x = 1; return x - 1; }`: no trees'
      ).toEqual([]);
    },
    CLANG_TIMEOUT
  );
});
