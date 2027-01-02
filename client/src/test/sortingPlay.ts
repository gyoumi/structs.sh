import type { BarTone } from '@/Services/compiler/arraySteps';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import type VisualiserController from '@/visualiser-src/controller/VisualiserController';
import type { SortPointer } from '@/visualiser-src/sorting-visualiser/c/sortStep';
import type GraphicalSortsElement from '@/visualiser-src/sorting-visualiser/data-structure/GraphicalSortsElement';
import { boxWidth, textCy } from '@/visualiser-src/sorting-visualiser/util/constants';
import { getBarHeight, getCx, getX } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { type PageSort, sortOnPage } from './sortStage';
import type { SettledStep } from './sortStepNotation';
import { STAGE } from './stages';

// Plays a sort on the page on a jsdom stage and reads what it draws back as the
// SortStep it shows. A bar's id is the place its element started in, so equal
// values are told apart. Needs stubSvgLayout() from ./svgLayout.

/** What the page shows at a time: its step, and what the sort has counted by then. */
export type PageMoment = { step: SettledStep; counts: Record<string, number> };

const TOP_BASE = textCy - 10;
const MERGE_ROW_GAP = 42;
const DIMMED = { bar: 0.28, label: 0.78 };
const SLOT_WIDTH = getX(1) - getX(0);

const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
const attr = (element: Element, name: string) => Number(element.getAttribute(name));

const toneOf = (element: Element): BarTone => {
  const fill = element.getAttribute('fill')?.toLowerCase();
  const tones: [BarTone, string][] = [
    ['plain', canvasTheme.ink],
    ['accent', canvasTheme.accent],
    ['compare', canvasTheme.compare],
    ['pointer', canvasTheme.pointer],
    ['danger', canvasTheme.danger],
  ];
  const found = tones.find(([, colour]) => colour.toLowerCase() === fill);
  if (!found) throw new Error(`The page drew something in ${fill}, which is no tone.`);
  return found[0];
};

/** Which place `left` is, where place 0 is at `origin`. Throws between places. */
const slotAt = (left: number, origin: number, what: string) => {
  const slot = Math.round((left - origin) / SLOT_WIDTH);
  if (!near(left, origin + slot * SLOT_WIDTH))
    throw new Error(`${what} is between places: ${left}`);
  // Not -0, which toEqual tells from 0.
  return slot + 0;
};

const readBar = (element: GraphicalSortsElement, id: number, belowBase: number | null) => {
  const { value } = element.data;
  const bar = element.boxTarget.node;
  const number = element.numberTarget.node;
  const what = `bar ${id} (${value})`;
  const slot = slotAt(attr(bar, 'x'), getX(0), what);
  const base = attr(bar, 'y') + getBarHeight(value);
  const isBelow = belowBase !== null && near(base, belowBase);
  if (!isBelow && !near(base, TOP_BASE)) throw new Error(`${what} is between rows: ${base}`);
  if (!near(element.numberTarget.cx(), getCx(slot))) {
    throw new Error(`${what} has its number elsewhere: ${element.numberTarget.cx()}`);
  }
  const opacity = { bar: attr(bar, 'opacity'), label: attr(number, 'opacity') };
  const faded = near(opacity.bar, DIMMED.bar) && near(opacity.label, DIMMED.label);
  if (!faded && !(near(opacity.bar, 1) && near(opacity.label, 1))) {
    throw new Error(`${what} is neither faded nor not: ${JSON.stringify(opacity)}`);
  }
  return {
    id,
    value,
    slot,
    tone: toneOf(bar),
    row: isBelow ? ('below' as const) : ('top' as const),
    label: toneOf(number),
    faded,
  };
};

/** Quick sort draws its `i` pointer first, then `j`. */
const readPointers = (): SortPointer[] =>
  [...document.querySelectorAll(`${STAGE.canvas} polygon`)].flatMap((polygon, index) => {
    if (attr(polygon, 'opacity') === 0) return [];
    const name = index === 0 ? 'i' : 'j';
    const xs = polygon
      .getAttribute('points')!
      .split(' ')
      .map((point) => Number(point.split(',')[0]));
    return [
      {
        name,
        slot: slotAt(Math.min(...xs), getX(0) + boxWidth / 2 - 5, `the ${name} pointer`),
        tone: toneOf(polygon),
      },
    ];
  });

/** `comparisons` is a producer's `counter`; bubble sort's two counts are its named ones. */
const COUNTS_COMPARISONS: PageSort[] = ['insertion', 'merge', 'quick'];

/** Bars are drawn in the order they were added, which is the order of their ids. */
const boxIndex = ({ boxTarget }: GraphicalSortsElement) =>
  [...boxTarget.node.parentNode!.children].indexOf(boxTarget.node);

const countsAt = (sort: PageSort, controller: VisualiserController, time: number) =>
  COUNTS_COMPARISONS.includes(sort)
    ? { comparisons: controller.counterAt(time) }
    : controller.countersAt(time);

/**
 * Starts `sort` on the page, paused at the start. `readAt` seeks to a time and
 * reads what is shown, and throws if a bar or pointer is part of the way
 * between two places, rows or colours. `elements` are the bars by id.
 */
export const playOnPage = (sort: PageSort, data: number[]) => {
  const { list, controller, producer } = sortOnPage(sort, data);
  const elements = [...list.elementList].sort((a, b) => boxIndex(a) - boxIndex(b));
  // Section 24: the second row is this far below the first. No other sort has one.
  const belowBase =
    sort === 'merge'
      ? TOP_BASE + Math.ceil(Math.max(0, ...data.map(getBarHeight)) + MERGE_ROW_GAP)
      : null;
  const readAt = (time: number): PageMoment => {
    controller.seekTime(time);
    const bars = elements
      .map((element, id) => readBar(element, id, belowBase))
      .sort((a, b) => (a.row === b.row ? a.slot - b.slot : a.row === 'top' ? -1 : 1));
    return {
      step: {
        line: controller.currentLine!,
        bars,
        pointers: readPointers(),
        trace: controller.traceAt(time),
      },
      counts: countsAt(sort, controller, time),
    };
  };
  return { controller, producer, elements, readAt };
};
