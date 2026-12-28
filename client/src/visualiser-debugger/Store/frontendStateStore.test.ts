// @vitest-environment jsdom
import '@/test/setup';
import { afterEach, describe, expect, it } from 'vitest';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import { drawLists } from '../Component/Visualizer/Lists/drawLists';
import {
  madeState,
  NODE_ANNOTATION,
  showNodes,
} from '../Component/Visualizer/Lists/__tests__/listsTestKit';
import { DataStructureType, type UserAnnotation } from '../Types/annotationType';
import type { ProgramState } from '../Types/programState';
import { useFrontendStateStore } from './frontendStateStore';
import { useGlobalStore } from './globalStateStore';
import { placesTimeline, replayLists } from './__tests__/timelineTestKit';

// frontendStateStore + globalStateStore integration (docs/structs-compiler.md,
// section 18): referentially stable getCurrentStep().frontendState, exact
// sequential drawLists parity when stepping/jumping, live recomputation on
// globalStateStore annotation changes without Controls mounted, and async
// chunked recomputation across >300 steps with stale-chunk rejection.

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

const nextFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });

/** Builds a timeline where previous node spots affect later steps (joins, splits, cycles, empty). */
const buildTimeline = (count: number): ProgramState[] =>
  Array.from({ length: count }, (_, i) => {
    const phase = i % 6;
    if (phase === 0) {
      return madeState([{ at: '0x100', value: 1, next: '0x0' }], [['head', '0x100']]);
    }
    if (phase === 1) {
      return madeState(
        [
          { at: '0x100', value: 1, next: '0x200' },
          { at: '0x200', value: 2, next: '0x0' },
        ],
        [['head', '0x100']]
      );
    }
    if (phase === 2) {
      return madeState(
        [
          { at: '0x100', value: 1, next: '0x200' },
          { at: '0x200', value: 2, next: '0x0' },
          { at: '0x300', value: 3, next: '0x200' },
        ],
        [
          ['head', '0x100'],
          ['branch', '0x300'],
        ]
      );
    }
    if (phase === 3) {
      return madeState(
        [
          { at: '0x100', value: 1, next: '0x0' },
          { at: '0x200', value: 2, next: '0x300' },
          { at: '0x300', value: 3, next: '0x200' },
        ],
        [
          ['head', '0x100'],
          ['branch', '0x300'],
        ]
      );
    }
    if (phase === 4) {
      return madeState([]);
    }
    return madeState(
      [
        { at: '0x200', value: i, next: '0x100' },
        { at: '0x100', value: 1, next: '0x0' },
      ],
      [['head', '0x200']]
    );
  });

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
    const states = buildTimeline(3);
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
    const states = buildTimeline(12);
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
    [11, 2, 9, 0, 5, 4, 8, 3].forEach((index) => {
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

describe('chunked recomputation across >300 steps', () => {
  it('completes asynchronously across 450 steps and matches sequential replay at step 401', async () => {
    const states = placesTimeline(450);
    const expected = replayLists(states, NODE_ANNOTATION);

    states.forEach((s) => useFrontendStateStore.getState().pushStep(s, EMPTY_ANN));
    useFrontendStateStore.getState().jumpToState(401);
    expect(
      useFrontendStateStore.getState().getCurrentStep().frontendState?.lists,
      'precondition: before list annotation is set, step 401 has no lists'
    ).toBeUndefined();

    useGlobalStore.getState().updateTypeAnnotation(NODE_ANNOTATION.typeAnnotation['struct node']);

    const provisional = showNodes(drawLists(states[401], NODE_ANNOTATION, undefined));
    expect(
      {
        shown: showNodes(useFrontendStateStore.getState().getCurrentStep().frontendState?.lists),
        differs: provisional !== showNodes(expected[401]),
      },
      'precondition: right after the annotation change, step 401 (past the first chunk) shows its provisional lists, which put 401 on top where a sequential replay keeps 2 -> 3, so only a later chunk can correct it'
    ).toEqual({ shown: provisional, differs: true });

    await expect
      .poll(() => useFrontendStateStore.getState().getCurrentStep().frontendState?.lists, {
        interval: 5,
        timeout: 5000,
      })
      .toEqual(expected[401]);
  });

  it('rejects stale chunks if resetTimeline() intervenes mid-recomputation', async () => {
    const states = buildTimeline(450);
    states.forEach((s) => useFrontendStateStore.getState().pushStep(s, EMPTY_ANN));
    useFrontendStateStore.getState().jumpToState(400);

    // Kick off chunked recomputation, then immediately reset
    useGlobalStore.getState().updateTypeAnnotation(NODE_ANNOTATION.typeAnnotation['struct node']);
    useFrontendStateStore.getState().resetTimeline();

    // Let several animation frames run so any scheduled stale chunks would have fired
    await nextFrame();
    await nextFrame();
    await nextFrame();
    await nextFrame();

    const { states: afterStates, currentIndex, getCurrentStep } = useFrontendStateStore.getState();
    expect(
      {
        length: afterStates.length,
        currentIndex,
        lists: getCurrentStep().frontendState?.lists,
      },
      'after resetTimeline() mid-recomputation and letting frames settle: timeline stays empty and stale chunks do not populate lists'
    ).toEqual({
      length: 0,
      currentIndex: -1,
      lists: undefined,
    });
  });

  it('rejects stale chunks if another annotation change intervenes mid-recomputation', async () => {
    const states = Array.from({ length: 450 }, (_, i) => stateWithTwoValueFields(i, 1000 + i));
    states.forEach((s) => useFrontendStateStore.getState().pushStep(s, EMPTY_ANN));
    useFrontendStateStore.getState().jumpToState(400);

    // Start recomputation for value field (`400`), immediately supersede with alt field (`1400`)
    const nodeSpec = NODE_ANNOTATION.typeAnnotation['struct node'];
    const altSpec = ALT_NODE_ANNOTATION.typeAnnotation['struct node'];
    useGlobalStore.getState().updateTypeAnnotation(nodeSpec);
    useGlobalStore.getState().updateTypeAnnotation(altSpec);

    await expect
      .poll(
        () =>
          useFrontendStateStore
            .getState()
            .getCurrentStep()
            .frontendState?.lists?.nodes.map((n) => n.label),
        { interval: 5, timeout: 5000 }
      )
      .toEqual(['1400']);

    // Let extra frames settle to confirm stale first request never overwrites with ['400']
    await nextFrame();
    await nextFrame();
    expect(
      useFrontendStateStore
        .getState()
        .getCurrentStep()
        .frontendState?.lists?.nodes.map((n) => n.label),
      'after extra frames following superseded annotation change: step 400 keeps the second annotation’s label ("1400")'
    ).toEqual(['1400']);
  });

  it('draws the jumped-to step provisionally when jumping past nextIndex mid-recomputation', async () => {
    const states = placesTimeline(450);
    const expected = replayLists(states, NODE_ANNOTATION);
    states.forEach((s) => useFrontendStateStore.getState().pushStep(s, EMPTY_ANN));
    useFrontendStateStore.getState().jumpToState(10);

    // First synchronous chunk covers <= 256 steps, so step 401 is still past nextIndex.
    useGlobalStore.getState().updateTypeAnnotation(NODE_ANNOTATION.typeAnnotation['struct node']);
    expect(
      useFrontendStateStore.getState().recompute.status,
      'precondition: 450 steps remain recomputing after the first 256-step synchronous chunk'
    ).toBe('recomputing');

    useFrontendStateStore.getState().jumpToState(401);
    const provisional = showNodes(drawLists(states[401], NODE_ANNOTATION, undefined));
    expect(
      showNodes(useFrontendStateStore.getState().getCurrentStep().frontendState?.lists),
      'jumping to step 401 while recomputing past step 256: immediately shows step 401’s provisional lists (401 alone on top, as if it were the first step), never step 10’s'
    ).toBe(provisional);
    expect(
      showNodes(expected[401]),
      'precondition: a sequential replay keeps 2 -> 3 on top at step 401, unlike the provisional drawing, so only a later chunk can correct it'
    ).not.toBe(provisional);

    await expect
      .poll(() => useFrontendStateStore.getState().getCurrentStep().frontendState?.lists, {
        interval: 5,
        timeout: 5000,
      })
      .toEqual(expected[401]);
  });
});
