import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { DataStructureType, type UserAnnotation } from '@/visualiser-debugger/Types/annotationType';
import { drawTrees } from './drawTrees';
import {
  defaultAnnotations,
  describeState,
  localProgram,
  type Recorded,
  recorded,
  showEdges,
  showNames,
  showNodes,
  stepAtMarker,
} from './__tests__/treesTestKit';

// drawTrees (docs/structs-compiler.md, section 11, "What's drawn at a step",
// and section 12 for unset values): drawForest's forest with labels, names
// and places, on real recordings. The annotation is each recorded struct's
// defaultAnnotation, as the store has it. A label here is a node's whole label:
// it's shortened only as it's drawn (../Util/fitLabel.test.ts).

describe('labels, on __tests__/labels.c', () => {
  const source = localProgram('labels.c');
  let program: Recorded;
  beforeAll(async () => {
    program = await recorded('labels.c', source);
  }, CLANG_TIMEOUT);

  /** The labels of each struct's nodes, in the order drawn. */
  const labelsOf = (struct: string) => {
    const state = stepAtMarker(program, source, 'labels');
    const trees = drawTrees(state, program.annotation);
    return (trees?.nodes ?? [])
      .filter(({ key }) => state.heap[key as `0x${string}`]?.typeName === struct)
      .map(({ label }) => label);
  };

  it.each([
    [
      'struct letter',
      "a char from 32 to 126 as C writes it, \\' and \\\\ escaped; \\n, \\t, \\a, \\b, \\v, \\f and \\r by their letter; a 0 written is '\\0'; any other char is its number; one never written is ??",
      "'a' ' ' '~' '\\'' '\\\\' '\"' '\\n' '\\t' '\\a' '\\b' '\\v' '\\f' '\\r' '\\0' 1 31 127 -56 ??",
    ],
    ['struct typed_letter', 'a `const Letter` (typedef char Letter) is a char', "'q'"],
    ['struct small', 'a signed char is a number', '97'],
    ['struct byte', 'an unsigned char is a number', '97'],
    [
      'struct number',
      'an int as recorded, a 0 written as 0; one never written is ??',
      '0 7 -2147483648 2147483647 ??',
    ],
    ['struct big', 'a long int in full, however long', '12345678901 123456789012 -12345678901'],
    [
      'struct real',
      'a double as recorded, in full; 0.0 and -0.0 written are 0; one never written is ??',
      '2.5 3.14159265358979 0 0 ??',
    ],
    [
      'struct text',
      'a char array as recorded, with its quotes, in full; one never written is ??; one written at only s[2] is set, so as recorded',
      '"abcdefghi" "abcdefghij" ?? ""',
    ],
  ])('%s: %s', (struct, behaviour, expected) => {
    expect(
      labelsOf(struct).join(' '),
      `labels.c at @labels, ${struct}: ${behaviour}. The labels of its nodes, in the order drawn, space-separated`
    ).toBe(expected);
  });
});

describe('names and places, on __tests__/names.c', () => {
  const source = localProgram('names.c');
  let program: Recorded;
  beforeAll(async () => {
    program = await recorded('names.c', source);
  }, CLANG_TIMEOUT);

  it('draws a tree whose links are a typedef’d pointer, `Tree left;`', () => {
    const trees = drawTrees(stepAtMarker(program, source, 'names'), program.annotation);
    expect(
      [(trees?.nodes ?? []).map(({ label }) => label).join(' '), showEdges(trees)],
      'names.c at @names: struct node { int value; Tree left, right; } (typedef struct node *Tree), root 5 with left child 3. The labels in the order drawn (by column), and the edges as from↙to (left) or from↘to (right)'
    ).toEqual(['3 5', '5↙3']);
  });

  it('names every labelled pointer of the current function at a drawn node, in the order of the step’s variables', () => {
    const state = stepAtMarker(program, source, 'names');
    const atFive = Object.keys(state.variables).filter((name) => name === 'root' || name === 'n');
    expect(
      showNames(drawTrees(state, program.annotation)),
      `names.c at @names (${describeState(state)}): root and n point at 5 (the step’s variables list them as ${atFive.join(', ')}), Tree t at 3; l points at a list node, px at an int and gone is NULL, so none of them is named`
    ).toEqual(['3: t', `5: ${atFive.join(' ')}`]);
  });

  it('names only the current function’s variables', () => {
    const state = stepAtMarker(program, source, 'visit');
    expect(
      showNames(drawTrees(state, program.annotation)),
      `names.c at @visit (${describeState(state)}): visit’s at points at 3 and other (a Tree) at 5; main’s root, n and t aren’t in this function`
    ).toEqual(['3: at', '5: other']);
  });

  it('a variable the user turned off has no name', () => {
    const state = stepAtMarker(program, source, 'names');
    const annotation = defaultAnnotations(program.recording.types, { n: null });
    expect(
      showNames(drawTrees(state, annotation)),
      'names.c at @names, with stackAnnotation { n: null } (n picked as Not Visualized)'
    ).toEqual(['3: t', '5: root']);
  });

  it('with a struct drawn as a list, the deepest row is at y = -100 and roots above it', () => {
    const state = stepAtMarker(program, source, 'names');
    expect(
      showNodes(drawTrees(state, program.annotation)),
      'names.c at @names, struct list drawn as a list (its default): 3 is at depth 1, 5 at depth 0. x = 100 + 64 × column, y = -100 - 75 × (deepest depth - depth)'
    ).toBe('3@100,-100 5@164,-175');
  });

  it('with no struct drawn as a list, a root is at y = 0', () => {
    const state = stepAtMarker(program, source, 'names');
    const { typeAnnotation } = program.annotation;
    const treesOnly: UserAnnotation = {
      typeAnnotation: Object.fromEntries(
        Object.entries(typeAnnotation).filter(([, a]) => a.type === DataStructureType.BinaryTree)
      ),
      stackAnnotation: {},
    };
    expect(
      showNodes(drawTrees(state, treesOnly)),
      'names.c at @names with only struct node annotated (as a tree): x = 100 + 64 × column, y = 75 × depth'
    ).toBe('3@100,75 5@164,0');
  });

  it('places go by the roles, not the heap: a list role with no list node on the heap still lifts the tree', () => {
    const state = stepAtMarker(program, source, 'names');
    const listless = {
      ...state,
      heap: Object.fromEntries(
        Object.entries(state.heap).filter(([, entry]) => entry.typeName !== 'struct list')
      ),
    };
    expect(
      showNodes(drawTrees(listless, program.annotation)),
      'names.c at @names with the list node taken off the heap, struct list still drawn as a list: the tree doesn’t move when the first list node appears'
    ).toBe('3@100,-100 5@164,-175');
  });
});

describe('when nothing is a tree', () => {
  const source = localProgram('names.c');
  let program: Recorded;
  beforeAll(async () => {
    program = await recorded('names.c', source);
  }, CLANG_TIMEOUT);

  it('returns undefined when no struct is drawn as a tree', () => {
    const state = stepAtMarker(program, source, 'names');
    const listOnly: UserAnnotation = {
      typeAnnotation: Object.fromEntries(
        Object.entries(program.annotation.typeAnnotation).filter(
          ([, a]) => a.type === DataStructureType.LinkedList
        )
      ),
      stackAnnotation: {},
    };
    expect(
      drawTrees(state, listOnly),
      'names.c at @names with only struct list annotated'
    ).toBeUndefined();
    expect(
      drawTrees(state, { typeAnnotation: {}, stackAnnotation: {} }),
      'names.c at @names with nothing annotated'
    ).toBeUndefined();
  });

  it('draws an empty forest when a struct is a tree but none is on the heap yet', () => {
    const [first] = program.states;
    expect(
      drawTrees(first, program.annotation),
      `names.c’s first step (${describeState(first)}), struct node drawn as a tree, nothing allocated`
    ).toEqual({ nodes: [], edges: [], names: [] });
  });
});
