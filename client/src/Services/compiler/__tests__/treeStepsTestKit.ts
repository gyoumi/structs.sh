import { expect } from 'vitest';
import { openSession, type OperationRun, type Session } from '../../debugger/wasm/session';
import type { VisualOperation, VisualTree } from '../../debugger/wasm/visualSection';
import { type TreeStep, treeSteps } from '../treeSteps';

// Helpers for the treeSteps tests (step 2a, "From a run to the steps the page
// shows" in docs/structs-compiler.md). The `?session` imports they use need the
// instrumenter built first: `pnpm run instrumenter` from the repo root.

/** A TreeStep in the notation of the page's recordings (e2e/support/tree-notation.ts). */
export type WrittenStep = { line: number; nodes: string; edges: string };

const SIDE_STUB = { left: '↙', right: '↘' } as const;

/**
 * Nodes as `value[tone]@column,depth` (no brackets when plain), and edges as
 * `parent→child[lit]`, where the child is a value, `↙`/`↘` for a missing
 * child, or `·column,depth` for a freed node's gap. Each in the order the
 * TreeStep gives them. A value two nodes hold is told apart as `40#1` and
 * `40#2`, by column. A key that isn't a drawn node is written `?key`.
 */
export const written = (step: TreeStep): WrittenStep => {
  const valueOf = (key: string) => {
    const node = step.nodes.find((n) => n.key === key);
    if (!node) return `?${key}`;
    const same = step.nodes.filter((n) => n.value === node.value);
    return same.length === 1 ? `${node.value}` : `${node.value}#${same.indexOf(node) + 1}`;
  };
  return {
    line: step.line,
    nodes: step.nodes
      .map(
        (n) => `${valueOf(n.key)}${n.tone === 'plain' ? '' : `[${n.tone}]`}@${n.column},${n.depth}`
      )
      .join(' '),
    edges: step.edges
      .map((e) => {
        const end =
          e.end.at === 'node'
            ? valueOf(e.end.key)
            : e.end.at === 'missing'
              ? SIDE_STUB[e.side]
              : `·${e.end.column},${e.end.depth}`;
        return `${valueOf(e.from)}→${end}${e.lit ? '[lit]' : ''}`;
      })
      .join(' '),
  };
};

/** "insert:38@0 insert:41@0 ... → {"returned":true}", for messages. */
export const describeRun = (run: OperationRun) =>
  `${run.steps.map((s) => `${s.function}:${s.line}@${s.depth}`).join(' ') || 'no steps'} → ${JSON.stringify(run.end)}`;

/** Each step as "n line | nodes | edges", one per line, for messages. */
export const describeSteps = (steps: WrittenStep[]) =>
  steps.length === 0
    ? '(no steps)'
    : steps.map((s, i) => `  ${i + 1}. line ${s.line} | ${s.nodes} | ${s.edges}`).join('\n');

/** A session on `wasm` with `data` inserted in order through `insert`, each insert checked. */
export const sessionWith = async (
  what: string,
  wasm: Uint8Array<ArrayBuffer>,
  insert: string,
  data: number[]
) => {
  const session = await openSession(wasm);
  data.forEach((value) => {
    const run = session.call(insert, value);
    expect(
      run.end,
      `${what}: ${insert}(${value}) while building [${data}] (${describeRun(run)})`
    ).toEqual({ returned: true });
  });
  return session;
};

export const operationOf = (session: Session, name: string): VisualOperation => {
  const found = session.visual.operations.find((op) => op.function === name);
  if (!found) throw new Error(`The program has no operation ${name}`);
  return found;
};

export const treeOf = (session: Session): VisualTree => {
  if (!session.visual.tree) throw new Error('The program has no //@structs tree annotation');
  return session.visual.tree;
};

/** Runs `name(...args)` on the session and gives the run and treeSteps' steps for it. */
export const stepsFor = (session: Session, name: string, ...args: number[]) => {
  const operation = operationOf(session, name);
  const run = session.call(name, ...args);
  const steps = treeSteps(run, operation, treeOf(session));
  return { run, operation, steps, written: steps.map(written) };
};
