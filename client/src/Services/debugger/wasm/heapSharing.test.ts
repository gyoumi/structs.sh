import { describe, expect, it } from 'vitest';
import { createHeapSharing } from './heapSharing';
import type { StructStart } from './heapEntry';

const PAIR: StructStart = {
  field: 'pair',
  typeName: 'struct pair',
  fieldTypes: { first: 'int', second: 'int' },
};

const box = (count: number, startsWith?: StructStart) => ({
  '0x1000': {
    addr: '0x1000',
    typeName: 'struct box',
    value: { count: { typeName: 'int', value: count } },
    ...(startsWith && { startsWith }),
  },
});

describe('createHeapSharing: what a struct starts with', () => {
  it('adds nothing to the size, as every step shares it', () => {
    const [withStart, without] = [PAIR, undefined].map((start) => {
      const share = createHeapSharing();
      return [1, 2, 2].map((count) => share(box(count, start)).size);
    });

    expect(
      withStart,
      'sizes of three steps of a box that starts with a pair, against one that starts with nothing'
    ).toEqual(without);
  });

  it('is kept up to date, though nothing else about the entry changes', () => {
    const share = createHeapSharing();

    const steps = [PAIR, undefined, PAIR].map((start) => share(box(1, start)).heap['0x1000']);

    expect(
      steps.map(({ startsWith }) => startsWith?.typeName),
      'what the box starts with at each step, when only the second doesn’t say'
    ).toEqual(['struct pair', undefined, 'struct pair']);
  });
});
