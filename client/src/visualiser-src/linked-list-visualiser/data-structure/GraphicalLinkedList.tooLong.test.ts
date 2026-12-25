// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CODE_CANVAS, CODE_CONTAINER, VISUALISER_CANVAS } from '@/visualiser-src/common/constants';
import { stubSvgLayout } from '@/test/svgLayout';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { VisualiserSession } from '@/visualiser/session';
import { findTopic } from '@/visualiser/topics';

// A list too long to record (step 5d in docs/structs-compiler.md, "Very
// long lists"), through VisualiserSession as the page drives it: Run on a
// list of 800 values from a link. Deleting the last node walks the whole
// list, and recording that reaches the 50 MB size limit (near 730 nodes), so
// the page refuses it with a message and nothing else changes. Prepend on
// the same list records a few steps, so it plays. Needs the instrumenter
// built first: `pnpm run instrumenter`.

const TOO_LONG = 'This list is too long to play that. Try a shorter one.';

/** 800 values, 0 to 99, as a link can hold them. */
const LONG = Array.from({ length: 800 }, (_, i) => (i * 37) % 100);

const LAST = String(LONG.length - 1);

stubSvgLayout({ groups: true });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) =>
    setTimeout(() => draw(performance.now()), 16)
  );
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  const id = (selector: string) => selector.replace(/^#/, '');
  document.body.innerHTML = `<svg id="${id(VISUALISER_CANVAS)}"></svg><svg id="${id(CODE_CANVAS)}"></svg><div id="${CODE_CONTAINER}"></div>`;
});

afterEach(() => {
  vi.advanceTimersByTime(1000);
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The linked list page's session, attached to `values` as a link opens it, drawn at once. */
const openList = (values: number[]) => {
  const topic = findTopic('linked-lists');
  if (!topic) throw new Error('The linked-lists topic is missing.');
  const session = new VisualiserSession();
  session.attach(topic.title, canvasThemes.light, [...values], undefined, true);
  return session;
};

/** Everything the page shows: its snapshot (playback, progress, step, code, last run), the values and both canvases. */
const shown = (session: VisualiserSession) => ({
  snapshot: session.getSnapshot(),
  data: session.data,
  drawing: document.querySelector(VISUALISER_CANVAS)!.innerHTML,
  code: document.querySelector(CODE_CANVAS)!.innerHTML,
});

/** What Run returns, or what it threw, so a throw reads as a wrong message. */
const runOn = (session: VisualiserSession, command: string, args: string[]) => {
  try {
    return session.run(command, args);
  } catch (error) {
    return `(Run threw: ${String(error)})`;
  }
};

/** Lets the animation play to its end. */
const playToTheEnd = (session: VisualiserSession) => {
  for (let i = 0; i < 200 && session.getSnapshot().playback === 'playing'; i += 1) {
    vi.advanceTimersByTime(500);
  }
};

describe('an operation whose recording reaches a limit', () => {
  it('is refused with the message, changes nothing, even mid-animation, and the next operation that fits plays', () => {
    const session = openList(LONG);
    const first = String(LONG[0]);
    expect(
      session.run('search', [first]),
      `search(${first}) on the 800 values: a normal operation, no message`
    ).toBe('');
    vi.advanceTimersByTime(300);
    const before = shown(session);
    expect(
      before.snapshot.playback,
      `search(${first}) on the 800 values, 300 ms in: still playing, the animation the refusal must leave alone`
    ).toBe('playing');

    const what = `on the 800 values with search(${first}) still playing: Run delete(${LAST}), the last node`;
    expect(runOn(session, 'delete', [LAST]), `${what}: the message under the boxes`).toBe(TOO_LONG);
    const after = shown(session);
    expect(
      after.snapshot,
      `${what}: the page's state (still playing, the same progress, step, code and last run, search(${first}))`
    ).toEqual(before.snapshot);
    expect(after.data, `${what}: the values`).toEqual(LONG);
    expect(after.drawing === before.drawing, `${what}: the drawing, unchanged`).toBe(true);
    expect(after.code, `${what}: the code panel's code canvas`).toBe(before.code);

    playToTheEnd(session);
    expect(
      {
        playback: session.getSnapshot().playback,
        lastRun: session.getSnapshot().lastRun,
        data: session.data,
      },
      `${what}, then the time to play on: search(${first}) plays to its end, still the last run, values unchanged`
    ).toEqual({ playback: 'complete', lastRun: before.snapshot.lastRun, data: LONG });

    expect(
      session.run('prepend', ['5']),
      `${what}, then prepend(5) on the same 800 values: it records a few steps, so no message`
    ).toBe('');
    session.finish();
    expect(session.data, 'the values after prepend(5)').toEqual([5, ...LONG]);
    session.dispose();
  }, 30_000);
});

describe('what never records anything for this check', () => {
  it('a delete of an index that isn’t in the list: no message, nothing plays, at once', () => {
    const session = openList(LONG);
    const started = performance.now();
    const message = session.run('delete', [String(LONG.length)]);
    const took = performance.now() - started;
    expect(message, `delete(${LONG.length}) on the 800 values, one past the end: the message`).toBe(
      ''
    );
    expect(
      { duration: session.getSnapshot().duration, data: session.data },
      `delete(${LONG.length}) on the 800 values: the timeline's duration, and the values`
    ).toEqual({ duration: 0, data: LONG });
    expect(
      took,
      `delete(${LONG.length}) on the 800 values took ${Math.round(took)} ms; recording its walk to the crash past the end takes over 2 s`
    ).toBeLessThan(1500);
    session.dispose();
  }, 30_000);

  it('runOperations, as Structs CRUMBS runs it: no message, and it plays at once', () => {
    const session = openList(LONG);
    const operations = JSON.stringify([{ kind: 'delete', index: LONG.length - 1 }]);
    const started = performance.now();
    const message = session.run('runOperations', [operations]);
    const took = performance.now() - started;
    expect(message, `runOperations(${operations}) on the 800 values: the message`).toBe('');
    expect(
      took,
      `runOperations(${operations}) on the 800 values took ${Math.round(took)} ms; recording delete(${LAST}) in linked_list.c takes over 2 s`
    ).toBeLessThan(1500);
    session.finish();
    expect(
      session.data,
      `runOperations(${operations}) on the 800 values, finished: the values`
    ).toEqual(LONG.slice(0, -1));
    session.dispose();
  }, 30_000);
});
