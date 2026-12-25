// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { namedCanvasTarget, withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { describeListOp, type ListOp } from '@/Services/compiler/__tests__/listStepsTestKit';
import {
  COMPARISON_TIMEOUT,
  COMPILED,
  drawingDifferences,
  freshStages,
  PAGE,
  settleLoad,
} from '@/test/bstStepParity';
import HandWrittenLinkedList from '@/test/handWrittenList/HandWrittenLinkedList';
import {
  compareListAtRest,
  compareListDoOperation,
  compareListOperation,
  loadedListController,
  loadedListPair,
  type ListPair,
  onList,
} from '@/test/listPageParity';
import { listDrawingOf, loadedList, loadedPage } from '@/test/listStepParity';
import { stubSvgLayout } from '@/test/svgLayout';
import GraphicalLinkedList from './GraphicalLinkedList';

// The linked list page on linked_list.c (step 5d in docs/structs-compiler.md)
// against the hand-written list it replaced, through the rest of what the
// page does: Run through VisualiserController.doOperation, New (generate),
// Clear, a link's load, a theme switch (snapshotState and restoreState),
// another list running operations on another stage, and a delete the C can't
// run. After each, the C list has to be the drawn one. Needs the instrumenter
// built first: `pnpm run instrumenter`.

/** A third stage, for a second GraphicalLinkedList. */
const OTHER = namedCanvasTarget('other');

const bare = (selector: string) => selector.replace(/^#/, '');

stubSvgLayout({ groups: true });
vi.setConfig({ testTimeout: COMPARISON_TIMEOUT });
beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  freshStages();
  document.body.insertAdjacentHTML(
    'beforeend',
    `<div id="${OTHER.container}"><svg id="${bare(OTHER.canvas)}"></svg></div><svg id="${bare(OTHER.code)}"></svg><div id="${OTHER.codeContainer}"></div>`
  );
});
afterEach(() => {
  setCanvasTheme();
  vi.restoreAllMocks();
});

const op = (command: string, ...args: number[]): ListOp => ({ command, args });

const LIST = [10, 20, 30, 20];

const atRestMessage = (label: string) =>
  `${label}: things the page shows at rest afterwards (the word head; with nodes, the head arrow and arrowhead, 2 per node and 2 per link), or the comparison saw nothing`;

describe('Run, through VisualiserController.doOperation', () => {
  it('plays every operation like the page, one after another on one list', () => {
    const page = loadedPage(LIST);
    const controller = loadedListController(LIST);
    [
      op('append', 40),
      op('prepend', 5),
      op('search', 20),
      op('insert', 15, 2),
      op('delete', 3),
      op('search', 99),
      op('delete', 0),
      op('insert', 50, 5),
      op('append', 20),
    ].forEach((next, i) => {
      const label = `doOperation ${i + 1}, ${describeListOp(next)}`;
      const rest = compareListDoOperation(label, page, controller, next);
      expect(rest.visible, atRestMessage(label)).toBe(rest.expected);
    });
    compareListAtRest('after nine operations through doOperation');
  });

  it('plays a delete past the end like the page: no code, nothing played, then the next one', () => {
    const page = loadedPage(LIST);
    const controller = loadedListController(LIST);
    compareListDoOperation('before it', page, controller, op('search', 30));
    compareListDoOperation('out of range', page, controller, op('delete', LIST.length));
    expect(
      { duration: controller.duration, stepTimes: controller.stepTimes, code: controller.code },
      `doOperation('delete', '${LIST.length}') on [${LIST}]: the timeline, empty, and the code shown`
    ).toEqual({ duration: 0, stepTimes: [], code: '' });
    const rest = compareListDoOperation('after it', page, controller, op('append', 1));
    expect(rest.visible, atRestMessage('after the delete past the end')).toBe(rest.expected);
  });

  it('plays on an empty list, and after Clear', () => {
    const page = loadedPage([]);
    const controller = loadedListController([]);
    compareListDoOperation('empty list', page, controller, op('search', 8));
    compareListDoOperation('empty list', page, controller, op('append', 8));
    compareListDoOperation('empty list', page, controller, op('prepend', 3));
    withCanvasTarget(COMPILED, () => controller.clearDataStructure());
    const cleared = loadedPage([]);
    expect(controller.data, 'after Clear: controller.data').toEqual([]);
    compareListAtRest('after Clear');
    compareListDoOperation('after Clear', cleared, controller, op('insert', 5, 0));
    const rest = compareListDoOperation('after Clear', cleared, controller, op('append', 6));
    expect(rest.visible, atRestMessage('after Clear, insert(5, 0), then append(6)')).toBe(
      rest.expected
    );
  });
});

/** Park-Miller, so both sides generate from the same numbers. */
const seeded = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
};

describe('New, which generates a list', () => {
  it.each([1, 2, 3])(
    'seed %i: generates the same list, and operations on it play like the page',
    (seed) => {
      const random = vi.spyOn(Math, 'random');
      const page = loadedPage(LIST);
      const controller = loadedListController(LIST);
      compareListDoOperation(`before New, seed ${seed}`, page, controller, op('append', 7));
      random.mockImplementation(seeded(seed));
      const generated = withCanvasTarget(PAGE, () => {
        const list = new HandWrittenLinkedList();
        list.generate();
        return list;
      });
      random.mockImplementation(seeded(seed));
      withCanvasTarget(COMPILED, () => controller.generateDataStructure());
      random.mockRestore();
      settleLoad(PAGE);
      settleLoad(COMPILED);
      expect(controller.data, `New with Math.random seeded ${seed}: data`).toEqual(generated.data);
      compareListAtRest(`New with Math.random seeded ${seed}`);
      const values = generated.data;
      [
        op('delete', values.length - 1),
        op('search', values[2]),
        op('insert', 51, 3),
        op('append', values[0]),
      ].forEach((next) => {
        const rest = compareListDoOperation(`generated, seed ${seed}`, generated, controller, next);
        expect(
          rest.visible,
          atRestMessage(`generated, seed ${seed}, ${describeListOp(next)}`)
        ).toBe(rest.expected);
      });
    }
  );
});

describe('the C list is always the drawn list', () => {
  it('after a link loads another list, through the controller as the page does', () => {
    const page = loadedPage(LIST);
    const controller = loadedListController(LIST);
    compareListDoOperation('before the link', page, controller, op('prepend', 65));
    const linked = [7, 7, 3];
    withCanvasTarget(COMPILED, () => controller.loadData([...linked]));
    settleLoad(COMPILED);
    const relinked = loadedPage(linked);
    compareListAtRest(`controller.loadData([${linked}]) after prepend(65) on [${LIST}]`);
    compareListDoOperation(`after loadData([${linked}])`, relinked, controller, op('delete', 1));
    const rest = compareListDoOperation(
      `after loadData([${linked}])`,
      relinked,
      controller,
      op('search', 3)
    );
    expect(
      rest.visible,
      atRestMessage(`after loadData([${linked}]), delete(1), then search(3)`)
    ).toBe(rest.expected);
  });

  it('after a theme switch: snapshotState, then restoreState in the other theme', () => {
    const pair = loadedListPair(LIST);
    compareListOperation('before the switch', pair, op('delete', 1));
    const state = pair.list.snapshotState();
    expect(state, 'GraphicalLinkedList.snapshotState() after delete(1)').toEqual(
      pair.page.snapshotState()
    );
    setCanvasTheme(canvasThemes.dark);
    freshStages();
    const rebuilt: ListPair = {
      page: withCanvasTarget(PAGE, () => new HandWrittenLinkedList()),
      list: withCanvasTarget(COMPILED, () => new GraphicalLinkedList()),
    };
    withCanvasTarget(PAGE, () => rebuilt.page.restoreState(pair.page.snapshotState()));
    withCanvasTarget(COMPILED, () => rebuilt.list.restoreState(state));
    settleLoad(PAGE);
    settleLoad(COMPILED);
    compareListAtRest('restored in the dark theme');
    compareListOperation('after the switch', rebuilt, op('insert', 55, 1));
    const rest = compareListOperation('after the switch', rebuilt, op('append', 20));
    expect(rest.visible, atRestMessage('after the switch, insert(55, 1), then append(20)')).toBe(
      rest.expected
    );
  });

  it('with another GraphicalLinkedList running operations in between', () => {
    const pair = loadedListPair(LIST);
    const other = loadedList(OTHER, [3, 1, 2]);
    const otherRuns: [ListOp, number[]][] = [
      [op('append', 9), [3, 1, 2, 9]],
      [op('delete', 0), [1, 2, 9]],
      [op('prepend', 4), [4, 1, 2, 9]],
    ];
    const ours = [op('delete', 2), op('append', 30), op('search', 30)];
    otherRuns.forEach(([run, after], i) => {
      onList(other, run, OTHER);
      expect(
        other.data,
        `the other GraphicalLinkedList, on [3, 1, 2] then ${otherRuns
          .slice(0, i + 1)
          .map(([o]) => describeListOp(o))
          .join(', ')}: its data`
      ).toEqual(after);
      compareListOperation(`after the other list's ${describeListOp(run)}`, pair, ours[i]);
    });
  });

  it('in a new GraphicalLinkedList, after one with a different list ran', () => {
    const first = loadedListPair([8, 4, 12]);
    compareListOperation('the first list', first, op('delete', 0));
    freshStages();
    const second = loadedListPair([]);
    compareListOperation('a new, empty list', second, op('append', 6));
    const rest = compareListOperation('a new, empty list', second, op('search', 6));
    expect(rest.visible, atRestMessage('a new list with 6 appended, then search(6)')).toBe(
      rest.expected
    );
  });
});

describe('delete of an index that isn’t in the list', () => {
  it.each([
    { data: [10, 20, 30], index: 3 },
    { data: [10, 20, 30], index: 7 },
    { data: [10, 20, 30], index: -1 },
    { data: [], index: 0 },
  ])(
    'delete($index) on $data plays nothing, shows no code and changes nothing',
    ({ data, index }) => {
      const what = `GraphicalLinkedList.delete(${index}) on [${data}]`;
      const list = loadedList(COMPILED, data);
      const { head, length } = list;
      const drawn = listDrawingOf(COMPILED);
      const producer = onList(list, op('delete', index));
      expect(producer.allRunners.length, `${what}: the producer's phases`).toBe(0);
      expect(producer.code, `${what}: the producer's code`).toBe('');
      expect(
        document.querySelector(COMPILED.code)!.querySelectorAll('text').length,
        `${what}: lines drawn on the code canvas`
      ).toBe(0);
      expect(
        { data: list.data, sameHead: list.head === head, length: list.length },
        `${what}: list.data, list.head the same node as before, and list.length`
      ).toEqual({ data, sameHead: true, length });
      expect(
        drawingDifferences(drawn, listDrawingOf(COMPILED)),
        `${what}: the drawing before (expected) against after (actual)`
      ).toEqual([]);
    }
  );
});
