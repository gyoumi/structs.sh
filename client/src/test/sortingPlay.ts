import type { BarTone } from '@/Services/compiler/arraySteps';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import type { StepTrace } from '@/visualiser-src/common/AnimationProducer';
import { withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import type { SortPointer, SortStep } from '@/visualiser-src/sorting-visualiser/c/sortStep';
import GraphicalSortList from '@/visualiser-src/sorting-visualiser/data-structure/GraphicalSorts';
import type GraphicalSortsElement from '@/visualiser-src/sorting-visualiser/data-structure/GraphicalSortsElement';
import { boxWidth, textCy } from '@/visualiser-src/sorting-visualiser/util/constants';
import { getBarHeight, getCx, getX } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { freshStages, pausedController, settleLoad, STAGE } from './stages';

// Plays the page's hand-written mergeSort and quickSort on a jsdom stage and
// reads each "Next step" stop as the SortStep the page is showing. A bar's id
// is the place its element started in, so equal values are told apart. Needs
// stubSvgLayout() from ./svgLayout.

/** A stop of the page: its step, and the comparisons its counter shows by then. */
export type PageStop = { step: SortStep; comparisons: number };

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

export type PageSort = 'merge' | 'quick';

export const playOnPage = (sort: PageSort, data: number[]): PageStop[] => {
  freshStages();
  const { elements, producer } = withCanvasTarget(STAGE, () => {
    const list = new GraphicalSortList();
    list.load(data);
    // Before the sort's own animations, which would finish too.
    settleLoad(STAGE);
    // The sort reorders the list's own array.
    const loaded = [...list.elementList];
    return { elements: loaded, producer: sort === 'merge' ? list.merge() : list.quick() };
  });
  const controller = pausedController(producer);
  // As mergeSort works it out. Quick sort has no second row.
  const belowBase =
    sort === 'merge'
      ? TOP_BASE + Math.ceil(Math.max(0, ...data.map(getBarHeight)) + MERGE_ROW_GAP)
      : null;
  return controller.stepTimes.map((time) => {
    controller.seekTime(time);
    const bars = elements
      .map((element, id) => readBar(element, id, belowBase))
      .sort((a, b) => (a.row === b.row ? a.slot - b.slot : a.row === 'top' ? -1 : 1));
    const trace: StepTrace | null = controller.traceAt(time);
    return {
      step: { line: controller.currentLine!, bars, pointers: readPointers(), trace },
      comparisons: controller.counterAt(time),
    };
  });
};
