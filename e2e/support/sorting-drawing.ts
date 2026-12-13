import { expect, type Page } from '@playwright/test';

/**
 * The colour roles a sorting bar or pointer is drawn in, named after the canvas theme's tokens
 * (client/src/visualiser/canvasThemes.ts): `plain` is the theme's ink, which every bar rests in.
 */
export type ColourRole = 'plain' | 'accent' | 'compare' | 'pointer' | 'danger';

/** Each theme's colour for each role, as getComputedStyle reports it. */
const PALETTES: Record<'light' | 'dark', Record<ColourRole, string>> = {
  light: {
    plain: 'rgb(35, 34, 94)',
    accent: 'rgb(43, 101, 166)',
    compare: 'rgb(148, 102, 41)',
    pointer: 'rgb(18, 122, 156)',
    danger: 'rgb(197, 58, 58)',
  },
  dark: {
    plain: 'rgb(236, 238, 255)',
    accent: 'rgb(91, 141, 184)',
    compare: 'rgb(221, 187, 138)',
    pointer: 'rgb(143, 193, 222)',
    danger: 'rgb(255, 122, 122)',
  },
};

/** The role a computed colour stands for in either theme, or the colour itself when it is none of them. */
const ROLE_OF: Record<string, string> = Object.fromEntries(
  Object.values(PALETTES).flatMap((palette) => Object.entries(palette).map(([role, colour]) => [colour, role])),
);

/** One bar as a user sees it. */
export interface SortingBar {
  value: number;
  /** Which place in the row the bar stands in, 0 for the leftmost place. */
  slot: number;
  /** Which row the bar stands in: `second` is the row merge sort moves bars down to. */
  row: 'top' | 'second';
  /** The bar's colour role (or the raw colour if it matches no role). */
  colour: string;
  /** The colour role of the number under the bar. */
  label: string;
  /** `greyed` when the bar is faded out, as quick sort does to the bars outside the range it works on. */
  strength: 'full' | 'greyed';
}

/** A pointer triangle under the row: its colour role and the place it sits under (-1 is left of the first place). */
export interface SortingPointer {
  colour: string;
  slot: number;
}

export interface SortingView {
  bars: SortingBar[];
  /** The visible pointers, in the order they are drawn (quick sort draws `i` first, then `j`). */
  pointers: SortingPointer[];
}

/**
 * A view written out for assertions. Each row lists its places left to right, `·` for an empty place.
 * A bar is its value, with its colour role in brackets unless plain, then `label <role>` when the
 * number under it is in another colour, and `grey` when faded: `30`, `30[accent]`, `10[accent label plain grey]`.
 * `below` is merge sort's second row ('' when no bar is there). `pointers` is `<colour>@<place>` in drawing order.
 */
export interface DescribedView {
  top: string;
  below: string;
  pointers: string;
}

const describeBar = (bar: SortingBar): string => {
  const marks = [
    ...(bar.colour === 'plain' ? [] : [bar.colour]),
    ...(bar.label === bar.colour ? [] : [`label ${bar.label}`]),
    ...(bar.strength === 'greyed' ? ['grey'] : []),
  ];
  return marks.length ? `${bar.value}[${marks.join(' ')}]` : String(bar.value);
};

const describeRow = (bars: SortingBar[], places: number): string => {
  const at = new Map<number, string[]>();
  for (const bar of bars) at.set(bar.slot, [...(at.get(bar.slot) ?? []), describeBar(bar)]);
  const last = Math.max(places - 1, ...bars.map((bar) => bar.slot));
  const first = Math.min(0, ...bars.map((bar) => bar.slot));
  const cells: string[] = [];
  for (let slot = first; slot <= last; slot += 1) cells.push(at.get(slot)?.join('+') ?? '·');
  return cells.join(' ');
};

export const describeView = (view: SortingView): DescribedView => {
  const below = view.bars.filter((bar) => bar.row === 'second');
  return {
    top: describeRow(view.bars.filter((bar) => bar.row === 'top'), view.bars.length),
    below: below.length ? describeRow(below, view.bars.length) : '',
    pointers: view.pointers.map((pointer) => `${pointer.colour}@${pointer.slot}`).join(' '),
  };
};

/** What one Next step left behind: the code line marked, the drawing, and anything the step worked on that was off screen. */
export interface SortingStep {
  /** The readout's step number after this press. */
  step: number;
  /** The 1-based code line marked as the current step, or null when none is. */
  line: number | null;
  view: SortingView;
  /**
   * The bars and pointers this step worked on that were not wholly on screen (inside both the stage and
   * the window), each as `<what> at <box>, outside <visible box>`. A step works on a bar it lit (any colour
   * but plain, bar or number) or moved within the drawing (a camera pan alone moves nothing), and on every visible pointer.
   */
  offScreen: string[];
}

/**
 * Reads the sorting visualiser's drawing (#visualiser-canvas): its bars, their colours and the pointers
 * under them. Only this file knows how the drawing is built: each bar is a <rect> followed by the <text>
 * of its value, its left edge at x = 70 + 60 × place in the drawing's own units, resting on the line
 * y = 220; merge sort's second row is lower. A pointer is a <polygon> centred under the place it points at.
 * Bars and pointers drawn at opacity 0 are hidden and left out.
 */
export class SortingDrawing {
  constructor(private readonly page: Page) {}

  /** The drawing as it is now. */
  async view(): Promise<SortingView> {
    return this.page.locator('#visualiser-canvas').evaluate(readView, ROLE_OF);
  }

  /** The drawing once playback is paused and two reads 100 ms apart agree. */
  async settledView(context: string): Promise<SortingView> {
    let previous = '';
    let view: SortingView = { bars: [], pointers: [] };
    await expect
      .poll(
        async () => {
          const pausing = await this.page.getByRole('toolbar', { name: 'Playback' }).getByRole('button', { name: 'Pause' }).isVisible();
          view = await this.view();
          const now = JSON.stringify(view);
          const settled = !pausing && now === previous;
          previous = now;
          return settled;
        },
        { intervals: [100], message: `${context}: playback should be paused and the sorting drawing should stop changing` },
      )
      .toBe(true);
    return view;
  }

  /** `describeView` of the settled drawing. */
  async described(context: string): Promise<DescribedView> {
    return describeView(await this.settledView(context));
  }

  /**
   * From a paused point, presses Next step until the run's last step, one step at a time: each press waits
   * until the step readout shows the next step and playback has paused, then for the drawing to hold still
   * for two frames. Returns what each step left. The loop runs inside the page so a run of a thousand steps
   * doesn't pay a round trip per step. It reads the `Step N of M` readout even where narrow screens hide it.
   * `views: false` leaves each step's drawing out of the result (`bars` and `pointers` empty) for long runs.
   */
  async stepToTheEnd(context: string, { views = true } = {}): Promise<SortingStep[]> {
    const toolbar = this.page.getByRole('toolbar', { name: 'Playback' });
    const handles = {
      svg: await this.page.locator('#visualiser-canvas').elementHandle(),
      stage: await this.page.locator('[role="application"][aria-roledescription="drawing"]').first().elementHandle(),
      next: await toolbar.getByRole('button', { name: 'Next step' }).elementHandle(),
      readout: await toolbar.locator('xpath=..').getByText(/^\s*(No steps yet|Step \d+ of \d+)\s*$/).elementHandle(),
      toolbar: await toolbar.elementHandle(),
    };
    await this.page.addScriptTag({ content: `window.readSortingView = ${readView.toString()};` });
    const result = await this.page.evaluate(
      async ({ svg, stage, next, readout, toolbar: bar, roles, views: keep }) => {
        const readViewIn = (window as unknown as { readSortingView: ReadView }).readSortingView;
        if (!svg || !stage || !next || !readout || !bar) return { error: 'the drawing, stage, Next step button or step readout is missing' };
        const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const position = () => {
          const match = /Step (\d+) of (\d+)/.exec(readout.textContent ?? '');
          return match ? { step: Number(match[1]), of: Number(match[2]) } : null;
        };
        const pausing = () => Array.from(bar.querySelectorAll('button[aria-label="Pause"]')).some((button) => button.getBoundingClientRect().width > 0);
        const codeLine = () => {
          const items = Array.from(document.querySelectorAll('ol[aria-label="Code for this operation"] > li'));
          const index = items.findIndex((item) => item.getAttribute('aria-current') === 'step');
          return index < 0 ? null : index + 1;
        };
        // Where each bar and pointer is in the drawing's own units, so a camera pan doesn't count as a move.
        const boxes = () =>
          Array.from(svg.querySelectorAll<SVGGraphicsElement>('rect, polygon')).map((shape) => {
            const box = shape.getBBox();
            return `${Math.round(box.x)},${Math.round(box.y)},${Math.round(box.width)},${Math.round(box.height)}`;
          });
        const steps: SortingStep[] = [];
        let at = position();
        if (!at) return { error: `the readout shows "${readout.textContent}", not "Step N of M"` };
        let before = boxes();
        while (at.step < at.of) {
          const want = at.step + 1;
          (next as HTMLElement).click();
          const started = performance.now();
          for (;;) {
            await frame();
            const now = position();
            if (now?.step === want && !pausing()) break;
            if (performance.now() - started > 20_000) return { error: `Next step from Step ${at.step} of ${at.of} didn't stop at Step ${want} within 20 s; the readout shows "${readout.textContent}"` };
          }
          let seen = '';
          const drawing = svg as SVGSVGElement;
          for (let tries = 0; tries < 30; tries += 1) {
            await frame();
            const now = JSON.stringify([readViewIn(drawing, roles), boxes()]);
            if (now === seen) break;
            seen = now;
          }
          const view = readViewIn(drawing, roles);
          const after = boxes();
          const shown = stage.getBoundingClientRect();
          const visible = {
            left: Math.max(shown.left, 0),
            top: Math.max(shown.top, 0),
            right: Math.min(shown.right, window.innerWidth),
            bottom: Math.min(shown.bottom, window.innerHeight),
          };
          const offScreen: string[] = [];
          const shapes = Array.from(svg.querySelectorAll('rect, polygon'));
          shapes.forEach((shape, index) => {
            const style = getComputedStyle(shape);
            if (Number(style.opacity) === 0) return;
            const label = shape.tagName === 'rect' ? shape.nextElementSibling : null;
            const lit = shape.tagName === 'polygon' || roles[style.fill] !== 'plain' || (label && roles[getComputedStyle(label).fill] !== 'plain');
            if (!lit && before[index] === after[index]) return;
            for (const part of [shape, label]) {
              if (!part) continue;
              const box = part.getBoundingClientRect();
              const inside = box.left >= visible.left - 1 && box.right <= visible.right + 1 && box.top >= visible.top - 1 && box.bottom <= visible.bottom + 1;
              if (inside) continue;
              const what = shape.tagName === 'rect' ? `bar ${label?.textContent}${part === label ? "'s number" : ''}` : 'a pointer';
              const show = (b: { left: number; top: number; right: number; bottom: number }) => `x ${Math.round(b.left)}..${Math.round(b.right)}, y ${Math.round(b.top)}..${Math.round(b.bottom)}`;
              offScreen.push(`${what} at ${show(box)}, outside ${show(visible)}`);
            }
          });
          before = after;
          steps.push({ step: want, line: codeLine(), view: keep ? view : { bars: [], pointers: [] }, offScreen });
          at = position() ?? at;
        }
        return { steps };
      },
      { ...handles, roles: ROLE_OF, views },
    );
    if ('error' in result) throw new Error(`${context}: ${result.error}`);
    return result.steps;
  }
}

type ReadView = (svg: SVGSVGElement | SVGElement, roles: Record<string, string>) => SortingView;

/** Runs inside the page (stepToTheEnd adds its source to the page): the visible bars and pointers of the sorting drawing `svg`. */
function readView(svg: SVGSVGElement | SVGElement, roles: Record<string, string>): SortingView {
  const opacity = (element: Element) => {
    let value = 1;
    for (let el: Element | null = element; el && el !== svg.parentElement; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return 0;
      value *= Number(style.opacity);
    }
    return value;
  };
  const role = (colour: string) => roles[colour] ?? colour;
  const bars = Array.from(svg.querySelectorAll('rect'))
    .filter((rect) => opacity(rect) > 0)
    .map((rect) => {
      const box = rect.getBBox();
      const label = rect.nextElementSibling;
      return {
        value: Number(label?.textContent),
        slot: Math.round((box.x - 70) / 60),
        row: box.y + box.height > 221 ? ('second' as const) : ('top' as const),
        colour: role(getComputedStyle(rect).fill),
        label: label ? role(getComputedStyle(label).fill) : '(no number)',
        strength: opacity(rect) < 0.9 ? ('greyed' as const) : ('full' as const),
      };
    })
    .sort((a, b) => a.slot - b.slot || a.row.localeCompare(b.row));
  const pointers = Array.from(svg.querySelectorAll('polygon'))
    .filter((pointer) => opacity(pointer) > 0)
    .map((pointer) => {
      const box = pointer.getBBox();
      return { colour: role(getComputedStyle(pointer).fill), slot: Math.round((box.x + box.width / 2 - 95) / 60) };
    });
  return { bars, pointers };
}
