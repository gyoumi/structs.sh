import { test, expect } from '../support/test';
import type { DebuggerPage, DrawnPicture } from '../support/debugger-page';

// Two ways to look at a step other than stepping (docs/structs-compiler.md,
// sections 11 and 12): jumping on the debugger's step slider, and unlocking,
// zooming and panning its canvas, with a tree above a list. The program is
// e2e/programs/tree_and_list.c; the debugger stops before each line runs.

/** How far apart, in pixels, the same node can be drawn in two readings and still count as one place. */
const SAME_PLACE_PX = 2;

type Place = { label: string; x: number; y: number };

const showPlaces = (places: Place[]) => places.map(({ label, x, y }) => `${label}@${x},${y}`).join(' ') || '(none)';

/** A picture for messages: tree nodes, edges and names, then list nodes. */
const showPicture = ({ tree, list }: DrawnPicture) =>
  `tree ${showPlaces(tree.nodes)}; edges ${tree.edges.join(' ') || '(none)'}; names ${
    tree.names.map(({ name, node }) => `${name}→${node}`).join(' ') || '(none)'
  }; list ${showPlaces(list)}`;

/** What differs between two lists of places, matched in order of x then y. */
const placeDifferences = (what: string, expected: Place[], actual: Place[], offset = { x: 0, y: 0 }) => {
  if (expected.map(({ label }) => label).join() !== actual.map(({ label }) => label).join()) {
    return [`${what}: labels ${expected.map(({ label }) => label).join(' ')} expected, ${actual.map(({ label }) => label).join(' ')} drawn`];
  }
  return expected.flatMap((place, i) => {
    const dx = actual[i].x - place.x - offset.x;
    const dy = actual[i].y - place.y - offset.y;
    return Math.abs(dx) <= SAME_PLACE_PX && Math.abs(dy) <= SAME_PLACE_PX
      ? []
      : [`${what} ${place.label}: expected at ${place.x + offset.x},${place.y + offset.y}, drawn at ${actual[i].x},${actual[i].y}`];
  });
};

/** What differs between two pictures: nodes and their places (moved by `offset`), edges and names. */
const pictureDifferences = (expected: DrawnPicture, actual: DrawnPicture, offset = { x: 0, y: 0 }) => [
  ...placeDifferences('tree node', expected.tree.nodes, actual.tree.nodes, offset),
  ...placeDifferences('list node', expected.list, actual.list, offset),
  ...(expected.tree.edges.join() === actual.tree.edges.join() ? [] : [`tree edges: expected ${expected.tree.edges.join(' ')}, drawn ${actual.tree.edges.join(' ')}`]),
  ...(JSON.stringify(expected.tree.names) === JSON.stringify(actual.tree.names)
    ? []
    : [`names: expected ${JSON.stringify(expected.tree.names)}, drawn ${JSON.stringify(actual.tree.names)}`]),
];

const placeOf = (places: Place[], label: string) => {
  const found = places.find((place) => place.label === label);
  if (!found) throw new Error(`no node ${label} drawn among ${showPlaces(places)}`);
  return found;
};

const distance = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y);

/** The picture and the highlighted line as stepping left them. */
const snapshot = async (debuggerPage: DebuggerPage) => ({
  line: await debuggerPage.currentLine(),
  picture: await debuggerPage.settledPicture(),
});

/**
 * Steps forward until the session ends, reading the picture and line at each
 * step of `wanted` on the way, by the step the slider shows.
 */
const stepToEndReading = async (debuggerPage: DebuggerPage, wanted: number[]) => {
  const stepped = new Map<number, Awaited<ReturnType<typeof snapshot>>>();
  const readIfWanted = async () => {
    const step = await debuggerPage.view.stepShown();
    if (wanted.includes(step)) stepped.set(step, await snapshot(debuggerPage));
  };
  await readIfWanted();
  while (await debuggerPage.stepForward()) await readIfWanted();
  return stepped;
};

test.describe('the debugger’s slider and canvas', () => {
  test('tree_and_list.c: jumping on the slider draws what stepping drew, forward, back, to the first and to the last step', async ({
    debuggerPage,
  }) => {
    await debuggerPage.openProgram('tree_and_list.c');
    await debuggerPage.startSession();
    const { view } = debuggerPage;

    const wanted = [0, 5, 14];
    const stepped = await stepToEndReading(debuggerPage, wanted);
    const last = await view.lastStep();
    expect(await view.stepShown(), 'tree_and_list.c stepped to the end: the slider is on its last step').toBe(last);
    expect(last, `tree_and_list.c: the last step is past every step this test jumps to (${wanted.join(', ')})`).toBeGreaterThan(Math.max(...wanted));
    stepped.set(last, await snapshot(debuggerPage));
    expect([...stepped.keys()].sort((a, b) => a - b), 'tree_and_list.c: the steps whose drawing was read while stepping').toEqual([...wanted, last]);

    const jumps: [number, string][] = [
      [0, 'to the first step, from the last'],
      [14, 'forward by 14 steps, from the first'],
      [5, 'back by 9 steps'],
      [last, 'to the last step'],
    ];
    for (const [step, how] of jumps) {
      await view.jumpTo(step);
      const jumped = await snapshot(debuggerPage);
      const expected = stepped.get(step)!;
      const where = `tree_and_list.c, jumped on the slider ${how} (step ${step} of 0..${last})`;
      expect.soft(jumped.line, `${where}: the line highlighted, as when stepping there`).toBe(expected.line);
      expect
        .soft(
          pictureDifferences(expected.picture, jumped.picture),
          `${where}: what differs from the drawing stepping left there.\n  stepped: ${showPicture(expected.picture)}\n  jumped:  ${showPicture(jumped.picture)}`,
        )
        .toEqual([]);
    }
    expect(debuggerPage.consoleErrors(), 'tree_and_list.c stepped to the end and jumped about: console errors').toEqual([]);
  });

  test('tree_and_list.c: unlocked, the wheel zooms and a drag pans the tree and the list together, and locking goes back', async ({
    debuggerPage,
  }) => {
    await debuggerPage.openProgram('tree_and_list.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(41);
    const { view } = debuggerPage;
    const where = 'tree_and_list.c line 41 (tree 10, 20, 30 above the list 1 -> 2 -> 3)';

    const start = await debuggerPage.settledPicture();
    expect(await view.isLocked(), `${where}: the canvas starts locked`).toBe(true);
    expect(await view.zoomShown(), `${where}: the zoom the canvas starts at`).toBe('100%');

    await view.wheel(3);
    const lockedWheel = await debuggerPage.settledPicture();
    expect(await view.zoomShown(), `${where}, locked, after 3 turns of the wheel: the zoom`).toBe('100%');
    expect(
      pictureDifferences(start, lockedWheel),
      `${where}, locked, after 3 turns of the wheel: what moved.\n  before: ${showPicture(start)}\n  after:  ${showPicture(lockedWheel)}`,
    ).toEqual([]);

    await view.setLocked(false);
    await view.wheel(4);
    const zoomed = await debuggerPage.settledPicture();
    expect(await view.zoomShown(), `${where}, unlocked, after 4 turns of the wheel up: the zoom`).toBe('119%');
    const pairs: [string, Place, Place, Place, Place][] = [
      ['tree 10 to tree 30', placeOf(start.tree.nodes, '10'), placeOf(start.tree.nodes, '30'), placeOf(zoomed.tree.nodes, '10'), placeOf(zoomed.tree.nodes, '30')],
      ['list 1 to list 3', placeOf(start.list, '1'), placeOf(start.list, '3'), placeOf(zoomed.list, '1'), placeOf(zoomed.list, '3')],
      ['tree 20 to list 1', placeOf(start.tree.nodes, '20'), placeOf(start.list, '1'), placeOf(zoomed.tree.nodes, '20'), placeOf(zoomed.list, '1')],
    ];
    const growth = pairs.map(([pair, a, b, c, d]) => ({ pair, times: Math.round((distance(c, d) / distance(a, b)) * 100) / 100 }));
    const zoomContext = `${where}, zoomed to 119%: how many times further apart each pair of nodes is than at 100%, ${JSON.stringify(growth)}.\n  at 100%: ${showPicture(start)}\n  zoomed:  ${showPicture(zoomed)}`;
    for (const { pair, times } of growth) {
      expect.soft(Math.abs(times - growth[0].times), `${zoomContext}. ${pair}: grew as much as tree 10 to tree 30, within 0.03`).toBeLessThanOrEqual(0.03);
      expect.soft(times, `${zoomContext}. ${pair}: grew`).toBeGreaterThan(1.1);
    }

    await view.drag(-120, -60);
    const panned = await debuggerPage.settledPicture();
    const moved = {
      x: placeOf(panned.tree.nodes, '20').x - placeOf(zoomed.tree.nodes, '20').x,
      y: placeOf(panned.tree.nodes, '20').y - placeOf(zoomed.tree.nodes, '20').y,
    };
    const panContext = `${where}, zoomed, then dragged 120 left and 60 up: tree 20 moved by ${moved.x},${moved.y}.\n  before: ${showPicture(zoomed)}\n  after:  ${showPicture(panned)}`;
    expect.soft(moved.x < -20 && moved.y < -10, `${panContext}. The drawing moves the way it's dragged, left and up`).toBe(true);
    expect.soft(pictureDifferences(zoomed, panned, moved), `${panContext}. Every node, of the tree and of the list, moved as tree 20 did`).toEqual([]);

    await view.setLocked(true);
    const relocked = await debuggerPage.settledPicture();
    expect.soft(await view.zoomShown(), `${where}, locked again: the zoom`).toBe('100%');
    expect.soft(
      pictureDifferences(start, relocked),
      `${where}, locked again after zooming and panning: what differs from the view it started with.\n  started: ${showPicture(start)}\n  locked:  ${showPicture(relocked)}`,
    ).toEqual([]);
    expect(debuggerPage.consoleErrors(), 'tree_and_list.c zoomed with the wheel, panned and locked again: console errors').toEqual([]);
  });
});
