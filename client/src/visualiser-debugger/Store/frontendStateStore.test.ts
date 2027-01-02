// @vitest-environment jsdom
import '@/test/setup';
import { afterEach, describe, expect, it } from 'vitest';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import { drawLists } from '../Component/Visualizer/Lists/drawLists';
import { NODE_ANNOTATION, showNodes } from '../Component/Visualizer/Lists/__tests__/listsTestKit';
import { DataStructureType, type UserAnnotation } from '../Types/annotationType';
import type { ProgramState } from '../Types/programState';
import { useFrontendStateStore } from './frontendStateStore';
import { useGlobalStore } from './globalStateStore';
import { placesTimeline, replayLists } from './__tests__/timelineTestKit';

// frontendStateStore + globalStateStore integration (docs/structs-compiler.md,
// section 18): referentially stable getCurrentStep().frontendState, exact
// sequential drawLists parity when stepping/jumping, and live recomputation on
// globalStateStore annotation changes without Controls mounted.

const initialGlobal = useGlobalStore.getState();

afterEach(() => {
  useFrontendStateStore.getState().resetTimeline();
  useGlobalStore.setState(initialGlobal, true);
});

const EMPTY_ANN: UserAnnotation = { typeAnnotation: {}, stackAnnotation: {} };

const ALT_NODE_ANNOTATION: UserAnnotation = {
  typeAnnotation: {
    'struct node': {
      typeName: 'struct node',
      type: DataStructureType.LinkedList,
      value: { name: 'alt', typeName: 'int', isChar: false },
      next: { name: 'next', typeName: 'struct node *' },
    },
  },
  stackAnnotation: {},
};

const NODE_TYPE_DECL: TypeDeclaration = {
  typeName: 'struct node',
  fields: [
    { name: 'value', typeName: 'int' },
    { name: 'next', typeName: 'struct node *' },
  ],
  links: ['next'],
  list: {
    values: [
      { name: 'value', typeName: 'int', isChar: false },
      { name: 'next', typeName: 'struct node *', isChar: false },
    ],
    value: 'value',
  },
};

const stateWithTwoValueFields = (val: number, alt: number): ProgramState => ({
  location: { fileName: 'two.c', lineText: '', lineNumber: 1, function: 'main' },
  variables: { head: { addr: '0x7f00', typeName: 'struct node *', value: '0x100' } },
  heap: {
    '0x100': {
      addr: '0x100',
      typeName: 'struct node',
      value: {
        value: { typeName: 'int', value: val },
        alt: { typeName: 'int', value: alt },
        next: { typeName: 'struct node *', value: '0x0' },
      },
    },
  },
});

describe('referential stability of getCurrentStep().frontendState', () => {
  it('returns the exact same frontendState reference across repeated reads when unchanged', () => {
    const initialA = useFrontendStateStore.getState().getCurrentStep().frontendState;
    const initialB = useFrontendStateStore.getState().getCurrentStep().frontendState;
    expect(
      initialA === initialB,
      'at currentIndex -1: repeated getCurrentStep().frontendState reads return the same reference (no useSyncExternalStore loop)'
    ).toBe(true);

    useGlobalStore.getState().updateUserAnnotation(NODE_ANNOTATION);
    const states = placesTimeline().slice(0, 3);
    states.forEach((s) => useFrontendStateStore.getState().pushStep(s, NODE_ANNOTATION));
    useFrontendStateStore.getState().jumpToState(1);

    const step1A = useFrontendStateStore.getState().getCurrentStep().frontendState;
    const step1B = useFrontendStateStore.getState().getCurrentStep().frontendState;
    expect(
      step1A === step1B,
      'at step 1: repeated getCurrentStep().frontendState reads return the exact same object reference'
    ).toBe(true);

    useFrontendStateStore.getState().stepForward();
    const step2 = useFrontendStateStore.getState().getCurrentStep().frontendState;
    expect(
      step2 !== step1A,
      'after stepForward() to step 2: getCurrentStep().frontendState updates to a new reference'
    ).toBe(true);
  });
});

describe('stepping forward, back, and jumping', () => {
  it('matches sequential drawLists replay from step 0 on forward, backward, and jump navigation', () => {
    const states = placesTimeline();
    const expected = replayLists(states, NODE_ANNOTATION);

    useGlobalStore.getState().updateUserAnnotation(NODE_ANNOTATION);
    states.forEach((s) => useFrontendStateStore.getState().pushStep(s, NODE_ANNOTATION));
    useFrontendStateStore.getState().jumpToState(0);

    // Step forward through all steps
    for (let i = 0; i < states.length; i += 1) {
      expect(
        useFrontendStateStore.getState().getCurrentStep().frontendState?.lists,
        `stepForward at index ${i}: lists matches sequential drawLists replay`
      ).toEqual(expected[i]);
      if (i < states.length - 1) useFrontendStateStore.getState().stepForward();
    }

    // Step backward through all steps
    for (let i = states.length - 1; i >= 0; i -= 1) {
      expect(
        useFrontendStateStore.getState().getCurrentStep().frontendState?.lists,
        `stepBackward at index ${i}: lists matches sequential drawLists replay`
      ).toEqual(expected[i]);
      if (i > 0) useFrontendStateStore.getState().stepBackward();
    }

    // Random jumps
    [8, 2, 7, 0, 5, 4, 3].forEach((index) => {
      useFrontendStateStore.getState().jumpToState(index);
      expect(
        useFrontendStateStore.getState().getCurrentStep().frontendState?.lists,
        `jumpToState(${index}): lists matches sequential drawLists replay`
      ).toEqual(expected[index]);
    });
  });
});

describe('globalStateStore annotation wiring without Controls mounted', () => {
  it('recomputes frontendStateStore on updateTypeAnnotation, updateStackAnnotation, removeTypeAnnotation, and addTypeDeclaration', () => {
    const s0 = stateWithTwoValueFields(10, 99);
    useFrontendStateStore.getState().pushStep(s0, EMPTY_ANN);
    useFrontendStateStore.getState().jumpToState(0);

    expect(
      useFrontendStateStore.getState().getCurrentStep().frontendState?.lists,
      'initially with empty annotation: no lists drawn'
    ).toBeUndefined();

    // 1. addTypeDeclaration adds default LinkedList annotation and recomputes lists
    useGlobalStore.getState().addTypeDeclaration(NODE_TYPE_DECL);
    expect(
      useFrontendStateStore
        .getState()
        .getCurrentStep()
        .frontendState?.lists?.nodes.map((n) => n.label),
      'after addTypeDeclaration(struct node): frontendStateStore recomputes with value=10'
    ).toEqual(['10']);

    // 2. updateTypeAnnotation switches value field to alt (99)
    const altSpec = ALT_NODE_ANNOTATION.typeAnnotation['struct node'];
    useGlobalStore.getState().updateTypeAnnotation(altSpec);
    expect(
      useFrontendStateStore
        .getState()
        .getCurrentStep()
        .frontendState?.lists?.nodes.map((n) => n.label),
      'after updateTypeAnnotation(value -> alt): label recomputes to 99 without Controls mounted'
    ).toEqual(['99']);

    // 3. updateStackAnnotation hides `head`
    expect(
      useFrontendStateStore.getState().getCurrentStep().frontendState?.lists?.names,
      'precondition: head is named on 0x100'
    ).toEqual([{ key: '0x100', names: ['head'] }]);
    useGlobalStore.getState().updateStackAnnotation({ head: null });
    expect(
      useFrontendStateStore.getState().getCurrentStep().frontendState?.lists?.names,
      'after updateStackAnnotation({ head: null }): head disappears from lists.names'
    ).toEqual([]);

    // 4. removeTypeAnnotation removes struct node -> lists becomes undefined
    useGlobalStore.getState().removeTypeAnnotation('struct node');
    expect(
      useFrontendStateStore.getState().getCurrentStep().frontendState?.lists,
      'after removeTypeAnnotation("struct node"): lists becomes undefined'
    ).toBeUndefined();
  });
});

describe('changing the annotation of a program already stepped through', () => {
  it('draws every step again from the steps before it', () => {
    const states = placesTimeline();
    const expected = replayLists(states, NODE_ANNOTATION);
    states.forEach((s) => useFrontendStateStore.getState().pushStep(s, EMPTY_ANN));
    useFrontendStateStore.getState().jumpToState(3);

    useGlobalStore.getState().updateTypeAnnotation(NODE_ANNOTATION.typeAnnotation['struct node']);

    expect(
      showNodes(drawLists(states[3], NODE_ANNOTATION, undefined)),
      'precondition: step 3 drawn on its own puts 1 on top, where a replay from step 0 keeps 2 -> 3'
    ).not.toBe(showNodes(expected[3]));
    [3, 8, 2, 0, 7].forEach((index) => {
      useFrontendStateStore.getState().jumpToState(index);
      expect(
        useFrontendStateStore.getState().getCurrentStep().frontendState?.lists,
        `9 steps recorded with no lists, then struct node made a list: step ${index} matches a replay of drawLists from step 0`
      ).toEqual(expected[index]);
    });
  });
});

describe('running another program', () => {
  it('draws it without the places of the program before', () => {
    const before = placesTimeline().slice(6);
    const states = placesTimeline();
    useGlobalStore.getState().updateUserAnnotation(NODE_ANNOTATION);
    before.forEach((s) => useFrontendStateStore.getState().pushStep(s, NODE_ANNOTATION));
    useFrontendStateStore.getState().resetTimeline();
    states.forEach((s) => useFrontendStateStore.getState().pushStep(s, NODE_ANNOTATION));
    useFrontendStateStore.getState().jumpToState(1);

    expect(
      useFrontendStateStore.getState().getCurrentStep().frontendState?.lists,
      'a program with 1 on top, resetTimeline(), then one with 2 -> 3 on top: step 1 matches a replay of the second program alone'
    ).toEqual(replayLists(states, NODE_ANNOTATION)[1]);
  });
});
