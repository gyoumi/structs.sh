import { expect } from 'vitest';
import { actualNodeDiameter, markerLength } from '@/visualiser-src/common/constants';
import { nodePathWidth, topOffset } from '@/visualiser-src/linked-list-visualiser/util/constants';
import { getPointerPath, Style } from '@/visualiser-src/linked-list-visualiser/util/util';
import {
  describeListSteps,
  type ListOp,
  listSessionWith,
  listStepsFor,
} from '@/Services/compiler/__tests__/listStepsTestKit';
import { describeRun } from '@/Services/compiler/__tests__/treeStepsTestKit';
import { COMPILED, freshStages, pausedController, type Seen } from './bstStepParity';
import { compiledProducer, listDrawingOf, loadedList, playOn } from './listStepParity';

// Plays listSteps' steps for a real run on LinkedListStepAnimationProducer, on
// fresh stages, and reads what is drawn at the end of each step with
// listDrawingOf: arrows' paths, circles' centres and labels. Shared by the
// producer's tests on odd_lists.c and two_lists.c.

/** The centre of the node at `place` on the row, once laid out. */
export const onRow = (place: number): [number, number] => [
  (place + 1) * nodePathWidth + actualNodeDiameter / 2,
  topOffset,
];

/** A path's `d` as listDrawingOf writes it: commands and numbers to 3 decimals, one space apart. */
export const written = (d: string) =>
  (d.match(/[a-df-z]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [])
    .map((t) => (/[a-z]/i.test(t) ? t.toUpperCase() : `${Math.round(Number(t) * 1000) / 1000}`))
    .join(' ');

export const curved = ([sx, sy]: [number, number], [ex, ey]: [number, number]) =>
  written(getPointerPath(sx, sy, ex, ey, Style.CURVED));

export const straight = ([sx, sy]: [number, number], [ex, ey]: [number, number]) =>
  written(getPointerPath(sx, sy, ex, ey));

/** Where an arrow ends, short of its target's centre, as getPointerPath ends it. */
export const END_OFFSET = actualNodeDiameter / 2 + markerLength / 2;

export type Played = {
  what: string;
  steps: string;
  /** Each step's line, step 1 first. */
  lines: (number | null)[];
  drawingAt: (step: number) => Seen[];
  finished: () => Seen[];
  list: ReturnType<typeof loadedList>;
};

/**
 * A function that runs `op` on `program` with `data` added by append and
 * `before` run, and plays its steps on a list drawn with `drawn` (the list
 * after `before`, `data` unless given).
 */
export const playIn =
  (program: string, wasm: Uint8Array<ArrayBuffer>) =>
  async (
    op: ListOp,
    data: number[],
    { before = [], drawn = data }: { before?: ListOp[]; drawn?: number[] } = {}
  ): Promise<Played> => {
    freshStages();
    const session = await listSessionWith(program, wasm, data, { before });
    const {
      run,
      operation,
      steps,
      written: writtenSteps,
    } = listStepsFor(session, op.command, op.args);
    const after = before.length
      ? ` after ${before.map((b) => `${b.command}(${b.args})`).join(', ')}`
      : '';
    const what = `${program} ${op.command}(${op.args}) on [${data}]${after}`;
    const describedSteps = `listSteps' steps (line | head | row | below | pointers):\n${describeListSteps(writtenSteps)}\nthe run: ${describeRun(run)}`;
    const list = loadedList(COMPILED, drawn);
    const producer = compiledProducer(list, operation.code);
    try {
      playOn(producer, steps);
    } catch (error) {
      throw new Error(`${what}: play() threw ${String(error)}\n  ${describedSteps}`, {
        cause: error,
      });
    }
    const controller = pausedController(producer);
    expect(
      controller.stepTimes.length,
      `${what}: one "Next step" stop per step, so each step's end can be looked at. ${describedSteps}`
    ).toBe(steps.length);
    return {
      what,
      steps: describedSteps,
      lines: steps.map(({ line }) => line),
      drawingAt: (step) => {
        controller.seekTime(controller.stepTimes[step - 1]);
        return listDrawingOf(COMPILED);
      },
      finished: () => {
        controller.finish();
        return listDrawingOf(COMPILED);
      },
      list,
    };
  };

export const look = (seen: Seen[], name: string) => seen.find((s) => s.name === name)?.look;

/** The drawn path of `name` ("head arrow", "node 10's arrow"), or `hidden`. */
export const pathIn = (seen: Seen[], name: string) =>
  (look(seen, name)?.path as string) ?? 'hidden';

export const centreOf = (seen: Seen[], name: string): [number, number] | undefined => {
  const circle = look(seen, `${name}'s circle`);
  return circle ? [Number(circle.cx), Number(circle.cy)] : undefined;
};

export const describeDrawing = (seen: Seen[]) =>
  seen
    .filter(({ name }) => /arrow$|circle$|label$/.test(name))
    .map(({ name, look: l }) =>
      name.endsWith('arrow')
        ? `${name}: ${l.path}`
        : name.endsWith('circle')
          ? `${name} at ${l.cx},${l.cy}`
          : `${name} at ${l.x},${l.y}`
    )
    .join('\n    ');

/**
 * Whether `path` (M x y Q x y x y) is a straight line that ends where an
 * arrow at `target`'s centre ends, and if not, why.
 */
export const straightAt = (path: string, target: [number, number]) => {
  const n = path
    .split(' ')
    .filter((t) => !/[A-Z]/.test(t))
    .map(Number);
  if (n.length !== 6) return `not an M … Q … path: ${path}`;
  const [sx, sy, qx, qy, ex, ey] = n;
  const problems: string[] = [];
  if (Math.hypot(qx - (sx + ex) / 2, qy - (sy + ey) / 2) > 0.5) {
    problems.push(
      `its control point ${qx},${qy} isn't halfway along, ${(sx + ex) / 2},${(sy + ey) / 2}`
    );
  }
  const [tx, ty] = target;
  const gap = Math.hypot(tx - ex, ty - ey);
  const across =
    Math.abs((ex - sx) * (ty - sy) - (ey - sy) * (tx - sx)) / (Math.hypot(ex - sx, ey - sy) || 1);
  if (Math.abs(gap - END_OFFSET) > 0.5 || across > 0.5) {
    problems.push(
      `it ends at ${ex},${ey}, not ${END_OFFSET} short of the target's centre ${tx},${ty} along its own line`
    );
  }
  return problems.length ? problems.join('; ') : 'straight, at the target';
};
