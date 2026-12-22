import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NULL_DEREFERENCE_MESSAGE } from '../../../Services/debugger/wasm/run';
import {
  openSession,
  type OperationRun,
  type Session,
} from '../../../Services/debugger/wasm/session';
import bst from './bst.c?session';

// The real bst.c, compiled by the `?session` import (step 1c, "bst.c" under
// decision 4 in docs/structs-compiler.md). Every tree here is checked against
// the final state of the BST page's own recordings in
// e2e/fixtures/visualiser-steps/binary-search-trees, and the code against
// e2e/fixtures/visualiser-code/binary-search-trees.json.

const fixture = (path: string) => new URL(`../../../../../e2e/fixtures/${path}`, import.meta.url);

/** The page's operations, by the command names its fixtures use. */
const OPERATIONS = [
  { command: 'insert', function: 'insert', label: 'Insert', arguments: ['value'] },
  { command: 'delete', function: 'delete', label: 'Delete', arguments: ['value'] },
  { command: 'rotateLeft', function: 'rotate_left', label: 'Rotate left', arguments: ['value'] },
  { command: 'rotateRight', function: 'rotate_right', label: 'Rotate right', arguments: ['value'] },
  { command: 'inorderTraversal', function: 'inorder_traversal', label: 'In-order', arguments: [] },
  {
    command: 'preorderTraversal',
    function: 'preorder_traversal',
    label: 'Pre-order',
    arguments: [],
  },
  {
    command: 'postorderTraversal',
    function: 'postorder_traversal',
    label: 'Post-order',
    arguments: [],
  },
];

type Drawing = { nodes: string; edges: string };

type RecordedCase = {
  name: string;
  case: { data: number[]; before: unknown[]; operation: { command: string; args: number[] } };
  played: { steps: unknown[]; ended: { narration: string; drawing: Drawing & { stray: string } } };
};

const CASES: RecordedCase[] = readdirSync(fixture('visualiser-steps/binary-search-trees'))
  .filter((file) => file.endsWith('.json'))
  .map((file) => ({
    name: file.replace(/\.json$/, ''),
    ...JSON.parse(readFileSync(fixture(`visualiser-steps/binary-search-trees/${file}`), 'utf8')),
  }));

const PAGE_CODE: Record<string, { code: string[] }> = JSON.parse(
  readFileSync(fixture('visualiser-code/binary-search-trees.json'), 'utf8')
).operations;

/** What each traversal case prints, worked out by hand from its data (printf("%d ") per node). */
const PRINTED: Record<string, string> = {
  'inorder-on-empty': '',
  'inorder-on-50': '50 ',
  'inorder-on-full-7': '20 30 40 50 60 70 80 ',
  'preorder-on-empty': '',
  'preorder-on-50': '50 ',
  'preorder-on-full-7': '50 30 20 40 70 60 80 ',
  // Inserting values in preorder builds a tree with that preorder.
  'preorder-on-wide':
    '48 24 12 6 3 9 18 15 21 36 30 27 33 42 39 45 72 60 54 51 57 66 63 69 84 78 75 81 90 87 93 ',
  'postorder-on-empty': '',
  'postorder-on-50': '50 ',
  'postorder-on-full-7': '20 40 30 60 80 70 50 ',
  'postorder-on-chain': '96 89 82 75 68 61 54 47 40 33 26 19 12 5 ',
};

const describeRun = (run: OperationRun) =>
  `${run.steps.map((s) => `${s.function}:${s.line}@${s.depth}`).join(' ') || 'no steps'} → ${JSON.stringify(run.end)}`;

const operation = (session: Session, fn: string) => {
  const found = session.visual.operations.find((op) => op.function === fn);
  if (!found) throw new Error(`bst.c has no operation for ${fn}`);
  return found;
};

type Tree = {
  /** As the page's recordings write it: "value@column,depth" in order, and "parent→child". */
  drawing: Drawing;
  /** Each node's heap key by value. */
  keys: Record<number, string>;
};

/**
 * The tree now, walked from root() through the heap of inorder_traversal's
 * first step, where its node parameter reaches every node.
 */
const treeOf = (session: Session, what: string): Tree => {
  const root = session.root();
  if (root === null) return { drawing: { nodes: '', edges: '' }, keys: {} };
  const run = session.call('inorder_traversal');
  expect(
    run.end,
    `${what}: inorder_traversal(), called to read the tree (${describeRun(run)})`
  ).toEqual({
    returned: true,
  });
  const { heap } = run.steps[0];
  const nodes: string[] = [];
  const edges: string[] = [];
  const keys: Record<number, string> = {};
  const walk = (key: string, depth: number): number => {
    const entry = heap[key];
    if (!entry || depth > 40) {
      throw new Error(
        `${what}: reading the tree from root ${root}, ${key} at depth ${depth} isn't a node on the heap (keys: ${Object.keys(heap).join(', ')})`
      );
    }
    const value = entry.value.value.value as number;
    const [left, right] = [entry.value.left.value, entry.value.right.value] as string[];
    const leftValue = left === '0x0' ? null : walk(left, depth + 1);
    nodes.push(`${value}@${nodes.length},${depth}`);
    keys[value] = key;
    const rightValue = right === '0x0' ? null : walk(right, depth + 1);
    [leftValue, rightValue].forEach((child) => child !== null && edges.push(`${value}→${child}`));
    return value;
  };
  walk(root, 0);
  return { drawing: { nodes: nodes.join(' '), edges: edges.sort().join(' ') }, keys };
};

/** A session on bst.c with `data` inserted in order, as the page builds its tree. */
const sessionWith = async (name: string, data: number[]) => {
  const session = await openSession(bst);
  data.forEach((value) => {
    const run = session.call('insert', value);
    expect(
      run.end,
      `${name}: insert(${value}) while building [${data}] (${describeRun(run)})`
    ).toEqual({
      returned: true,
    });
  });
  return session;
};

describe('bst.c', () => {
  it('has the seven operations, labelled as the page narrates them', async () => {
    const { visual } = await openSession(bst);
    const byFunction = <T extends { function: string }>(ops: T[]) =>
      [...ops].sort((a, b) => a.function.localeCompare(b.function));
    expect(
      byFunction(
        visual.operations.map((op) => ({
          function: op.function,
          label: op.label,
          arguments: op.arguments.map((a) => `${a.type} ${a.name}`),
        }))
      ),
      'bst.c: its operations as function, label and arguments, in any order'
    ).toEqual(
      byFunction(
        OPERATIONS.map((op) => ({
          function: op.function,
          label: op.label,
          arguments: op.arguments.map((a) => `int ${a}`),
        }))
      )
    );
  });

  it.each(OPERATIONS)(
    'shows the page’s code for $function, but for the two documented changes',
    async (op) => {
      const session = await openSession(bst);
      const expected = PAGE_CODE[op.command].code
        .map((line) => line.replace('struce node', 'struct node'))
        .filter((line) => !line.startsWith('// DOD{'));
      expect(
        operation(session, op.function)
          .code.split('\n')
          .map((line) => line.trim()),
        `bst.c ${op.function}: its code, each line trimmed, against the page's (struce corrected in rotate_right, the DOD comment gone from delete)`
      ).toEqual(expected);
    }
  );
});

describe('bst.c against the page’s recordings', () => {
  it.each(CASES)('$name', async (recorded) => {
    const { name } = recorded;
    const { data, before, operation: page } = recorded.case;
    expect(before, `${name}: operations run before it (none are handled here)`).toEqual([]);
    const op = OPERATIONS.find((o) => o.command === page.command)!;
    const call = `${op.function}(${page.args.join(', ')})`;
    const session = await sessionWith(name, data);
    const start = treeOf(session, `${name}, before ${call}`);

    const run = session.call(op.function, ...page.args);
    // The page checks a rotation first, and shows no steps when it can't be
    // done; bst.c reads through NULL instead.
    const crashes = op.command.startsWith('rotate') && recorded.played.steps.length === 0;
    expect(run.end, `${name}: ${call} on [${data}]: how it ended (${describeRun(run)})`).toEqual(
      crashes ? { crashed: NULL_DEREFERENCE_MESSAGE } : { returned: true }
    );

    const end = treeOf(session, `${name}, after ${call}`);
    const { nodes, edges } = recorded.played.ended.drawing;
    expect(
      end.drawing,
      `${name}: ${call} on [${data}]: the tree after, as value@column,depth and parent→child, against the page's recording once it ended`
    ).toEqual({ nodes, edges: edges.split(' ').filter(Boolean).sort().join(' ') });
    const rootValue = Number(
      nodes
        .split(' ')
        .find((node) => node.endsWith(',0'))
        ?.split('@')[0]
    );
    const rootKey = nodes ? end.keys[rootValue] : null;
    expect(run.root, `${name}: ${call}: run.root, node ${nodes ? rootValue : 'none'}`).toBe(
      rootKey
    );
    expect(session.root(), `${name}: after ${call}: root()`).toBe(rootKey);

    if (crashes) {
      expect(
        end.keys,
        `${name}: ${call} crashed: every node still at its address, by value`
      ).toEqual(start.keys);
      return;
    }

    const { code, lines } = operation(session, op.function);
    const last = run.steps.at(-1);
    expect(
      last && lines.includes(last.line),
      `${name}: ${call}: the last step (${last ? `${last.function}:${last.line}@${last.depth}` : 'none'}) is on a line of ${op.function}'s code (source lines ${lines.join(', ')})`
    ).toBe(true);

    if (op.command === 'delete') {
      const deleted = page.args[0];
      const kept = Object.fromEntries(
        Object.entries(start.keys).filter(([value]) => Number(value) !== deleted)
      );
      expect(
        end.keys,
        `${name}: ${call}: the nodes left, by value, each at the address it had before`
      ).toEqual(kept);
      expect(
        Object.keys(last?.heap ?? {}).sort(),
        `${name}: ${call}: the heap on its last step holds only the nodes left (${deleted in start.keys ? `node ${deleted} at ${start.keys[deleted]} freed` : `${deleted} isn't in the tree`})`
      ).toEqual(Object.values(kept).sort());
    }

    if (op.command.endsWith('Traversal')) {
      expect(
        PRINTED[name],
        `${name}: no output written down for this case in PRINTED`
      ).toBeDefined();
      const printed = run.outputBeforeFirstStep + run.steps.map((s) => s.output).join('');
      expect(printed, `${name}: ${call} on [${data}]: what it printed`).toBe(PRINTED[name]);
      const printfLine = lines[code.split('\n').findIndex((line) => line.includes('printf'))];
      expect(
        run.steps.filter((s) => s.output).map((s) => `${s.function}:${s.line}`),
        `${name}: ${call}: each step with output is on the printf line (source line ${printfLine})`
      ).toEqual(run.steps.filter((s) => s.output).map(() => `${op.function}:${printfLine}`));
    }
  });
});
