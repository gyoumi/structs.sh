import { SVG, type Path, type Svg } from '@svgdotjs/svg.js';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import LinkedListDeleteAnimationProducer from '@/visualiser-src/linked-list-visualiser/animation-producer/LinkedListDeleteAnimationProducer';
import GraphicalLinkedListNode from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedListNode';
import { drawPointerMarkers } from '@/visualiser-src/linked-list-visualiser/data-structure/pointerMarkers';
import {
  CURRENT,
  PREV,
  pathAttributes,
  topOffset,
  type ListRow,
} from '@/visualiser-src/linked-list-visualiser/util/constants';
import { freshCanvases } from './sortingParity';
import { layoutBoxWithGroups } from './svgLayout';

/**
 * Runs linked list producer calls on a row and reads back what they drew ("List rows anywhere" in 11b, section 28 of
 * docs/structs-compiler.md). Tests need stubSvgLayout({ groups: true }): svg.js moves the curr and prev markers, which are
 * groups, by their boxes.
 */

// ---------------------------------------------------------------------------------------------
// Running a script of producer calls and reading the canvas back

export type Scene = {
  producer: LinkedListDeleteAnimationProducer;
  head: Path;
  nodes: GraphicalLinkedListNode[];
  /** Makes a node with GraphicalLinkedListNode.from, given the row when the run has one. */
  add: (value: number) => GraphicalLinkedListNode;
};

export type Step = { label: string; act: (scene: Scene) => void };

/** How a run places its row: setRow never called, or setRow(row). */
export type RowSetting = { kind: 'unset' } | { kind: 'set'; row: ListRow };

export const UNSET_ROW: RowSetting = { kind: 'unset' };

export type Entry = { name: string; axis: 'x' | 'y' | 'size'; value: number };

export const numbersIn = (d: string) => (d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);

export const pathEntries = (name: string, d: string): Entry[] =>
  numbersIn(d).map((value, i) => ({
    name: `${name} d number ${i} (${i % 2 === 0 ? 'x' : 'y'})`,
    axis: i % 2 === 0 ? 'x' : 'y',
    value,
  }));

export const rowOffset = (row: ListRow): [number, number] => [row.x, row.y - topOffset];

/** A head arrow the caller draws for its own row (straight, from x 52 to 94.5 on the default row). */
const headPathFor = (setting: RowSetting) => {
  const [dx, dy] = setting.kind === 'set' ? rowOffset(setting.row) : [0, 0];
  const y = topOffset + dy;
  return `M ${52 + dx},${y} Q ${73.25 + dx},${y} ${94.5 + dx},${y}`;
};

export const runListRow = (setting: RowSetting, steps: Step[]) => {
  freshCanvases();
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
  const box = layoutBoxWithGroups(marker);
  return [
    { name: `${label} marker centre`, axis: 'x', value: box.x + box.width / 2 },
    { name: `${label} marker top`, axis: 'y', value: box.y },
  ];
};

/** Everything a run drew, by name: node centres and labels, arrows, markers, and step focus. */
export const snapshot = (scene: Scene, steps: Step[]): Entry[] => {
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
export const mismatches = (base: Entry[], got: Entry[], [dx, dy]: [number, number]) => {
  const found: string[] = [];
  const gotByName = new Map(got.map((e) => [e.name, e]));
  base.forEach((b) => {
    const g = gotByName.get(b.name);
    const want = b.value + (b.axis === 'x' ? dx : b.axis === 'y' ? dy : 0);
    if (g === undefined) {
      found.push(`${b.name}: default ${fmt(b.value)}, missing on this run, want ${fmt(want)}`);
    } else if (
      !Number.isFinite(g.value) ||
      !Number.isFinite(want) ||
      Math.abs(g.value - want) > 1e-6
    ) {
      found.push(`${b.name}: default ${fmt(b.value)}, got ${fmt(g.value)}, want ${fmt(want)}`);
    }
  });
  const baseNames = new Set(base.map((e) => e.name));
  got
    .filter((g) => !baseNames.has(g.name))
    .forEach((g) => found.push(`${g.name}: got ${fmt(g.value)}, not drawn on the default row`));
  return found;
};
