import {
  describeListOp,
  type ListOp,
  listSessionWith,
} from '@/Services/compiler/__tests__/listStepsTestKit';
import linkedList from '@/visualiser-src/linked-list-visualiser/c/linked_list.c?session';
import {
  COMPILED,
  type CompareOptions,
  compareTimelines,
  freshStages,
  PAGE,
} from './bstStepParity';
import {
  atRest,
  compareLists,
  compiledProducer,
  compiledSteps,
  describeInput,
  listDrawingOf,
  loadedList,
  onPage,
  playOn,
  runBefore,
} from './listStepParity';

// Whole cases for the LinkedListStepAnimationProducer parity tests: today's
// page and the producer, loaded alike, then one or more operations on both,
// and seeded random lists and operations for them.

/** What the list parity tests compare: the list's drawing and the focus too. */
export const LIST_OPTIONS: Omit<CompareOptions, 'every'> = {
  counted: false,
  drawing: listDrawingOf,
  focused: true,
};

export type CheckedList = {
  /** How many things the page showed at rest, before the first operation and after each. */
  visibleAtRest: number[];
  /** What it should have shown. */
  expectedAtRest: number[];
};

/**
 * Loads `data` on both stages and into a linked_list.c session, runs and
 * finishes `before` on all three, then runs `ops` one after another on that
 * one list, a new producer each, as the page does, comparing each operation
 * all through its animation and the list after it.
 */
export const compareListOperations = async (
  label: string,
  data: number[],
  ops: ListOp[],
  { before = [], every }: { before?: ListOp[]; every?: number } = {}
): Promise<CheckedList> => {
  freshStages();
  const page = loadedList(PAGE, data);
  const list = loadedList(COMPILED, data);
  const session = await listSessionWith(label, linkedList, data);
  before.forEach((op) => runBefore(page, list, session, op));
  const rest = [atRest(page)];
  ops.forEach((op, i) => {
    const earlier = [...before, ...ops.slice(0, i)];
    const context = `${label}: operation ${i + 1} of ${ops.length}, ${describeListOp(op)} on [${data}]${earlier.length ? ` after ${earlier.map(describeListOp).join(', ')}` : ''}`;
    const pageProducer = onPage(page, op);
    const { steps, code, run } = compiledSteps(session, op);
    const producer = compiledProducer(list, code);
    playOn(producer, steps);
    compareTimelines(context, describeInput([{ op, steps, run }]), pageProducer, producer, {
      ...LIST_OPTIONS,
      every,
    });
    compareLists(context, page, list);
    rest.push(atRest(page));
  });
  return { visibleAtRest: rest.map((r) => r.visible), expectedAtRest: rest.map((r) => r.expected) };
};

const LCG_MODULUS = 2147483647;
const LCG_MULTIPLIER = 48271;

/** Park-Miller LCG, as in bstStepCases. */
const createRng = (seed: number) => {
  let state = (seed % (LCG_MODULUS - 1)) + 1;
  return (maxExclusive: number) => {
    state = (state * LCG_MULTIPLIER) % LCG_MODULUS;
    return state % maxExclusive;
  };
};

/** Values from -99 to 99, drawn from a few so they repeat. */
const randomValues = (next: (n: number) => number, count: number) => {
  const pool = Array.from({ length: 4 }, () => next(199) - 99);
  return Array.from({ length: count }, () => pool[next(pool.length)]);
};

/** Each operation's kinds of case, so every one occurs. Indexes are always ones the page's form accepts. */
export const LIST_CLASSES: Record<string, string[]> = {
  prepend: ['an empty list', 'a list'],
  append: ['an empty list', 'a list'],
  insert: ['at 0 of an empty list', 'at 0', 'in the middle', 'at the end'],
  search: ['an empty list', 'a value there, maybe more than once', 'a value not there'],
  delete: ['the only node', 'index 0', 'in the middle', 'the last node'],
};

export type RandomListCase = { seed: number; data: number[]; op: ListOp; wanted: string };

const opFor = (
  next: (n: number) => number,
  command: string,
  wanted: string,
  data: number[]
): ListOp => {
  const value = randomValues(next, 1)[0];
  const n = data.length;
  const middle = n < 2 ? 1 : 1 + next(n - 1);
  switch (`${command}: ${wanted}`) {
    case 'insert: at 0 of an empty list':
    case 'insert: at 0':
      return { command, args: [value, 0] };
    case 'insert: in the middle':
      return { command, args: [value, middle] };
    case 'insert: at the end':
      return { command, args: [value, n] };
    case 'search: a value there, maybe more than once':
      return { command, args: [data[next(n)]] };
    case 'search: a value not there':
    case 'search: an empty list':
      return { command, args: [100 + next(50)] };
    case 'delete: the only node':
    case 'delete: index 0':
      return { command, args: [0] };
    case 'delete: in the middle':
      return { command, args: [Math.min(middle, n - 2)] };
    case 'delete: the last node':
      return { command, args: [n - 1] };
    default:
      return { command, args: [value] };
  }
};

/**
 * `perKind` cases of each of the 5 operations, cycling through each one's
 * classes, on random lists of 0 to 8 values with repeats and negatives.
 */
export const randomListCases = (seedStart: number, perKind: number): RandomListCase[] => {
  const kinds = Object.keys(LIST_CLASSES);
  return Array.from({ length: perKind * kinds.length }, (_, index) => {
    const seed = seedStart + index;
    const command = kinds[index % kinds.length];
    const classes = LIST_CLASSES[command];
    const wanted = classes[Math.floor(index / kinds.length) % classes.length];
    const next = createRng(seed);
    const size = wanted.includes('empty')
      ? 0
      : wanted === 'the only node'
        ? 1
        : wanted === 'in the middle' && command === 'delete'
          ? 3 + next(6)
          : 2 + next(7);
    const data = randomValues(next, size);
    return { seed, data, op: opFor(next, command, wanted, data), wanted };
  });
};

/** Random lists of 0 to 6 values, each with `length` random operations the page's form accepts. */
export const randomListSequences = (seedStart: number, count: number, length: number) =>
  Array.from({ length: count }, (_, index) => {
    const seed = seedStart + index;
    const next = createRng(seed);
    const data = randomValues(next, next(7));
    let size = data.length;
    const kinds = Object.keys(LIST_CLASSES);
    const ops = Array.from({ length }, (): ListOp => {
      const command = kinds[next(kinds.length)];
      const value = randomValues(next, 1)[0];
      if (command === 'delete' && size > 0) {
        size -= 1;
        return { command, args: [next(size + 1)] };
      }
      if (command === 'search' || command === 'delete') return { command: 'search', args: [value] };
      size += 1;
      return command === 'insert'
        ? { command, args: [value, next(size)] }
        : { command, args: [value] };
    });
    return { seed, data, ops };
  });
