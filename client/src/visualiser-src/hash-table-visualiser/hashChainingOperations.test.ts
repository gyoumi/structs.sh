// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { CURRENT, PREV } from '@/visualiser-src/linked-list-visualiser/util/constants';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  boxGeometry,
  play,
  resetCanvases,
  show,
  stepBothWaysProblems,
  validBox,
  withFrameClock,
} from '@/test/hashTableVisualiser';
import { bucketRole, litRoles } from '@/test/hashTableLook';
import {
  allChainLayoutProblems,
  allInk,
  arrowOverlaps,
  chainColours,
  chained,
  chains,
  describeChains,
  drawnBucketArrowStart,
  drawnBucketCentre,
  drawnChains,
  drawnNodes,
  expectedNodeCentre,
  markerAt,
  markerOverlaps,
  pictureOfChains,
  setUpChainingEnvironment,
  themeColourName,
  wasmChainRun,
} from '@/test/hashChains';
import {
  CASES,
  START,
  STATEMENTS,
  bucketOf,
  describeOp,
  runCase,
  stopsOf,
  withBucket,
  type ChainCase,
  type ChainStop,
} from '@/test/hashChainCases';
import GraphicalHashTable from './data-structure/GraphicalHashTable';

/**
 * Separate chaining's step player (docs/hash-table-v2.md, step 1c, "The plan", "Each step"):
 * GraphicalHashTable restored from `{ strategy: 'chaining', chains }`, each operation played
 * through VisualiserController and read back from the drawing at every stop. Every ChainStep is
 * one timestamped step except unlink, which is two, and an operation that ends at found,
 * alreadyPresent, append or notFound gets one more, the settle step. The cases and the table they
 * start from are in @/test/hashChainCases; the settle step's own checks are in
 * hashChainingSettle.test.ts. Needs `pnpm run challenges` first.
 */

setUpChainingEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

/**
 * What a stop should show, as text: the line and its statement, where curr (and in delete, prev)
 * is, the operation's bucket's colour, the colour of the node the step is on (every node's, once
 * the operation has settled), and that no other bucket is lit. Fields the plan leaves open at a
 * stop are left out.
 */
const describeStop = (
  c: ChainCase,
  stop: ChainStop,
  mode: 'actual' | 'expected',
  code: string,
  line: number | null
) => {
  const read = mode === 'actual';
  const b = bucketOf(c.op.key);
  const isDelete = c.op.kind === 'delete';
  const statement = read
    ? line === null
      ? '<no line>'
      : (code.split('\n')[line - 1] ?? '<past the end>').trim()
    : STATEMENTS[c.op.kind][stop.line];
  const parts = [`line ${read ? line : stop.line} "${statement}"`];
  const p = stop.position;
  const field = (name: string, want: string, got: () => string) =>
    parts.push(`${name} ${read ? got() : want}`);
  const curr = (want: string) => field('curr', want, () => markerAt(CURRENT));
  const prev = (want: string) => field('prev', want, () => markerAt(PREV));
  const bucket = (want: string) => field(`bucket ${b}`, want, () => bucketRole(b));
  const node = (position: number, want: string) =>
    field(`node ${position}`, want, () => {
      const drawn = drawnNodes(b)[position];
      return drawn ? themeColourName(drawn.stroke) : '<no shown node there>';
    });
  const everyNodeInk = () =>
    field(`bucket ${b}'s nodes (key: stroke, text)`, show(allInk(c.expectedChains[b])), () =>
      show(chainColours(b))
    );
  switch (stop.kind) {
    case 'computeHash':
      curr('hidden');
      if (isDelete) prev('hidden');
      bucket('compare');
      break;
    case 'visit':
      curr(`${b}#${p}`);
      if (isDelete) prev(p === 0 ? 'hidden' : `${b}#${(p ?? 0) - 1}`);
      node(p ?? 0, START[b][p ?? 0] === c.op.key ? 'accent' : 'danger');
      break;
    case 'alreadyPresent':
    case 'found':
      curr(`${b}#${p}`);
      bucket('accent');
      node(p ?? 0, 'accent');
      break;
    case 'append':
      bucket('accent');
      node(p ?? 0, 'accent');
      break;
    case 'notFound':
      curr('hidden');
      if (isDelete) prev('hidden');
      bucket('danger');
      break;
    case 'unlink':
      if (stop.unlinkPhase === 'free') {
        curr('hidden');
        prev('hidden');
        everyNodeInk();
      }
      break;
    case 'settle':
      curr('hidden');
      prev('hidden');
      bucket(stop.settledKind === 'notFound' ? 'danger' : 'accent');
      everyNodeInk();
      break;
    default:
      break;
  }
  field('other lit buckets', '{}', () => {
    const others = Object.entries(litRoles()).filter(([index]) => Number(index) !== b);
    return show(Object.fromEntries(others));
  });
  return `stop ${stop.label}: ${parts.join('; ')}`;
};

const contains = (box: DrawingBounds | null | undefined, x: number, y: number) =>
  !!box && x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;

describe.each(CASES)('chaining: $label', (c) => {
  const name = `chains ${pictureOfChains(START)}, ${describeOp(c.op)}`;

  it('fixture check: the wasm logs the expected steps and chains', () => {
    const wasm = wasmChainRun(START, c.op);
    expect(
      wasm.steps.map((s) => s.kind),
      `fixture check: wasm step kinds for ${name}`
    ).toEqual(c.kinds);
    expect(describeChains(wasm.chains), `fixture check: wasm chains after ${name}`).toEqual(
      describeChains(c.expectedChains)
    );
  });

  it('updates the state to the chains after the operation', () => {
    const { hashTable } = runCase(c);
    expect(
      hashTable.snapshotState(),
      `${name}: snapshotState() after the call should be { strategy: 'chaining', chains } with the chains after it`
    ).toEqual(chained(c.expectedChains));
    expect(
      hashTable.data,
      `${name}: data should be the keys bucket by bucket, each chain from its start`
    ).toEqual(c.expectedChains.flat());
  });

  it('stops once per step (twice for unlink, plus the settle step after found, alreadyPresent, append or notFound), each on the plan’s line, with curr, prev and colours as the plan says', () => {
    const { producer } = runCase(c);
    const stops = stopsOf(c);
    const timestamped = producer.allRunners.filter((r) => r.isTimestamped).map((r) => r.line);
    expect(
      timestamped,
      `${name}: the line of each timestamped RunnerInfo (${stops.map((s) => s.label).join(', ')})`
    ).toEqual(c.lines);
    const controller = play(producer);
    expect(
      controller.stepTimes.length,
      `${name}: controller.stepTimes (one stop per step, two for unlink, one more to settle after found, alreadyPresent, append or notFound; want ${stops.map((s) => s.label).join(', ')}): ${show(controller.stepTimes)}`
    ).toBe(stops.length);
    const got = stops.map((stop, i) => {
      controller.seekTime(controller.stepTimes[i]);
      return describeStop(c, stop, 'actual', controller.code, controller.currentLine);
    });
    const want = stops.map((stop) => describeStop(c, stop, 'expected', '', null));
    expect(got, `${name}: what each stop shows`).toEqual(want);
  });

  it('keeps curr, prev and the delete arc clear of the other rows at every stop', () => {
    const { producer } = runCase(c);
    const controller = play(producer);
    const b = bucketOf(c.op.key);
    const problems = controller.stepTimes.flatMap((t, i) => {
      controller.seekTime(t);
      return [...markerOverlaps(b), ...arrowOverlaps(b)].map((p) => `stop ${i}: ${p}`);
    });
    expect(
      problems,
      `${name}: markers and arrows of bucket ${b}'s row overlapping other rows`
    ).toEqual([]);
  });

  it('ends with the chains after the operation drawn closed up, and seekTime(0) shows the table before it', () => {
    const { producer } = runCase(c);
    const controller = play(producer);
    controller.finish();
    expect(
      drawnChains(),
      `${name}: after finish(), each bucket's shown keys in order by x`
    ).toEqual(describeChains(c.expectedChains));
    expect(allChainLayoutProblems(), `${name}: after finish(), where the chains are drawn`).toEqual(
      []
    );
    controller.seekTime(0);
    expect(
      drawnChains(),
      `${name}: seekTime(0) should show the chains before the operation`
    ).toEqual(describeChains(START));
    expect(allChainLayoutProblems(), `${name}: seekTime(0), where the chains are drawn`).toEqual(
      []
    );
    expect(litRoles(), `${name}: seekTime(0), lit buckets (index: role)`).toEqual({});
    expect(
      { curr: markerAt(CURRENT), prev: markerAt(PREV) },
      `${name}: seekTime(0), the curr and prev markers`
    ).toEqual({ curr: 'hidden', prev: 'hidden' });
  });

  it('gives every step the whole table as bounds, and focuses the bucket, then the node curr is on', () => {
    const { producer } = runCase(c);
    const b = bucketOf(c.op.key);
    const runners = producer.allRunners;
    const boxes = Array.from({ length: 11 }, (_, i) => boxGeometry(i));
    const problems = runners.flatMap((r, i) => {
      const issues: string[] = [];
      if (!validBox(r.bounds))
        issues.push(`RunnerInfo ${i} bounds ${show(r.bounds)} should have positive size`);
      if (!validBox(r.focus))
        issues.push(`RunnerInfo ${i} focus ${show(r.focus)} should have positive size`);
      const outside = boxes.flatMap((box, k) =>
        box &&
        contains(r.bounds, box.x, box.y) &&
        contains(r.bounds, box.x + box.width, box.y + box.height)
          ? []
          : [k]
      );
      if (outside.length)
        issues.push(
          `RunnerInfo ${i} bounds ${show(r.bounds)} should hold every bucket; buckets outside: ${show(outside)}`
        );
      return issues;
    });
    expect(problems, `${name}: bounds and focus of each RunnerInfo`).toEqual([]);
    const stops = stopsOf(c);
    const timestamped = runners.filter((r) => r.isTimestamped);
    const centre = drawnBucketCentre(b);
    const focusProblems = stops.flatMap((stop, i) => {
      const { focus } = timestamped[i] ?? {};
      if (stop.kind === 'computeHash' && centre && !contains(focus, centre.x, centre.y))
        return [
          `stop ${stop.label}: focus ${show(focus)} should hold bucket ${b}'s centre ${show(centre)}`,
        ];
      if (stop.kind === 'visit') {
        const node = expectedNodeCentre(b, stop.position ?? 0);
        if (node && !contains(focus, node.x, node.y))
          return [
            `stop ${stop.label}: focus ${show(focus)} should hold node ${stop.position}'s centre ${show(node)}`,
          ];
      }
      return [];
    });
    expect(focusProblems, `${name}: the focus of each timestamped step`).toEqual([]);
  });
});

describe('chaining: stepping', () => {
  it('stepForwards() stops at each next stop and stepBackwards() returns to the stop before (search 34)', () => {
    withFrameClock(() => {
      const hashTable = new GraphicalHashTable();
      hashTable.restoreState(chained(START));
      const controller = play(hashTable.search(34));
      expect(
        stepBothWaysProblems(controller, 3),
        `chains ${pictureOfChains(START)}, search(34): from 0, three stepForwards() presses then three stepBackwards(); stepTimes ${show(controller.stepTimes)}`
      ).toEqual([]);
    });
  });

  it('a second operation starts from the first one’s result (insert 45, then delete 23)', () => {
    const hashTable = new GraphicalHashTable();
    hashTable.restoreState(chained(START));
    play(hashTable.insert(45)).finish();
    const controller = play(hashTable.delete(23));
    controller.finish();
    const want = withBucket(1, [12, 34, 45]);
    expect(
      drawnChains(),
      `chains ${pictureOfChains(START)}, insert(45), delete(23): shown keys after both`
    ).toEqual(describeChains(want));
    expect(allChainLayoutProblems(), 'insert(45), delete(23): where the chains are drawn').toEqual(
      []
    );
    expect(hashTable.snapshotState(), 'insert(45), delete(23): snapshotState()').toEqual(
      chained(want)
    );
  });
});

describe('chaining: deleting a chain’s head', () => {
  const fmt = (p: { x: number; y: number } | null) =>
    p
      ? `(${Math.round(p.x * 100) / 100}, ${Math.round(p.y * 100) / 100})`
      : 'no shown bucket arrow';

  it.each([
    { label: 'delete 0, head of bucket 0’s 0 → 11 → 22', startChains: START, key: 0 },
    { label: 'delete 12, head of bucket 1’s 12 → 23 → 34', startChains: START, key: 12 },
    {
      label: 'delete 9, head of bucket 9’s 9 → 20 → 31',
      startChains: chains({ 9: [9, 20, 31] }),
      key: 9,
    },
  ])(
    '$label: the bucket arrow curves to the next node from where it starts at rest',
    ({ startChains, key }) => {
      const b = bucketOf(key);
      const name = `chains ${pictureOfChains(startChains)}, delete(${key})`;
      const hashTable = new GraphicalHashTable();
      hashTable.restoreState(chained(startChains));
      const controller = play(hashTable.delete(key));
      controller.seekTime(0);
      const rest = drawnBucketArrowStart(b);
      expect(
        controller.stepTimes.length,
        `${name}: stops computeHash, visit at position 0, unlink (relink), unlink (free); stepTimes ${show(controller.stepTimes)}`
      ).toBe(4);
      controller.seekTime(controller.stepTimes[2]);
      const curved = drawnBucketArrowStart(b);
      const off =
        !rest || !curved || Math.abs(curved.x - rest.x) > 0.5 || Math.abs(curved.y - rest.y) > 0.5;
      expect(
        off ? `starts at ${fmt(curved)}` : 'starts where it does at rest',
        `${name}, at the end of the first unlink step (pointHeadToNext: bucket ${b}'s arrow curves to node 1): the bucket arrow's first point (its M x,y) should be its at-rest start ${fmt(rest)}, the bucket box's right edge level with its centre, within 0.5; actual start ${fmt(curved)}`
      ).toBe('starts where it does at rest');
    }
  );
});
