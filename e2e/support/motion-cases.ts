import { HASH_CHAIN_MOTION_CASES } from './hash-chain-motion-cases';
import { HASH_SWITCH_MOTION_CASES } from './hash-switch-motion-cases';
import { chainLink, describeFilledChains, type FilledChains } from './hash-table-chains';
import { type FilledBuckets, hashTableLink, type ProbingStrategy, table as describeTable } from './hash-table-checks';
import { HASH_TABLE_MOTION_CASES } from './hash-table-motion-cases';
import { heapLink } from './heap-checks';
import { HEAP_MOTION_CASES } from './heap-motion-cases';
import type { HeapOrder } from './heap-page';
import { VISUALISER_CASES, type VisualiserOperation, type VisualiserTopic } from './visualiser-cases';
import { caseSegment } from './visualiser-recording';

/**
 * The runs of the binary search tree, AVL tree, linked list, sorting, heap and hash table pages that
 * visualiser-motion.spec.ts reads part of the way through their steps: every one of visualiser-cases.ts' runs of theirs,
 * heap-motion-cases.ts' runs of the heap page, hash-table-motion-cases.ts', hash-chain-motion-cases.ts' and
 * hash-switch-motion-cases.ts' of the hash table page, longer sessions of
 * several operations on one page, in both themes, since an operation starts from whatever the last one left behind, and
 * runs on a phone, where the stage has to zoom to fit what is drawn.
 */

type MotionTopic = VisualiserTopic | 'heaps' | 'hash-tables';

export interface MotionCase {
  topic: MotionTopic;
  /** The recording's file name, under e2e/fixtures/visualiser-motion/<topic>/. */
  name: string;
  theme: 'light' | 'dark';
  /** 1440x900, or a 390x844 phone. */
  screen: 'desktop' | 'phone';
  /** The values the page opens with; [] opens it empty. */
  data: number[];
  /** Only on a heap: the order it opens in, which its share link names. */
  order?: HeapOrder;
  /** Only on a hash table: which bucket each of `data`'s keys is in, and which buckets are DEL. */
  table?: FilledBuckets;
  /** Only on a hash table that uses separate chaining: each bucket's keys. Its share link opens the same chains. */
  chains?: FilledChains;
  /** Only on a hash table that doesn't use linear probing: how it probes, which its share link names. */
  strategy?: Exclude<ProbingStrategy, 'linear'>;
  /** Run one after another on the same page. Every one of them is read. */
  operations: VisualiserOperation[];
}

const op = (command: string, ...args: number[]): VisualiserOperation => ({ command, args });

const TOPICS: VisualiserTopic[] = ['binary-search-trees', 'avl-trees', 'linked-lists', 'sorting-algorithms'];

/** They put bars on the page or take them off without a run, so there is no slider to move. */
const SORTING_WITHOUT_A_RUN = ['append', 'delete'];

const SINGLE: MotionCase[] = VISUALISER_CASES.filter(({ topic, operation }) => TOPICS.includes(topic) && !(topic === 'sorting-algorithms' && SORTING_WITHOUT_A_RUN.includes(operation.command))).map(({ topic, name, data, before, operation }) => ({
  topic,
  name,
  theme: 'light',
  screen: 'desktop',
  data,
  operations: [...before, operation],
}));

type Session = Omit<MotionCase, 'theme' | 'screen'>;

const TREE_SESSIONS: Session[] = [
  {
    topic: 'binary-search-trees',
    name: 'every-operation-in-turn',
    data: [50, 30, 20, 40, 70, 60, 80],
    operations: [op('insert', 65), op('delete', 30), op('rotateLeft', 50), op('rotateRight', 70), op('inorderTraversal'), op('insert', 65), op('delete', 99)],
  },
  {
    topic: 'binary-search-trees',
    name: 'rotate-and-back',
    data: [50, 30, 70, 80],
    operations: [op('rotateLeft', 70), op('rotateRight', 80), op('preorderTraversal')],
  },
  {
    topic: 'binary-search-trees',
    name: 'delete-the-root-then-insert-where-a-node-was',
    data: [50, 30, 70, 60, 55, 80],
    operations: [op('delete', 50), op('insert', 58), op('postorderTraversal'), op('delete', 30), op('insert', 30)],
  },
  {
    topic: 'binary-search-trees',
    name: 'down-to-empty-and-up-again',
    data: [20, 10, 30],
    operations: [op('delete', 20), op('delete', 10), op('delete', 30), op('inorderTraversal'), op('rotateLeft', 30), op('insert', 7), op('insert', 4), op('rotateRight', 7)],
  },
];

const AVL_SESSIONS: Session[] = [
  {
    topic: 'avl-trees',
    name: 'rotate-every-way-in-turn',
    data: [30, 20],
    operations: [op('insert', 10), op('insert', 40), op('insert', 50), op('insert', 45), op('insert', 15), op('insert', 12), op('inorderTraversal')],
  },
  {
    topic: 'avl-trees',
    name: 'delete-the-root-then-insert-it-again',
    data: [50, 30, 20, 40, 70, 60, 80],
    operations: [op('delete', 50), op('insert', 50), op('delete', 60), op('insert', 60), op('preorderTraversal')],
  },
  {
    topic: 'avl-trees',
    name: 'delete-until-both-sides-rotate',
    data: [50, 20, 10, 30, 40, 70, 60, 80, 90],
    operations: [op('delete', 10), op('delete', 99), op('delete', 60), op('delete', 50), op('insert', 80), op('delete', 20)],
  },
  {
    topic: 'avl-trees',
    name: 'down-to-empty-and-up-again',
    data: [20, 10, 30],
    operations: [op('delete', 20), op('delete', 10), op('delete', 30), op('postorderTraversal'), op('delete', 30), op('insert', 7), op('insert', 4), op('insert', 5)],
  },
];

const LIST_SESSIONS: Session[] = [
  {
    topic: 'linked-lists',
    name: 'every-operation-in-turn',
    data: [10, 20, 30],
    operations: [op('append', 40), op('prepend', 5), op('insert', 15, 2), op('search', 30), op('delete', 5), op('delete', 0), op('append', 50)],
  },
  {
    topic: 'linked-lists',
    name: 'emptied-then-built-again',
    data: [10, 20],
    operations: [op('delete', 1), op('delete', 0), op('search', 10), op('append', 7), op('delete', 0), op('prepend', 7), op('delete', 0), op('insert', 7, 0), op('insert', 8, 1)],
  },
  {
    topic: 'linked-lists',
    name: 'repeated-values-at-both-ends',
    data: [0, 99, 0],
    operations: [op('prepend', 99), op('append', 0), op('search', 0), op('insert', 0, 2), op('delete', 0), op('search', 7)],
  },
  {
    topic: 'linked-lists',
    name: 'insert-where-a-node-was-deleted',
    data: [10, 20, 30, 40],
    operations: [op('delete', 2), op('insert', 30, 2), op('search', 30), op('delete', 3)],
  },
];

const SORTING_SESSIONS: Session[] = [
  {
    topic: 'sorting-algorithms',
    name: 'every-sort-in-turn',
    data: [30, 10, 40, 20, 10],
    operations: [op('quick'), op('merge'), op('bubble'), op('insertion'), op('selection')],
  },
  {
    topic: 'sorting-algorithms',
    name: 'each-sort-after-another-and-again',
    data: [20, 30, 10],
    operations: [op('merge'), op('merge'), op('quick'), op('quick'), op('selection'), op('insertion'), op('bubble')],
  },
];

/**
 * Runs that make a tree or a list wider or taller than it was, some on a list too long for a phone, and sorts that
 * use the row below or the pointers.
 */
const PHONE_RUNS = ['insert-15-on-full-7', 'insert-85-on-full-7', 'insert-99-on-chain', 'insert-60-on-20-10-40-30-50', 'delete-48-on-wide', 'append-40-on-10-20-30', 'prepend-5-on-10-20-30', 'delete-10-on-long-list', 'merge-mixed', 'merge-long', 'quick-mixed'];

const THEMES = ['light', 'dark'] as const;

export const MOTION_CASES: MotionCase[] = [
  ...SINGLE,
  ...SINGLE.filter(({ name }) => PHONE_RUNS.includes(name)).map((c): MotionCase => ({ ...c, name: `phone-${c.name}`, screen: 'phone' })),
  ...[...TREE_SESSIONS, ...AVL_SESSIONS, ...LIST_SESSIONS, ...SORTING_SESSIONS].flatMap((session) => THEMES.map((theme) => ({ ...session, name: `session-${session.name}-${theme}`, theme, screen: 'desktop' as const }))),
  ...HEAP_MOTION_CASES,
  ...HASH_TABLE_MOTION_CASES,
  ...HASH_CHAIN_MOTION_CASES,
  ...HASH_SWITCH_MOTION_CASES,
];

/** The share link a case opens with, after /visualiser/<topic>/. */
export const linkOf = ({ topic, data, order, table, chains, strategy }: MotionCase): string => {
  if (topic === 'hash-tables') {
    if (chains) return chainLink(chains);
    if (!table) throw new Error(`a hash table case needs its buckets: [${data.join(', ')}]`);
    return hashTableLink(table, strategy);
  }
  if (topic !== 'heaps') return caseSegment({ topic, data });
  if (!order) throw new Error(`a heap case needs its order: [${data.join(', ')}]`);
  return heapLink(order, data);
};

/** How a case reads in failure messages. */
export const describeMotionCase = ({ topic, data, order, table, chains, strategy, theme, screen, operations }: MotionCase): string =>
  `/visualiser/${topic} ${order ? `${order}-heap ` : ''}${strategy ? `${strategy} ` : ''}${chains ? 'chained ' : ''}[${table ? describeTable(table) : chains ? describeFilledChains(chains) : data.join(', ')}] on a ${screen} in the ${theme} theme, then ${operations.map(({ command, args }) => `${command}(${args.join(', ')})`).join(', ')}`;

const SCREENS = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};

/** The browser a case is played in. */
export const browserFor = ({ theme, screen }: MotionCase) => ({ ...SCREENS[screen], colorScheme: theme });
