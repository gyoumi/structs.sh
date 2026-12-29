import type { Page } from '@playwright/test';
import { test, expect } from '../support/visualiser-test';
import { chainLink } from '../support/hash-table-chains';
import { EMPTY_LINK, HashTableStrategyPicker, STRATEGY_NAMES, type Strategy } from '../support/hash-table-strategy';
import { LONG_LIST } from '../support/list-runs';
import { beforeNextFrame, cameraMoves, describeCamera, hiddenParts, movesAwayFrom, nextStageView, probedBucket, probedOutOfView, sameCamera, settledStageView, stageViewsOfRun, watchCamera } from '../support/stage-camera';
import { StageGeometry } from '../support/stage-geometry';
import { watchFirstStep } from '../support/stage-pan';
import { parseStep } from '../support/transport-controls';
import type { VisualiserPage } from '../support/visualiser-page';

/**
 * Where the stage's camera looks on the pages with a smallest drawing size, linked lists and hash tables ("Looks and a
 * tidy", 11d in section 28 of docs/structs-compiler.md): a switch between a row and a column of buckets glides, unless the table is
 * empty, and a row is drawn full size; a drawing too wide beside a phone's zoom buttons goes under them when it fits there, and stays put;
 * and Skip to the end shows what the last step worked on. Panning at the smallest size is in smallest-drawing-size.spec.ts.
 *
 * CHAINED is 0 → 11 → 22 in bucket 0 and 10 → 21 in bucket 10, and ROW is 21 in 0, 12 in 1, 23 in 2, 34 in 4 and 10 in 10.
 */

const CHAINED = chainLink({ 0: [0, 11, 22], 10: [10, 21] });
const ROW = 's211223--34----------10';

const DESKTOP = { name: 'a 1440x900 desktop', use: { viewport: { width: 1440, height: 900 } } };
const phone = (width: number, height: number) => ({ name: `a ${width}x${height} phone`, use: { viewport: { width, height }, isMobile: true, hasTouch: true } });
const PHONE = phone(390, 844);
/** Tall enough for a whole column of buckets. */
const TALL = { name: 'a 1440x1700 desktop', use: { viewport: { width: 1440, height: 1700 } } };
/** Tall enough to draw a column above the smallest size, at about 0.59, and still well below a row's size, about 1.06. */
const TALLISH = { name: 'a 1500x1150 desktop', use: { viewport: { width: 1500, height: 1150 } } };

const namesOf = (parts: { name: string }[]) => parts.map(({ name }) => name);
const BUCKETS = Array.from({ length: 11 }, (_, b) => `bucket ${b}`);

for (const screen of [DESKTOP, TALLISH]) {
  test.describe(`on ${screen.name}`, () => {
    test.use(screen.use);

    test('a column that becomes a row is drawn bigger from step 1 to the end, all of it in view, and smaller again back at the clear step', async ({ page, visualiser }) => {
      const ctx = `/visualiser/hash-tables/${CHAINED} on ${screen.name}, "${STRATEGY_NAMES.linear}" in the picker`;
      await visualiser.open('hash-tables', CHAINED);
      await visualiser.transport.setSpeed(5);
      const column = (await settledStageView(page, `${ctx}, before it`)).camera.scale;
      await new HashTableStrategyPicker(page).choose('linear', ctx);
      await visualiser.transport.skipToEnd(ctx);
      const [end, start, ...steps] = await stageViewsOfRun(page, ctx);
      expect(start.view.camera.scale, `${ctx}, Back to the start: the scale of the column, as before the switch`).toBeCloseTo(column, 2);
      expect(end.view.camera.scale, `${ctx}, at the end: the row's scale should be well above the column's, ${column}`).toBeGreaterThan(column * 1.4);
      expect(
        steps.filter(({ view }) => Math.abs(view.camera.scale - end.view.camera.scale) > 0.05).map(({ at, view }) => `${at}: ${describeCamera(view)}`),
        `${ctx}: the steps at which the row isn't drawn at about the scale it has at the end, ${end.view.camera.scale}`,
      ).toEqual([]);
      expect(
        steps.flatMap(({ at, view }) => [
          ...(BUCKETS.every((bucket) => namesOf(view.table).includes(bucket)) ? [] : [`${at}: only ${namesOf(view.table).join(', ')} drawn`]),
          ...hiddenParts(view, view.table).map((problem) => `${at}: ${problem}`),
        ]),
        `${ctx}: at every step, all 11 buckets, and the arc and pointer when shown, should be in view`,
      ).toEqual([]);

      const back = `${ctx}, Back to the start, Next step, Previous step`;
      await visualiser.transport.rewind();
      const zoomedIn = await nextStageView(page, back);
      expect(zoomedIn.camera.scale, `${back}: step 1, before Previous step, should have the row's scale`).toBeGreaterThan(column * 1.4);
      await visualiser.transport.stepBack();
      await expect.poll(() => visualiser.transport.readout(), { message: `${back}: the readout` }).toMatch(/^Step 0 of /);
      expect((await settledStageView(page, back)).camera.scale, `${back}: the clear step shows the column, so it should have the column's scale again`).toBeCloseTo(column, 2);
    });
  });
}

test.describe(`a switch from a column to a row on ${DESKTOP.name}`, () => {
  test.use(DESKTOP.use);

  test('skipped to its end before the page draws a frame leaves the view a switch played to its end does', async ({ page, visualiser }) => {
    const ctx = `/visualiser/hash-tables/${CHAINED} on ${DESKTOP.name}, "${STRATEGY_NAMES.linear}" in the picker`;
    await page.clock.install();
    await visualiser.open('hash-tables', CHAINED);
    await visualiser.transport.setSpeed(5);
    await new HashTableStrategyPicker(page).choose('linear', ctx);
    await expect.poll(() => visualiser.transport.roundedProgress(ctx), { message: `${ctx}: the run should play to its end, 100` }).toBe(100);
    const played = await settledStageView(page, `${ctx}, played to its end`);

    const skipped = `${ctx}, then Skip to the end with no frame drawn in between`;
    await visualiser.open('hash-tables', CHAINED);
    await settledStageView(page, `${skipped}, before it`);
    await beforeNextFrame(page, async () => {
      await new HashTableStrategyPicker(page).choose('linear', skipped);
      await visualiser.transport.skipToEnd(skipped);
    });
    const view = await settledStageView(page, skipped);
    expect(sameCamera(view, played), `${skipped}: the camera should be where a run played to its end leaves it, ${describeCamera(played)}; it is at ${describeCamera(view)}`).toBe(true);
  });

  test('gone back to its clear step, then switched to another row, draws the row full size from step 0', async ({ page, visualiser }) => {
    const ctx = `/visualiser/hash-tables/${CHAINED} on ${DESKTOP.name}, "${STRATEGY_NAMES.linear}" in the picker, Back to the start, "${STRATEGY_NAMES.quadratic}" at 0.25×, paused`;
    await visualiser.open('hash-tables', CHAINED);
    const column = (await settledStageView(page, `${ctx}, before it`)).camera.scale;
    await new HashTableStrategyPicker(page).choose('linear', ctx);
    await visualiser.transport.skipToEnd(ctx);
    await visualiser.transport.rewind();
    expect((await settledStageView(page, ctx)).camera.scale, `${ctx}: before "${STRATEGY_NAMES.quadratic}", the clear step should have the column's scale, or this test checks nothing`).toBeCloseTo(column, 2);
    // At this speed step 0 lasts long enough to be paused in.
    await visualiser.transport.setSpeed(0.25);
    await new HashTableStrategyPicker(page).choose('quadratic', ctx);
    await visualiser.transport.pause();
    const views = [{ at: 'step 0', view: await settledStageView(page, ctx) }];
    expect(await visualiser.transport.readout(), `${ctx}: the readout where it was paused`).toMatch(/^Step 0 of /);
    views.push({ at: 'step 1', view: await nextStageView(page, `${ctx}, Next step`) });
    expect(
      views.filter(({ view }) => view.camera.scale < column * 1.4).map(({ at, view }) => `${at}: ${describeCamera(view)}`),
      `${ctx}: the steps at which the row isn't drawn well above the column's scale, ${column}`,
    ).toEqual([]);
    expect(
      views.flatMap(({ at, view }) => [
        ...(BUCKETS.every((bucket) => namesOf(view.table).includes(bucket)) ? [] : [`${at}: only ${namesOf(view.table).join(', ')} drawn`]),
        ...hiddenParts(view, view.table).map((problem) => `${at}: ${problem}`),
      ]),
      `${ctx}: all 11 buckets should be in view`,
    ).toEqual([]);
  });

  /** Switches to a row, goes back to the clear step, and takes Next step with the mouse held on the stage, moved by `by`. */
  const heldAsTheColumnGoes = async (page: Page, visualiser: VisualiserPage, by: [number, number]) => {
    const ctx = `/visualiser/hash-tables/${CHAINED} on ${DESKTOP.name}, "${STRATEGY_NAMES.linear}" in the picker, Back to the start, the stage pressed and moved by (${by.join(', ')}), Next step, let go`;
    await visualiser.open('hash-tables', CHAINED);
    await new HashTableStrategyPicker(page).choose('linear', ctx);
    await visualiser.transport.skipToEnd(ctx);
    await visualiser.transport.rewind();
    const before = await settledStageView(page, `${ctx}, before the press`);
    await new StageGeometry(page).hold(...by, async () => {
      await visualiser.transport.stepForwardByKey();
      await expect.poll(() => visualiser.transport.readout(), { message: `${ctx}: the readout while the stage is held` }).not.toMatch(/^Step 0 of /);
      await settledStageView(page, `${ctx}, while it is held`);
    });
    return { ctx, before, after: await settledStageView(page, ctx) };
  };

  test('a stage pressed but not dragged as the column goes is fitted to the row', async ({ page, visualiser }) => {
    const { ctx, before, after } = await heldAsTheColumnGoes(page, visualiser, [0, 0]);
    expect(after.camera.scale, `${ctx}: the row's scale should be well above the column's, ${before.camera.scale}`).toBeGreaterThan(before.camera.scale * 1.4);
    expect(hiddenParts(after, after.table), `${ctx}: every bucket should be in view`).toEqual([]);
  });

  test('a stage dragged as the column goes stays where it was dragged to', async ({ page, visualiser }) => {
    const { ctx, before, after } = await heldAsTheColumnGoes(page, visualiser, [60, 40]);
    const want = { ...before, camera: { ...before.camera, x: before.camera.x + 60, y: before.camera.y + 40 } };
    expect(sameCamera(after, want), `${ctx}: the camera should stay where it was dragged to, ${describeCamera(want)}; it is at ${describeCamera(after)}`).toBe(true);
  });

  test('a stage zoomed by hand since the switch keeps its view when the column has gone', async ({ page, visualiser }) => {
    const ctx = `/visualiser/hash-tables/${CHAINED} on ${DESKTOP.name}, "${STRATEGY_NAMES.linear}" in the picker, Back to the start, Zoom in`;
    await visualiser.open('hash-tables', CHAINED);
    await new HashTableStrategyPicker(page).choose('linear', ctx);
    await visualiser.transport.skipToEnd(ctx);
    await visualiser.transport.rewind();
    await new StageGeometry(page).clickZoomIn(ctx);
    const zoomed = await settledStageView(page, ctx);
    const next = await nextStageView(page, `${ctx}, Next step`);
    expect(describeCamera(next), `${ctx}, Next step: the camera should stay where the user put it`).toBe(describeCamera(zoomed));
  });
});

const GLIDES: { screen: typeof DESKTOP; link: string; to: Strategy; what: string }[] = [
  { screen: DESKTOP, link: CHAINED, to: 'linear', what: 'a column that becomes a row' },
  { screen: DESKTOP, link: ROW, to: 'chaining', what: 'a row that becomes a column' },
  { screen: TALL, link: CHAINED, to: 'linear', what: 'a column that becomes a row' },
  { screen: TALL, link: ROW, to: 'chaining', what: 'a row that becomes a column' },
  { screen: PHONE, link: CHAINED, to: 'linear', what: 'a column that becomes a row' },
  { screen: PHONE, link: ROW, to: 'chaining', what: 'a row that becomes a column' },
];
for (const { screen, link, to, what } of GLIDES) {
  test.describe(`on ${screen.name}`, () => {
    test.use(screen.use);

    test(`${what} is glided to, not jumped to`, async ({ page, visualiser }) => {
      const ctx = `/visualiser/hash-tables/${link} on ${screen.name}, "${STRATEGY_NAMES[to]}" in the picker at 0.25×, paused, then Next step`;
      await visualiser.open('hash-tables', link);
      // At this speed the clear step lasts long enough to be paused in.
      await visualiser.transport.setSpeed(0.25);
      const before = await settledStageView(page, ctx);
      const moves = await watchCamera(page);
      await new HashTableStrategyPicker(page).choose(to, ctx);
      await visualiser.transport.pause();
      const after = await nextStageView(page, ctx);
      expect(sameCamera(before, after), `${ctx}: the camera should have moved from ${describeCamera(before)}, or this test checks nothing`).toBe(false);
      const seen = await moves();
      expect(
        seen.map(({ how }) => how),
        `${ctx}: how the stage made each of its moves, which should all glide from where it was: ${JSON.stringify(seen)}`,
      ).toEqual(seen.map(() => 'glides'));
    });
  });
}

for (const { from, to } of [{ from: 'chaining', to: 'linear' }, { from: 'linear', to: 'chaining' }] as const) {
  test.describe(`on ${DESKTOP.name}`, () => {
    test.use(DESKTOP.use);

    test(`an empty table is fitted at once, with no glide, when it goes from ${STRATEGY_NAMES[from].toLowerCase()} to ${STRATEGY_NAMES[to].toLowerCase()}`, async ({ page, visualiser }) => {
      const ctx = `/visualiser/hash-tables/${EMPTY_LINK[from]} on ${DESKTOP.name}, "${STRATEGY_NAMES[to]}" in the picker`;
      await visualiser.open('hash-tables', EMPTY_LINK[from]);
      const before = await settledStageView(page, `${ctx}, before it`);
      const moves = await watchCamera(page);
      await new HashTableStrategyPicker(page).choose(to, ctx);
      await expect
        .poll(async () => sameCamera(before, await settledStageView(page, ctx)), { message: `${ctx}: whether the camera is still where it was, ${describeCamera(before)}` })
        .toBe(false);
      const seen = await moves();
      expect(seen.map(({ how }) => how), `${ctx}: how the stage made each of its moves. There is no run, so the new drawing replaces the old one at once: ${JSON.stringify(seen)}`).toEqual(seen.map(() => 'jumps'));
    });
  });
}

for (const screen of [DESKTOP, PHONE]) {
  test.describe(`on ${screen.name}`, () => {
    test.use(screen.use);

    test('a switch that keeps the row does not move the camera, from before it to its end', async ({ page, visualiser }) => {
      const ctx = `/visualiser/hash-tables/${ROW} on ${screen.name}, "${STRATEGY_NAMES.quadratic}" in the picker`;
      await visualiser.open('hash-tables', ROW);
      await visualiser.transport.setSpeed(5);
      const before = { at: 'before the switch', view: await settledStageView(page, `${ctx}, before it`) };
      const moves = await watchCamera(page);
      await new HashTableStrategyPicker(page).choose('quadratic', ctx);
      await visualiser.transport.skipToEnd(ctx);
      const views = await stageViewsOfRun(page, ctx);
      expect(cameraMoves([before, ...views]), `${ctx}: where the camera isn't where it was before the switch`).toEqual([]);
      expect(movesAwayFrom(before.view, await moves()), `${ctx}: the moves the camera made away from ${describeCamera(before.view)}, where it was before the switch, though it may have come back`).toEqual([]);
    });

    test('a switch that keeps the row keeps a view zoomed by hand', async ({ page, visualiser }) => {
      const ctx = `/visualiser/hash-tables/${ROW} on ${screen.name}, Zoom in, then "${STRATEGY_NAMES.double}" in the picker, to its end`;
      await visualiser.open('hash-tables', ROW);
      await new StageGeometry(page).clickZoomIn(ctx);
      const zoomed = await settledStageView(page, `${ctx}, before the switch`);
      await new HashTableStrategyPicker(page).choose('double', ctx);
      await visualiser.transport.skipToEnd(ctx);
      expect(describeCamera(await settledStageView(page, ctx)), `${ctx}: the camera should stay where the user put it`).toBe(describeCamera(zoomed));
    });

    test('Clear and New still go to the new drawing at once', async ({ page, visualiser }) => {
      const ctx = `/visualiser/hash-tables/${CHAINED} on ${screen.name}, Zoom in`;
      await visualiser.open('hash-tables', CHAINED);
      for (const { name, press } of [
        { name: 'Clear', press: () => visualiser.clear() },
        { name: 'New hash table', press: () => visualiser.createNew() },
      ]) {
        await new StageGeometry(page).clickZoomIn(ctx);
        await settledStageView(page, `${ctx}, before ${name}`);
        const moves = await watchCamera(page);
        await press();
        await settledStageView(page, `${ctx}, then ${name}`);
        const seen = await moves();
        expect(seen.map(({ how }) => how), `${ctx}, then ${name}: how the stage moved to the new table, which should be at once: ${JSON.stringify(seen)}`).toContain('jumps');
        expect(seen.filter(({ how }) => how !== 'jumps'), `${ctx}, then ${name}: the stage's moves that weren't at once`).toEqual([]);
      }
    });
  });
}

const ROWS_ON_PHONES: { screen: typeof DESKTOP; strategy: Exclude<Strategy, 'chaining'>; prefix: string }[] = [
  ...[PHONE, phone(375, 667), phone(360, 740)].map((screen) => ({ screen, strategy: 'linear' as const, prefix: 's' })),
  { screen: phone(360, 740), strategy: 'quadratic', prefix: 'q' },
  { screen: phone(360, 740), strategy: 'double', prefix: 'd' },
];
for (const { screen, strategy, prefix } of ROWS_ON_PHONES) {
  test.describe(`on ${screen.name}`, () => {
    test.use(screen.use);

    test(`an insert that goes round the end under ${STRATEGY_NAMES[strategy].toLowerCase()} shows all 11 buckets and the arc at every step, and the camera never moves`, async ({ page, visualiser }) => {
      // 1 in bucket 1 and 10 in bucket 10, which 21 looks at first.
      const link = `${prefix}--01${'-'.repeat(16)}10`;
      const ctx = `/visualiser/hash-tables/${link} on ${screen.name}, insert(21)`;
      await visualiser.open('hash-tables', link);
      await visualiser.transport.setSpeed(5);
      const opened = { at: 'just opened', view: await settledStageView(page, `${ctx}, before it`) };
      await visualiser.runToEnd('insert', 21);
      const run = await stageViewsOfRun(page, ctx);
      const views = [opened, ...run];
      expect(views.some(({ view }) => namesOf(view.table).includes('arc')), `${ctx}: the wrap arc should show at a step or more, or this test doesn't check it`).toBe(true);
      expect(
        views.flatMap(({ at, view }) => [
          ...(BUCKETS.every((bucket) => namesOf(view.table).includes(bucket)) ? [] : [`${at}: only ${namesOf(view.table).join(', ')} drawn`]),
          ...hiddenParts(view, view.table).map((problem) => `${at}: ${problem}`),
        ]),
        `${ctx}: all 11 buckets, and the arc and pointer when shown, should be wholly on the stage and clear of the zoom buttons all through`,
      ).toEqual([]);
      expect(cameraMoves(run), `${ctx}: where the camera isn't where it is at the end of the run`).toEqual([]);
      // Up and down it is centred on what is drawn, and the insert leaves its pointer under the row.
      expect(Math.abs(opened.view.camera.x - run[0].view.camera.x), `${ctx}: how far the run moved the row sideways, in px`).toBeLessThanOrEqual(1);
    });
  });
}

test.describe(`on ${phone(320, 568).name}`, () => {
  test.use(phone(320, 568).use);

  test('a row of buckets, too wide for it, is still panned from bucket to bucket', async ({ page, visualiser }) => {
    const link = `s--01${'-'.repeat(16)}10`;
    const ctx = `/visualiser/hash-tables/${link} on ${phone(320, 568).name}, insert(21)`;
    await visualiser.open('hash-tables', link);
    await visualiser.runToEnd('insert', 21);
    const steps = (await stageViewsOfRun(page, ctx)).slice(1);
    const probed = steps.map(({ view }) => probedBucket(view)).filter((bucket) => bucket !== null);
    expect([...new Set(probed)], `${ctx}: the buckets the pointer went to, in order`).toEqual(['bucket 10', 'bucket 0']);
    expect(probedOutOfView(steps), `${ctx}: each bucket should be in view by the time the pointer moves to it; received those that weren't`).toEqual([]);
    expect(cameraMoves(steps), `${ctx}: buckets 10 and 0 can't both be in view, so the stage should have panned between them`).not.toEqual([]);
  });
});

test.describe(`a list of 6 nodes on ${PHONE.name}`, () => {
  test.use(PHONE.use);
  const SIX = [10, 20, 30, 40, 50, 60];

  test('is wholly in view, in the middle of the stage, and a search leaves it there', async ({ page, visualiser }) => {
    const ctx = `/visualiser/linked-lists [${SIX.join(', ')}] on ${PHONE.name}`;
    await visualiser.open('linked-lists', SIX);
    await visualiser.transport.setSpeed(5);
    const opened = await settledStageView(page, ctx);
    expect(opened.shapes.filter(({ name }) => name.includes('(circle')), `${ctx}: the nodes drawn`).toHaveLength(SIX.length);
    expect(hiddenParts(opened, opened.shapes), `${ctx}: every shape should be wholly on the stage and clear of the zoom buttons`).toEqual([]);
    const gaps = [Math.min(...opened.shapes.map(({ box }) => box.left)), opened.room.right - Math.max(...opened.shapes.map(({ box }) => box.right))];
    expect(Math.abs(gaps[0] - gaps[1]), `${ctx}: the room left of the list and right of it, ${JSON.stringify(gaps)}, should be the same to 3px`).toBeLessThanOrEqual(3);

    const searched = `${ctx}, search(60)`;
    await visualiser.runToEnd('search', 60);
    const views = await stageViewsOfRun(page, searched);
    expect(cameraMoves([{ at: 'just opened', view: opened }, ...views]), `${searched}: where the camera isn't where it was when the list opened`).toEqual([]);
    expect(views.flatMap(({ at, view }) => hiddenParts(view, view.shapes).map((problem) => `${at}: ${problem}`)), `${searched}: every shape should be in view at every step`).toEqual([]);
  });

  test('a seventh node, which there is no room for, is in view as it appears', async ({ page, visualiser }) => {
    const ctx = `/visualiser/linked-lists [${SIX.join(', ')}] on ${PHONE.name}, append(70)`;
    await page.clock.install();
    await visualiser.open('linked-lists', SIX);
    const { framesInside, panned, last } = await watchFirstStep(page, 70, () => visualiser.run('append', 70), ctx);
    expect(
      framesInside,
      `${ctx}: frames of the first step with 70 painted (at least half faded in) and wholly inside the stage. Of ${panned.length} frames, the last had the node and stage from left to right at ${JSON.stringify(last)}`,
    ).toBeGreaterThan(0);
  });
});

const BOTTOM = [10, 21, 32, 43, 54, 65, 76, 87];
for (const screen of [DESKTOP, PHONE]) {
  test.describe(`Skip to the end on ${screen.name}`, () => {
    test.use(screen.use);

    test('from step 3 of an append to a 20-node list shows the new node, and Fit to screen stays there', async ({ page, visualiser }) => {
      const ctx = `/visualiser/linked-lists of ${LONG_LIST.length} nodes on ${screen.name}, append(40), step 3`;
      await visualiser.open('linked-lists', LONG_LIST);
      await visualiser.runToEnd('append', 40);
      await visualiser.transport.rewind();
      for (let step = 1; step <= 3; step += 1) await nextStageView(page, `${ctx}, Next step ${step}`);
      const stage = new StageGeometry(page);
      const early = (await stage.settled(ctx)).nodes.find(({ value }) => value === 40);
      expect(early?.inside, `${ctx}: the walk is near the head, so the new node, 40, should be off the stage, or this test checks nothing`).toBe(false);

      const skipped = `${ctx}, Skip to the end`;
      await visualiser.transport.skipToEnd(skipped);
      const view = await settledStageView(page, skipped);
      const added = (await stage.settled(skipped)).nodes.find(({ value }) => value === 40);
      expect(added?.inside, `${skipped}: whether the new node is wholly inside the stage; it is at ${JSON.stringify(added)}`).toBe(true);

      await page.getByRole('button', { name: 'Fit to screen', exact: true }).click();
      const fitted = await settledStageView(page, `${skipped}, Fit to screen`);
      expect(sameCamera(view, fitted), `${skipped}, Fit to screen: the camera should stay at ${describeCamera(view)}; it is at ${describeCamera(fitted)}`).toBe(true);
    });

    test('as the last node of a 20-node list is deleted leaves the new last node at the end of the stage', async ({ page, visualiser }) => {
      const last = LONG_LIST.length - 1;
      const ctx = `/visualiser/linked-lists of ${LONG_LIST.length} nodes on ${screen.name}, delete(${last}), 93% of the way through`;
      await visualiser.open('linked-lists', LONG_LIST);
      await visualiser.runToEnd('delete', last);
      await visualiser.transport.seek(0.93, ctx);
      const { step, of } = parseStep(await visualiser.transport.readout()) ?? { step: 0, of: 0 };
      expect(of - step, `${ctx}: steps left, at step ${step} of ${of}; from one away it is no skip`).toBeGreaterThan(1);
      const stage = new StageGeometry(page);
      const before = (await stage.settled(ctx)).nodes.at(-1);
      expect(before, `${ctx}: the last node, ${LONG_LIST[last]}, should still be there and in view, or this test checks nothing`).toMatchObject({ value: LONG_LIST[last], inside: true });

      const skipped = `${ctx}, Skip to the end`;
      await visualiser.transport.skipToEnd(skipped);
      const { nodes } = await stage.settled(skipped);
      expect(nodes.map(({ value }) => value), `${skipped}: the nodes drawn, left to right`).toEqual(LONG_LIST.slice(0, last));
      const [was, is] = [before?.x ?? NaN, nodes.at(-1)?.x ?? NaN];
      expect(Math.abs(is - was), `${skipped}: pixels between the middle of the new last node, ${LONG_LIST[last - 1]}, at x ${is}, and where the deleted one was, at x ${was}; further left leaves empty stage past the end, further right hides the end`).toBeLessThan(3);
    });

    test('from step 2 of an append to a chain of 8 shows the new node, and Fit to screen stays there', async ({ page, visualiser, hashChains }) => {
      const link = chainLink({ 0: [0, 11, 22], 10: BOTTOM });
      const ctx = `/visualiser/hash-tables/${link} on ${screen.name}, insert(98), step 2`;
      await visualiser.open('hash-tables', link);
      await visualiser.runToEnd('insert', 98);
      await visualiser.transport.rewind();
      for (let step = 1; step <= 2; step += 1) await nextStageView(page, `${ctx}, Next step ${step}`);

      const skipped = `${ctx}, Skip to the end`;
      await visualiser.transport.skipToEnd(skipped);
      const view = await settledStageView(page, skipped);
      const { nodes, visible } = await hashChains.screenGeometry(skipped);
      const added = nodes.find(({ key }) => key === '98');
      expect(added, `${skipped}: 98 should be drawn, among ${nodes.map(({ key }) => key).join(', ')}`).toBeDefined();
      expect(
        added && added.box.left >= visible.left - 1 && added.box.right <= visible.right + 1 && added.box.top >= visible.top - 1 && added.box.bottom <= visible.bottom + 1,
        `${skipped}: whether the new node, at ${JSON.stringify(added?.box)}, is inside the stage's visible area, ${JSON.stringify(visible)}`,
      ).toBe(true);

      await page.getByRole('button', { name: 'Fit to screen', exact: true }).click();
      const fitted = await settledStageView(page, `${skipped}, Fit to screen`);
      expect(sameCamera(view, fitted), `${skipped}, Fit to screen: the camera should stay at ${describeCamera(view)}; it is at ${describeCamera(fitted)}`).toBe(true);
    });
  });
}
