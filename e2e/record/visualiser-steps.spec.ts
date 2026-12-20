import { test, expect, type Browser, type BrowserContextOptions } from '@playwright/test';
import { CrumbsRecording, crumbsRunProblems, type CrumbsCase, type CrumbsPlayed } from '../support/crumbs-recording';
import { CRUMBS_CASES, VISUALISER_CASES, type VisualiserCase } from '../support/visualiser-cases';
import { describeCase, runProblems, VisualiserRecording, type PlayedRun } from '../support/visualiser-recording';
import { clientCommit, firstDifference, writeRecording } from '../support/visualiser-steps-files';

/**
 * Records every case in visualiser-cases.ts from today's build into e2e/fixtures/visualiser-steps/<topic>/<case>.json,
 * for visualiser-parity.spec.ts (visualiser rewrite 0g). Run it with `pnpm run e2e:record-visualiser`.
 *
 * Each case is played three times in a fresh light-theme browser at Speed 5×: twice at 1440x900 and once on a
 * 390x844 phone. The three must be identical, and the end Run reaches by itself must be the last step; otherwise it
 * writes nothing for that case and fails naming the case, the step and the first difference.
 *
 * It records the TypeScript engine, the only one there is. When 1a adds the engine switch, the pages it opens pass
 * `?engine=ts`.
 */

const TAKES: [string, BrowserContextOptions][] = [
  ['1440x900', { viewport: { width: 1440, height: 900 } }],
  ['1440x900 again', { viewport: { width: 1440, height: 900 } }],
  ['390x844 phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
];

const RECORDED = new Date().toISOString().slice(0, 10);

/** Plays `play` in a fresh light-theme context for each take. */
const takes = async <Played>(browser: Browser, play: (page: import('@playwright/test').Page, take: string) => Promise<Played>): Promise<[string, Played][]> => {
  const out: [string, Played][] = [];
  for (const [take, options] of TAKES) {
    const context = await browser.newContext({ ...options, colorScheme: 'light' });
    try {
      out.push([take, await play(await context.newPage(), take)]);
    } finally {
      await context.close();
    }
  }
  return out;
};

/** Where the takes differ from the first, naming the take and, for a step, which step. */
const takeProblems = <Played extends { ended: unknown; steps: unknown[] }>(all: [string, Played][]): string[] => {
  const [[firstTake, first], ...rest] = all;
  return rest.flatMap(([take, played]) => {
    const labels: [string, string] = [`at ${firstTake}`, `at ${take}`];
    if (played.steps.length !== first.steps.length) return [`${take} has ${played.steps.length} steps, ${firstTake} ${first.steps.length}`];
    const step = played.steps.findIndex((one, i) => firstDifference(first.steps[i], one) !== null);
    if (step >= 0) return [`step ${step + 1} of ${first.steps.length}: ${firstDifference(first.steps[step], played.steps[step], '', labels)}`];
    const end = firstDifference(first.ended, played.ended, 'ended', labels);
    return end ? [`after Run played to the end by itself: ${end}`] : [];
  });
};

const VISUALISER_METHOD =
  'e2e/record/visualiser-steps.spec.ts (pnpm run e2e:record-visualiser) opened the case in a fresh light-theme browser at Speed 5x, ran its `before` operations and then its operation, each until it ended by itself, and read what the page showed (ended). It then pressed Back to the start and Next step one step at a time with stepToTheEnd (e2e/support/step-loop.ts), which waits for each step to settle, and read after each step the Step N of M readout, the code line marked (null for none), the narration line and the drawing in the topic reader\'s notation (sorting-view.ts describeView, list-notation.ts describeList, tree-notation.ts describeTreeView). It played the case twice at 1440x900 and once on a 390x844 phone; the three were identical, and the end matched the last step. This is the first 1440x900 take.';

const CRUMBS_METHOD =
  'e2e/record/visualiser-steps.spec.ts (pnpm run e2e:record-visualiser) served the crumb on /crumbs in a fresh light-theme browser (building Index drift\'s operations first), set Speed 5x, pressed Run and waited for it to end by itself (ended). It then pressed Back to the start and Next step one step at a time with stepToTheEnd (e2e/support/step-loop.ts), and read after each step the Step N of M readout, each stage\'s drawing in its visualiser\'s notation, every readout of the template, the count beside each stage of a two-stage crumb, and quicksort\'s Step card. It played the case twice at 1440x900 and once on a 390x844 phone; the three were identical, and the end matched the last step. This is the first 1440x900 take.';

test.describe('record every visualiser case', () => {
  for (const c of VISUALISER_CASES) {
    test(`${c.topic}/${c.name}`, async ({ browser }) => {
      const ctx = describeCase(c);
      const all = await takes<PlayedRun>(browser, (page, take) => new VisualiserRecording(page).play(c, `${ctx} at ${take}`));
      const problems = [...takeProblems(all), ...runProblems(all[0][1])];
      expect(problems, `${ctx}: the three takes should be identical and the end should be the last step, or nothing is written`).toEqual([]);
      writeRecording<VisualiserCase, PlayedRun>(c.topic, c.name, {
        about: { page: `/visualiser/${c.topic}/${c.data.length ? c.data.map((v) => String(v).padStart(2, '0')).join('') : 'empty'}`, client: clientCommit(), recorded: RECORDED, method: VISUALISER_METHOD },
        case: c,
        played: all[0][1],
      });
    });
  }
});

test.describe('record every crumbs case', () => {
  for (const c of CRUMBS_CASES) {
    test(`crumbs/${c.name}`, async ({ browser }) => {
      const ctx = `crumbs/${c.name}: ${c.crumb.template} ${JSON.stringify(c.crumb)}`;
      const all = await takes<CrumbsPlayed>(browser, (page, take) => new CrumbsRecording(page, c).play(`${ctx} at ${take}`));
      const problems = [...takeProblems(all), ...crumbsRunProblems(all[0][1])];
      expect(problems, `${ctx}: the three takes should be identical and the end should be the last step, or nothing is written`).toEqual([]);
      writeRecording<CrumbsCase, CrumbsPlayed>('crumbs', c.name, {
        about: { page: '/crumbs, serving the case\'s crumb at /api/crumbs', client: clientCommit(), recorded: RECORDED, method: CRUMBS_METHOD },
        case: c,
        played: all[0][1],
      });
    });
  }
});
