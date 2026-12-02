import { expect, type Locator, type Page } from '@playwright/test';
import { topicLabels } from './topics';
import { TransportControls } from './transport-controls';

export type HeapOrder = 'max' | 'min';

/** What the code panel's narration shows: the title naming the operation, and any text under it. */
export interface Narration {
  title: string;
  body: string;
}

/** The heap as drawn: the tree, the array of bars under it, and which keys are lit in each. */
export interface HeapDrawing {
  /** The tree's keys read level by level from the root, left to right: the array order of a complete tree. */
  tree: number[];
  /** Where the tree isn't drawn as a complete binary tree with each node under its own parent, one sentence each. */
  treeProblems: string[];
  /** How many edges between tree nodes are visible. */
  edges: number;
  /** The keys written on the bars under the tree, left to right. */
  array: number[];
  /** The index numbers written under the bars, left to right. */
  indexLabels: string[];
  /** Each key lit (highlighted) in the tree, with its circle's fill colour. */
  treeLit: Record<string, string>;
  /** Each key lit (highlighted) in the array, with its bar's fill colour. */
  arrayLit: Record<string, string>;
}

/** What the heap page shows at one moment. */
export interface HeapState extends HeapDrawing {
  /** The C line marked current in the code panel, trimmed, or null when none is. */
  codeLine: string | null;
  /** The current line's number (1-based) in the code panel's listing, or null when none is current. */
  codeLineNumber: number | null;
  /** How many lines the code panel lists. */
  codeLineCount: number;
  narration: Narration;
}

/** How the page header fits the viewport, from `HeapPage.headerLayout`. */
export interface HeaderLayout {
  headerOverflowPx: number;
  pageOverflowPx: number;
  pickerRight: number;
  viewportWidth: number;
  overflowing: string[];
  /** How far the picker's content (its radios, a checked one included) sticks out of the picker's own box. */
  pickerOverflowPx: number;
}

/** Where real Tab presses from the brand link go in the page header, from `HeapPage.headerTabOrder`. */
export interface HeaderTabOrder {
  /** The label of each header control Tab focused, in order, starting with the brand link. */
  labels: string[];
  /** Each Tab press that moved focus up to a control drawn on a row above the one it left, one sentence each. */
  problems: string[];
}

/** The focused header control's label and how high it's drawn. */
type FocusedControl = { label: string; top: number; bottom: number };

const BRAND_NAME = 'structs.sh home';
const MAX_HEADER_TABS = 25;

/** The names the header's variant picker uses for each order. */
export const ORDER_NAMES: Record<HeapOrder, string> = { max: 'Max-heap', min: 'Min-heap' };

/** The accessible name of the header's variant picker on /visualiser/heaps. */
export const ORDER_PICKER_NAME = 'Heap order';

const heapLabels = topicLabels.heaps ?? {};

/**
 * Drives /visualiser/heaps (docs/heap.md, checkpoint 3) and reads what it shows. Only this file knows the
 * heap's markup.
 *
 * The drawing (checkpoint 2, `heapScene.ts`) is read from #visualiser-canvas:
 * - The tree: every visible number outside `[data-heap-bars]`, each in a circle. Its keys are read level by
 *   level (by height on screen), left to right, which is the array order of a complete binary tree.
 *   A node is lit when its circle's fill and stroke are the same colour (BST's `highlightNode`).
 * - The edges: visible `<line>`s inside `[data-heap-edges]`.
 * - The array: inside `[data-heap-bars]`, the upper row of numbers is the keys on sorting's bars, and the
 *   lower row is the index under each bar. A bar is lit when its fill isn't the ink colour the index
 *   numbers are written in (sorting's `highlightItem`).
 *
 * The header's **variant picker** (docs/heap.md, "Shared variant picker"), the contract 3b builds to:
 * - It sits in the visualiser's page header (the `<header>` landmark, role `banner`, beside the
 *   "Data structures" navigation).
 * - It's a radio group (`role="radiogroup"`, like the Operations list) whose accessible name is the topic's
 *   variant label: `Heap order` for heaps. A generic picker takes the label and the options from the topic's
 *   declared variants, so hash table v2 can declare, say, `Collision strategy` with its four strategies.
 * - Its options are radios named exactly `Max-heap` and `Min-heap`. The current order's radio is checked
 *   (`aria-checked="true"`), including when the order came from a share link.
 * - Choosing the other radio starts the animated rebuild at once (no Run button), as an operation: the code
 *   panel's title reads `Switch to min-heap` or `Switch to max-heap`, and the playback controls drive it.
 * - Topics that declare no variants show no picker: their header holds no radio group or combobox.
 */
export class HeapPage {
  readonly transport: TransportControls;

  constructor(readonly page: Page) {
    this.transport = new TransportControls(page);
  }

  // ---------------------------------------------------------------- drawing

  async drawing(): Promise<HeapDrawing> {
    const canvas = this.page.locator('#visualiser-canvas');
    const empty: HeapDrawing = { tree: [], treeProblems: [], edges: 0, array: [], indexLabels: [], treeLit: {}, arrayLit: {} };
    if ((await canvas.count()) === 0) return empty;
    return canvas.evaluate((svg): HeapDrawing => {
      const shown = (el: Element) => {
        for (let node: Element | null = el; node; node = node.parentElement) {
          const style = getComputedStyle(node);
          if (Number(style.opacity) < 0.5 || style.visibility === 'hidden' || style.display === 'none') return false;
          if (node === svg) break;
        }
        const box = el.getBoundingClientRect();
        return box.width > 0 || box.height > 0;
      };
      const centre = (el: Element) => {
        const box = el.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const nearest = <T extends Element>(items: T[], at: { x: number; y: number }, horizontalOnly = false) =>
        items.reduce<{ item: T | null; d: number }>(
          (best, item) => {
            const c = centre(item);
            const d = horizontalOnly ? Math.abs(c.x - at.x) : Math.hypot(c.x - at.x, c.y - at.y);
            return d < best.d ? { item, d } : best;
          },
          { item: null, d: Infinity },
        ).item;
      const rows = <T extends { y: number }>(items: T[], tolerance: number): T[][] => {
        const sorted = [...items].sort((a, b) => a.y - b.y);
        const grouped: T[][] = [];
        for (const item of sorted) {
          const row = grouped[grouped.length - 1];
          if (row && Math.abs(row[0].y - item.y) <= tolerance) row.push(item);
          else grouped.push([item]);
        }
        return grouped;
      };

      const barsGroup = svg.querySelector('[data-heap-bars]');
      const edgesGroup = svg.querySelector('[data-heap-edges]');
      const numbers = Array.from(svg.querySelectorAll('text')).filter(
        (text) => /^\d+$/.test((text.textContent ?? '').trim()) && shown(text),
      );
      const circles = Array.from(svg.querySelectorAll('circle')).filter(shown);

      // The tree.
      const nodes = numbers
        .filter((text) => !barsGroup?.contains(text))
        .map((text) => {
          const at = centre(text);
          const circle = nearest(circles, at);
          const style = circle ? getComputedStyle(circle) : null;
          return { key: Number((text.textContent ?? '').trim()), ...at, fill: style?.fill ?? '', stroke: style?.stroke ?? '' };
        });
      const levels = rows(nodes, 5).map((level) => level.sort((a, b) => a.x - b.x));
      const ordered = levels.flat();
      const treeProblems: string[] = [];
      levels.forEach((level, depth) => {
        const room = 2 ** depth;
        if (level.length > room) treeProblems.push(`level ${depth} holds ${level.length} nodes (${level.map((n) => n.key).join(', ')}), more than ${room}`);
        if (depth < levels.length - 1 && level.length < room)
          treeProblems.push(`level ${depth} holds ${level.length} nodes (${level.map((n) => n.key).join(', ')}) but isn't the last level, so it should be full (${room})`);
      });
      ordered.forEach((node, i) => {
        if (i === 0) return;
        const depth = Math.floor(Math.log2(i + 1));
        const parentIndex = Math.floor((i - 1) / 2);
        const parent = ordered[parentIndex];
        const above = levels[depth - 1] ?? [];
        const closest = above.reduce((best, n) => (Math.abs(n.x - node.x) < Math.abs(best.x - node.x) ? n : best), above[0]);
        if (closest && closest !== parent)
          treeProblems.push(`${node.key} (index ${i}) sits under ${closest.key}, not under its parent ${parent?.key} (index ${parentIndex})`);
        const left = i % 2 === 1;
        if (parent && (left ? node.x >= parent.x : node.x <= parent.x))
          treeProblems.push(`${node.key} (index ${i}) should be the ${left ? 'left' : 'right'} child of ${parent.key} (index ${parentIndex}), drawn ${left ? 'left' : 'right'} of it`);
      });

      // The array: the upper row of numbers is the keys, the lower row the indices.
      const barNumbers = numbers
        .filter((text) => barsGroup?.contains(text))
        .map((text) => ({ text, ...centre(text) }));
      const [valueRow = [], labelRow = []] = rows(barNumbers, 4).map((row) => row.sort((a, b) => a.x - b.x));
      const ink = labelRow[0] ? getComputedStyle(labelRow[0].text).fill : '';
      const rects = barsGroup ? Array.from(barsGroup.querySelectorAll('rect')).filter(shown) : [];
      const array = valueRow.map((value) => {
        const rect = nearest(rects, value, true);
        return { key: Number((value.text.textContent ?? '').trim()), fill: rect ? getComputedStyle(rect).fill : '' };
      });

      const lines = edgesGroup ? Array.from(edgesGroup.querySelectorAll('line')).filter(shown) : [];
      return {
        tree: ordered.map((n) => n.key),
        treeProblems,
        edges: lines.length,
        array: array.map((bar) => bar.key),
        indexLabels: labelRow.map((label) => (label.text.textContent ?? '').trim()),
        treeLit: Object.fromEntries(ordered.filter((n) => n.fill !== '' && n.fill === n.stroke).map((n) => [String(n.key), n.fill])),
        arrayLit: Object.fromEntries(array.filter((bar) => ink !== '' && bar.fill !== '' && bar.fill !== ink).map((bar) => [String(bar.key), bar.fill])),
      };
    });
  }

  // ------------------------------------------------------------- code panel

  /** The code panel's narration: its title, and the text under it ('' for none). Both '' when idle. */
  async narration(): Promise<Narration> {
    const paragraphs = this.page.locator('aside[aria-labelledby="code-title"] [aria-live] p');
    const texts = (await paragraphs.allTextContents()).map((text) => text.replace(/\s+/g, ' ').trim());
    return { title: texts[0] ?? '', body: texts.slice(1).join(' ').trim() };
  }

  private get codeList(): Locator {
    return this.page.getByRole('list', { name: 'Code for this operation' });
  }

  /** The current C line (aria-current="step"), its number in the listing, and how many lines are listed. */
  async code(): Promise<{ line: string | null; number: number | null; count: number }> {
    if ((await this.codeList.count()) === 0) return { line: null, number: null, count: 0 };
    return this.codeList.first().evaluate((list) => {
      const items = Array.from(list.querySelectorAll('li'));
      const at = items.findIndex((item) => item.getAttribute('aria-current') === 'step');
      const text = at === -1 ? null : (items[at].querySelector('code')?.textContent ?? items[at].textContent ?? '');
      return { line: text === null ? null : text.replace(/\s+/g, ' ').trim(), number: at === -1 ? null : at + 1, count: items.length };
    });
  }

  async state(): Promise<HeapState> {
    const drawing = await this.drawing();
    const code = await this.code();
    return { ...drawing, codeLine: code.line, codeLineNumber: code.number, codeLineCount: code.count, narration: await this.narration() };
  }

  /** Waits for the heap's drawing to be on the page and for it, the code panel and playback to stop changing. */
  async settled(context: string): Promise<HeapState> {
    await expect(
      this.page.locator('#visualiser-canvas [data-heap-bars]'),
      `${context}: the heap drawing (its [data-heap-bars] group in #visualiser-canvas, drawn by heapScene's drawHeap) should be on the page (page at ${this.page.url()})`,
    ).toBeAttached();
    let previous = '';
    let state: HeapState | undefined;
    await expect
      .poll(
        async () => {
          state = await this.state();
          const now = JSON.stringify({ state, progress: await this.transport.progress(context) });
          const still = now === previous;
          previous = now;
          return still;
        },
        { intervals: [250], message: `${context}: the heap drawing, code panel and Animation progress should stop changing` },
      )
      .toBe(true);
    return state!;
  }

  // ---------------------------------------------------------------- stepping

  /** Presses Next step, waits for that step to finish, and returns what the page shows. */
  async nextStep(context: string): Promise<HeapState> {
    await this.pressAndSettle(() => this.transport.stepForward(), 'Next step', context);
    return this.settled(`${context}, after Next step`);
  }

  /** Presses Previous step, waits for the drawing to settle, and returns what the page shows. */
  async previousStep(context: string): Promise<HeapState> {
    await this.pressAndSettle(() => this.transport.stepBack(), 'Previous step', context);
    return this.settled(`${context}, after Previous step`);
  }

  private async pressAndSettle(press: () => Promise<void>, name: string, context: string): Promise<void> {
    const before = await this.transport.progress(context);
    await press();
    await expect
      .poll(() => this.transport.progress(context), { message: `${context}: ${name} from progress ${before} should move Animation progress` })
      .not.toBe(before);
  }

  /**
   * From a run already started, goes Back to the start and presses Next step until the end, waiting for each
   * step to finish, and returns what the page showed after each step.
   */
  async stepThrough(context: string): Promise<HeapState[]> {
    await this.transport.rewind();
    const steps: HeapState[] = [];
    while ((await this.transport.roundedProgress(context)) < 100) {
      if (steps.length > 120) throw new Error(`${context}: more than 120 Next step presses without reaching the end`);
      steps.push(await this.nextStep(`${context}, Next step ${steps.length + 1} from Back to the start`));
    }
    return steps;
  }

  // -------------------------------------------------------------- operations

  /** Chooses `command` (insert or pop) in Operations and checks its Run button is enabled, without pressing it. */
  async expectRunEnabled(command: 'insert' | 'pop', context: string): Promise<void> {
    const label = heapLabels[command] ?? command;
    const operations = this.page.getByRole('region', { name: 'Operations' });
    await operations.getByRole('radio', { name: label, exact: true }).click();
    await expect(
      operations.getByRole('button', { name: `Run ${label.toLowerCase()}` }),
      `${context}: after choosing ${label} in Operations, its "Run ${label.toLowerCase()}" button should be enabled (a full or empty heap disables nothing)`,
    ).toBeEnabled();
  }

  // ---------------------------------------------------------- variant picker

  private get header(): Locator {
    return this.page.getByRole('banner');
  }

  private get orderPicker(): Locator {
    return this.header.getByRole('radiogroup', { name: ORDER_PICKER_NAME, exact: true });
  }

  private async expectOrderPicker(context: string): Promise<void> {
    await expect(
      this.orderPicker,
      `${context}: the page header (the <header> landmark) should show the shared variant picker: a radio group named "${ORDER_PICKER_NAME}" with the radios "${ORDER_NAMES.max}" and "${ORDER_NAMES.min}". Header pickers found: ${JSON.stringify(await this.headerPickers())}`,
    ).toBeVisible();
  }

  /** The names of the variant picker's options, in page order. */
  async orderOptions(context: string): Promise<string[]> {
    await this.expectOrderPicker(context);
    return (await this.orderPicker.getByRole('radio').evaluateAll((radios) =>
      radios.map((radio) => (radio.getAttribute('aria-label') ?? radio.textContent ?? '').replace(/\s+/g, ' ').trim()),
    ));
  }

  /** The order whose radio is checked in the variant picker, or null when none is. */
  async pickedOrder(context: string): Promise<HeapOrder | null> {
    await this.expectOrderPicker(context);
    for (const order of ['max', 'min'] as const) {
      const radio = this.orderPicker.getByRole('radio', { name: ORDER_NAMES[order], exact: true });
      if ((await radio.count()) > 0 && (await radio.isChecked())) return order;
    }
    return null;
  }

  /** Chooses `order` in the header's variant picker, which starts the rebuild. */
  async chooseOrder(order: HeapOrder, context: string): Promise<void> {
    await this.expectOrderPicker(context);
    const radio = this.orderPicker.getByRole('radio', { name: ORDER_NAMES[order], exact: true });
    await expect(radio, `${context}: the "${ORDER_PICKER_NAME}" picker should offer a radio named "${ORDER_NAMES[order]}"`).toBeVisible();
    await radio.click();
  }

  /**
   * How far the page header and the page stick out sideways once the variant picker shows, in whole pixels
   * (0 or less when nothing does), the picker's right edge, the viewport's width, and the outermost visible,
   * unclipped header elements whose right edge passes the viewport, as `tag.class "text" right=…`. Also how
   * far the picker's radios stick out of the picker.
   */
  async headerLayout(context: string): Promise<HeaderLayout> {
    await this.expectOrderPicker(context);
    for (const order of ['max', 'min'] as const) {
      await expect(
        this.orderPicker.getByRole('radio', { name: ORDER_NAMES[order], exact: true }),
        `${context}: the "${ORDER_PICKER_NAME}" picker's "${ORDER_NAMES[order]}" radio should be visible`,
      ).toBeVisible();
    }
    const picker = await this.orderPicker.elementHandle();
    return this.header.evaluate((header, pickerEl): HeaderLayout => {
      const viewportWidth = window.innerWidth;
      const right = header.getBoundingClientRect().right;
      const page = document.documentElement;
      const past = (el: Element) => el.getBoundingClientRect().right > viewportWidth + 0.5;
      const clipped = (el: Element) => {
        for (let up = el.parentElement; up && up !== header; up = up.parentElement) {
          if (getComputedStyle(up).overflowX !== 'visible' && !past(up)) return true;
        }
        return false;
      };
      const overflowing = Array.from(header.querySelectorAll<HTMLElement>('*'))
        .filter((el) => el instanceof HTMLElement && past(el) && el.checkVisibility() && !clipped(el))
        .filter((el, _, all) => !all.includes(el.parentElement as HTMLElement))
        .map((el) => {
          const text = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
          return `${el.tagName.toLowerCase()}${el.classList[0] ? `.${el.classList[0]}` : ''} "${text}" right=${Math.round(el.getBoundingClientRect().right)}`;
        });
      return {
        headerOverflowPx: Math.ceil(Math.max(header.scrollWidth - header.clientWidth, right - viewportWidth)),
        pageOverflowPx: page.scrollWidth - page.clientWidth,
        pickerRight: pickerEl ? pickerEl.getBoundingClientRect().right : Infinity,
        viewportWidth,
        overflowing,
        pickerOverflowPx: pickerEl ? Math.ceil(pickerEl.scrollWidth - pickerEl.clientWidth) : Infinity,
      };
    }, picker);
  }

  // ---------------------------------------------------------- header keyboard

  private get brand(): Locator {
    return this.header.getByRole('link', { name: BRAND_NAME, exact: true });
  }

  /** The focused element's label and box when it's inside the page header, or null when focus is outside it. */
  private async focusedControl(): Promise<FocusedControl | null> {
    return this.header.evaluate((header): FocusedControl | null => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !header.contains(active)) return null;
      const box = active.getBoundingClientRect();
      const label = active.getAttribute('aria-label') ?? active.textContent ?? '';
      return { label: label.replace(/\s+/g, ' ').trim(), top: box.top, bottom: box.bottom };
    });
  }

  /** The label of the focused header control, or null when focus is outside the header (dropped to <body>, say). */
  async focusedHeaderControl(): Promise<string | null> {
    return (await this.focusedControl())?.label ?? null;
  }

  private async focusBrand(context: string): Promise<FocusedControl> {
    await expect(this.brand, `${context}: the page header should show the "${BRAND_NAME}" link`).toBeVisible();
    await this.brand.focus();
    const focused = await this.focusedControl();
    if (!focused) throw new Error(`${context}: focusing the "${BRAND_NAME}" link should put focus inside the page header, but it's outside`);
    return focused;
  }

  /**
   * Focuses the "structs.sh home" link and presses Tab (at most 25 times) until focus leaves the page header,
   * recording each control focused and each press that moved focus up to a row drawn above the one it left.
   */
  async headerTabOrder(context: string): Promise<HeaderTabOrder> {
    let prev = await this.focusBrand(context);
    const labels = [prev.label];
    const problems: string[] = [];
    for (let presses = 1; presses <= MAX_HEADER_TABS; presses++) {
      await this.page.keyboard.press('Tab');
      const next = await this.focusedControl();
      if (!next) return { labels, problems };
      labels.push(next.label);
      if (next.bottom <= prev.top + 2)
        problems.push(
          `Tab from "${prev.label}" (top=${Math.round(prev.top)}px) moved up to "${next.label}" (top=${Math.round(next.top)}px, bottom=${Math.round(next.bottom)}px), a row above it`,
        );
      prev = next;
    }
    problems.push(`after ${MAX_HEADER_TABS} Tab presses from "${BRAND_NAME}" focus was still inside the page header (on "${prev.label}")`);
    return { labels, problems };
  }

  /** Focuses the "structs.sh home" link and presses Tab until the checked radio in the "Heap order" picker has focus. */
  async tabToCheckedOrder(context: string): Promise<void> {
    await this.expectOrderPicker(context);
    const labels = [(await this.focusBrand(context)).label];
    const onChecked = () =>
      this.orderPicker.evaluate((group) => {
        const active = document.activeElement;
        return !!active && group.contains(active) && (active.getAttribute('aria-checked') === 'true' || (active as HTMLInputElement).checked === true);
      });
    for (let presses = 1; presses <= MAX_HEADER_TABS; presses++) {
      await this.page.keyboard.press('Tab');
      if (await onChecked()) return;
      const focused = await this.focusedHeaderControl();
      if (focused === null)
        throw new Error(`${context}: Tab from "${BRAND_NAME}" left the page header without reaching the checked radio in "${ORDER_PICKER_NAME}"; it focused ${JSON.stringify(labels)}`);
      labels.push(focused);
    }
    throw new Error(`${context}: ${MAX_HEADER_TABS} Tab presses from "${BRAND_NAME}" never reached the checked radio in "${ORDER_PICKER_NAME}"; they focused ${JSON.stringify(labels)}`);
  }

  /**
   * After a resize, waits for the "Heap order" picker to sit on the brand link's row (`inline`: its top above the
   * brand's bottom - 2px) or on a row below it (`below`: its top at or under the brand's bottom - 2px).
   */
  async waitForPickerRow(position: 'inline' | 'below', context: string): Promise<void> {
    await this.expectOrderPicker(context);
    const where = position === 'below' ? `on a row below the "${BRAND_NAME}" link` : `on the "${BRAND_NAME}" link's row`;
    const row = async () => {
      const [picker, brand] = [await this.orderPicker.boundingBox(), await this.brand.boundingBox()];
      if (!picker || !brand) return { row: 'not drawn', pickerTop: picker?.y ?? null, brandBottom: brand ? brand.y + brand.height : null };
      const brandBottom = brand.y + brand.height;
      return { row: picker.y >= brandBottom - 2 ? 'below' : 'inline', pickerTop: Math.round(picker.y), brandBottom: Math.round(brandBottom) };
    };
    await expect.poll(row, { message: `${context}: the "${ORDER_PICKER_NAME}" picker should sit ${where}` }).toMatchObject({ row: position });
  }

  /** Each radio group or combobox in the page header, as `role "name"`: the variant pickers it shows. */
  async headerPickers(): Promise<string[]> {
    const found: string[] = [];
    for (const role of ['radiogroup', 'combobox'] as const) {
      for (const picker of await this.header.getByRole(role).all()) {
        const snapshot = await picker.ariaSnapshot();
        found.push(`${role} ${snapshot.match(/"([^"]*)"/)?.[0] ?? '(unnamed)'}`);
      }
    }
    return found;
  }
}
