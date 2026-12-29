// @vitest-environment jsdom
import '@/test/setup';
import { describe, expect, it } from 'vitest';
import { GraphicalLists } from '../Lists/GraphicalLists';
import { GraphicalForest } from '../Trees/GraphicalForest';
import { MAIN, onStage, setUpForestStages } from '../Trees/__tests__/forestPage';

// A node whose value is shortened or small has it whole in its circle's
// <title>, which the browser shows on hover. A freed node fades to see-through
// but stays in the page until the next step, maybe under or over a node drawn
// in its place, so it mustn't answer hovering from the moment it's freed.

setUpForestStages();

type Node = { key: string; label: string; x: number; y: number };

const node = (key: string, label: string, x: number): Node => ({ key, label, x, y: 100 });
/** Labels long enough to be written small, and so to have a title. */
const FREED = node('0x1', '1234567890', 100);
const KEPT = node('0x2', '1987654321', 300);
const REPLACEMENT = node('0x3', '1555555555', 100);

const DRAWERS = [
  {
    drawer: 'GraphicalLists',
    start: () => {
      const lists = new GraphicalLists();
      return {
        show: (nodes: Node[]) => lists.show({ nodes, arrows: [], names: [] }),
        finish: () => lists.finish(),
      };
    },
  },
  {
    drawer: 'GraphicalForest',
    start: () => {
      const forest = new GraphicalForest();
      return {
        show: (nodes: Node[]) => forest.show({ nodes, edges: [], names: [] }),
        finish: () => forest.finish(),
      };
    },
  },
];

/** The circles in the page by the value in their title, and whether the pointer can hit each. */
const circles = () =>
  [...document.querySelectorAll(`${MAIN.canvas} circle`)].map((circle) => {
    const title = circle.querySelector('title')?.textContent ?? '(no title)';
    const isHit = circle.closest('[pointer-events="none"]') === null;
    return `${title} ${isHit ? 'answers' : 'ignores'} hovering`;
  });

/** Plays each step in turn, each to its end but the last. */
const play = (start: (typeof DRAWERS)[number]['start'], steps: Node[][]) =>
  onStage(MAIN, () => {
    const drawn = start();
    steps.forEach((nodes, i) => {
      if (i > 0) drawn.finish();
      drawn.show(nodes);
    });
    return drawn;
  });

describe.each(DRAWERS)('hovering with $drawer', ({ drawer, start }) => {
  it('a freed node stops answering at once, and a node that stays still does', () => {
    play(start, [[FREED, KEPT], [KEPT]]);
    expect(
      circles(),
      `${drawer}: ${FREED.label} just freed and still fading, ${KEPT.label} on both steps`
    ).toEqual([`${FREED.label} ignores hovering`, `${KEPT.label} answers hovering`]);
  });

  it('a node drawn where one was freed answers in its place', () => {
    play(start, [[FREED], [REPLACEMENT]]);
    expect(
      circles(),
      `${drawer}: ${FREED.label} freed at x 100 and ${REPLACEMENT.label} drawn there on the same step`
    ).toEqual([`${FREED.label} ignores hovering`, `${REPLACEMENT.label} answers hovering`]);
  });

  it('a node answers again once a step back brings it back', () => {
    const drawn = play(start, [[FREED, KEPT], [KEPT], [FREED, KEPT]]);
    onStage(MAIN, () => drawn.finish());
    expect(
      circles().sort(),
      `${drawer}: ${FREED.label} freed, then drawn again at the same address by stepping back`
    ).toEqual([`${FREED.label} answers hovering`, `${KEPT.label} answers hovering`]);
  });
});
