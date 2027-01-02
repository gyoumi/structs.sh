import { drawLists, type DrawnLists } from '../../Component/Visualizer/Lists/drawLists';
import { madeState } from '../../Component/Visualizer/Lists/__tests__/listsTestKit';
import type { UserAnnotation } from '../../Types/annotationType';
import type { ProgramState } from '../../Types/programState';

// Timelines for frontendStateStore's tests (docs/structs-compiler.md, section 18)
// whose lists are drawn in other places once the steps before them are known.

const LIST = [
  { at: '0x200', value: 2, next: '0x300' },
  { at: '0x300', value: 3, next: '0x0' },
];
const FRESH = { at: '0x100', value: 1, next: '0x0' };

const listOnly = () => madeState(LIST, [['head', '0x200']]);
const freshOnly = () => madeState([FRESH], [['fresh', '0x100']]);
const both = () =>
  madeState(
    [...LIST, FRESH],
    [
      ['head', '0x200'],
      ['fresh', '0x100'],
    ]
  );

/**
 * 2 -> 3, and a node 1 alone at a lower address, so 1 goes on top when nothing was drawn before.
 * In steps 1 to 3, 2 -> 3 was there first and stays on top. In steps 7 and 8, 1 was.
 */
export const placesTimeline = (): ProgramState[] => [
  listOnly(),
  both(),
  both(),
  both(),
  listOnly(),
  madeState([]),
  freshOnly(),
  both(),
  both(),
];

/** Every step drawn in order, each from the drawing of the step before; the first from none. */
export const replayLists = (states: readonly ProgramState[], annotation: UserAnnotation) => {
  const out: (DrawnLists | undefined)[] = [];
  states.forEach((state, i) => {
    out.push(drawLists(state, annotation, i === 0 ? undefined : out[i - 1]));
  });
  return out;
};
