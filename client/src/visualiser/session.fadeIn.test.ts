// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VISUALISER_CANVAS, defaultSpeed } from '@/visualiser-src/common/constants';
import {
  resetCanvases,
  setUpHashTableEnvironment,
  withFrameClock,
} from '@/test/hashTableVisualiser';
import { canvasThemes } from './canvasThemes';
import { VisualiserSession, type InitialContent } from './session';

setUpHashTableEnvironment();
beforeEach(resetCanvases);

/** Long enough for the opening fade (400ms) and any leftover animation to end. */
const ALL_TIME = 5_000;
/** How far into the opening fade the operation starts. */
const INTO_FADE = 100;

interface FadeCase {
  name: string;
  title: string;
  initial: InitialContent;
  /** Whether opening the data fades it in. Hash tables, heaps and graphs draw it at once. */
  fadesIn: boolean;
  /** Something done on the finished drawing that fades new parts in, before the operation. */
  before?: { command: string; args: string[] };
  command: string;
  args: string[];
}

const cases: FadeCase[] = [
  {
    name: 'Linked Lists [71 80 24 12 82 99 23 32 72 21 33], Delete at index 9',
    title: 'Linked Lists',
    fadesIn: true,
    initial: { kind: 'values', values: [71, 80, 24, 12, 82, 99, 23, 32, 72, 21, 33] },
    command: 'delete',
    args: ['9'],
  },
  {
    name: 'Binary Search Trees [20 30 10 25 35], Delete 30',
    title: 'Binary Search Trees',
    fadesIn: true,
    initial: { kind: 'values', values: [20, 30, 10, 25, 35] },
    command: 'delete',
    args: ['30'],
  },
  {
    name: 'AVL Trees [20 30 10 25 35], Delete 10',
    title: 'AVL Trees',
    fadesIn: true,
    initial: { kind: 'values', values: [20, 30, 10, 25, 35] },
    command: 'delete',
    args: ['10'],
  },
  {
    name: 'Sorting Algorithms [8 1 6 3 2 7 4 5], Quick sort',
    title: 'Sorting Algorithms',
    fadesIn: true,
    initial: { kind: 'values', values: [8, 1, 6, 3, 2, 7, 4, 5] },
    command: 'quick',
    args: [],
  },
  {
    name: 'Sorting Algorithms [8 1 6 3], Add values 9 2, then at once Quick sort',
    title: 'Sorting Algorithms',
    fadesIn: true,
    initial: { kind: 'values', values: [8, 1, 6, 3] },
    before: { command: 'append', args: ['9 2'] },
    command: 'quick',
    args: [],
  },
  {
    name: 'Hash Tables [12 23 34], Delete 23',
    title: 'Hash Tables',
    fadesIn: false,
    initial: { kind: 'values', values: [12, 23, 34] },
    command: 'delete',
    args: ['23'],
  },
  {
    name: 'Heaps max [9 4 7 1 3], Pop',
    title: 'Heaps',
    fadesIn: false,
    initial: { kind: 'state', state: { order: 'max', items: [9, 4, 7, 1, 3] } },
    command: 'pop',
    args: [],
  },
  {
    name: 'Graphs 0 5 123 with edge 0-5, Delete vertex 5',
    title: 'Graphs',
    fadesIn: false,
    initial: { kind: 'state', state: [3, 0, 5, 123, 0, 5] },
    command: 'delete',
    args: ['5'],
  },
];

const canvas = () => document.querySelector(VISUALISER_CANVAS) as SVGSVGElement;

/** svg.js numbers its ids, so two drawings of the same thing differ only in them. */
const withoutIds = (value: string) => value.replace(/Svgjs[A-Za-z]+\d+/g, 'Svgjs');

const rounded = (value: string) =>
  withoutIds(value).replace(/-?\d+\.\d+(e-?\d+)?/g, (n) => String(Math.round(Number(n) * 10) / 10));

const opacityOf = (element: Element) => {
  const style = (element as SVGElement).style?.opacity;
  const value = style || element.getAttribute('opacity');
  return value === null || value === '' ? 1 : Number(value);
};

const isShown = (element: Element) => {
  for (let at: Element | null = element; at && at !== canvas(); at = at.parentElement) {
    if (opacityOf(at) === 0 || at.getAttribute('display') === 'none') return false;
  }
  return true;
};

/**
 * Every element, in order: its tag, attributes (opacity, position, colour) and own text, or only
 * that it is hidden, since nothing shows where a hidden element is.
 */
const picture = () =>
  Array.from(canvas().querySelectorAll('*'), (element) => {
    if (!isShown(element)) return `${element.tagName} hidden`;
    const attributes = Array.from(element.attributes)
      .filter((attribute) => attribute.name !== 'id')
      .map((attribute) => `${attribute.name}=${rounded(attribute.value)}`)
      .sort();
    const text = element.children.length === 0 ? (element.textContent ?? '') : '';
    return `${element.tagName} ${attributes.join(' ')}${text ? ` "${text}"` : ''}`;
  });

/** The labels a viewer can see, in order. */
const shownLabels = () =>
  Array.from(canvas().querySelectorAll('text'))
    .filter(isShown)
    .map((text) => text.textContent ?? '');

/** The opacities still between hidden and shown, as `tag opacity`. */
const partlyShown = () =>
  Array.from(canvas().querySelectorAll('*'))
    .filter((element) => opacityOf(element) > 0 && opacityOf(element) < 1)
    .map((element) => `${element.tagName} ${opacityOf(element)}`);

const advance = (ms: number) => vi.advanceTimersByTime(ms);

/**
 * Opens the case's data, or adds to it, and starts its operation `INTO_FADE` ms later: while the
 * drawing is still fading in, or with `settled`, on a drawing that has already finished.
 */
const start = (fadeCase: FadeCase, settled: boolean) => {
  resetCanvases();
  const session = new VisualiserSession();
  const immediate = settled || fadeCase.before !== undefined;
  session.attach(fadeCase.title, canvasThemes.light, fadeCase.initial, undefined, immediate);
  if (fadeCase.before) {
    const { command, args } = fadeCase.before;
    expect(session.run(command, args), `${fadeCase.name}: ${command} ${args}`).toBe('');
    if (settled) advance(ALL_TIME);
  }
  advance(INTO_FADE);
  expect(
    session.run(fadeCase.command, fadeCase.args),
    `${fadeCase.name}: the operation should be accepted`
  ).toBe('');
  return session;
};

type Position = {
  name: string;
  go: (session: VisualiserSession) => void;
};

const positions: Position[] = [
  { name: 'skipped to the end', go: (session) => session.finish() },
  {
    name: 'skipped to the end, then back to the start',
    go: (session) => {
      session.finish();
      session.rewind();
    },
  },
  {
    name: 'moved to its middle step',
    go: (session) => session.seekToStep(Math.floor(session.getSnapshot().stepCount / 2)),
  },
  {
    name: 'played through',
    go: (session) => advance(session.getSnapshot().duration / defaultSpeed),
  },
];

/** What is drawn after `position`, once all time has passed. */
const drawnAfter = (fadeCase: FadeCase, settled: boolean, position: Position) => {
  const session = start(fadeCase, settled);
  position.go(session);
  advance(ALL_TIME);
  const drawn = { labels: shownLabels(), picture: picture(), step: session.getSnapshot().step };
  session.dispose();
  return drawn;
};

describe('an operation started while the drawing is still fading in', () => {
  describe.each(cases.map((fadeCase) => [fadeCase.name, fadeCase] as const))(
    '%s',
    (_, fadeCase) => {
      it.each(positions)('draws the same as on a finished drawing when $name', (position) => {
        withFrameClock(() => {
          const finished = drawnAfter(fadeCase, true, position);
          const fading = drawnAfter(fadeCase, false, position);
          const when = `${fadeCase.name}, started ${INTO_FADE}ms into the fade-in, ${position.name}, then ${ALL_TIME}ms later`;
          expect(fading.step, `${when}: the step shown`).toBe(finished.step);
          expect(
            fading.labels,
            `${when}: the labels shown should be those shown when the operation starts on a finished drawing`
          ).toEqual(finished.labels);
          expect(
            fading.picture,
            `${when}: every element (opacity, position, colour, text) should be drawn as when the operation starts on a finished drawing`
          ).toEqual(finished.picture);
        });
      });
    }
  );
});

describe('the opening fade with no operation', () => {
  const opened = cases.filter((fadeCase) => fadeCase.fadesIn && !fadeCase.before);
  it.each(opened.map((fadeCase) => [fadeCase.name, fadeCase] as const))(
    '%s: fades in over time and ends as the finished drawing',
    (_, fadeCase) => {
      withFrameClock(() => {
        resetCanvases();
        const settled = new VisualiserSession();
        settled.attach(fadeCase.title, canvasThemes.light, fadeCase.initial, undefined, true);
        advance(ALL_TIME);
        const finished = picture();
        settled.dispose();

        resetCanvases();
        const session = new VisualiserSession();
        session.attach(fadeCase.title, canvasThemes.light, fadeCase.initial);
        advance(INTO_FADE);
        expect(
          partlyShown(),
          `${fadeCase.name}, opened without an operation, ${INTO_FADE}ms later: some parts should still be fading in`
        ).not.toEqual([]);
        advance(ALL_TIME);
        expect(
          picture(),
          `${fadeCase.name}, opened without an operation, ${ALL_TIME}ms later: the fade should end on the finished drawing`
        ).toEqual(finished);
        session.dispose();
      });
    }
  );
});
