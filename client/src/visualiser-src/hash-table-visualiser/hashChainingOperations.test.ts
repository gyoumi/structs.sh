// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HashOp } from '@/Services/challenges/challenges';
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
  arrowOverlaps,
  bucketCentre,
  chained,
  chains,
  describeChains,
  drawnChains,
  drawnNodes,
  expectedNodeCentre,
  markerAt,
  markerOverlaps,
  pictureOfChains,
  setUpChainingEnvironment,
  strokeName,
  wasmChainRun,
  type Chains,
} from '@/test/hashChains';
import GraphicalHashTable from './data-structure/GraphicalHashTable';

/**
 * Separate chaining's step player (docs/hash-table-v2.md, step 1c, "The plan", "Each step"):
 * GraphicalHashTable restored from `{ strategy: 'chaining', chains }`, each operation played
 * through VisualiserController and read back from the drawing at every stop. Every ChainStep is
 * one timestamped step except unlink, which is two. Needs `pnpm run challenges` first.
 *
 * The table every case starts from: bucket 0 holds 0 → 11 → 22, bucket 1 holds 12 → 23 → 34,
 * bucket 2 holds 13 → 24, bucket 5 holds 16 and bucket 6 holds 17, so bucket 1's markers and
 * delete arc have full rows above and below them.
 */

setUpChainingEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

const START = chains({ 0: [0, 11, 22], 1: [12, 23, 34], 2: [13, 24], 5: [16], 6: [17] });

/** The C statement on each line a step highlights, from the plan's code. */
const STATEMENTS: Record<HashOp['kind'], Record<number, string>> = {
  insert: {
    2: 'int i = key % ht->size;',
    6: 'if (curr->key == key) {',
    7: 'return;',
    14: 'ht->chains[i] = new;',
    16: 'last->next = new;',
  },
  search: {
    2: 'int i = key % ht->size;',
    5: 'if (curr->key == key) {',
    6: 'return true;',
    10: 'return false;',
  },
  delete: {
    2: 'int i = key % ht->size;',
    5: 'while (curr != NULL && curr->key != key) {',
    10: 'return;',
    13: 'ht->chains[i] = curr->next;',
    15: 'prev->next = curr->next;',
    17: 'free(curr);',
  },
};

type Kind = 'computeHash' | 'visit' | 'append' | 'alreadyPresent' | 'found' | 'notFound' | 'unlink';

type Case = {
  label: string;
  op: HashOp;
  /** The ChainStep kinds the wasm should log (a fixture check). */
  kinds: Kind[];
  /** The line each stop highlights: one per step, two for unlink. */
  lines: number[];
  /** The chains after the operation. */
  end: Chains;
};

const ins = (key: number): HashOp => ({ kind: 'insert', key });
const find = (key: number): HashOp => ({ kind: 'search', key });
const del = (key: number): HashOp => ({ kind: 'delete', key });
const withBucket = (bucket: number, keys: number[]) =>
  START.map((chain, b) => (b === bucket ? keys : [...chain]));

const V = 'visit' as const;

const CASES: Case[] = [
  {
    label: 'insert 7 into the empty bucket 7',
    op: ins(7),
    kinds: ['computeHash', 'append'],
    lines: [2, 14],
    end: withBucket(7, [7]),
  },
  {
    label: 'insert 27 appends to bucket 5’s one node',
    op: ins(27),
    kinds: ['computeHash', V, 'append'],
    lines: [2, 6, 16],
    end: withBucket(5, [16, 27]),
  },
  {
    label: 'insert 45 appends to bucket 1’s three nodes',
    op: ins(45),
    kinds: ['computeHash', V, V, V, 'append'],
    lines: [2, 6, 6, 6, 16],
    end: withBucket(1, [12, 23, 34, 45]),
  },
  {
    label: 'insert 12, already bucket 1’s first node',
    op: ins(12),
    kinds: ['computeHash', V, 'alreadyPresent'],
    lines: [2, 6, 7],
    end: START,
  },
  {
    label: 'insert 34, already bucket 1’s last node',
    op: ins(34),
    kinds: ['computeHash', V, V, V, 'alreadyPresent'],
    lines: [2, 6, 6, 6, 7],
    end: START,
  },
  {
    label: 'search 12 found at bucket 1’s first node',
    op: find(12),
    kinds: ['computeHash', V, 'found'],
    lines: [2, 5, 6],
    end: START,
  },
  {
    label: 'search 23 found at bucket 1’s middle node',
    op: find(23),
    kinds: ['computeHash', V, V, 'found'],
    lines: [2, 5, 5, 6],
    end: START,
  },
  {
    label: 'search 34 found at bucket 1’s last node',
    op: find(34),
    kinds: ['computeHash', V, V, V, 'found'],
    lines: [2, 5, 5, 5, 6],
    end: START,
  },
  {
    label: 'search 9 misses at the empty bucket 9',
    op: find(9),
    kinds: ['computeHash', 'notFound'],
    lines: [2, 10],
    end: START,
  },
  {
    label: 'search 56 walks bucket 1 to its end and misses',
    op: find(56),
    kinds: ['computeHash', V, V, V, 'notFound'],
    lines: [2, 5, 5, 5, 10],
    end: START,
  },
  {
    label: 'delete 17, bucket 6’s only node',
    op: del(17),
    kinds: ['computeHash', V, 'unlink'],
    lines: [2, 5, 13, 17],
    end: withBucket(6, []),
  },
  {
    label: 'delete 12, the first of bucket 1’s three',
    op: del(12),
    kinds: ['computeHash', V, 'unlink'],
    lines: [2, 5, 13, 17],
    end: withBucket(1, [23, 34]),
  },
  {
    label: 'delete 23, bucket 1’s middle node',
    op: del(23),
    kinds: ['computeHash', V, V, 'unlink'],
    lines: [2, 5, 5, 15, 17],
    end: withBucket(1, [12, 34]),
  },
  {
    label: 'delete 34, bucket 1’s last node',
    op: del(34),
    kinds: ['computeHash', V, V, V, 'unlink'],
    lines: [2, 5, 5, 5, 15, 17],
    end: withBucket(1, [12, 23]),
  },
  {
    label: 'delete 67 walks bucket 1 to its end and misses',
    op: del(67),
    kinds: ['computeHash', V, V, V, 'notFound'],
    lines: [2, 5, 5, 5, 10],
    end: START,
  },
  {
    label: 'delete 10 misses at the empty bucket 10',
    op: del(10),
    kinds: ['computeHash', 'notFound'],
    lines: [2, 10],
    end: START,
  },
];

const bucketOf = (key: number) => key % 11;

type Stop = { label: string; line: number; position: number | null; kind: Kind; half?: 1 | 2 };

/** The stops a case should make, in order: one per wasm step, and two for unlink. */
const stopsOf = (c: Case): Stop[] => {
  const { steps } = wasmChainRun(START, c.op);
  return steps
    .flatMap((step): Omit<Stop, 'line'>[] => {
      const position = 'position' in step ? step.position : null;
      const at = position === null ? '' : ` at position ${position}`;
      if (step.kind === 'unlink')
        return [
          { label: `unlink${at} (relink)`, kind: step.kind, position, half: 1 as const },
          { label: `unlink${at} (free)`, kind: step.kind, position, half: 2 as const },
        ];
      return [{ label: `${step.kind}${at}`, kind: step.kind, position }];
    })
    .map((stop, i) => ({ ...stop, line: c.lines[i] }));
};

/**
 * What a stop should show, as text: the line and its statement, where curr (and in delete, prev)
 * is, the operation's bucket's colour, the colour of the node the step is on, and that no other
 * bucket is lit. Fields the plan leaves open at a stop are left out.
 */
const describeStop = (c: Case, stop: Stop, read: boolean, code: string, line: number | null) => {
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
      return drawn ? strokeName(drawn.stroke) : '<no shown node there>';
    });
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
      if (stop.half === 2) {
        curr('hidden');
        prev('hidden');
      }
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

const describeOp = ({ kind, key }: HashOp) => `${kind}(${key})`;

const runCase = (c: Case) => {
  const hashTable = new GraphicalHashTable();
  hashTable.restoreState(chained(START));
  const producer = hashTable[c.op.kind](c.op.key);
  return { hashTable, producer };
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
      describeChains(c.end)
    );
  });

  it('updates the state to the chains after the operation', () => {
    const { hashTable } = runCase(c);
    expect(
      hashTable.snapshotState(),
      `${name}: snapshotState() after the call should be { strategy: 'chaining', chains } with the chains after it`
    ).toEqual(chained(c.end));
    expect(
      hashTable.data,
      `${name}: data should be the keys bucket by bucket, each chain from its start`
    ).toEqual(c.end.flat());
  });

  it('stops once per step (twice for unlink), each on the plan’s line, with curr, prev and colours as the plan says', () => {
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
      `${name}: controller.stepTimes (one stop per step, two for unlink): ${show(controller.stepTimes)}`
    ).toBe(stops.length);
    const got = stops.map((stop, i) => {
      controller.seekTime(controller.stepTimes[i]);
      return describeStop(c, stop, true, controller.code, controller.currentLine);
    });
    const want = stops.map((stop) => describeStop(c, stop, false, '', null));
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
    ).toEqual(describeChains(c.end));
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
    const centre = bucketCentre(b);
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
