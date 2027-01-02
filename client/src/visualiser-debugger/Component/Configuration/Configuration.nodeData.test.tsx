// @vitest-environment jsdom
import '@/test/setup';
import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';
import type { DrawnLists } from '../Visualizer/Lists/drawLists';
import { recorded, type Recorded, stepAt } from '../Visualizer/Lists/__tests__/listsTestKit';
import { compileInJsdom } from './__tests__/declaredTypes';
import valueForms from './__tests__/value_forms.c?raw';
import {
  loadProgram,
  offeredOptions,
  pickField,
  renderPanel,
  roleOf,
  setUpPanelEnvironment,
  shownField,
  storedRole,
} from './__tests__/panel';

// A list's "Node Data" in the Configure panel (docs/structs-compiler.md,
// section 11, "What a list's node shows"), on ./__tests__/value_forms.c,
// compiled and run here: what it starts on, what it offers, and that picking
// another field redraws the nodes with it.

setUpPanelEnvironment();
compileInJsdom();

const MIXED =
  'value_forms.c, struct mixed { struct mixed *next; _Bool seen; int counts[3]; Letter letter; union either either; Item count; struct pair pair; char *word; char name[20]; }';

describe('Node Data of a list', () => {
  let program: Recorded;
  let state: ProgramState;
  beforeAll(async () => {
    program = await recorded('value_forms.c', valueForms);
    state = stepAt(program, valueForms, 'made');
  }, CLANG_TIMEOUT);

  const addressOf = (typeName: string) => {
    const node = Object.values(state.heap).find((entry) => entry.typeName === typeName);
    if (!node) throw new Error(`precondition: value_forms.c has a ${typeName} on the heap`);
    return node.addr;
  };

  /** Loads the program with only `typeName` declared, and opens the panel. */
  const openWith = async (typeName: string) => {
    loadProgram(
      program.recording.types.filter((type) => type.typeName === typeName),
      state
    );
    return renderPanel();
  };

  /** What the one node of `typeName` says, drawn with what the store has now. */
  const labelNow = (typeName: string) => {
    const { parser, userAnnotation } = useGlobalStore.getState().visualizer;
    const graph = parser.parseState(state, userAnnotation) as { lists?: DrawnLists } | undefined;
    return graph?.lists?.nodes.find(({ key }) => key === addressOf(typeName))?.label;
  };

  it.each([
    ['struct item', 'Item value after next', 'value', '5'],
    ['struct both_ways', 'Item value after prev and next', 'value', '12'],
    ['struct flags_first', 'int count after two flags and next', 'count', '13'],
    ['struct pair_first', 'int count after a struct and next', 'count', '15'],
    ['struct letter', 'Letter value after next', 'value', "'A'"],
  ])('%s starts on its %s', async (typeName, what, field, label) => {
    await openWith(typeName);
    expect(
      [roleOf(typeName), shownField(typeName, 'Node Data'), labelNow(typeName)],
      `value_forms.c, ${typeName} (${what}): its role, the field Node Data shows before anything is picked, and what its node says`
    ).toEqual(['Linked List Node', field, label]);
  });

  it('offers every field a node can show, in the struct’s order', async () => {
    const user = await openWith('struct mixed');
    expect(
      await offeredOptions(user, 'struct mixed', 'Node Data'),
      `${MIXED}: what Node Data offers. The int [3] and the union can’t be shown`
    ).toEqual([
      'struct mixed * next',
      '_Bool seen',
      'Letter letter',
      'Item count',
      'struct pair pair',
      'char * word',
      'char [20] name',
    ]);
  });

  it('picking another field redraws the node with it', async () => {
    const user = await openWith('struct mixed');
    const seen = [`${shownField('struct mixed', 'Node Data')}: ${labelNow('struct mixed')}`];
    const pick = async (field: string) => {
      await pickField(user, 'struct mixed', 'Node Data', field);
      seen.push(`${shownField('struct mixed', 'Node Data')}: ${labelNow('struct mixed')}`);
    };
    await pick('count');
    await pick('letter');
    await pick('seen');
    await pick('pair');
    await pick('word');
    await pick('name');
    await pick('next');
    expect(
      seen,
      `${MIXED}, Node Data picked as count, letter, seen, pair, word, name, then next: at the start and after each, the field it shows and what the node says. A typedef’d char is a character when picked too`
    ).toEqual([
      "letter: 'F'",
      'count: 19',
      "letter: 'F'",
      'seen: 1',
      'pair: {…}',
      `word: ${state.variables.text.addr}`,
      'name: "g"',
      `next: ${addressOf('struct mixed')}`,
    ]);
    expect(
      storedRole('struct mixed'),
      `${MIXED}, Node Data last picked as next: the store’s annotation, whose own next hasn’t changed`
    ).toBe('list: value next, next next');
  });
});
