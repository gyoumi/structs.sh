import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { ListDrawing } from '../support/list-drawing';
import { describeList } from '../support/list-notation';
import { restingList } from '../support/list-runs';
import { TreeDrawing } from '../support/tree-steps';
import { bstOf, describeTreeView, restingTree } from '../support/tree-notation';

/**
 * New fades the drawing in over 400ms. An operation started then, and skipped to the end at once, must leave the
 * drawing as it leaves a finished one: only the remaining nodes and their links (docs/bombadil-findings.md, B1).
 * The share link holds the values the structure keeps, so it says what should be drawn.
 */

const linkValues = (link: string): number[] =>
  (new URL(link).pathname.split('/').pop()?.match(/.{2}/g) ?? []).map(Number);

test.describe('an operation run during the fade-in after New', () => {
  test.use({ viewport: WIDE });

  test('linked list: Delete at index 2, skipped to the end, leaves only the remaining nodes and links', async ({ page, visualiser }) => {
    await visualiser.open('linked-lists', [10, 20, 30]);
    const { drawn, fading } = await visualiser.runAndSkipRightAfterNew('delete', 2);
    const ctx = `/visualiser/linked-lists, New drew [${drawn.join(', ')}], then at once Delete at index 2 and Skip to the end`;
    expect(fading, `${ctx}: some shapes should still be fading in when Run is pressed, or this checks nothing`).toBeGreaterThan(0);
    expect(await visualiser.progress(), `${ctx}: Skip to the end should end the run`).toBe(100);
    await visualiser.waitForDrawingToSettle();
    const remaining = drawn.filter((_, index) => index !== 2);
    expect(linkValues(await visualiser.copyLink()), `${ctx}: the list keeps every value but index 2`).toEqual(remaining);
    expect(
      describeList(await new ListDrawing(page).view()),
      `${ctx}: once still, only [${remaining.join(', ')}] and their arrows should be drawn; the deleted ${drawn[2]} and its arrow must stay hidden`,
    ).toEqual(restingList(remaining));
  });

  test('binary search tree: Delete the first value drawn, skipped to the end, leaves only the remaining nodes and edges', async ({ page, visualiser }) => {
    await visualiser.open('binary-search-trees', [20, 10, 30]);
    const { drawn, value, fading } = await visualiser.runAndSkipRightAfterNew('delete', 'first value drawn');
    const ctx = `/visualiser/binary-search-trees, New drew [${drawn.join(', ')}], then at once Delete ${value} and Skip to the end`;
    expect(fading, `${ctx}: some shapes should still be fading in when Run is pressed, or this checks nothing`).toBeGreaterThan(0);
    expect(await visualiser.progress(), `${ctx}: Skip to the end should end the run`).toBe(100);
    await visualiser.waitForDrawingToSettle();
    const kept = linkValues(await visualiser.copyLink());
    expect([...kept].sort((a, b) => a - b), `${ctx}: the tree keeps every value but ${value}`).toEqual(
      drawn.filter((drawnValue) => drawnValue !== value).sort((a, b) => a - b),
    );
    expect(
      describeTreeView(await new TreeDrawing(page).view()),
      `${ctx}: once still, only the tree [${kept.join(', ')}] (pre-order) and its edges should be drawn; the deleted ${value} must stay hidden`,
    ).toEqual(restingTree(bstOf(kept)));
  });
});
