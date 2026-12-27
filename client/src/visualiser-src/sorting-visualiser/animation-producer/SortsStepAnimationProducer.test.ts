// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { PAGE_SORTS, type PageSort } from '@/test/sortStage';
import { describeStep, firstDifference } from '@/test/sortStepNotation';
import { formatArray, seededCases } from '@/test/sortingParity';
import { type PageMoment, playOnPage } from '@/test/sortingPlay';
import { STAGE } from '@/test/stages';
import { stubSvgLayout } from '@/test/svgLayout';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { openSorting } from '../c/sortingProgram';
import type { SortPace, SortStep } from '../c/sortStep';

// How the sorting page plays a sort's steps (section 24 of
// docs/structs-compiler.md): what it shows once each has settled, forwards and
// backwards, how long each lasts, where stepping stops, and what moves, fades
// and changes colour part of the way through one. What the steps themselves
// should be is in ../c/sortSteps.test.ts.

stubSvgLayout();
beforeEach(() => setCanvasTheme(canvasThemes.light));
afterEach(() => setCanvasTheme());

/** Section 24's table. */
const LASTS: Record<SortPace, number> = { beat: 400, pointers: 300, comparison: 150 };
/** VisualiserController starts each step this long after the one before it ends. */
const GAP = 25;

type Timed = { step: SortStep; start: number; end: number };

/** When each step should start and end. */
const timed = (steps: SortStep[]): Timed[] => {
  let now = 0;
  return steps.map((step) => {
    const start = now + GAP;
    now = start + LASTS[step.pace];
    return { step, start, end: now };
  });
};

const fnOf = (sort: PageSort) => PAGE_SORTS.find((one) => one.sort === sort)!.fn;

/** A sort on the page, and its steps from sorting.c with their times. */
const play = (sort: PageSort, data: number[]) => ({
  ...playOnPage(sort, data),
  what: `${sort} sort on ${formatArray(data)}`,
  steps: timed(openSorting().run(fnOf(sort), data)),
});

const ids = (bars: { id: number }[]) => `ids ${bars.map(({ id }) => id).join(' ')}`;

/** What the page shows, written as the step it should be showing is. */
const describeMoment = ({ step, counts }: PageMoment, { pace, pauses }: SortStep) =>
  `${describeStep({ ...step, counts, pace, pauses })} | ${ids(step.bars)}`;

const INPUTS = [
  { name: 'no values', data: [] },
  { name: 'one value', data: [42] },
  { name: 'sorted', data: [10, 20, 30, 40] },
  { name: 'reversed', data: [50, 40, 30, 20, 10] },
  { name: 'repeats', data: [30, 10, 30, 20, 10] },
  { name: 'both sides of the pivot', data: [30, 40, 10, 50, 20] },
  { name: 'negative values and 0', data: [-5, 10, -20, 0, -5, 3] },
  ...seededCases(20261228, 3, 3).map(({ seed, kind, values }) => ({
    name: `seed ${seed} (${kind})`,
    data: values,
  })),
];

describe.each(PAGE_SORTS)('$sort sort on the page', ({ sort }) => {
  it.each(INPUTS)('draws every step, forwards and back: $name', ({ data }) => {
    const { what, steps, readAt } = play(sort, data);
    const wanted = steps.map(({ step }) => `${describeStep(step)} | ${ids(step.bars)}`);
    const read = (order: Timed[]) =>
      order.map(({ step, end }) => describeMoment(readAt(end), step));
    const forwards = read(steps);
    expect(
      forwards,
      `${what}: what is drawn at the end of each step, against its steps\n${firstDifference(wanted, forwards)}`
    ).toEqual(wanted);
    const back = read([...steps].reverse()).reverse();
    expect(
      back,
      `${what}: the same, going back from the end\n${firstDifference(wanted, back)}`
    ).toEqual(wanted);
  });

  it.each(INPUTS)('draws the step it jumps to, in any order: $name', ({ data }) => {
    const { what, steps, readAt } = play(sort, data);
    const jumps = [0.62, 0.18, 1, 0, 0.47].map((part) => Math.round(part * (steps.length - 1)));
    const wanted = jumps.map((index) => {
      const { step } = steps[index];
      return `${describeStep(step)} | ${ids(step.bars)}`;
    });
    const shown = jumps.map((index) => describeMoment(readAt(steps[index].end), steps[index].step));
    expect(
      shown,
      `${what}: jumping to steps ${jumps.map((index) => index + 1).join(', ')} in turn\n${firstDifference(wanted, shown)}`
    ).toEqual(wanted);
  });

  it.each(INPUTS)('stops after each step that pauses, and at the end: $name', ({ data }) => {
    const { what, steps, controller } = play(sort, data);
    const duration = steps.at(-1)!.end;
    const stops = steps
      .filter(({ step }, index) => step.pauses && index < steps.length - 1)
      .map(({ end }) => end + 1);
    expect(
      { duration: controller.duration, stops: controller.stepTimes },
      `${what}: the run's length and the times Next step stops at, in ms, from the paces beat 400, pointers 300 and comparison 150`
    ).toEqual({ duration, stops: [...stops, duration] });
  });

  it('draws the start again after the end', () => {
    const { what, readAt, controller } = play(sort, [30, 10, 20]);
    const start = (time: number) => readAt(time).step;
    const before = start(0);
    controller.finish();
    expect(start(0), `${what}: the start, after playing to the end`).toEqual(before);
    expect(
      before.bars.map(({ value, tone, row, faded }) => [value, tone, row, faded]),
      `${what}: the bars at the start`
    ).toEqual([30, 10, 20].map((value) => [value, 'plain', 'top', false]));
    expect(before.pointers, `${what}: the pointers at the start`).toEqual([]);
  });
});

/** The steps of a sort on `line`, from the first. */
const stepOn = (steps: Timed[], line: number, nth = 0) =>
  steps.filter(({ step }) => step.line === line)[nth];

describe('what happens during a step', () => {
  type Playing = ReturnType<typeof play>;

  const barAt = ({ controller, elements }: Playing, id: number, time: number) => {
    controller.seekTime(time);
    const { boxTarget, numberTarget } = elements[id];
    return {
      x: Number(boxTarget.attr('x')),
      y: Number(boxTarget.attr('y')),
      fill: String(boxTarget.attr('fill')).toLowerCase(),
      stroke: String(boxTarget.attr('stroke')).toLowerCase(),
      number: String(numberTarget.attr('fill')).toLowerCase(),
      opacity: Number(boxTarget.attr('opacity')),
    };
  };
  type Look = ReturnType<typeof barAt>;

  /** The bar before a step, part of the way through, and at its end. */
  const during = (playing: Playing, id: number, { start }: Timed, part: number, done: number) => ({
    before: barAt(playing, id, start - 10),
    within: barAt(playing, id, start + part),
    after: barAt(playing, id, start + done),
  });

  const isBetween = (
    key: 'x' | 'y' | 'opacity',
    looks: Record<'before' | 'within' | 'after', Look>
  ) => {
    const [from, at, to] = [looks.before[key], looks.within[key], looks.after[key]];
    return at > Math.min(from, to) && at < Math.max(from, to);
  };

  const colour = (name: 'accent' | 'pointer' | 'compare' | 'ink') =>
    canvasTheme[name].toLowerCase();

  it('a swap slides both bars across for 400 ms', () => {
    const playing = play('bubble', [20, 10]);
    const swap = stepOn(playing.steps, 6);
    [0, 1].forEach((id) => {
      const looks = during(playing, id, swap, 200, 400);
      expect(
        [isBetween('x', looks), looks.after.x - looks.before.x],
        `${playing.what}, line 6: bar ${id} halfway is between its two places, which are 60 apart: ${JSON.stringify(looks)}`
      ).toEqual([true, id === 0 ? 60 : -60]);
      expect(looks.within.y, `${playing.what}, line 6: bar ${id} stays in its row`).toBe(
        looks.before.y
      );
      expect(
        barAt(playing, id, swap.start + 350).x,
        `${playing.what}, line 6: bar ${id} is still moving after 350 ms`
      ).not.toBe(looks.after.x);
    });
  });

  it('a beat changes a bar’s colours at once', () => {
    const playing = play('bubble', [20, 10]);
    const looks = during(playing, 0, stepOn(playing.steps, 5), 5, 400);
    const accent = { fill: colour('accent'), stroke: colour('accent'), number: colour('accent') };
    expect(looks.before, `${playing.what}, before line 5: plain`).toMatchObject({
      fill: colour('ink'),
      number: colour('ink'),
    });
    expect(looks.within, `${playing.what}, 5 ms into line 5: accent`).toMatchObject(accent);
    expect(looks.after, `${playing.what}, after line 5: accent`).toMatchObject(accent);
  });

  it('quick sort’s comparisons change a bar’s colour over 150 ms', () => {
    const playing = play('quick', [20, 10]);
    const looks = during(playing, 1, stepOn(playing.steps, 14), 75, 150);
    (['fill', 'stroke', 'number'] as const).forEach((part) => {
      expect(
        [looks.before[part], looks.after[part]],
        `${playing.what}, line 14: 10's ${part} before and after`
      ).toEqual([colour('ink'), colour('pointer')]);
      expect(
        [colour('ink'), colour('pointer')],
        `${playing.what}, line 14: 10's ${part} after 75 ms is neither colour`
      ).not.toContain(looks.within[part]);
    });
  });

  it('merge sort slides a bar down to the second row and back up', () => {
    const playing = play('merge', [20, 10]);
    const down = during(playing, 1, stepOn(playing.steps, 16), 200, 400);
    // √(90 × 20) × 2.2 is the taller bar, then 42 below it, rounded up.
    const drop = Math.ceil(Math.sqrt(90 * 20) * canvasTheme.sortBarScale + 42);
    expect(
      [isBetween('x', down), isBetween('y', down)],
      `${playing.what}, line 16: 10 halfway is between its two places and rows: ${JSON.stringify(down)}`
    ).toEqual([true, true]);
    expect(
      down.after.y - down.before.y,
      `${playing.what}, line 16: how far 10 goes down`
    ).toBeCloseTo(drop, 5);
    const up = during(playing, 1, stepOn(playing.steps, 24), 200, 400);
    expect(
      isBetween('y', up),
      `${playing.what}, line 24: 10 halfway up: ${JSON.stringify(up)}`
    ).toBe(true);
    expect(up.after.y, `${playing.what}, line 24: 10 is back in the first row`).toBeCloseTo(
      down.before.y,
      5
    );
    expect(up.after.x, `${playing.what}, line 24: 10 goes straight up`).toBe(down.after.x);
  });

  it('bars fade in 300 ms, whatever the step', () => {
    const playing = play('quick', [10, 20]);
    // Line 6 fades both bars out, and line 7, a beat, brings 20 back.
    [6, 7].forEach((line) => {
      const looks = during(playing, 1, stepOn(playing.steps, line), 150, 300);
      expect(
        [isBetween('opacity', looks), looks.before.opacity, looks.after.opacity],
        `${playing.what}, line ${line}: 20 is part faded after 150 ms, and done after 300: ${JSON.stringify(looks)}`
      ).toEqual([true, ...(line === 6 ? [1, 0.28] : [0.28, 1])]);
    });
  });

  it('a pointer moves in 300 ms', () => {
    const playing = play('quick', [10, 20]);
    const { start } = stepOn(playing.steps, 12);
    const xAt = (time: number) => {
      playing.controller.seekTime(time);
      const points = document.querySelector(`${STAGE.canvas} polygon`)!.getAttribute('points')!;
      return Math.min(...points.split(' ').map((point) => Number(point.split(',')[0])));
    };
    const [before, within, after] = [xAt(start - 10), xAt(start + 150), xAt(start + 300)];
    expect(after - before, `${playing.what}, line 12: i goes one place, 60, right`).toBeCloseTo(
      60,
      5
    );
    expect(
      within > before && within < after,
      `${playing.what}, line 12: i after 150 ms is at ${within}, between ${before} and ${after}`
    ).toBe(true);
  });

  it('marks only the step’s line, in the accent colour', () => {
    const playing = play('selection', [20, 10]);
    playing.steps.forEach(({ step, end }, index) => {
      playing.controller.seekTime(end);
      const marked = [...document.querySelectorAll(`${STAGE.code} > rect`)].flatMap((rect, at) =>
        rect.getAttribute('fill')!.toLowerCase() === colour('accent') ? [at + 1] : []
      );
      expect(marked, `${playing.what}, step ${index + 1}: the lines marked in the code`).toEqual([
        step.line,
      ]);
    });
    expect(playing.steps.length, `${playing.what}: steps looked at`).toBe(6);
  });
});
