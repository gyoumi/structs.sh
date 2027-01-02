import { type Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { HeaderVariantPicker } from '../support/header-picker';
import { PICKER_NAME, STRATEGIES, STRATEGY_NAMES, type Strategy } from '../support/hash-table-strategy';
import { heapLink } from '../support/heap-checks';
import { ORDER_NAMES, ORDER_PICKER_NAME } from '../support/heap-page';
import { watchPageErrors } from '../support/page-errors';
import type { TopicSlug } from '../support/topics';

/**
 * The page header with a variant picker in it, for both topics that have one: heaps ("Heap order", two radios) and hash
 * tables ("Collision strategy", four). The picker sits on the brand's row down to 1280 pixels wide, and below it from 1279
 * ("The header" in 11c, section 28 of docs/structs-compiler.md). It can be used by keyboard alone.
 */

const show = (value: unknown) => JSON.stringify(value);

const HASH_LINKS: Record<Strategy, string> = {
  linear: 's--12xx34--------------',
  quadratic: 'q0011--03xx--------33--',
  double: 'd--12--------06--------',
  chaining: 'c-1223---------',
};

interface Header {
  topic: TopicSlug;
  link: string;
  picker: string;
  options: string[];
  checked: string;
}

const HASH_TABLE_HEADERS = STRATEGIES.map((strategy): Header => ({
  topic: 'hash-tables',
  link: HASH_LINKS[strategy],
  picker: PICKER_NAME,
  options: STRATEGIES.map((s) => STRATEGY_NAMES[s]),
  checked: STRATEGY_NAMES[strategy],
}));

const HEAP_HEADERS = (['max', 'min'] as const).map((order): Header => ({
  topic: 'heaps',
  link: heapLink(order, order === 'max' ? [30, 20, 10] : [10, 20, 30]),
  picker: ORDER_PICKER_NAME,
  options: [ORDER_NAMES.max, ORDER_NAMES.min],
  checked: ORDER_NAMES[order],
}));

/** Either side of the width the picker moves at, the width it moved at before, a tablet's and a phone's. */
const SIZES = [
  { width: 1440, height: 900, row: 'inline' },
  { width: 1280, height: 900, row: 'inline' },
  { width: 1279, height: 900, row: 'below' },
  { width: 1121, height: 900, row: 'below' },
  { width: 600, height: 900, row: 'below' },
  { width: 390, height: 844, row: 'below' },
] as const;

const pickerOf = (page: Page, { picker, options }: Header) => new HeaderVariantPicker(page, picker, options);

/** Checks nothing in the header sticks out, overlaps or is cut off, and Tab goes through it row by row. */
const expectHeaderFits = async (picker: HeaderVariantPicker, { checked }: Header, ctx: string) => {
  const layout = await picker.layout(ctx);
  const past = `header elements past the ${layout.viewportWidth}px viewport: ${show(layout.overflowing)}; layout reported ${show(layout)}`;
  expect.soft(layout.headerOverflowPx, `${ctx}: how far the page header (brand, Data structures navigation, picker, buttons) sticks out sideways; ${past}`).toBeLessThanOrEqual(0);
  expect.soft(layout.pageOverflowPx, `${ctx}: how far the page scrolls sideways; ${past}`).toBeLessThanOrEqual(0);
  expect.soft(layout.pickerRight, `${ctx}: the picker's right edge should be inside the ${layout.viewportWidth}px viewport; ${past}`).toBeLessThanOrEqual(layout.viewportWidth);
  expect.soft(layout.pickerOverflowPx, `${ctx}: how far the picker's radios (the checked ${checked} radio shifts when checked) stick out of the picker's own box (scrollWidth - clientWidth); ${past}`).toBeLessThanOrEqual(0);
  const crowding = await picker.crowding(ctx);
  const drawn = `header controls ${show(crowding.controls)}`;
  expect.soft(crowding.overlaps, `${ctx}: header controls that overlap each other; ${drawn}`).toEqual([]);
  expect.soft(crowding.clipped, `${ctx}: header controls cut off by the viewport or a clipping header element; ${drawn}`).toEqual([]);
  expect.soft(crowding.headerOverflowPx, `${ctx}: the header's content width past its own width (scrollWidth - clientWidth); ${drawn}`).toBeLessThanOrEqual(0);
  const tabs = await picker.tabOrder(ctx);
  const pressed = `Tab from "structs.sh home" focused ${show(tabs.labels)}`;
  expect.soft(tabs.problems, `${ctx}: pressing Tab through the header should never move focus up to a row drawn above the control it left; ${pressed}`).toEqual([]);
  expect.soft(tabs.labels, `${ctx}: pressing Tab through the header should reach the checked "${checked}" radio; ${pressed}`).toContain(checked);
};

for (const header of [...HEAP_HEADERS, ...HASH_TABLE_HEADERS]) {
  const { topic, link, checked } = header;
  const name = `"${header.picker}" picker`;

  test(`the header fits with ${checked} checked in the ${name}, from 1440 down to 390 pixels wide, keeping focus as the picker moves`, async ({ page, visualiser }) => {
    const picker = pickerOf(page, header);
    const opened = `/visualiser/${topic}/${link} (${checked} checked in the ${name}) opened once at 1440x900`;
    const resize = async ({ width, height, row }: (typeof SIZES)[number]) => {
      const ctx = `${opened}, then resized to ${width}x${height} without reloading`;
      await page.setViewportSize({ width, height });
      await picker.waitForRow(row, ctx);
      return ctx;
    };
    await page.setViewportSize({ width: SIZES[0].width, height: SIZES[0].height });
    await visualiser.open(topic, link);
    expect(await picker.pickedOption(opened), `${opened}: the link should check ${checked} in the ${name}`).toBe(checked);
    await expectHeaderFits(picker, header, opened);
    for (const [index, size] of SIZES.slice(1).entries()) {
      const from = SIZES[index].width;
      await picker.tabToCheckedOption(`${opened}, at ${from}px`);
      const ctx = await resize(size);
      expect.soft(await picker.focusedControl(), `${ctx}: with the checked "${checked}" radio focused by Tab at ${from}px, focus should stay on it (null: focus left the header, dropped to <body>)`).toBe(checked);
      await expectHeaderFits(picker, header, ctx);
    }
    await picker.tabToCheckedOption(`${opened}, at 390px`);
    const back = await resize(SIZES[0]);
    expect.soft(await picker.focusedControl(), `${back} from 390px: focus should stay on the checked "${checked}" radio as the picker goes back beside the brand`).toBe(checked);
  });
}

for (const header of [HEAP_HEADERS[0], HASH_TABLE_HEADERS[0]]) {
  const { topic, link, options, checked } = header;

  test(`the "${header.picker}" picker works by keyboard: Tab reaches the checked radio, and the arrow keys pick the next and the previous, round the ends`, async ({ page, visualiser }) => {
    const loggedErrors = watchPageErrors(page);
    const picker = pickerOf(page, header);
    const ctx = `/visualiser/${topic}/${link}, Tab to ${checked}`;
    await visualiser.open(topic, link);
    await picker.tabToCheckedOption(ctx);
    expect(await picker.focusedControl(), `${ctx}: the focused control`).toBe(checked);
    for (const next of [...options.slice(1), options[0]]) await picker.moveByKey('ArrowRight', next, ctx);
    for (const previous of [...options.slice(1), options[0]].reverse().slice(1)) await picker.moveByKey('ArrowLeft', previous, `${ctx}, right through every option`);
    expect(loggedErrors(), `${ctx}, then the arrow keys through every option and back: console errors and uncaught page errors`).toEqual([]);
  });
}
