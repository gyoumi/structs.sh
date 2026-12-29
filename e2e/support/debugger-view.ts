import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The debugger's step slider, and the lock, zoom and pan of its canvas.
 * DebuggerPage gives it; tests go through it.
 *
 * The slider is the one under the step buttons, over every step fetched so
 * far, the first being 0. The canvas starts locked, showing the whole drawing at
 * 100%, or zoomed out as far as it must. Unlocked, the mouse wheel over it zooms
 * and dragging it pans; locking it again goes back to the view of it all.
 */
export class DebuggerView {
  constructor(
    private readonly page: Page,
    private readonly visualiser: Locator,
  ) {}

  private get slider(): Locator {
    return this.page.getByRole('slider');
  }

  private get canvas(): Locator {
    return this.visualiser.locator('svg').first();
  }

  private lockButton(locked: boolean): Locator {
    return this.page.getByRole('button').filter({ has: this.page.getByTestId(locked ? 'LockIcon' : 'LockOpenIcon') });
  }

  /** The step the slider is on, the first being 0. */
  async stepShown(): Promise<number> {
    return Number(await this.slider.getAttribute('aria-valuenow'));
  }

  /** The last step the slider reaches: the steps fetched so far, less one. */
  async lastStep(): Promise<number> {
    return Number(await this.slider.getAttribute('aria-valuemax'));
  }

  /**
   * Jumps to `step` in one move, as a user does: Home or End on the slider for
   * the first or last step, or a click on the slider at that step's place.
   */
  async jumpTo(step: number): Promise<void> {
    const last = await this.lastStep();
    if (step === 0 || step === last) {
      await this.slider.focus();
      await this.page.keyboard.press(step === 0 ? 'Home' : 'End');
    } else {
      const box = await this.slider.locator('xpath=ancestor::*[contains(@class, "MuiSlider-root")][1]').boundingBox();
      if (!box) throw new Error('the step slider has no box on the page');
      await this.page.mouse.click(box.x + (box.width * step) / last, box.y + box.height / 2);
    }
    try {
      await expect.poll(() => this.stepShown()).toBe(step);
    } catch {
      const shown = (await this.slider.count()) === 0 ? 'no slider: the page lost it' : `step ${await this.stepShown()}`;
      throw new Error(`jumping on the slider to step ${step} of 0..${last}: the slider shows ${shown}`);
    }
  }

  /** The zoom the canvas's scale bar shows, as "100%". */
  async zoomShown(): Promise<string> {
    return ((await this.visualiser.getByText(/^\d+%$/).textContent()) ?? '').trim();
  }

  /** Whether the canvas's view is locked. */
  async isLocked(): Promise<boolean> {
    return (await this.lockButton(true).count()) > 0;
  }

  /** Clicks the lock in the canvas's corner, to lock or unlock its view. */
  async setLocked(locked: boolean): Promise<void> {
    if ((await this.isLocked()) === locked) return;
    await this.lockButton(!locked).click();
    await expect(this.lockButton(locked), `the canvas's lock, after clicking it to ${locked ? 'lock' : 'unlock'}`).toBeVisible();
  }

  /**
   * Turns the mouse wheel over the middle of the canvas `notches` times: up
   * (zoom in) for positive, down for negative. Unlocked, each turn waits for
   * the scale bar to change before the next.
   */
  async wheel(notches: number): Promise<void> {
    await this.moveToMiddle();
    const locked = await this.isLocked();
    for (let i = 0; i < Math.abs(notches); i++) {
      const before = await this.zoomShown();
      await this.page.mouse.wheel(0, notches > 0 ? -100 : 100);
      if (locked) continue;
      await expect
        .poll(() => this.zoomShown(), { message: `the unlocked canvas's zoom after turn ${i + 1} of the wheel, from ${before}` })
        .not.toBe(before);
    }
  }

  /** Drags the canvas by `dx`, `dy` pixels from its middle, in small moves. */
  async drag(dx: number, dy: number): Promise<void> {
    const { x, y } = await this.moveToMiddle();
    await this.page.mouse.down();
    await this.page.mouse.move(x + dx, y + dy, { steps: 12 });
    await this.page.mouse.up();
  }

  private async moveToMiddle(): Promise<{ x: number; y: number }> {
    const box = await this.canvas.boundingBox();
    if (!box) throw new Error("the debugger's canvas has no box on the page");
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await this.page.mouse.move(middle.x, middle.y);
    return middle;
  }
}
