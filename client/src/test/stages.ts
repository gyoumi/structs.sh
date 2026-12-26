import { SVG } from '@svgdotjs/svg.js';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import { type CanvasTarget, namedCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';

// The jsdom stages the tree and list tests draw on, and the comparison of two
// drawings read from them (drawingOf in ./bstStage, listDrawingOf in
// ./listStage).

export const STAGE = namedCanvasTarget('stage');
/** Beside STAGE, for a drawing to compare it with. */
export const SECOND_STAGE = namedCanvasTarget('second-stage');

const bare = (selector: string) => selector.replace(/^#/, '');

/** Both stages, empty: a container with the drawing's svg, and the code's svg and container. */
export const freshStages = () => {
  document.body.innerHTML = [STAGE, SECOND_STAGE]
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

type Look = Record<string, string | number>;
/** One visible thing in a drawing, named so the two stages' can be paired, and how it looks. */
export type Seen = { name: string; look: Look };

/** Only what differs between two drawings, one line each, expected against actual. */
export const drawingDifferences = (want: Seen[], got: Seen[]): string[] => {
  const problems: string[] = [];
  const unmatched = [...got];
  want.forEach(({ name, look }) => {
    const index = unmatched.findIndex((seen) => seen.name === name);
    if (index === -1) {
      problems.push(`${name}: expected visible (${JSON.stringify(look)}), hidden or missing`);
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
    problems.push(`${name}: expected hidden, visible (${JSON.stringify(look)})`)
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

const without = (lines: string[], taken: string[]) => {
  const left = [...taken];
  return lines.filter((line) => {
    const at = left.indexOf(line);
    if (at !== -1) left.splice(at, 1);
    return at === -1;
  });
};

/**
 * What a page shows at rest that a new page on the same values (`want`)
 * doesn't, and the other way round. The order things were drawn in is left
 * out: it depends on which operations ran, and nothing overlaps at rest.
 */
export const unlikeNew = (want: Seen[], got: Seen[]): string[] => {
  const [wanted, shown] = [want, got].map((seen) =>
    seen.map(({ name, look }) => `${name.replace(/ #\d+/, '')} ${JSON.stringify(look)}`)
  );
  return [
    ...without(wanted, shown).map((line) => `should show ${line}`),
    ...without(shown, wanted).map((line) => `shouldn't show ${line}`),
  ];
};
