// @vitest-environment jsdom
import { PathArray, SVG, type Path, type Svg } from '@svgdotjs/svg.js';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { actualNodeDiameter, markerLength, strokeWidth } from '@/visualiser-src/common/constants';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { freshElements } from '@/test/sortingParity';
import { layoutBox } from '@/test/svgLayout';
import LinkedListDeleteAnimationProducer from './animation-producer/LinkedListDeleteAnimationProducer';
import GraphicalLinkedListNode from './data-structure/GraphicalLinkedListNode';
import { drawPointerMarkers } from './data-structure/pointerMarkers';
import {
  CURRENT,
  CURVED_ARC_CONTROL_Y,
  DEFAULT_LIST_ROW,
  PREV,
  insertedNodeTopOffset,
  nodePathWidth,
  pathAttributes,
  topOffset,
  type ListRow,
} from './util/constants';

/**
 * docs/hash-table-v2.md step 1b, "Linked list rows at any height": on a row at (x, y), everything
 * the linked list producer draws or moves is where it would be on the default row, moved right by
 * x and down by y − topOffset. Each scenario below runs the same producer calls twice on fresh
 * canvases, once on the default row and once after setRow(row), plays both to the end through
 * VisualiserController, and reads back what is drawn: node circles and labels, every number in
 * each arrow's `d`, the curr and prev markers' boxes, and the focus each step reports.
 *
 * jsdom has no SVG layout. svg.js moves the curr and prev markers (groups of paths) by their
 * bounding boxes, so this file gives paths a box from their points and groups the union of their
 * children's boxes, as a browser would (control points count, which is close enough: the same
 * box is used to move the marker and to read it back).
 */

const pathBox = (d: string) => {
  const xs: number[] = [];
  const ys: number[] = [];
  let [cx, cy] = [0, 0];
  new PathArray(d).forEach((segment) => {
    const [command, ...args] = segment as unknown as [string, ...number[]];
    const c = command.toUpperCase();
    if (c === 'Z') return;
    if (c === 'H') [cx] = args;
    else if (c === 'V') [cy] = args;
    else if (c === 'A') [cx, cy] = args.slice(5);
    else {
      for (let i = 0; i + 1 < args.length; i += 2) {
        xs.push(args[i]);
        ys.push(args[i + 1]);
      }
      [cx, cy] = args.slice(-2);
    }
    xs.push(cx);
    ys.push(cy);
  });
  if (xs.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

type Box = { x: number; y: number; width: number; height: number };

const boxOf = (el: Element): Box => {
  const tag = el.tagName.toLowerCase();
  if (tag === 'path') return pathBox(el.getAttribute('d') ?? '');
  if (tag === 'g') {
    const boxes = Array.from(el.children).map(boxOf);
    if (boxes.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
    const x = Math.min(...boxes.map((b) => b.x));
    const y = Math.min(...boxes.map((b) => b.y));
    const right = Math.max(...boxes.map((b) => b.x + b.width));
    const bottom = Math.max(...boxes.map((b) => b.y + b.height));
    return { x, y, width: right - x, height: bottom - y };
  }
  return layoutBox(el);
};

beforeAll(() => {
  (SVGElement.prototype as unknown as SVGGraphicsElement).getBBox = function getBBox(
    this: SVGElement
  ) {
    return boxOf(this) as DOMRect;
  };
});

beforeEach(() => {
  freshElements([]);
});

const ROWS: ListRow[] = [
  { x: 300, y: 420 },
  { x: 35, y: 60 },
];

// ---------------------------------------------------------------------------------------------
// Running a script of producer calls and reading the canvas back

type Scene = {
  producer: LinkedListDeleteAnimationProducer;
  head: Path;
  nodes: GraphicalLinkedListNode[];
  /** Makes a node with GraphicalLinkedListNode.from, given the row when the run has one. */
  add: (value: number) => GraphicalLinkedListNode;
};

type Step = { label: string; act: (scene: Scene) => void };

/** How a run places its row: today's producer with setRow never called, or setRow(row). */
type RowSetting = { kind: 'unset' } | { kind: 'set'; row: ListRow };

const UNSET: RowSetting = { kind: 'unset' };

type Entry = { name: string; axis: 'x' | 'y' | 'size'; value: number };

const numbersIn = (d: string) => (d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);

const pathEntries = (name: string, d: string): Entry[] =>
  numbersIn(d).map((value, i) => ({
    name: `${name} d number ${i} (${i % 2 === 0 ? 'x' : 'y'})`,
    axis: i % 2 === 0 ? 'x' : 'y',
    value,
  }));

const shiftOf = (row: ListRow): [number, number] => [row.x, row.y - topOffset];

/** A head arrow the caller draws for its own row (straight, from x 52 to 94.5 on the default row). */
const headPathFor = (setting: RowSetting) => {
  const [dx, dy] = setting.kind === 'set' ? shiftOf(setting.row) : [0, 0];
  const y = topOffset + dy;
  return `M ${52 + dx},${y} Q ${73.25 + dx},${y} ${94.5 + dx},${y}`;
};

const run = (setting: RowSetting, steps: Step[]) => {
  freshElements([]);
  drawPointerMarkers();
  const canvas = SVG(getCanvasTarget().canvas) as Svg;
  const head = canvas.path().attr(pathAttributes).opacity(1).plot(headPathFor(setting));
  const producer = new LinkedListDeleteAnimationProducer();
  if (setting.kind === 'set') producer.setRow(setting.row);
  const scene: Scene = {
    producer,
    head,
    nodes: [],
    add: (value) => {
      const node =
        setting.kind === 'set'
          ? GraphicalLinkedListNode.from(value, setting.row)
          : GraphicalLinkedListNode.from(value);
      scene.nodes.push(node);
      return node;
    },
  };
  steps.forEach((step) => {
    step.act(scene);
    producer.finishSequence();
  });
  const controller = new VisualiserController();
  controller.constructTimeline(producer, () => {});
  controller.pause();
  controller.finish();
  return scene;
};

const markerEntries = (label: string, id: string): Entry[] => {
  const marker = document.querySelector(id);
  if (marker === null || Number(marker.getAttribute('opacity') ?? 1) === 0) return [];
  const box = boxOf(marker);
  return [
    { name: `${label} marker left`, axis: 'x', value: box.x },
    { name: `${label} marker top`, axis: 'y', value: box.y },
  ];
};

/** Everything a run drew, by name: node centres and labels, arrows, markers, and step focus. */
const snapshot = (scene: Scene, steps: Step[]): Entry[] => {
  const entries: Entry[] = [];
  scene.nodes.forEach((node, k) => {
    const name = `node #${k} (value ${node.value})`;
    entries.push(
      { name: `${name} circle cx`, axis: 'x', value: Number(node.boxTarget.attr('cx')) },
      { name: `${name} circle cy`, axis: 'y', value: Number(node.boxTarget.attr('cy')) },
      { name: `${name} label x`, axis: 'x', value: Number(node.numberTarget.attr('x')) },
      { name: `${name} label y`, axis: 'y', value: Number(node.numberTarget.attr('y')) },
      ...pathEntries(`${name} arrow`, String(node.pointerTarget.attr('d')))
    );
  });
  entries.push(...pathEntries('head arrow', String(scene.head.attr('d'))));
  entries.push(...markerEntries('curr', CURRENT), ...markerEntries('prev', PREV));
  scene.producer.allRunners.forEach((info, i) => {
    const step = `step ${i} (${steps[i]?.label ?? '?'}) focus`;
    if (info.focus == null) {
      entries.push({ name: `${step} is null`, axis: 'size', value: 0 });
      return;
    }
    entries.push(
      { name: `${step} x`, axis: 'x', value: info.focus.x },
      { name: `${step} y`, axis: 'y', value: info.focus.y },
      { name: `${step} width`, axis: 'size', value: info.focus.width },
      { name: `${step} height`, axis: 'size', value: info.focus.height }
    );
  });
  return entries;
};

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);

/** Every entry of `got` that isn't the same entry of `base` moved by (dx, dy). */
const mismatches = (base: Entry[], got: Entry[], [dx, dy]: [number, number]) => {
  const found: string[] = [];
  const gotByName = new Map(got.map((e) => [e.name, e]));
  base.forEach((b) => {
    const g = gotByName.get(b.name);
    const want = b.value + (b.axis === 'x' ? dx : b.axis === 'y' ? dy : 0);
    if (g === undefined) {
      found.push(`${b.name}: default ${fmt(b.value)}, missing on this run, want ${fmt(want)}`);
    } else if (Math.abs(g.value - want) > 1e-6) {
      found.push(`${b.name}: default ${fmt(b.value)}, got ${fmt(g.value)}, want ${fmt(want)}`);
    }
  });
  const baseNames = new Set(base.map((e) => e.name));
  got
    .filter((g) => !baseNames.has(g.name))
    .forEach((g) => found.push(`${g.name}: got ${fmt(g.value)}, not drawn on the default row`));
  return found;
};

// ---------------------------------------------------------------------------------------------
// The scripts

const VALUES = [8, 3, 6, 1];

/** Builds a list as GraphicalLinkedList.load does: createNodeAt(i, node, i + 1), then link. */
const buildList = (count: number): Step[] =>
  VALUES.slice(0, count).flatMap((value, i) => {
    const create: Step = {
      label: `createNodeAt(${i}, from(${value}), ${i + 1})`,
      act: (s) => s.producer.createNodeAt(i, s.add(value), i + 1),
    };
    if (i === 0) return [create];
    const link: Step = {
      label: `linkLastToNew(node #${i - 1})`,
      act: (s) => {
        s.nodes[i - 1].next = s.nodes[i];
        s.producer.linkLastToNew(s.nodes[i - 1]);
      },
    };
    return [create, link];
  });

const step = (label: string, act: (s: Scene) => void): Step => ({ label, act });

/** Points node #from's next at node #to, as the list operation would before animating it. */
const setNext = (s: Scene, from: number, to: number) => {
  s.nodes[from].next = s.nodes[to];
};

/** Node #3 (value 9) inserted at index 1 of [8, 3, 6], as GraphicalLinkedList.insert does. */
const insertMid = (how: 'createNodeAt' | 'addNodeAt'): Step[] => [
  ...buildList(3),
  step(`${how}(1, from(9), 4)`, (s) => s.producer[how](1, s.add(9), 4)),
  step('initialisePointer(CURRENT)', (s) => s.producer.initialisePointer(CURRENT)),
  step('insertedNodePointToNext(node #3)', (s) => {
    const [first, second, , inserted] = s.nodes;
    inserted.next = second;
    first.next = inserted;
    s.producer.insertedNodePointToNext(inserted);
  }),
  step('pointToInsertedNode(node #0)', (s) => s.producer.pointToInsertedNode(s.nodes[0])),
];

const resetFrom = (index: number) =>
  step(`resetPositioning(head, node #${index})`, (s) =>
    s.producer.resetPositioning(s.head, s.nodes[index])
  );

const deleteMiddle: Step[] = [
  ...buildList(3),
  step('initialisePointer(CURRENT)', (s) => s.producer.initialisePointer(CURRENT)),
  step('initialisePointer(PREV)', (s) => s.producer.initialisePointer(PREV)),
  step('movePointerToNext(CURRENT)', (s) => s.producer.movePointerToNext(CURRENT)),
  step('morphNextPointerToArc(node #0) after node #0.next = node #2', (s) => {
    setNext(s, 0, 2);
    s.producer.morphNextPointerToArc(s.nodes[0]);
  }),
  step('deleteNode(node #1)', (s) => s.producer.deleteNode(s.nodes[1])),
];

const deleteHead: Step[] = [
  ...buildList(3),
  step('initialisePointer(CURRENT)', (s) => s.producer.initialisePointer(CURRENT)),
  step('pointHeadToNext(head, node #1)', (s) => s.producer.pointHeadToNext(s.head, s.nodes[1])),
  step('deleteNode(node #0)', (s) => s.producer.deleteNode(s.nodes[0])),
];

const prepend: Step[] = [
  ...buildList(3),
  step('createNodeAt(0, from(5), 4)', (s) => s.producer.createNodeAt(0, s.add(5), 4)),
  step('newHeadPointToOldHead(node #3)', (s) => {
    setNext(s, 3, 0);
    s.producer.newHeadPointToOldHead(s.nodes[3]);
  }),
  step('pointHeadToPrependedNode(head, node #3)', (s) =>
    s.producer.pointHeadToPrependedNode(s.head, s.nodes[3])
  ),
];

const walk: Step[] = [
  ...buildList(4),
  step('initialisePointer(CURRENT)', (s) => s.producer.initialisePointer(CURRENT)),
  step('initialisePointer(PREV)', (s) => s.producer.initialisePointer(PREV)),
  step('movePointerToNext(CURRENT)', (s) => s.producer.movePointerToNext(CURRENT)),
  step('movePointerToNext(PREV)', (s) => s.producer.movePointerToNext(PREV)),
  step('movePointerToNext(CURRENT)', (s) => s.producer.movePointerToNext(CURRENT)),
  step('movePointerToNext(CURRENT)', (s) => s.producer.movePointerToNext(CURRENT)),
];
const walkStart = buildList(4).length;

const SCENARIOS: { label: string; steps: Step[] }[] = [
  { label: 'append [8, 3, 6, 1] with createNodeAt and linkLastToNew', steps: buildList(4) },
  {
    label: 'append [8, 3] then addNodeAt(2, from(6), 3) and linkLastToNew',
    steps: [
      ...buildList(2),
      step('addNodeAt(2, from(6), 3)', (s) => s.producer.addNodeAt(2, s.add(6), 3)),
      step('linkLastToNew(node #1)', (s) => {
        setNext(s, 1, 2);
        s.producer.linkLastToNew(s.nodes[1]);
      }),
    ],
  },
  {
    label: 'insert 9 at index 1 of [8, 3, 6] with createNodeAt, before relayout',
    steps: insertMid('createNodeAt'),
  },
  {
    label: 'insert 9 at index 1 of [8, 3, 6] with addNodeAt, before relayout',
    steps: insertMid('addNodeAt'),
  },
  {
    label: 'insert 9 at index 1 of [8, 3, 6], then resetPositioning',
    steps: [...insertMid('addNodeAt'), resetFrom(0)],
  },
  { label: 'delete index 1 of [8, 3, 6] (curved arrow), before relayout', steps: deleteMiddle },
  {
    label: 'delete index 1 of [8, 3, 6], then resetPositioning',
    steps: [...deleteMiddle, resetFrom(0)],
  },
  { label: 'delete index 0 of [8, 3, 6] (curved head arrow), before relayout', steps: deleteHead },
  {
    label: 'delete index 0 of [8, 3, 6], then resetPositioning',
    steps: [...deleteHead, resetFrom(1)],
  },
  { label: 'prepend 5 to [8, 3, 6], before relayout', steps: prepend },
  { label: 'prepend 5 to [8, 3, 6], then resetPositioning', steps: [...prepend, resetFrom(3)] },
  ...walk.slice(walkStart).map((last, i) => ({
    label: `walk curr and prev on [8, 3, 6, 1], pointer step ${i + 1} (${last.label}), after ${
      walk
        .slice(walkStart, walkStart + i)
        .map((s) => s.label)
        .join(', ') || 'nothing'
    }`,
    steps: walk.slice(0, walkStart + i + 1),
  })),
];

// ---------------------------------------------------------------------------------------------

describe('a linked list row at any height (docs/hash-table-v2.md step 1b)', () => {
  describe.each(ROWS)('on row ($x, $y)', (row) => {
    const [dx, dy] = shiftOf(row);
    SCENARIOS.forEach(({ label, steps }) =>
      it(`${label}: everything is the default row moved right ${dx} and down ${dy}`, () => {
        const base = snapshot(run(UNSET, steps), steps);
        const moved = snapshot(run({ kind: 'set', row }, steps), steps);
        expect(
          mismatches(base, moved, [dx, dy]),
          `${label}, with setRow(${JSON.stringify(row)}) and from(value, row) vs the default row: every node centre, label, arrow number, curr/prev marker box and step focus should be the default row's moved right ${dx} and down ${dy} (y − topOffset). Mismatches (name: default, got, want)`
        ).toEqual([]);
      })
    );
  });

  describe('GraphicalLinkedListNode.from(value, row)', () => {
    it.each(ROWS)('draws its first arrow on row ($x, $y): the default arrow moved', (row) => {
      const [dx, dy] = shiftOf(row);
      freshElements([]);
      const base = pathEntries(
        'from(7) arrow',
        String(GraphicalLinkedListNode.from(7).pointerTarget.attr('d'))
      );
      freshElements([]);
      const got = pathEntries(
        'from(7) arrow',
        String(GraphicalLinkedListNode.from(7, row).pointerTarget.attr('d'))
      );
      expect(
        mismatches(base, got, [dx, dy]),
        `GraphicalLinkedListNode.from(7, ${JSON.stringify(row)}): every number of the arrow's d is from(7)'s moved right ${dx} and down ${dy}. Mismatches (name: default, got, want)`
      ).toEqual([]);
    });

    it('from(value) with no row draws exactly what from(value, DEFAULT_LIST_ROW) draws', () => {
      const drawn = (node: GraphicalLinkedListNode) => ({
        arrow: String(node.pointerTarget.attr('d')),
        circle: [node.boxTarget.attr('cx'), node.boxTarget.attr('cy'), node.boxTarget.attr('r')],
        label: [node.numberTarget.attr('x'), node.numberTarget.attr('y'), node.numberTarget.text()],
      });
      freshElements([]);
      const noRow = drawn(GraphicalLinkedListNode.from(42));
      freshElements([]);
      const defaultRow = drawn(GraphicalLinkedListNode.from(42, DEFAULT_LIST_ROW));
      expect(
        defaultRow,
        `from(42, DEFAULT_LIST_ROW) vs from(42): arrow d, circle (cx, cy, r) and label (x, y, text) should be identical`
      ).toEqual(noRow);
    });
  });

  describe('the default row', () => {
    it('DEFAULT_LIST_ROW is { x: 0, y: topOffset }', () => {
      expect(
        DEFAULT_LIST_ROW,
        `DEFAULT_LIST_ROW exported from linked-list-visualiser/util/constants: today's row, x 0 and y topOffset (${topOffset})`
      ).toEqual({ x: 0, y: topOffset });
    });

    SCENARIOS.forEach(({ label, steps }) =>
      it(`${label}: a producer never given setRow draws exactly as setRow(DEFAULT_LIST_ROW)`, () => {
        expect(
          DEFAULT_LIST_ROW,
          'DEFAULT_LIST_ROW should be exported from linked-list-visualiser/util/constants'
        ).toBeDefined();
        const unset = snapshot(run(UNSET, steps), steps);
        const set = snapshot(run({ kind: 'set', row: DEFAULT_LIST_ROW }, steps), steps);
        expect(
          mismatches(unset, set, [0, 0]),
          `${label}: setRow(DEFAULT_LIST_ROW) and from(value, DEFAULT_LIST_ROW) vs no setRow and from(value): nothing drawn should differ. Mismatches (name: no setRow, got, want)`
        ).toEqual([]);
      })
    );

    const centre = (i: number) => (i + 1) * nodePathWidth + actualNodeDiameter / 2;

    it('places node i at ((i + 1)·nodePathWidth + actualNodeDiameter/2, topOffset), as today', () => {
      const scene = run(UNSET, buildList(4));
      scene.nodes.forEach((node, i) => {
        expect(
          Number(node.boxTarget.attr('cx')),
          `default row, append [8, 3, 6, 1] with createNodeAt: node ${i} circle cx`
        ).toBeCloseTo(centre(i), 6);
        expect(
          Number(node.boxTarget.attr('cy')),
          `default row, append [8, 3, 6, 1] with createNodeAt: node ${i} circle cy`
        ).toBeCloseTo(topOffset, 6);
        expect(
          Number(node.numberTarget.attr('x')),
          `default row, append [8, 3, 6, 1] with createNodeAt: node ${i} label x`
        ).toBeCloseTo(centre(i), 6);
        expect(
          Number(node.numberTarget.attr('y')),
          `default row, append [8, 3, 6, 1] with createNodeAt: node ${i} label y`
        ).toBeCloseTo(topOffset, 6);
      });
    });

    it('shows a node inserted mid-list below the row, at (index·nodePathWidth + 3·actualNodeDiameter/2, insertedNodeTopOffset), as today', () => {
      const scene = run(UNSET, insertMid('createNodeAt'));
      const inserted = scene.nodes[3];
      expect(
        Number(inserted.boxTarget.attr('cx')),
        'default row, createNodeAt(1, from(9), 4) on [8, 3, 6]: inserted node circle cx'
      ).toBeCloseTo(nodePathWidth + (3 * actualNodeDiameter) / 2, 6);
      expect(
        Number(inserted.boxTarget.attr('cy')),
        'default row, createNodeAt(1, from(9), 4) on [8, 3, 6]: inserted node circle cy (insertedNodeTopOffset)'
      ).toBeCloseTo(insertedNodeTopOffset, 6);
    });

    it('moves curr to (10 + (i + 1)·nodePathWidth + strokeWidth/2, topOffset + actualNodeDiameter/2), as today', () => {
      const want = (i: number) => [
        10 + (i + 1) * nodePathWidth + strokeWidth / 2,
        topOffset + actualNodeDiameter / 2,
      ];
      [
        { upTo: 1, index: 0, label: 'initialisePointer(CURRENT)' },
        {
          upTo: 3,
          index: 1,
          label: 'initialisePointer(CURRENT), initialisePointer(PREV), movePointerToNext(CURRENT)',
        },
        { upTo: 6, index: 3, label: 'then movePointerToNext(CURRENT) three times in all' },
      ].forEach(({ upTo, index, label }) => {
        run(UNSET, walk.slice(0, walkStart + upTo));
        const box = boxOf(document.querySelector(CURRENT)!);
        expect(
          box.x,
          `default row, [8, 3, 6, 1], ${label}: curr marker left at node ${index}`
        ).toBeCloseTo(want(index)[0], 6);
        expect(
          box.y,
          `default row, [8, 3, 6, 1], ${label}: curr marker top at node ${index}`
        ).toBeCloseTo(want(index)[1], 6);
      });
    });

    it("draws the head arrow and the curved arc where today's formulas put them", () => {
      const r = actualNodeDiameter / 2;
      const lead = r + markerLength / 2;
      const reset = run(UNSET, [...buildList(3), resetFrom(0)]);
      const headStart = r + r;
      const headEnd = nodePathWidth + r - lead;
      expect(
        numbersIn(String(reset.head.attr('d'))).map((n) => Math.round(n * 1e6) / 1e6),
        'default row, [8, 3, 6] then resetPositioning(head, node #0): head arrow d numbers, from the edge of x = actualNodeDiameter/2 to node 0, at topOffset'
      ).toEqual([headStart, topOffset, (headStart + headEnd) / 2, topOffset, headEnd, topOffset]);

      const arc = run(UNSET, deleteMiddle);
      const [startX, endX] = [centre(0) + r, centre(2) - lead];
      const c = Math.SQRT1_2;
      const want = [
        startX - r + r * c,
        topOffset - r * c,
        (startX + endX) / 2 + markerLength / 4,
        CURVED_ARC_CONTROL_Y,
        endX + lead - lead * c,
        topOffset - lead * c,
      ];
      const got = numbersIn(String(arc.nodes[0].pointerTarget.attr('d')));
      expect(
        got.length,
        'default row, delete index 1 of [8, 3, 6]: node 0 curved arrow d has 6 numbers'
      ).toBe(6);
      want.forEach((value, i) => {
        expect(
          got[i],
          `default row, delete index 1 of [8, 3, 6], morphNextPointerToArc(node #0): curved arrow d number ${i}${i === 3 ? ' (control point y, CURVED_ARC_CONTROL_Y)' : ''}`
        ).toBeCloseTo(value, 6);
      });
    });
  });

  describe('the focus each step reports', () => {
    it.each(ROWS)('follows row ($x, $y) for createNodeAt and for curr', (row) => {
      const [dx, dy] = shiftOf(row);
      const r = actualNodeDiameter / 2;
      const nodeBox = (i: number) => ({
        x: (i + 1) * nodePathWidth + r - r + dx,
        y: topOffset - r + dy,
        width: 2 * r,
        height: 2 * r,
      });
      const steps = walk;
      const scene = run({ kind: 'set', row }, steps);
      const focus = scene.producer.allRunners.map((info) => info.focus);
      [0, 2, 4, 6].forEach((stepIndex, i) => {
        const got = focus[stepIndex];
        const want = nodeBox(i);
        (['x', 'y', 'width', 'height'] as const).forEach((key) => {
          expect(
            got?.[key],
            `setRow(${JSON.stringify(row)}), step ${stepIndex} ${steps[stepIndex].label}: focus ${key} is node ${i}'s box on the row`
          ).toBeCloseTo(want[key], 6);
        });
      });
      [
        { stepIndex: walkStart, index: 0 },
        { stepIndex: walkStart + 2, index: 1 },
        { stepIndex: walkStart + 4, index: 2 },
        { stepIndex: walkStart + 5, index: 3 },
      ].forEach(({ stepIndex, index }) => {
        const got = focus[stepIndex];
        const want = nodeBox(index);
        (['x', 'y', 'width', 'height'] as const).forEach((key) => {
          expect(
            got?.[key],
            `setRow(${JSON.stringify(row)}), [8, 3, 6, 1], step ${stepIndex} ${steps[stepIndex].label}: focus ${key} is node ${index}'s box on the row, where curr points`
          ).toBeCloseTo(want[key], 6);
        });
      });
    });
  });
});
