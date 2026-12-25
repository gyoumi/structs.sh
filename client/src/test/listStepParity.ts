import { expect } from 'vitest';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import { type CanvasTarget, withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import LinkedListStepAnimationProducer from '@/visualiser-src/linked-list-visualiser/animation-producer/LinkedListStepAnimationProducer';
import { linkedListSteps } from '@/visualiser-src/linked-list-visualiser/c/linkedListSteps';
import GraphicalLinkedList from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedList';
import type GraphicalLinkedListNode from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedListNode';
import type { ListStep } from '@/Services/compiler/listSteps';
import type { Session } from '@/Services/debugger/wasm/session';
import {
  describeListOp,
  describeListSteps,
  type ListOp,
  listOf,
  writtenList,
} from '@/Services/compiler/__tests__/listStepsTestKit';
import { describeRun, operationOf } from '@/Services/compiler/__tests__/treeStepsTestKit';
import { COMPILED, PAGE, pausedController, type Seen, settleLoad } from './bstStepParity';
import HandWrittenLinkedList from './handWrittenList/HandWrittenLinkedList';

// Today's linked list page and LinkedListStepAnimationProducer, side by side
// in one jsdom document (step 5c, "Playing the steps" in
// docs/structs-compiler.md). The page, the hand-written list in
// ./handWrittenList as it was before step 5d, draws into PAGE, the compiled
// producer into COMPILED, on a GraphicalLinkedList, each from the same data.
// bstStepParity's stages, timeline comparison and drawingDifferences are
// shared; what is drawn is read here.

/** The hand-written page's list on `target` (PAGE unless given), loaded with `data`, at rest. */
export const loadedPage = (data: number[], target: CanvasTarget = PAGE) => {
  const list = withCanvasTarget(target, () => {
    const made = new HandWrittenLinkedList();
    made.load([...data]);
    return made;
  });
  settleLoad(target);
  return list;
};

/** A GraphicalLinkedList on `target`, loaded with `data` as the page loads it, at rest. */
export const loadedList = (target: CanvasTarget, data: number[]) => {
  const list = withCanvasTarget(target, () => {
    const made = new GraphicalLinkedList();
    made.load([...data]);
    return made;
  });
  settleLoad(target);
  return list;
};

export const PAGE_OPERATIONS: Record<
  string,
  (list: HandWrittenLinkedList, args: number[]) => AnimationProducer
> = {
  prepend: (list, [value]) => list.prepend(value),
  append: (list, [value]) => list.append(value),
  insert: (list, [value, index]) => list.insert(value, index),
  search: (list, [value]) => list.search(value),
  delete: (list, [index]) => list.delete(index),
};

/** Runs `op` on today's page: HandWrittenLinkedList's own method, drawing on PAGE. */
export const onPage = (list: HandWrittenLinkedList, op: ListOp) =>
  withCanvasTarget(PAGE, () => PAGE_OPERATIONS[op.command](list, op.args));

/** Runs `op` on linked_list.c in `session`: linkedListSteps' steps for it, and the code to show. */
export const compiledSteps = (session: Session, op: ListOp) => {
  const operation = operationOf(session, op.command);
  const run = session.call(op.command, ...op.args);
  const steps = linkedListSteps(run, operation, listOf(session));
  return { steps, code: operation.code, run };
};

export type PlayedList = { op: ListOp; steps: ListStep[]; run: ReturnType<Session['call']> };

/** Describes what a compiled producer was given, for failure messages. */
export const describeInput = (played: PlayedList[]) =>
  played
    .map(
      ({ op, steps, run }, i) =>
        `play() call ${i + 1}, linkedListSteps' steps for ${describeListOp(op)} (line | head | row | below | pointers):\n${describeListSteps(steps.map(writtenList))}\n  from the run ${describeRun(run).slice(0, 400)}`
    )
    .join('\n');

/** A new producer on `target` (COMPILED unless given) for `list`, showing `code`. */
export const compiledProducer = (
  list: GraphicalLinkedList,
  code: string,
  target: CanvasTarget = COMPILED
) =>
  withCanvasTarget(target, () => {
    const producer = new LinkedListStepAnimationProducer(list);
    producer.renderCode(code);
    return producer;
  });

/** Calls `producer.play(steps)` with `target` (COMPILED unless given) as the stage. */
export const playOn = (
  producer: LinkedListStepAnimationProducer,
  steps: ListStep[],
  target: CanvasTarget = COMPILED
) => withCanvasTarget(target, () => producer.play(steps));

/** Runs and finishes `op` on both stages and the session, as the page does before its next one. */
export const runBefore = (
  page: HandWrittenLinkedList,
  list: GraphicalLinkedList,
  session: Session,
  op: ListOp
) => {
  pausedController(onPage(page, op)).finish();
  const { steps, code } = compiledSteps(session, op);
  const producer = compiledProducer(list, code);
  playOn(producer, steps);
  pausedController(producer).finish();
};

const round = (value: number) => Math.round(value * 1000) / 1000;
const num = (el: Element, attr: string) => round(Number(el.getAttribute(attr) ?? NaN));
const opacityOf = (el: Element) => {
  const value = el.getAttribute('opacity');
  return value === null ? 1 : round(Number(value));
};
const paintOf = (el: Element, attr: string) => (el.getAttribute(attr) ?? 'none').toLowerCase();
const tagOf = (el: Element | undefined) => el?.tagName.toLowerCase();

/** A path's `d`, its commands and numbers (to 3 decimals) one space apart, however svg.js wrote it. */
const pathOf = (el: Element) =>
  (el.getAttribute('d') ?? '')
    .match(/[a-df-z]|-?\d*\.?\d+(?:e-?\d+)?/gi)
    ?.map((token) => (/[a-z]/i.test(token) ? token.toUpperCase() : `${round(Number(token))}`))
    .join(' ') ?? '';

const markerOf = (path: Element) => {
  const ref = /url\("?#([^")]+)"?\)/.exec(path.getAttribute('marker-end') ?? '');
  return ref ? document.getElementById(ref[1]) : null;
};

/** An arrow and its arrowhead, if the arrow can be seen. */
const arrowOf = (name: string, path: Element): Seen[] => {
  if (opacityOf(path) <= 0) return [];
  const seen: Seen[] = [
    {
      name,
      look: {
        path: pathOf(path),
        stroke: paintOf(path, 'stroke'),
        width: paintOf(path, 'stroke-width'),
        opacity: opacityOf(path),
      },
    },
  ];
  const marker = markerOf(path);
  if (marker && opacityOf(marker) > 0) {
    seen.push({
      name: `${name}head`,
      look: { fill: paintOf(marker, 'fill'), opacity: opacityOf(marker) },
    });
  }
  return seen;
};

/** A `curr` or `prev` marker: its arrow's place and colours, and its label's. */
const pointerOf = (group: Element): Seen[] => {
  if (opacityOf(group) <= 0) return [];
  const [arrow, label] = [...group.children];
  const labelLook =
    tagOf(label) === 'text'
      ? {
          label: `${label.textContent} at ${num(label, 'x')},${num(label, 'y')}`,
          'label fill': paintOf(label, 'fill'),
        }
      : {
          label: label ? pathOf(label) : 'none',
          'label fill': label ? paintOf(label, 'fill') : 'none',
        };
  return [
    {
      name: `${group.id} pointer`,
      look: {
        opacity: opacityOf(group),
        arrow: pathOf(arrow),
        fill: paintOf(arrow, 'fill'),
        'fill-opacity': paintOf(arrow, 'fill-opacity'),
        stroke: paintOf(arrow, 'stroke'),
        ...labelLook,
      },
    },
  ];
};

/**
 * Everything visible in a stage's linked list, in drawing order: the word
 * `head`, the head arrow and its arrowhead, the `curr` and `prev` markers,
 * then each node's arrow, arrowhead, circle and label. GraphicalLinkedListNode
 * draws a node as its arrow, circle and label, in that order. A node is named
 * by its value, with `#k` when the k-th visible node drawn with that value.
 * Anything else that can be seen is a `stray` with its attributes.
 */
/** A node's arrow, arrowhead, circle and label, each if it can be seen. */
const nodeOf = (name: string, arrow: Element, circle: Element, label: Element): Seen[] => [
  ...arrowOf(`${name}'s arrow`, arrow),
  ...(opacityOf(circle) > 0
    ? [
        {
          name: `${name}'s circle`,
          look: {
            cx: num(circle, 'cx'),
            cy: num(circle, 'cy'),
            r: num(circle, 'r'),
            fill: paintOf(circle, 'fill'),
            stroke: paintOf(circle, 'stroke'),
            opacity: opacityOf(circle),
          },
        },
      ]
    : []),
  ...(opacityOf(label) > 0
    ? [
        {
          name: `${name}'s label`,
          look: {
            x: num(label, 'x'),
            y: num(label, 'y'),
            fill: paintOf(label, 'fill'),
            size: paintOf(label, 'font-size'),
            opacity: opacityOf(label),
          },
        },
      ]
    : []),
];

/** The list's envelope: a rect set to no fill and no stroke, so never seen. */
const isEnvelope = (el: Element) =>
  tagOf(el) === 'rect' &&
  el.getAttribute('fill') === 'none' &&
  el.getAttribute('stroke') === 'none';

export const listDrawingOf = (target: CanvasTarget): Seen[] => {
  const shapes = [...document.querySelector(target.canvas)!.children].filter(
    (el) => tagOf(el) !== 'defs' && !isEnvelope(el)
  );
  const seen: Seen[] = [];
  const valuesSeen = new Map<string, number>();
  let headArrow = false;
  let i = 0;
  while (i < shapes.length) {
    const el = shapes[i];
    const tag = tagOf(el);
    const isNode =
      tag === 'path' && tagOf(shapes[i + 1]) === 'circle' && tagOf(shapes[i + 2]) === 'text';
    if (isNode) {
      const [arrow, circle, label] = shapes.slice(i, i + 3);
      if ([arrow, circle, label].some((part) => opacityOf(part) > 0)) {
        const value = label.textContent ?? '?';
        const k = (valuesSeen.get(value) ?? 0) + 1;
        valuesSeen.set(value, k);
        seen.push(...nodeOf(`node ${value}${k > 1 ? ` #${k}` : ''}`, arrow, circle, label));
      }
      i += 3;
    } else {
      if (tag === 'text' && el.textContent === 'head') {
        if (opacityOf(el) > 0) {
          const look = {
            x: num(el, 'x'),
            y: num(el, 'y'),
            fill: paintOf(el, 'fill'),
            opacity: opacityOf(el),
          };
          seen.push({ name: 'the word head', look });
        }
      } else if (tag === 'g' && (el.id === 'current' || el.id === 'prev')) {
        seen.push(...pointerOf(el));
      } else if (tag === 'path' && !headArrow) {
        headArrow = true;
        seen.push(...arrowOf('head arrow', el));
      } else if (opacityOf(el) > 0) {
        const attrs = Object.fromEntries([...el.attributes].map((a) => [a.name, a.value]));
        seen.push({ name: `stray ${tag} ${i}`, look: { ...attrs, text: el.textContent ?? '' } });
      }
      i += 1;
    }
  }
  return seen;
};

type NodeShape = { value: number; x: number; y: number; next: number | null };

const shapeOf = (head: GraphicalLinkedListNode | null) => {
  const nodes: NodeShape[] = [];
  for (let curr = head; curr !== null && nodes.length <= 100; curr = curr.next) {
    nodes.push({ value: curr.value, x: curr.x, y: curr.y, next: curr.next?.value ?? null });
  }
  return nodes;
};

type HeldList = { head: GraphicalLinkedListNode | null; length: number };

/** The compiled list afterwards: its nodes' values, x, y and links from `head`, and `length`, against the page's. */
export const compareLists = (
  label: string,
  page: HeldList,
  compiled: HeldList,
  compiledIs = 'the list once play() returns'
) => {
  expect(
    { nodes: shapeOf(compiled.head), length: compiled.length },
    `${label}: ${compiledIs}, each node from head as value, x, y and its next node's value, and length, against the hand-written page's`
  ).toEqual({ nodes: shapeOf(page.head), length: page.length });
};

/**
 * How many things the page shows at rest, against what a list of its length
 * should: the word head; with nodes, the head arrow and arrowhead, a circle
 * and label per node, and an arrow and arrowhead per link. So a case where
 * nothing was visible, and both sides matched by showing nothing, fails.
 */
export const atRest = (page: HeldList) => ({
  visible: listDrawingOf(PAGE).length,
  expected: page.length === 0 ? 1 : 1 + 2 + 2 * page.length + 2 * (page.length - 1),
});
