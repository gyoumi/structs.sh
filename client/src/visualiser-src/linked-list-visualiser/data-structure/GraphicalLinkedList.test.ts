// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { DataStructure } from '@/visualiser-src/common/typedefs';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  describeListOp,
  LIST_RECORDINGS,
  type ListOp,
  writtenRecording,
} from '@/Services/compiler/__tests__/listStepsTestKit';
import { writtenStage } from '@/test/listNotation';
import { listDrawingOf, loadedList, onList } from '@/test/listStage';
import {
  LIST_CLASSES,
  listClassOf,
  randomListCases,
  randomListSequences,
} from '@/test/listStepCases';
import {
  freshStages,
  pausedController,
  SECOND_STAGE,
  settleLoad,
  STAGE,
  unlikeNew,
} from '@/test/stages';
import { stubSvgLayout } from '@/test/svgLayout';
import GraphicalLinkedList from './GraphicalLinkedList';

// The linked list page on linked_list.c (step 5d in docs/structs-compiler.md):
// what each step of the page's recordings shows, then every way the page
// changes its list: operations one after another, a theme switch, New, Clear
// and a link. After each, it has to hold the right values and look exactly
// like a page that has just opened on them, so nothing an operation moved, hid
// or lit is left behind, and the next one starts from what is drawn. How an
// operation looks on the way is recorded in a browser
// (e2e/tests/visualiser-motion.spec.ts). Needs the instrumenter built first:
// `pnpm run instrumenter`.

stubSvgLayout({ groups: true });
beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  freshStages();
});
afterEach(() => {
  setCanvasTheme();
  vi.restoreAllMocks();
});

const op = (command: string, ...args: number[]): ListOp => ({ command, args });

const LIST = [10, 20, 30, 20];

describe('the page’s 27 recordings', () => {
  it.each(LIST_RECORDINGS)(
    '$name: shows what the browser recorded at the end of every step',
    (recording) => {
      const {
        name,
        case: { data, operation },
      } = recording;
      const controller = pausedController(onList(loadedList(STAGE, data), operation));
      const shown = controller.stepTimes.map((time) => {
        controller.seekTime(time);
        return { line: controller.currentLine, ...writtenStage(STAGE) };
      });
      expect(
        shown,
        `recording ${name}: GraphicalLinkedList.${describeListOp(operation)} on [${data}], each step's highlighted line and drawing (head, row, below, pointers in e2e/support/list-notation.ts's notation) at its end, against the recording in e2e/fixtures/visualiser-steps/linked-lists`
      ).toEqual(writtenRecording(recording));
    }
  );
});

/** The values in a list that held `values`, after `op`. */
const valuesAfter = (values: number[], { command, args: [first, index] }: ListOp) => {
  switch (command) {
    case 'prepend':
      return [first, ...values];
    case 'append':
      return [...values, first];
    case 'insert':
      return [...values.slice(0, index), first, ...values.slice(index)];
    case 'delete':
      return values.filter((_, i) => i !== first);
    default:
      return values;
  }
};

/** What STAGE shows that a page just opened on `data` wouldn't, and the other way round. */
const unlikeNewPage = (data: number[]) => {
  document.querySelector(SECOND_STAGE.canvas)!.innerHTML = '';
  loadedList(SECOND_STAGE, data);
  const want = listDrawingOf(SECOND_STAGE);
  const expected = data.length === 0 ? 1 : 1 + 4 * data.length;
  return want.length === expected
    ? unlikeNew(want, listDrawingOf(STAGE))
    : [`a new page on [${data}] shows ${want.length} things, not ${expected}`];
};

/** How STAGE, whose list holds `data`, isn't a new page on `values`. */
const problemsAt = (label: string, data: number[], values: number[]): string[] => {
  const problems = unlikeNewPage(values);
  if (`${data}` !== `${values}`) problems.unshift(`holds [${data}], not [${values}]`);
  return problems.map((problem) => `${label}: ${problem}`);
};

/** Plays a producer to its end, as the page has it before its next operation. */
const playOut = (producer: AnimationProducer) => pausedController(producer).finish();

/** Runs `ops` one after another on one list: how the page isn't like a new one after each. */
const problemsAfterEach = (list: GraphicalLinkedList, ops: ListOp[]): string[] =>
  ops.flatMap((next) => {
    const before = list.data;
    playOut(onList(list, next));
    return problemsAt(
      `${describeListOp(next)} on [${before}]`,
      list.data,
      valuesAfter(before, next)
    );
  });

const LIKE_NEW =
  'how the page differs, after an operation has played, from one just opened on the values it should hold';

const CASES = randomListCases(20261227, 8);

describe('one operation', () => {
  it('is tried on every kind of list it handles differently, with repeated values', () => {
    const covered = new Set(CASES.map(({ data, op: random }) => listClassOf(data, random)));
    expect(
      Object.entries(LIST_CLASSES)
        .flatMap(([command, kinds]) => kinds.map((kind) => `${command}: ${kind}`))
        .filter((kind) => !covered.has(kind)),
      'kinds of case no random case has'
    ).toEqual([]);
    expect(
      CASES.some(({ data }) => new Set(data).size < data.length),
      `a random list with a value twice, among ${CASES.map(({ data }) => `[${data}]`).join(' ')}`
    ).toBe(true);
  });

  it.each(CASES)('seed $seed: $op.command, $wanted', ({ data, op: random }) => {
    expect(problemsAfterEach(loadedList(STAGE, data), [random]), LIKE_NEW).toEqual([]);
  });
});

describe('several operations on one list', () => {
  it.each([
    {
      name: 'every operation in turn',
      data: [10, 20, 30],
      ops: [
        op('prepend', 5),
        op('append', 40),
        op('insert', 25, 3),
        op('search', 25),
        op('delete', 2),
        op('search', 99),
        op('append', 50),
      ],
    },
    {
      name: 'emptied, then built again from empty with every way of adding',
      data: [10, 20],
      ops: [
        op('delete', 1),
        op('delete', 0),
        op('search', 10),
        op('append', 7),
        op('delete', 0),
        op('prepend', 7),
        op('delete', 0),
        op('insert', 7, 0),
        op('insert', 7, 1),
      ],
    },
    {
      name: 'a value just added, deleted by its index',
      data: [10, 20, 30],
      ops: [op('append', 40), op('delete', 3), op('prepend', 5), op('delete', 3)],
    },
    {
      name: 'a node deleted from the middle, then one inserted where it was',
      data: [10, 20, 30, 40],
      ops: [op('delete', 2), op('insert', 30, 2), op('search', 30), op('delete', 3)],
    },
  ])('$name', ({ data, ops }) =>
    expect(problemsAfterEach(loadedList(STAGE, data), ops), LIKE_NEW).toEqual([])
  );

  it.each(randomListSequences(20261228, 8, 6))('seed $seed', ({ data, ops }) =>
    expect(problemsAfterEach(loadedList(STAGE, data), ops), LIKE_NEW).toEqual([])
  );

  it('works on 30 values', () => {
    const data = Array.from({ length: 30 }, (_, i) => (i * 7) % 20);
    expect(
      problemsAfterEach(loadedList(STAGE, data), [
        op('append', 99),
        op('insert', 0, 15),
        op('search', 19),
        op('delete', 31),
        op('delete', 0),
      ]),
      LIKE_NEW
    ).toEqual([]);
  });
});

describe('delete of an index that isn’t in the list', () => {
  it.each([
    { data: [10, 20, 30], index: 3 },
    { data: [10, 20, 30], index: 7 },
    { data: [10, 20, 30], index: -1 },
    { data: [], index: 0 },
  ])('delete($index) on $data plays nothing, shows no code and changes nothing', (refused) => {
    const { data, index } = refused;
    const what = `GraphicalLinkedList.delete(${index}) on [${data}]`;
    const list = loadedList(STAGE, data);
    const producer = onList(list, op('delete', index));
    expect(producer.allRunners.length, `${what}: the producer's phases`).toBe(0);
    expect(producer.code, `${what}: the producer's code`).toBe('');
    expect(
      document.querySelector(STAGE.code)!.querySelectorAll('text').length,
      `${what}: lines drawn on the code canvas`
    ).toBe(0);
    expect(list.length, `${what}: list.length`).toBe(data.length);
    expect(problemsAt(what, list.data, data), LIKE_NEW).toEqual([]);
    expect(problemsAfterEach(list, [op('append', 1)]), LIKE_NEW).toEqual([]);
  });
});

/** The page's controller on STAGE, with `data` loaded and at rest. */
const loadedController = (data: number[]) => {
  const controller = withCanvasTarget(STAGE, () => {
    const made = new VisualiserController(DataStructure.LINKED_LISTS);
    made.loadData([...data]);
    return made;
  });
  settleLoad(STAGE);
  return controller;
};

/** Runs `next` through VisualiserController.doOperation, as Run does: its message, and how the page isn't like a new one. */
const problemsAfterRun = (controller: VisualiserController, next: ListOp): string[] => {
  const before = controller.data;
  const what = `Run ${describeListOp(next)} on [${before}]`;
  const error = withCanvasTarget(STAGE, () =>
    controller.doOperation(next.command, () => {}, ...next.args.map(String))
  );
  controller.finish();
  return [
    ...(error ? [`${what}: refused, "${error}"`] : []),
    ...problemsAt(what, controller.data, valuesAfter(before, next)),
  ];
};

describe('the page’s other ways to change the list, and Run after each', () => {
  it('a link', () => {
    const controller = loadedController(LIST);
    expect(problemsAfterRun(controller, op('prepend', 65)), LIKE_NEW).toEqual([]);
    const linked = [7, 7, 3];
    withCanvasTarget(STAGE, () => controller.loadData([...linked]));
    settleLoad(STAGE);
    expect(problemsAt(`the link to [${linked}]`, controller.data, linked), LIKE_NEW).toEqual([]);
    expect(problemsAfterRun(controller, op('delete', 1)), LIKE_NEW).toEqual([]);
    expect(problemsAfterRun(controller, op('search', 3)), LIKE_NEW).toEqual([]);
  });

  it('Clear', () => {
    const controller = loadedController(LIST);
    expect(problemsAfterRun(controller, op('append', 40)), LIKE_NEW).toEqual([]);
    withCanvasTarget(STAGE, () => controller.clearDataStructure());
    expect(problemsAt('Clear', controller.data, []), LIKE_NEW).toEqual([]);
    expect(problemsAfterRun(controller, op('insert', 5, 0)), LIKE_NEW).toEqual([]);
    expect(problemsAfterRun(controller, op('append', 6)), LIKE_NEW).toEqual([]);
  });

  it('New', () => {
    const controller = loadedController(LIST);
    expect(problemsAfterRun(controller, op('append', 7)), LIKE_NEW).toEqual([]);
    withCanvasTarget(STAGE, () => controller.generateDataStructure());
    settleLoad(STAGE);
    const generated = controller.data;
    expect(generated.length, `New gave [${generated}]: how many values`).toBeGreaterThan(0);
    expect(problemsAt(`New gave [${generated}]`, controller.data, generated), LIKE_NEW).toEqual([]);
    expect(problemsAfterRun(controller, op('delete', generated.length - 1)), LIKE_NEW).toEqual([]);
  });

  it('a theme switch, which draws the list again in the other colours', () => {
    const list = loadedList(STAGE, LIST);
    expect(problemsAfterEach(list, [op('delete', 1)]), LIKE_NEW).toEqual([]);
    const state = list.snapshotState();
    const before = list.data;
    setCanvasTheme(canvasThemes.dark);
    freshStages();
    const rebuilt = withCanvasTarget(STAGE, () => {
      const made = new GraphicalLinkedList();
      made.restoreState(state);
      return made;
    });
    settleLoad(STAGE);
    expect(problemsAt('after the switch', rebuilt.data, before), LIKE_NEW).toEqual([]);
    expect(problemsAfterEach(rebuilt, [op('insert', 55, 1), op('append', 20)]), LIKE_NEW).toEqual(
      []
    );
  });
});

it('two lists run in turn without touching each other', () => {
  const ours = loadedList(STAGE, LIST);
  const theirs = loadedList(SECOND_STAGE, [3, 1, 2]);
  playOut(onList(theirs, op('append', 9), SECOND_STAGE));
  playOut(onList(ours, op('delete', 2)));
  playOut(onList(theirs, op('delete', 0), SECOND_STAGE));
  expect(theirs.data, '[3, 1, 2], then append(9), delete(0)').toEqual([1, 2, 9]);
  expect(problemsAt('the first list, after both ran', ours.data, [10, 20, 20]), LIKE_NEW).toEqual(
    []
  );
});
