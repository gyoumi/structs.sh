import { expect, test } from '../support/visualiser-test';
import { CRUMBS_12 } from '../support/crumbs-fixtures';
import type { DatedCrumb } from '../support/crumbs-history';
import { cycle as graphCycle, path as graphPath, vertices as graphVertices } from '../support/graph-example';
import { GraphPage } from '../support/graph-page';
import {
  assertDockerBrowser,
  expectReplayReady,
  openDebuggerForScreenshot,
  pinScreenshotClock,
  prepareForScreenshot,
  waitForCrumbsToSettle,
  waitForWebFonts,
} from '../support/screenshot-page';
import { WIDE } from '../support/stage-playback';

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } as const;
const DESKTOP = { viewport: WIDE } as const;
const DATED_CRUMB: DatedCrumb = { ...CRUMBS_12.crumb, date: '2026-12-21' };

const PROFILES = [
  { name: 'desktop-light', viewport: 'desktop' as const, theme: 'light' as const, use: { ...DESKTOP, colorScheme: 'light' as const } },
  { name: 'desktop-dark', viewport: 'desktop' as const, theme: 'dark' as const, use: { ...DESKTOP, colorScheme: 'dark' as const } },
  { name: 'phone-light', viewport: 'phone' as const, theme: 'light' as const, use: { ...PHONE, colorScheme: 'light' as const } },
  { name: 'phone-dark', viewport: 'phone' as const, theme: 'dark' as const, use: { ...PHONE, colorScheme: 'dark' as const } },
] as const;

const SIMPLE_TOPICS = [
  { slug: 'linked-lists', data: [10, 20, 30], command: 'append', args: [40] },
  { slug: 'binary-search-trees', data: [20, 10, 30], command: 'insert', args: [25] },
  { slug: 'avl-trees', data: [20, 10, 30], command: 'insert', args: [25] },
  { slug: 'sorting-algorithms', data: [30, 10, 20], command: 'bubble', args: [] },
] as const;

test.beforeAll(() => {
  assertDockerBrowser();
});

for (const profile of PROFILES) {
  test.describe(`screenshot baselines (${profile.name})`, () => {
    test.use(profile.use);

    test('landing page', async ({ landingPage, page }) => {
      await pinScreenshotClock(page);
      await landingPage.open();
      await prepareForScreenshot(page);
      await expect(page, `landing (${profile.name}): settled page matches baseline`).toHaveScreenshot(
        `landing-${profile.name}.png`,
        { fullPage: true },
      );
    });

    for (const topic of SIMPLE_TOPICS) {
      test(`${topic.slug}`, async ({ visualiser, page }) => {
        const ctx = `${topic.slug} (${profile.name})`;
        await visualiser.open(topic.slug, [...topic.data]);
        await waitForWebFonts(page);
        await visualiser.runToEnd(topic.command, ...topic.args);
        await expectReplayReady(page, ctx);
        await visualiser.waitForDrawingToSettle();
        await prepareForScreenshot(page);
        await expect(page, `${ctx}: settled state matches baseline`).toHaveScreenshot(
          `${topic.slug}-${profile.name}.png`,
          { fullPage: true },
        );
      });
    }

    test('hash-tables', async ({ visualiser, hashTable, page }) => {
      const ctx = `hash-tables (${profile.name})`;
      await visualiser.open('hash-tables', [12, 23, 34]);
      await waitForWebFonts(page);
      await visualiser.runToEnd('delete', 23);
      await expectReplayReady(page, ctx);
      await hashTable.settled(ctx);
      await prepareForScreenshot(page);
      await expect(page, `${ctx}: settled table with tombstone matches baseline`).toHaveScreenshot(
        `hash-tables-${profile.name}.png`,
        { fullPage: true },
      );
    });

    test('heaps', async ({ visualiser, heap, page }) => {
      const ctx = `heaps (${profile.name})`;
      await visualiser.open('heaps', 'max-503040102035');
      await waitForWebFonts(page);
      await visualiser.runToEnd('insert', 45);
      await expectReplayReady(page, ctx);
      await heap.settled(ctx);
      await prepareForScreenshot(page);
      await expect(page, `${ctx}: settled max-heap matches baseline`).toHaveScreenshot(
        `heaps-${profile.name}.png`,
        { fullPage: true },
      );
    });

    test('graphs', async ({ visualiser, page }) => {
      const ctx = `graphs (${profile.name})`;
      const graph = new GraphPage(page);
      await graph.open(graphVertices, graphPath);
      await waitForWebFonts(page);
      await graph.run('addEdge', 5, 12);
      await graph.finish();
      await expectReplayReady(page, ctx);
      await graph.checkFrame(`${ctx}: added edge 5-12 settled`, graphVertices, graphCycle);
      await visualiser.waitForDrawingToSettle();
      await prepareForScreenshot(page);
      await expect(page, `${ctx}: settled graph matches baseline`).toHaveScreenshot(
        `graphs-${profile.name}.png`,
        { fullPage: true },
      );
    });

    test('crumbs', async ({ crumbsPage, crumbsHistory, crumbsStage, page }) => {
      const ctx = `crumbs (${profile.name})`;
      await crumbsHistory.serveOnly(DATED_CRUMB);
      await crumbsPage.open();
      await waitForWebFonts(page);
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      await waitForCrumbsToSettle(page, crumbsStage, ctx);
      await prepareForScreenshot(page);
      await expect(page, `${ctx}: settled crumb after one run matches baseline`).toHaveScreenshot(
        `crumbs-${profile.name}.png`,
        { fullPage: true },
      );
    });

    test('debugger', async ({ debuggerPage, page }) => {
      const ctx = `debugger (${profile.name})`;
      await openDebuggerForScreenshot(debuggerPage, { viewport: profile.viewport, theme: profile.theme });
      await prepareForScreenshot(page);
      await expect(page, `${ctx}: debugger workspace matches baseline`).toHaveScreenshot(
        `debugger-${profile.name}.png`,
        { fullPage: true },
      );
    });
  });
}
