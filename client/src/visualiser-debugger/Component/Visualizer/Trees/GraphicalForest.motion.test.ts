// @vitest-environment jsdom
import '@/test/setup';
import { describe, expect, it } from 'vitest';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import {
  byTheRules,
  describeStep,
  difference,
  MAIN,
  newForest,
  nextFrame,
  onStage,
  opacityOf,
  step,
  textPlace,
  setUpForestStages,
  visibleOn,
} from './__tests__/forestPage';

// GraphicalForest while it moves (docs/structs-compiler.md, section 11,
// "Motion between steps", "Pointer names" and "How it's drawn"). The motions
// run on svg.js's own clock in jsdom, so these tests wait for a condition,
// never a fixed time.

setUpForestStages();

const canvas = () => document.querySelector(MAIN.canvas)!;

const circleAt = (x: number, y: number) =>
  [...canvas().querySelectorAll('circle')].find(
    (c) =>
      Math.abs(Number(c.getAttribute('cx')) - x) < 0.5 &&
      Math.abs(Number(c.getAttribute('cy')) - y) < 0.5
  );

/** The circle drawn for the node whose label is `label`: the one its label text sits on. */
const circleOf = (label: string) => {
  const text = [...canvas().querySelectorAll('text')].find(
    (t) => t.textContent === label && opacityOf(t) > 0
  );
  if (!text)
    throw new Error(
      `no visible text "${label}" on the canvas; visible: ${visibleOn(MAIN).join('; ')}`
    );
  const { x, y } = textPlace(text);
  const circle = circleAt(x, y);
  if (!circle) throw new Error(`no circle under the text "${label}" at ${x},${y}`);
  return { x: Number(circle.getAttribute('cx')), y: Number(circle.getAttribute('cy')) };
};

const visibleLines = () =>
  [...canvas().querySelectorAll('line')].filter((l) => !l.closest('defs') && opacityOf(l) > 0);

const ends = (line: Element) => ['x1', 'y1', 'x2', 'y2'].map((a) => Number(line.getAttribute(a)));

const shown = (
  forest: ReturnType<typeof newForest>,
  trees: Parameters<ReturnType<typeof newForest>['show']>[0]
) => onStage(MAIN, () => forest.show(trees));

const finished = (forest: ReturnType<typeof newForest>) => onStage(MAIN, () => forest.finish());

const APART = step(
  [
    ['A', '5', 0, 0],
    ['B', '3', 2, 0],
  ],
  '',
  {}
);
const JOINED = step(
  [
    ['B', '3', 0, 1],
    ['A', '5', 1, 0],
  ],
  'A↙B',
  {}
);

describe('a new edge', () => {
  it('starts from where its two ends are drawn, and moves with them', async () => {
    const forest = newForest(MAIN);
    shown(forest, APART);
    finished(forest);
    shown(forest, JOINED);
    let seen = '';
    await expect
      .poll(
        () => {
          const [line] = visibleLines();
          if (!line) return 'no visible line yet';
          const b = circleOf('3');
          seen = `line ${ends(line).map(Math.round).join(',')}, A at ${JSON.stringify(circleOf('5'))}, B at ${JSON.stringify(b)}`;
          return b.x < 228 - 5 && b.x > 100 + 5 ? 'mid-motion' : seen;
        },
        { interval: 5, timeout: 5000 }
      )
      .toBe('mid-motion');
    const [line] = visibleLines();
    const [x1, y1, x2, y2] = ends(line);
    const [a, b] = [circleOf('5'), circleOf('3')];
    const fromA = Math.round(Math.hypot(x1 - a.x, y1 - a.y));
    const toB = Math.round(Math.hypot(x2 - b.x, y2 - b.y));
    expect(
      { fromA: Math.abs(fromA - 26) <= 6, toB: Math.abs(toB - 33.5) <= 6 },
      `show(${describeStep(APART)}) then show(${describeStep(JOINED)}): while B moves from 228,0 to 100,75, the new edge A↙B fades in from where A and B are drawn. Caught mid-motion: ${seen}. Its start is ${fromA} from A’s centre (26 expected), its end ${toB} from B’s (33.5 expected), each within 6`
    ).toEqual({ fromA: true, toB: true });
  });
});

describe('a name', () => {
  it('moves to its new node when its variable does, without fading', async () => {
    const before = step(
      [
        ['B', '3', 0, 1],
        ['A', '5', 1, 0],
        ['C', '8', 2, 1],
      ],
      'A↙B A↘C',
      { B: ['n'] }
    );
    const after = step(
      [
        ['B', '3', 0, 1],
        ['A', '5', 1, 0],
        ['C', '8', 2, 1],
      ],
      'A↙B A↘C',
      { C: ['n'] }
    );
    const forest = newForest(MAIN);
    shown(forest, before);
    finished(forest);
    shown(forest, after);
    const names = () =>
      [...canvas().querySelectorAll('text')].filter(
        (t) => t.textContent === 'n' && opacityOf(t) > 0
      );
    let seen = '';
    await expect
      .poll(
        () => {
          const all = names();
          seen = all
            .map((t) => `${JSON.stringify(textPlace(t))} opacity ${opacityOf(t).toFixed(2)}`)
            .join('; ');
          return all.some((t) => textPlace(t).x > 100 + 5 && textPlace(t).x < 228 - 5)
            ? 'between'
            : seen;
        },
        { interval: 5, timeout: 5000 }
      )
      .toBe('between');
    expect(
      { count: names().length, opaque: names().every((t) => opacityOf(t) > 0.9) },
      `show(${describeStep(before)}) then show(${describeStep(after)}): caught between B (x 100) and C (x 228), the visible texts "n": ${seen}. One, fully opaque, moving rather than one fading out and another in`
    ).toEqual({ count: 1, opaque: true });
  });

  it('is 18 px, weight 600, in pointerLabelColor', () => {
    const trees = step([['A', '5', 0, 0]], '', { A: ['root'] });
    const forest = newForest(MAIN);
    shown(forest, trees);
    finished(forest);
    const name = [...canvas().querySelectorAll('text')].find((t) => t.textContent === 'root');
    expect(
      {
        size: name?.getAttribute('font-size')?.replace(/px$/, ''),
        weight: name?.getAttribute('font-weight'),
        fill: name?.getAttribute('fill')?.toUpperCase(),
      },
      `show(${describeStep(trees)}) and finish(), light theme: the name root’s font-size, font-weight and fill attributes`
    ).toEqual({ size: '18', weight: '600', fill: canvasThemes.light.pointerLabelColor });
  });
});

describe('what plays at once', () => {
  it('a changed value changes its label at once', () => {
    const before = step([['A', '5', 0, 0]]);
    const after = step([['A', '6', 0, 0]]);
    const forest = newForest(MAIN);
    shown(forest, before);
    finished(forest);
    shown(forest, after);
    const labels = [...canvas().querySelectorAll('text')]
      .filter((t) => opacityOf(t) > 0)
      .map((t) => t.textContent);
    expect(
      labels,
      `show(${describeStep(before)}), finish(), then show(${describeStep(after)}): the visible texts right after the second show`
    ).toEqual(['6']);
  });

  it('the same step again plays nothing', async () => {
    const trees = step(
      [
        ['B', '3', 0, 1],
        ['A', '5', 1, 0],
      ],
      'A↙B',
      { A: ['root'] }
    );
    const forest = newForest(MAIN);
    shown(forest, trees);
    finished(forest);
    const still = visibleOn(MAIN);
    shown(forest, trees);
    await nextFrame();
    await nextFrame();
    expect(
      difference(visibleOn(MAIN), still),
      `show(${describeStep(trees)}), finish(), then the same show again: what changed on the page over the next two frames`
    ).toEqual({ unexpected: [], missing: [] });
  });

  it('a second show during a running motion ends where the second step is', async () => {
    const first = step(
      [
        ['B', '3', 0, 1],
        ['A', '5', 1, 0],
        ['C', '8', 2, 1],
      ],
      'A↙B A↘C',
      { A: ['root'] }
    );
    const second = step(
      [
        ['C', '8', 0, 1],
        ['A', '5', 1, 0],
      ],
      'A↙C',
      { C: ['root'] }
    );
    const forest = newForest(MAIN);
    shown(forest, step([['A', '5', 0, 0]], '', { A: ['root'] }));
    finished(forest);
    shown(forest, first);
    await expect
      .poll(
        () =>
          [...canvas().querySelectorAll('circle')].some(
            (c) => opacityOf(c) > 0.05 && opacityOf(c) < 0.95
          ),
        {
          interval: 5,
          timeout: 5000,
        }
      )
      .toBe(true);
    shown(forest, second);
    finished(forest);
    expect(
      difference(visibleOn(MAIN), byTheRules(second)),
      `show(A alone), finish(), show(${describeStep(first)}), then while B and C fade in, show(${describeStep(second)}) and finish(): the page against the rules for the second step`
    ).toEqual({ unexpected: [], missing: [] });
  });
});

describe('redraw()', () => {
  it('draws the last step in the current theme with no motion', () => {
    const trees = step(
      [
        ['B', '3', 0, 1],
        ['A', '5', 1, 0],
      ],
      'A↙B',
      { A: ['root'] }
    );
    const forest = newForest(MAIN);
    shown(forest, trees);
    finished(forest);
    setCanvasTheme(canvasThemes.dark);
    onStage(MAIN, () => forest.redraw());
    expect(
      difference(visibleOn(MAIN), byTheRules(trees)),
      `show(${describeStep(trees)}) and finish() in the light theme, then the dark theme set and redraw(): right away, with no motion, the page against the rules in dark colours (node fill ${canvasThemes.dark.nodeFill}, ink ${canvasThemes.dark.ink}, names ${canvasThemes.dark.pointerLabelColor})`
    ).toEqual({ unexpected: [], missing: [] });
  });
});

describe('arrowheads', () => {
  it('survive when another <defs> later in the same <svg> is removed', () => {
    const trees = step(
      [
        ['B', '3', 0, 1],
        ['A', '5', 1, 0],
        ['C', '8', 2, 1],
      ],
      'A↙B A↘C'
    );
    const forest = newForest(MAIN);
    shown(forest, trees);
    finished(forest);
    document.getElementById(`${MAIN.container}-list-defs`)?.remove();
    const missing = visibleLines()
      .map((line) => line.getAttribute('marker-end') ?? '(no marker-end)')
      .filter((marker) => {
        const id = /url\(#([^)]+)\)/.exec(marker)?.[1];
        return !id || document.getElementById(id) === null;
      });
    expect(
      { lines: visibleLines().length, missing },
      `show(${describeStep(trees)}) and finish() in a <g> that starts with an empty <defs>, then a list pointer’s <defs> later in the <svg> removed: the visible edges, and the marker-end of each whose arrowhead is no longer in the document`
    ).toEqual({ lines: 2, missing: [] });
  });
});
