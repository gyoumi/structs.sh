import { test, expect } from '../support/test';
import type { CrumbResponse } from '../support/crumbs-fixtures';
import type { DatedCrumb } from '../support/crumbs-history';
import type { CrumbsPage } from '../support/crumbs-page';
import { INSERTION_22 } from '../support/crumbs-sorting-fixtures';
import { AVL_23 } from '../support/crumbs-tree-fixtures';
import { cameraDifferences, describeCameras, StageCameras, type StageCamera } from '../support/crumbs-stage-cameras';
import { describeNodes, StageGeometry, type StageFrame } from '../support/stage-geometry';

/**
 * B59: a finished run on /crumbs comes back fitted to what it draws, as it was when the run ended.
 *
 * The camera of a stage is the translate and scale its drawing is shown with. When a run ends, each stage is
 * fitted to its last drawing with no room for a step to come. Coming back to the finished run (reloading
 * /crumbs, or Go back then the browser's Back) must show every stage with that same camera, within 1px and
 * 0.001 of scale, and a theme switch afterwards must not move it.
 *
 * Found on the broken build: a fit two animation frames after the layout still left room for "the step to
 * come", so after a reload or Back the merge sort drawing sat about 40px higher (1280x800: translate y -64.25
 * at the end of the run, -104.56 after coming back) and the AVL tree was drawn 0.5-0.7% smaller; the next
 * theme switch put it right. Each camera is read only once it has stayed the same over several reads, each
 * two animation frames after a 150 ms wait, so the late fit has had its turn.
 *
 * The guard at the end checks the other side: a run that is not finished is still fitted with room for the
 * step to come, so merge sort's lower row stays inside its stage when the first merges draw it.
 */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;

interface Case {
  name: string;
  crumb: CrumbResponse;
  values: readonly number[];
}

const CASES: Case[] = [
  { name: `insertion and merge sort, ${INSERTION_22.name}`, crumb: INSERTION_22.crumb, values: INSERTION_22.start.values },
  { name: `AVL tree, ${AVL_23.name}`, crumb: AVL_23.crumb, values: AVL_23.start.values },
];

const VIEWPORTS = [
  { size: '1280x800', use: { viewport: { width: 1280, height: 800 } } },
  { size: '390x844 phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
];

const dated = (crumb: CrumbResponse): DatedCrumb => ({ ...crumb, date: '2026-12-21' });

/** Waits until the restored run is at its end (Animation progress 100), then until every camera is still. */
const settledAtEnd = async (crumbsPage: CrumbsPage, cameras: StageCameras, context: string): Promise<StageCamera[]> => {
  await expect
    .poll(() => crumbsPage.roundedProgress(context), { message: `${context}: the finished run should be shown at its end (Animation progress 100)` })
    .toBe(100);
  return cameras.settled(context);
};

/** Some bar is drawn well below the top row: merge sort has drawn into its lower row. */
const drawsLowerRow = (frame: StageFrame): boolean => {
  const top = Math.min(...frame.nodes.map((node) => node.y));
  return frame.nodes.some((node) => node.y > top + node.height * 2);
};

/** The failure message for a camera that should not have changed: the action, then the expected and actual cameras. */
const sameCamera = (action: string, expected: readonly StageCamera[], actual: readonly StageCamera[]) =>
  `${action}: every stage should keep its camera within 1px and 0.001 of scale; expected ${describeCameras(expected)}, got ${describeCameras(actual)}`;

for (const { size, use } of VIEWPORTS) {
  test.describe(`crumbs finished run fit at ${size}`, () => {
    test.use({ colorScheme: 'light', ...use });

    for (const { name, crumb, values } of CASES) {
      test(`${name}: a finished run comes back with the camera it ended with, and a theme switch keeps it`, async ({
        page,
        crumbsPage,
        crumbsHistory,
        crumbsStage,
      }) => {
        const cameras = new StageCameras(page);
        await crumbsHistory.serveOnly(dated(crumb));
        await crumbsPage.open();
        const ctx = `${name} at ${size}, try 1 ${fmt(values)} run, then Skip`;
        await crumbsPage.run();
        await crumbsPage.skip(ctx);
        const ended = await settledAtEnd(crumbsPage, cameras, `${ctx}, at the end of the run`);

        const reloaded = `${ctx}, then reloading /crumbs`;
        await crumbsHistory.reload(reloaded);
        const afterReload = await settledAtEnd(crumbsPage, cameras, reloaded);
        expect.soft(cameraDifferences(ended, afterReload), sameCamera(reloaded, ended, afterReload)).toEqual([]);

        const returned = `${reloaded}, then Go back and the browser's Back`;
        await crumbsPage.goBack();
        await expect(page, `${returned}: Go back should leave /crumbs`).not.toHaveURL(/\/crumbs$/);
        await crumbsHistory.browserBackToCrumbs(returned);
        const afterBack = await settledAtEnd(crumbsPage, cameras, returned);
        expect.soft(cameraDifferences(ended, afterBack), sameCamera(returned, ended, afterBack)).toEqual([]);

        const switched = `${returned}, then switching light to dark`;
        const [{ background }] = await crumbsStage.looks();
        await crumbsStage.switchTheme('dark', switched);
        await crumbsStage.expectStageBackgroundChanged(background, `${switched}: the stages should redraw in dark`);
        const afterSwitch = await settledAtEnd(crumbsPage, cameras, switched);
        expect.soft(cameraDifferences(afterBack, afterSwitch), sameCamera(switched, afterBack, afterSwitch)).toEqual([]);
      });
    }
  });
}

test.describe('crumbs unfinished run fit at 1280x800', () => {
  test.use({ colorScheme: 'light', viewport: { width: 1280, height: 800 } });

  test(`insertion and merge sort, ${INSERTION_22.name}: after Back to the start, the first merges draw their lower row inside the stage`, async ({
    page,
    crumbsPage,
    crumbsHistory,
  }) => {
    const { values } = INSERTION_22.start;
    const cameras = new StageCameras(page);
    await crumbsHistory.serveOnly(dated(INSERTION_22.crumb));
    await crumbsPage.open();
    const ctx = `insertion and merge sort, ${INSERTION_22.name} at 1280x800, try 1 ${fmt(values)} run, Skip, then Back to the start`;
    await crumbsPage.run();
    await crumbsPage.skip(ctx);
    await crumbsPage.transport.rewind();
    const merge = (await cameras.settled(ctx)).findIndex((camera) => /merge/i.test(camera.stage));
    expect(merge, `${ctx}: test setup: /crumbs should draw a "Merge sort drawing" stage`).toBeGreaterThanOrEqual(0);
    const stage = new StageGeometry(page, merge);
    const frames: StageFrame[] = [];
    for (let step = 1; step <= 5; step += 1) {
      const at = `${ctx}, then Next step x${step}`;
      await crumbsPage.transport.stepForward();
      await cameras.settled(at);
      const frame = await stage.settled(at);
      frames.push(frame);
      expect(
        frame.nodes.filter((node) => !node.inside).map((node) => node.value),
        `${at}: the run is not finished, so the merge stage should be fitted with room for the step to come, every bar inside the ${frame.stage.width}x${frame.stage.height} stage (drawn: ${describeNodes(frame.nodes)}; camera ${describeCameras(await cameras.read())})`,
      ).toEqual([]);
    }
    expect(frames.filter(drawsLowerRow).length, `${ctx}: test setup: the first 5 steps should draw bars in merge sort's lower row, or this test checks nothing`).toBeGreaterThan(0);
  });
});
