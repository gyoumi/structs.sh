// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { describeListOp, type ListOp } from '@/Services/compiler/__tests__/listStepsTestKit';
import { COMPARISON_TIMEOUT, freshStages, PAGE, pausedController } from '@/test/bstStepParity';
import { compareListOperation, loadedListPair } from '@/test/listPageParity';
import { listDrawingOf, loadedPage, onPage } from '@/test/listStepParity';
import { loadWebFont, stubSvgLayout } from '@/test/svgLayout';

// The linked list page on linked_list.c against the hand-written list it
// replaced (step 5d in docs/structs-compiler.md, the paragraph under "`curr`
// and `prev` are the only pointers with a marker"), when the web font loads
// after the list is drawn. The labels were centred from the fallback font's
// text box; once the font loads the box changes, so a label centred again
// moves (0.85 px in a browser). Today's page centres them again only when it
// lays the list out: prepend, insert before the end and delete. Append,
// search and insert at the end leave them where they are. Each case draws
// the list, loads the font, then runs one operation on both pages and
// compares them all through the animation, seeking forwards and back. Needs
// the instrumenter built first: `pnpm run instrumenter`.

stubSvgLayout({ groups: true });
vi.setConfig({ testTimeout: COMPARISON_TIMEOUT });
beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  freshStages();
});
afterEach(() => setCanvasTheme());

const op = (command: string, ...args: number[]): ListOp => ({ command, args });

const LIST = [10, 20, 30, 40];

const CASES = (
  [
    { data: LIST, op: op('append', 50), where: 'after the last node' },
    { data: [10], op: op('append', 50), where: 'on a one-node list' },
    { data: [], op: op('append', 50), where: 'on an empty list' },
    { data: LIST, op: op('search', 10), where: 'found first' },
    { data: LIST, op: op('search', 30), where: 'found in the middle' },
    { data: LIST, op: op('search', 40), where: 'found last' },
    { data: LIST, op: op('search', 99), where: 'not found' },
    { data: [10], op: op('search', 10), where: 'found in a one-node list' },
    { data: [10], op: op('search', 99), where: 'not found in a one-node list' },
    { data: [], op: op('search', 10), where: 'an empty list' },
    { data: LIST, op: op('insert', 50, 4), where: 'at the end' },
    { data: [10], op: op('insert', 50, 1), where: 'at the end of a one-node list' },
    { data: LIST, op: op('insert', 5, 0), where: 'first' },
    { data: LIST, op: op('insert', 25, 2), where: 'in the middle' },
    { data: [10], op: op('insert', 5, 0), where: 'first in a one-node list' },
    { data: [], op: op('insert', 5, 0), where: 'into an empty list' },
    { data: LIST, op: op('prepend', 5), where: 'before the first node' },
    { data: [10], op: op('prepend', 5), where: 'on a one-node list' },
    { data: [], op: op('prepend', 5), where: 'on an empty list' },
    { data: LIST, op: op('delete', 0), where: 'the first node' },
    { data: LIST, op: op('delete', 2), where: 'in the middle' },
    { data: LIST, op: op('delete', 3), where: 'the last node' },
    { data: [10], op: op('delete', 0), where: 'the only node' },
  ] as { data: number[]; op: ListOp; where: string }[]
).map((c) => ({ ...c, name: `${describeListOp(c.op)} ${c.where}, on [${c.data}]` }));

describe('the font loads after the list is drawn', () => {
  it('moves a label that is centred again, on the hand-written page, so the comparison can see it', () => {
    const page = loadedPage(LIST);
    const labelY = () => listDrawingOf(PAGE).find(({ name }) => name === "node 10's label")?.look.y;
    const before = labelY();
    loadWebFont();
    const controller = pausedController(onPage(page, op('prepend', 5)));
    controller.finish();
    expect(
      { before, after: labelY() },
      `the hand-written page on [${LIST}], the font loaded, then prepend(5), which lays the list out: node 10's label's y before and after`
    ).toEqual({ before: 150, after: 149.15 });
  });

  it.each(CASES)('$name: looks the same on both pages', ({ data, op: run, name }) => {
    const pair = loadedListPair(data);
    loadWebFont();
    const label = `${name}, with the web font loaded after [${data}] was drawn, so a label centred again moves 0.85 px up`;
    const rest = compareListOperation(label, pair, run);
    expect(
      rest.visible,
      `${label}: things the page shows at rest afterwards, or the comparison saw nothing`
    ).toBe(rest.expected);
  });
});
