import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Step } from '../../../Services/debugger/wasm/recording';
import { NULL_DEREFERENCE_MESSAGE } from '../../../Services/debugger/wasm/run';
import {
  openSession,
  type OperationRun,
  type Session,
} from '../../../Services/debugger/wasm/session';
import linkedList from './linked_list.c?session';

// The real linked_list.c, compiled by the `?session` import ("linked_list.c"
// under decision 14 in docs/structs-compiler.md). Every list here is checked
// against the end of the linked list page's own recordings in
// e2e/fixtures/visualiser-steps/linked-lists, and the code against
// e2e/fixtures/visualiser-code/linked-lists.json.

const fixture = (path: string) => new URL(`../../../../../e2e/fixtures/${path}`, import.meta.url);

/** The page's operations, in its menu order; each C function takes the list last. */
const OPERATIONS = [
  { function: 'prepend', label: 'Prepend', arguments: ['value'] },
  { function: 'append', label: 'Append', arguments: ['value'] },
  { function: 'insert', label: 'Insert', arguments: ['value', 'index'] },
  { function: 'search', label: 'Search', arguments: ['value'] },
  { function: 'delete', label: 'Delete', arguments: ['index'] },
];

type RecordedCase = {
  name: string;
  case: { data: number[]; before: unknown[]; operation: { command: string; args: number[] } };
  played: { ended: { drawing: { head: string; row: string; stray: string } } };
};

const CASES: RecordedCase[] = readdirSync(fixture('visualiser-steps/linked-lists'))
  .filter((file) => file.endsWith('.json'))
  .map((file) => ({
    name: file.replace(/\.json$/, ''),
    ...JSON.parse(readFileSync(fixture(`visualiser-steps/linked-lists/${file}`), 'utf8')),
  }));

const PAGE_CODE: Record<string, { code: string[] }> = JSON.parse(
  readFileSync(fixture('visualiser-code/linked-lists.json'), 'utf8')
).operations;

/** A value no list here holds, so search walks the whole list. */
const ABSENT = -12345;

const describeRun = (run: OperationRun) =>
  `${run.steps.map((s) => `${s.function}:${s.line}@${s.depth}`).join(' ') || 'no steps'} → ${JSON.stringify(run.end)}`;

const call = (fn: string, args: number[]) => `${fn}(${args.join(', ')})`;

type List = { values: number[]; keys: string[] };

/** The list walked from the struct list at `root` through a step's heap. */
const listOn = (step: Step | undefined, root: string | null, what: string): List => {
  const heap = step?.heap ?? {};
  const list = root === null ? undefined : heap[root];
  if (!list || list.typeName !== 'struct list') {
    throw new Error(
      `${what}: root() ${root} should be a struct list on the step's heap; it is ${JSON.stringify(list?.typeName)} (keys: ${Object.keys(heap).join(', ') || 'none'})`
    );
  }
  const found: List = { values: [], keys: [] };
  let key = list.value.head.value as string;
  while (key !== '0x0') {
    const node = heap[key];
    if (!node || found.keys.length > 100) {
      throw new Error(
        `${what}: following head and next from ${root}, ${key} isn't a node on the heap`
      );
    }
    found.values.push(node.value.value.value as number);
    found.keys.push(key);
    key = node.value.next.value as string;
  }
  return found;
};

/** The list now, from the first step of search(ABSENT). */
const listOf = (session: Session, what: string): List => {
  const run = session.call('search', ABSENT);
  expect(
    run.end,
    `${what}: search(${ABSENT}), called to read the list (${describeRun(run)})`
  ).toEqual({
    returned: true,
  });
  return listOn(run.steps[0], session.root(), what);
};

/** A session on linked_list.c with `data` appended in order, as the page builds its list. */
const sessionWith = (name: string, data: number[]) => {
  const session = openSession(linkedList);
  data.forEach((value) =>
    expect(
      session.apply('append', value),
      `${name}: append(${value}) while building [${data}]`
    ).toEqual({
      returned: true,
    })
  );
  return session;
};

/** The values the page's recording shows once it ended, head first. */
const pageList = ({ head, row }: { head: string; row: string }) =>
  head === 'hidden'
    ? []
    : row
        .split(' ')
        .filter(Boolean)
        .map((node) => Number(node.match(/^-?\d+/)?.[0]));

const operationOf = (session: Session, fn: string) => {
  const found = session.visual.operations.find((op) => op.function === fn);
  if (!found) throw new Error(`linked_list.c has no operation for ${fn}`);
  return found;
};

/** search's last step: `return curr != NULL;`, with curr NULL when the value wasn't found. */
const searchFound = (run: OperationRun, what: string) => {
  const last = run.steps.at(-1);
  const curr = last?.variables.curr?.value;
  expect(typeof curr, `${what}: curr on search's last step (${describeRun(run)})`).toBe('string');
  return curr !== '0x0';
};

/** The nodes search reads, in order, each once per visit: its walk. */
const searchWalk = (run: OperationRun, nodes: string[]) => {
  const walk: string[] = [];
  run.steps
    .flatMap((step) => step.reads)
    .filter((key) => nodes.includes(key))
    .forEach((key) => walk.at(-1) !== key && walk.push(key));
  return walk;
};

describe('linked_list.c', () => {
  it('declares its list and start, and has the page’s five operations, the list last', () => {
    const { visual } = openSession(linkedList);
    expect(visual.list, 'linked_list.c: the list it declares').toEqual({
      struct: 'struct node',
      value: 'value',
      next: 'next',
    });
    expect(visual.tree, 'linked_list.c: no tree').toBeNull();
    expect(visual.start, 'linked_list.c: its start function').toBe('create_new_list');
    expect(
      visual.operations.map((op) => ({
        function: op.function,
        label: op.label,
        arguments: op.arguments.map((a) => `${a.type} ${a.name}`),
        rootAt: op.rootAt,
      })),
      'linked_list.c: its operations as function, label, arguments and rootAt, in the page’s menu order'
    ).toEqual(
      OPERATIONS.map((op) => ({
        function: op.function,
        label: op.label,
        arguments: op.arguments.map((a) => `int ${a}`),
        rootAt: op.arguments.length,
      }))
    );
  });

  it.each(OPERATIONS)('shows the page’s code for $function, line for line', (op) => {
    const code = operationOf(openSession(linkedList), op.function)
      .code.split('\n')
      .map((line) => line.trim());
    const page = PAGE_CODE[op.function].code;
    // The page's append has no semicolon on its last statement, so doesn't compile.
    const expected =
      op.function === 'append'
        ? page.map((line) => (line === 'curr->next = new_tail' ? `${line};` : line))
        : page;
    if (op.function === 'append') {
      expect(
        expected,
        'test setup: the page’s append has `curr->next = new_tail` once'
      ).not.toEqual(page);
    }
    expect(
      code,
      `linked_list.c ${op.function}: its code, each line trimmed, against the page's${op.function === 'append' ? ', with the semicolon the page misses after curr->next = new_tail' : ''}`
    ).toEqual(expected);
  });

  it('starts with an empty struct list', () => {
    const session = openSession(linkedList);
    expect(
      listOf(session, 'a new session').values,
      'linked_list.c, a new session: the list'
    ).toEqual([]);
  });
});

describe('linked_list.c against the page’s recordings', () => {
  it.each(CASES)('$name', (recorded) => {
    const { name } = recorded;
    const { data, before, operation: page } = recorded.case;
    expect(before, `${name}: operations run before it (none are handled here)`).toEqual([]);
    expect(
      recorded.played.ended.drawing.stray,
      `${name}: the page's stray nodes once it ended`
    ).toBe('');
    const what = `${name}: ${call(page.command, page.args)} on [${data}]`;
    const session = sessionWith(name, data);
    const root = session.root();
    const start = listOf(session, `${name}, before`);
    expect(start.values, `${name}: the list built by appending [${data}]`).toEqual(data);

    const run = session.call(page.command, ...page.args);
    expect(run.end, `${what}: how it ended (${describeRun(run)})`).toEqual({ returned: true });
    expect(run.root, `${what}: run.root, the same struct list`).toBe(root);
    expect(session.root(), `${what}: root() after`).toBe(root);
    const { lines } = operationOf(session, page.command);
    const last = run.steps.at(-1);
    expect(
      last && last.depth === 0 && lines.includes(last.line),
      `${what}: the last step (${last ? `${last.function}:${last.line}@${last.depth}` : 'none'}) is on a line of ${page.command}'s code (source lines ${lines.join(', ')})`
    ).toBe(true);

    const end = listOf(session, `${name}, after`);
    expect(
      end.values,
      `${what}: the list after, against the page's recording once it ended`
    ).toEqual(pageList(recorded.played.ended.drawing));

    if (page.command === 'search') {
      const [value] = page.args;
      const at = data.indexOf(value);
      expect(searchFound(run, what), `${what}: whether it found ${value}`).toBe(at !== -1);
      expect(
        searchWalk(run, start.keys).map((key) => start.values[start.keys.indexOf(key)]),
        `${what}: the nodes its steps read (step.reads), head first, up to the first ${value} or the end`
      ).toEqual(at === -1 ? data : data.slice(0, at + 1));
    }

    if (page.command === 'delete') {
      const [index] = page.args;
      const kept = start.keys.filter((_, i) => i !== index);
      expect(end.keys, `${what}: the nodes left keep their addresses`).toEqual(kept);
      expect(
        Object.keys(last?.heap ?? {}).sort(),
        `${what}: the heap on its last step holds the struct list and the nodes left (node ${start.values[index]} at ${start.keys[index]} freed)`
      ).toEqual([root!, ...kept].sort());
    } else {
      expect(
        end.keys.filter((key) => start.keys.includes(key)),
        `${what}: the nodes it had before keep their addresses and order`
      ).toEqual(start.keys);
    }
  });
});

describe('linked_list.c at the edges', () => {
  it.each([
    { data: [], fn: 'prepend', args: [5], after: [5] },
    { data: [], fn: 'append', args: [5], after: [5] },
    { data: [7], fn: 'prepend', args: [5], after: [5, 7] },
    { data: [7], fn: 'append', args: [5], after: [7, 5] },
    { data: [], fn: 'insert', args: [5, 3], after: [5] },
    { data: [7], fn: 'insert', args: [5, 0], after: [5, 7] },
    { data: [7], fn: 'insert', args: [5, 1], after: [7, 5] },
    { data: [7], fn: 'insert', args: [5, 9], after: [7, 5] },
    { data: [10, 20, 30], fn: 'insert', args: [5, 3], after: [10, 20, 30, 5] },
    { data: [10, 20, 30], fn: 'insert', args: [5, 99], after: [10, 20, 30, 5] },
    { data: [7], fn: 'delete', args: [0], after: [] },
    { data: [10, 20, 30], fn: 'delete', args: [-1], after: [20, 30] },
    { data: [10, 20, 30], fn: 'delete', args: [-5], after: [20, 30] },
    { data: [7], fn: 'search', args: [7], after: [7] },
    { data: [7], fn: 'search', args: [8], after: [7] },
  ])('$fn($args) on [$data] gives [$after]', ({ data, fn, args, after }) => {
    const what = `${call(fn, args)} on [${data}]`;
    const session = sessionWith(what, data);
    const run = session.call(fn, ...args);
    expect(run.end, `${what}: how it ended (${describeRun(run)})`).toEqual({ returned: true });
    expect(listOf(session, what).values, `${what}: the list after`).toEqual(after);
    if (fn === 'search') {
      expect(searchFound(run, what), `${what}: whether it found ${args[0]}`).toBe(
        data.includes(args[0])
      );
    }
  });

  it.each([
    { data: [], index: 0 },
    { data: [7], index: 1 },
    { data: [10, 20, 30], index: 3 },
    { data: [10, 20, 30], index: 4 },
    { data: [10, 20, 30], index: 50 },
  ])('delete($index) on [$data], past the end, crashes and changes nothing', ({ data, index }) => {
    const what = `delete(${index}) on [${data}], an index past the end, which the page's code doesn't check`;
    const session = sessionWith(what, data);
    const root = session.root();
    const before = listOf(session, `${what}, before`);
    const run = session.call('delete', index);
    expect(run.end, `${what}: how it ended (${describeRun(run)})`).toEqual({
      crashed: NULL_DEREFERENCE_MESSAGE,
    });
    expect(session.root(), `${what}: root() after`).toBe(root);
    expect(
      listOf(session, `${what}, after`),
      `${what}: the list after, values and addresses`
    ).toEqual(before);
    expect(session.apply('delete', index), `${what}, by apply`).toEqual({
      crashed: NULL_DEREFERENCE_MESSAGE,
    });
    expect(listOf(session, `${what}, after apply`), `${what}, by apply: the list after`).toEqual(
      before
    );
  });
});

describe('linked_list.c against a plain array', () => {
  it('gives the same list as an array after 300 random operations', () => {
    let seed = 2521;
    const random = (below: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % below;
    };
    const session = openSession(linkedList);
    const root = session.root();
    const array: number[] = [];
    const done: string[] = [];
    let crashed = 0;
    for (let i = 0; i < 300; i++) {
      const value = random(50);
      const choice = random(array.length > 25 ? 6 : 5);
      const [fn, args] = (
        [
          ['prepend', [value]],
          ['append', [value]],
          ['insert', [value, random(array.length + 3)]],
          ['search', [value]],
          ['delete', [random(array.length + 1)]],
          ['delete', [random(Math.max(array.length, 1))]],
        ] as const
      )[choice];
      done.push(call(fn, [...args]));
      const what = `seed 2521, operation ${i + 1}: ${done.slice(-4).join(', ')} on [${array}]`;
      const run = session.call(fn, ...args);
      const crashes = fn === 'delete' && args[0] >= array.length;
      expect(run.end, `${what}: how it ended (${describeRun(run)})`).toEqual(
        crashes ? { crashed: NULL_DEREFERENCE_MESSAGE } : { returned: true }
      );
      if (crashes) crashed++;
      if (fn === 'prepend') array.unshift(value);
      if (fn === 'append') array.push(value);
      if (fn === 'insert') array.splice(args[1], 0, value);
      if (fn === 'delete' && !crashes) array.splice(args[0], 1);
      if (fn === 'search')
        expect(searchFound(run, what), `${what}: found`).toBe(array.includes(value));
      expect(session.root(), `${what}: root()`).toBe(root);
      expect(listOf(session, what).values, `${what}: the list, against the array`).toEqual(array);
    }
    expect(
      [new Set(done.map((d) => d.split('(')[0])).size, crashed > 0],
      'test setup: seed 2521 runs all five operations, and some deletes past the end'
    ).toEqual([5, true]);
  });
});
