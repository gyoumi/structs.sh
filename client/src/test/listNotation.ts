import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import type { CanvasTarget } from '@/visualiser-src/common/canvasTarget';
import type { WrittenListStep } from '@/Services/compiler/__tests__/listStepsTestKit';
import type { Seen } from './bstStepParity';
import { listDrawingOf } from './listStepParity';

// A jsdom stage's linked list (listDrawingOf) written in the notation of the
// e2e recordings (e2e/support/list-notation.ts): `head`, `row`, `below` and
// `pointers`, so a jsdom run can be checked against what a browser recorded.
// It places things as e2e/support/list-view.ts documents today's build: a
// node on the row centred at x = 128 + 102 × place, y = 150, one below it at
// x = 78 + 102 × gap; an arrow points at the node whose centre is nearest its
// end, and is curved when its control point is more than 1 off the straight
// line; a pointer is under the place its triangle is centred on. It reads
// only a list at rest, so it writes no marks: anything off shows as a
// different place, colour or arrow.

type Written = Omit<WrittenListStep, 'line'>;

type Drawn = {
  value: string;
  row: boolean;
  place: number;
  x: number;
  y: number;
  colour: string;
  arrow: string | null;
};

const numbersIn = (path: string) =>
  path
    .split(' ')
    .filter((t) => !/[A-Z]/.test(t))
    .map(Number);

const ROW_Y = 150;

const roleOf = (stroke: string) => {
  const roles: Record<string, string> = {
    [canvasTheme.ink.toLowerCase()]: '',
    [canvasTheme.accent.toLowerCase()]: '[accent]',
    [canvasTheme.danger.toLowerCase()]: '[danger]',
  };
  return roles[stroke] ?? `[${stroke}]`;
};

/** Where an arrow's path leads among `nodes`, `→20` or `⌒20`, with `#k` for a repeated value. */
const arrowOf = (path: string, nodes: (Drawn & { label: string })[]) => {
  const [sx, sy, qx, qy, ex, ey] = numbersIn(path);
  const chord = Math.hypot(ex - sx, ey - sy) || 1;
  const offLine = Math.abs((ex - sx) * (qy - sy) - (ey - sy) * (qx - sx)) / chord;
  const nearest = [...nodes].sort(
    (a, b) => Math.hypot(a.x - ex, a.y - ey) - Math.hypot(b.x - ex, b.y - ey)
  )[0];
  return `${offLine > 1 ? '⌒' : '→'}${nearest?.label ?? '?'}`;
};

/** The drawing of the list on `target`, as the e2e recordings write it. */
export const writtenStage = (target: CanvasTarget): Written => {
  const seen = listDrawingOf(target);
  const look = (name: string) => seen.find((s) => s.name === name)?.look;
  const circles = seen.filter((s) => s.name.endsWith("'s circle"));
  const nodes: Drawn[] = circles.map(({ name, look: circle }: Seen) => {
    const node = name.slice(0, -"'s circle".length);
    const x = Number(circle.cx);
    const y = Number(circle.cy);
    const row = Math.abs(y - ROW_Y) < 1;
    const arrow = look(`${node}'s arrow`);
    return {
      value: node.replace(/^node /, '').replace(/ #\d+$/, ''),
      row,
      place: Math.round((x - (row ? 128 : 78)) / 102),
      x,
      y,
      colour: roleOf(String(circle.stroke)),
      arrow: arrow ? String(arrow.path) : null,
    };
  });
  const leftToRight = [...nodes].sort((a, b) => a.x - b.x || a.y - b.y);
  const labelled = leftToRight.map((node) => {
    const same = leftToRight.filter((n) => n.value === node.value);
    return {
      ...node,
      label: same.length > 1 ? `${node.value}#${same.indexOf(node) + 1}` : node.value,
    };
  });
  const text = (node: (typeof labelled)[number]) =>
    `${node.value}${node.colour}${node.arrow ? arrowOf(node.arrow, labelled) : ''}`;
  const row = labelled.filter((n) => n.row);
  const first = Math.min(0, ...row.map((n) => n.place));
  const last = Math.max(-1, ...row.map((n) => n.place));
  const cells: string[] = [];
  for (let place = first; place <= last; place += 1) {
    const here = row.filter((n) => n.place === place);
    cells.push(here.length ? here.map(text).join('+') : '·');
  }
  const headArrow = look('head arrow');
  const pointers = ['current', 'prev'].flatMap((id) => {
    const pointer = look(`${id} pointer`);
    if (!pointer) return [];
    const xs = numbersIn(String(pointer.arrow)).filter((_, i) => i % 2 === 0);
    const place = Math.round(((Math.min(...xs) + Math.max(...xs)) / 2 - 128) / 102);
    const under = row.find((n) => n.place === place);
    return [`${id === 'current' ? 'curr' : 'prev'}@${under ? under.label : `place ${place}`}`];
  });
  return {
    head: headArrow ? arrowOf(String(headArrow.path), labelled) : 'hidden',
    row: cells.join(' '),
    below: labelled
      .filter((n) => !n.row)
      .map((n) => `gap ${n.place}: ${text(n)}`)
      .join(' '),
    pointers: pointers.join(' '),
  };
};
