import type { Page } from '@playwright/test';
import { HeaderVariantPicker, type HeaderPickerLayout, type HeaderTabOrder } from './header-picker';
import { describeChains, type HashTableChainingPage } from './hash-table-chaining-page';
import { describeSlots, type HashTablePage } from './hash-table-page';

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
}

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

/** One moment of a run, as text: the table (probing: `0:_ 1:12 …`; chaining: `0: (empty) | 1: 12 → 23 | …`) and the narration title. */
export interface TableMoment {
  table: string;
  title: string;
}

/**
 * Reads the hash table drawn under `strategy` as text, whichever page object knows its markup: `HashTablePage` for
 * the probing strategies' row of buckets, `HashTableChainingPage` for chaining's column of chains.
 */
export class HashTableByStrategy {
  constructor(
    private readonly probing: HashTablePage,
    private readonly chaining: HashTableChainingPage,
  ) {}

  /** Waits for the table to settle and returns it as text (see `TableMoment.table`). */
  async table(strategy: Strategy, context: string): Promise<string> {
    if (strategy === 'chaining') return describeChains(await this.chaining.settled(context)).join(' | ');
    return describeSlots((await this.probing.settled(context)).slots);
  }

  /** From a run already played, goes Back to the start and presses Next step to the end, returning each step as text. */
  async steps(strategy: Strategy, context: string): Promise<TableMoment[]> {
    if (strategy === 'chaining')
      return (await this.chaining.stepThrough(context)).map((step) => ({ table: describeChains(step).join(' | '), title: step.narration.title }));
    return (await this.probing.stepThrough(context)).map((step) => ({ table: describeSlots(step.slots), title: step.narration.title }));
  }
}
