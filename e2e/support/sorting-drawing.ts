import type { Page } from '@playwright/test';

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

/** Where a number is drawn: the place it is centred under, and its row (`above` is higher than the top row's numbers). */
export interface NumberPlace {
  slot: number;
  row: 'above' | 'top' | 'second';
}

/** Where a bar's own number is drawn, judged against the bar. */
export interface BarNumber extends NumberPlace {
  /**
   * Whether the number is where today's build draws it: centred across the bar, with its centre 10 below the
   * bar's base (9.7 to 10 measured), each to within 1 unit of the drawing.
   */
  under: boolean;
  /** How far the number's centre is from that spot, across and down, rounded. */
  dx: number;
  dy: number;
}

/** One bar as a user sees it. */
export interface SortingBar {
  /** The value its number shows; NaN when the bar has no number element after it. */
  value: number;
  /** Which place in the row the bar stands in, 0 for the leftmost place. */
  slot: number;
  /** Which row the bar stands in: `second` is the row merge sort moves bars down to. */
  row: 'top' | 'second';
  /** The bar's colour role (or the raw colour if it matches no role). */
  colour: string;
  /** The colour role of the number under the bar. */
  label: string;
  /** Where the bar's own number is drawn; null when the number is hidden. */
  number: BarNumber | null;
  /** The bar's drawn height, rounded, when it isn't the height today's build gives its value; otherwise null. */
  wrongHeight: number | null;
  /** `greyed` when the bar is faded out, as quick sort does to the bars outside the range it works on. */
  strength: 'full' | 'greyed';
}

/** A number drawn with no visible bar of its own. */
export interface LooseNumber extends NumberPlace {
  value: number;
  colour: string;
}

/** A pointer triangle under the row: its colour role and the place it sits under (-1 is left of the first place). */
export interface SortingPointer {
  colour: string;
  slot: number;
}

export interface SortingView {
  bars: SortingBar[];
  /** Visible numbers whose bar is hidden or missing. Today's build draws none. */
  loose: LooseNumber[];
  /** The visible pointers, in the order they are drawn (quick sort draws `i` first, then `j`). */
  pointers: SortingPointer[];
}

/**
 * A view written out for assertions. Each row lists its places left to right, `·` for an empty place.
 * A bar is its value, with its colour role in brackets unless plain, then `label <role>` when the
 * number under it is in another colour, and `grey` when faded: `30`, `30[accent]`, `10[accent label plain grey]`.
 * A bar whose number is hidden is marked `no number`. One whose number is in another place is marked
 * `number <row> <place>`, where the number is: `10[accent number top 0]`; one whose number is in its own
 * place but not where today's build puts it, `number moved <across>,<down>`: `10[number moved 0,+4]`. A bar
 * whose height doesn't match its value is marked `height <drawn height>`: `30[height 0]`. A number with no
 * visible bar is `(<value>)` in its row, with its colour and `above` when it sits higher than the top row's
 * numbers. A bar with no number element at all is `?[no number]`.
 * `below` is merge sort's second row ('' when nothing is there). `pointers` is `<colour>@<place>` in drawing order.
 */
export interface DescribedView {
  top: string;
  below: string;
  pointers: string;
}

/** Runs in Node and, added by stepToTheEnd, inside the page, so it uses nothing outside itself. */
const describeBar = (bar: SortingBar): string => {
  const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
  const number = bar.number;
  const misplaced = number && !number.under ? [number.slot === bar.slot && number.row === bar.row ? `number moved ${signed(number.dx)},${signed(number.dy)}` : `number ${number.row} ${number.slot}`] : [];
  const marks = [
    ...(bar.colour === 'plain' ? [] : [bar.colour]),
    ...(number && bar.label !== bar.colour ? [`label ${bar.label}`] : []),
    ...(number ? [] : ['no number']),
    ...misplaced,
    ...(bar.wrongHeight === null ? [] : [`height ${bar.wrongHeight}`]),
    ...(bar.strength === 'greyed' ? ['grey'] : []),
  ];
  const value = Number.isNaN(bar.value) ? '?' : String(bar.value);
  return marks.length ? `${value}[${marks.join(' ')}]` : value;
};

/** Runs in Node and, added by stepToTheEnd, inside the page, so it uses nothing outside itself. */
const describeLoose = (number: LooseNumber): string =>
  `(${[number.value, ...(number.colour === 'plain' ? [] : [number.colour]), ...(number.row === 'above' ? ['above'] : [])].join(' ')})`;

const describeRow = (cells: { slot: number; text: string }[], places: number): string => {
  const at = new Map<number, string[]>();
  for (const cell of cells) at.set(cell.slot, [...(at.get(cell.slot) ?? []), cell.text]);
  const last = Math.max(places - 1, ...cells.map((cell) => cell.slot));
  const first = Math.min(0, ...cells.map((cell) => cell.slot));
  const out: string[] = [];
  for (let slot = first; slot <= last; slot += 1) out.push(at.get(slot)?.join('+') ?? '·');
  return out.join(' ');
};

export const describeView = (view: SortingView): DescribedView => {
  const cells = (row: 'top' | 'second') => [
    ...view.bars.filter((bar) => bar.row === row).map((bar) => ({ slot: bar.slot, text: describeBar(bar) })),
    ...view.loose.filter((number) => (number.row === 'second') === (row === 'second')).map((number) => ({ slot: number.slot, text: describeLoose(number) })),
  ];
  const below = cells('second');
  return {
    top: describeRow(cells('top'), view.bars.length),
    below: below.length ? describeRow(below, view.bars.length) : '',
    pointers: view.pointers.map((pointer) => `${pointer.colour}@${pointer.slot}`).join(' '),
  };
};

/** Every bar drawn after a step, in brief: kept even when a long run leaves the views out. */
export interface DrawnSummary {
  /** The values of the visible bars, smallest first, so a bar that is hidden or drawn twice shows. */
  values: number[];
  /**
   * Each thing wrong with the bars as drawn, as `bar <described bar> at <row> <place>: <what>`: a bar with no
   * number, a number not where today's build puts it, a height that doesn't match the value, two bars in one
   * place of a row, and any number with no bar. Empty for every step of today's build.
   */
  faults: string[];
}

/** What one Next step left behind: the code line marked, the drawing, and anything the step worked on that was off screen. */
export interface SortingStep {
  /** The readout's step number after this press. */
  step: number;
  /** The 1-based code line marked as the current step, with both aria-current="step" and the data-current highlight. */
  line: number;
  view: SortingView;
  drawn: DrawnSummary;
  /**
   * The bars and pointers this step worked on that were not wholly on screen (inside both the stage and
   * the window), each as `<what> at <box>, outside <visible box>`. A step works on a bar it lit (any colour
   * but plain, bar or number) or moved within the drawing (a camera pan alone moves nothing), and on every visible pointer.
   */
  offScreen: string[];
}

type ReadView = (svg: SVGSVGElement | SVGElement, roles: Record<string, string>) => SortingView;

interface InPage {
  readSortingView: ReadView;
  describeSortingBar: typeof describeBar;
  describeSortingLoose: typeof describeLoose;
}

/**
 * Reads the sorting visualiser's drawing (#visualiser-canvas): its bars, their numbers and colours, and the
 * pointers under them. Only this file knows how the drawing is built: each bar is a <rect> followed by the
 * <text> of its value, its left edge at x = 70 + 60 × place in the drawing's own units, resting on the line
 * y = 220, √(90 × |value|) × 2.2 high (getBarHeight with the app's sortBarScale, measured from today's build),
 * with its number centred 10 below that; merge sort's second row is lower. A pointer is a <polygon>
 * centred under the place it points at. Bars, numbers and pointers drawn at opacity 0, with fill-opacity 0, or
 * with no fill are hidden and left out.
 */
export class SortingDrawing {
  constructor(private readonly page: Page) {}

  /** The drawing as it is now. */
  async view(): Promise<SortingView> {
    return this.page.locator('#visualiser-canvas').evaluate(readView, ROLE_OF);
  }

  /** `describeView` of the drawing as it is now. */
  async describedNow(): Promise<DescribedView> {
    return describeView(await this.view());
  }

  /**
   * From a paused point, presses Next step until the run's last step, one step at a time: each press waits
   * until the step readout shows the next step and playback has paused, then for the drawing, the readout and
   * the play button to hold still, the drawing both in its own units and on screen (camera pan included), for
   * two frames with no camera transition running. A step that doesn't settle within 5 s, or whose readout moves
   * past it (or changes its total, or starts playing) before it settles, is an error naming the step. Returns what
   * each step left. The loop runs inside the page so a run of a thousand steps doesn't pay a round trip per step.
   * It reads the `Step N of M` readout even where narrow screens hide it. `views: false` leaves each step's bars
   * and numbers out of the result for long runs, but keeps its pointers and its `drawn` summary. A step that
   * doesn't mark exactly one code line with aria-current="step", and the same one line with the data-current
   * highlight, is an error naming the step and both lists of lines.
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
    await this.page.addScriptTag({
      content: `window.readSortingView = ${readView.toString()}; window.describeSortingBar = ${describeBar.toString()}; window.describeSortingLoose = ${describeLoose.toString()};`,
    });
    const result = await this.page.evaluate(
      async ({ svg, stage, next, readout, toolbar: bar, roles, views: keep }) => {
        const { readSortingView: readViewIn, describeSortingBar: describeOne, describeSortingLoose: describeNumber } = window as unknown as InPage;
        if (!svg || !stage || !next || !readout || !bar) return { error: 'the drawing, stage, Next step button or step readout is missing' };
        const drawing = svg as SVGSVGElement;
        const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const position = () => {
          const match = /Step (\d+) of (\d+)/.exec(readout.textContent ?? '');
          return match ? { step: Number(match[1]), of: Number(match[2]) } : null;
        };
        const pausing = () => Array.from(bar.querySelectorAll('button[aria-label="Pause"]')).some((button) => button.getBoundingClientRect().width > 0);
        const codeLines = () => {
          const items = Array.from(document.querySelectorAll('ol[aria-label="Code for this operation"] > li'));
          const marked = (has: (item: Element) => boolean) => items.flatMap((item, index) => (has(item) ? [index + 1] : []));
          return { aria: marked((item) => item.getAttribute('aria-current') === 'step'), highlight: marked((item) => item.hasAttribute('data-current')) };
        };
        // The stage's camera eases its transform over about 420 ms; the drawing isn't settled while it runs.
        const panning = () =>
          stage.getAnimations({ subtree: true }).some((animation) => animation instanceof CSSTransition && animation.transitionProperty === 'transform' && animation.playState === 'running');
        const sample = () => {
          const shapes = Array.from(svg.querySelectorAll<SVGGraphicsElement>('rect, polygon, text'));
          return {
            readout: readout.textContent ?? '',
            playing: pausing(),
            view: readViewIn(drawing, roles),
            // Where each shape is in the drawing's own units, so a camera pan doesn't count as a move.
            boxes: shapes.map((shape) => {
              const box = shape.getBBox();
              return `${Math.round(box.x)},${Math.round(box.y)},${Math.round(box.width)},${Math.round(box.height)}`;
            }),
            // Where each shape is on screen, camera included, to the tenth of a pixel.
            screen: shapes.map((shape) => {
              const box = shape.getBoundingClientRect();
              return [box.left, box.top, box.right, box.bottom].map((edge) => edge.toFixed(1)).join(',');
            }),
          };
        };
        const summarise = (view: SortingView): DrawnSummary => {
          const taken = new Map<string, number>();
          for (const one of view.bars) taken.set(`${one.row} ${one.slot}`, (taken.get(`${one.row} ${one.slot}`) ?? 0) + 1);
          const faults = view.bars.flatMap((one) => {
            const what = [
              ...(Number.isNaN(one.value) ? ['no number element'] : []),
              ...(one.number ? [] : ['its number is hidden']),
              ...(one.number && !one.number.under ? [`its number is at ${one.number.row} ${one.number.slot}, ${one.number.dx} across and ${one.number.dy} down from its spot`] : []),
              ...(one.wrongHeight === null ? [] : [`${one.wrongHeight} high, not the height of ${one.value}`]),
              ...((taken.get(`${one.row} ${one.slot}`) ?? 0) > 1 ? ['another bar is in the same place'] : []),
            ];
            return what.length ? [`bar ${describeOne(one)} at ${one.row} ${one.slot}: ${what.join(', ')}`] : [];
          });
          const loose = view.loose.map((number) => `number ${describeNumber(number)} at ${number.row} ${number.slot}: no bar of its own`);
          return { values: view.bars.map((one) => one.value).sort((a, b) => a - b), faults: [...faults, ...loose] };
        };
        const steps: SortingStep[] = [];
        let at = position();
        if (!at) return { error: `the readout shows "${readout.textContent}", not "Step N of M"` };
        let before = sample().boxes;
        while (at.step < at.of) {
          const want = at.step + 1;
          const total = at.of;
          // Why a sample is not of step `want`, paused: its readout moved past it or changed total, or it is playing.
          const movedOn = (shown: string, playing: boolean) => {
            const now = /Step (\d+) of (\d+)/.exec(shown);
            if (now && Number(now[1]) > want) return `the readout moved past it, to "${shown}"`;
            if (now && Number(now[2]) !== total) return `the readout's total changed, to "${shown}"`;
            return playing && now && Number(now[1]) === want ? 'playback started again' : null;
          };
          (next as HTMLElement).click();
          const started = performance.now();
          for (;;) {
            await frame();
            const now = position();
            if (now?.step === want && !pausing()) break;
            const moved = movedOn(readout.textContent ?? '', false);
            if (moved) return { error: `step ${want} of ${total}: Next step from Step ${at.step}, but ${moved} before it showed Step ${want}, paused` };
            if (performance.now() - started > 20_000) return { error: `Next step from Step ${at.step} of ${total} didn't stop at Step ${want} within 20 s; the readout shows "${readout.textContent}"` };
          }
          const stopped = performance.now();
          let settled = sample();
          for (let seen = JSON.stringify(settled); ; ) {
            await frame();
            settled = sample();
            const moved = movedOn(settled.readout, settled.playing);
            if (moved) return { error: `step ${want} of ${total}: ${moved} while waiting for the drawing to settle, so no drawing of step ${want} was read` };
            const now = JSON.stringify(settled);
            if (now === seen && !panning()) break;
            seen = now;
            if (performance.now() - stopped > 5_000) {
              return { error: `step ${want} of ${total}: the drawing was still moving 5 s after the readout reached Step ${want} (bars, numbers or pointers changing in the drawing or on screen, or the camera still panning)` };
            }
          }
          const lines = codeLines();
          if (lines.aria.length !== 1 || lines.highlight.length !== 1 || lines.aria[0] !== lines.highlight[0]) {
            return {
              error: `step ${want} of ${total}: the code panel should mark exactly one line as the current step, the same line with aria-current="step" and with the data-current highlight; aria-current="step" is on lines [${lines.aria.join(', ')}], data-current on lines [${lines.highlight.join(', ')}]`,
            };
          }
          const { view, boxes: after } = settled;
          const shown = stage.getBoundingClientRect();
          const visible = {
            left: Math.max(shown.left, 0),
            top: Math.max(shown.top, 0),
            right: Math.min(shown.right, window.innerWidth),
            bottom: Math.min(shown.bottom, window.innerHeight),
          };
          const offScreen: string[] = [];
          const shapes = Array.from(svg.querySelectorAll('rect, polygon, text'));
          shapes.forEach((shape, index) => {
            if (shape.tagName === 'text') return;
            const style = getComputedStyle(shape);
            if (Number(style.opacity) === 0 || style.fill === 'none' || Number(style.fillOpacity) === 0) return;
            const label = shape.tagName === 'rect' ? shape.nextElementSibling : null;
            const lit = shape.tagName === 'polygon' || roles[style.fill] !== 'plain' || (label && roles[getComputedStyle(label).fill] !== 'plain');
            const labelIndex = label ? shapes.indexOf(label) : -1;
            const moved = before[index] !== after[index] || (labelIndex >= 0 && before[labelIndex] !== after[labelIndex]);
            if (!lit && !moved) return;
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
          steps.push({ step: want, line: lines.aria[0], view: keep ? view : { bars: [], loose: [], pointers: view.pointers }, drawn: summarise(view), offScreen });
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

/** Runs inside the page (stepToTheEnd adds its source to the page): the visible bars, numbers and pointers of the sorting drawing `svg`. */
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
  // Drawn: not faded out, and filled with something that shows.
  const drawn = (element: Element) => {
    const style = getComputedStyle(element);
    return opacity(element) > 0 && style.fill !== 'none' && Number(style.fillOpacity) > 0;
  };
  const role = (colour: string) => roles[colour] ?? colour;
  // A shape's box in the drawing's own units, with any transform on it or its groups applied; a camera pan cancels out.
  const fromScreen = (svg as SVGGraphicsElement).getScreenCTM()?.inverse();
  const boxOf = (shape: SVGGraphicsElement) => {
    const box = shape.getBBox();
    const onScreen = shape.getScreenCTM();
    const matrix = fromScreen && onScreen ? fromScreen.multiply(onScreen) : new DOMMatrix();
    const corners = [
      [box.x, box.y],
      [box.x + box.width, box.y],
      [box.x, box.y + box.height],
      [box.x + box.width, box.y + box.height],
    ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
    const xs = corners.map((corner) => corner.x);
    const ys = corners.map((corner) => corner.y);
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return { left, right, top, bottom, cx: (left + right) / 2, cy: (top + bottom) / 2 };
  };
  // A number's place: under place p at x = 95 + 60p; the top row's numbers at y = 230, the second row's lower.
  const placeOf = (centre: { cx: number; cy: number }) => ({
    slot: Math.round((centre.cx - 95) / 60),
    row: centre.cy < 225 ? ('above' as const) : centre.cy <= 235 ? ('top' as const) : ('second' as const),
  });
  const shown = (element: Element | null): element is SVGTextElement => !!element && element.tagName === 'text' && drawn(element);
  const visibleRects = Array.from(svg.querySelectorAll('rect')).filter(drawn);
  const owned = new Set<Element | null>(visibleRects.map((rect) => rect.nextElementSibling));
  const bars = visibleRects
    .map((rect) => {
      const box = boxOf(rect);
      const label = rect.nextElementSibling?.tagName === 'text' ? rect.nextElementSibling : null;
      const value = label ? Number(label.textContent) : NaN;
      const height = box.bottom - box.top;
      const numberBox = shown(label) ? boxOf(label) : null;
      // Today's build centres the number across the bar, 10 below its base.
      const dx = numberBox ? numberBox.cx - box.cx : 0;
      const dy = numberBox ? numberBox.cy - (box.bottom + 10) : 0;
      return {
        value,
        slot: Math.round((box.left - 70) / 60),
        row: box.bottom > 221 ? ('second' as const) : ('top' as const),
        colour: role(getComputedStyle(rect).fill),
        label: label ? role(getComputedStyle(label).fill) : '(no number)',
        number: numberBox ? { ...placeOf(numberBox), under: Math.abs(dx) <= 1 && Math.abs(dy) <= 1, dx: Math.round(dx), dy: Math.round(dy) } : null,
        wrongHeight: Number.isNaN(value) || Math.abs(height - Math.sqrt(Math.abs(value) * 90) * 2.2) <= 0.5 ? null : Math.round(height),
        strength: opacity(rect) < 0.9 ? ('greyed' as const) : ('full' as const),
      };
    })
    .sort((a, b) => a.slot - b.slot || a.row.localeCompare(b.row));
  const loose = Array.from(svg.querySelectorAll('text'))
    .filter((text) => !owned.has(text) && shown(text))
    .map((text) => ({ value: Number(text.textContent), colour: role(getComputedStyle(text).fill), ...placeOf(boxOf(text)) }))
    .sort((a, b) => a.slot - b.slot);
  const pointers = Array.from(svg.querySelectorAll('polygon'))
    .filter(drawn)
    .map((pointer) => ({ colour: role(getComputedStyle(pointer).fill), slot: placeOf(boxOf(pointer)).slot }));
  return { bars, loose, pointers };
}
