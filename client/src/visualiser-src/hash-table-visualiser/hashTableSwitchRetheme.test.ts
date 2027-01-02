// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import type { VisualiserSession } from '@/visualiser/session';
import { setUpChainingEnvironment } from '@/test/hashChains';
import { canvasElement, canvasMarkup, resetCanvases } from '@/test/hashTableVisualiser';
import { attach, COMMAND, describeState, expectDrawnEmpty, drawing } from '@/test/hashTablePicker';
import { canvasView, restingViewOf, shownLayout, SWITCHES } from '@/test/hashTableReinsert';

/**
 * A change of theme during a switch of strategy (11c in section 28 of docs/structs-compiler.md): the switch is built
 * again from the table it started on, at the same place, in the new theme's colours, half-way through a step, at each
 * kind of stop and on the last step, where the state has long been the new table.
 */

setUpChainingEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

/** What the page shows, with colours by their names in the theme, so both themes should give the same. */
const shown = (session: VisualiserSession) => {
  const { lastRun, step, stepCount, playback, line, code, progress } = session.getSnapshot();
  return {
    run: { lastRun, step, stepCount, playback, line, code, progress: progress.toFixed(4) },
    view: canvasView(),
    layout: shownLayout(),
    state: session.state,
  };
};

const switched = (s: (typeof SWITCHES)[number]) => {
  const session = attach(s.start, `the ${s.from} table ${s.link}`);
  expect(session.run(COMMAND[s.to], [], false), `${s.link} to ${s.to}: no message`).toBe('');
  return session;
};

/** Every colour of the light theme that the dark one doesn't use too and that the canvas still has. */
const lightColoursLeft = () => {
  const dark = Object.values(canvasThemes.dark).map((colour) => String(colour).toLowerCase());
  const markup = canvasMarkup();
  return Object.entries(canvasThemes.light)
    .map(([name, colour]) => [name, String(colour).toLowerCase()] as const)
    .filter(([, colour]) => /^#[0-9a-f]{6}$/.test(colour) && !dark.includes(colour))
    .filter(([, colour]) => markup.includes(colour))
    .map(([name, colour]) => `${name} ${colour}`);
};

/** Where to change theme: a step, and how far through it. */
const PLACES = [
  { where: 'half-way through the clear step', at: (stops: number[]) => stops[0] / 2 },
  { where: 'at the clear stop', at: (stops: number[]) => stops[0] },
  { where: 'at stop 4, in the inserts', at: (stops: number[]) => stops[3] },
  {
    where: 'part of the way through a later insert’s step',
    at: (stops: number[]) => {
      const i = Math.floor(stops.length / 2);
      return stops[i - 1] + (stops[i] - stops[i - 1]) * 0.75;
    },
  },
  {
    where: 'half-way through the last step',
    at: (stops: number[]) => (stops[stops.length - 2] + stops[stops.length - 1]) / 2,
  },
  { where: 'on the last step', at: (stops: number[]) => stops[stops.length - 1] },
];

describe.each(SWITCHES)('retheme() during the switch of $from table $link to $to', (s) => {
  it.each(PLACES)('$where: the same place and drawing, in the dark theme', ({ where, at }) => {
    const what = `${describeState(s.start)}, run('${COMMAND[s.to]}'), ${where}, then retheme(dark)`;
    const session = switched(s);
    session.seekToTime(at(session.getSnapshot().stepTimes));
    const before = shown(session);

    session.retheme(canvasThemes.dark);
    expect(shown(session), `${what}: the run, its place, the table and what is drawn`).toEqual(
      before
    );
    expect(before.state, `${what}: the saved state is the new table all along`).toEqual(s.after);
    expect(lightColoursLeft(), `${what}: colours of the light theme still on the canvas`).toEqual(
      []
    );

    const { stepTimes } = session.getSnapshot();
    session.seekToTime(0);
    expect(canvasView(), `${what}, then Back to the start: the table as it was opened`).toEqual(
      restingViewOf(s.start)
    );
    session.seekToTime(stepTimes[stepTimes.length - 1]);
    expect(canvasView(), `${what}, then the end: the new table at rest`).toEqual(
      restingViewOf(s.after)
    );
    session.dispose();
  });

  it('there and back again draws exactly what was there', () => {
    const what = `${describeState(s.start)}, run('${COMMAND[s.to]}'), at stop 4`;
    const session = switched(s);
    session.seekToStep(4);
    const markup = () => canvasElement().innerHTML.replace(/Svgjs\w+\d+/g, 'id');
    session.retheme(canvasThemes.light);
    const light = markup();
    session.retheme(canvasThemes.dark);
    expect(markup() === light, `${what}, retheme(dark): the canvas should change`).toBe(false);
    session.retheme(canvasThemes.light);
    expect(
      markup() === light,
      `${what}, retheme(dark) then retheme(light): the canvas should be as it was in the light theme`
    ).toBe(true);
    session.dispose();
  });
});

it('retheme() after a switch on an empty table keeps the new strategy’s empty table', () => {
  const session = attach(
    { strategy: 'chaining', chains: Array.from({ length: 11 }, () => []) },
    'an empty chained table'
  );
  const what = `an empty chained table, run('switchToDouble'), then retheme(dark)`;
  expect(session.run('switchToDouble', []), `${what}: no message`).toBe('');
  const { state } = session;
  session.retheme(canvasThemes.dark);
  expect(session.state, `${what}: the saved state`).toEqual(state);
  expect(lightColoursLeft(), `${what}: light colours left`).toEqual([]);
  const seen = drawing();
  session.dispose();
  expectDrawnEmpty(seen, 'double', what);
});
