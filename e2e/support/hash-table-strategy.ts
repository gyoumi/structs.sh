import { expect, type Page } from '@playwright/test';
import { HeaderVariantPicker, type HeaderPickerLayout, type HeaderTabOrder } from './header-picker';
import { describeChains, markerUnder, type ChainedTableSnapshot, type HashTableChainingPage } from './hash-table-chaining-page';
import { describeSlots, type DrawnSlot, type HashTablePage, type HashTableState } from './hash-table-page';

/** The hash table's four collision strategies (docs/hash-table-v2.md), named by their share-link prefix's meaning. */
export type Strategy = 'linear' | 'quadratic' | 'double' | 'chaining';

/** The radios of the header's "Collision strategy" picker, in the order the plan lists them (step 3b). */
export const STRATEGY_NAMES: Record<Strategy, string> = {
  linear: 'Linear probing',
  quadratic: 'Quadratic probing',
  double: 'Double hashing',
  chaining: 'Separate chaining',
};

export const STRATEGIES: readonly Strategy[] = ['linear', 'quadratic', 'double', 'chaining'];

const PICKER_NAME = 'Collision strategy';

/**
 * The header's "Collision strategy" picker on /visualiser/hash-tables (docs/hash-table-v2.md, step 3b), read and
 * driven through the shared `HeaderVariantPicker` (header-picker.ts), which is the only code that knows its markup.
 */
export class HashTableStrategyPicker {
  private readonly picker: HeaderVariantPicker;

  constructor(readonly page: Page) {
    this.picker = new HeaderVariantPicker(page, PICKER_NAME, STRATEGIES.map((strategy) => STRATEGY_NAMES[strategy]));
  }

  /** The names of the picker's radios, in page order. */
  async options(context: string): Promise<string[]> {
    return this.picker.options(context);
  }

  /** The strategy whose radio is checked, or null when none is. */
  async picked(context: string): Promise<Strategy | null> {
    const name = await this.picker.pickedOption(context);
    return STRATEGIES.find((strategy) => STRATEGY_NAMES[strategy] === name) ?? null;
  }

  /** Chooses `strategy` in the picker, which starts the switch. */
  async choose(strategy: Strategy, context: string): Promise<void> {
    await this.picker.chooseOption(STRATEGY_NAMES[strategy], context);
  }

  /** Each radio group or combobox in the page header, as `role "name"`: the variant pickers it shows. */
  async headerPickers(): Promise<string[]> {
    return this.picker.pickers();
  }

  /** How the page header fits the viewport with the picker showing (see `HeaderVariantPicker.layout`). */
  async headerLayout(context: string): Promise<HeaderPickerLayout> {
    return this.picker.layout(context);
  }

  /** Where Tab presses from the "structs.sh home" link go in the page header (see `HeaderVariantPicker.tabOrder`). */
  async headerTabOrder(context: string): Promise<HeaderTabOrder> {
    return this.picker.tabOrder(context);
  }

  /** Focuses the "structs.sh home" link and presses Tab until the picker's checked radio has focus. */
  async tabToChecked(context: string): Promise<void> {
    await this.picker.tabToCheckedOption(context);
  }

  /** The label of the focused header control, or null when focus is outside the header (dropped to <body>, say). */
  async focusedHeaderControl(): Promise<string | null> {
    return this.picker.focusedControl();
  }

  /** After a resize, waits for the picker to sit on the brand link's row (`inline`) or on a row below it (`below`). */
  async waitForRow(position: 'inline' | 'below', context: string): Promise<void> {
    await this.picker.waitForRow(position, context);
  }

  /**
   * Whether the page header's controls fit, once the header stops changing (the structure nav measures its links
   * after fonts load): see `HeaderCrowding`. Waits for the "Collision strategy" picker to show all four radios first.
   */
  async headerCrowding(context: string): Promise<HeaderCrowding> {
    expect(await this.options(context), `${context}: the "Collision strategy" picker's radios`).toEqual(STRATEGIES.map((s) => STRATEGY_NAMES[s]));
    let previous = '';
    let reading: HeaderCrowding | undefined;
    await expect
      .poll(
        async () => {
          reading = await readHeaderCrowding(this.page);
          const now = JSON.stringify(reading);
          const still = now === previous;
          previous = now;
          return still;
        },
        { intervals: [250], message: `${context}: the page header's controls should stop moving` },
      )
      .toBe(true);
    return reading!;
  }
}

/**
 * The page header's visible controls and how they fit: the brand link, the "Data structures" nav's links and its
 * More button, each "Collision strategy" radio, Debugger, Crumbs, the shortcuts button and the theme toggle.
 */
export interface HeaderCrowding {
  /** Each control as `"label" [left,top → right,bottom]`, in page order, for failure messages. */
  controls: string[];
  /** One line per pair of controls whose boxes overlap. */
  overlaps: string[];
  /** One line per control cut off by the viewport's sides or by a header element that clips its content. */
  clipped: string[];
  /** The header's scrollWidth less its clientWidth: more than 0 when its content is wider than it is. */
  headerOverflowPx: number;
}

const readHeaderCrowding = (page: Page): Promise<HeaderCrowding> =>
  page.getByRole('banner').evaluate((header): HeaderCrowding => {
    const round = (n: number) => Math.round(n * 10) / 10;
    const label = (el: Element) => (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const hiddenUp = (el: Element) => {
      for (let node: Element | null = el; node && node !== header; node = node.parentElement) {
        if (node.getAttribute('aria-hidden') === 'true') return true;
      }
      return false;
    };
    const candidates = Array.from(header.querySelectorAll('a[href], button, [role="radio"]')).filter(
      (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !hiddenUp(el),
    );
    const controls = candidates
      .filter((el) => !candidates.some((other) => other !== el && other.contains(el)))
      .map((el) => ({ el, name: label(el), box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && box.height > 0);
    const at = (box: DOMRect) => `[${round(box.left)},${round(box.top)} → ${round(box.right)},${round(box.bottom)}]`;
    const overlaps: string[] = [];
    controls.forEach((a, i) =>
      controls.slice(i + 1).forEach((b) => {
        const width = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const height = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (width > 0.5 && height > 0.5) {
          overlaps.push(`"${a.name}" ${at(a.box)} overlaps "${b.name}" ${at(b.box)} by ${round(width)}x${round(height)}px`);
        }
      }),
    );
    const viewportWidth = window.innerWidth;
    const clipped = controls.flatMap(({ el, name, box }) => {
      if (box.left < -0.5 || box.right > viewportWidth + 0.5) return [`"${name}" ${at(box)} is outside the ${viewportWidth}px viewport`];
      for (let up = el.parentElement; up && up !== header.parentElement; up = up.parentElement) {
        const style = getComputedStyle(up);
        if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
        const clip = up.getBoundingClientRect();
        if (box.left < clip.left - 0.5 || box.right > clip.right + 0.5 || box.top < clip.top - 0.5 || box.bottom > clip.bottom + 0.5) {
          const tag = `${up.tagName.toLowerCase()}${up.classList[0] ? `.${up.classList[0]}` : ''}`;
          return [`"${name}" ${at(box)} is clipped by ${tag} ${at(clip)} (overflow ${style.overflowX}/${style.overflowY})`];
        }
      }
      return [];
    });
    return {
      controls: controls.map(({ name, box }) => `"${name}" ${at(box)}`),
      overlaps,
      clipped,
      headerOverflowPx: header.scrollWidth - header.clientWidth,
    };
  });

/** The share-link segment of an empty table of each strategy (docs/hash-table-v2.md, steps 1c and 2b). */
export const EMPTY_LINK: Record<Strategy, string> = {
  linear: 'empty',
  quadratic: `q${'-'.repeat(22)}`,
  double: `d${'-'.repeat(22)}`,
  chaining: `c${'-'.repeat(10)}`,
};

/** A chained table written out the way `HashTableByStrategy.table` writes a drawn one: `chainedTable({ 1: [12, 23] })`. */
export const chainedTable = (filled: Record<number, number[]>): string =>
  Array.from({ length: 11 }, (_, b) => `${b}: ${(filled[b] ?? []).length === 0 ? '(empty)' : filled[b].join(' → ')}`).join(' | ');

/** Where each drawn key sits: `bucket 5` for a probing table, `chain 10 position 1` for a chained one. */
export type Placements = Record<number, string>;

/** How the 11 buckets are drawn: in a `row` (the probing strategies), a `column` (chaining), or neither. */
export type BucketLayout = 'row' | 'column' | 'neither';

/** The layout each strategy draws its buckets in (docs/hash-table-v2.md, "Chaining layout"). */
export const LAYOUT_OF: Record<Strategy, BucketLayout> = { linear: 'row', quadratic: 'row', double: 'row', chaining: 'column' };

/**
 * One moment of a run: the table as text (probing: `0:_ 1:12 …`; chaining: `0: (empty) | 1: 12 → 23 | …`), the
 * narration title, where each drawn key sits, how many DEL buckets show, how the buckets are laid out, and where the
 * probe pointer (probing: `bucket 5`) or `curr` (chaining: `chain 1 position 0`) is, or `hidden`.
 */
export interface TableMoment {
  table: string;
  title: string;
  placed: Placements;
  dels: number;
  layout: BucketLayout;
  probe: string;
}

type BoxLike = { x: number; y: number } | null;

const layoutOf = (boxes: BoxLike[]): BucketLayout => {
  const drawn = boxes.filter((box): box is { x: number; y: number } => box !== null);
  if (drawn.length !== boxes.length || drawn.length < 2) return 'neither';
  if (drawn.every((box, i) => Math.abs(box.y - drawn[0].y) <= 1 && (i === 0 || box.x > drawn[i - 1].x))) return 'row';
  if (drawn.every((box, i) => Math.abs(box.x - drawn[0].x) <= 1 && (i === 0 || box.y > drawn[i - 1].y))) return 'column';
  return 'neither';
};

const probingMoment = (state: HashTableState): TableMoment => ({
  table: describeSlots(state.slots),
  title: state.narration.title,
  placed: Object.fromEntries(state.slots.filter((slot) => slot.kind === 'occupied').map((slot) => [Number(slot.value), `bucket ${slot.index}`])),
  dels: state.slots.filter((slot) => slot.kind === 'tombstone').length,
  layout: layoutOf(state.slots.map((slot) => slot.box)),
  probe: state.pointer.under === null ? 'hidden' : `bucket ${state.pointer.under}`,
});

const chainedMoment = (state: ChainedTableSnapshot): TableMoment => ({
  table: describeChains(state).join(' | '),
  title: state.narration.title,
  placed: Object.fromEntries(state.chains.flatMap((nodes, b) => nodes.map((node, p) => [Number(node.key), `chain ${b} position ${p}`]))),
  dels: 0,
  layout: layoutOf(state.buckets.map((bucket) => bucket.box)),
  probe: markerUnder(state, 'curr').replace(/^(\d+)#(\d+)$/, 'chain $1 position $2'),
});

/**
 * Reads the hash table drawn under `strategy`, whichever page object knows its markup: `HashTablePage` for the probing
 * strategies' row of buckets, `HashTableChainingPage` for chaining's column of chains.
 */
export class HashTableByStrategy {
  constructor(
    private readonly probing: HashTablePage,
    private readonly chaining: HashTableChainingPage,
  ) {}

  /** Waits for the table to settle and returns it as text (see `TableMoment.table`). */
  async table(strategy: Strategy, context: string): Promise<string> {
    return (await this.moment(strategy, context)).table;
  }

  /** Waits for the table to settle and returns where each drawn key sits. */
  async placements(strategy: Strategy, context: string): Promise<Placements> {
    return (await this.moment(strategy, context)).placed;
  }

  private async moment(strategy: Strategy, context: string): Promise<TableMoment> {
    if (strategy === 'chaining') return chainedMoment(await this.chaining.settled(context));
    return probingMoment(await this.probing.settled(context));
  }

  /** From a run already played, goes Back to the start and presses Next step to the end, returning each step. */
  async steps(strategy: Strategy, context: string): Promise<TableMoment[]> {
    if (strategy === 'chaining') return (await this.chaining.stepThrough(context)).map(chainedMoment);
    return (await this.probing.stepThrough(context)).map(probingMoment);
  }
}

/** Each step of a run as one line: `step 3 "Switch to …" (row): 21 in bucket 10, 12 in bucket 1`. */
export const describeRun = (steps: TableMoment[]): string[] =>
  steps.map((step, i) => {
    const keys = Object.entries(step.placed).map(([key, where]) => `${key} in ${where}`);
    const dels = step.dels > 0 ? `, ${step.dels} DEL` : '';
    return `step ${i + 1} "${step.title}" (${step.layout}${dels}, probe ${step.probe}): ${keys.length === 0 ? 'no keys' : keys.join(', ')}`;
  });

/**
 * Where a switch's run differs from the agreed shape (docs/hash-table-v2.md, step 3c, following the heap's rebuild),
 * or [] when it matches: step 1, the run's first step, shows the table empty (no keys, no DEL), drawn in `layout`; from
 * there on, keys appear one at a time in exactly the order `keys`, none disappears or moves, and each first appears
 * where `final` places it; once the last key is in, every later step shows `after`. And each key is inserted with its
 * strategy's own steps: the steps after the key before it arrives, up to its own arrival, show the probe positions
 * `probes` gives for it (`probeSequence` of the same insert into an empty table of that strategy).
 */
export const rebuildProblems = (
  steps: TableMoment[],
  keys: number[],
  final: Placements,
  layout: BucketLayout,
  after: string,
  probes: Record<number, string[]>,
): string[] => {
  const start = 0;
  const first = steps[start];
  if (!first || Object.keys(first.placed).length > 0 || first.dels > 0 || first.layout !== layout)
    return [`step 1 should show an empty table (no keys, no DEL) drawn as a ${layout} of buckets, which the run starts from, but it shows ${first ? describeRun([first])[0] : 'nothing (the run has no steps)'}`];
  const problems: string[] = [];
  const arrivedAt: Record<number, number> = {};
  let arrived = 0;
  let previous: Placements = {};
  for (let i = start + 1; i < steps.length; i += 1) {
    const at = `step ${i + 1}`;
    const now = steps[i].placed;
    for (const [key, where] of Object.entries(previous)) {
      if (!(key in now)) problems.push(`${at}: ${key} (in ${where} at the step before) is no longer drawn`);
      else if (now[Number(key)] !== where) problems.push(`${at}: ${key} moved from ${where} to ${now[Number(key)]}`);
    }
    const added = Object.keys(now).map(Number).filter((key) => !(key in previous)).sort((a, b) => keys.indexOf(a) - keys.indexOf(b));
    if (added.length > 1) problems.push(`${at}: ${added.length} keys appeared at once (${added.join(', ')}); they should appear one at a time`);
    for (const key of added) {
      const want = keys[arrived];
      if (key !== want) problems.push(`${at}: ${key} appeared, but the next key in bucket order is ${want ?? '(none left)'}`);
      if (now[key] !== final[key]) problems.push(`${at}: ${key} first appeared in ${now[key]}, but it ends in ${final[key] ?? '(not in the final table)'}`);
      arrivedAt[key] = i;
      arrived += 1;
    }
    if (arrived >= keys.length && steps[i].table !== after) problems.push(`${at}: after the last key arrived the table should stay ${after}, but it is ${steps[i].table}`);
    if (steps[i].layout !== layout) problems.push(`${at}: the buckets are drawn as a ${steps[i].layout}, not a ${layout}`);
    previous = now;
  }
  keys.forEach((key, k) => {
    const from = k === 0 ? -1 : arrivedAt[keys[k - 1]];
    const to = arrivedAt[key];
    if (from === undefined || to === undefined) return;
    const seen = probeSequence(steps.slice(from + 1, to + 1));
    const want = probes[key] ?? [];
    if (JSON.stringify(seen) !== JSON.stringify(want))
      problems.push(`steps ${from + 2} to ${to + 1}, inserting ${key}: the probe went ${JSON.stringify(seen)}, but the same insert into an empty table of the strategy, after the keys before it, goes ${JSON.stringify(want)}`);
  });
  if (arrived < keys.length) problems.push(`only ${arrived} of the ${keys.length} keys appeared after the empty step ${start + 1}; missing ${keys.slice(arrived).join(', ')}`);
  return problems;
};

/** Where the probe pointer (or `curr`) sits across `steps`, hidden steps left out and repeats in a row collapsed. */
export const probeSequence = (steps: TableMoment[]): string[] =>
  steps.map((step) => step.probe).filter((where, i, all) => where !== 'hidden' && where !== all[i - 1]);

export type OpenAddressing = Exclude<Strategy, 'chaining'>;

/** Bucket `i` of key `k`'s probe sequence (docs/hash-table-v2.md): h(k) = k % 11, plus i, i² or i·(7 − k % 7). */
export const probe = (strategy: OpenAddressing, key: number, i: number): number => {
  const offset = { linear: i, quadratic: i * i, double: i * (7 - (key % 7)) }[strategy];
  return (key + offset) % 11;
};

/**
 * Where a fresh probing table couldn't have been built by `strategy`, whatever order its keys went in, or [] when it
 * could: each key sits on its own probe sequence, and every bucket earlier on that sequence holds a key (a fresh
 * table has no DEL, and an empty bucket would have stopped the insert there).
 */
export const placementProblems = (slots: DrawnSlot[], strategy: OpenAddressing): string[] =>
  slots
    .filter((slot) => slot.kind === 'occupied')
    .flatMap((slot) => {
      const key = Number(slot.value);
      const sequence = Array.from({ length: 11 }, (_, i) => probe(strategy, key, i));
      const reached = sequence.indexOf(slot.index);
      if (reached < 0) return [`${key} sits in bucket ${slot.index}, which is not on its probe sequence ${JSON.stringify(sequence)}`];
      const passed = sequence.slice(0, reached).filter((bucket) => slots[bucket].kind !== 'occupied');
      return passed.length === 0
        ? []
        : [`${key} sits in bucket ${slot.index} (probe ${reached} of ${JSON.stringify(sequence)}), but its insert would have stopped at bucket ${passed[0]}, which is ${slots[passed[0]].kind}`];
    });

/**
 * Records every change to the keys drawn in #visualiser-canvas (each bucket's key or DEL text, each chain node's key),
 * as a MutationObserver sees them, from just before `action` starts until it ends or throws, and lists each change, or
 * [] when the keys drawn never changed. The observer is disconnected and removed even when `action` throws. Only this
 * file and the page objects know the table's markup.
 */
export const drawnKeyChangesDuring = async (page: Page, action: () => Promise<void>): Promise<string[]> => {
  const stop = await watchDrawnKeys(page);
  let changes: string[] = [];
  try {
    await action();
  } finally {
    changes = await stop();
  }
  return changes;
};

const watchDrawnKeys = async (page: Page): Promise<() => Promise<string[]>> => {
  const canvas = page.locator('#visualiser-canvas');
  await expect(canvas, 'the hash table drawing (#visualiser-canvas) should be on the page before watching its keys').toBeAttached();
  await canvas.evaluate((svg) => {
    const opacity = (el: Element) => {
      let total = 1;
      for (let node: Element | null = el; node; node = node.parentElement) {
        total *= Number(getComputedStyle(node).opacity);
        if (node === svg) break;
      }
      return total;
    };
    const drawn = () => {
      const values = Array.from(svg.querySelectorAll('[data-hash-slot]')).flatMap((slot) => {
        const shown = Array.from(slot.querySelectorAll('[data-hash-value]')).filter((t) => (t.textContent ?? '').trim() !== '' && opacity(t) >= 0.5);
        const last = shown[shown.length - 1];
        return last ? [`bucket ${slot.getAttribute('data-hash-slot')}: ${(last.textContent ?? '').trim()}`] : [];
      });
      const left = (t: Element) => t.getBoundingClientRect().left;
      const texts = Array.from(svg.querySelectorAll('[data-hash-chain-key]')).filter((t) => opacity(t) > 0);
      const chains = [...new Set(texts.map((t) => t.getAttribute('data-hash-chain-key') ?? ''))].flatMap((bucket) =>
        texts
          .filter((t) => t.getAttribute('data-hash-chain-key') === bucket)
          .sort((a, b) => left(a) - left(b))
          .map((t, p) => `chain ${bucket} #${p}: ${(t.textContent ?? '').trim()}`),
      );
      return [...values, ...chains.sort()].join(', ') || 'no keys';
    };
    const began = performance.now();
    const watch = { initial: drawn(), last: '', changes: [] as string[], observer: null as MutationObserver | null };
    watch.last = watch.initial;
    watch.observer = new MutationObserver(() => {
      const now = drawn();
      if (now === watch.last) return;
      watch.changes.push(`after ${Math.round(performance.now() - began)} ms: ${watch.last} became ${now}`);
      watch.last = now;
    });
    watch.observer.observe(svg, { subtree: true, childList: true, attributes: true, characterData: true });
    (window as unknown as { __hashKeyWatch?: typeof watch }).__hashKeyWatch = watch;
  });
  return () =>
    page.evaluate(() => {
      const holder = window as unknown as { __hashKeyWatch?: { changes: string[]; observer: MutationObserver | null } };
      const watch = holder.__hashKeyWatch;
      watch?.observer?.disconnect();
      delete holder.__hashKeyWatch;
      return watch ? watch.changes.slice(0, 20) : ['the key watcher was never installed'];
    });
};
