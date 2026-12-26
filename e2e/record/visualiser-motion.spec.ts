import { test, expect } from '@playwright/test';
import { describeMotionCase, MOTION_CASES } from '../support/motion-cases';
import { motionProblems, writeMotion } from '../support/motion-files';
import { playMotion } from '../support/motion-recording';
import { WIDE } from '../support/stage-playback';
import { clientCommit } from '../support/visualiser-steps-files';

/**
 * Records every case in motion-cases.ts from today's build into e2e/fixtures/visualiser-motion/<topic>/<case>.json,
 * for visualiser-motion.spec.ts. `pnpm run e2e:record-visualiser` runs it with the settled steps' recorder. Each case
 * is played twice, each time in a fresh browser at 1440x900, and one whose takes differ is not written.
 */

const RECORDED = new Date().toISOString().slice(0, 10);

const METHOD =
  'e2e/record/visualiser-motion.spec.ts (pnpm run e2e:record-visualiser) opened the case at Speed 0.25x and ran its operations one after another. As soon as each had started, it moved the progress slider from 0 to 100, back to 0 and to the end, and read at each place the readout, the code line marked and every visible shape (e2e/support/motion-view.ts). Two takes were the same; this is the first. A sample holds what changed since the one before.';

for (const c of MOTION_CASES) {
  test(`motion of ${c.topic}/${c.name}`, async ({ browser }) => {
    const context = describeMotionCase(c);
    const take = async (name: string) => {
      const page = await browser.newPage({ viewport: WIDE, colorScheme: c.theme });
      try {
        return await playMotion(page, c, `${context}, ${name}`);
      } finally {
        await page.close();
      }
    };
    const first = await take('first take');
    expect(motionProblems(c, first, await take('second take')), `${context}: the second take should match the first, or nothing is written`).toEqual([]);
    writeMotion({ client: clientCommit(), recorded: RECORDED, method: METHOD }, c, first);
  });
}
