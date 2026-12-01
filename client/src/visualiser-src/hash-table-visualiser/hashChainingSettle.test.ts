// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { CURRENT, PREV } from '@/visualiser-src/linked-list-visualiser/util/constants';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { play, resetCanvases, show } from '@/test/hashTableVisualiser';
import { bucketRole } from '@/test/hashTableLook';
import {
  allInk,
  chainColours,
  markerOpacity,
  pictureOfChains,
  setUpChainingEnvironment,
} from '@/test/hashChains';
import {
  CASES,
  SETTLING_CASES,
  SETTLING_STEP_KINDS,
  START,
  bucketOf,
  describeOp,
  lastKind,
  runCase,
  type ChainCase,
} from '@/test/hashChainCases';

/**
 * How a chained operation ends (docs/hash-table-v2.md, step 1c, "Each step" and "Details the tests
 * pin down"). An operation that ends at found, alreadyPresent, append or notFound gets one more
 * timestamped step after its last ChainStep, the settle step: every node in the chain goes back to
 * ink (stroke and key text), curr and prev fade to opacity 0, the code panel keeps the line of the
 * step before, and the bucket keeps its colour. Delete's second unlink step already settles, so a
 * delete that finds its key gets no extra step. Needs `pnpm run challenges` first.
 */

setUpChainingEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

const nameOf = (c: ChainCase) => `chains ${pictureOfChains(START)}, ${describeOp(c.op)}`;

/** Plays the case; `read(i)` seeks to stop i (from the end when negative) and reads the line, bucket colour, chain colours and marker opacities there. */
const playCase = (c: ChainCase) => {
  const { producer } = runCase(c);
  const controller = play(producer);
  const { stepTimes } = controller;
  const b = bucketOf(c.op.key);
  const read = (i: number) => {
    const at = i < 0 ? stepTimes.length + i : i;
    controller.seekTime(stepTimes[at]);
    const line = controller.currentLine;
    return {
      line,
      statement: line === null ? '<no line>' : (controller.code.split('\n')[line - 1] ?? '').trim(),
      bucket: bucketRole(b),
      nodes: chainColours(b),
      markers: { curr: markerOpacity(CURRENT), prev: markerOpacity(PREV) },
    };
  };
  return { controller, stepTimes, read };
};

describe.each(SETTLING_CASES)('chaining, the settle step: $label', (c) => {
  const name = nameOf(c);
  const b = bucketOf(c.op.key);
  const last = lastKind(c);
  const wantStops = c.kinds.length + 1;

  it(`adds one step after the last ChainStep (${last})`, () => {
    const { stepTimes } = playCase(c);
    expect(
      stepTimes.length,
      `${name}: controller.stepTimes should have one stop per ChainStep (${c.kinds.join(', ')}) plus the settle step after ${last}, ${wantStops} in all; got ${show(stepTimes)}`
    ).toBe(wantStops);
  });

  it('keeps the code line of the step before it', () => {
    const { stepTimes, read } = playCase(c);
    expect(
      stepTimes.length,
      `${name}: stops (${c.kinds.join(', ')}, settle), so the second last is the ${last} step`
    ).toBe(wantStops);
    const before = read(-2);
    const settle = read(-1);
    expect(
      `${settle.line} "${settle.statement}"`,
      `${name}: the line the settle step (the last stop) highlights should be the ${last} step's, the stop before it`
    ).toBe(`${before.line} "${before.statement}"`);
  });

  it('turns every node in the chain back to ink, stroke and key text', () => {
    const { stepTimes, read } = playCase(c);
    expect(
      stepTimes.length,
      `${name}: stops (${c.kinds.join(', ')}, settle), so the last is the settle step`
    ).toBe(wantStops);
    const settle = read(-1);
    expect(
      settle.nodes,
      `${name}: at the settle step after ${last}, bucket ${b}'s shown nodes (key: stroke, text) should all be ink`
    ).toEqual(allInk(c.expectedChains[b]));
  });

  it('fades curr and prev to opacity 0', () => {
    const { stepTimes, read } = playCase(c);
    expect(
      stepTimes.length,
      `${name}: stops (${c.kinds.join(', ')}, settle), so the last is the settle step`
    ).toBe(wantStops);
    const settle = read(-1);
    expect(
      settle.markers,
      `${name}: at the settle step after ${last}, the opacity of the #current and #prev markers (their ancestors' included)`
    ).toEqual({ curr: 0, prev: 0 });
  });

  it('keeps the bucket’s colour from the step before', () => {
    const { stepTimes, read } = playCase(c);
    const want = last === 'notFound' ? 'danger' : 'accent';
    expect(
      stepTimes.length,
      `${name}: stops (${c.kinds.join(', ')}, settle), so the second last is the ${last} step`
    ).toBe(wantStops);
    const before = read(-2);
    const settle = read(-1);
    expect(
      { before: before.bucket, settle: settle.bucket },
      `${name}: bucket ${b}'s colour at the ${last} step and at the settle step after it (both ${want})`
    ).toEqual({ before: want, settle: want });
  });
});

const DELETES_FOUND = CASES.filter((c) => c.op.kind === 'delete' && lastKind(c) === 'unlink');

describe.each(DELETES_FOUND)('chaining, no settle step: $label', (c) => {
  it('ends at the second unlink step, free(curr), already settled', () => {
    const name = nameOf(c);
    const b = bucketOf(c.op.key);
    const { stepTimes, read } = playCase(c);
    const end = read(-1);
    expect(
      stepTimes.length,
      `${name}: controller.stepTimes should be one stop per ChainStep (${c.kinds.join(', ')}), two for unlink, and no settle step: ${c.kinds.length + 1} in all; got ${show(stepTimes)}`
    ).toBe(c.kinds.length + 1);
    expect(
      {
        line: `${end.line} "${end.statement}"`,
        nodes: end.nodes,
        markers: end.markers,
      },
      `${name}: at the last stop, the line, bucket ${b}'s shown nodes (key: stroke, text) and the #current and #prev markers' opacity`
    ).toEqual({
      line: '17 "free(curr);"',
      nodes: allInk(c.expectedChains[b]),
      markers: { curr: 0, prev: 0 },
    });
  });
});

describe.each(CASES)('chaining, after the last step: $label', (c) => {
  it('every node is ink, curr and prev are hidden, and the bucket stays lit as the step before left it', () => {
    const name = nameOf(c);
    const b = bucketOf(c.op.key);
    const { controller, stepTimes, read } = playCase(c);
    const before = read(-2);
    const settles = SETTLING_STEP_KINDS.has(lastKind(c));
    controller.finish();
    expect(
      {
        nodes: chainColours(b),
        markers: { curr: markerOpacity(CURRENT), prev: markerOpacity(PREV) },
        bucket: bucketRole(b),
      },
      `${name}: after finish(), bucket ${b}'s shown nodes (key: stroke, text), the #current and #prev markers' opacity, and bucket ${b}'s colour (as at the second last of its ${stepTimes.length} stops, line ${before.line} "${before.statement}"; ${settles ? `with ${c.kinds.length + 1} stops, the second last is the ${lastKind(c)} step and the last the settle step` : 'the second last is the first unlink step'})`
    ).toEqual({
      nodes: allInk(c.expectedChains[b]),
      markers: { curr: 0, prev: 0 },
      bucket: before.bucket,
    });
  });
});
