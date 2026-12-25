import { SVG } from '@svgdotjs/svg.js';
import { expect } from 'vitest';
import BSTStepAnimationProducer from '@/visualiser-src/binary-search-tree-visualiser/animation-producer/BSTStepAnimationProducer';
import { type BstStep, bstSteps } from '@/visualiser-src/binary-search-tree-visualiser/c/bstSteps';
import type GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import {
  type CanvasTarget,
  namedCanvasTarget,
  withCanvasTarget,
} from '@/visualiser-src/common/canvasTarget';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import type { Session } from '@/Services/debugger/wasm/session';
import { FUNCTIONS } from '@/Services/compiler/__tests__/pageRecordings';
import {
  describeRun,
  describeSteps,
  operationOf,
  treeOf,
  written,
} from '@/Services/compiler/__tests__/treeStepsTestKit';
import HandWrittenBST from './handWrittenBst/HandWrittenBST';

// Today's BST page and BSTStepAnimationProducer, side by side in one jsdom
// document (step 2b, "Playing the steps" in docs/structs-compiler.md). The
// page, the hand-written BST in ./handWrittenBst, draws into PAGE, the compiled producer into COMPILED, each from the
// same data, and both are played through a paused VisualiserController and
// compared at the same times.

export const PAGE = namedCanvasTarget('page');
export const COMPILED = namedCanvasTarget('compiled');

/** For tests that compare long animations: every 20 ms of one is seconds of work, more on CI. */
export const COMPARISON_TIMEOUT = 60_000;

/** VisualiserController starts each step's runners 25 ms after the step starts. */
const LEAD = 25;

export type Op = { command: string; args: number[] };

export const describeOp = ({ command, args }: Op) => `${command}(${args.join(', ')})`;

const bare = (selector: string) => selector.replace(/^#/, '');

/** Both stages, empty: a container with the drawing's svg, and the code's svg and container. */
export const freshStages = () => {
  document.body.innerHTML = [PAGE, COMPILED]
    .map(
      (t) =>
        `<div id="${t.container}"><svg id="${bare(t.canvas)}"></svg></div><svg id="${bare(t.code)}"></svg><div id="${t.codeContainer}"></div>`
    )
    .join('');
};

/**
 * Loading a tree fades it in on the elements' own svg.js timelines, which the
 * page plays by itself before anyone runs an operation. Finishes them.
 */
export const settleLoad = (target: CanvasTarget) => {
  document
    .querySelector(target.canvas)!
    .querySelectorAll('*')
    .forEach((el) => SVG(el).timeline().finish());
};

/** A HandWrittenBST on `target`, loaded with `data` as the page loads it, at rest. */
export const loadedTree = (target: CanvasTarget, data: number[]) => {
  const bst = withCanvasTarget(target, () => {
    const tree = new HandWrittenBST();
    tree.load([...data]);
    return tree;
  });
  settleLoad(target);
  return bst;
};

export const PAGE_OPERATIONS: Record<
  string,
  (bst: HandWrittenBST, args: number[]) => AnimationProducer
> = {
  insert: (bst, [value]) => bst.insert(value),
  delete: (bst, [value]) => bst.delete(value),
  rotateLeft: (bst, [value]) => bst.rotateLeft(value),
  rotateRight: (bst, [value]) => bst.rotateRight(value),
  inorderTraversal: (bst) => bst.inorderTraversal(),
  preorderTraversal: (bst) => bst.preorderTraversal(),
  postorderTraversal: (bst) => bst.postorderTraversal(),
};

/** Runs `op` on today's page: HandWrittenBST's own method, drawing on PAGE. */
export const onPage = (bst: HandWrittenBST, op: Op) =>
  withCanvasTarget(PAGE, () => PAGE_OPERATIONS[op.command](bst, op.args));

/** Runs `op` on bst.c in `session` and gives bstSteps' steps for it, and the code to show. */
export const compiledSteps = (session: Session, op: Op) => {
  const name = FUNCTIONS[op.command];
  const operation = operationOf(session, name);
  const run = session.call(name, ...op.args);
  const steps = bstSteps(run, operation, treeOf(session));
  return { steps, code: operation.code, run };
};

export type Played = { steps: BstStep[]; run: ReturnType<Session['call']> };

/** Describes what a compiled producer was given, for failure messages. */
export const describeInput = (played: Played[]) =>
  played
    .map(
      ({ steps, run }, i) =>
        `play() call ${i + 1}, bstSteps' steps (line | nodes | edges):\n${describeSteps(steps.map(written))}\n  from the run ${describeRun(run).slice(0, 400)}`
    )
    .join('\n');

/** A new producer on `target` (COMPILED unless given) for `tree`, showing `code`. */
export const compiledProducer = (
  tree: { root: GraphicalBSTNode | null },
  code: string,
  target: CanvasTarget = COMPILED
) =>
  withCanvasTarget(target, () => {
    const producer = new BSTStepAnimationProducer(tree);
    producer.renderCode(code);
    return producer;
  });

/** Calls `producer.play(steps)` with `target` (COMPILED unless given) as the stage. */
export const playOn = (
  producer: BSTStepAnimationProducer,
  steps: BstStep[],
  target: CanvasTarget = COMPILED
) => withCanvasTarget(target, () => producer.play(steps));

type Look = Record<string, string | number>;
/** One visible thing in a drawing, named so the two stages' can be paired, and how it looks. */
export type Seen = { name: string; look: Look };

const round = (value: number) => Math.round(value * 1000) / 1000;
const num = (el: Element, attr: string) => round(Number(el.getAttribute(attr) ?? NaN));
const opacityOf = (el: Element) => {
  const value = el.getAttribute('opacity');
  return value === null ? 1 : round(Number(value));
};
const paintOf = (el: Element, attr: string) => (el.getAttribute(attr) ?? 'none').toLowerCase();

const markerOf = (line: Element) => {
  const ref = /url\("?#([^")]+)"?\)/.exec(line.getAttribute('marker-end') ?? '');
  return ref ? document.getElementById(ref[1]) : null;
};

/**
 * Everything visible in a stage's drawing, in drawing order. Each tree node
 * draws, in the order GenericGraphicalTreeNode creates them, its left edge,
 * right edge, circle and label; an edge's arrowhead is drawn with it.
 */
export const drawingOf = (target: CanvasTarget): Seen[] => {
  const shapes = [...document.querySelector(target.canvas)!.children].filter(
    (el) => el.tagName.toLowerCase() !== 'defs'
  );
  const tags = shapes.map((el) => el.tagName.toLowerCase()).join(' ');
  if (!/^((line line circle text) ?)*$/.test(tags)) {
    throw new Error(
      `${target.canvas} doesn't hold tree nodes (line line circle text, repeated): ${tags}`
    );
  }
  return Array.from({ length: shapes.length / 4 }, (_, i) => {
    const [left, right, circle, label] = shapes.slice(4 * i, 4 * i + 4);
    const value = label.textContent;
    const edge = (side: string, line: Element): Seen[] => {
      if (opacityOf(line) <= 0) return [];
      const seen: Seen[] = [
        {
          name: `${value}'s ${side} edge`,
          look: {
            from: `${num(line, 'x1')},${num(line, 'y1')}`,
            to: `${num(line, 'x2')},${num(line, 'y2')}`,
            stroke: paintOf(line, 'stroke'),
            opacity: opacityOf(line),
          },
        },
      ];
      const marker = markerOf(line);
      if (marker && opacityOf(marker) > 0) {
        seen.push({
          name: `${value}'s ${side} arrowhead`,
          look: { fill: paintOf(marker, 'fill'), opacity: opacityOf(marker) },
        });
      }
      return seen;
    };
    const node: Seen[] = [];
    if (opacityOf(circle) > 0) {
      node.push({
        name: `circle ${value}`,
        look: {
          cx: num(circle, 'cx'),
          cy: num(circle, 'cy'),
          r: num(circle, 'r'),
          fill: paintOf(circle, 'fill'),
          stroke: paintOf(circle, 'stroke'),
          opacity: opacityOf(circle),
        },
      });
    }
    if (opacityOf(label) > 0) {
      node.push({
        name: `label ${value}`,
        look: {
          x: num(label, 'x'),
          y: num(label, 'y'),
          fill: paintOf(label, 'fill'),
          opacity: opacityOf(label),
        },
      });
    }
    return [...edge('left', left), ...edge('right', right), ...node];
  }).flat();
};

/** Only what differs between two drawings, one line each, expected against actual. */
export const drawingDifferences = (want: Seen[], got: Seen[]): string[] => {
  const problems: string[] = [];
  const unmatched = [...got];
  want.forEach(({ name, look }) => {
    const index = unmatched.findIndex((seen) => seen.name === name);
    if (index === -1) {
      problems.push(`${name}: visible on the page (${JSON.stringify(look)}), hidden or missing`);
      return;
    }
    const [{ look: actual }] = unmatched.splice(index, 1);
    Object.keys(look).forEach((key) => {
      if (look[key] !== actual[key]) {
        problems.push(`${name}: ${key} expected ${look[key]}, actual ${actual[key]}`);
      }
    });
  });
  unmatched.forEach(({ name, look }) =>
    problems.push(`${name}: hidden on the page, visible (${JSON.stringify(look)})`)
  );
  const order = (seen: Seen[]) => seen.map((s) => s.name).join(', ');
  if (problems.length === 0 && order(want) !== order(got)) {
    problems.push(`drawing order (stacking):\n  expected ${order(want)}\n  actual   ${order(got)}`);
  }
  return problems;
};

export const pausedController = (producer: AnimationProducer) => {
  const controller = new VisualiserController();
  controller.constructTimeline(producer, () => {});
  controller.pause();
  controller.seekTime(0);
  return controller;
};

/** Where each phase (one RunnerInfo) of a producer starts animating and ends, in timeline time. */
const phasesOf = (producer: AnimationProducer) => {
  let time = 0;
  return producer.allRunners
    .filter((info) => info.runners.length > 0)
    .map((info) => {
      const start = time;
      time += LEAD + Math.max(...info.runners.map((r) => r.duration()));
      return { start, animates: start + LEAD, end: time, line: info.line };
    });
};

const uniqueSorted = (times: number[], duration: number) =>
  [...new Set(times.map((t) => Math.max(0, Math.min(duration, t))))].sort((a, b) => a - b);

export type CompareOptions = {
  /** Also compare countersAt, as an insert keeps it. */
  counted: boolean;
  /** Samples between phase boundaries are this far apart. */
  every?: number;
  /** Reads everything visible on a stage: the tree's drawingOf unless given. */
  drawing?: (target: CanvasTarget) => Seen[];
  /** Also compare the part of the drawing each step works on (the track's focusAt). */
  focused?: boolean;
};

/** A paused controller on its timeline's start, and the producer it was built from if known. */
export type Timed = { controller: VisualiserController; producer?: AnimationProducer };

/**
 * compareTimelines for controllers already built, as one that ran
 * `doOperation`: the page's on PAGE against the compiled one on COMPILED,
 * each paused at 0. Without the compiled producer, the samples come from the
 * page's phases only.
 */
export const compareControllers = (
  label: string,
  input: string,
  { controller: page, producer: pageProducer }: Required<Timed>,
  { controller: compiled, producer }: Timed,
  { counted, every = 20, drawing = drawingOf, focused = false }: CompareOptions
) => {
  const pagePhases = phasesOf(pageProducer);
  const compiledPhases = producer ? phasesOf(producer) : [];
  const describePhases = (phases: ReturnType<typeof phasesOf>) =>
    producer === undefined && phases === compiledPhases
      ? '(not known: run through doOperation)'
      : phases.map((p) => `${p.animates}-${p.end} line ${p.line}`).join(', ') || '(none)';
  const header = `${label}\nInput to the producer:\n${input}`;

  expect(
    { stepTimes: compiled.stepTimes, duration: compiled.duration },
    `${header}\nstepTimes ("Next step" stops) and duration. Phases, as animation start-end ms and line:\n  page:     ${describePhases(pagePhases)}\n  compiled: ${describePhases(compiledPhases)}`
  ).toEqual({ stepTimes: page.stepTimes, duration: page.duration });

  const { stepTimes, duration } = page;
  const where = (time: number) => {
    const step = stepTimes.findIndex((end) => time <= end);
    const phase = pagePhases.findIndex((p) => time < p.end);
    const stepText =
      step === -1
        ? 'after the last step'
        : `step ${step + 1} of ${stepTimes.length} (${step === 0 ? 0 : stepTimes[step - 1]}-${stepTimes[step]} ms)`;
    const phaseText =
      phase === -1
        ? ''
        : `, page phase ${phase + 1} (animating ${pagePhases[phase].animates}-${pagePhases[phase].end} ms, line ${pagePhases[phase].line})`;
    return `${stepText}${phaseText}`;
  };

  const read = (controller: VisualiserController, target: CanvasTarget, time: number) => ({
    line: controller.currentLine,
    drawing: drawing(target),
    bounds: JSON.stringify(controller.boundsAt(time)),
    ...(counted ? { counters: JSON.stringify(controller.countersAt(time)) } : {}),
    ...(focused ? { focus: JSON.stringify(controller.track.focusAt(time)) } : {}),
  });

  const failures: string[] = [];
  const check = (time: number, direction: string) => {
    if (failures.length >= 3) return;
    page.seekTime(time);
    compiled.seekTime(time);
    const want = read(page, PAGE, time);
    const got = read(compiled, COMPILED, time);
    const problems = drawingDifferences(want.drawing, got.drawing);
    if (want.line !== got.line) {
      problems.unshift(`highlighted line: expected ${want.line}, actual ${got.line}`);
    }
    if (want.counters !== got.counters) {
      problems.unshift(`countersAt: expected ${want.counters}, actual ${got.counters}`);
    }
    if (want.focus !== got.focus) {
      problems.unshift(`focusAt: expected ${want.focus}, actual ${got.focus}`);
    }
    if (want.bounds !== got.bounds) {
      problems.unshift(`boundsAt: expected ${want.bounds}, actual ${got.bounds}`);
    }
    if (problems.length > 0) {
      failures.push(
        `At ${time} ms (seeking ${direction}), ${where(time)}:\n  ${problems.join('\n  ')}`
      );
    }
  };

  const boundaries = [...pagePhases, ...compiledPhases].flatMap((p) => [
    p.start,
    p.animates - 1,
    p.animates,
    p.animates + 1,
    p.end - 1,
    p.end,
    p.end + 1,
  ]);
  const forwards = uniqueSorted(
    [
      ...boundaries,
      ...stepTimes.flatMap((t) => [t - 1, t, t + 1]),
      ...Array.from({ length: Math.floor(duration / every) + 1 }, (_, i) => i * every),
      duration,
    ],
    duration
  );
  forwards.forEach((time) => check(time, 'forwards'));
  const backwards = uniqueSorted(
    [0, ...pagePhases.flatMap((p) => [p.animates + 1, (p.animates + p.end) / 2, p.end])],
    duration
  ).reverse();
  backwards.forEach((time) => check(time, 'backwards'));
  check(duration, 'forwards again, to the end');

  expect(failures, `${header}\nThe drawings differ:\n${failures.join('\n')}`).toEqual([]);

  page.finish();
  compiled.finish();
};

/**
 * Plays both producers through a paused VisualiserController each and
 * compares them: stepTimes and duration, then at every sampled time the
 * highlighted line, everything visible, and for inserts the counters and
 * bounds. Seeks forwards through the samples, then backwards through the
 * phase boundaries, then finishes both, as the page does before its next
 * operation.
 */
export const compareTimelines = (
  label: string,
  input: string,
  pageProducer: AnimationProducer,
  producer: AnimationProducer,
  options: CompareOptions
) =>
  compareControllers(
    label,
    input,
    { controller: pausedController(pageProducer), producer: pageProducer },
    { controller: pausedController(producer), producer },
    options
  );

type Shape = { value: number; x: number; y: number; left: number | null; right: number | null };

const shapeOf = (root: GraphicalBSTNode | null): Shape[] => {
  if (root === null) return [];
  const left = root.left as GraphicalBSTNode | null;
  const right = root.right as GraphicalBSTNode | null;
  return [
    {
      value: root.value,
      x: root.x,
      y: root.y,
      left: left?.value ?? null,
      right: right?.value ?? null,
    },
    ...shapeOf(left),
    ...shapeOf(right),
  ];
};

/** The compiled tree's root, afterwards: values, links and x/y, against HandWrittenBST's root. */
export const compareTrees = (
  label: string,
  pageRoot: GraphicalBSTNode | null,
  compiledRoot: GraphicalBSTNode | null,
  compiledRootIs = 'tree.root once play() returns'
) => {
  expect(
    shapeOf(compiledRoot),
    `${label}: ${compiledRootIs}, each node in preorder as value, x, y and its children's values, against HandWrittenBST's root`
  ).toEqual(shapeOf(pageRoot));
};
