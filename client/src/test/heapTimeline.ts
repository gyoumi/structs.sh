import type { Runner } from '@svgdotjs/svg.js';
import { vi } from 'vitest';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { LEAD, barsGroups, domOf, paint, type SceneLike } from '@/test/heapScene';

/** Playing heap producer steps, naming their runners, and reading colours (docs/heap.md step 2b). */

/**
 * A paused controller over the producer's finished steps, with seeks that let svg.js run its
 * end-of-frame work (it applies transforms on the next frame). Call inside withFrameClock.
 */
export const timelineOf = (producer: AnimationProducer) => {
  const controller = new VisualiserController();
  controller.constructTimeline(producer, () => {});
  controller.pause();
  const steps = producer.allRunners.filter((info) => info.runners.length > 0);
  const durations = steps.map((info) => Math.max(...info.runners.map((r) => r.duration())));
  const ends = durations.reduce<number[]>(
    (acc, d) => [...acc, (acc[acc.length - 1] ?? 0) + LEAD + d],
    []
  );
  const settle = () => vi.advanceTimersByTime(50);
  const seek = (time: number) => {
    controller.seekTime(time);
    settle();
  };
  const startOf = (k: number) => (k === 0 ? 0 : ends[k - 1]);
  /** Linear fraction f of the way through step k's longest runner. */
  const during = (k: number, f: number) => startOf(k) + LEAD + f * durations[k];
  const back = () => {
    controller.stepBackwards();
    settle();
  };
  seek(0);
  return { controller, ends, durations, seek, during, back, startOf };
};

/** The runners a method added: everything in the current sequence. */
export const runnerDurations = (runners: Runner[], names: Map<Element, string>) =>
  runners.map((r) => {
    const el = (r.element() as unknown as { node?: Element } | null)?.node;
    return {
      target: (el && names.get(el)) ?? `<${el?.tagName ?? 'no element'}>`,
      ms: r.duration(),
    };
  });

/** Names for every element of a scene, for runner and colour messages. */
export const sceneNames = (scene: SceneLike, extra: Map<Element, string> = new Map()) => {
  const names = new Map(extra);
  scene.nodes.forEach((node, i) => {
    names.set(domOf(node.nodeTarget), `node ${i} circle`);
    names.set(domOf(node.textTarget), `node ${i} label`);
    names.set(domOf(node.leftLineTarget), `node ${i} left edge`);
    names.set(domOf(node.rightLineTarget), `node ${i} right edge`);
    names.set(domOf(node.leftArrowTarget), `node ${i} left arrowhead`);
    names.set(domOf(node.rightArrowTarget), `node ${i} right arrowhead`);
  });
  scene.bars.forEach((bar, i) => {
    names.set(domOf(bar.boxTarget), `bar ${i} rect`);
    names.set(domOf(bar.numberTarget), `bar ${i} value number`);
  });
  scene.indexLabels.forEach((label, i) => names.set(domOf(label), `index label ${i}`));
  barsGroups().forEach((g) => names.set(g, '[data-heap-bars] group'));
  return names;
};

/** Node i and bar i colours: circle fill/stroke, node label fill, rect fill/stroke, number fill. */
export const looksAt = (scene: SceneLike, i: number) => ({
  circleFill: paint(domOf(scene.nodes[i].nodeTarget), 'fill'),
  circleStroke: paint(domOf(scene.nodes[i].nodeTarget), 'stroke'),
  nodeLabel: paint(domOf(scene.nodes[i].textTarget), 'fill'),
  rectFill: paint(domOf(scene.bars[i].boxTarget), 'fill'),
  rectStroke: paint(domOf(scene.bars[i].boxTarget), 'stroke'),
  number: paint(domOf(scene.bars[i].numberTarget), 'fill'),
});

/** What looksAt should read for a key lit in `shape` (node label in `onAccent`). */
export const litLook = (shape: string, onAccent: string) => ({
  circleFill: shape.toLowerCase(),
  circleStroke: shape.toLowerCase(),
  nodeLabel: onAccent.toLowerCase(),
  rectFill: shape.toLowerCase(),
  rectStroke: shape.toLowerCase(),
  number: shape.toLowerCase(),
});

/** What looksAt should read at rest. */
export const restLook = (theme: { ink: string; nodeFill: string }) => ({
  circleFill: theme.nodeFill.toLowerCase(),
  circleStroke: theme.ink.toLowerCase(),
  nodeLabel: theme.ink.toLowerCase(),
  rectFill: theme.ink.toLowerCase(),
  rectStroke: theme.ink.toLowerCase(),
  number: theme.ink.toLowerCase(),
});

/** `items` with indices a and b swapped. */
export const swapped = (items: readonly number[], a: number, b: number) =>
  items.map((k, i) => (i === a ? items[b] : i === b ? items[a] : k));
