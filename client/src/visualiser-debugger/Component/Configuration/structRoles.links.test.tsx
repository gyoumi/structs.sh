// @vitest-environment jsdom
import '@/test/setup';
import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import { DataStructureType } from '../../Types/annotationType';
import { defaultAnnotation } from './structRoles';
import { compileInJsdom, declaredTypes } from './__tests__/declaredTypes';
import nextForms from './__tests__/next_forms.c?raw';
import {
  loadProgram,
  offeredOptions,
  pickField,
  pickRole,
  renderPanel,
  roleOf,
  rowText,
  setUpPanelEnvironment,
  shownField,
  storedRole,
} from './__tests__/panel';

// Which fields can be a list's next (docs/bombadil-findings.md, B35 and B36):
// those whose type, seen through typedefs and qualifiers, is a pointer to the
// struct itself, whatever the names look like. Every declaration here comes
// from compiling and running real C: ./__tests__/next_forms.c, and the two
// programs of the findings.

setUpPanelEnvironment();
compileInJsdom();

const typeIn = (types: TypeDeclaration[], typeName: string): TypeDeclaration => {
  const found = types.find((type) => type.typeName === typeName);
  if (!found) {
    throw new Error(
      `precondition: the program declares ${typeName}; it declares ${types.map((type) => type.typeName).join(', ')}`
    );
  }
  return found;
};

/** A struct as the program declares it: `struct node { int value; Node *next; }`. */
const written = ({ typeName, fields }: TypeDeclaration) =>
  `${typeName} { ${fields.map((field) => `${field.typeName} ${field.name};`).join(' ')} }`;

/** What a struct is drawn as by default, with each field's type. */
const byDefault = (type: TypeDeclaration) => {
  const annotation = defaultAnnotation(type);
  if (annotation === null) return 'not drawn';
  if (annotation.type !== DataStructureType.LinkedList) return annotation.type;
  const { value, next } = annotation;
  return `list: value ${value.typeName} ${value.name}, next ${next.typeName} ${next.name}`;
};

const LINKED: { struct: string; form: string; links: string[]; offers: string[] }[] = [
  {
    struct: 'struct plain',
    form: '`struct plain *next`',
    links: ['next'],
    offers: ['struct plain * next'],
  },
  {
    struct: 'struct named',
    form: '`Named *next`, where Named is a typedef of the struct (B35)',
    links: ['next'],
    offers: ['Named * next'],
  },
  {
    struct: 'struct linked',
    form: '`Link next`, where Link is a typedef of `struct linked *`',
    links: ['next'],
    offers: ['Link next'],
  },
  {
    struct: 'struct to_const',
    form: '`const struct to_const *next`',
    links: ['next'],
    offers: ['const struct to_const * next'],
  },
  {
    struct: 'struct fixed',
    form: '`struct fixed *const next`',
    links: ['next'],
    offers: ['struct fixed * const next'],
  },
  {
    struct: 'struct renamed',
    form: '`volatile RenamedLink next`, a pointer to a const typedef of a typedef of the struct',
    links: ['next'],
    offers: ['volatile RenamedLink next'],
  },
  {
    struct: 'struct both',
    form: '`struct both_box *box` before `Both *next`: only next points to the struct',
    links: ['next'],
    offers: ['Both * next'],
  },
  {
    struct: 'struct twoway',
    form: '`Twoway *prev` and `struct twoway *next`: both do, and the first is the default',
    links: ['prev', 'next'],
    offers: ['Twoway * prev', 'struct twoway * next'],
  },
];

const UNLINKED: { struct: string; form: string }[] = [
  { struct: 'struct boxed', form: '`struct boxed_box *box` points to a struct with a longer name' },
  { struct: 'struct indirect', form: '`struct indirect **next` is a pointer to a pointer' },
  {
    struct: 'struct indirect_link',
    form: '`IndirectLink *next`, where IndirectLink is `struct indirect_link *`, is one too',
  },
  { struct: 'struct other', form: '`struct plain *next` points to another struct' },
  { struct: 'struct unlinked', form: '`int *next` points to an int' },
  { struct: 'struct both_box', form: 'it has no pointer at all' },
];

describe('next_forms.c: which fields can be a list’s next', () => {
  let types: TypeDeclaration[];
  beforeAll(async () => {
    types = await declaredTypes('next_forms.c', nextForms);
  }, CLANG_TIMEOUT);

  it.each(LINKED)('$struct: $form', async ({ struct, form, links, offers }) => {
    const type = typeIn(types, struct);
    const input = `next_forms.c, ${written(type)}: ${form}`;
    expect(type.links, `${input}. The declaration’s links, in the struct’s order`).toEqual(links);
    expect(byDefault(type), `${input}. What it’s drawn as by default`).toBe(
      `list: value int value, next ${offers[0]}`
    );

    loadProgram(types);
    const user = await renderPanel();
    expect(
      [roleOf(struct), shownField(struct, 'Next Node')],
      `${input}. The role its row in the Configure panel reads, and the field Next Node shows`
    ).toEqual(['Linked List Node', links[0]]);
    expect(
      await offeredOptions(user, struct, 'Next Node'),
      `${input}. What Next Node offers: each link, with its type as the program writes it`
    ).toEqual(offers);
  });

  it.each(UNLINKED)('$struct has none: $form', async ({ struct, form }) => {
    const type = typeIn(types, struct);
    const input = `next_forms.c, ${written(type)}: ${form}`;
    expect(
      'links' in type,
      `${input}. Whether the declaration has a links key, which is left out when there are none (links: ${JSON.stringify(type.links)})`
    ).toBe(false);
    expect(byDefault(type), `${input}. What it’s drawn as by default`).toBe('not drawn');

    loadProgram(types);
    const user = await renderPanel();
    expect(roleOf(struct), `${input}. The role its row in the Configure panel reads`).toBe(
      'Not Visualized'
    );
    await pickRole(user, struct, 'Linked List Node');
    expect(
      [storedRole(struct), rowText(struct)],
      `${input}. Linked List Node picked for it: what the store draws it as, and its row, which explains`
    ).toEqual([
      'not drawn',
      expect.stringContaining('No possible linked list annotation can be made'),
    ]);
  });

  it.each([
    ['Named', 'struct named', ['next']],
    ['Both', 'struct both', ['next']],
    ['Twoway', 'struct twoway', ['prev', 'next']],
  ])('the typedef %s has the links of %s', (typedef, struct, links) => {
    expect(
      [typeIn(types, typedef).links, typeIn(types, struct).links],
      `next_forms.c, \`typedef ${struct} ${typedef};\`: the links on ${typedef}’s declaration, then on ${struct}’s`
    ).toEqual([links, links]);
  });

  it('picking the second of two links in Next Node draws the list through it', async () => {
    loadProgram(types);
    const user = await renderPanel();
    await pickField(user, 'struct twoway', 'Next Node', 'next');
    expect(
      [shownField('struct twoway', 'Next Node'), storedRole('struct twoway')],
      'next_forms.c, struct twoway { int value; Twoway *prev; struct twoway *next; }, Next Node set to next: the field the select shows, and what the store draws it as'
    ).toEqual(['next', 'list: value value, next next']);
  });
});

describe('the programs of the findings', () => {
  it(
    'B35: a next declared as `Node *` makes a list, and can be chosen as one',
    async () => {
      const types = await declaredTypes(
        'b35.c',
        `#include <stddef.h>
typedef struct node Node;
struct node { int value; Node *next; };
int main(void) {
    Node *list = NULL;
    return 0;
}
`
      );
      const input = 'B35, typedef struct node Node; struct node { int value; Node *next; };';
      expect(
        types.map(({ typeName, links }) => `${typeName}: ${JSON.stringify(links)}`).sort(),
        `${input} Each declaration’s links`
      ).toEqual(['Node: ["next"]', 'struct node: ["next"]']);

      loadProgram(types);
      const user = await renderPanel();
      expect(roleOf('struct node'), `${input} struct node’s role by default`).toBe(
        'Linked List Node'
      );
      await pickRole(user, 'struct node', 'Not Visualized');
      expect(storedRole('struct node'), `${input} struct node set to Not Visualized`).toBe(
        'not drawn'
      );
      await pickRole(user, 'struct node', 'Linked List Node');
      expect(
        [storedRole('struct node'), await offeredOptions(user, 'struct node', 'Next Node')],
        `${input} struct node set back to Linked List Node: what the store draws it as, and what Next Node offers`
      ).toEqual(['list: value value, next next', ['Node * next']]);
    },
    CLANG_TIMEOUT
  );

  it(
    'B36: a `struct node_box *` doesn’t make a struct node a list',
    async () => {
      const types = await declaredTypes(
        'b36.c',
        `#include <stddef.h>
struct node_box { int size; };
struct node { int value; struct node_box *box; };
int main(void) {
    struct node_box box = {1};
    struct node node = {2, &box};
    return 0;
}
`
      );
      const node = typeIn(types, 'struct node');
      const input = 'B36, struct node { int value; struct node_box *box; }';
      expect(
        types.filter((type) => 'links' in type).map(written),
        `${input}: the structs with links, of ${types.map(written).join(' and ')}`
      ).toEqual([]);
      expect(byDefault(node), `${input}: what struct node is drawn as by default`).toBe(
        'not drawn'
      );

      loadProgram(types);
      await renderPanel();
      expect(roleOf('struct node'), `${input}: the role struct node’s row reads`).toBe(
        'Not Visualized'
      );
    },
    CLANG_TIMEOUT
  );
});
