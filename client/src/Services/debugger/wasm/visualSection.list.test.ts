import { describe, expect, it } from 'vitest';
import linkedList from '../../../visualiser-src/linked-list-visualiser/c/linked_list.c?session';
import nodeTypedef from '../../compiler/fixtures/node_typedef_list.c?session';
import pointerTypedef from '../../compiler/fixtures/pointer_typedef_list.c?session';
import qualified from '../../compiler/fixtures/qualified_list.c?session';
import { openSession } from './session';
import { readVisualSection } from './visualSection';

// VisualList.pointers ("What it reads" in section 15 of
// docs/structs-compiler.md): every name the program's debug data has for a
// pointer to the list's struct, seen through typedefs and qualifiers, each
// once, in no promised order. readVisualSection works it out; the
// structs.visual section in the wasm stays as it was. The programs are
// linked_list.c and three in Services/compiler/fixtures that declare the
// root's head as `Node *`, `NodePtr` (a typedef of `struct node *`) and
// `const struct node *`. Needs the instrumenter built first.

const PROGRAMS = [
  { name: 'linked_list.c', wasm: linkedList, head: 'struct node *' },
  { name: 'node_typedef_list.c', wasm: nodeTypedef, head: 'Node *, then struct node *spare' },
  { name: 'pointer_typedef_list.c', wasm: pointerTypedef, head: 'NodePtr' },
  { name: 'qualified_list.c', wasm: qualified, head: 'const struct node *' },
];

/** The declared type of each field of the root and of a node, as a recorded heap has them. */
const fieldTypes = async (wasm: Uint8Array<ArrayBuffer>) => {
  const session = await openSession(wasm);
  expect(session.call('append', 10).end, 'append(10) on the new list').toEqual({ returned: true });
  const run = session.call('search', 10);
  const { heap } = run.steps[0];
  const root = heap[run.root!];
  const node = Object.values(heap).find((entry) => entry.typeName === 'struct node')!;
  return {
    root: Object.values(root.value).map((f) => f.typeName),
    next: node.value.next.typeName,
  };
};

describe('readVisualSection: the list’s pointers', () => {
  it('linked_list.c: the list as annotated, and its one name for a pointer to a node', async () => {
    const section = readVisualSection(await WebAssembly.compile(linkedList));
    expect(
      section?.list,
      'linked_list.c, //@structs list(struct node, value: value, next: next), with only `struct node *` for pointers to a node: readVisualSection(...).list'
    ).toEqual({ struct: 'struct node', value: 'value', next: 'next', pointers: ['struct node *'] });
  });

  it.each(PROGRAMS)(
    '$name (head declared $head): names the head and next fields’ types, each once, and no other struct’s pointer',
    async ({ name, wasm }) => {
      const pointers = readVisualSection(await WebAssembly.compile(wasm))?.list?.pointers;
      const types = await fieldTypes(wasm);
      const context = `${name}: readVisualSection(...).list.pointers is ${JSON.stringify(pointers)}; on the heap, the root's fields are declared ${JSON.stringify(types.root)} and a node's next ${JSON.stringify(types.next)}`;
      expect(Array.isArray(pointers), `${context}. It should be an array`).toBe(true);
      expect([...new Set(pointers)].length, `${context}. Names given more than once`).toBe(
        pointers?.length
      );
      const missing = [...types.root.filter((t) => t !== 'int'), types.next].filter(
        (type) => !pointers?.includes(type)
      );
      expect(missing, `${context}. Pointer-to-node types used by the program but missing`).toEqual(
        []
      );
      expect(
        pointers?.filter((type) => /struct list|^int$|^struct node$/.test(type)),
        `${context}. Names that aren't a pointer to struct node (struct list *, struct node, int)`
      ).toEqual([]);
    }
  );

  it.each(PROGRAMS)(
    '$name: the structs.visual section’s list is unchanged',
    async ({ name, wasm }) => {
      const [section] = WebAssembly.Module.customSections(
        await WebAssembly.compile(wasm),
        'structs.visual'
      );
      const { list } = JSON.parse(new TextDecoder().decode(section));
      expect(
        list,
        `${name}: the list in the wasm's own structs.visual section, which keeps only what //@structs list names`
      ).toEqual({ struct: 'struct node', value: 'value', next: 'next' });
    }
  );
});
