import { expect, type Locator, type Page } from '@playwright/test';
import type { CrumbResponse } from './crumbs-fixtures';
import {
  expectAllSlotsInViewport,
  expectNoBestShown,
  expectVisualiserInViewport,
} from './crumbs-layout';
import { CrumbsLocators } from './crumbs-locators';
import { boldLook, expectNoHorizontalOverflow, showBox, type BoldLook, type Box } from './page-fit';
import { stepAndSettle, stepBackUntilCounterDrops, stepToEnd, type StepReading } from './crumbs-stepping';
import type { TransportControls } from './transport-controls';
import { readDrawing } from './visualiser-drawing';

export type { StepReading } from './crumbs-stepping';

const ABOUT_BUTTON = 'About Structs CRUMBS';
const ABOUT_ACRONYM = 'Coding Riddles Using/Manipulating Basic Structures';
const ABOUT_DAILY = 'A new algorithm puzzle every day. Tweak the input and aim for the best score.';
/** Earlier tooltip texts that must no longer appear anywhere on the page, and how each is matched. */
const ABOUT_OLD_TEXTS: { text: string; exact: boolean; was: string }[] = [
  { text: 'stands for', exact: false, was: 'the old lead-in "Structs CRUMBS stands for …"' },
  { text: 'A new crumb every day', exact: false, was: 'the old second line "A new crumb every day: set up an algorithm’s input… Three tries, best one counts."' },
  { text: 'A new algorithm puzzle every day.', exact: true, was: 'the old second line "A new algorithm puzzle every day." as a paragraph on its own' },
  { text: 'Set up its input', exact: false, was: 'the old second line "A new algorithm puzzle every day. Set up its input to get the best score."' },
  { text: 'try for the best score', exact: false, was: 'the old second line "A new algorithm puzzle every day. Tweak the input and try for the best score."' },
];

const HOME_LINK = 'structs.sh home';
const HEADER_LABEL = 'CRUMBS';

/** Where the info button and its open tooltip are drawn on /crumbs, in viewport coordinates. */
export type AboutTooltipPlacement = {
  viewportWidth: number;
  viewportHeight: number;
  /** One CSS rem in px (the root element's font size). */
  rem: number;
  /** The `About Structs CRUMBS` button. */
  button: Box;
  /** The open `role="tooltip"` element. */
  tooltip: Box;
};

/** The colours a reader sees in the open tooltip, read from computed styles. */
export type AboutTooltipColours = {
  /** The first background behind the acronym sentence that isn't fully transparent, inside the tooltip, as `rgb(…)`. */
  background: string;
  /** The acronym sentence's text colour, as `rgb(…)`. */
  text: string;
  /** The background's alpha, 0 (transparent) to 1 (opaque). */
  backgroundAlpha: number;
  /** The background's WCAG relative luminance, 0 (black) to 1 (white). */
  backgroundLuminance: number;
  /** The WCAG contrast ratio between the text and the background, 1 to 21. */
  contrast: number;
};

/** Where the info button is, in the page's landmarks and in viewport coordinates. */
export type AboutButtonPlacement = {
  /** The button's box. */
  button: Box;
  /** The `Crumb #… · …` line above the crumb title. */
  eyebrow: Box;
  /**
   * The landmark the button is inside: the header (`banner`), `main` (where the eyebrow row is),
   * or neither.
   */
  landmark: 'banner' | 'main' | 'neither';
  /** The link the button sits inside, as `<a aria-label=…>`, or null when it's in no link. */
  insideLink: string | null;
};

/** What happened when the pointer moved from the info button onto its open tooltip. */
export type AboutTooltipVisit = {
  /** The pointer's path, for failure messages. */
  path: string;
  /** Whether the page saw the pointer over the tooltip (and resting there for the frames asked for). */
  pointerOnTooltip: boolean;
  /** Milliseconds after opening that the tooltip was first seen hidden, or null if it stayed visible. */
  hidAfterMs: number | null;
};

/** Where the /crumbs header's parts are drawn, in viewport coordinates. */
export type HeaderLayout = {
  viewportWidth: number;
  /** The whole header (the `banner` landmark). */
  header: Box;
  /** The `Go back` button. */
  back: Box;
  /** The `structs.sh home` link (logo, and the `structs.sh` word when it shows). */
  link: Box;
  /** The plain-text `CRUMBS` label after the link. */
  label: Box;
  /** The `About Structs CRUMBS` info button, wherever it is on the page. */
  about: Box;
  /** The `Dark mode` theme toggle. */
  toggle: Box;
};

/** The `CRUMBS` label's font next to the home link's. */
export type HeaderLabelLook = {
  labelFontSize: number;
  labelFontWeight: number;
  linkFontSize: number;
};

/**
 * Drives the /crumbs page using only ARIA roles and accessible names. Locators live in
 * `crumbs-locators.ts`, layout/a11y checks in `crumbs-layout.ts`, stepping in `crumbs-stepping.ts`.
 * The Playback toolbar and Speed picker are driven through `transport` (shared with the visualisers).
 * See "The crumbs game" in e2e/README.md for the page contract these locators rely on.
 */
export class CrumbsPage {
  private readonly ui: CrumbsLocators;
  /** Play, Pause, Replay, Back to the start, Skip to the end and Speed (see `transport-controls.ts`). */
  readonly transport: TransportControls;

  constructor(readonly page: Page) {
    this.ui = new CrumbsLocators(page);
    this.transport = this.ui.transport;
  }

  // -------------------------------------------------------- setup / opening

  /** Serves `crumb` in response to GET /api/crumbs. */
  async serve(crumb: CrumbResponse): Promise<void> {
    await this.page.route('**/api/crumbs', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(crumb) }),
    );
  }

  /** Opens /crumbs and waits for the crumb array to appear. */
  async open(): Promise<void> {
    await this.page.goto('/crumbs');
    await expect(this.ui.arrayGroup, '/crumbs should render the Crumb array group').toBeVisible();
    await expect(this.ui.slots.first(), '/crumbs should render slot buttons inside Crumb array').toBeVisible();
  }

  /** Clicks the `Go back` button in the /crumbs header to return to the previous page. */
  async goBack(): Promise<void> {
    const button = this.page.getByRole('button', { name: 'Go back', exact: true });
    await expect(button, '/crumbs header should contain a "Go back" button').toBeVisible();
    await button.click();
  }

  /** Clicks the `structs.sh` home brand link in the /crumbs header. */
  async goHome(): Promise<void> {
    const link = this.homeLink();
    await expect(link, `/crumbs header should contain a "${HOME_LINK}" link`).toBeVisible();
    await link.click();
  }

  // --------------------------------------------------------------- reading

  /**
   * The text of the small line above the page heading (expected to read
   * `Crumb #<number> · <date> · <template title>`, the date only when the crumb has one).
   */
  async eyebrowText(context: string): Promise<string> {
    const eyebrow = this.eyebrow();
    await expect(
      eyebrow,
      `${context}: the line above the page heading should start "Crumb #" followed by the crumb's number and " · "`,
    ).toBeVisible();
    return ((await eyebrow.textContent()) ?? '').replace(/\s+/g, ' ').trim();
  }

  async expectRulesToContain(expected: string, context: string): Promise<void> {
    const rules = this.ui.rulesRegion;
    await expect(rules, `${context}: /crumbs should show a Crumb rules region`).toBeVisible();
    await expect(rules, `${context}: Crumb rules region should contain "${expected}"`).toContainText(expected);
  }

  /** Asserts the rules say quicksort picks the leftmost number in each range as the pivot. */
  async expectRulesToExplainPivot(context: string): Promise<void> {
    const rules = this.ui.rulesRegion;
    await expect(rules, `${context}: /crumbs should show a Crumb rules region`).toBeVisible();
    await expect(
      rules,
      `${context}: Crumb rules region must state that quicksort picks the leftmost number in each range as the pivot (expected text matching /leftmost.*pivot/i, e.g. "Quicksort always picks the leftmost number in each range as the pivot.")`,
    ).toContainText(/\bleftmost\b.*\bpivot\b/i);
  }

  /**
   * Asserts Crumb rules drops the hand-holding prose: no "You have N tries" sentence and no
   * "Tap or click two unlocked numbers..." instructions. The lock icons, slots, Tries left and
   * Run already say this.
   */
  async expectRulesWithoutHandHolding(context: string): Promise<void> {
    const rules = this.ui.rulesRegion;
    await expect(rules, `${context}: /crumbs should show a Crumb rules region`).toBeVisible();
    await expect(
      rules,
      `${context}: Crumb rules must not repeat the tries count in prose (no text matching /you have \\d+ tries/i); Tries left already shows it`,
    ).not.toContainText(/you have \d+ tries/i);
    await expect(
      rules,
      `${context}: Crumb rules must not include "Tap or click..." swap instructions (no text matching /tap or click/i)`,
    ).not.toContainText(/tap or click/i);
  }

  /**
   * Asserts the keyboard help sits in a native <details> inside Crumb rules whose <summary> reads
   * "Keyboard controls": closed on load with the /Enter or Space/i text hidden, opened by clicking
   * the summary, and closed again by a second click.
   */
  async expectKeyboardControlsCollapsed(context: string): Promise<void> {
    const rules = this.ui.rulesRegion;
    const summary = rules.locator('details > summary').filter({ hasText: /^\s*Keyboard controls\s*$/ });
    // `has:` resolves relative to each <details>, so pass a page-rooted locator, not one under `rules`.
    const details = rules
      .locator('details')
      .filter({ has: this.page.locator('summary', { hasText: /^\s*Keyboard controls\s*$/ }) });
    const help = details.getByText(/Enter or Space/i);
    await expect(
      summary,
      `${context}: Crumb rules should contain one <details> whose <summary> text is "Keyboard controls"`,
    ).toHaveCount(1);
    await expect(summary, `${context}: the "Keyboard controls" summary should be visible`).toBeVisible();
    await expect(details, `${context}: the Keyboard controls <details> should be closed on page load`).toHaveJSProperty('open', false);
    await expect(help.first(), `${context}: keyboard help matching /Enter or Space/i should be inside the Keyboard controls <details>`).toBeAttached();
    await expect(help.first(), `${context}: keyboard help (/Enter or Space/i) should be hidden while Keyboard controls is collapsed`).toBeHidden();

    await summary.click();
    await expect(details, `${context}: clicking "Keyboard controls" should open its <details>`).toHaveJSProperty('open', true);
    await expect(help.first(), `${context}: after opening Keyboard controls, the keyboard help (/Enter or Space/i) should be visible`).toBeVisible();

    await summary.click();
    await expect(details, `${context}: clicking "Keyboard controls" again should close its <details>`).toHaveJSProperty('open', false);
    await expect(help.first(), `${context}: after closing Keyboard controls again, the keyboard help should be hidden`).toBeHidden();
  }

  /**
   * Asserts Crumb array carries no static `Pivot` label. Slot 0 is only the first pivot;
   * the pivot moves as quicksort recurses, so a fixed tag over slot 0 would mislead.
   */
  async expectNoStaticPivotLabel(context: string): Promise<void> {
    await expect(
      this.ui.arrayGroup,
      `${context}: Crumb array must not show a static "Pivot" label (the pivot changes as quicksort recurses, so a tag fixed over slot 0 is misleading)`,
    ).not.toContainText(/pivot/i);
  }

  /** The values shown in Crumb array from left to right. */
  async values(): Promise<number[]> {
    const count = await this.ui.slots.count();
    const result: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const text = ((await this.ui.slot(i).textContent()) ?? '').trim();
      const match = text.match(/-?\d+/);
      if (!match) throw new Error(`Expected slot ${i} in Crumb array to start with a number, got "${text}"`);
      result.push(Number(match[0]));
    }
    return result;
  }

  /** See `expectAllSlotsInViewport` in crumbs-layout.ts. */
  async expectAllSlotsInViewport(context: string, expectedCount: number): Promise<void> {
    await expectAllSlotsInViewport(this.ui, context, expectedCount);
  }

  /** 0-based indices of slots marked disabled (fixed). */
  async fixedIndices(): Promise<number[]> {
    return this.matchingSlotIndices((slot) => slot.isDisabled());
  }

  /** 0-based indices of slots currently selected (`aria-pressed="true"`). */
  async selectedIndices(): Promise<number[]> {
    return this.matchingSlotIndices(async (slot) => (await slot.getAttribute('aria-pressed')) === 'true');
  }

  /** Asserts every free slot has aria-pressed="false" and no slot has aria-pressed="true". */
  async expectNoSelection(context: string): Promise<void> {
    const count = await this.ui.slots.count();
    for (let i = 0; i < count; i += 1) {
      const slot = this.ui.slot(i);
      const pressed = await slot.getAttribute('aria-pressed');
      if (await slot.isDisabled()) {
        expect(pressed, `${context}: fixed slot ${i} must not have aria-pressed="true"`).not.toBe('true');
      } else {
        expect(pressed, `${context}: free slot ${i} must have aria-pressed="false" when selection is cleared`).toBe('false');
      }
    }
  }

  /** 0-based index of the focused slot in Crumb array, or null if no slot has focus. */
  async focusedSlotIndex(): Promise<number | null> {
    const count = await this.ui.slots.count();
    for (let i = 0; i < count; i += 1) {
      if (await this.ui.slot(i).evaluate((el) => el === document.activeElement)) return i;
    }
    return null;
  }

  /** The values drawn in the sorting visualiser's #visualiser-canvas SVG, left to right. */
  async drawnValues(): Promise<number[]> {
    return (await readDrawing(this.page)).sort((a, b) => a.x - b.x || a.y - b.y).map((node) => node.value);
  }

  async goal(context?: string): Promise<number> {
    return this.ui.readNumber(this.ui.status('Goal'), 'Goal status', context);
  }

  async counter(context?: string): Promise<number> {
    return this.ui.counter(context);
  }

  /** Auto-retrying assertion that a named status readout is visible and its first number is `expected`. */
  async expectStatusNumber(name: string, expected: number, message: string): Promise<void> {
    const locator = this.ui.status(name);
    await expect(locator, `${message} ("${name}" status readout should be visible)`).toBeVisible();
    await expect(
      locator,
      `${message} (the first number in the "${name}" readout must be ${expected})`,
    ).toHaveText(new RegExp(`^[^\\d-]*${expected}(?!\\d)`));
  }

  async goalReached(): Promise<boolean> {
    return this.ui.status('Goal reached').isVisible();
  }

  /** See `expectNoBestShown` in crumbs-layout.ts. */
  async expectNoBestShown(context: string): Promise<void> {
    await expectNoBestShown(this.ui, context);
  }

  async canRun(): Promise<boolean> {
    return this.ui.isReady(this.ui.button('Run'));
  }

  async canShare(): Promise<boolean> {
    return this.ui.isReady(this.ui.button('Share'));
  }

  async progress(context?: string): Promise<number> {
    return this.ui.progress(context);
  }

  async roundedProgress(context?: string): Promise<number> {
    return this.ui.roundedProgress(context);
  }

  // --------------------------------------------------------------- editing

  async select(index: number): Promise<void> {
    await this.ui.slot(index).click();
  }

  async swap(first: number, second: number): Promise<void> {
    await this.ui.slot(first).click();
    await this.ui.slot(second).click();
  }

  async tapSlot(index: number): Promise<void> {
    await this.ui.slot(index).tap();
  }

  /** Swaps two slots using touch tap events (for mobile viewports). */
  async tapSwap(first: number, second: number): Promise<void> {
    await this.ui.slot(first).tap();
    await this.ui.slot(second).tap();
  }

  /** Clicks the center of a slot by coordinates so disabled/fixed slots can be clicked like a user would. */
  async trySelectFixed(index: number): Promise<void> {
    const { x, y } = await this.slotCenter(index);
    await this.page.mouse.click(x, y);
  }

  /** Taps the center of a slot by coordinates so disabled/fixed slots can be tapped on touch viewports. */
  async tryTapFixed(index: number): Promise<void> {
    const { x, y } = await this.slotCenter(index);
    await this.page.touchscreen.tap(x, y);
  }

  /** Reaches a free slot by pressing Tab from the page, then selects it with Enter or Space. */
  async keyboardSelectByTab(
    index: number,
    context: string,
    key: 'Enter' | 'Space' = 'Enter',
    maxTabs = 50,
  ): Promise<void> {
    let tabs = 0;
    while ((await this.focusedSlotIndex()) !== index && tabs < maxTabs) {
      await this.page.keyboard.press('Tab');
      tabs += 1;
    }
    const active = await this.ui.describeActiveElement();
    expect(
      await this.focusedSlotIndex(),
      `${context}: expected Tab to reach free slot ${index} within ${maxTabs} presses (pressed Tab ${tabs} time(s); focus is on ${active})`,
    ).toBe(index);
    await this.page.keyboard.press(key);
  }

  async pressKey(key: 'ArrowLeft' | 'ArrowRight' | 'Enter' | 'Space' | 'Escape' | 'Tab' | 'Shift+Tab'): Promise<void> {
    await this.page.keyboard.press(key);
  }

  // -------------------------------------------------------------- playback

  async run(): Promise<void> {
    await this.ui.clickWhenReady(this.ui.button('Run'), 'Run button', 'running the crumb');
  }

  /** See `expectVisualiserInViewport` in crumbs-layout.ts. */
  async expectVisualiserInViewport(context: string, timeout = 2_000): Promise<void> {
    await expectVisualiserInViewport(this.ui, context, timeout);
  }

  /** Focuses the named action button (for example `Run`) without clicking it. */
  async focusButton(name: 'Run' | 'Skip' | 'Share'): Promise<void> {
    const target = this.ui.button(name);
    await expect(target, `${name} button should be visible before focusing it`).toBeVisible();
    await expect(target, `${name} button should be enabled before focusing it`).toBeEnabled();
    await target.focus();
    await expect(target, `${name} button should take focus`).toBeFocused();
  }

  /** Asserts the named action button is enabled and has keyboard focus, naming the actual focused element on failure. */
  async expectButtonFocused(name: 'Run' | 'Skip' | 'Share', context: string): Promise<void> {
    const target = this.ui.button(name);
    await expect(target, `${context}: ${name} button should be enabled`).toBeEnabled();
    await expect
      .poll(async () => ((await target.evaluate((el) => el === document.activeElement)) ? 'focused' : `focus is on ${await this.ui.describeActiveElement()}`), {
        intervals: [50],
        timeout: 2_000,
        message: `${context}: keyboard focus should be on the ${name} button`,
      })
      .toBe('focused');
  }

  /** Polls until rounded Animation progress is 100 within `timeout` ms (for example after pressing Enter on Skip). */
  async expectProgressAtEnd(context: string, timeout = 1_000): Promise<void> {
    await expect
      .poll(() => this.roundedProgress(context), {
        intervals: [50],
        timeout,
        message: `${context}: rounded Animation progress should reach 100 within ${timeout} ms`,
      })
      .toBe(100);
  }

  async skip(context?: string): Promise<void> {
    const prefix = context ? `${context}: ` : '';
    await this.ui.expectVisible(this.ui.timeline, `${prefix}Animation progress slider`, 'skipping the animation');
    await this.ui.clickWhenReady(this.ui.button('Skip'), `${prefix}Skip button`, 'skipping the animation');
    await expect
      .poll(() => this.roundedProgress(context), {
        intervals: [50],
        timeout: 1_000,
        message: `${prefix}Skip must jump rounded Animation progress to 100 within 1000 ms, not play through the remaining animation`,
      })
      .toBe(100);
  }

  async waitForRunToFinish(timeout = 60_000): Promise<void> {
    await this.ui.expectVisible(this.ui.timeline, 'Animation progress slider', 'waiting for Run to finish');
    await expect
      .poll(() => this.roundedProgress(), {
        intervals: [100],
        timeout,
        message: 'Run should animate to rounded Animation progress 100',
      })
      .toBe(100);
  }

  /** Asserts the Play button is disabled and visually dimmed before the first Run. */
  async expectPlayDisabledBeforeRun(context: string): Promise<void> {
    const play = this.ui.playbackButton('Play');
    await expect(play, `${context}: Play button should be visible before Run`).toBeVisible();
    await expect(play, `${context}: Play button should be disabled before Run`).toBeDisabled();
    const { opacity, cursor } = await play.evaluate((el) => {
      const style = getComputedStyle(el);
      return { opacity: Number(style.opacity), cursor: style.cursor };
    });
    expect(opacity, `${context}: disabled Play button should be visually dimmed (opacity < 0.8)`).toBeLessThan(0.8);
    expect(cursor, `${context}: disabled Play button should not show pointer cursor`).not.toBe('pointer');
  }

  /** See `stepToEnd` in crumbs-stepping.ts. */
  async stepToEnd(
    maxSteps: number,
    onStep: (reading: StepReading) => void | Promise<void>,
    context?: string,
  ): Promise<{ steps: number; counter: number; atEnd: boolean }> {
    return stepToEnd(this.ui, maxSteps, onStep, context);
  }

  /** See `stepBackUntilCounterDrops` in crumbs-stepping.ts. */
  async stepBackUntilCounterDrops(
    from: number,
    context?: string,
    maxSteps = 20,
  ): Promise<{ counter: number; progress: number; steps: number }> {
    return stepBackUntilCounterDrops(this.ui, from, context, maxSteps);
  }

  /** Steps forward from the start until an active comparison with its true/false result is exposed to assistive tech. */
  async expectAccessibleStepComparison(context: string, maxSteps = 10): Promise<void> {
    const stepComparison = this.page.getByRole('status', { name: /, (true|false)$/ });
    for (let step = 1; step <= maxSteps; step += 1) {
      await stepAndSettle(this.ui, 'Next step', 100, `${context} step ${step}`);
      if ((await stepComparison.count()) > 0) return;
    }
    expect(
      await stepComparison.count(),
      `${context}: stepping forward up to ${maxSteps} steps must expose an active comparison status (e.g. "1 <= 8, true") to assistive technology`,
    ).toBeGreaterThan(0);
  }

  /** Grants clipboard permissions, clears the clipboard, clicks Share, and returns the copied share text. */
  async shareText(): Promise<string> {
    await this.page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await this.page.evaluate(() => navigator.clipboard.writeText(''));
    await this.ui.clickWhenReady(this.ui.button('Share'), 'Share button', 'copying the share text');
    let copied = '';
    await expect
      .poll(async () => (copied = await this.page.evaluate(() => navigator.clipboard.readText())), {
        message: 'Clicking Share should copy non-empty share text to the clipboard',
      })
      .not.toBe('');
    return copied;
  }

  // ------------------------------------------------------- about the game

  /** The small round info button, named exactly `About Structs CRUMBS`, wherever it is on the page. */
  aboutButton(): Locator {
    return this.page.getByRole('button', { name: ABOUT_BUTTON, exact: true });
  }

  /** The tooltip the info button opens: a `role="tooltip"` element holding the acronym sentence. */
  aboutTooltip(): Locator {
    return this.page.getByRole('tooltip').filter({ hasText: ABOUT_TOOLTIP_MARKER });
  }

  /** A sentence of the open tooltip, found inside it by its exact text. */
  aboutTooltipSentence(which: 'acronym' | 'daily'): Locator {
    return this.aboutTooltip().getByText(this.aboutText[which], { exact: true });
  }

  /** The two sentences the tooltip must show, keyed as `aboutTooltipSentence` takes them. */
  readonly aboutText = { acronym: ABOUT_ACRONYM, daily: ABOUT_DAILY } as const;

  /** Asserts the info button is shown, failing with the page's buttons when it isn't. */
  async expectAboutButton(context: string): Promise<void> {
    await expect(
      this.aboutButton(),
      `${context}: /crumbs should show a button named exactly "${ABOUT_BUTTON}"; ` +
        `buttons on the page: ${JSON.stringify(await this.buttonNames())}`,
    ).toBeVisible();
  }

  /**
   * Where the info button is: its box and the eyebrow line's, whether it is inside the header
   * (`banner`) or the `main` landmark, and which link, if any, it sits inside.
   */
  async aboutButtonPlacement(context: string): Promise<AboutButtonPlacement> {
    await this.expectAboutButton(context);
    const eyebrow = this.eyebrow();
    await expect(eyebrow, `${context}: the eyebrow line "Crumb #… · …" should be visible`).toBeVisible();
    return {
      button: await this.box(this.aboutButton(), context),
      eyebrow: await this.box(eyebrow, context),
      landmark: await this.aboutButtonLandmark(),
      insideLink: await this.aboutButton().evaluate((el) => {
        const link = el.parentElement?.closest('a, [role="link"]');
        return link ? `<${link.tagName.toLowerCase()} aria-label="${link.getAttribute('aria-label') ?? ''}">` : null;
      }),
    };
  }

  private async aboutButtonLandmark(): Promise<AboutButtonPlacement['landmark']> {
    const named = { name: ABOUT_BUTTON, exact: true };
    if ((await this.page.getByRole('banner').getByRole('button', named).count()) > 0) return 'banner';
    if ((await this.page.getByRole('main').getByRole('button', named).count()) > 0) return 'main';
    return 'neither';
  }

  /**
   * Presses Tab from the top of the page until `Go back` has focus, then Tab `count - 1` more
   * times, and returns the accessible name of each control focused, starting with `Go back`.
   */
  async headerTabOrder(context: string, count = 4, maxTabs = 10): Promise<string[]> {
    const focusedName = () =>
      this.page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return '(page body)';
        return (el.getAttribute('aria-label') ?? (el.textContent ?? '').replace(/\s+/g, ' ').trim()) || `<${el.tagName.toLowerCase()}>`;
      });
    let tabs = 0;
    while ((await focusedName()) !== 'Go back' && tabs < maxTabs) {
      await this.page.keyboard.press('Tab');
      tabs += 1;
    }
    const first = await focusedName();
    expect(
      first,
      `${context}: pressing Tab up to ${maxTabs} times from the top of the page should reach the header's "Go back" button; focus is on ${await this.ui.describeActiveElement()}`,
    ).toBe('Go back');
    const order = [first];
    for (let i = 1; i < count; i += 1) {
      await this.page.keyboard.press('Tab');
      order.push(await focusedName());
    }
    return order;
  }

  /**
   * Rests the mouse pointer on the info button and waits until its tooltip shows. Returns the
   * milliseconds, measured inside the page, from the pointer entering the button (`pointerenter`)
   * to the tooltip first being visible, so Playwright's own waits and round trips don't count.
   * Also starts the page-side watch that `aboutTooltipHidAfterOpening` reads.
   */
  async hoverAboutUntilOpen(context: string): Promise<number> {
    await this.expectAboutButton(context);
    await this.aboutButton().evaluate(watchAboutTooltip, { key: ABOUT_WATCH_KEY, marker: ABOUT_TOOLTIP_MARKER });
    await this.aboutButton().hover();
    const openCtx = `${context}, after resting the mouse pointer on "${ABOUT_BUTTON}"`;
    await this.expectAboutTooltipOpen(openCtx);
    await this.waitForAboutWatch('shown');
    const watch = await this.readAboutWatch();
    expect(
      watch.buttonEnteredAt,
      `${openCtx}: the page should have seen the pointer enter the button (a pointerenter event) before the tooltip opened; none was recorded`,
    ).not.toBeNull();
    expect(
      watch.shownAt,
      `${openCtx}: the page should have seen a visible role="tooltip" holding "${ABOUT_ACRONYM}" on some animation frame; none was recorded`,
    ).not.toBeNull();
    return (watch.shownAt ?? 0) - (watch.buttonEnteredAt ?? 0);
  }

  /**
   * Moves the mouse pointer from the info button straight down across the gap onto the open
   * tooltip, like a reader reaching for its text, then waits (up to 5 s) until the page has seen
   * the pointer over the tooltip for `frames` animation frames. Call after `hoverAboutUntilOpen`.
   */
  async moveMouseOntoAboutTooltip(context: string, frames = 20): Promise<AboutTooltipVisit> {
    await this.expectAboutTooltipOpen(context);
    const button = await this.box(this.aboutButton(), context);
    const tooltip = await this.box(this.aboutTooltip(), context);
    const x = Math.min(Math.max((button.left + button.right) / 2, tooltip.left + 8), tooltip.right - 8);
    const y = tooltip.top + Math.min(16, (tooltip.bottom - tooltip.top) / 2);
    await this.page.mouse.move(x, y, { steps: 12 });
    const pointerOnTooltip = await this.waitForAboutWatch('onTooltip', frames);
    return {
      path: `from the button ${showBox(button)} down to (${Math.round(x)}, ${Math.round(y)}) inside the tooltip ${showBox(tooltip)} in 12 steps`,
      pointerOnTooltip,
      hidAfterMs: await this.aboutTooltipHidAfterOpening(),
    };
  }

  /**
   * Milliseconds after first showing that the tooltip was first seen hidden on an animation frame
   * (the page-side watch `hoverAboutUntilOpen` starts), or null if it has stayed visible since.
   */
  async aboutTooltipHidAfterOpening(): Promise<number | null> {
    const watch = await this.readAboutWatch();
    return watch.hiddenAt === null || watch.shownAt === null ? null : watch.hiddenAt - watch.shownAt;
  }

  /**
   * Moves the mouse pointer to the page's left edge, level with the crumb title: off the info
   * button and off its tooltip.
   */
  async moveMouseAwayFromAbout(context: string): Promise<void> {
    const title = await this.box(this.page.getByRole('heading', { level: 1 }), context);
    await this.page.mouse.move(2, (title.top + title.bottom) / 2, { steps: 12 });
  }

  /**
   * Waits (up to 5 s) until the page-side watch has seen the tooltip shown, or the pointer over the
   * tooltip for at least `frames` animation frames. Resolves false on timeout.
   */
  private async waitForAboutWatch(until: 'shown' | 'onTooltip', frames = 0): Promise<boolean> {
    return this.page
      .waitForFunction(
        ({ key, until, frames }) => {
          const watch = (window as unknown as Record<string, AboutWatch | undefined>)[key];
          if (!watch) return false;
          if (until === 'shown') return watch.shownAt !== null;
          return watch.tooltipEnteredAt !== null && watch.framesOnTooltip >= frames;
        },
        { key: ABOUT_WATCH_KEY, until, frames },
        { timeout: 5_000 },
      )
      .then(() => true, () => false);
  }

  private async readAboutWatch(): Promise<AboutWatch> {
    const watch = await this.page.evaluate(
      (key) => (window as unknown as Record<string, AboutWatch | undefined>)[key] ?? null,
      ABOUT_WATCH_KEY,
    );
    if (!watch) throw new Error('The page-side tooltip watch is missing: call hoverAboutUntilOpen first (or the page reloaded)');
    return watch;
  }

  /** Presses Tab from wherever focus is until the info button has keyboard focus. */
  async tabToAbout(context: string, maxTabs = 30): Promise<void> {
    await this.expectAboutButton(context);
    let tabs = 0;
    while (!(await this.aboutButtonFocused()) && tabs < maxTabs) {
      await this.page.keyboard.press('Tab');
      tabs += 1;
    }
    expect(
      await this.aboutButtonFocused(),
      `${context}: pressing Tab up to ${maxTabs} times should reach "${ABOUT_BUTTON}" (pressed ${tabs} time(s); focus is on ${await this.ui.describeActiveElement()})`,
    ).toBe(true);
  }

  /** Asserts the info button has keyboard focus, naming the focused element when it doesn't. */
  async expectAboutButtonFocused(context: string): Promise<void> {
    expect(
      await this.aboutButtonFocused(),
      `${context}: keyboard focus should be on "${ABOUT_BUTTON}"; focus is on ${await this.ui.describeActiveElement()}`,
    ).toBe(true);
  }

  /** Asserts the info button doesn't have keyboard focus. */
  async expectAboutButtonNotFocused(context: string): Promise<void> {
    expect(
      await this.aboutButtonFocused(),
      `${context}: keyboard focus should have left "${ABOUT_BUTTON}"; focus is on ${await this.ui.describeActiveElement()}`,
    ).toBe(false);
  }

  /** Taps the info button on a touch screen (the page must be opened with `hasTouch`). */
  async tapAbout(context: string): Promise<void> {
    await this.expectAboutButton(context);
    await this.aboutButton().tap();
  }

  /** Waits for the tooltip to show both sentences, describing what the page shows instead when it doesn't. */
  async expectAboutTooltipOpen(context: string): Promise<void> {
    const opened = await this.aboutTooltip()
      .waitFor({ state: 'visible', timeout: 5_000 })
      .then(() => true, () => false);
    expect(
      opened,
      `${context}: a role="tooltip" element holding "${ABOUT_ACRONYM}" should be visible within 5 s. ${await this.describeAbout()}`,
    ).toBe(true);
    for (const which of ['acronym', 'daily'] as const) {
      await expect(
        this.aboutTooltipSentence(which),
        `${context}: the open tooltip should hold one element whose text reads exactly "${this.aboutText[which]}". ${await this.describeAbout()}`,
      ).toBeVisible();
    }
  }

  /** Waits for the tooltip to close, describing what the page shows when it stays open. */
  async expectAboutTooltipClosed(context: string): Promise<void> {
    const closed = await this.aboutTooltip()
      .waitFor({ state: 'hidden', timeout: 5_000 })
      .then(() => true, () => false);
    expect(
      closed,
      `${context}: the "${ABOUT_BUTTON}" tooltip should be closed (no visible role="tooltip" holding "${ABOUT_ACRONYM}") within 5 s. ${await this.describeAbout()}`,
    ).toBe(true);
  }

  /**
   * Asserts neither sentence is visible anywhere on the page, in a tooltip or not. Only meaningful
   * before the tooltip has opened once: opening it by a press may leave its text in a screen-reader
   * announcement.
   */
  async expectAboutTextNowhere(context: string): Promise<void> {
    for (const which of ['acronym', 'daily'] as const) {
      await expect(
        this.page.getByText(this.aboutText[which], { exact: true }),
        `${context}: no element reading exactly "${this.aboutText[which]}" should be visible anywhere on the page until the tooltip opens. ${await this.describeAbout()}`,
      ).toBeHidden();
    }
  }

  /**
   * Asserts none of the tooltip's earlier texts is in the page, visible or hidden: no "stands for",
   * nothing containing "A new crumb every day", "Set up its input" or "try for the best score", and
   * no element reading exactly "A new algorithm puzzle every day.". Names the elements that hold one
   * when it fails.
   */
  async expectOldAboutTextAbsent(context: string): Promise<void> {
    for (const old of ABOUT_OLD_TEXTS) {
      const holders = await this.page
        .getByText(old.text, { exact: old.exact })
        .evaluateAll((els) =>
          els.map(
            (el) =>
              `<${el.tagName.toLowerCase()}> "${(el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)}" (${el.checkVisibility() ? 'visible' : 'hidden'})`,
          ),
        );
      expect(
        holders,
        `${context}: ${old.was} was replaced, so no element on the page should ${old.exact ? 'read exactly' : 'contain'} "${old.text}"; ` +
          `the tooltip should now read "${ABOUT_ACRONYM}" then "${ABOUT_DAILY}". Elements that do`,
      ).toEqual([]);
    }
  }

  /** Which characters of the tooltip's acronym sentence are drawn bold, read from each character's computed font-weight. */
  async aboutAcronymBold(context: string): Promise<BoldLook> {
    await this.expectAboutTooltipOpen(context);
    return boldLook(this.aboutTooltipSentence('acronym'));
  }

  /** Where the info button and the open tooltip are drawn, and the viewport's size. */
  async aboutTooltipPlacement(context: string): Promise<AboutTooltipPlacement> {
    await this.expectAboutTooltipOpen(context);
    await this.expectAboutButton(context);
    const button = await this.box(this.aboutButton(), context);
    const viewport = await this.page.evaluate(() => ({
      viewportWidth: document.documentElement.clientWidth,
      viewportHeight: window.innerHeight,
      rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
    }));
    return { ...viewport, button, tooltip: await this.box(this.aboutTooltip(), context) };
  }

  /** Where the crumb's level-1 title is drawn, in viewport coordinates. */
  async crumbTitleBox(context: string): Promise<Box> {
    const title = this.page.getByRole('heading', { level: 1 });
    await expect(title, `${context}: the crumb's level-1 title should be visible`).toBeVisible();
    return this.box(title, context);
  }

  /** The open tooltip's background and text colours, and the contrast between them. */
  async aboutTooltipColours(context: string): Promise<AboutTooltipColours> {
    await this.expectAboutTooltipOpen(context);
    const look = await this.aboutTooltipSentence('acronym').evaluate((el) => {
      const tooltip = el.closest('[role="tooltip"]');
      let background = 'rgba(0, 0, 0, 0)';
      for (let node: Element | null = el; node; node = node.parentElement) {
        const colour = getComputedStyle(node).backgroundColor;
        if (colour !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(colour)) {
          background = colour;
          break;
        }
        if (node === tooltip) break;
      }
      return { background, text: getComputedStyle(el).color };
    });
    const bg = parseColour(look.background, `${context}: the tooltip's background`);
    const ink = parseColour(look.text, `${context}: the tooltip's text colour`);
    const bgLum = luminance(bg);
    const inkLum = luminance(ink);
    return {
      ...look,
      backgroundAlpha: bg.alpha,
      backgroundLuminance: bgLum,
      contrast: (Math.max(bgLum, inkLum) + 0.05) / (Math.min(bgLum, inkLum) + 0.05),
    };
  }

  /** Asserts the current document has no horizontal overflow. */
  async expectNoHorizontalOverflow(context: string): Promise<void> {
    await expectNoHorizontalOverflow(this.page, context);
  }

  private async aboutButtonFocused(): Promise<boolean> {
    if ((await this.aboutButton().count()) !== 1) return false;
    return this.aboutButton().evaluate((el) => el === document.activeElement);
  }

  /** What the page shows of the info button and its explanation, for failure messages. */
  private async describeAbout(): Promise<string> {
    const tooltips = await this.page
      .getByRole('tooltip')
      .evaluateAll((els) =>
        els.map(
          (el) =>
            `"${(el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 90)}" (${el.checkVisibility() ? 'visible' : 'hidden'})`,
        ),
      );
    const button =
      (await this.aboutButton().count()) === 1
        ? await this.aboutButton().evaluate((el) =>
            ['aria-expanded', 'aria-controls', 'aria-describedby']
              .map((name) => `${name}=${el.getAttribute(name) === null ? '(absent)' : JSON.stringify(el.getAttribute(name))}`)
              .join(', '),
          )
        : `(${await this.aboutButton().count()} buttons named "${ABOUT_BUTTON}")`;
    const sentences = await this.page.getByText(ABOUT_ACRONYM, { exact: true }).evaluateAll((els) =>
      els.map(
        (el) =>
          `<${el.tagName.toLowerCase()}> ${el.closest('[role="tooltip"]') ? 'inside a role="tooltip"' : 'not inside any role="tooltip"'}, ${el.checkVisibility() ? 'visible' : 'hidden'}`,
      ),
    );
    return (
      `Seen: role="tooltip" elements on the page: ${tooltips.length ? tooltips.join('; ') : 'none'}. ` +
      `The "${ABOUT_BUTTON}" button has ${button}. ` +
      `Elements reading exactly the acronym sentence: ${sentences.length ? sentences.join('; ') : 'none'}.`
    );
  }

  /** The accessible names of the buttons on the page, for failure messages. */
  private async buttonNames(): Promise<string[]> {
    return this.page.getByRole('button').evaluateAll((els) =>
      els.map((el) => el.getAttribute('aria-label') ?? (el.textContent ?? '').replace(/\s+/g, ' ').trim()),
    );
  }

  // ---------------------------------------------------------------- header

  /** The header's home link (the logo, and the `structs.sh` word on wider screens). */
  homeLink(): Locator {
    return this.page.getByRole('link', { name: HOME_LINK, exact: true });
  }

  /** The `structs.sh` word inside the home link. */
  brandWord(): Locator {
    return this.homeLink().getByText('structs.sh', { exact: true });
  }

  /** The plain-text `CRUMBS` label in the header, found by its exact text inside the `banner` landmark. */
  headerCrumbsLabel(): Locator {
    return this.page.getByRole('banner').getByText(HEADER_LABEL, { exact: true });
  }

  /** Asserts the header shows the `CRUMBS` label, failing with the header's text when it doesn't. */
  async expectHeaderCrumbsLabel(context: string): Promise<void> {
    const banner = this.page.getByRole('banner');
    const headerText = (await banner.count()) ? ((await banner.first().innerText()) ?? '').replace(/\s+/g, ' ').trim() : '(no banner landmark)';
    await expect(
      this.headerCrumbsLabel(),
      `${context}: the /crumbs header (banner landmark) should show one element whose text is exactly "${HEADER_LABEL}"; the header reads ${JSON.stringify(headerText)}`,
    ).toBeVisible();
  }

  /** Where the header and its parts are drawn, in viewport coordinates. */
  async headerLayout(context: string): Promise<HeaderLayout> {
    await this.expectHeaderCrumbsLabel(context);
    const back = this.page.getByRole('button', { name: 'Go back', exact: true });
    const toggle = this.page.getByRole('button', { name: 'Dark mode', exact: true });
    await expect(back, `${context}: the header should show a "Go back" button`).toBeVisible();
    await expect(this.homeLink(), `${context}: the header should show a link named exactly "${HOME_LINK}"`).toBeVisible();
    await expect(toggle, `${context}: the header should show a "Dark mode" theme toggle`).toBeVisible();
    await this.expectAboutButton(context);
    return {
      viewportWidth: await this.page.evaluate(() => document.documentElement.clientWidth),
      header: await this.box(this.page.getByRole('banner'), context),
      back: await this.box(back, context),
      link: await this.box(this.homeLink(), context),
      label: await this.box(this.headerCrumbsLabel(), context),
      about: await this.box(this.aboutButton(), context),
      toggle: await this.box(toggle, context),
    };
  }

  /**
   * The link, button or other control the `CRUMBS` label sits inside (itself included), described
   * as `<tag role=… aria-label=…>`, or null when it is plain text.
   */
  async headerCrumbsLabelControl(context: string): Promise<string | null> {
    await this.expectHeaderCrumbsLabel(context);
    return this.headerCrumbsLabel().evaluate((el) => {
      const control = el.closest('a, button, summary, label, [role="link"], [role="button"], [tabindex]');
      if (!control) return null;
      const role = control.getAttribute('role');
      const name = control.getAttribute('aria-label');
      return `<${control.tagName.toLowerCase()}${role ? ` role="${role}"` : ''}${name ? ` aria-label="${name}"` : ''}>`;
    });
  }

  /** The `CRUMBS` label's computed font size and weight, and the home link's font size. */
  async headerCrumbsLabelLook(context: string): Promise<HeaderLabelLook> {
    await this.expectHeaderCrumbsLabel(context);
    const label = await this.headerCrumbsLabel().evaluate((el) => {
      const style = getComputedStyle(el);
      return { size: parseFloat(style.fontSize), weight: parseInt(style.fontWeight, 10) };
    });
    const linkFontSize = await this.homeLink().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    return { labelFontSize: label.size, labelFontWeight: label.weight, linkFontSize };
  }

  /** Clicks the header's `CRUMBS` label. */
  async clickHeaderCrumbsLabel(context: string): Promise<void> {
    await this.expectHeaderCrumbsLabel(context);
    await this.headerCrumbsLabel().click();
  }

  /** The path of the page's current URL, like `/crumbs`. */
  currentPath(): string {
    return new URL(this.page.url()).pathname;
  }

  /** The text of every level-1 heading on the page, in document order. */
  async levelOneHeadings(): Promise<string[]> {
    return (await this.page.getByRole('heading', { level: 1 }).allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim());
  }

  /** The text of every heading (any level) inside the header. */
  async headerHeadings(): Promise<string[]> {
    return (await this.page.getByRole('banner').getByRole('heading').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim());
  }

  /** Asserts the crumb array is still shown, so the page is still the game. */
  async expectStillOnCrumb(context: string): Promise<void> {
    await expect(this.ui.arrayGroup, `${context}: the Crumb array should still be shown`).toBeVisible();
  }

  private eyebrow(): Locator {
    return this.page.getByText(/^\s*(Crumb|Crumbs|Daily) #\d+ · /).first();
  }

  private async box(locator: Locator, context: string): Promise<Box> {
    const b = await locator.boundingBox();
    if (!b) throw new Error(`${context}: could not measure ${locator.toString()} (it isn't drawn)`);
    return { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height };
  }

  // --------------------------------------------------------------- helpers

  private async matchingSlotIndices(pred: (slot: Locator) => Promise<boolean>): Promise<number[]> {
    const count = await this.ui.slots.count();
    const indices: number[] = [];
    for (let i = 0; i < count; i += 1) {
      if (await pred(this.ui.slot(i))) indices.push(i);
    }
    return indices;
  }

  private async slotCenter(index: number): Promise<{ x: number; y: number }> {
    const target = this.ui.slot(index);
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    if (!box) throw new Error(`Slot ${index} has no bounding box`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
}

/** Text that identifies the About tooltip among any other tooltips on the page. */
const ABOUT_TOOLTIP_MARKER = 'Coding Riddles Using/Manipulating Basic Structures';
const ABOUT_WATCH_KEY = '__crumbsAboutWatch';

/** What the page saw of the info button and its tooltip, in `performance.now()` milliseconds. */
type AboutWatch = {
  /** When the pointer first entered the button. */
  buttonEnteredAt: number | null;
  /** When the tooltip was first visible. */
  shownAt: number | null;
  /** When the tooltip was first seen hidden again after `shownAt`. */
  hiddenAt: number | null;
  /** When the pointer first went over anything inside the tooltip. */
  tooltipEnteredAt: number | null;
  /** Animation frames since `tooltipEnteredAt`. */
  framesOnTooltip: number;
};

/**
 * Runs in the page (via `evaluate` on the info button): records when the pointer enters the
 * button, and checks on every DOM change and every animation frame whether a visible
 * role="tooltip" holding `marker` is shown. Self-contained, because Playwright serialises it.
 */
function watchAboutTooltip(button: Element, { key, marker }: { key: string; marker: string }): void {
  const watch: AboutWatch = { buttonEnteredAt: null, shownAt: null, hiddenAt: null, tooltipEnteredAt: null, framesOnTooltip: 0 };
  (window as unknown as Record<string, AboutWatch>)[key] = watch;
  const shown = () =>
    Array.from(document.querySelectorAll('[role="tooltip"]')).some(
      (el) => (el.textContent ?? '').includes(marker) && el.checkVisibility(),
    );
  const check = () => {
    const now = performance.now();
    const visible = shown();
    if (visible && watch.shownAt === null) watch.shownAt = now;
    if (!visible && watch.shownAt !== null && watch.hiddenAt === null) watch.hiddenAt = now;
  };
  button.addEventListener('pointerenter', () => {
    if (watch.buttonEnteredAt === null) watch.buttonEnteredAt = performance.now();
  });
  document.addEventListener(
    'pointerover',
    (event) => {
      const target = event.target instanceof Element ? event.target.closest('[role="tooltip"]') : null;
      if (target && (target.textContent ?? '').includes(marker) && watch.tooltipEnteredAt === null) {
        watch.tooltipEnteredAt = performance.now();
      }
    },
    true,
  );
  new MutationObserver(check).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  const frame = () => {
    check();
    if (watch.tooltipEnteredAt !== null) watch.framesOnTooltip += 1;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

type Rgba = { r: number; g: number; b: number; alpha: number };

/** Parses a computed `rgb(…)` or `rgba(…)` colour; throws, naming `what`, for any other form. */
function parseColour(colour: string, what: string): Rgba {
  const match = colour.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/);
  if (!match) throw new Error(`${what}: expected a computed rgb()/rgba() colour, got ${JSON.stringify(colour)}`);
  const alpha = match[4] === undefined ? 1 : match[4].endsWith('%') ? parseFloat(match[4]) / 100 : parseFloat(match[4]);
  return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]), alpha };
}

/** WCAG relative luminance of an sRGB colour, ignoring alpha. */
function luminance({ r, g, b }: Rgba): number {
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
