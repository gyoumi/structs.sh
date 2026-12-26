import type { ListOp } from '@/Services/compiler/__tests__/listStepsTestKit';

// Seeded random lists and operations for the linked list page's tests.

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

/** Which of LIST_CLASSES `op` is on a list holding `data`, as `command: kind`. Throws for an index the page's form refuses. */
export const listClassOf = (data: number[], { command, args: [first, index] }: ListOp): string => {
  const at = (place: number, last: number) => {
    if (place < 0 || place > last) {
      throw new Error(
        `${command}(${first}, ${index}) on [${data}]: index ${place} isn't in the list`
      );
    }
    return place === 0 ? 'at 0' : place === last ? 'at the end' : 'in the middle';
  };
  const kind = (() => {
    const isEmpty = data.length === 0;
    switch (command) {
      case 'insert':
        return isEmpty ? `${at(index, 0)} of an empty list` : at(index, data.length);
      case 'search':
        if (isEmpty) return 'an empty list';
        return data.includes(first) ? 'a value there, maybe more than once' : 'a value not there';
      case 'delete': {
        const place = at(first, data.length - 1);
        if (data.length === 1) return 'the only node';
        return {
          'at 0': 'index 0',
          'at the end': 'the last node',
          'in the middle': 'in the middle',
        }[place];
      }
      default:
        return isEmpty ? 'an empty list' : 'a list';
    }
  })();
  return `${command}: ${kind}`;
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
