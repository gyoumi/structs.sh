import { expect, type Page } from '@playwright/test';
import { HashTableStrategyPicker, type Strategy } from './hash-table-strategy';
import { type HeapOrder, HeapPage } from './heap-page';
import { linkOf, type MotionCase } from './motion-cases';
import { readMotion, type MotionView } from './motion-view';
import type { VisualiserOperation } from './visualiser-cases';
import { DetailedVisualiserPage } from './visualiser-details';

/** What the page shows with the progress slider at one place. */
export interface MotionSample {
  /** The slider's value, 0 to 100, in tenths. */
  at: number;
  readout: string;
  /** The 1-based code line marked, or null when none is. */
  line: number | null;
  view: MotionView;
}

/** One operation of a case, moved through with the progress slider. */
export interface MotionRun {
  /** How many steps the readout counts, 0 for an operation that plays nothing. */
  steps: number;
  /** The narration once the run is at its end. */
  narration: string;
  /** Just the page as it is left, with no slider to move, for an operation that plays nothing. */
  samples: MotionSample[];
}

/** Places read for each step, on average, going forwards; half as many are read coming back. */
const PLACES_PER_STEP = 4;
const MOST_PLACES = 240;

/** The slider values to read for a run of `steps` steps: forwards from 0 to 100, back to 0, then to the end again. */
const placesFor = (steps: number): number[] => {
  const spread = (count: number) => Array.from({ length: count + 1 }, (_, i) => Math.round((i * 1000) / count) / 10);
  const forwards = Math.min(MOST_PLACES, Math.max(20, steps * PLACES_PER_STEP));
  return [...spread(forwards), ...spread(Math.ceil(forwards / 2)).reverse().slice(1), 100];
};

/**
 * Moves the progress slider to each of `places` and reads the page there, once it has held still for a frame. With no
 * places it only waits for the page to hold still, as bars added to an array fade in without a run. The page needs
 * `window.motionRead` (see `playMotion`).
 */
const readPlaces = async (page: Page, places: number[], context: string): Promise<MotionSample[]> => {
  const result = await page.evaluate(async (at) => {
    const read = (window as unknown as { motionRead: (svg: SVGSVGElement) => MotionView }).motionRead;
    const svg = document.querySelector<SVGSVGElement>('#visualiser-canvas');
    const slider = document.querySelector<HTMLInputElement>('input[aria-label="Animation progress"]');
    const bar = document.querySelector('[role="toolbar"][aria-label="Playback"]')?.parentElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    const readout = Array.from(bar?.querySelectorAll('*') ?? []).find((el) => /^(Step \d+ of \d+|No steps yet)$/.test(el.textContent ?? ''));
    if (!svg || !slider || !readout || !setValue) return { error: 'the drawing, progress slider or step readout is missing' };
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const now = () => {
      const lines = Array.from(document.querySelectorAll('ol[aria-label="Code for this operation"] > li'));
      const line = lines.findIndex((item) => item.getAttribute('aria-current') === 'step') + 1;
      return { readout: readout.textContent ?? '', line: line || null, view: read(svg) };
    };
    const moveTo = (value: number) => {
      setValue.call(slider, String(value));
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      slider.dispatchEvent(new Event('change', { bubbles: true }));
    };
    /** What the page shows once it has held still for a frame, with the slider at `value` if one is given. */
    const settled = async (value?: number) => {
      const started = performance.now();
      for (let seen = ''; performance.now() - started < 5_000; ) {
        await frame();
        const shown = now();
        const text = JSON.stringify(shown);
        if (text === seen && (value === undefined || Math.abs(Number(slider.value) - value) < 0.05)) return shown;
        seen = text;
      }
      return null;
    };
    if (!at.length) {
      const shown = await settled();
      return shown ? { samples: [{ at: 0, ...shown }] } : { error: 'after an operation that plays nothing, the page was still changing after 5 s' };
    }
    // Pauses the run. A slider still at 0 would ignore being moved to 0, and the run would play on.
    moveTo(0.1);
    await frame();
    const samples = [];
    for (const value of at) {
      moveTo(value);
      const shown = await settled(value);
      if (!shown) return { error: `with the slider moved to ${value}% the page was still changing after 5 s (the slider reads ${slider.value}%)` };
      samples.push({ at: value, ...shown });
    }
    return { samples };
  }, places);
  if ('error' in result) throw new Error(`${context}: ${result.error}`);
  return result.samples as MotionSample[];
};

/**
 * What tells one run from the next: the narration, which names the operation, and the readout. The readout is read
 * last, so that a new narration never comes with the run before's readout.
 */
const stateOf = async (visualiser: DetailedVisualiserPage) => {
  const narration = await visualiser.narration();
  return { narration, readout: await visualiser.transport.readout() };
};

/** A heap's operations that its header's Heap order picker runs, and the order each picks. */
const ORDER_PICKED: Partial<Record<string, HeapOrder>> = { switchToMin: 'min', switchToMax: 'max' };

/** A hash table's operations that its header's Collision strategy picker runs, and the strategy each picks. */
const STRATEGY_PICKED: Partial<Record<string, Strategy>> = { switchToLinear: 'linear', switchToQuadratic: 'quadratic', switchToDouble: 'double', switchToChaining: 'chaining' };

/** Runs an operation the way the page offers it: from the Operations menu, or with the header's picker. */
const press = async (visualiser: DetailedVisualiserPage, { command, args }: VisualiserOperation, context: string): Promise<void> => {
  const order = ORDER_PICKED[command];
  const strategy = STRATEGY_PICKED[command];
  if (order) await new HeapPage(visualiser.page).chooseOrder(order, context);
  else if (strategy) await new HashTableStrategyPicker(visualiser.page).choose(strategy, context);
  else await visualiser.run(command, ...args);
};

/** How many steps a readout says its run has: 0 for `No steps yet`. */
const stepsIn = (readout: string): number => Number(/ of (\d+)$/.exec(readout)?.[1] ?? 0);

/**
 * Presses Run, and waits for the readout of the new run: Step 0 or a little on, or `No steps yet`. The run before was
 * left at its last step, so one that is narrated the same has started once the readout is at another step, or has
 * another number of steps. One that is narrated differently may be at its last step already: some have a single step
 * that takes a moment.
 */
const start = async (visualiser: DetailedVisualiserPage, operation: VisualiserOperation, context: string): Promise<string> => {
  const before = await stateOf(visualiser);
  await press(visualiser, operation, context);
  expect(await visualiser.operationError(operation.command), `${context}: the operation should run, with no error under its boxes`).toBe('');
  let readout = '';
  await expect
    .poll(
      async () => {
        const now = await stateOf(visualiser);
        readout = now.readout;
        return now.narration !== before.narration || stepsIn(readout) !== stepsIn(before.readout) || (readout !== before.readout && !/^Step (\d+) of \1$/.test(readout));
      },
      { message: `${context}: Run should start the operation, and the readout should show its first steps, or No steps yet`, intervals: [20] },
    )
    .toBe(true);
  return readout;
};

/**
 * Opens the case and runs its operations one after another on the same page, moving through each with the slider.
 * A run starts at the slowest speed and the slider takes over at once, during its first step. So every later step
 * is first drawn at a place the slider was put, not wherever the browser's frames fell: where two animations share a
 * colour, the second starts from what the first had drawn by then.
 */
export const playMotion = async (page: Page, c: MotionCase, context: string): Promise<MotionRun[]> => {
  const visualiser = new DetailedVisualiserPage(page);
  await visualiser.open(c.topic, linkOf(c));
  await visualiser.transport.setSpeed(0.25);
  await page.addScriptTag({ content: `window.motionRead = ${readMotion.toString()};` });
  // Labels are placed by measuring them, so those an operation draws or moves need the page's font.
  await page.evaluate(async () => void (await document.fonts.ready));
  const runs: MotionRun[] = [];
  for (const [index, operation] of c.operations.entries()) {
    const at = `${context}, operation ${index + 1} of ${c.operations.length}`;
    const steps = stepsIn(await start(visualiser, operation, at));
    const samples = await readPlaces(page, steps ? placesFor(steps) : [], at);
    runs.push({ steps, narration: await visualiser.narration(), samples });
  }
  return runs;
};
