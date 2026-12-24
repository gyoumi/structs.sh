import { describe, expect, it } from 'vitest';
import linkedList from '../../../visualiser-src/linked-list-visualiser/c/linked_list.c?session';
import oddLists from '../../compiler/fixtures/odd_lists.c?session';
import { openSession, type OperationRun } from './session';

// OperationRun.arguments ("What it reads" in section 15 of
// docs/structs-compiler.md): what `call` was given, in order, as the C
// function got them, 32-bit ints, and [] for none. linked_list.c's functions
// take the list last; odd_lists.c's nothing() takes only the list.

const describeRun = (run: OperationRun) =>
  `${run.steps.map((s) => `${s.function}:${s.line}`).join(' ') || 'no steps'} → ${JSON.stringify(run.end)}`;

const withList = async (wasm: Uint8Array<ArrayBuffer>, data: number[]) => {
  const session = await openSession(wasm);
  data.forEach((value) =>
    expect(session.call('append', value).end, `append(${value})`).toEqual({ returned: true })
  );
  return session;
};

describe('OperationRun.arguments', () => {
  it.each([
    { call: 'insert(15, 1)', fn: 'insert', args: [15, 1], expected: [15, 1] },
    { call: 'search(20)', fn: 'search', args: [20], expected: [20] },
    { call: 'delete(0)', fn: 'delete', args: [0], expected: [0] },
    { call: 'search(4294967295)', fn: 'search', args: [4294967295], expected: [-1] },
    { call: 'prepend(2147483648)', fn: 'prepend', args: [2147483648], expected: [-2147483648] },
    { call: 'insert(-7, 0)', fn: 'insert', args: [-7, 0], expected: [-7, 0] },
  ])(
    'linked_list.c $call on [10, 20]: the arguments in order, as 32-bit ints',
    async ({ call, fn, args, expected }) => {
      const run = (await withList(linkedList, [10, 20])).call(fn, ...args);
      expect(
        run.arguments,
        `linked_list.c ${call} on [10, 20] (${describeRun(run)}): run.arguments, what call() was given as the C function got it`
      ).toEqual(expected);
    }
  );

  it('linked_list.c prepend(4294967295): the C function got -1, as arguments says', async () => {
    const session = await withList(linkedList, []);
    const run = session.call('prepend', 4294967295);
    const values = Object.values(run.steps.at(-1)!.heap)
      .filter((entry) => entry.typeName === 'struct node')
      .map((entry) => entry.value.value.value);
    expect(
      { arguments: run.arguments, nodes: values },
      `linked_list.c prepend(4294967295) on the empty list (${describeRun(run)}): run.arguments and the values of the nodes on the last step's heap`
    ).toEqual({ arguments: [-1], nodes: [-1] });
  });

  it('odd_lists.c nothing(), which takes only the list: []', async () => {
    const run = (await withList(oddLists, [10])).call('nothing');
    expect(
      run.arguments,
      `odd_lists.c nothing() on [10] (${describeRun(run)}): run.arguments`
    ).toEqual([]);
  });

  it('linked_list.c delete(5) on [10, 20], a run that crashed: still what it was given', async () => {
    const run = (await withList(linkedList, [10, 20])).call('delete', 5);
    expect('crashed' in run.end, `delete(5) on [10, 20] crashed (${describeRun(run)})`).toBe(true);
    expect(run.arguments, `linked_list.c delete(5) on [10, 20], crashed: run.arguments`).toEqual([
      5,
    ]);
  });
});
