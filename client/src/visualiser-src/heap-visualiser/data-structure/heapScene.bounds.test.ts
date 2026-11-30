// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  FIFTEEN,
  NODE_RADIUS,
  TEXT_HALF,
  domOf,
  drawnBoxes,
  outsideProblems,
  pointBox,
  rectBox,
  setUpHeapEnvironment,
  show,
  textAnchor,
  circleCentre,
} from '@/test/heapScene';
import { stepBounds, stepFocus } from '../util/layout';
import { drawHeap } from './heapScene';

/**
 * util/layout.ts's stepBounds and stepFocus against a real drawHeap drawing (docs/heap.md step
 * 2b): every circle, edge, bar, value number and index label drawn must be inside the frame.
 */

setUpHeapEnvironment();

const THEMES = [
  { name: 'default canvas theme (sortBarScale 1)', theme: {} },
  { name: 'light theme (sortBarScale 2.2)', theme: canvasThemes.light },
];
const KEYSETS = [1, 2, 3, 4, 7, 8, 12, 15].flatMap((n) => [
  { n, keys: Array(n).fill(99) as number[], what: `${n} keys of 99` },
  { n, keys: FIFTEEN.slice(0, n), what: `FIFTEEN.slice(0, ${n})` },
]);
const CASES = THEMES.flatMap(({ name, theme }) => KEYSETS.map((k) => ({ ...k, name, theme })));

describe('stepBounds and stepFocus frame the drawing', () => {
  it.each(CASES)('$name: stepBounds($n) encloses drawHeap($what)', ({ theme, n, keys }) => {
    setCanvasTheme(theme);
    drawHeap(keys);
    expect(
      outsideProblems(`stepBounds(${n})`, stepBounds(n), drawnBoxes()),
      `drawHeap(${show(keys)}): visible parts outside stepBounds(${n})`
    ).toEqual([]);
    expect(
      outsideProblems(`stepFocus(${n}, [])`, stepFocus(n, []), drawnBoxes()),
      `drawHeap(${show(keys)}): visible parts outside stepFocus(${n}, []), which should be the whole drawing`
    ).toEqual([]);
  });

  it.each(CASES)(
    '$name: stepFocus($n, [i]) encloses node i, bar i, its number and index label, for drawHeap($what)',
    ({ theme, n, keys }) => {
      setCanvasTheme(theme);
      const scene = drawHeap(keys);
      keys.forEach((key, i) => {
        const node = domOf(scene.nodes[i].nodeTarget);
        const parts = {
          [`node ${i} circle`]: pointBox(circleCentre(node), NODE_RADIUS),
          [`node ${i} label`]: pointBox(textAnchor(domOf(scene.nodes[i].textTarget)), TEXT_HALF),
          [`bar ${i} rect (key ${key})`]: rectBox(domOf(scene.bars[i].boxTarget)),
          [`bar ${i} value number`]: pointBox(
            textAnchor(domOf(scene.bars[i].numberTarget)),
            TEXT_HALF
          ),
          [`index label ${i}`]: pointBox(textAnchor(domOf(scene.indexLabels[i])), TEXT_HALF),
        };
        expect(
          outsideProblems(`stepFocus(${n}, [${i}])`, stepFocus(n, [i]), parts),
          `drawHeap(${show(keys)}): index ${i}'s parts outside stepFocus(${n}, [${i}])`
        ).toEqual([]);
      });
    }
  );
});
