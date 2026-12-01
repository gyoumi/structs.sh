// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HashOp } from '@/Services/challenges/challenges';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { nodeWidth } from '@/visualiser-src/common/settings';
import { CURRENT, PREV } from '@/visualiser-src/linked-list-visualiser/util/constants';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  boxGeometry,
  CAPACITY,
  indexElement,
  K,
  pictureOf,
  resetCanvases,
  show,
  slotElements,
  table,
} from '@/test/hashTableVisualiser';
import { bucketRole } from '@/test/hashTableLook';
import {
  allChainLayoutProblems,
  bucketArrowShown,
  chained,
  chains,
  describeChains,
  drawnBucketCentre,
  drawnChains,
  drawnNodes,
  indexCentre,
  markerAt,
  pictureOfChains,
  setUpChainingEnvironment,
  themeColourName,
} from '@/test/hashChains';
import GraphicalHashTable from './data-structure/GraphicalHashTable';

/**
 * A chained table as drawn and held by GraphicalHashTable (docs/hash-table-v2.md, step 1c, "The
 * plan": "Layout", "Code", "State and share links"): restoreState({ strategy: 'chaining', chains })
 * draws buckets in a column, each bucket's number to its left and its chain running right, level
 * with it. Linear tables keep working. The operations are in hashChainingOperations.test.ts.
 * Needs `pnpm run challenges` first.
 */

setUpChainingEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

const THREE_CHAINS = chains({ 0: [11], 1: [12, 23, 34], 2: [13, 24], 5: [16] });
const LONGEST = chains({ 0: [0, 11, 22, 33, 44, 55, 66, 77, 88, 99] });

const restoreChainedTable = (c: number[][]) => {
  const hashTable = new GraphicalHashTable();
  hashTable.restoreState(chained(c));
  return hashTable;
};

describe('a chained table restored from { strategy: "chaining", chains }', () => {
  it.each([
    { label: 'three chains of different lengths', c: THREE_CHAINS },
    { label: 'no keys', c: chains() },
    { label: 'the longest chain, 0 → 11 → … → 99 in bucket 0', c: LONGEST },
  ])('holds and draws $label', ({ c }) => {
    const name = `restoreState(chaining ${pictureOfChains(c)})`;
    const hashTable = restoreChainedTable(c);
    expect(hashTable.snapshotState(), `${name}: snapshotState()`).toEqual(chained(c));
    expect(
      hashTable.data,
      `${name}: data, the keys bucket by bucket, each chain from its start`
    ).toEqual(c.flat());
    expect(drawnChains(), `${name}: each bucket's shown keys in order by x`).toEqual(
      describeChains(c)
    );
    expect(allChainLayoutProblems(), `${name}: where the chains are drawn`).toEqual([]);
    expect(
      Array.from({ length: CAPACITY }, (_, b) => bucketArrowShown(b)),
      `${name}: whether each bucket's [data-hash-bucket-arrow] is shown (only for a bucket with nodes)`
    ).toEqual(c.map((keys) => keys.length > 0));
  });

  it('snapshotState() returns a copy that callers cannot use to change the table', () => {
    const hashTable = restoreChainedTable(THREE_CHAINS);
    const snapshot = hashTable.snapshotState() as { chains: number[][] };
    expect(
      hashTable.snapshotState(),
      `restoreState(chaining ${pictureOfChains(THREE_CHAINS)}): snapshotState()`
    ).toEqual(chained(THREE_CHAINS));
    snapshot.chains[1].push(45);
    snapshot.chains[0] = [];
    expect(
      hashTable.snapshotState(),
      `restoreState(chaining ${pictureOfChains(THREE_CHAINS)}), then changing the returned chains: snapshotState() should be unchanged`
    ).toEqual(chained(THREE_CHAINS));
  });

  it('draws one bucket group per bucket, in a column: same x, y increasing in bucket order, nodeWidth squares', () => {
    restoreChainedTable(THREE_CHAINS);
    const indices = slotElements().map((el) => el.getAttribute('data-hash-slot'));
    expect(
      [...indices].sort((a, b) => Number(a) - Number(b)),
      `chained table: one [data-hash-slot] group per bucket "0".."10"; found ${show(indices)}`
    ).toEqual(Array.from({ length: CAPACITY }, (_, i) => String(i)));
    const boxes = Array.from({ length: CAPACITY }, (_, b) => boxGeometry(b));
    const problems = boxes.flatMap((box, b) => {
      if (!box) return [`bucket ${b}: no [data-hash-box]`];
      const issues: string[] = [];
      if (box.width !== nodeWidth || box.height !== nodeWidth)
        issues.push(
          `bucket ${b}: box ${box.width} × ${box.height}, want ${nodeWidth} × ${nodeWidth}`
        );
      if (b > 0 && boxes[0] && Math.abs(box.x - boxes[0].x) > 0.5)
        issues.push(`bucket ${b}: box x ${box.x}, want bucket 0's x ${boxes[0].x} (one column)`);
      const above = boxes[b - 1];
      if (above && !(box.y >= above.y + above.height))
        issues.push(
          `bucket ${b}: box top ${box.y} should be below bucket ${b - 1}'s bottom ${above.y + above.height}`
        );
      return issues;
    });
    expect(problems, `chained table: bucket boxes ${show(boxes)}`).toEqual([]);
  });

  it('writes each bucket’s number to the left of its box, level with the box’s centre', () => {
    restoreChainedTable(THREE_CHAINS);
    const problems = Array.from({ length: CAPACITY }, (_, b) => {
      const label = indexElement(b);
      const box = boxGeometry(b);
      const centre = drawnBucketCentre(b);
      const at = indexCentre(b);
      if (!label || !box || !centre || !at)
        return [`bucket ${b}: missing [data-hash-index] or [data-hash-box]`];
      const issues: string[] = [];
      if ((label.textContent ?? '').trim() !== String(b))
        issues.push(`bucket ${b}: number text "${(label.textContent ?? '').trim()}", want "${b}"`);
      if (!(at.x < box.x) || Math.abs(at.y - centre.y) > 1)
        issues.push(
          `bucket ${b}: number centred at ${show(at)}, want left of the box (x < ${box.x}) and level with its centre (y ${centre.y})`
        );
      return issues;
    }).flat();
    expect(problems, 'chained table: bucket numbers').toEqual([]);
  });

  it('is idle until an operation runs: buckets unlit, nodes in ink, curr and prev hidden', () => {
    restoreChainedTable(THREE_CHAINS);
    const looks = Array.from({ length: CAPACITY }, (_, b) => bucketRole(b));
    expect(
      looks,
      'chained table at rest: each bucket painted as (idle = nodeFill box, ink border)'
    ).toEqual(Array.from({ length: CAPACITY }, () => 'idle'));
    const strokes = THREE_CHAINS.map((_, b) => drawnNodes(b).map((n) => themeColourName(n.stroke)));
    expect(strokes, 'chained table at rest: each node circle stroke, bucket by bucket').toEqual(
      THREE_CHAINS.map((keys) => keys.map(() => 'ink'))
    );
    expect(
      { curr: markerAt(CURRENT), prev: markerAt(PREV) },
      'chained table at rest: markers'
    ).toEqual({
      curr: 'hidden',
      prev: 'hidden',
    });
  });

  it('redraws the same chains in a new theme from its snapshot (a theme switch)', () => {
    const hashTable = restoreChainedTable(THREE_CHAINS);
    const state = hashTable.snapshotState();
    setCanvasTheme(canvasThemes.dark);
    resetCanvases();
    hashTable.restoreState(state);
    const name = `chaining ${pictureOfChains(THREE_CHAINS)}, switched to dark, restoreState(snapshot)`;
    expect(drawnChains(), `${name}: shown keys`).toEqual(describeChains(THREE_CHAINS));
    expect(allChainLayoutProblems(), `${name}: where the chains are drawn`).toEqual([]);
    expect(
      Array.from({ length: CAPACITY }, (_, b) => bucketRole(b)),
      `${name}: buckets painted in the dark theme's idle colours`
    ).toEqual(Array.from({ length: CAPACITY }, () => 'idle'));
  });
});

describe('linear tables keep working beside chaining', () => {
  const SLOTS = table({ 1: K(12), 2: K(23), 10: K(10) });

  it('restoreState(slots) after a chained table draws the linear table again', () => {
    const hashTable = restoreChainedTable(THREE_CHAINS);
    hashTable.restoreState(SLOTS);
    const name = `chaining ${pictureOfChains(THREE_CHAINS)}, then restoreState(${pictureOf(SLOTS)})`;
    expect(hashTable.snapshotState(), `${name}: snapshotState() is the slots again`).toEqual(SLOTS);
    expect(hashTable.data, `${name}: data`).toEqual([12, 23, 10]);
    expect(drawnChains(), `${name}: no chain nodes shown`).toEqual(describeChains(chains()));
  });

  it('restoreState([]) on a chained table (Clear) gives 11 empty linear buckets', () => {
    const hashTable = restoreChainedTable(THREE_CHAINS);
    hashTable.restoreState([]);
    const name = `chaining ${pictureOfChains(THREE_CHAINS)}, then restoreState([])`;
    expect(
      hashTable.snapshotState(),
      `${name}: snapshotState(), a linear table until the picker (3b)`
    ).toEqual(table());
    expect(drawnChains(), `${name}: no chain nodes shown`).toEqual(describeChains(chains()));
  });

  it('a chained table’s operations run separate chaining, not linear probing', () => {
    const hashTable = restoreChainedTable(chains({ 1: [12] }));
    hashTable.insert(23);
    expect(
      hashTable.snapshotState(),
      'chaining {1: [12]}, insert(23): 23 joins bucket 1’s chain (linear probing would put it in bucket 2)'
    ).toEqual(chained(chains({ 1: [12, 23] })));
  });
});

/** The plan's C code, as the code panel should show it. */
const PLAN_CODE: Record<HashOp['kind'], string> = {
  insert: `void insert(HashTable ht, int key) {
    int i = key % ht->size;
    struct node *curr = ht->chains[i];
    struct node *last = NULL;
    while (curr != NULL) {
        if (curr->key == key) {
            return;
        }
        last = curr;
        curr = curr->next;
    }
    struct node *new = newNode(key);
    if (last == NULL) {
        ht->chains[i] = new;
    } else {
        last->next = new;
    }
}`,
  search: `bool search(HashTable ht, int key) {
    int i = key % ht->size;
    struct node *curr = ht->chains[i];
    while (curr != NULL) {
        if (curr->key == key) {
            return true;
        }
        curr = curr->next;
    }
    return false;
}`,
  delete: `void delete(HashTable ht, int key) {
    int i = key % ht->size;
    struct node *prev = NULL;
    struct node *curr = ht->chains[i];
    while (curr != NULL && curr->key != key) {
        prev = curr;
        curr = curr->next;
    }
    if (curr == NULL) {
        return;
    }
    if (prev == NULL) {
        ht->chains[i] = curr->next;
    } else {
        prev->next = curr->next;
    }
    free(curr);
}`,
};

describe('chaining’s C code', () => {
  it.each(['insert', 'search', 'delete'] as const)('%s shows the plan’s C', (kind) => {
    const hashTable = restoreChainedTable(THREE_CHAINS);
    const producer = hashTable[kind](23);
    const lines = (code: string) =>
      code
        .trimEnd()
        .split('\n')
        .map((line) => line.trimEnd());
    expect(
      lines(producer.code),
      `chaining ${pictureOfChains(THREE_CHAINS)}, ${kind}(23): the C in the code panel, line by line`
    ).toEqual(lines(PLAN_CODE[kind]));
  });
});
