import { describe, expect, it } from 'vitest';
import type { UserAnnotation } from '@/visualiser-debugger/Types/annotationType';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';
import { drawLists, type DrawnLists, type PlacesBefore } from './drawLists';
import { ListPlacesHistory } from './listPlacesHistory';
import { madeState, NODE_ANNOTATION } from './__tests__/listsTestKit';

// Sparse place history with 256-step checkpoints (docs/structs-compiler.md,
// section 18): random access to placesBefore(i), and drawLists from it, matches
// a fresh sequential drawLists replay from step 0 at every step.

const EMPTY_ANNOTATION: UserAnnotation = { typeAnnotation: {}, stackAnnotation: {} };

const replayAll = (states: ProgramState[], annotation: UserAnnotation) => {
  const drawings: (DrawnLists | undefined)[] = [];
  const before: (PlacesBefore | undefined)[] = [];
  states.forEach((state, i) => {
    const prev =
      i === 0 || drawings[i - 1] === undefined
        ? undefined
        : { nodes: drawings[i - 1]!.nodes.map(({ key, x, y }) => ({ key, x, y })) };
    before.push(prev);
    drawings.push(drawLists(state, annotation, prev));
  });
  return { drawings, before };
};

/** A step's lists as the debugger draws them after a jump: from the places the history gives. */
const drawnAt = (history: ListPlacesHistory, index: number, states: ProgramState[]) =>
  drawLists(states[index], NODE_ANNOTATION, history.placesBefore(index));

const sortedSpots = (places: PlacesBefore | undefined) =>
  places === undefined ? undefined : [...places.nodes].sort((a, b) => a.key.localeCompare(b.key));

/** Builds a varied 620-step timeline: additions, moves, joins, cycles, frees, empty and unchanged steps. */
const buildLongTimeline = (count: number): ProgramState[] => {
  const states: ProgramState[] = [];
  for (let i = 0; i < count; i += 1) {
    const phase = i % 20;
    if (phase === 0) {
      // Empty list step
      states.push(madeState([]));
    } else if (phase >= 1 && phase <= 5) {
      // Unchanged chain for several steps (exercises sparse unchanged storage)
      states.push(
        madeState(
          [
            { at: '0x100', value: 1, next: '0x200' },
            { at: '0x200', value: 2, next: '0x300' },
            { at: '0x300', value: 3, next: '0x0' },
          ],
          [['head', '0x100']]
        )
      );
    } else if (phase >= 6 && phase <= 9) {
      // Two lists, second joins first at 0x200
      states.push(
        madeState(
          [
            { at: '0x100', value: 1, next: '0x200' },
            { at: '0x200', value: 2, next: '0x300' },
            { at: '0x300', value: 3, next: '0x0' },
            { at: '0x400', value: 4, next: '0x200' },
          ],
          [
            ['head', '0x100'],
            ['branch', '0x400'],
          ]
        )
      );
    } else if (phase >= 10 && phase <= 13) {
      // Break 0x100->0x200 so 0x400->0x200->0x300 becomes a row and 0x100 stays separate
      states.push(
        madeState(
          [
            { at: '0x100', value: 1, next: '0x0' },
            { at: '0x200', value: 2, next: '0x300' },
            { at: '0x300', value: 3, next: '0x0' },
            { at: '0x400', value: 4, next: '0x200' },
          ],
          [
            ['head', '0x100'],
            ['branch', '0x400'],
          ]
        )
      );
    } else if (phase >= 14 && phase <= 16) {
      // Cycle: 0x300 -> 0x200
      states.push(
        madeState(
          [
            { at: '0x200', value: 2, next: '0x300' },
            { at: '0x300', value: 3, next: '0x200' },
            { at: '0x400', value: 4, next: '0x200' },
          ],
          [['branch', '0x400']]
        )
      );
    } else {
      // Growing address unique to this cycle chunk, then unchanged
      const extraAddr = `0x${(0x500 + Math.floor(i / 20) * 0x10).toString(16)}`;
      states.push(
        madeState(
          [
            { at: extraAddr, value: i, next: '0x300' },
            { at: '0x300', value: 3, next: '0x0' },
          ],
          [['curr', extraAddr]]
        )
      );
    }
  }
  return states;
};

describe('ListPlacesHistory basics', () => {
  it('starts empty with length 0 and placesBefore(0) === undefined', () => {
    const history = new ListPlacesHistory();
    expect(history.length, 'fresh ListPlacesHistory: length').toBe(0);
    expect(history.placesBefore(0), 'fresh ListPlacesHistory: placesBefore(0)').toBeUndefined();
  });

  it('records removals on an empty-list step so later steps do not inherit stale spots', () => {
    // Step 0: 0x200 -> 0x100 (0x200 at y=25, x=100; 0x100 at y=25, x=202).
    // Step 1: empty heap (nodes: []).
    // Step 2: 0x300 -> 0x100 and 0x200 -> 0x100 (tie between equal-length rows:
    //   without stale before-spot, 0x200 & 0x300 tie-break cleanly from fresh state;
    //   stale spots from step 0 would bias the layout).
    const step0 = madeState([
      { at: '0x100', value: 1, next: '0x0' },
      { at: '0x200', value: 2, next: '0x100' },
    ]);
    const step1 = madeState([]);
    const step2 = madeState([
      { at: '0x100', value: 1, next: '0x0' },
      { at: '0x200', value: 2, next: '0x100' },
      { at: '0x300', value: 3, next: '0x100' },
    ]);
    const states = [step0, step1, step2];

    const history = new ListPlacesHistory();
    const appended = states.map((s) => history.append(s, NODE_ANNOTATION));
    const expected = replayAll(states, NODE_ANNOTATION);

    expect(
      sortedSpots(history.placesBefore(2)),
      'after step 0 (2 nodes) and step 1 (empty list): placesBefore(2) must contain no stale nodes from step 0'
    ).toEqual([]);
    expect(
      appended[2],
      'step 2 appended after empty step 1: matches sequential drawLists replay'
    ).toEqual(expected.drawings[2]);
    expect(
      drawnAt(history, 2, states),
      'drawLists from placesBefore(2) after empty step 1: matches sequential drawLists replay'
    ).toEqual(expected.drawings[2]);
  });

  it('returns undefined when annotation has no LinkedList struct', () => {
    const states = [madeState([{ at: '0x100', value: 1, next: '0x0' }])];
    const history = new ListPlacesHistory();
    expect(
      history.append(states[0], EMPTY_ANNOTATION),
      'append with no-list annotation: returns undefined'
    ).toBeUndefined();
  });

  it('clear() resets length and drops recorded spots', () => {
    const states = [
      madeState([{ at: '0x100', value: 1, next: '0x0' }]),
      madeState([{ at: '0x200', value: 2, next: '0x0' }]),
    ];
    const history = new ListPlacesHistory();
    states.forEach((s) => history.append(s, NODE_ANNOTATION));
    expect(history.length, 'precondition: 2 steps appended').toBe(2);

    history.clear();
    expect(history.length, 'after clear(): length is 0').toBe(0);
    expect(history.placesBefore(0), 'after clear(): placesBefore(0) is undefined').toBeUndefined();

    const fresh = history.append(states[1], NODE_ANNOTATION);
    expect(
      fresh,
      'after clear(), appending states[1] as new step 0 matches drawLists(states[1], ann, undefined)'
    ).toEqual(drawLists(states[1], NODE_ANNOTATION, undefined));
  });
});

describe('ListPlacesHistory across 600+ steps and multiple 256-step checkpoints', () => {
  it('matches fresh sequential drawLists replay on append and random-access placesBefore', () => {
    const states = buildLongTimeline(620);
    const expected = replayAll(states, NODE_ANNOTATION);
    const history = new ListPlacesHistory();

    const appended = states.map((s) => history.append(s, NODE_ANNOTATION));
    expect(history.length, 'appended 620 steps: history.length').toBe(620);

    // Check around every 256-step checkpoint boundary, empty steps, joins, cycles, and ends
    const indices = [
      0, 1, 2, 6, 10, 14, 19, 20, 127, 128, 254, 255, 256, 257, 258, 300, 510, 511, 512, 513, 514,
      599, 619,
    ];
    // Visit in shuffled / backward order to exercise random access
    const visitOrder = [...indices].reverse();

    visitOrder.forEach((index) => {
      expect(
        appended[index],
        `step ${index} returned by append(): matches sequential drawLists replay`
      ).toEqual(expected.drawings[index]);
      expect(
        sortedSpots(history.placesBefore(index)),
        `random-access placesBefore(${index}): matches spots from step ${index - 1}`
      ).toEqual(sortedSpots(expected.before[index]));
      expect(
        drawnAt(history, index, states),
        `drawLists from placesBefore(${index}): matches sequential drawLists replay`
      ).toEqual(expected.drawings[index]);
    });
  });

  it('handles long stretches of unchanged steps sparsely and accurately', () => {
    const base = madeState(
      [
        { at: '0x100', value: 1, next: '0x200' },
        { at: '0x200', value: 2, next: '0x0' },
      ],
      [['head', '0x100']]
    );
    const mutated = madeState(
      [
        { at: '0x100', value: 1, next: '0x200' },
        { at: '0x200', value: 2, next: '0x300' },
        { at: '0x300', value: 3, next: '0x0' },
      ],
      [['head', '0x100']]
    );
    const states = Array.from({ length: 600 }, (_, i) => (i < 300 ? base : mutated));
    const expected = replayAll(states, NODE_ANNOTATION);
    const history = new ListPlacesHistory();
    states.forEach((s) => history.append(s, NODE_ANNOTATION));

    [0, 1, 255, 256, 299, 300, 301, 511, 512, 599].forEach((i) => {
      expect(
        drawnAt(history, i, states),
        `600-step sparse timeline, drawLists from placesBefore(${i}): matches sequential replay`
      ).toEqual(expected.drawings[i]);
    });
  });
});
