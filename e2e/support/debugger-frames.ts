import type { RawCanvas, RawNode } from './canvas-reader';

/**
 * Checks on the frames of one step as it plays (docs/structs-compiler.md, section 13): a node on both steps never
 * fades or jumps, and no node shows that is on neither step. A node is known by its label, so only labels drawn once
 * on both steps are followed, and `??` (a value about to be set) isn't.
 */

/** One read of the canvas at an animation frame while a step plays, and the page time it was read at. */
export type Frame = { ms: number; canvas: RawCanvas };

const SHOWN = 0.5;
const SEEN = 0.02;
const WHOLE = 0.98;
/** How many times faster than real time the page runs while its frames are read (page-speed.ts). */
export const FRAMES_SPEED = 3;
/**
 * How far, in canvas units, a node may move between two frames: MIN_MOVE, or MAX_PACE for each ms of page time
 * between them, if more, so a frame the browser drops isn't taken for a jump. The fastest motions move a list node
 * 300 between bands in 1.5 s and a tree node a column (128) in 400 ms, at most about 0.6 a ms; the smallest jump
 * would be a tree's column, 128, in one frame of about 50 ms.
 */
const MIN_MOVE = 64;
const MAX_PACE = 1;

const LAYERS = ['tree', 'list'] as const;

const shown = (nodes: RawNode[]) => nodes.filter(({ opacity }) => opacity >= SHOWN);

const labelsOnce = (nodes: RawNode[]) => {
  const count = new Map<string, number>();
  shown(nodes).forEach(({ label }) => count.set(label, (count.get(label) ?? 0) + 1));
  return new Set([...count].filter(([label, n]) => n === 1 && label !== '??').map(([label]) => label));
};

const at = ({ x, y }: { x: number; y: number }) => `(${Math.round(x)}, ${Math.round(y)})`;

/** What's wrong with the frames between the settled `before` and `after`, in words; empty when nothing is. */
export const frameProblems = (before: RawCanvas, frames: Frame[], after: RawCanvas): string[] =>
  LAYERS.flatMap((layer) => {
    const problems: string[] = [];
    const [was, will] = [labelsOnce(before[layer].nodes), labelsOnce(after[layer].nodes)];
    const known = new Set([...shown(before[layer].nodes), ...shown(after[layer].nodes)].map(({ label }) => label));
    for (const label of [...was].filter((each) => will.has(each))) {
      const node = (canvas: RawCanvas) =>
        canvas[layer].nodes.filter((each) => each.label === label).sort((a, b) => b.opacity - a.opacity)[0];
      let last = { ...node(before)!, ms: 0 };
      for (const { ms, canvas } of [...frames, { ms: frames.at(-1)?.ms ?? 0, canvas: after }]) {
        const now = node(canvas);
        if (!now || now.opacity < WHOLE) {
          problems.push(`${layer} node ${label}, on both steps, is at opacity ${now?.opacity ?? 0} at ${ms} ms`);
          break;
        }
        if (Math.hypot(now.x - last.x, now.y - last.y) > Math.max(MIN_MOVE, MAX_PACE * (ms - last.ms))) {
          problems.push(`${layer} node ${label}, on both steps, jumps from ${at(last)} at ${last.ms} ms to ${at(now)} at ${ms} ms`);
          break;
        }
        last = { ...now, ms };
      }
    }
    for (const { ms, canvas } of frames) {
      const strangers = canvas[layer].nodes.filter(({ label, opacity }) => opacity > SEEN && !known.has(label));
      if (strangers.length) {
        problems.push(`${layer} node(s) ${strangers.map(({ label }) => label).join(', ')} show at ${ms} ms, but are on neither step`);
        break;
      }
    }
    return problems;
  });
