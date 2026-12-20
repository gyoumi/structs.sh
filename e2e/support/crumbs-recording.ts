import { expect, type Page } from '@playwright/test';
import { canvasOf } from './crumbs-drawings';
import type { CrumbResponse } from './crumbs-fixtures';
import type { ListOperation } from './crumbs-list-fixtures';
import { CrumbsOperationBuilder } from './crumbs-operations';
import { CrumbsPage } from './crumbs-page';
import { drawingBox } from './drawing-geometry';
import { describeList, type ListView } from './list-notation';
import { LIST_ROLES, READ_LIST_SOURCE } from './list-view';
import { describeView, READ_VIEW_SOURCE, ROLE_OF, type SortingView } from './sorting-view';
import { stepToTheEnd, type DrawingReader } from './step-loop';
import { describeTreeView, type TreeView } from './tree-notation';
import { READ_TREE_SOURCE } from './tree-view';
import { TREE_ROLES } from './tree-steps';
import { endTimeout } from './visualiser-recording';

/**
 * Plays a crumbs case (visualiser-cases.ts) on /crumbs and reads, once Run has played it to the end by itself and
 * after every Next step from Back to the start: each stage's drawing in its visualiser's notation, every readout
 * of the template, the count beside each stage, and quicksort's Step card.
 */

export type CrumbTemplate =
  | 'quicksort-most-comparisons'
  | 'bubble-exact-passes'
  | 'insertion-beats-merge'
  | 'avl-most-rotations'
  | 'bst-forced-order'
  | 'upset-bst-beats-avl'
  | 'linked-list-index-drift';

/** One crumb played on /crumbs: served as it is, and for Index drift with its operations built before Run. */
export interface CrumbsCase {
  /** The recording's file name, under e2e/fixtures/visualiser-steps/crumbs/. */
  name: string;
  crumb: CrumbResponse & { template: CrumbTemplate };
  operations?: { list: readonly ListOperation[]; listed: readonly string[] };
  /** Where the input comes from: the 0f case file and case name. */
  from: string;
}

type Kind = 'sorting' | 'tree' | 'list';

/** What each template draws and reads out: its stages (`stage` for a one-stage crumb), its readouts, and the Step card. */
const TEMPLATES: Record<CrumbTemplate, { stages: [string, Kind][]; statuses: string[]; card?: true }> = {
  'quicksort-most-comparisons': { stages: [['stage', 'sorting']], statuses: ['Comparisons'], card: true },
  'bubble-exact-passes': { stages: [['stage', 'sorting']], statuses: ['Swaps', 'Passes', 'Target passes'] },
  'insertion-beats-merge': { stages: [['Insertion sort', 'sorting'], ['Merge sort', 'sorting']], statuses: ['Out-of-order pairs', 'Insertion comparisons', 'Merge comparisons'] },
  'avl-most-rotations': { stages: [['stage', 'tree']], statuses: ['Rotations'] },
  'bst-forced-order': { stages: [['stage', 'tree']], statuses: ['Increasing run'] },
  'upset-bst-beats-avl': { stages: [['BST', 'tree'], ['AVL tree', 'tree']], statuses: ['Margin', 'BST nodes passed', 'AVL nodes passed'] },
  'linked-list-index-drift': { stages: [['stage', 'list']], statuses: ['Cost', 'Operations', 'Nodes walked'] },
};

const READERS: Record<Kind, { fn: string; source: string; roles: Record<string, string>; notation: (view: never) => Record<string, string> }> = {
  sorting: { fn: 'crumbsReadSorting', source: READ_VIEW_SOURCE, roles: ROLE_OF, notation: (view: SortingView) => ({ ...describeView(view) }) },
  tree: { fn: 'crumbsReadTree', source: READ_TREE_SOURCE, roles: TREE_ROLES, notation: (view: TreeView) => ({ ...describeTreeView(view) }) },
  list: { fn: 'crumbsReadList', source: READ_LIST_SOURCE, roles: LIST_ROLES, notation: (view: ListView) => ({ ...describeList(view) }) },
};

/** Every shape a stage draws, for checking each stage holds still. */
const STAGE_SHAPES = 'circle, ellipse, rect, line, polyline, polygon, path, text';

/** What /crumbs shows at one point of a run. */
export interface CrumbsShown {
  readout: string;
  /** Each stage's drawing in its visualiser's notation, by region (`stage` for a one-stage crumb). */
  stages: Record<string, Record<string, string> | null>;
  /** Each readout's text by name, and the count beside each stage as `<region> stage count`. */
  readouts: Record<string, string>;
  /** Quicksort's Step card, written as `StepCardReading` in crumbs-readouts.ts writes it. */
  card?: { pivot: string; comparison: string };
}

export interface CrumbsPlayed {
  ended: CrumbsShown;
  steps: CrumbsShown[];
}

interface Config {
  stages: { key: string; canvas: string; fn: string; roles: Record<string, string> }[];
  statuses: string[];
  regions: string[];
  card: boolean;
  shapes: string;
  cardRoles: Record<string, string>;
}

/**
 * Runs inside the page: every stage's view, every readout, the Step card, and what must hold still for the step to
 * count as settled: each stage's shapes in its own units and on screen, and any camera pan still running.
 */
function readCrumbs() {
  const inPage = window as unknown as Record<string, unknown>;
  const config = inPage.crumbsRecordingConfig as Config;
  const boxOf = inPage.crumbsDrawingBox as typeof drawingBox;
  const text = (el: Element | null | undefined) => (el?.textContent ?? '').trim();
  const stages: Record<string, unknown> = {};
  const settle: string[] = [];
  for (const stage of config.stages) {
    const svg = document.querySelector<SVGSVGElement>(stage.canvas);
    stages[stage.key] = svg ? (inPage[stage.fn] as (svg: SVGSVGElement, roles: Record<string, string>) => unknown)(svg, stage.roles) : null;
    for (const shape of svg ? Array.from(svg.querySelectorAll<SVGGraphicsElement>(config.shapes)) : []) {
      const own = boxOf(svg as SVGSVGElement, shape);
      const screen = shape.getBoundingClientRect();
      settle.push(`${[own.left, own.top, own.right, own.bottom].map(Math.round).join(',')} ${[screen.left, screen.top, screen.right, screen.bottom].map((n) => n.toFixed(1)).join(',')}`);
    }
  }
  const nameOf = (el: Element) =>
    el.getAttribute('aria-label') ?? (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => text(document.getElementById(id))).join(' ').trim();
  const outputs = Array.from(document.querySelectorAll('output'));
  const readouts: Record<string, string> = {};
  for (const name of config.statuses) {
    const found = outputs.filter((el) => nameOf(el) === name);
    readouts[name] = found.length === 1 ? text(found[0]) : `(${found.length} readouts named ${name})`;
  }
  for (const region of config.regions) {
    const section = Array.from(document.querySelectorAll('section')).find((el) => el.getAttribute('aria-label') === region);
    const count = section?.querySelector('h2')?.nextElementSibling;
    readouts[`${region} stage count`] = count ? text(count) : '(no count beside the stage name)';
  }
  let card: { pivot: string; comparison: string } | undefined;
  if (config.card) {
    const box = Array.from(document.querySelectorAll('h2')).find((h) => text(h) === 'Step')?.parentElement;
    const key = box ? Array.from(box.querySelectorAll('span')).find((span) => text(span) === 'Pivot') : undefined;
    const chip = box?.lastElementChild;
    const output = chip?.querySelector('output');
    let comparison = output ? '' : text(chip);
    if (output) {
      const [swatch, expr, mark] = Array.from(output.children);
      const colour = swatch ? getComputedStyle(swatch).backgroundColor : '(no swatch)';
      comparison = `${text(expr)} ${text(mark)} ${config.cardRoles[colour] ?? colour} (${output.getAttribute('aria-label') ?? ''})`;
    }
    card = box ? { pivot: text(key?.nextElementSibling), comparison } : { pivot: '(no Step card)', comparison: '(no Step card)' };
  }
  const panning = document.getAnimations().some((a) => a instanceof CSSTransition && a.transitionProperty === 'transform' && a.playState === 'running');
  return { stages, readouts, card, settle, panning: panning ? performance.now() : 0 };
}

type Read = ReturnType<typeof readCrumbs>;

/** Plays one crumbs case and reads it. */
export class CrumbsRecording {
  private readonly crumbs: CrumbsPage;
  private readonly config: Config;
  private readonly kinds: Record<string, Kind>;

  constructor(
    readonly page: Page,
    readonly c: CrumbsCase,
  ) {
    this.crumbs = new CrumbsPage(page);
    const { stages, statuses, card } = TEMPLATES[c.crumb.template];
    this.kinds = Object.fromEntries(stages);
    this.config = {
      stages: stages.map(([key, kind]) => ({ key, canvas: canvasOf(key === 'stage' ? undefined : key), fn: READERS[kind].fn, roles: READERS[kind].roles })),
      statuses,
      regions: stages.length > 1 ? stages.map(([key]) => key) : [],
      card: !!card,
      shapes: STAGE_SHAPES,
      cardRoles: ROLE_OF,
    };
  }

  private script(): string {
    return [
      ...Object.values(READERS).map(({ fn, source }) => `window.${fn} = ${source};`),
      `window.crumbsDrawingBox = ${drawingBox.toString()};`,
      `window.crumbsRecordingConfig = ${JSON.stringify(this.config)};`,
      `window.crumbsRecordingRead = ${readCrumbs.toString()};`,
      'window.crumbsRecordingKeep = (view) => ({ view });',
      'window.crumbsRecordingOffScreen = () => [];',
    ].join('\n');
  }

  /** A reading written out: each stage in its notation, without what only settling needs. */
  private shown(readout: string, { stages, readouts, card }: Read): CrumbsShown {
    const drawn = Object.fromEntries(Object.entries(stages).map(([key, view]) => [key, view === null ? null : READERS[this.kinds[key]].notation(view as never)]));
    return { readout, stages: drawn, readouts, ...(card ? { card } : {}) };
  }

  private async readout(): Promise<string> {
    const readout = this.crumbs.transport.toolbar.locator('xpath=..').getByText(/^\s*(No steps yet|Step \d+ of \d+)\s*$/);
    return ((await readout.textContent()) ?? '').trim();
  }

  /**
   * Serves the crumb, opens /crumbs (building Index drift's operations), sets Speed 5×, presses Run, waits until it
   * has played to the end by itself (Replay at `Step M of M`, the reading the same twice in a row), then presses
   * Back to the start and Next step to the end with `stepToTheEnd` (step-loop.ts), which checks each step settles.
   */
  async play(context: string): Promise<CrumbsPlayed> {
    await this.crumbs.serve(this.c.crumb);
    if (this.c.operations) {
      const builder = new CrumbsOperationBuilder(this.page);
      await builder.open(context);
      await builder.build(this.c.operations.list, this.c.operations.listed, context);
    } else {
      await this.crumbs.open();
    }
    await this.page.addScriptTag({ content: this.script() });
    await this.crumbs.transport.setSpeed(5);
    await this.crumbs.run();
    let previous = '';
    let ended: CrumbsShown | null = null;
    await expect
      .poll(
        async () => {
          const button = (await this.crumbs.transport.playButton())?.name ?? '(no play button)';
          const readout = await this.readout();
          if (!/^Step (\d+) of \1$/.test(readout) || button !== 'Replay') return `still playing: ${button} at "${readout}"`;
          const read = (await this.page.evaluate('window.crumbsRecordingRead()')) as Read;
          const now = JSON.stringify(read);
          const settled = now === previous && !read.panning;
          previous = now;
          ended = this.shown(readout, read);
          return settled ? 'ended' : 'ended, settling';
        },
        { message: `${context}: Run should play to its end by itself (Replay at "Step M of M") and hold still`, timeout: endTimeout(), intervals: [100] },
      )
      .toBe('ended');
    if (!ended) throw new Error(`${context}: no reading of the end of the run`);
    const total = /^Step \d+ of (\d+)$/.exec((ended as CrumbsShown).readout)?.[1];
    await this.crumbs.transport.rewind();
    await expect
      .poll(async () => `${(await this.crumbs.transport.playButton())?.name} at "${await this.readout()}"`, { message: `${context}: Back to the start should show Step 0, paused` })
      .toBe(`Play at "Step 0 of ${total}"`);
    await this.crumbs.transport.button('Next step').scrollIntoViewIfNeeded();
    const reader: DrawingReader = {
      script: this.script(),
      read: 'crumbsRecordingRead',
      record: 'crumbsRecordingKeep',
      offScreen: 'crumbsRecordingOffScreen',
      shapes: STAGE_SHAPES,
      roles: {},
    };
    const stepped = await stepToTheEnd<{ view: Read }>(this.page, `${context}, Back to the start, then Next step to the end`, reader, {
      codePanel: 'absent',
      canvas: this.config.stages[0].canvas,
    });
    return { ended, steps: stepped.map(({ step, view }) => this.shown(`Step ${step} of ${total}`, view)) };
  }
}

/** What is wrong with a played crumbs run on its own: the end Run reached by itself should be its last step. */
export const crumbsRunProblems = ({ ended, steps }: CrumbsPlayed): string[] => {
  const last = steps.at(-1);
  if (!last || JSON.stringify(last) === JSON.stringify(ended)) return [];
  return [`/crumbs after Run played to the end by itself (${JSON.stringify(ended)}) differs from the last Next step (${JSON.stringify(last)})`];
};
