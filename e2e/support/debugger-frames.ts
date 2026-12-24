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
 * How fast a node's own motion can go, as a share of its whole path (old place to new) a ms of page time, and the
 * least time it takes from leaving its old place to reaching its new one, by layer. Trees move by svg.js's
 * `animate(400)`, eased by sin(pi t / 2): at most pi / 800 of the path a ms, and over 350 ms to come within AT of
 * the end. Lists move by Framer Motion's 1.5 s tween. Measured on rotate.c and list_middle.c, at normal and slowed
 * frame rates, tree moves went at most 0.0021 a ms and took at least 666 ms, list moves 0.0012 and 1263 ms.
 */
const MOTION = { tree: { pace: 0.004, least: 350 }, list: { pace: 0.0025, least: 1_000 } } as const;
/** A share of the path a move between two frames may cover beyond its pace, for rounding and easing. */
const SLACK = 0.05;
/**
 * A gap between frames, in page ms, past which a move too big for a normal frame can't be judged: the step is played
 * again. Frames reach the canvas one frame late (the sampler's requestAnimationFrame comes before svg.js's and
 * Framer Motion's), so each move is judged against the longer of its own gap and the gap before it.
 */
const JUDGE_MS = 100;
/** How far, in canvas units, a node that ends where it started may stray while the step plays. */
const STILL = 10;
/** How far, in canvas units, a node may be from a place and still count as at it. */
const AT = 1;

const LAYERS = ['tree', 'list'] as const;

const shown = (nodes: RawNode[]) => nodes.filter(({ opacity }) => opacity >= SHOWN);

const labelsOnce = (nodes: RawNode[]) => {
  const count = new Map<string, number>();
  shown(nodes).forEach(({ label }) => count.set(label, (count.get(label) ?? 0) + 1));
  return new Set([...count].filter(([label, n]) => n === 1 && label !== '??').map(([label]) => label));
};

const at = ({ x, y }: { x: number; y: number }) => `(${Math.round(x)}, ${Math.round(y)})`;
const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

type Sample = { x: number; y: number; ms: number };

/**
 * What's wrong with one node's path from `start` to `end`: a move between two frames faster than its motion could
 * go, or reaching its new place sooner after leaving its old one than its motion could. Moves that only pass because
 * the frames around them are far apart are `unjudged`.
 */
const pathProblems = (layer: 'tree' | 'list', label: string, start: Sample, end: Sample, path: Sample[]) => {
  const { pace, least } = MOTION[layer];
  const length = apart(start, end);
  const gap = (i: number) => (i > 0 ? path[i].ms - path[i - 1].ms : 0);
  const lagged = (i: number) => Math.max(gap(i), gap(i - 1));
  const problems: string[] = [];
  const unjudged: string[] = [];
  const name = `${layer} node ${label}, on both steps,`;
  if (length <= AT) {
    const strays = path.find((p) => apart(p, start) > STILL);
    if (strays) problems.push(`${name} stays at ${at(start)} but is at ${at(strays)} at ${strays.ms} ms`);
    return { problems, unjudged };
  }
  for (let i = 1; i < path.length; i++) {
    const share = apart(path[i], path[i - 1]) / length;
    const move = `${name} goes from ${at(path[i - 1])} at ${path[i - 1].ms} ms to ${at(path[i])} at ${path[i].ms} ms`;
    if (share > pace * lagged(i) + SLACK) {
      problems.push(`${move}: ${Math.round(share * 100)}% of its path, more than its motion covers in ${lagged(i)} ms (a jump)`);
      return { problems, unjudged };
    }
    if (share > pace * JUDGE_MS + SLACK) unjudged.push(`${move}, ${Math.round(share * 100)}% of its path`);
  }
  const leave = path.findIndex((p) => apart(p, start) > AT);
  const arrive = path.findIndex((p, i) => i >= leave && apart(p, end) <= AT);
  if (leave > 0 && arrive >= leave) {
    const took = path[arrive].ms - path[leave].ms;
    const allowance = gap(leave) + lagged(arrive);
    const move = `${name} leaves ${at(start)} by ${path[leave].ms} ms and reaches ${at(end)} by ${path[arrive].ms} ms`;
    if (took + allowance < least) problems.push(`${move}: sooner than its motion could (${least} ms), so it jumped`);
    else if (took < least / 2) unjudged.push(`${move}, with frames ${allowance} ms apart around it`);
  }
  return { problems, unjudged };
};

/**
 * What the frames between the settled `before` and `after` show, in words: `problems`, empty when nothing is wrong,
 * and `unjudged`, moves that only pass because the frames around them are far apart; play the step again to judge
 * them. Throws if the frames aren't in time order.
 */
export const frameProblems = (before: RawCanvas, frames: Frame[], after: RawCanvas) => {
  const backwards = frames.findIndex(({ ms }, i) => i > 0 && ms < frames[i - 1].ms);
  if (backwards !== -1) {
    throw new Error(`frames out of time order: frame ${backwards} at ${frames[backwards].ms} ms comes after one at ${frames[backwards - 1].ms} ms (${frames.map(({ ms }) => ms).join(', ')})`);
  }
  const problems: string[] = [];
  const unjudged: string[] = [];
  LAYERS.forEach((layer) => {
    const [was, will] = [labelsOnce(before[layer].nodes), labelsOnce(after[layer].nodes)];
    const known = new Set([...shown(before[layer].nodes), ...shown(after[layer].nodes)].map(({ label }) => label));
    for (const label of [...was].filter((each) => will.has(each))) {
      const node = (canvas: RawCanvas) =>
        canvas[layer].nodes.filter((each) => each.label === label).sort((a, b) => b.opacity - a.opacity)[0];
      const faded = frames.find(({ canvas }) => (node(canvas)?.opacity ?? 0) < WHOLE);
      if (faded) {
        problems.push(`${layer} node ${label}, on both steps, is at opacity ${node(faded.canvas)?.opacity ?? 0} at ${faded.ms} ms`);
        continue;
      }
      const path = frames.map(({ ms, canvas }) => ({ ...node(canvas)!, ms }));
      const found = pathProblems(layer, label, { ...node(before)!, ms: 0 }, { ...node(after)!, ms: 0 }, path);
      problems.push(...found.problems);
      unjudged.push(...found.unjudged);
    }
    for (const { ms, canvas } of frames) {
      const strangers = canvas[layer].nodes.filter(({ label, opacity }) => opacity > SEEN && !known.has(label));
      if (strangers.length) {
        problems.push(`${layer} node(s) ${strangers.map(({ label }) => label).join(', ')} show at ${ms} ms, but are on neither step`);
        break;
      }
    }
  });
  return { problems, unjudged };
};
