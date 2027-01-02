import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';
import { drawLists } from '../Visualizer/Lists/drawLists';
import {
  drawSteps,
  recorded,
  type Recorded,
  stepAt,
} from '../Visualizer/Lists/__tests__/listsTestKit';
import { DataStructureType } from '../../Types/annotationType';
import { defaultAnnotation } from './structRoles';
import { declaredTypes } from './__tests__/declaredTypes';

// What a list's node shows (docs/structs-compiler.md, section 11, "What a
// list's node shows"): the fields a struct's declaration offers in `list`, the
// one it starts on, and what the node made of it then says in the drawing.
// Every declaration and drawing here comes from compiling and running real C:
// ./__tests__/value_forms.c, and structs written out for every order of fields.

const SOURCE = readFileSync(new URL('./__tests__/value_forms.c', import.meta.url), 'utf8');

/** A struct as the program declares it: `struct item { struct item * next; Item value; }`. */
const written = ({ typeName, fields }: TypeDeclaration) =>
  `${typeName} { ${fields.map((field) => `${field.typeName} ${field.name};`).join(' ')} }`;

/** `list` as `offers [struct item * next, Letter value (char)], starts on value`. */
const showList = ({ list }: TypeDeclaration) =>
  list === undefined
    ? '(no list)'
    : `offers [${list.values
        .map(({ name, typeName, isChar }) => `${typeName} ${name}${isChar ? ' (char)' : ''}`)
        .join(', ')}], starts on ${list.value}`;

/** What a node says: the text itself, or the address of its own node or of main's `text`. */
type Label = string | { addressOf: 'itself' | 'text' };

type Case = [struct: string, form: string, offers: string[], startsOn: string, label: Label];

/** A struct whose next comes first, then one `value` of type `type`. */
const nextThen = (struct: string, type: string, label: Label, isChar = false): Case => [
  struct,
  `next, then \`${type} value\``,
  [`struct ${struct} * next`, `${type} value${isChar ? ' (char)' : ''}`],
  'value',
  label,
];

const NUMBERS: Case[] = [
  nextThen('item', 'Item', '5'),
  nextThen('again', 'Again', '6'),
  nextThen('fixed', 'Fixed', '7'),
  nextThen('natural', 'unsigned int', '4000000000'),
  nextThen('long_int', 'long', '-8'),
  nextThen('longest', 'unsigned long long', '5000000000'),
  nextThen('constant', 'const int', '9'),
  nextThen('short_int', 'short', '-10'),
  nextThen('real', 'double', '2.5'),
  nextThen('bits', 'unsigned int', '3'),
  nextThen('byte', 'unsigned char', '65'),
  nextThen('small', 'signed char', '66'),
];

const CHARACTERS: Case[] = [
  nextThen('plain_char', 'char', "'A'", true),
  nextThen('letter', 'Letter', "'A'", true),
  nextThen('mark', 'Mark', "'B'", true),
  nextThen('name', 'char [20]', '"an"'),
  nextThen('named', 'Name', '"bo"'),
];

const FLAGS: Case[] = [
  nextThen('coloured', 'enum colour', '1'),
  nextThen('suited', 'Suit', '1'),
  nextThen('seen', '_Bool', '1'),
  nextThen('flagged', 'Flag', '1'),
];

const OTHERS: Case[] = [
  nextThen('word', 'char *', { addressOf: 'text' }),
  nextThen('inside', 'struct pair', '{…}'),
  nextThen('inside_typedef', 'Pair', '{…}'),
];

const ONLY_LINKS: Case[] = [
  [
    'overlaid',
    'a union isn’t offered, so only next is',
    ['struct overlaid * next'],
    'next',
    { addressOf: 'itself' },
  ],
  [
    'counts',
    'an `int [3]` isn’t offered, so only next is',
    ['struct counts * next'],
    'next',
    { addressOf: 'itself' },
  ],
  [
    'only_next',
    'next is the only field, and is still drawn',
    ['struct only_next * next'],
    'next',
    { addressOf: 'itself' },
  ],
  [
    'only_link',
    '`Link next` is the only field, and is still drawn',
    ['Link next'],
    'next',
    { addressOf: 'itself' },
  ],
];

const CHOICES: Case[] = [
  [
    'both_ways',
    'prev and next, then a number',
    ['struct both_ways * prev', 'struct both_ways * next', 'Item value'],
    'value',
    '12',
  ],
  [
    'both_word',
    'prev and next, then a pointer to something else',
    ['struct both_word * prev', 'struct both_word * next', 'char * word'],
    'word',
    { addressOf: 'text' },
  ],
  [
    'flags_first',
    'a `_Bool` and an enum before a number',
    ['_Bool seen', 'enum colour colour', 'struct flags_first * next', 'int count'],
    'count',
    '13',
  ],
  [
    'flag_or_word',
    'a pointer and a struct before a `_Bool`',
    ['char * word', 'struct pair pair', 'struct flag_or_word * next', '_Bool seen'],
    'seen',
    '1',
  ],
  [
    'word_first',
    'a pointer before a number',
    ['char * word', 'struct word_first * next', 'int count'],
    'count',
    '14',
  ],
  [
    'pair_first',
    'a struct before a number',
    ['struct pair pair', 'struct pair_first * next', 'int count'],
    'count',
    '15',
  ],
  [
    'word_then_pair',
    'a pointer, then a struct: the first of them',
    ['struct word_then_pair * next', 'char * word', 'struct pair pair'],
    'word',
    { addressOf: 'text' },
  ],
  [
    'pair_then_word',
    'a struct, then a pointer: the first of them',
    ['struct pair_then_word * next', 'struct pair pair', 'char * word'],
    'pair',
    '{…}',
  ],
  [
    'name_then_id',
    'an array of char, then a number: the first of them',
    ['struct name_then_id * next', 'char [20] name', 'int id'],
    'name',
    '"c"',
  ],
  [
    'id_then_name',
    'a number, then an array of char: the first of them',
    ['struct id_then_name * next', 'int id', 'char [20] name'],
    'id',
    '17',
  ],
  [
    'letter_then_id',
    'a typedef’d char, then a number: the first of them',
    ['struct letter_then_id * next', 'Letter letter (char)', 'int id'],
    'letter',
    "'E'",
  ],
  [
    'wide_first',
    'a `long double`, which can’t be read, before a number that can',
    ['struct wide_first * next', 'long double wide', 'int count'],
    'count',
    '21',
  ],
  [
    'only_wide',
    'only a `long double`, which can’t be read',
    ['struct only_wide * next', 'long double wide'],
    'wide',
    '??',
  ],
];

describe('value_forms.c: what each kind of node shows', () => {
  let program: Recorded;
  let state: ProgramState;
  beforeAll(async () => {
    program = await recorded('value_forms.c', SOURCE);
    state = stepAt(program, SOURCE, 'made');
  }, CLANG_TIMEOUT);

  const typeNamed = (typeName: string): TypeDeclaration => {
    const found = program.recording.types.find((type) => type.typeName === typeName);
    if (!found) throw new Error(`precondition: value_forms.c declares ${typeName}`);
    return found;
  };

  const nodeOf = (typeName: string) => {
    const [node, ...others] = Object.values(state.heap).filter(
      (entry) => entry.typeName === typeName
    );
    if (!node || others.length > 0) {
      throw new Error(`precondition: value_forms.c has one ${typeName} on the heap at @made`);
    }
    return node;
  };

  const expectedLabel = (label: Label, typeName: string) => {
    if (typeof label === 'string') return label;
    return label.addressOf === 'itself' ? nodeOf(typeName).addr : state.variables.text.addr;
  };

  it.each([...NUMBERS, ...CHARACTERS, ...FLAGS, ...OTHERS, ...ONLY_LINKS, ...CHOICES])(
    'struct %s: %s',
    (struct, form, offers, startsOn, label) => {
      const type = typeNamed(`struct ${struct}`);
      const input = `value_forms.c, ${written(type)}: ${form}`;
      expect(
        showList(type),
        `${input}. The declaration’s list: every field that can be shown, in the struct’s order, and the one to start on`
      ).toBe(`offers [${offers.join(', ')}], starts on ${startsOn}`);
      const drawn = drawLists(state, program.annotation)?.nodes.find(
        ({ key }) => key === nodeOf(type.typeName).addr
      );
      expect(
        drawn?.label ?? '(not drawn)',
        `${input}. What the node says at @made with nothing picked in the Configure panel, which should be its ${startsOn}`
      ).toBe(expectedLabel(label, type.typeName));
    }
  );

  it.each([
    ['struct unlinked', 'its next points to another struct'],
    ['struct pair', 'it has no pointer'],
    ['struct ping', 'its next points to a struct that points back'],
    ['union looped', 'a union isn’t drawn as a list, though its next points to itself'],
  ])('%s has no list key: %s', (typeName, why) => {
    const type = typeNamed(typeName);
    const input = `value_forms.c, ${written(type)}: ${why}`;
    expect(
      'list' in type,
      `${input}. Whether the declaration has a list key, which is left out, not undefined (${showList(type)})`
    ).toBe(false);
    expect(defaultAnnotation(type), `${input}. What it’s drawn as by default: nothing`).toBeNull();
  });

  it('a tree is still drawn as one, with the values it had', () => {
    const type = typeNamed('struct tree');
    const annotation = defaultAnnotation(type);
    const input = `value_forms.c, ${written(type)}`;
    expect(
      [type.tree?.values.map(({ name }) => name), type.tree?.found],
      `${input}: tree.values, which leaves pointers out as before, and tree.found`
    ).toEqual([['value'], { value: 'value', left: 'left', right: 'right' }]);
    expect(
      [annotation?.type, annotation?.value.name],
      `${input}: what it’s drawn as by default, and the field its nodes show`
    ).toEqual([DataStructureType.BinaryTree, 'value']);
  });
});

// ---- One name, two structs ----

describe('two functions that each have their own struct node', () => {
  const twice = (first: string, second: string) => `#include <stdlib.h>
void one(void) {
    struct node { ${first} };
    struct node *n = calloc(1, sizeof(struct node));
    free(n);
}
void two(void) {
    struct node { ${second} };
    struct node *n = calloc(1, sizeof(struct node));
    free(n);
}
int main(void) { one(); two(); return 0; }
`;

  const LINKED = 'struct node *next; int key;';
  const OTHER = '_Bool seen; struct node *after;';
  const UNLINKED = 'int size;';
  const LINKED_LIST = 'offers [struct node * next, int key], starts on key';
  const OTHER_LIST = 'offers [_Bool seen, struct node * after], starts on seen';

  it.each([
    [LINKED, UNLINKED, [LINKED_LIST, '(no list)']],
    [UNLINKED, LINKED, ['(no list)', LINKED_LIST]],
    [LINKED, OTHER, [LINKED_LIST, OTHER_LIST]],
  ])(
    '{ %s } and { %s }: each has the list of its own fields, and every step is drawn',
    async (first, second, lists) => {
      const program = await recorded('twice.c', twice(first, second));
      const types = program.recording.types.filter(({ typeName }) => typeName === 'struct node');
      expect(types.map(showList), `struct node { ${first} } and { ${second} }`).toEqual(lists);
      const links = types.map((type) => defaultAnnotation(type)).filter((each) => each !== null);
      expect(
        links.every(
          (each) => each.type === DataStructureType.LinkedList && each.next !== undefined
        ),
        `struct node { ${first} } and { ${second} }: each one drawn as a list has a next`
      ).toBe(true);
      expect(
        () => drawSteps(program),
        `struct node { ${first} } and { ${second} }: drawing every step`
      ).not.toThrow();
    },
    CLANG_TIMEOUT
  );
});

// ---- Every order ----

/** How soon each kind of field is chosen, from the spec: a number, a flag, anything else, a link. */
const KINDS = {
  number: { rank: 0, declare: () => 'Item number' },
  flag: { rank: 1, declare: () => '_Bool flag' },
  pointer: { rank: 2, declare: () => 'char *pointer' },
  inside: { rank: 2, declare: () => 'struct pair inside' },
  next: { rank: 3, declare: (struct: string) => `struct ${struct} *next` },
};
type Kind = keyof typeof KINDS;

const ordersOf = (kinds: Kind[]): Kind[][] =>
  kinds.length === 0
    ? [[]]
    : kinds.flatMap((kind) =>
        ordersOf(kinds.filter((each) => each !== kind)).map((rest) => [kind, ...rest])
      );

const subsetsOf = (kinds: Kind[]): Kind[][] =>
  kinds.reduce<Kind[][]>((sets, kind) => [...sets, ...sets.map((set) => [...set, kind])], [[]]);

/** Every order of a next with any of the others, including none. */
const ORDERS = subsetsOf(['number', 'flag', 'pointer', 'inside']).flatMap((others) =>
  ordersOf(['next', ...others])
);

describe('every order of a next, a number, a flag, a pointer and a struct', () => {
  it(
    'starts on the first of the best kind there is, and offers all of them in order',
    async () => {
      const structs = ORDERS.map(
        (kinds, i) =>
          `struct s${i} { ${kinds.map((kind) => `${KINDS[kind].declare(`s${i}`)};`).join(' ')} };`
      );
      const types = await declaredTypes(
        'orders.c',
        `typedef int Item;
struct pair { int a; int b; };
${structs.join('\n')}
struct all { ${ORDERS.map((_, i) => `struct s${i} *p${i};`).join(' ')} };
int main(void) {
    struct all all = {0};
    return all.p0 != 0;
}
`
      );
      // 1 with next alone, 4 pairs, 6 threes, 4 fours and 1 five, in every order.
      expect(ORDERS.length, 'precondition: the structs in orders.c').toBe(
        1 + 4 * 2 + 6 * 6 + 4 * 24 + 120
      );
      const wrong = ORDERS.flatMap((kinds, i) => {
        const best = Math.min(...kinds.map((kind) => KINDS[kind].rank));
        const startsOn = kinds.find((kind) => KINDS[kind].rank === best);
        const list = types.find(({ typeName }) => typeName === `struct s${i}`)?.list;
        const found = `offers ${list?.values.map(({ name }) => name).join(', ')}; starts on ${list?.value}`;
        const expected = `offers ${kinds.join(', ')}; starts on ${startsOn}`;
        return found === expected ? [] : [`${structs[i]} ${found}; expected ${expected}`];
      });
      expect(
        wrong.slice(0, 5),
        `orders.c: ${wrong.length} of ${ORDERS.length} structs whose list is wrong (first 5 shown). A number comes before a flag, a flag before a pointer or a struct, and next is last`
      ).toEqual([]);
    },
    CLANG_TIMEOUT
  );
});
