// @vitest-environment jsdom
import '@/test/setup';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withFrameClock } from '@/test/hashTableVisualiser';
import { stubSvgLayout } from '@/test/svgLayout';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  type CanvasTarget,
  namedCanvasTarget,
  withCanvasTarget,
} from '@/visualiser-src/common/canvasTarget';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import type { DrawnLists } from './drawLists';
import { GraphicalLists } from './GraphicalLists';

// GraphicalLists' pointer markers while variables move (docs/structs-compiler.md,
// section 18, the motion table's marker rows): a marker slides, solid, when its
// variable moves to another node, instead of fading out at one node and in at the
// other. Each case plays one step on fake frames and reads every
// g[data-pointer-marker="true"] after each frame: the node spot it sits under
// (its translate is (node.x - 25, node.y + 26)) and its opacity.

stubSvgLayout({ groups: true });

const MAIN = namedCanvasTarget('markers-main');
const FRESH = namedCanvasTarget('markers-fresh');

const stageHtml = (t: CanvasTarget) =>
  `<div id="${t.container}"><svg id="${t.container}-svg"><g id="${t.canvas.slice(1)}" transform="scale(2)"><defs></defs></g></svg></div>` +
  `<svg id="${t.code.slice(1)}"></svg><div id="${t.codeContainer}"></div>`;

const onStage = <T>(target: CanvasTarget, fn: () => T): T => withCanvasTarget(target, fn);

const FRAME_MS = 1000 / 60;
/** Far more frames than one 400 ms motion needs at any controller speed the page uses. */
const FRAMES = 150;

type Seen = { x: number; y: number; opacity: number };

type Spot = { x: number; y: number };

const round = (n: number, places = 1) => Math.round(n * 10 ** places) / 10 ** places;

const opacityOf = (el: Element | null): number => {
  if (el === null || el.tagName.toLowerCase() === 'svg') return 1;
  const own = el.getAttribute('opacity');
  return (own === null || own === '' ? 1 : Number(own)) * opacityOf(el.parentElement);
};

const translateOf = (el: Element) => {
  const transform = el.getAttribute('transform') ?? '';
  const matrix = /matrix\(([^)]+)\)/.exec(transform);
  if (matrix) {
    const parts = matrix[1].split(/[\s,]+/).map(Number);
    return { dx: parts[4] ?? 0, dy: parts[5] ?? 0 };
  }
  const translate = /translate\(\s*([^,\s)]+)(?:[\s,]+([^)]+))?\)/.exec(transform);
  if (translate) return { dx: Number(translate[1]), dy: Number(translate[2] ?? 0) };
  return { dx: 0, dy: 0 };
};

const bySpot = (a: Seen, b: Seen) => a.x - b.x || a.y - b.y || a.opacity - b.opacity;

/** Every pointer marker on the stage, hidden ones too, as the node spot it sits under. */
const markersOn = (target: CanvasTarget): Seen[] =>
  [...document.querySelector(target.canvas)!.querySelectorAll('g[data-pointer-marker="true"]')]
    .map((g) => {
      const { dx, dy } = translateOf(g);
      return { x: round(dx + 25), y: round(dy - 26), opacity: round(opacityOf(g), 3) };
    })
    .sort(bySpot);

const visible = (seen: Seen[]) => seen.filter(({ opacity }) => opacity > 0.001);
const describeSeen = (seen: Seen[]) =>
  seen.length === 0 ? 'none' : seen.map((m) => `(${m.x},${m.y}) opacity ${m.opacity}`).join(', ');
const isAt = (m: Seen, spot: Spot) => m.x === spot.x && m.y === spot.y;

/** Strictly between `from` and `to` on the line joining them (either axis may be still). */
const isStrictlyBetween = (m: Seen, from: Spot, to: Spot) => {
  const inside = (v: number, a: number, b: number) =>
    a === b ? v === a : v > Math.min(a, b) && v < Math.max(a, b);
  return inside(m.x, from.x, to.x) && inside(m.y, from.y, to.y);
};
const isOnSegment = (m: Seen, from: Spot, to: Spot) =>
  isAt(m, from) || isAt(m, to) || isStrictlyBetween(m, from, to);

const A: Spot = { x: 100, y: 25 };
const B: Spot = { x: 202, y: 25 };
const C: Spot = { x: 304, y: 25 };
const A_LOW: Spot = { x: 100, y: 207 };
const C_LOW: Spot = { x: 304, y: 207 };

const node = (key: string, label: string, spot: Spot) => ({ key, label, ...spot });

/** Two unlinked nodes 0x1 at `first` and 0x2 at `second`, with the variables given. */
const twoNodes = (names: DrawnLists['names'], first: Spot = A, second: Spot = C): DrawnLists => ({
  nodes: [node('0x1', '1', first), node('0x2', '2', second)],
  arrows: [],
  names,
});

type Played = { frames: Seen[][]; finished: Seen[]; redrawn: Seen[]; fresh: Seen[] };

/**
 * Shows `before`, finishes it, shows `after`, and reads the markers after each fake frame;
 * then finish(), then redraw(), next to a fresh GraphicalLists that showed only `after`.
 */
const play = (before: DrawnLists, after: DrawnLists): Played => {
  document.body.innerHTML = stageHtml(MAIN) + stageHtml(FRESH);
  let played: Played = { frames: [], finished: [], redrawn: [], fresh: [] };
  withFrameClock(() => {
    const lists = onStage(MAIN, () => new GraphicalLists());
    onStage(MAIN, () => {
      lists.show(before);
      lists.finish();
      lists.show(after);
    });
    const frames = Array.from({ length: FRAMES }, () => {
      vi.advanceTimersByTime(FRAME_MS);
      return markersOn(MAIN);
    });
    onStage(MAIN, () => lists.finish());
    const finished = markersOn(MAIN);
    onStage(MAIN, () => lists.redraw());
    const redrawn = markersOn(MAIN);
    const fresh = onStage(FRESH, () => {
      const other = new GraphicalLists();
      other.show(after);
      other.finish();
      return markersOn(FRESH);
    });
    played = { frames, finished, redrawn, fresh };
  });
  return played;
};

/** Each frame that `ok` rejects, with what was drawn then. */
const badFrames = (frames: Seen[][], ok: (shown: Seen[]) => boolean) =>
  frames.flatMap((seen, i) =>
    ok(visible(seen))
      ? []
      : [`frame ${i + 1} (${round((i + 1) * FRAME_MS, 0)} ms): ${describeSeen(visible(seen))}`]
  );

const someFrame = (frames: Seen[][], ok: (m: Seen) => boolean) =>
  frames.some((seen) => visible(seen).some(ok));

beforeEach(() => {
  document.body.innerHTML = stageHtml(MAIN) + stageHtml(FRESH);
  setCanvasTheme(canvasThemes.light);
});

afterEach(() => {
  setCanvasTheme();
});

describe('GraphicalLists: markers slide with their variables (section 18)', () => {
  it('slides the only marker, solid, when curr moves from A to C, which had none', () => {
    const before = twoNodes([{ key: '0x1', names: ['curr'] }]);
    const after = twoNodes([{ key: '0x2', names: ['curr'] }]);
    const { frames, finished } = play(before, after);
    const context =
      'curr moves from node A (100,25), its only name, to node C (304,25) with no marker';

    expect(
      badFrames(frames, (shown) => shown.length === 1 && shown[0].opacity === 1),
      `${context}: every frame shows exactly one marker, at opacity 1 (no fade out at A and in at C)`
    ).toEqual([]);
    expect(
      someFrame(frames, (m) => m.opacity === 1 && isStrictlyBetween(m, A, C)),
      `${context}: some frame mid-motion shows the marker strictly between A and C; frames seen: ${frames.map((f) => describeSeen(visible(f))).join(' | ')}`
    ).toBe(true);
    expect(
      finished,
      `${context}: after finish(), exactly one marker element is left, under C, opacity 1`
    ).toEqual([{ ...C, opacity: 1 }]);
  });

  it('keeps A’s marker still and slides a second, solid one to C when A keeps another name', () => {
    const before = twoNodes([{ key: '0x1', names: ['head', 'curr'] }]);
    const after = twoNodes([
      { key: '0x1', names: ['head'] },
      { key: '0x2', names: ['curr'] },
    ]);
    const { frames, finished } = play(before, after);
    const context = 'head and curr on A (100,25), then curr moves to C (304,25) with no marker';

    expect(
      badFrames(
        frames,
        (shown) =>
          shown.length === 2 &&
          shown.every((m) => m.opacity === 1) &&
          shown.some((m) => isAt(m, A)) &&
          shown.every((m) => isOnSegment(m, A, C))
      ),
      `${context}: every frame shows two markers at opacity 1, one still under A and one on the way from A to C`
    ).toEqual([]);
    expect(
      someFrame(frames, (m) => isStrictlyBetween(m, A, C)),
      `${context}: some frame mid-motion shows the second marker strictly between A and C; frames seen: ${frames.map((f) => describeSeen(visible(f))).join(' | ')}`
    ).toBe(true);
    expect(
      finished,
      `${context}: after finish(), exactly two marker elements, under A and under C, opacity 1`
    ).toEqual([
      { ...A, opacity: 1 },
      { ...C, opacity: 1 },
    ]);
  });

  it('slides A’s marker, solid, onto C’s when A’s only name moves to C, and leaves one', () => {
    const before = twoNodes([
      { key: '0x1', names: ['curr'] },
      { key: '0x2', names: ['head'] },
    ]);
    const after = twoNodes([{ key: '0x2', names: ['head', 'curr'] }]);
    const { frames, finished } = play(before, after);
    const context =
      'curr, A (100,25)’s only name, moves to C (304,25), which has head and a marker';

    expect(
      badFrames(
        frames,
        (shown) =>
          shown.length === 2 &&
          shown.every((m) => m.opacity === 1) &&
          shown.some((m) => isAt(m, C)) &&
          shown.every((m) => isOnSegment(m, A, C))
      ),
      `${context}: every frame shows C’s marker still at opacity 1 and A’s at opacity 1 on the way from A to C`
    ).toEqual([]);
    expect(
      someFrame(frames, (m) => isStrictlyBetween(m, A, C)),
      `${context}: some frame mid-motion shows A’s marker strictly between A and C; frames seen: ${frames.map((f) => describeSeen(visible(f))).join(' | ')}`
    ).toBe(true);
    expect(
      finished,
      `${context}: after finish(), exactly one marker element is left, under C, opacity 1`
    ).toEqual([{ ...C, opacity: 1 }]);
  });

  it('fades a marker in for a new variable and out for a node whose only name is gone', () => {
    const before = twoNodes([{ key: '0x1', names: ['p'] }]);
    const after = twoNodes([{ key: '0x2', names: ['q'] }]);
    const { frames, finished } = play(before, after);
    const context =
      'p on A (100,25) is gone from the drawing and q, never drawn before, is new on C (304,25)';
    const fading = (spot: Spot) => (m: Seen) => isAt(m, spot) && m.opacity > 0 && m.opacity < 1;

    expect(
      { fadesOutAtA: someFrame(frames, fading(A)), fadesInAtC: someFrame(frames, fading(C)) },
      `${context}: some frames show A’s marker part-way faded out and C’s part-way faded in; frames seen: ${frames.map((f) => describeSeen(visible(f))).join(' | ')}`
    ).toEqual({ fadesOutAtA: true, fadesInAtC: true });
    expect(
      badFrames(frames, (shown) => shown.every((m) => isAt(m, A) || isAt(m, C))),
      `${context}: no marker slides; every visible marker is under A or C`
    ).toEqual([]);
    expect(
      finished,
      `${context}: after finish(), A’s marker element is gone and only C’s is left, opacity 1`
    ).toEqual([{ ...C, opacity: 1 }]);
  });

  it('keeps the marker still and solid when the name on a node changes from n to next', () => {
    const before = twoNodes([{ key: '0x1', names: ['n'] }]);
    const after = twoNodes([{ key: '0x1', names: ['next'] }]);
    const { frames, finished } = play(before, after);
    const context = 'node A (100,25) pointed at by n, then by next instead, nothing moves';

    expect(
      badFrames(
        frames,
        (shown) => shown.length === 1 && isAt(shown[0], A) && shown[0].opacity === 1
      ),
      `${context}: every frame shows exactly one marker, under A, opacity 1`
    ).toEqual([]);
    expect(finished, `${context}: after finish(), one marker element under A, opacity 1`).toEqual([
      { ...A, opacity: 1 },
    ]);
  });

  it('slides the marker from where it was drawn to the new spot of the node it moves to', () => {
    const before = twoNodes([{ key: '0x1', names: ['curr'] }], A, B);
    const after = twoNodes([{ key: '0x2', names: ['curr'] }], A_LOW, C_LOW);
    const { frames, finished } = play(before, after);
    const context =
      'curr moves from 0x1 to 0x2 while 0x1 moves (100,25)→(100,207) and 0x2 moves (202,25)→(304,207)';

    expect(
      badFrames(frames, (shown) => shown.length === 1 && shown[0].opacity === 1),
      `${context}: every frame shows exactly one marker, at opacity 1`
    ).toEqual([]);
    expect(
      describeSeen(visible(frames[0])),
      `${context}: the first frame shows the marker where it was drawn before, under (100,25)`
    ).toBe(describeSeen([{ ...A, opacity: 1 }]));
    expect(
      someFrame(frames, (m) => isStrictlyBetween(m, A, C_LOW)),
      `${context}: some frame mid-motion shows the marker strictly between (100,25) and (304,207); frames seen: ${frames.map((f) => describeSeen(visible(f))).join(' | ')}`
    ).toBe(true);
    expect(
      finished,
      `${context}: after finish(), exactly one marker element, under 0x2’s new spot (304,207), opacity 1`
    ).toEqual([{ ...C_LOW, opacity: 1 }]);
  });

  it('keeps a solid marker on both nodes when two variables swap nodes', () => {
    const before = twoNodes([
      { key: '0x1', names: ['head'] },
      { key: '0x2', names: ['curr'] },
    ]);
    const after = twoNodes([
      { key: '0x1', names: ['curr'] },
      { key: '0x2', names: ['head'] },
    ]);
    const { frames, finished } = play(before, after);
    const context = 'head on A (100,25) and curr on C (304,25) swap nodes';
    const solidAt = (shown: Seen[], spot: Spot) =>
      shown.some((m) => isAt(m, spot) && m.opacity === 1);

    expect(
      badFrames(frames, (shown) => solidAt(shown, A) && solidAt(shown, C)),
      `${context}: every frame shows a marker at opacity 1 under A and under C`
    ).toEqual([]);
    expect(
      finished,
      `${context}: after finish(), exactly two marker elements, under A and C, opacity 1`
    ).toEqual([
      { ...A, opacity: 1 },
      { ...C, opacity: 1 },
    ]);
  });
});

describe('GraphicalLists: redraw() after marker motions matches a fresh drawing', () => {
  const CASES: [string, DrawnLists, DrawnLists][] = [
    [
      'curr moves A→C (no marker)',
      twoNodes([{ key: '0x1', names: ['curr'] }]),
      twoNodes([{ key: '0x2', names: ['curr'] }]),
    ],
    [
      'curr leaves head on A for C',
      twoNodes([{ key: '0x1', names: ['head', 'curr'] }]),
      twoNodes([
        { key: '0x1', names: ['head'] },
        { key: '0x2', names: ['curr'] },
      ]),
    ],
    [
      'curr moves onto C’s marker',
      twoNodes([
        { key: '0x1', names: ['curr'] },
        { key: '0x2', names: ['head'] },
      ]),
      twoNodes([{ key: '0x2', names: ['head', 'curr'] }]),
    ],
    [
      'p gone, q new',
      twoNodes([{ key: '0x1', names: ['p'] }]),
      twoNodes([{ key: '0x2', names: ['q'] }]),
    ],
    [
      'n renamed next',
      twoNodes([{ key: '0x1', names: ['n'] }]),
      twoNodes([{ key: '0x1', names: ['next'] }]),
    ],
    [
      'curr moves while nodes move',
      twoNodes([{ key: '0x1', names: ['curr'] }], A, B),
      twoNodes([{ key: '0x2', names: ['curr'] }], A_LOW, C_LOW),
    ],
    [
      'head and curr swap',
      twoNodes([
        { key: '0x1', names: ['head'] },
        { key: '0x2', names: ['curr'] },
      ]),
      twoNodes([
        { key: '0x1', names: ['curr'] },
        { key: '0x2', names: ['head'] },
      ]),
    ],
  ];

  it('draws the same markers after finish() and after redraw() as a fresh GraphicalLists', () => {
    const problems = CASES.flatMap(([what, before, after]) => {
      const { finished, redrawn, fresh } = play(before, after);
      const want = describeSeen(fresh);
      return [
        ...(describeSeen(finished) === want
          ? []
          : [`${what}: after finish() ${describeSeen(finished)}, fresh ${want}`]),
        ...(describeSeen(redrawn) === want
          ? []
          : [`${what}: after redraw() ${describeSeen(redrawn)}, fresh ${want}`]),
      ];
    });
    expect(
      problems,
      'each marker case played then finished, then redrawn: every marker element (hidden ones too) matches a fresh GraphicalLists that showed only the last step'
    ).toEqual([]);
  });

  it('redraw() in the middle of a marker motion draws the same markers as a fresh GraphicalLists', () => {
    const problems = CASES.flatMap(([what, before, after]) => {
      let mid: Seen[] = [];
      let fresh: Seen[] = [];
      document.body.innerHTML = stageHtml(MAIN) + stageHtml(FRESH);
      withFrameClock(() => {
        const lists = onStage(MAIN, () => new GraphicalLists());
        onStage(MAIN, () => {
          lists.show(before);
          lists.finish();
          lists.show(after);
        });
        vi.advanceTimersByTime(20 * FRAME_MS);
        onStage(MAIN, () => lists.redraw());
        mid = markersOn(MAIN);
        fresh = onStage(FRESH, () => {
          const other = new GraphicalLists();
          other.show(after);
          other.finish();
          return markersOn(FRESH);
        });
      });
      return describeSeen(mid) === describeSeen(fresh)
        ? []
        : [`${what}: redraw() 20 frames in ${describeSeen(mid)}, fresh ${describeSeen(fresh)}`];
    });
    expect(
      problems,
      'each marker case redrawn 20 frames (~333 ms) into its motion: every marker element (hidden ones too) matches a fresh GraphicalLists that showed only the last step'
    ).toEqual([]);
  });
});
