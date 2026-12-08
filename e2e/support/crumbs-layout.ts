import { expect } from '@playwright/test';
import type { CrumbsLocators } from './crumbs-locators';
import { boxOf, expectNoHorizontalOverflow, showBox } from './page-fit';

/**
 * Layout and accessibility checks on /crumbs: slots fitting the viewport, single-line goal heading,
 * Run scrolling the visualiser into view, and no best score leaking. `CrumbsPage` exposes each of these as a method.
 */

/** Scrolls Crumb array vertically into view (keeping scrollX at 0) and asserts every slot button fits fully in the viewport without clipping. */
export async function expectAllSlotsInViewport(ui: CrumbsLocators, context: string, expectedCount: number): Promise<void> {
  await ui.arrayGroup.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const offset = Math.max(0, (window.innerHeight - rect.height) / 2);
    window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - offset), left: 0, behavior: 'instant' });
  });
  const scrollX = await ui.page.evaluate(() => window.scrollX);
  expect(scrollX, `${context}: window.scrollX should remain 0 after vertically scrolling Crumb array into view`).toBe(0);
  await expect(ui.slots, `${context}: Crumb array should render all ${expectedCount} slots`).toHaveCount(expectedCount);
  for (let i = 0; i < expectedCount; i += 1) {
    const slot = ui.slot(i);
    const text = ((await slot.textContent()) ?? '').trim();
    const match = text.match(/-?\d+/);
    const value = match ? match[0] : text;
    await expect(
      slot,
      `${context}: slot ${i} (value ${value}) in Crumb array must be fully visible in the viewport without clipping or horizontal overflow`,
    ).toBeInViewport({ ratio: 1 });
  }
}

/**
 * Waits (briefly, for smooth scrolling to settle) until both the visualiser's stable stage
 * (`#visualiser-container`, which wraps the pan/zoom-transformed #visualiser-canvas) and the
 * `Playback` toolbar are fully inside the vertical viewport, allowing 1px rounding.
 * On failure the received value spells out each rect, the viewport height and scrollY.
 */
export async function expectVisualiserInViewport(ui: CrumbsLocators, context: string, timeout = 2_000): Promise<void> {
  const inView = 'stage and Playback toolbar fully in the viewport';
  await expect(ui.playback, `${context}: the Playback toolbar should be visible after Run`).toBeVisible();
  await expect
    .poll(
      async () => {
        const toolbar = await ui.playback.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          return { top: Math.round(rect.top), bottom: Math.round(rect.bottom) };
        });
        return ui.page.evaluate(
          ({ ok, toolbarRect }) => {
            const stage = document.querySelector('#visualiser-container');
            if (!stage) return '#visualiser-container (the visualiser stage) not found on the page';
            const rect = stage.getBoundingClientRect();
            const stageRect = { top: Math.round(rect.top), bottom: Math.round(rect.bottom) };
            const viewportHeight = window.innerHeight;
            const fits = (r: { top: number; bottom: number }) => r.top >= -1 && r.bottom <= viewportHeight + 1;
            if (fits(stageRect) && fits(toolbarRect)) return ok;
            return `stage rect top ${stageRect.top}, bottom ${stageRect.bottom}${fits(stageRect) ? '' : ' (out of view)'}; Playback toolbar top ${toolbarRect.top}, bottom ${toolbarRect.bottom}${fits(toolbarRect) ? '' : ' (out of view)'}; viewport height ${viewportHeight}, scrollY ${Math.round(window.scrollY)}`;
          },
          { ok: inView, toolbarRect: toolbar },
        );
      },
      {
        intervals: [100],
        timeout,
        message: `${context}: Run should scroll the page so both the visualiser stage (#visualiser-container) and the Playback toolbar are fully in the viewport (top >= 0 and bottom <= viewport height, 1px tolerance) within ${timeout} ms`,
      },
    )
    .toBe(inView);
}

/**
 * Asserts the page reveals no best score: no `Best` or `Best reached` status, and no
 * "highest possible" / "best possible" / "best score" / "out of <number>" wording anywhere on the page.
 */
export async function expectNoBestShown(ui: CrumbsLocators, context: string): Promise<void> {
  for (const name of ['Best', 'Best reached']) {
    await expect(
      ui.status(name),
      `${context}: the page must never show a "${name}" status (the solver's best stays hidden)`,
    ).toHaveCount(0);
  }
  const body = (await ui.page.locator('body').innerText()).replace(/\s+/g, ' ');
  const leak = body.match(/highest possible|best possible|best score|best reached|maximum possible|out of \d+/i);
  expect(
    leak?.[0] ?? null,
    `${context}: the page text must not hint at the solver's best score, but contains "${leak?.[0]}"`,
  ).toBeNull();
}

/** Asserts the level-1 heading inside Crumb rules is visible and fits on a single line. */
export async function expectHeadingSingleLine(ui: CrumbsLocators, context: string): Promise<void> {
  const heading = ui.rulesRegion.getByRole('heading', { level: 1 });
  await expect(heading, `${context}: Crumb rules should contain a visible level-1 heading`).toBeVisible();
  const box = await boxOf(heading, `${context}: Crumb rules level-1 heading`);
  const boxHeight = box.bottom - box.top;
  const { text, lineHeight, rawLineHeight, fontSize } = await heading.evaluate((el) => {
    const style = getComputedStyle(el);
    const fontSize = parseFloat(style.fontSize);
    const rawLineHeight = style.lineHeight;
    const parsed = parseFloat(rawLineHeight);
    return {
      text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
      lineHeight: Number.isFinite(parsed) ? parsed : fontSize * 1.2,
      rawLineHeight,
      fontSize,
    };
  });
  const limit = lineHeight * 1.4;
  expect(
    boxHeight,
    `${context}: the Crumb rules level-1 heading "${text}" must fit on a single line ` +
      `(rendered height ${boxHeight.toFixed(1)}px <= 1.4 * computed lineHeight ${lineHeight.toFixed(1)}px = ${limit.toFixed(1)}px; ` +
      `computed line-height "${rawLineHeight}", font-size ${fontSize.toFixed(1)}px)`,
  ).toBeLessThanOrEqual(limit);
}

/**
 * Asserts the keyboard help sits in a native <details> inside main, outside Crumb rules and below
 * Crumb array, whose <summary> reads "Keyboard controls": closed on load with /Enter or Space/i
 * hidden, opened by clicking without horizontal overflow, and closed again by a second click.
 */
export async function expectKeyboardControlsCollapsed(ui: CrumbsLocators, context: string): Promise<void> {
  const rules = ui.rulesRegion;
  await expect(rules, `${context}: /crumbs should show a Crumb rules region`).toBeVisible();
  await expect(
    rules.locator('details'),
    `${context}: Crumb rules must contain zero <details> elements because "Keyboard controls" moved out below the board`,
  ).toHaveCount(0);

  const main = ui.page.getByRole('main');
  const summary = main.locator('details > summary').filter({ hasText: /^\s*Keyboard controls\s*$/ });
  // `has:` resolves relative to each <details>, so pass a page-rooted locator, not one under `main`.
  const details = main.locator('details').filter({ has: ui.page.locator('summary', { hasText: /^\s*Keyboard controls\s*$/ }) });
  const help = details.getByText(/Enter or Space/i).first();
  await expect(details, `${context}: main should contain one <details> whose <summary> text is "Keyboard controls"`).toHaveCount(1);
  await expect(summary, `${context}: the "Keyboard controls" summary should be visible`).toBeVisible();

  const summaryBox = await boxOf(summary, `${context}: "Keyboard controls" <summary>`);
  const arrayBox = await boxOf(ui.arrayGroup, `${context}: Crumb array`);
  expect(
    summaryBox.top,
    `${context}: "Keyboard controls" <summary> ${showBox(summaryBox)} should sit below Crumb array ${showBox(arrayBox)} (summary top >= array bottom ${Math.round(arrayBox.bottom)} - 1)`,
  ).toBeGreaterThanOrEqual(arrayBox.bottom - 1);

  await expect(details, `${context}: Keyboard controls <details> should be closed on page load`).toHaveJSProperty('open', false);
  await expect(help, `${context}: keyboard help matching /Enter or Space/i should be inside the Keyboard controls <details>`).toBeAttached();
  await expect(help, `${context}: keyboard help (/Enter or Space/i) should be hidden while Keyboard controls is collapsed`).toBeHidden();

  await summary.click();
  await expect(details, `${context}: clicking "Keyboard controls" should open its <details>`).toHaveJSProperty('open', true);
  await expect(help, `${context}: after opening Keyboard controls, the keyboard help (/Enter or Space/i) should be visible`).toBeVisible();
  const helpBox = await boxOf(help, `${context}, expanded Keyboard controls help`);
  const viewportWidth = ui.page.viewportSize()?.width ?? (await ui.page.evaluate(() => document.documentElement.clientWidth));
  expect(
    helpBox.left >= 0 && helpBox.right <= viewportWidth + 1,
    `${context}: expanded Keyboard controls help ${showBox(helpBox)} should stay inside the ${viewportWidth}px viewport without clipping`,
  ).toBe(true);
  const helpWidth = helpBox.right - helpBox.left;
  expect(
    helpWidth,
    `${context}: expanded Keyboard controls help ${showBox(helpBox)} should be wide enough to read (>= 180px, not squeezed beside .actions); got ${helpWidth.toFixed(1)}px`,
  ).toBeGreaterThanOrEqual(180);
  await expectNoHorizontalOverflow(ui.page, `${context}, after opening Keyboard controls`);

  await summary.click();
  await expect(details, `${context}: clicking "Keyboard controls" again should close its <details>`).toHaveJSProperty('open', false);
  await expect(help, `${context}: after closing Keyboard controls again, the keyboard help should be hidden`).toBeHidden();
}

/**
 * Asserts the "Keyboard controls" <summary> shares a horizontal row with `Run` and sits to the
 * right of `Run` and `Skip` without overlapping them.
 */
export async function expectKeyboardControlsBesideActions(ui: CrumbsLocators, context: string): Promise<void> {
  const summary = ui.page.getByRole('main').locator('details > summary').filter({ hasText: /^\s*Keyboard controls\s*$/ });
  const runBtn = ui.button('Run');
  const skipBtn = ui.button('Skip');
  await expect(summary, `${context}: the "Keyboard controls" <summary> should be visible`).toBeVisible();
  await expect(runBtn, `${context}: the Run button should be visible`).toBeVisible();
  await expect(skipBtn, `${context}: the Skip button should be visible`).toBeVisible();

  const summaryBox = await boxOf(summary, `${context}: "Keyboard controls" <summary>`);
  const runBox = await boxOf(runBtn, `${context}: Run button`);
  const skipBox = await boxOf(skipBtn, `${context}: Skip button`);

  const sameRow = summaryBox.top < runBox.bottom && summaryBox.bottom > runBox.top;
  expect(
    sameRow,
    `${context}: "Keyboard controls" <summary> ${showBox(summaryBox)} should share a horizontal row with Run ${showBox(runBox)} ` +
      `(expected summary top < Run bottom ${Math.round(runBox.bottom)} and summary bottom > Run top ${Math.round(runBox.top)})`,
  ).toBe(true);

  const actionsRight = Math.max(runBox.right, skipBox.right);
  expect(
    summaryBox.left,
    `${context}: "Keyboard controls" <summary> ${showBox(summaryBox)} should sit to the right of Run ${showBox(runBox)} and Skip ${showBox(skipBox)} ` +
      `without overlapping (expected summary left >= ${Math.round(actionsRight)} - 1)`,
  ).toBeGreaterThanOrEqual(actionsRight - 1);
}
