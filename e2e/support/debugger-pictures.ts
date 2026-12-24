import { expect, type Page } from '@playwright/test';
import { READ_CANVAS_SOURCE, readCanvas, type RawCanvas } from './canvas-reader';
import type { DebuggerPage } from './debugger-page';
import type { Frame } from './debugger-frames';
import { pictureOf, type Picture } from './debugger-picture';
import type { DebuggerProgram } from './debugger-programs';
import { speedUp } from './page-speed';

/**
 * Steps a program in the visual debugger and reads its canvas once each step has settled
 * (docs/structs-compiler.md, section 13).
 *
 * `speed` runs the page's clocks that many times faster (page-speed.ts), so the canvas's motions (1.5 s for a list,
 * 400 ms for a tree) end sooner; 1 is real time. A step has settled once STILL_READS reads in a row match, spread
 * over STILL_MS of page time, longer than any motion. The recorder takes each program at FAST and in real time, and
 * writes nothing unless the two read the same.
 */
export const FAST = 40;

/** A step as the debugger showed it: the line the editor highlights and the picture. */
export type ShownStep = { line: number | null } & Picture;

const STILL_MS = 1_600;
const STILL_READS = 3;

export class DebuggerPictures {
  private readonly page: Page;

  constructor(
    private readonly debuggerPage: DebuggerPage,
    private readonly speed: number,
  ) {
    this.page = debuggerPage.page;
  }

  /** Real time between reads while settling: STILL_MS of page time over the reads, and no less than 25 ms. */
  private get pollMs(): number {
    return Math.max(25, Math.ceil(STILL_MS / this.speed / (STILL_READS - 1)));
  }

  /** Opens `program` and compiles it, ready for its first step. */
  async open({ file }: DebuggerProgram): Promise<void> {
    await speedUp(this.page, this.speed);
    await this.debuggerPage.openProgram(file);
    await this.debuggerPage.startSession();
  }

  /** The canvas as it is now. */
  read(): Promise<RawCanvas> {
    return readCanvas(this.debuggerPage.visualiser);
  }

  /** The line highlighted and the picture, once nothing on the canvas moves. */
  async settled(context: string): Promise<ShownStep> {
    const canvas = await this.settledCanvas(context);
    return { line: await this.debuggerPage.currentLine(), ...pictureOf(canvas) };
  }

  /** The canvas once STILL_READS reads in a row match. */
  async settledCanvas(context: string): Promise<RawCanvas> {
    const reads: string[] = [];
    const still = async () => {
      reads.push(JSON.stringify(await this.read()));
      return reads.length >= STILL_READS && reads.slice(-STILL_READS).every((read) => read === reads.at(-1));
    };
    try {
      await expect.poll(still, { intervals: [this.pollMs], timeout: 20_000 }).toBe(true);
    } catch {
      throw new Error(`${context}: the canvas kept moving through ${reads.length} reads at ${this.speed}x; the last read: ${reads.at(-1)}`);
    }
    return JSON.parse(reads.at(-1)!) as RawCanvas;
  }

  /**
   * Steps forward to the end of the session, reading each step. Types the program's input when the
   * editor first highlights its line, before stepping over it.
   */
  async forward(program: DebuggerProgram, maxSteps: number): Promise<ShownStep[]> {
    const steps: ShownStep[] = [];
    let typed = false;
    for (let i = 0; i < maxSteps; i++) {
      const active = await this.debuggerPage.stepForward();
      const shown = await this.debuggerPage.view.stepShown();
      if (shown !== steps.length) {
        if (!active && shown === steps.length - 1) return steps;
        throw new Error(`${program.file}: after ${steps.length} step(s) forward, the slider shows step ${shown + 1}, not ${steps.length + 1}`);
      }
      steps.push(await this.settled(`${program.file} step ${steps.length + 1}`));
      if (!active) return steps;
      if (program.input && !typed && steps.at(-1)?.line === program.input.line) {
        for (const line of program.input.lines) await this.debuggerPage.typeLine(line);
        await this.debuggerPage.sendEndOfFile();
        typed = true;
      }
    }
    throw new Error(`${program.file}: still running after ${maxSteps} steps`);
  }

  /**
   * Steps forward once, reading the canvas inside the page at every animation frame for `forMs` of page time from
   * the click. Returns the settled canvas before the step, those frames, and the settled canvas after. Pass the
   * previous step's `after` as `settledBefore` to skip reading the same still canvas again.
   */
  async playNextStep(context: string, forMs: number, settledBefore?: RawCanvas) {
    const before = settledBefore ?? (await this.settledCanvas(`${context}, before the step`));
    await this.page.evaluate((source) => {
      const page = window as unknown as { e2eFrames: Frame[]; e2eSampling: boolean };
      const read = new Function(`return ${source}`)() as (svg: Element) => RawCanvas;
      const svg = document.querySelector('.Onboarding-visualiserBox svg')!;
      const start = performance.now();
      page.e2eFrames = [];
      page.e2eSampling = true;
      const sample = () => {
        if (!page.e2eSampling) return;
        page.e2eFrames.push({ ms: Math.round(performance.now() - start), canvas: read(svg) });
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }, READ_CANVAS_SOURCE);
    const active = await this.debuggerPage.stepForward();
    const sampled = () => this.page.evaluate(() => (window as unknown as { e2eFrames: Frame[] }).e2eFrames.at(-1)?.ms ?? 0);
    await expect.poll(sampled, { message: `${context}: frames read in the page`, timeout: 20_000 }).toBeGreaterThanOrEqual(forMs);
    const frames = await this.page.evaluate(() => {
      const page = window as unknown as { e2eFrames: Frame[]; e2eSampling: boolean };
      page.e2eSampling = false;
      return page.e2eFrames;
    });
    const after = await this.settledCanvas(`${context}, after the step`);
    return { active, line: await this.debuggerPage.currentLine(), before, frames, after };
  }

  /** Steps back once and reads the step. */
  async back(context: string): Promise<ShownStep> {
    await this.debuggerPage.stepBack();
    return this.settled(context);
  }

  /**
   * Plays the program to its end as a user does. The debugger's Play fetches steps until 30 lie
   * ahead of the view, and leaves the view where it is, so after each press this moves the view to
   * the last step fetched (End on the slider) and presses Play again. Once the program has ended,
   * Play is disabled.
   */
  async playToTheEnd(context: string, maxPresses = 20): Promise<void> {
    const play = this.page.getByRole('button').filter({ has: this.page.getByTestId('PlayArrowIcon') });
    const busy = this.page.getByRole('button').filter({ has: this.page.getByRole('progressbar') });
    for (let press = 0; press < maxPresses; press++) {
      if (await play.isDisabled()) return;
      await play.click();
      await expect(busy, `${context}: Play press ${press + 1} should finish fetching steps`).toHaveCount(0, { timeout: 30_000 });
      await this.debuggerPage.view.jumpTo(await this.debuggerPage.view.lastStep());
    }
    throw new Error(`${context}: Play was still enabled after ${maxPresses} presses, so the session never ended`);
  }

  /** Jumps on the slider to `step` (the first being 0) and reads it. */
  async jumpTo(step: number, context: string): Promise<ShownStep> {
    await this.debuggerPage.view.jumpTo(step);
    return this.settled(context);
  }

  /** How many steps the slider reaches. */
  async stepsFetched(): Promise<number> {
    return (await this.debuggerPage.view.lastStep()) + 1;
  }
}
