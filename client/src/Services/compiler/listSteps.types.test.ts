import { describe, expect, it } from 'vitest';
import linkedList from '../../visualiser-src/linked-list-visualiser/c/linked_list.c?session';
import nodeTypedef from './fixtures/node_typedef_list.c?session';
import pointerTypedef from './fixtures/pointer_typedef_list.c?session';
import qualified from './fixtures/qualified_list.c?session';
import {
  describeListOp,
  describeListSteps,
  type ListOp,
  listSessionWith,
  listStepsFor,
} from './__tests__/listStepsTestKit';
import { describeRun } from './__tests__/treeStepsTestKit';

// listSteps with the root's head declared other ways than `struct node *`
// ("What it reads" in section 15 of docs/structs-compiler.md): its first field
// of type pointer to the list's struct is head, however the pointer is
// written, and also when it's NULL. Each program in ./fixtures is
// linked_list.c's operations line for line, so the steps must be
// linked_list.c's.

const PROGRAMS = [
  {
    name: 'node_typedef_list.c',
    wasm: nodeTypedef,
    how: 'head is `Node *` (typedef struct node Node), followed by a non-NULL `struct node *spare`',
  },
  {
    name: 'pointer_typedef_list.c',
    wasm: pointerTypedef,
    how: 'head is `NodePtr` (typedef struct node *NodePtr)',
  },
  { name: 'qualified_list.c', wasm: qualified, how: 'head is `const struct node *`' },
];

const op = (command: string, ...args: number[]): ListOp => ({ command, args });

const CASES = [
  { data: [10, 20, 30], op: op('prepend', 5) },
  { data: [], op: op('prepend', 5) },
  { data: [], op: op('append', 40) },
  { data: [10, 20, 30], op: op('append', 40) },
  { data: [10, 20, 30, 40], op: op('insert', 15, 2) },
  { data: [10, 20, 30], op: op('insert', 5, 0) },
  { data: [10, 20, 30, 20, 40], op: op('search', 20) },
  { data: [], op: op('search', 99) },
  { data: [10, 20, 30], op: op('delete', 0) },
  { data: [10, 20, 30, 40], op: op('delete', 2) },
];

const ALL = PROGRAMS.flatMap((program) =>
  CASES.map((c) => ({
    ...program,
    ...c,
    label: `${program.name} ${describeListOp(c.op)} on [${c.data.join(', ')}]`,
  }))
);

describe('listSteps reads head however its pointer is written', () => {
  it.each(ALL)('$label gives linked_list.c’s steps', async ({ name, wasm, how, data, op: o }) => {
    const theirs = listStepsFor(
      await listSessionWith('linked_list.c', linkedList, data),
      o.command,
      o.args
    );
    const ours = listStepsFor(await listSessionWith(name, wasm, data), o.command, o.args);
    expect(
      theirs.written.length,
      `linked_list.c ${describeListOp(o)} on [${data}]: steps to compare with`
    ).toBeGreaterThan(0);
    expect(
      ours.written,
      [
        `${name} ${describeListOp(o)} on [${data}], where ${how}: the same steps as linked_list.c's, line | head | row | below | pointers`,
        `Expected (linked_list.c):\n${describeListSteps(theirs.written)}`,
        `Actual (${name}):\n${describeListSteps(ours.written)}`,
        `The run: ${describeRun(ours.run)}`,
      ].join('\n')
    ).toEqual(theirs.written);
  });

  it('node_typedef_list.c, a new list: head is the NULL `Node *`, not the `struct node *spare` after it', async () => {
    const session = await listSessionWith('node_typedef_list.c', nodeTypedef, []);
    const { run, written } = listStepsFor(session, 'search', [99]);
    const root = run.steps[0]?.heap[run.root ?? ''];
    expect(
      { head: root?.value.head.value, spareIsNull: root?.value.spare.value === '0x0' },
      `node_typedef_list.c search(99) on a new list: the root's head and whether spare is NULL on the first step (${describeRun(run)})`
    ).toEqual({ head: '0x0', spareIsNull: false });
    expect(
      written,
      `node_typedef_list.c search(99) on a new list, whose head is NULL and whose spare points at a node holding 99: one step, the empty list on \`return curr != NULL;\` (line 6), as for linked_list.c's empty list. Actual:\n${describeListSteps(written)}`
    ).toEqual([{ line: 6, head: 'hidden', row: '', below: '', pointers: '' }]);
  });
});
