import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import { type CanvasTarget, withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import LinkedListStepAnimationProducer from '@/visualiser-src/linked-list-visualiser/animation-producer/LinkedListStepAnimationProducer';
import { linkedListSteps } from '@/visualiser-src/linked-list-visualiser/c/linkedListSteps';
import GraphicalLinkedList from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedList';
import type { ListStep } from '@/Services/compiler/listSteps';
import type { Session } from '@/Services/debugger/wasm/session';
import { type ListOp, listOf } from '@/Services/compiler/__tests__/listStepsTestKit';
import { operationOf } from '@/Services/compiler/__tests__/treeStepsTestKit';
import { type Seen, settleLoad, STAGE } from './stages';

// GraphicalLinkedList and LinkedListStepAnimationProducer on a jsdom stage
// (./stages), and everything visible in what they draw.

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

const OPERATIONS: Record<string, (list: GraphicalLinkedList, args: number[]) => AnimationProducer> =
  {
    prepend: (list, [value]) => list.prepend(value),
    append: (list, [value]) => list.append(value),
    insert: (list, [value, index]) => list.insert(value, index),
    search: (list, [value]) => list.search(value),
    delete: (list, [index]) => list.delete(index),
  };

/** Runs `op` on GraphicalLinkedList, drawing on `target` (STAGE unless given). */
export const onList = (list: GraphicalLinkedList, op: ListOp, target: CanvasTarget = STAGE) =>
  withCanvasTarget(target, () => OPERATIONS[op.command](list, op.args));

/** Runs `op` on linked_list.c in `session`: linkedListSteps' steps for it, and the code to show. */
export const compiledSteps = (session: Session, op: ListOp) => {
  const operation = operationOf(session, op.command);
  const run = session.call(op.command, ...op.args);
  const steps = linkedListSteps(run, operation, listOf(session));
  return { steps, code: operation.code, run };
};

/** A new producer on `target` (STAGE unless given) for `list`, showing `code`. */
export const compiledProducer = (
  list: GraphicalLinkedList,
  code: string,
  target: CanvasTarget = STAGE
) =>
  withCanvasTarget(target, () => {
    const producer = new LinkedListStepAnimationProducer(list);
    producer.renderCode(code);
    return producer;
  });

/** Calls `producer.play(steps)` with `target` (STAGE unless given) as the stage. */
export const playOn = (
  producer: LinkedListStepAnimationProducer,
  steps: ListStep[],
  target: CanvasTarget = STAGE
) => withCanvasTarget(target, () => producer.play(steps));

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
