import { type CanvasTarget, withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import type VisualiserController from '@/visualiser-src/controller/VisualiserController';
import type { SortingOperation } from '@/visualiser-src/sorting-visualiser/c/sortingProgram';
import GraphicalSortList from '@/visualiser-src/sorting-visualiser/data-structure/GraphicalSorts';
import { freshStages, pausedController, type Seen, settleLoad, STAGE } from './stages';

// The sorting page on a jsdom stage, and everything visible in what it draws.
// Needs stubSvgLayout() from ./svgLayout.

export type PageSort = 'bubble' | 'insertion' | 'selection' | 'merge' | 'quick';

export const PAGE_SORTS: { sort: PageSort; fn: SortingOperation }[] = [
  { sort: 'bubble', fn: 'bubble_sort' },
  { sort: 'insertion', fn: 'insertionSort' },
  { sort: 'selection', fn: 'selection_sort' },
  { sort: 'merge', fn: 'run_merge_sort' },
  { sort: 'quick', fn: 'run_quicksort' },
];

/** A sort on `target` (STAGE unless given), its timeline paused at the start. */
export const startSort = (
  list: GraphicalSortList,
  sort: PageSort,
  target: CanvasTarget = STAGE
): { producer: AnimationProducer; controller: VisualiserController } => {
  const producer = withCanvasTarget(target, () => list[sort]());
  return { producer, controller: pausedController(producer) };
};

/** The page's list on `target`, loaded with `data` as the page loads it, at rest. */
export const loadedList = (data: number[], target: CanvasTarget = STAGE): GraphicalSortList => {
  const list = withCanvasTarget(target, () => {
    const made = new GraphicalSortList();
    made.load([...data]);
    return made;
  });
  settleLoad(target);
  return list;
};

/** A sort of `data` by the page on its own stage, paused at the start. */
export const sortOnPage = (sort: PageSort, data: number[]) => {
  freshStages();
  const list = loadedList(data);
  return { list, ...startSort(list, sort) };
};

const round = (value: number) => Math.round(value * 1000) / 1000;
const num = (el: Element, name: string) => round(Number(el.getAttribute(name) ?? NaN));
const paint = (el: Element, name: string) => (el.getAttribute(name) ?? 'none').toLowerCase();
const isA = (el: Element | undefined, tag: string) => el?.tagName.toLowerCase() === tag;

/** Every bar, seen or not, with its number, and every pointer that can be seen, in drawing order. `#1` is the first bar drawn. */
export const sortDrawingOf = (target: CanvasTarget): Seen[] => {
  const shapes = [...document.querySelector(target.canvas)!.children];
  let bars = 0;
  let pointers = 0;
  return shapes.flatMap((el, index): Seen[] => {
    const next = shapes[index + 1];
    if (isA(el, 'rect') && isA(next, 'text')) {
      bars += 1;
      return [
        {
          name: `bar ${next.textContent} #${bars}`,
          look: {
            x: num(el, 'x'),
            y: num(el, 'y'),
            width: num(el, 'width'),
            height: num(el, 'height'),
            fill: paint(el, 'fill'),
            stroke: paint(el, 'stroke'),
            opacity: num(el, 'opacity'),
            'number x': num(next, 'x'),
            'number y': num(next, 'y'),
            'number fill': paint(next, 'fill'),
            'number opacity': num(next, 'opacity'),
          },
        },
      ];
    }
    if (isA(el, 'text') && isA(shapes[index - 1], 'rect')) return [];
    if (isA(el, 'polygon')) {
      // Quick sort draws i, then j. An earlier run's two stay in the svg, hidden.
      const name = pointers % 2 === 0 ? 'pointer i' : 'pointer j';
      pointers += 1;
      if (num(el, 'opacity') === 0) return [];
      const points = (el.getAttribute('points') ?? '').split(/[\s,]+/).map(Number);
      return [
        {
          name,
          look: {
            points: points.map(round).join(' '),
            fill: paint(el, 'fill'),
            opacity: num(el, 'opacity'),
          },
        },
      ];
    }
    return [{ name: `stray ${el.tagName} ${index}`, look: { opacity: num(el, 'opacity') } }];
  });
};
