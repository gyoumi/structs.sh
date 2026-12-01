import { test, expect } from '../support/test';
import { CRUMBS_7, CRUMBS_12 } from '../support/crumbs-fixtures';
import type { DatedCrumb } from '../support/crumbs-history';
import type { AboutTooltipPlacement, HeaderLayout } from '../support/crumbs-page';
import { showBox, sidewaysOutside, type Box } from '../support/page-fit';

// Rules, swapping, keyboard and layout checks. Running a try (playback,
// stepping, scoring, tries and the share text) is in crumbs-run.spec.ts.

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;
const RULES_SENTENCE = 'Swap the numbers to make as many comparisons as possible.';

const DESKTOP = { width: 1280, height: 800 };
const DESKTOP_SIZE = '1280x800';
const PHONE_SIZE = '390x844';
const ABOUT_NAME = 'About Structs CRUMBS';
const CRUMB_12_TITLE = 'Make quicksort sweat';
/** The tooltip should open about 150ms after the pointer enters the button (timed in the page); ui-sdk's default is 600ms. */
const HOVER_OPEN_LIMIT_MS = 450;

/** Matches an accessible description that is exactly the tooltip's two paragraphs, in order, whatever the whitespace. */
const ABOUT_DESCRIPTION = (() => {
  const loose = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/ /g, '\\s+');
  return new RegExp(
    `^\\s*${loose('Coding Riddles Using/Manipulating Basic Structures')}\\s*` +
      `${loose('A new algorithm puzzle every day. Tweak the input and aim for the best score.')}\\s*$`,
  );
})();

/** The open tooltip sits below the info button, fully inside the viewport, and is at most about 20rem wide (up to 22rem with padding and border). */
function expectTooltipPlacement(at: AboutTooltipPlacement, context: string): void {
  expect(
    at.tooltip.top,
    `${context}: the tooltip ${showBox(at.tooltip)} should sit below the info button ${showBox(at.button)}, so its top >= the button's bottom ${Math.round(at.button.bottom)}`,
  ).toBeGreaterThanOrEqual(at.button.bottom - 1);
  const outside = [...sidewaysOutside('the tooltip', at.tooltip, at.viewportWidth)];
  if (at.tooltip.top < -1) outside.push(`the tooltip at ${showBox(at.tooltip)} starts above the viewport (y < 0)`);
  if (at.tooltip.bottom > at.viewportHeight + 1) {
    outside.push(`the tooltip at ${showBox(at.tooltip)} ends below the ${at.viewportHeight}px viewport's bottom edge`);
  }
  expect(outside, `${context}: parts of the tooltip outside the ${at.viewportWidth}x${at.viewportHeight} viewport; expected none`).toEqual([]);
  const width = at.tooltip.right - at.tooltip.left;
  const limit = 22 * at.rem;
  expect(
    width,
    `${context}: the tooltip ${showBox(at.tooltip)} should be narrow enough to read, about 20rem (${20 * at.rem}px) at most; ` +
      `got ${width.toFixed(1)}px wide including padding and border, allowed up to 22rem (${limit}px)`,
  ).toBeLessThanOrEqual(limit);
}

/** What the tooltip's background luminance should be in each theme: light surface or dark surface. */
const THEME_SURFACE = {
  light: { rule: '> 0.6', ok: (lum: number) => lum > 0.6 },
  dark: { rule: '< 0.2', ok: (lum: number) => lum < 0.2 },
} as const;

/** One sentence per pair of labelled boxes drawn on top of each other (allowing 1px), or []. */
function overlapping(parts: [string, Box][]): string[] {
  const overlaps: string[] = [];
  parts.forEach(([a, boxA], i) => {
    for (const [b, boxB] of parts.slice(i + 1)) {
      const apart =
        boxA.right <= boxB.left + 1 || boxB.right <= boxA.left + 1 || boxA.bottom <= boxB.top + 1 || boxB.bottom <= boxA.top + 1;
      if (!apart) overlaps.push(`${a} ${showBox(boxA)} overlaps ${b} ${showBox(boxB)}`);
    }
  });
  return overlaps;
}

/** The info button sits right after "CRUMBS" in the header, 0-12px to its right, vertically centred with it. */
function expectAboutAfterLabel(at: HeaderLayout, context: string): void {
  const gap = at.about.left - at.label.right;
  expect(
    gap >= -1 && gap <= 12,
    `${context}: the "${ABOUT_NAME}" button ${showBox(at.about)} should sit right after "CRUMBS" ${showBox(at.label)} in the header, ` +
      `0-12px to its right; the gap is ${gap.toFixed(1)}px`,
  ).toBe(true);
  const offCentre = Math.abs((at.about.top + at.about.bottom) / 2 - (at.label.top + at.label.bottom) / 2);
  expect(
    offCentre,
    `${context}: the "${ABOUT_NAME}" button ${showBox(at.about)} should be vertically centred with "CRUMBS" ${showBox(at.label)} on its row; ` +
      `their centres are ${offCentre.toFixed(1)}px apart, expected <= 3px`,
  ).toBeLessThanOrEqual(3);
}

/** The box around the header's brand group: the home link (logo and word), "CRUMBS" and the info button. */
const brandGroup = (at: HeaderLayout): Box => ({
  left: Math.min(at.link.left, at.label.left, at.about.left),
  top: Math.min(at.link.top, at.label.top, at.about.top),
  right: Math.max(at.link.right, at.label.right, at.about.right),
  bottom: Math.max(at.link.bottom, at.label.bottom, at.about.bottom),
});

/** "CRUMBS" sits right after the home link, on the same row. */
function expectLabelAfterLink(at: HeaderLayout, context: string): void {
  const gap = at.label.left - at.link.right;
  expect(
    gap >= -1 && gap <= 20,
    `${context}: "CRUMBS" ${showBox(at.label)} should start right after the structs.sh home link ${showBox(at.link)}, 0-20px to its right; the gap is ${gap.toFixed(1)}px`,
  ).toBe(true);
  const labelMiddle = (at.label.top + at.label.bottom) / 2;
  expect(
    labelMiddle >= at.link.top && labelMiddle <= at.link.bottom,
    `${context}: "CRUMBS" ${showBox(at.label)} should be on the same row as the structs.sh home link ${showBox(at.link)} (its vertical middle y ${Math.round(labelMiddle)} inside the link's height)`,
  ).toBe(true);
}

test.describe('crumbs game', () => {
  test('/crumbs is titled Structs CRUMBS and its eyebrow names the crumb', async ({ crumbsPage, crumbsHistory, page }) => {
    const dated: DatedCrumb = { ...CRUMBS_12.crumb, date: '2026-12-21' };
    await crumbsHistory.serveOnly(dated);
    await crumbsPage.open();
    const ctx = `/crumbs serving ${CRUMBS_12.name} (quicksort-most-comparisons) dated ${dated.date}`;
    await expect(page, `${ctx}: document title`).toHaveTitle('Structs CRUMBS | structs.sh');
    expect(await crumbsPage.eyebrowText(ctx), `${ctx}: the line above the page heading`).toBe('Crumb #12 · 2026-12-21 · Quicksort');
  });

  test('the eyebrow leaves out the date when the crumb has none', async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_7.crumb);
    await crumbsPage.open();
    const ctx = `/crumbs serving ${CRUMBS_7.crumb.template} #7 with no date field`;
    expect(await crumbsPage.eyebrowText(ctx), `${ctx}: the line above the page heading`).toBe('Crumb #7 · Quicksort');
  });

  test.describe('the About Structs CRUMBS tooltip', () => {
    test.use({ viewport: DESKTOP });

    test('the About Structs CRUMBS button is a small round button in the header after CRUMBS, not in the eyebrow row or a panel toggle, and its tooltip is closed on load', async ({
      crumbsPage,
    }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      const ctx = `/crumbs at ${DESKTOP_SIZE} serving ${CRUMBS_12.name}, on load`;
      await crumbsPage.expectAboutButton(ctx);
      await expect(crumbsPage.aboutButton(), `${ctx}: the info button's accessible name`).toHaveAccessibleName(ABOUT_NAME);
      await expect(
        crumbsPage.aboutButton(),
        `${ctx}: the info button no longer opens a panel, so it should have no aria-expanded attribute`,
      ).not.toHaveAttribute('aria-expanded');
      await expect(
        crumbsPage.aboutButton(),
        `${ctx}: the info button no longer opens a panel, so it should have no aria-controls attribute`,
      ).not.toHaveAttribute('aria-controls');

      const at = await crumbsPage.aboutButtonPlacement(ctx);
      const width = at.button.right - at.button.left;
      const height = at.button.bottom - at.button.top;
      expect(
        width >= 14 && width <= 20 && height >= 14 && height <= 20,
        `${ctx}: the info button ${showBox(at.button)} should be drawn 14-20px wide and 14-20px tall (an 18x18 circle); got ${width.toFixed(1)}x${height.toFixed(1)}px`,
      ).toBe(true);
      expect(
        at.landmark,
        `${ctx}: the info button ${showBox(at.button)} explains the name, so it should be inside the /crumbs header (banner landmark) next to "CRUMBS", ` +
          `not in the eyebrow row in main (eyebrow line at ${showBox(at.eyebrow)}); the landmark holding it`,
      ).toBe('banner');
      expect(at.insideLink, `${ctx}: the info button should not be inside the structs.sh home link or any other link`).toBeNull();
      expectAboutAfterLabel(await crumbsPage.headerLayout(ctx), ctx);

      await crumbsPage.expectAboutTooltipClosed(ctx);
      await crumbsPage.expectAboutTextNowhere(ctx);
      await crumbsPage.expectOldAboutTextAbsent(ctx);
    });

    test('resting the pointer on About Structs CRUMBS opens a tooltip with the initials in bold, without moving the title, and moving away closes it', async ({
      crumbsPage,
    }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      const ctx = `/crumbs at ${DESKTOP_SIZE} serving ${CRUMBS_12.name}`;
      const titleBefore = await crumbsPage.crumbTitleBox(`${ctx}, before hovering "${ABOUT_NAME}"`);

      const openedAfter = await crumbsPage.hoverAboutUntilOpen(ctx);
      const openCtx = `${ctx}, with the mouse pointer resting on "${ABOUT_NAME}"`;
      expect(
        openedAfter,
        `${openCtx}: the tooltip should open about 150ms after the pointer comes to rest (not ui-sdk's 600ms default); ` +
          `measured in the page from the pointer entering the button (pointerenter) to the tooltip first being visible, it took ${Math.round(openedAfter)}ms, expected < ${HOVER_OPEN_LIMIT_MS}ms`,
      ).toBeLessThan(HOVER_OPEN_LIMIT_MS);

      await crumbsPage.expectAboutTooltipOpen(openCtx);
      await crumbsPage.expectOldAboutTextAbsent(openCtx);
      const acronym = await crumbsPage.aboutAcronymBold(openCtx);
      expect(
        acronym.bold,
        `${openCtx}: in "${crumbsPage.aboutText.acronym}", the characters drawn at font-weight >= 700, in order, should be exactly ` +
          `"CRUMBS" (the initials of Coding Riddles Using/Manipulating Basic Structures, nothing else); got ${JSON.stringify(acronym.bold)}. ` +
          `Computed weight per character: ${acronym.weights}`,
      ).toBe('CRUMBS');
      await expect(
        crumbsPage.aboutButton(),
        `${openCtx}: while the tooltip is open, the button's accessible description should be exactly its two paragraphs, "Coding Riddles Using/Manipulating Basic Structures" then "A new algorithm puzzle every day. Tweak the input and aim for the best score."`,
      ).toHaveAccessibleDescription(ABOUT_DESCRIPTION);
      await expect(crumbsPage.aboutButton(), `${openCtx}: the button's accessible name should stay`).toHaveAccessibleName(ABOUT_NAME);

      const titleAfter = await crumbsPage.crumbTitleBox(openCtx);
      expect(
        showBox(titleAfter),
        `${openCtx}: the tooltip floats over the page, so opening it must not move the crumb's level-1 title; it was at ${showBox(titleBefore)} before`,
      ).toBe(showBox(titleBefore));

      const at = await crumbsPage.aboutTooltipPlacement(openCtx);
      expectTooltipPlacement(at, openCtx);
      await crumbsPage.expectNoHorizontalOverflow(openCtx);

      const visit = await crumbsPage.moveMouseOntoAboutTooltip(openCtx);
      const onTooltipCtx = `${ctx}, after moving the mouse pointer ${visit.path} and resting it there for 20 animation frames`;
      expect(
        visit.hidAfterMs,
        `${onTooltipCtx}: the tooltip closes only once the pointer has left both the button and the tooltip, so it should stay visible ` +
          `while the pointer crosses the gap onto it; expected it never to hide (null), but the page saw it hidden this many ms after it opened`,
      ).toBeNull();
      expect(
        visit.pointerOnTooltip,
        `${onTooltipCtx}: the page should have seen the pointer over the tooltip (a pointerover inside the role="tooltip") for 20 animation frames; it didn't`,
      ).toBe(true);
      await expect(crumbsPage.aboutTooltip(), `${onTooltipCtx}: the tooltip should still be visible`).toBeVisible();

      await crumbsPage.moveMouseAwayFromAbout(onTooltipCtx);
      await crumbsPage.expectAboutTooltipClosed(`${ctx}, after moving the mouse pointer off the tooltip and the button to the left edge of the page`);
    });

    test('keyboard focus on About Structs CRUMBS opens its tooltip, Escape closes it, and moving focus away closes it', async ({
      crumbsPage,
    }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      const ctx = `/crumbs at ${DESKTOP_SIZE} serving ${CRUMBS_12.name}`;

      await crumbsPage.tabToAbout(ctx);
      const focusCtx = `${ctx}, after pressing Tab until "${ABOUT_NAME}" has keyboard focus`;
      await crumbsPage.expectAboutTooltipOpen(focusCtx);
      await expect(
        crumbsPage.aboutButton(),
        `${focusCtx}: while the tooltip is open, the button's accessible description should be exactly its two paragraphs, "Coding Riddles Using/Manipulating Basic Structures" then "A new algorithm puzzle every day. Tweak the input and aim for the best score."`,
      ).toHaveAccessibleDescription(ABOUT_DESCRIPTION);
      await expect(crumbsPage.aboutButton(), `${focusCtx}: the button's accessible name should stay`).toHaveAccessibleName(ABOUT_NAME);

      await crumbsPage.pressKey('Escape');
      const escapeCtx = `${focusCtx}, then pressing Escape`;
      await crumbsPage.expectAboutTooltipClosed(escapeCtx);
      await crumbsPage.expectAboutButtonFocused(`${escapeCtx}: Escape closes the tooltip but should leave focus on the button`);

      await crumbsPage.pressKey('Shift+Tab');
      await crumbsPage.pressKey('Tab');
      const backCtx = `${escapeCtx}, then Shift+Tab and Tab to focus the button again`;
      await crumbsPage.expectAboutButtonFocused(backCtx);
      await crumbsPage.expectAboutTooltipOpen(backCtx);

      await crumbsPage.pressKey('Tab');
      const awayCtx = `${backCtx}, then Tab to move focus past it`;
      await crumbsPage.expectAboutButtonNotFocused(awayCtx);
      await crumbsPage.expectAboutTooltipClosed(awayCtx);
    });
  });

  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`the About Structs CRUMBS tooltip in ${scheme} mode`, () => {
      test.use({ viewport: DESKTOP, colorScheme: scheme });

      test(`the open About Structs CRUMBS tooltip is opaque, readable and drawn in the ${scheme} theme`, async ({ crumbsPage }) => {
        await crumbsPage.serve(CRUMBS_12.crumb);
        await crumbsPage.open();
        const ctx = `/crumbs at ${DESKTOP_SIZE} in ${scheme} mode (prefers-color-scheme: ${scheme}) serving ${CRUMBS_12.name}`;
        await crumbsPage.hoverAboutUntilOpen(ctx);
        const openCtx = `${ctx}, with the mouse pointer resting on "${ABOUT_NAME}"`;
        const look = await crumbsPage.aboutTooltipColours(openCtx);
        const seen = `background ${look.background}, text ${look.text}`;
        expect(
          look.backgroundAlpha,
          `${openCtx}: the tooltip floats over the crumb title, so its background (the page's surface colour) should be opaque; got ${seen}`,
        ).toBeGreaterThanOrEqual(0.95);
        expect(
          look.contrast,
          `${openCtx}: the tooltip's text (ink) should contrast with its background (surface) by at least 4.5:1; got ${look.contrast.toFixed(2)}:1 for ${seen}`,
        ).toBeGreaterThanOrEqual(4.5);
        const want = THEME_SURFACE[scheme];
        expect(
          want.ok(look.backgroundLuminance),
          `${openCtx}: in ${scheme} mode the tooltip should use the ${scheme} surface colour, so its background luminance should be ${want.rule}; got ${look.backgroundLuminance.toFixed(3)} for ${seen}`,
        ).toBe(true);
      });
    });
  }

  test.describe('the /crumbs header', () => {
    test.use({ viewport: DESKTOP });

    test('the /crumbs header shows CRUMBS in bold right after the structs.sh home link, as plain text, then the info button, with the group centred', async ({
      crumbsPage,
    }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      const ctx = `/crumbs at ${DESKTOP_SIZE} serving ${CRUMBS_12.name}`;
      await crumbsPage.expectHeaderCrumbsLabel(ctx);
      await expect(crumbsPage.homeLink(), `${ctx}: the header's home link should keep the accessible name "structs.sh home"`).toHaveAccessibleName(
        'structs.sh home',
      );
      await expect(crumbsPage.brandWord(), `${ctx}: the home link should still show the word "structs.sh" at this width`).toBeVisible();
      expect(
        await crumbsPage.headerCrumbsLabelControl(ctx),
        `${ctx}: "CRUMBS" should be plain text, not inside a link, button or other focusable control; it sits inside the control shown`,
      ).toBeNull();

      const at = await crumbsPage.headerLayout(ctx);
      expectLabelAfterLink(at, ctx);
      expectAboutAfterLabel(at, ctx);
      const group = brandGroup(at);
      const groupCentre = (group.left + group.right) / 2;
      const headerCentre = (at.header.left + at.header.right) / 2;
      expect(
        Math.abs(groupCentre - headerCentre),
        `${ctx}: the brand group (logo, "structs.sh", "CRUMBS" and the "${ABOUT_NAME}" button) ${showBox(group)} should be centred in the header ` +
          `${showBox(at.header)}; its centre x ${Math.round(groupCentre)} is ${Math.abs(groupCentre - headerCentre).toFixed(1)}px from the header's centre x ${Math.round(headerCentre)}, expected <= 12px`,
      ).toBeLessThanOrEqual(12);

      const look = await crumbsPage.headerCrumbsLabelLook(ctx);
      expect(
        look.labelFontSize,
        `${ctx}: "CRUMBS" should be the same font size as the structs.sh home link (${look.linkFontSize}px); got ${look.labelFontSize}px`,
      ).toBeCloseTo(look.linkFontSize, 1);
      expect(look.labelFontWeight, `${ctx}: "CRUMBS" should be bold (computed font-weight >= 700); got ${look.labelFontWeight}`).toBeGreaterThanOrEqual(
        700,
      );

      expect(await crumbsPage.headerHeadings(), `${ctx}: "CRUMBS" isn't a heading, so the header should hold no headings`).toEqual([]);
      expect(
        await crumbsPage.levelOneHeadings(),
        `${ctx}: the crumb's title should be the page's only level-1 heading`,
      ).toEqual([CRUMB_12_TITLE]);
    });

    test('clicking CRUMBS in the /crumbs header stays on /crumbs', async ({ crumbsPage }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      const ctx = `/crumbs at ${DESKTOP_SIZE} serving ${CRUMBS_12.name}, after clicking "CRUMBS" in the header`;
      await crumbsPage.clickHeaderCrumbsLabel(ctx);
      expect(crumbsPage.currentPath(), `${ctx}: "CRUMBS" is plain text, so clicking it should leave the URL's path at /crumbs`).toBe('/crumbs');
      await crumbsPage.expectStillOnCrumb(ctx);
    });

    test('Tab moves through the /crumbs header in reading order: Go back, structs.sh home, About Structs CRUMBS, the theme toggle', async ({
      crumbsPage,
    }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      const ctx = `/crumbs at ${DESKTOP_SIZE} serving ${CRUMBS_12.name}, pressing Tab from the top of the page`;
      const expected = ['Go back', 'structs.sh home', ABOUT_NAME, 'Dark mode'];
      const order = await crumbsPage.headerTabOrder(ctx);
      expect(
        order,
        `${ctx}: starting at "Go back", the controls Tab focuses in turn should be ${JSON.stringify(expected)}; got ${JSON.stringify(order)}`,
      ).toEqual(expected);
    });
  });

  for (const size of [
    { width: 390, height: 844 },
    { width: 320, height: 700 },
  ]) {
    const sizeName = `${size.width}x${size.height}`;

    test.describe(`the /crumbs header at ${sizeName}`, () => {
      test.use({ viewport: size, isMobile: true, hasTouch: true });

      test(`the /crumbs header at ${sizeName} shows the logo, CRUMBS and the info button without the structs.sh word, with nothing overlapping`, async ({
        crumbsPage,
      }) => {
        await crumbsPage.serve(CRUMBS_12.crumb);
        await crumbsPage.open();
        const ctx = `/crumbs at ${sizeName} touch serving ${CRUMBS_12.name}`;
        await crumbsPage.expectHeaderCrumbsLabel(ctx);
        await expect(
          crumbsPage.brandWord(),
          `${ctx}: at 520px wide and narrower the header hides the "structs.sh" word, showing only the logo, "CRUMBS" and the info button`,
        ).toBeHidden();
        await expect(crumbsPage.homeLink(), `${ctx}: the home link should keep the accessible name "structs.sh home"`).toHaveAccessibleName(
          'structs.sh home',
        );

        const at = await crumbsPage.headerLayout(ctx);
        expectLabelAfterLink(at, ctx);
        expectAboutAfterLabel(at, ctx);
        const parts: [string, Box][] = [
          ['"Go back"', at.back],
          [`the brand group (logo, "CRUMBS" and the "${ABOUT_NAME}" button)`, brandGroup(at)],
          ['the "Dark mode" toggle', at.toggle],
        ];
        expect(overlapping(parts), `${ctx}: header parts drawn on top of each other; expected none`).toEqual([]);
        expect(
          parts.flatMap(([label, box]) => sidewaysOutside(label, box, at.viewportWidth)),
          `${ctx}: header parts past the left or right edge of the viewport; expected none`,
        ).toEqual([]);
        await crumbsPage.expectNoHorizontalOverflow(ctx);
        expect(
          await crumbsPage.levelOneHeadings(),
          `${ctx}: the crumb's title should be the page's only level-1 heading`,
        ).toEqual([CRUMB_12_TITLE]);
      });
    });
  }

  test('the crumb shows its rules, goal and fixed values', async ({ crumbsPage }) => {
    const servedCrumb = { ...CRUMBS_7.crumb, goal: 35 };
    await crumbsPage.serve(servedCrumb);
    await crumbsPage.open();

    const startCtx = `CRUMBS_7 (#7, served goal ${servedCrumb.goal}, formula goal ${CRUMBS_7.crumb.goal}, no best field) ${fmt(CRUMBS_7.start.values)}`;
    await crumbsPage.expectRulesToContain(RULES_SENTENCE, startCtx);
    await crumbsPage.expectRulesToExplainPivot(startCtx);
    await crumbsPage.expectRulesWithoutHandHolding(startCtx);
    await crumbsPage.expectKeyboardControlsCollapsed(startCtx);
    await crumbsPage.expectNoStaticPivotLabel(startCtx);
    expect(
      await crumbsPage.goal(startCtx),
      `${startCtx}: Goal status must show the served goal ${servedCrumb.goal} rather than work out the formula goal ${CRUMBS_7.crumb.goal}`,
    ).toBe(servedCrumb.goal);
    expect(await crumbsPage.values(), `${startCtx}: Crumb array should show starting values ${fmt(CRUMBS_7.crumb.values)}`).toEqual([...CRUMBS_7.crumb.values]);
    expect(await crumbsPage.fixedIndices(), `${startCtx}: fixed slots ${fmt(CRUMBS_7.crumb.fixed)} should be disabled and all others enabled`).toEqual([...CRUMBS_7.crumb.fixed]);
    await crumbsPage.expectNoBestShown(`${startCtx} before any try`);
  });

  test('tapping two free values swaps them, and fixed values cannot be selected', async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();

    const startCtx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)}`;
    const goalCtx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.goal.values)}`;

    await crumbsPage.select(2);
    expect(await crumbsPage.selectedIndices(), `${startCtx}: selecting free slot 2 (value 6) should set aria-pressed="true" only on slot 2`).toEqual([2]);

    await crumbsPage.select(7);
    expect(await crumbsPage.values(), `${startCtx}: tapping free slots 2 and 7 should swap 6 and 5 to ${fmt(CRUMBS_12.goal.values)}`).toEqual([...CRUMBS_12.goal.values]);
    expect(await crumbsPage.selectedIndices(), `${goalCtx}: selection should clear after swapping slots 2 and 7`).toEqual([]);
    expect(await crumbsPage.fixedIndices(), `${CRUMBS_12.name}: fixed slots ${fmt(CRUMBS_12.crumb.fixed)} should be disabled`).toEqual([...CRUMBS_12.crumb.fixed]);

    await crumbsPage.trySelectFixed(1);
    expect(await crumbsPage.selectedIndices(), `${goalCtx}: clicking fixed slot 1 (value 1) must not select it`).toEqual([]);

    await crumbsPage.select(0);
    expect(await crumbsPage.values(), `${goalCtx}: clicking fixed slot 1 then free slot 0 must not swap them`).toEqual([...CRUMBS_12.goal.values]);
    expect(await crumbsPage.selectedIndices(), `${goalCtx}: clicking free slot 0 after fixed slot 1 should select slot 0`).toEqual([0]);

    await crumbsPage.trySelectFixed(1);
    expect(
      await crumbsPage.values(),
      `${goalCtx}: with free slot 0 (value 8) selected, clicking fixed slot 1 (value 1) must not move either value; expected ${fmt(CRUMBS_12.goal.values)}`,
    ).toEqual([...CRUMBS_12.goal.values]);
    expect(
      await crumbsPage.selectedIndices(),
      `${goalCtx}: targeting fixed slot 1 (value 1) while free slot 0 is selected must not select slot 1`,
    ).not.toContain(1);
  });

  test('free values can be swapped with the keyboard', async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();

    const startCtx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)}`;
    for (const clearKey of ['Escape', 'Space', 'Enter'] as const) {
      await crumbsPage.keyboardSelectByTab(0, startCtx, 'Space');
      expect(await crumbsPage.selectedIndices(), `${startCtx}: pressing Space on focused free slot 0 should select slot 0 (before clearing with ${clearKey})`).toEqual([0]);
      await crumbsPage.pressKey(clearKey);
      await crumbsPage.expectNoSelection(`${startCtx}: pressing ${clearKey} while slot 0 is selected`);
      expect(
        await crumbsPage.values(),
        `${startCtx}: clearing slot 0 selection with ${clearKey} must leave values unchanged at ${fmt(CRUMBS_12.start.values)}`,
      ).toEqual([...CRUMBS_12.start.values]);
    }

    await crumbsPage.keyboardSelectByTab(0, startCtx);
    expect(await crumbsPage.selectedIndices(), `${startCtx}: pressing Tab to free slot 0 and pressing Enter should select slot 0`).toEqual([0]);

    // Slot 1 is fixed (value 1), so ArrowRight skips slot 1 and swaps slot 0 (8) with slot 2 (6).
    const afterFirstRight = [6, 1, 8, 3, 2, 7, 4, 5];
    const firstRightCtx = `${CRUMBS_12.name} ${fmt(afterFirstRight)}`;
    await crumbsPage.pressKey('ArrowRight');
    expect(await crumbsPage.values(), `${startCtx}: ArrowRight from slot 0 should skip fixed slot 1 and swap with slot 2 to ${fmt(afterFirstRight)}`).toEqual(afterFirstRight);
    expect(await crumbsPage.selectedIndices(), `${firstRightCtx}: selection should follow the moved value to slot 2`).toEqual([2]);
    expect(await crumbsPage.focusedSlotIndex(), `${firstRightCtx}: focus should follow the moved value to slot 2`).toBe(2);

    const afterSecondRight = [6, 1, 3, 8, 2, 7, 4, 5];
    const secondRightCtx = `${CRUMBS_12.name} ${fmt(afterSecondRight)}`;
    await crumbsPage.pressKey('ArrowRight');
    expect(await crumbsPage.values(), `${firstRightCtx}: ArrowRight from slot 2 should swap with adjacent free slot 3 to ${fmt(afterSecondRight)}`).toEqual(afterSecondRight);
    expect(await crumbsPage.selectedIndices(), `${secondRightCtx}: selection should follow the moved value to slot 3`).toEqual([3]);
    expect(await crumbsPage.focusedSlotIndex(), `${secondRightCtx}: focus should follow the moved value to slot 3`).toBe(3);

    await crumbsPage.pressKey('ArrowLeft');
    expect(await crumbsPage.values(), `${secondRightCtx}: ArrowLeft from slot 3 should swap back with slot 2 to ${fmt(afterFirstRight)}`).toEqual(afterFirstRight);
    expect(await crumbsPage.selectedIndices(), `${firstRightCtx}: selection should follow the moved value back to slot 2`).toEqual([2]);
    expect(await crumbsPage.focusedSlotIndex(), `${firstRightCtx}: focus should follow the moved value back to slot 2`).toBe(2);

    // Slot 1 is fixed (value 1), so ArrowLeft from slot 2 skips slot 1 and swaps slot 2 (8) back with slot 0 (6).
    await crumbsPage.pressKey('ArrowLeft');
    expect(
      await crumbsPage.values(),
      `${firstRightCtx}: ArrowLeft from slot 2 should skip fixed slot 1 and swap with slot 0 to ${fmt(CRUMBS_12.start.values)}`,
    ).toEqual([...CRUMBS_12.start.values]);
    expect(await crumbsPage.selectedIndices(), `${startCtx}: selection should follow the moved value back to slot 0`).toEqual([0]);
    expect(await crumbsPage.focusedSlotIndex(), `${startCtx}: focus should follow the moved value back to slot 0`).toBe(0);

    // Clear selection, select slot 0 with Enter, Tab past fixed slot 1 to slot 2, and press Enter to swap.
    await crumbsPage.pressKey('Escape');
    await crumbsPage.keyboardSelectByTab(0, startCtx, 'Enter');
    await crumbsPage.pressKey('Tab');
    expect(
      await crumbsPage.focusedSlotIndex(),
      `${startCtx}: pressing Enter on slot 0 then Tab should move focus past fixed slot 1 to free slot 2`,
    ).toBe(2);
    await crumbsPage.pressKey('Enter');
    expect(
      await crumbsPage.values(),
      `${startCtx}: pressing Enter on slot 0, Tab, then Enter on slot 2 should swap 8 and 6 to ${fmt(afterFirstRight)}`,
    ).toEqual(afterFirstRight);
    await crumbsPage.expectNoSelection(`${startCtx}: pressing Enter on slot 0, Tab, then Enter on slot 2 (expected ${fmt(afterFirstRight)})`);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('Run scrolls the drawing and its playback controls into view on a phone', async ({ crumbsPage }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();

      const ctx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)} at 390x844 touch`;
      await crumbsPage.run();
      await crumbsPage.expectVisualiserInViewport(`${ctx} after tapping Run`);
      await expect
        .poll(() => crumbsPage.counter(ctx), {
          intervals: [50],
          message: `${ctx}: after tapping Run, the sort should animate and raise Comparisons counter above 0`,
        })
        .toBeGreaterThan(0);

      // Even on mobile where the Step card is visually hidden, assistive tech can still read the live comparison.
      await crumbsPage.transport.pause();
      await crumbsPage.transport.rewind();
      await crumbsPage.expectAccessibleStepComparison(ctx);
    });

    test('tapping About Structs CRUMBS on a phone opens its tooltip inside the viewport, and tapping again closes it', async ({
      crumbsPage,
    }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      const ctx = `/crumbs at ${PHONE_SIZE} touch serving ${CRUMBS_12.name}`;
      await crumbsPage.expectAboutTooltipClosed(`${ctx}, on load`);

      await crumbsPage.tapAbout(ctx);
      const openCtx = `${ctx}, after tapping "${ABOUT_NAME}" once`;
      await crumbsPage.expectAboutTooltipOpen(openCtx);
      await crumbsPage.expectOldAboutTextAbsent(openCtx);
      await expect(crumbsPage.aboutButton(), `${openCtx}: the button's accessible name should stay`).toHaveAccessibleName(ABOUT_NAME);
      const at = await crumbsPage.aboutTooltipPlacement(openCtx);
      expectTooltipPlacement(at, openCtx);
      await crumbsPage.expectNoHorizontalOverflow(openCtx);

      await crumbsPage.tapAbout(openCtx);
      await crumbsPage.expectAboutTooltipClosed(`${ctx}, after tapping "${ABOUT_NAME}" a second time`);
    });

    test('swapping works on a phone-sized screen', async ({ crumbsPage }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();

      const phoneStartCtx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)} at 390x844 touch`;
      await crumbsPage.expectAllSlotsInViewport(phoneStartCtx, CRUMBS_12.crumb.values.length);

      await crumbsPage.tapSwap(2, 7);
      expect(await crumbsPage.values(), `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)} at 390x844 touch: tapping free slots 2 and 7 should swap 6 and 5 to ${fmt(CRUMBS_12.goal.values)}`).toEqual([...CRUMBS_12.goal.values]);
      expect(await crumbsPage.fixedIndices(), `${CRUMBS_12.name} at 390x844 touch: fixed slots ${fmt(CRUMBS_12.crumb.fixed)} should remain disabled`).toEqual([...CRUMBS_12.crumb.fixed]);

      const goalCtx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.goal.values)} at 390x844 touch`;
      await crumbsPage.tryTapFixed(1);
      expect(
        await crumbsPage.selectedIndices(),
        `${goalCtx}: tapping fixed slot 1 (value 1) must not select it`,
      ).toEqual([]);

      await crumbsPage.tapSlot(0);
      expect(
        await crumbsPage.selectedIndices(),
        `${goalCtx}: tapping free slot 0 (value 8) should select slot 0`,
      ).toEqual([0]);

      await crumbsPage.tryTapFixed(1);
      expect(
        await crumbsPage.values(),
        `${goalCtx}: with free slot 0 (value 8) selected, tapping fixed slot 1 (value 1) must not move either value; expected ${fmt(CRUMBS_12.goal.values)}`,
      ).toEqual([...CRUMBS_12.goal.values]);
      expect(
        await crumbsPage.selectedIndices(),
        `${goalCtx}: targeting fixed slot 1 (value 1) while free slot 0 is selected must not select slot 1`,
      ).not.toContain(1);
    });
  });

  test('starting Run from the keyboard moves focus to Skip', async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();

    const ctx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)}`;
    await crumbsPage.focusButton('Run');
    await crumbsPage.pressKey('Enter');
    await crumbsPage.expectButtonFocused(
      'Skip',
      `${ctx}: after focusing Run and pressing Enter, focus must move to Skip (not drop to the page body or jump past Skip to the visualiser)`,
    );
    await crumbsPage.pressKey('Enter');
    await crumbsPage.expectProgressAtEnd(`${ctx}: pressing Enter on the focused Skip button`);
    expect(await crumbsPage.counter(ctx), `${ctx}: Enter on Skip should jump Comparisons counter to ${CRUMBS_12.start.count}`).toBe(CRUMBS_12.start.count);
  });
});
