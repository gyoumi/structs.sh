// @vitest-environment jsdom
import '@/test/setup';
import { afterEach, describe, expect, it } from 'vitest';
import { drawLists } from '../Component/Visualizer/Lists/drawLists';
import { showNodes } from '../Component/Visualizer/Lists/__tests__/listsTestKit';
import type { UserAnnotation } from '../Types/annotationType';
import { useFrontendStateStore } from './frontendStateStore';
import { placesTimeline, replayLists, TREE_AND_LIST } from './__tests__/timelineTestKit';

// frontendStateStore (docs/structs-compiler.md, section 18): after an annotation
// change, the displayed step past the first chunk is drawn provisionally, then
// with history-aligned lists once a chunk reaches it. A layer that then looks
// the same stays the same object, so the canvas doesn't end the motion it's playing.

const EMPTY_ANN: UserAnnotation = { typeAnnotation: {}, stackAnnotation: {} };
const STEPS = 450;

afterEach(() => {
  useFrontendStateStore.getState().resetTimeline();
});

const store = () => useFrontendStateStore.getState();
const shown = () => store().getCurrentStep().frontendState;

/** Pushes the timeline with no lists drawn, shows `step`, then switches to TREE_AND_LIST. */
const annotateWhileShowing = (step: number) => {
  const states = placesTimeline(STEPS);
  states.forEach((state) => store().pushStep(state, EMPTY_ANN));
  store().jumpToState(step);
  store().setAnnotation(TREE_AND_LIST);
  return { states, expected: replayLists(states, TREE_AND_LIST) };
};

const finished = () =>
  expect.poll(() => store().recompute.status, { interval: 5, timeout: 5000 }).toBe('idle');

describe('a recompute reaching the displayed step', () => {
  it('keeps the whole drawing the same object when its lists already look the same', async () => {
    const step = 400;
    const { states, expected } = annotateWhileShowing(step);
    const provisional = shown();
    expect(
      { status: store().recompute.status, lists: showNodes(provisional?.lists) },
      `${STEPS} steps, step ${step} shown, annotation set to a list and a tree: the first chunk stops at 256 at most, so step ${step} is drawn provisionally, as if it were the first step`
    ).toEqual({
      status: 'recomputing',
      lists: showNodes(drawLists(states[step], TREE_AND_LIST, undefined)),
    });
    expect(
      showNodes(provisional?.lists),
      `precondition: step ${step} (head -> 2 -> 3) is drawn in the same places on its own as from every step before it`
    ).toBe(showNodes(expected[step]));

    await finished();

    expect(
      shown()?.lists,
      `after the recompute finishes: step ${step}'s lists match a sequential drawLists replay`
    ).toEqual(expected[step]);
    expect(
      shown() === provisional,
      `after the recompute reaches step ${step}, whose lists look the same as its provisional drawing: getCurrentStep().frontendState stays the same object, so the canvas doesn't redraw and cut its motion short`
    ).toBe(true);
  });

  it('replaces only the lists, keeping trees the same object, when its lists move', async () => {
    const step = 401;
    const { states, expected } = annotateWhileShowing(step);
    const provisional = shown();
    expect(
      {
        status: store().recompute.status,
        lists: showNodes(provisional?.lists),
        hasTrees: provisional?.trees !== undefined,
      },
      `${STEPS} steps, step ${step} shown, annotation set to a list and a tree: the first chunk stops at 256 at most, so step ${step} is drawn provisionally, as if it were the first step, with its tree`
    ).toEqual({
      status: 'recomputing',
      lists: showNodes(drawLists(states[step], TREE_AND_LIST, undefined)),
      hasTrees: true,
    });
    expect(
      showNodes(provisional?.lists),
      `precondition: step ${step} drawn on its own puts ${step} (the lowest address) on top, but from the step before 2 -> 3 stays on top`
    ).not.toBe(showNodes(expected[step]));

    await finished();

    const after = shown();
    expect(
      after?.lists,
      `after the recompute finishes: step ${step}'s lists are the history-based ones, matching a sequential drawLists replay`
    ).toEqual(expected[step]);
    expect(
      after?.trees === provisional?.trees,
      `after the recompute reaches step ${step}, whose lists moved but whose tree looks the same: trees stays the same object, so the tree layer doesn't redraw and cut its motion short`
    ).toBe(true);
  });
});
