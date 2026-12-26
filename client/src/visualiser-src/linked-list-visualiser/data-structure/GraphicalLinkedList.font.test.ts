// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { describeListOp, type ListOp } from '@/Services/compiler/__tests__/listStepsTestKit';
import { listDrawingOf, loadedList, onList } from '@/test/listStage';
import { freshStages, pausedController, STAGE } from '@/test/stages';
import { loadWebFont, stubSvgLayout } from '@/test/svgLayout';

// The linked list page when the web font loads after the list is drawn
// ("Playing the steps", section 15 in docs/structs-compiler.md). Laying the
// list out centres every label again, which moves it 0.85 px, so an operation
// that leaves the nodes where they are mustn't lay it out: the labels would
// jump for nothing. The browser recordings can't see this, as they wait for the
// font. Needs the instrumenter built first: `pnpm run instrumenter`.

stubSvgLayout({ groups: true });
beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  freshStages();
});
afterEach(() => setCanvasTheme());

const op = (command: string, ...args: number[]): ListOp => ({ command, args });

const LIST = [10, 20, 30, 40];
const AS_DRAWN = 150;
const CENTRED_AGAIN = 149.15;

const CASES = [
  { data: LIST, run: op('append', 50), y: AS_DRAWN },
  { data: [10], run: op('append', 50), y: AS_DRAWN },
  { data: LIST, run: op('search', 10), y: AS_DRAWN },
  { data: LIST, run: op('search', 30), y: AS_DRAWN },
  { data: LIST, run: op('search', 99), y: AS_DRAWN },
  { data: LIST, run: op('insert', 50, 4), y: AS_DRAWN },
  { data: LIST, run: op('insert', 25, 2), y: CENTRED_AGAIN },
  { data: LIST, run: op('insert', 5, 0), y: CENTRED_AGAIN },
  { data: LIST, run: op('prepend', 5), y: CENTRED_AGAIN },
  { data: LIST, run: op('delete', 0), y: CENTRED_AGAIN },
  { data: LIST, run: op('delete', 2), y: CENTRED_AGAIN },
].map((c) => ({
  ...c,
  name: `${describeListOp(c.run)} on [${c.data}]`,
  labels: c.y === AS_DRAWN ? 'leaves the labels where they are' : 'centres the labels again',
}));

describe('the font loads after the list is drawn', () => {
  it.each(CASES)('$name $labels', ({ data, run, name, y }) => {
    const list = loadedList(STAGE, data);
    loadWebFont();
    pausedController(onList(list, run)).finish();
    const kept = data.filter((value) => list.data.includes(value));
    const drawn = listDrawingOf(STAGE);
    const heights = kept.map((value) => ({
      value,
      y: drawn.find((seen) => seen.name === `node ${value}'s label`)?.look.y,
    }));
    expect(
      heights,
      `${name}, with the font loaded after the list was drawn: the y of the label of every node there before and after`
    ).toEqual(kept.map((value) => ({ value, y })));
  });
});
