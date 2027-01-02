// @vitest-environment jsdom
import '@/test/setup';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stubSvgLayout } from '@/test/svgLayout';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  type CanvasTarget,
  namedCanvasTarget,
  withCanvasTarget,
} from '@/visualiser-src/common/canvasTarget';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { listNodeFontSize } from '@/visualiser-src/linked-list-visualiser/util/util';
import type { DrawnLists } from './drawLists';
import { GraphicalLists } from './GraphicalLists';
import { arrowBack, type Curve, joiningArrow, straightArrow } from './listArrows';

// GraphicalLists (docs/structs-compiler.md, section 18): node lifecycle,
// cubic arrow morphs and shifted start curves, pointer markers, variable names,
// theme redraws, and stepping forward/back/jumping equality with redraw().

stubSvgLayout({ groups: true });

const MAIN = namedCanvasTarget('lists-main');
const REDRAWN = namedCanvasTarget('lists-redrawn');

const stageHtml = (t: CanvasTarget) =>
  `<div id="${t.container}"><svg id="${t.container}-svg"><g id="${t.canvas.slice(1)}" transform="scale(2)"><defs></defs></g></svg></div>` +
  `<svg id="${t.code.slice(1)}"></svg><div id="${t.codeContainer}"></div>`;

const onStage = <T>(target: CanvasTarget, fn: () => T): T => withCanvasTarget(target, fn);
const newLists = (target: CanvasTarget) => onStage(target, () => new GraphicalLists());
const canvasOf = (target: CanvasTarget) => document.querySelector(target.canvas)!;

const round = (n: number) => Math.round(n * 10) / 10;
const colour = (value: string | null) => (value ?? 'none').toUpperCase();
const parseNumbers = (d: string | null) =>
  (d ?? '').match(/-?\d*\.?\d+(?:e-?\d+)?/gi)?.map(Number) ?? [];

const opacityOf = (el: Element) => {
  let opacity = 1;
  for (
    let at: Element | null = el;
    at && at.tagName.toLowerCase() !== 'svg';
    at = at.parentElement
  ) {
    const own = at.getAttribute('opacity') ?? (at as HTMLElement).style?.opacity;
    if (own !== null && own !== undefined && own !== '') opacity *= Number(own);
  }
  return opacity;
};

const translateOf = (el: Element) => {
  const transform = el.getAttribute('transform') ?? '';
  const translate = /translate\(\s*([^,\s)]+)(?:[\s,]+([^)]+))?\)/.exec(transform);
  if (translate) return { dx: Number(translate[1]), dy: Number(translate[2] ?? 0) };
  const matrix = /matrix\(([^)]+)\)/.exec(transform);
  if (matrix) {
    const parts = matrix[1].split(/[\s,]+/).map(Number);
    if (parts.length === 6) return { dx: parts[4], dy: parts[5] };
  }
  return { dx: 0, dy: 0 };
};

const markerBox = (group: Element) => {
  const nums = parseNumbers(group.querySelector('path')?.getAttribute('d') ?? '');
  const xs = nums.filter((_, i) => i % 2 === 0);
  const ys = nums.filter((_, i) => i % 2 === 1);
  const { dx, dy } = translateOf(group);
  return {
    cx: round((Math.min(...xs) + Math.max(...xs)) / 2 + dx),
    top: round(Math.min(...ys) + dy),
  };
};

const markerFill = (path: Element) => {
  const id = /url\(#([^)]+)\)/.exec(path.getAttribute('marker-end') ?? '')?.[1];
  if (!id) return 'no arrowhead';
  const marker = document.getElementById(id);
  return marker ? `arrowhead ${colour(marker.getAttribute('fill'))}` : `arrowhead #${id} missing`;
};

const visibleOn = (target: CanvasTarget): string[] => {
  const canvas = canvasOf(target);
  const circles = [...canvas.querySelectorAll('circle')]
    .filter((c) => !c.closest('defs') && opacityOf(c) > 0.001)
    .map(
      (c) =>
        `circle ${round(Number(c.getAttribute('cx')))},${round(Number(c.getAttribute('cy')))} r${c.getAttribute('r')} fill ${colour(c.getAttribute('fill'))} stroke ${colour(c.getAttribute('stroke'))} opacity ${round(opacityOf(c))}`
    );
  const texts = [...canvas.querySelectorAll('text')]
    .filter((t) => !t.closest('defs') && opacityOf(t) > 0.001)
    .map(
      (t) =>
        `text "${t.textContent}" ${round(Number(t.getAttribute('x')))},${round(Number(t.getAttribute('y')))} size ${String(t.getAttribute('font-size')).replace(/px$/, '')} fill ${colour(t.getAttribute('fill'))} opacity ${round(opacityOf(t))}`
    );
  const arrows = [...canvas.querySelectorAll('path.path')]
    .filter(
      (p) => !p.closest('defs') && !p.closest('[data-pointer-marker]') && opacityOf(p) > 0.001
    )
    .map(
      (p) =>
        `arrow ${parseNumbers(p.getAttribute('d')).map(round).join(',')} stroke ${colour(p.getAttribute('stroke'))} ${markerFill(p)} opacity ${round(opacityOf(p))}`
    );
  const markers = [...canvas.querySelectorAll('g[data-pointer-marker="true"]')]
    .filter((g) => opacityOf(g) > 0.001)
    .map((g) => {
      const box = markerBox(g);
      return `marker cx=${box.cx} top=${box.top} opacity ${round(opacityOf(g))}`;
    });
  return [...circles, ...texts, ...arrows, ...markers].sort();
};

const settle = (main: GraphicalLists, redrawn: GraphicalLists, lists: DrawnLists | undefined) => {
  onStage(MAIN, () => {
    main.show(lists);
    main.finish();
  });
  onStage(REDRAWN, () => {
    redrawn.show(lists);
    redrawn.redraw();
  });
  return {
    played: visibleOn(MAIN),
    fromNothing: visibleOn(REDRAWN),
    circles: canvasOf(MAIN).querySelectorAll('circle').length,
    markersInDefs: canvasOf(MAIN).querySelectorAll('defs marker').length,
    pointerMarkers: canvasOf(MAIN).querySelectorAll('g[data-pointer-marker="true"]').length,
  };
};

const A = { x: 100, y: 25 };
const B = { x: 202, y: 25 };
const C = { x: 304, y: 25 };
const D = { x: 100, y: 207 };
const n = (key: string, label: string, spot: { x: number; y: number }) => ({ key, label, ...spot });

const STEPS: [string, DrawnLists][] = [
  [
    'single node',
    { nodes: [n('0x1', '5', A)], arrows: [], names: [{ key: '0x1', names: ['head'] }] },
  ],
  [
    'two nodes with straight arrow and stacked names',
    {
      nodes: [n('0x1', '5', A), n('0x2', '10', B)],
      arrows: [{ from: '0x1', to: '0x2', curve: straightArrow(A, B) }],
      names: [{ key: '0x1', names: ['head', 'curr'] }],
    },
  ],
  [
    'joining row from below and curr moved to B',
    {
      nodes: [n('0x1', '5', A), n('0x2', '10', B), n('0x3', '15', C), n('0x4', '99', D)],
      arrows: [
        { from: '0x1', to: '0x2', curve: straightArrow(A, B) },
        { from: '0x2', to: '0x3', curve: straightArrow(B, C) },
        { from: '0x4', to: '0x2', curve: joiningArrow(D, B, 1, 1) },
      ],
      names: [
        { key: '0x1', names: ['head'] },
        { key: '0x2', names: ['curr'] },
        { key: '0x4', names: ['branch'] },
      ],
    },
  ],
  [
    'joining→straight morph, circular arrowBack, long label',
    {
      nodes: [n('0x4', '3.14159265358979', A), n('0x2', "'a'", B), n('0x3', '??', C)],
      arrows: [
        { from: '0x4', to: '0x2', curve: straightArrow(A, B) },
        { from: '0x2', to: '0x3', curve: straightArrow(B, C) },
        { from: '0x3', to: '0x4', curve: arrowBack(C, A, 2) },
      ],
      names: [{ key: '0x4', names: ['branch'] }],
    },
  ],
  [
    'self-cycle arrowBack; others freed',
    {
      nodes: [n('0x2', '{…}', A)],
      arrows: [{ from: '0x2', to: '0x2', curve: arrowBack(A, A, 0) }],
      names: [],
    },
  ],
  ['empty list', { nodes: [], arrows: [], names: [] }],
];

beforeEach(() => {
  document.body.innerHTML = stageHtml(MAIN) + stageHtml(REDRAWN);
  setCanvasTheme(canvasThemes.light);
});

afterEach(() => {
  setCanvasTheme();
});

describe('GraphicalLists lifecycle and immediate behaviours', () => {
  it('updates a changed node label immediately, rounded and sized to fit, before finish()', () => {
    const lists = newLists(MAIN);
    onStage(MAIN, () => {
      lists.show({ nodes: [{ key: '0x1', label: '5', ...A }], arrows: [], names: [] });
      lists.finish();
      lists.show({
        nodes: [{ key: '0x1', label: '3.14159265358979', ...A }],
        arrows: [],
        names: [],
      });
    });

    const text = [...canvasOf(MAIN).querySelectorAll('text')].find((t) => opacityOf(t) > 0);
    expect(
      {
        text: text?.textContent,
        fontSize: parseFloat(text?.getAttribute('font-size') ?? ''),
      },
      'changed label from "5" to "3.14159265358979" right after show() (before finish()): it reads 3.141593 at once, in listNodeFontSize’s size for that'
    ).toEqual({ text: '3.141593', fontSize: Number(listNodeFontSize('3.141593')) });
  });

  it('removes circle, label, arrow path, and <marker> from <defs> on finish() when nodes are freed', () => {
    const lists = newLists(MAIN);
    onStage(MAIN, () => {
      lists.show(STEPS[2][1]);
      lists.finish();
    });
    const counts = () => ({
      circles: canvasOf(MAIN).querySelectorAll('circle').length,
      texts: canvasOf(MAIN).querySelectorAll('text').length,
      paths: canvasOf(MAIN).querySelectorAll('path.path').length,
      markers: canvasOf(MAIN).querySelectorAll('defs marker').length,
      pointerMarkers: canvasOf(MAIN).querySelectorAll('g[data-pointer-marker="true"]').length,
    });
    expect(
      {
        circles: counts().circles,
        markers: counts().markers,
        pointerMarkers: counts().pointerMarkers,
      },
      'step with 4 nodes and 3 pointed-at nodes: 4 circles, 4 arrow markers in <defs>, 3 pointer markers'
    ).toEqual({ circles: 4, markers: 4, pointerMarkers: 3 });

    onStage(MAIN, () => {
      lists.show({ nodes: [], arrows: [], names: [] });
      lists.finish();
    });
    expect(
      counts(),
      'after freeing all nodes and calling finish(): circle, text, path, arrowTarget <marker>, and pointer markers are removed'
    ).toEqual({ circles: 0, texts: 0, paths: 0, markers: 0, pointerMarkers: 0 });
  });

  it('draws exactly one pointer marker per pointed-at node and moves/removes it with names', () => {
    const lists = newLists(MAIN);
    onStage(MAIN, () => {
      lists.show(STEPS[1][1]);
      lists.finish();
    });
    const markerStates = () =>
      [...canvasOf(MAIN).querySelectorAll('g[data-pointer-marker="true"]')].map(markerBox);

    expect(
      markerStates().map((m) => ({ cx: m.cx, underNode: Math.abs(m.top - (A.y + 26)) <= 2 })),
      'node 0x1@(100, 25) pointed at by two variables [head, curr]: exactly ONE marker centred at x=100 under y+26'
    ).toEqual([{ cx: A.x, underNode: true }]);

    onStage(MAIN, () => {
      lists.show({
        nodes: [{ key: '0x1', label: '5', x: 202, y: 207 }],
        arrows: [],
        names: [{ key: '0x1', names: ['head'] }],
      });
      lists.finish();
    });
    expect(
      markerStates().map((m) => ({ cx: m.cx, underNode: Math.abs(m.top - (207 + 26)) <= 2 })),
      'after pointed-at node moves to (202, 207): its single pointer marker moves under (202, 233)'
    ).toEqual([{ cx: 202, underNode: true }]);

    onStage(MAIN, () => {
      lists.show({ nodes: [{ key: '0x1', label: '5', x: 202, y: 207 }], arrows: [], names: [] });
      lists.finish();
    });
    expect(
      markerStates().length,
      'after node loses its last pointing variable and finish() runs: pointer marker is removed'
    ).toBe(0);
  });

  it('starts a new arrow between moved endpoints at [p0+Δfrom, p1+Δfrom, p2+Δto, p3+Δto] and morphs to final curve', () => {
    const lists = newLists(MAIN);
    onStage(MAIN, () => {
      lists.show({ nodes: [n('0x1', '1', A), n('0x2', '2', C)], arrows: [], names: [] });
      lists.finish();
    });

    const finalCurve = joiningArrow(D, B, 1, 1);
    const dFrom = { x: A.x - D.x, y: A.y - D.y };
    const dTo = { x: C.x - B.x, y: C.y - B.y };
    const shiftedStart: Curve = [
      { x: finalCurve[0].x + dFrom.x, y: finalCurve[0].y + dFrom.y },
      { x: finalCurve[1].x + dFrom.x, y: finalCurve[1].y + dFrom.y },
      { x: finalCurve[2].x + dTo.x, y: finalCurve[2].y + dTo.y },
      { x: finalCurve[3].x + dTo.x, y: finalCurve[3].y + dTo.y },
    ];

    onStage(MAIN, () => {
      lists.show({
        nodes: [n('0x1', '1', D), n('0x2', '2', B)],
        arrows: [{ from: '0x1', to: '0x2', curve: finalCurve }],
        names: [],
      });
    });

    const arrowPaths = [...canvasOf(MAIN).querySelectorAll('path.path')].filter(
      (p) => !p.closest('defs') && String(p.getAttribute('d') ?? '').includes('C')
    );
    expect(
      arrowPaths.length,
      'immediately after show() with new arrow between moved endpoints: one cubic arrow path is plotted'
    ).toBe(1);
    expect(
      parseNumbers(arrowPaths[0].getAttribute('d')).map(round),
      'immediately after show() (before finish()): new arrow starts plotted at [p0+Δfrom, p1+Δfrom, p2+Δto, p3+Δto]'
    ).toEqual(shiftedStart.flatMap((p) => [round(p.x), round(p.y)]));

    onStage(MAIN, () => lists.finish());
    const finalNums = parseNumbers(arrowPaths[0].getAttribute('d')).map(round);
    expect(
      { nums: finalNums, opacity: opacityOf(arrowPaths[0]) },
      'after finish(): arrow morphs to finalCurve with opacity 1'
    ).toEqual({ nums: finalCurve.flatMap((p) => [round(p.x), round(p.y)]), opacity: 1 });
  });

  it('moves a variable name smoothly when its variable moves to a different node without fading out', async () => {
    const lists = newLists(MAIN);
    const twoNodes = [
      { key: '0x1', label: '1', ...A },
      { key: '0x2', label: '2', ...C },
    ];
    onStage(MAIN, () => {
      lists.show({ nodes: twoNodes, arrows: [], names: [{ key: '0x1', names: ['p'] }] });
      lists.finish();
      lists.show({ nodes: twoNodes, arrows: [], names: [{ key: '0x2', names: ['p'] }] });
    });

    const visibleP = () =>
      [...canvasOf(MAIN).querySelectorAll('text')].filter(
        (t) => t.textContent === 'p' && opacityOf(t) > 0
      );

    await expect
      .poll(
        () =>
          visibleP().some((t) => {
            const x = Number(t.getAttribute('x'));
            return x > A.x + 10 && x < C.x - 10;
          }),
        { interval: 5, timeout: 5000 }
      )
      .toBe(true);

    expect(
      { count: visibleP().length, opaque: visibleP().every((t) => opacityOf(t) > 0.9) },
      'variable p moving from A (x=100) to C (x=304): one opaque <text> moving between them rather than fading out and in'
    ).toEqual({ count: 1, opaque: true });

    onStage(MAIN, () => lists.finish());
    expect(
      round(Number(visibleP()[0]?.getAttribute('x'))),
      'after finish(): variable p settles at C.x (304)'
    ).toBe(C.x);
  });
});

describe('GraphicalLists: stepping forward, back, jumping, undefined, and theme redraw()', () => {
  const visit = (order: number[]) => {
    const main = newLists(MAIN);
    const redrawn = newLists(REDRAWN);
    return order.flatMap((index, i) => {
      const [what, lists] = STEPS[index];
      const result = settle(main, redrawn, lists);
      const problems: string[] = [];
      if (JSON.stringify(result.played) !== JSON.stringify(result.fromNothing)) {
        problems.push(
          `played != redrawn:\n  played: ${JSON.stringify(result.played)}\n  redrawn: ${JSON.stringify(result.fromNothing)}`
        );
      }
      if (result.circles !== lists.nodes.length) {
        problems.push(`circles=${result.circles}, expected ${lists.nodes.length}`);
      }
      if (result.markersInDefs !== lists.nodes.length) {
        problems.push(`defs markers=${result.markersInDefs}, expected ${lists.nodes.length}`);
      }
      if (result.pointerMarkers !== lists.names.length) {
        problems.push(`pointer markers=${result.pointerMarkers}, expected ${lists.names.length}`);
      }
      return problems.length === 0
        ? []
        : [`visit ${i + 1}, step ${index} (${what}): ${problems.join('; ')}`];
    });
  };

  const forward = STEPS.map((_, i) => i);

  it('matches redraw() stepping forward through straight, joining, circular, and empty steps', () => {
    expect(visit(forward), 'forward pass through every step: played+finish vs redraw()').toEqual(
      []
    );
  });

  it('matches redraw() stepping backward from last step to first', () => {
    expect(
      visit([...forward].reverse()),
      'backward pass through every step: played+finish vs redraw()'
    ).toEqual([]);
  });

  it('matches redraw() jumping across steps in a seeded order', () => {
    let seed = 20261226;
    const order = Array.from({ length: 24 }, () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % STEPS.length;
    });
    expect(visit(order), `seeded jumps [${order.join(', ')}]: played+finish vs redraw()`).toEqual(
      []
    );
  });

  it('treats undefined as empty and restores lists when shown again', () => {
    const main = newLists(MAIN);
    const redrawn = newLists(REDRAWN);
    settle(main, redrawn, STEPS[2][1]);
    const cleared = settle(main, redrawn, undefined);
    expect(
      [cleared.played, cleared.fromNothing, cleared.circles, cleared.markersInDefs],
      'show(undefined) + finish(): nothing visible, no circles or markers left'
    ).toEqual([[], [], 0, 0]);

    const restored = settle(main, redrawn, STEPS[2][1]);
    expect(restored.played, 'showing step 2 again after undefined: matches redraw()').toEqual(
      restored.fromNothing
    );
  });

  it('redraw() switches colours immediately between light and dark themes with no motion', () => {
    const main = newLists(MAIN);
    const redrawn = newLists(REDRAWN);
    onStage(MAIN, () => {
      main.show(STEPS[2][1]);
      main.finish();
    });

    const circleColours = () => {
      const circle = canvasOf(MAIN).querySelector('circle');
      return {
        fill: colour(circle?.getAttribute('fill') ?? null),
        stroke: colour(circle?.getAttribute('stroke') ?? null),
      };
    };

    setCanvasTheme(canvasThemes.dark);
    onStage(MAIN, () => main.redraw());
    onStage(REDRAWN, () => {
      redrawn.show(STEPS[2][1]);
      redrawn.redraw();
    });
    expect(
      visibleOn(MAIN),
      `redraw() in dark theme (${canvasThemes.dark.nodeFill}, ${canvasThemes.dark.ink}): matches fresh dark draw`
    ).toEqual(visibleOn(REDRAWN));
    expect(circleColours(), 'circle colours immediately after dark redraw()').toEqual({
      fill: canvasThemes.dark.nodeFill.toUpperCase(),
      stroke: canvasThemes.dark.ink.toUpperCase(),
    });

    setCanvasTheme(canvasThemes.light);
    onStage(MAIN, () => main.redraw());
    expect(
      circleColours(),
      'circle colours immediately after switching back to light theme and calling redraw()'
    ).toEqual({
      fill: canvasThemes.light.nodeFill.toUpperCase(),
      stroke: canvasThemes.light.ink.toUpperCase(),
    });
  });
});
