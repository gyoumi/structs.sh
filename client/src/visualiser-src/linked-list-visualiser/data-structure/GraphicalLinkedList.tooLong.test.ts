// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { CODE_CANVAS, CODE_CONTAINER, VISUALISER_CANVAS } from '@/visualiser-src/common/constants';
import { stubSvgLayout } from '@/test/svgLayout';
import { shownError, snapshotWithoutError } from '@/test/operationError';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { VisualiserSession } from '@/visualiser/session';
import { findTopic } from '@/visualiser/topics';
import { openLinkedList, type LinkedListProgram } from '../c/linkedListProgram';

// A list too long to record (step 5d in docs/structs-compiler.md, "Very
// long lists"), through VisualiserSession as the page drives it: Run on a
// list of 800 values from a link. Deleting the last node walks the whole
// list, and recording that reaches the 50 MB size limit (near 730 nodes), so
// the page refuses it with a message and nothing else changes. Prepend on
// the same list records a few steps, so it plays. Needs the instrumenter
// built first: `pnpm run instrumenter`.
//
// The clock. Fake timers stop performance.now(), the clock svg.js's timelines
// read, so a check that blocks the page would take no time. In a browser it
// takes seconds, and the clock moves meanwhile while no frame runs. So the
// program's isTooLong is wrapped (it still runs for real) and the real time it
// takes is added to performance.now(), without firing any timer. The wrapper
// also counts the calls, so a check that should never record can be seen not
// to.

const TOO_LONG = 'This list is too long to play that. Try a shorter one.';

/** 800 values, 0 to 99, as a link can hold them. */
const LONG = Array.from({ length: 800 }, (_, i) => (i * 37) % 100);

const LAST = String(LONG.length - 1);

stubSvgLayout({ groups: true });

/** The real clock, read before fake timers replace it. */
const realNow = performance.now.bind(performance);

/** The real time spent in isTooLong so far, added to the fake performance.now(). */
let blocked = 0;

/** The program's isTooLong, called through, adding its real time to the page's clock. */
let checks: MockInstance<LinkedListProgram['isTooLong']>;

/**
 * Frames asked for and not drawn yet. A browser never drops one, but fake
 * timers drop their timeouts at the end of a test, and svg.js then waits
 * forever for a frame it asked for. So any left are drawn in the next test.
 */
const frames = new Map<number, FrameRequestCallback>();
let nextFrame = 0;
const drawSoon = (id: number) =>
  setTimeout(() => {
    const draw = frames.get(id);
    if (frames.delete(id)) draw?.(performance.now());
  }, 16);

beforeEach(() => {
  vi.useFakeTimers();
  blocked = 0;
  const fakeNow = performance.now.bind(performance);
  vi.spyOn(performance, 'now').mockImplementation(() => fakeNow() + blocked);
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => {
    nextFrame += 1;
    frames.set(nextFrame, draw);
    drawSoon(nextFrame);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  [...frames.keys()].forEach(drawSoon);
  const program = openLinkedList();
  const isTooLong = program.isTooLong.bind(program);
  checks = vi.spyOn(program, 'isTooLong').mockImplementation((operation, values, ...args) => {
    const started = realNow();
    try {
      return isTooLong(operation, values, ...args);
    } finally {
      blocked += realNow() - started;
    }
  });
  const id = (selector: string) => selector.replace(/^#/, '');
  document.body.innerHTML = `<svg id="${id(VISUALISER_CANVAS)}"></svg><svg id="${id(CODE_CANVAS)}"></svg><div id="${CODE_CONTAINER}"></div>`;
});

afterEach(() => {
  vi.advanceTimersByTime(1000);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The linked list page's session, attached to `values` as a link opens it, drawn at once. */
const openList = (values: number[]) => {
  const topic = findTopic('linked-lists');
  if (!topic) throw new Error('The linked-lists topic is missing.');
  const session = new VisualiserSession();
  session.attach(topic.title, canvasThemes.light, [...values], undefined, true);
  return session;
};

/** Everything the page shows, but for the error: its snapshot (playback, progress, step, code, last run), the values and both canvases. */
const shown = (session: VisualiserSession) => ({
  snapshot: snapshotWithoutError(session.getSnapshot()),
  data: session.data,
  drawing: document.querySelector(VISUALISER_CANVAS)!.innerHTML,
  code: document.querySelector(CODE_CANVAS)!.innerHTML,
});

/** Where the playback is, as the transport shows it: playing or not, the step, and the time in ms. */
const position = (session: VisualiserSession) => {
  const { playback, step, progress, duration } = session.getSnapshot();
  return { playback, step, time: Math.round((progress * duration) / 100) };
};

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

/** Three frames: shortly after the refusal. */
const FRAMES = 48;

/** The most timeline time three frames can show at the page's default speed (0.5), with room to spare. */
const SHORTLY = 100;

/** search(the third value): 7 steps, the animation the refusal interrupts. */
const THIRD = String(LONG[2]);

/**
 * Runs delete(LAST) on the 800 values while search(THIRD) is where `before`
 * says, checks the message and the real time it blocked, lets three frames
 * pass, and returns where the playback is then.
 */
const refuse = (session: VisualiserSession, what: string) => {
  const blockedBefore = blocked;
  expect(runOn(session, 'delete', [LAST]), `${what}: the message under the boxes`).toBe(TOO_LONG);
  const took = Math.round(blocked - blockedBefore);
  vi.advanceTimersByTime(FRAMES);
  return { took, after: position(session) };
};

describe('an operation whose recording reaches a limit', () => {
  it('is refused with the message, changes nothing, even mid-animation, and the next operation that fits plays', () => {
    const session = openList(LONG);
    expect(
      session.run('search', [THIRD]),
      `search(${THIRD}) on the 800 values: a normal operation, no message`
    ).toBe('');
    vi.advanceTimersByTime(300);
    const before = shown(session);
    expect(
      before.snapshot.playback,
      `search(${THIRD}) on the 800 values, 300 ms in: still playing, the animation the refusal must leave alone`
    ).toBe('playing');

    const what = `on the 800 values with search(${THIRD}) playing: Run delete(${LAST}), the last node`;
    expect(runOn(session, 'delete', [LAST]), `${what}: the message under the boxes`).toBe(TOO_LONG);
    const after = shown(session);
    expect(
      after.snapshot,
      `${what}: the page's state (still playing, the same progress, step, code and last run, search(${THIRD}))`
    ).toEqual(before.snapshot);
    expect(session.getSnapshot().operationError, `${what}: the error the page shows`).toEqual(
      shownError('delete', TOO_LONG)
    );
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
      `${what}, then the time to play on: search(${THIRD}) plays to its end, still the last run, values unchanged`
    ).toEqual({ playback: 'complete', lastRun: before.snapshot.lastRun, data: LONG });

    expect(
      session.run('prepend', ['5']),
      `${what}, then prepend(5) on the same 800 values: it records a few steps, so no message`
    ).toBe('');
    expect(
      session.getSnapshot().operationError,
      `${what}, then prepend(5), which runs: no error left showing`
    ).toEqual({ status: 'none' });
    session.finish();
    expect(session.data, 'the values after prepend(5)').toEqual([5, ...LONG]);
    session.dispose();
  }, 30_000);
});

describe('an animation the refusal interrupts waits, and carries on from where it was', () => {
  it('playing: shortly after, it is a few frames on, at the same step, and it still plays to its end', () => {
    const session = openList(LONG);
    session.run('search', [THIRD]);
    vi.advanceTimersByTime(300);
    const before = position(session);
    const what = `search(${THIRD}) on the 800 values, playing at ${JSON.stringify(before)}: Run delete(${LAST})`;
    const { took, after } = refuse(session, what);
    expect(
      { playing: after.playback, step: after.step, moved: after.time - before.time <= SHORTLY },
      `${what}, refused after blocking the page for ${took} ms (added to the page's clock, as a browser's clock moves while it is blocked), then ${FRAMES} ms of frames: still playing, at the same step, at most ${SHORTLY} ms on, not ${took} ms × the speed. Now ${JSON.stringify(after)}`
    ).toEqual({ playing: 'playing', step: before.step, moved: true });
    playToTheEnd(session);
    expect(
      position(session).playback,
      `${what}, then the time to play on: search(${THIRD}) reaches its end`
    ).toBe('complete');
    session.dispose();
  }, 30_000);

  it('playing one step (Next step): shortly after, it is at the same step, and it stops at the end of that one step', () => {
    const session = openList(LONG);
    session.run('search', [THIRD], false);
    session.stepForward();
    vi.advanceTimersByTime(100);
    const before = position(session);
    const what = `search(${THIRD}) on the 800 values, from the start, Next step, at ${JSON.stringify(before)}: Run delete(${LAST})`;
    const { took, after } = refuse(session, what);
    expect(
      { playing: after.playback, step: after.step, moved: after.time - before.time <= SHORTLY },
      `${what}, refused after blocking the page for ${took} ms (added to the page's clock), then ${FRAMES} ms of frames: still playing the one step, at the same step, at most ${SHORTLY} ms on. Now ${JSON.stringify(after)}`
    ).toEqual({ playing: 'playing', step: before.step, moved: true });
    for (let i = 0; i < 40 && session.getSnapshot().playback === 'playing'; i += 1) {
      vi.advanceTimersByTime(100);
    }
    const ended = position(session);
    expect(
      { playback: ended.playback, step: ended.step },
      `${what}, then the time to play on: Next step stops at the end of step ${before.step + 1}, paused. Now ${JSON.stringify(ended)}`
    ).toEqual({ playback: 'paused', step: before.step + 1 });
    session.dispose();
  }, 30_000);

  it('paused: it stays paused at the same time, and plays to its end once Play is pressed', () => {
    const session = openList(LONG);
    session.run('search', [THIRD]);
    vi.advanceTimersByTime(300);
    session.pause();
    const before = position(session);
    const what = `search(${THIRD}) on the 800 values, paused at ${JSON.stringify(before)}: Run delete(${LAST})`;
    const { took, after } = refuse(session, what);
    expect(
      after,
      `${what}, refused after blocking the page for ${took} ms, then ${FRAMES} ms of frames: still paused, at the same step and time`
    ).toEqual(before);
    session.play();
    playToTheEnd(session);
    expect(position(session).playback, `${what}, then Play: search(${THIRD}) reaches its end`).toBe(
      'complete'
    );
    session.dispose();
  }, 30_000);
});

describe('what never records anything for this check', () => {
  it('a delete of an index that isn’t in the list: no message, nothing plays, and isTooLong isn’t called', () => {
    const short = openList([10, 20, 30]);
    expect(short.run('delete', ['2']), 'delete(2) on [10, 20, 30]: the message').toBe('');
    expect(
      checks.mock.calls,
      'delete(2) on [10, 20, 30], an index in the list: the page checks it, so isTooLong is called once (this shows the wrapper sees the checks)'
    ).toEqual([['delete', [10, 20, 30], 2]]);
    short.dispose();
    checks.mockClear();

    const session = openList(LONG);
    const message = session.run('delete', [String(LONG.length)]);
    expect(message, `delete(${LONG.length}) on the 800 values, one past the end: the message`).toBe(
      ''
    );
    expect(
      { duration: session.getSnapshot().duration, data: session.data },
      `delete(${LONG.length}) on the 800 values: the timeline's duration, and the values`
    ).toEqual({ duration: 0, data: LONG });
    expect(
      checks.mock.calls,
      `delete(${LONG.length}) on the 800 values, one past the end: nothing to delete, so the page never calls isTooLong (recording the walk takes over 2 s)`
    ).toEqual([]);
    session.dispose();
  }, 30_000);

  it('runOperations, as Structs CRUMBS runs it: no message, it plays, and isTooLong isn’t called', () => {
    const session = openList(LONG);
    const operations = JSON.stringify([{ kind: 'delete', index: LONG.length - 1 }]);
    const message = session.run('runOperations', [operations]);
    expect(message, `runOperations(${operations}) on the 800 values: the message`).toBe('');
    expect(
      checks.mock.calls,
      `runOperations(${operations}) on the 800 values: the page never calls isTooLong for it (recording delete(${LAST}) in linked_list.c takes over 2 s)`
    ).toEqual([]);
    session.finish();
    expect(
      session.data,
      `runOperations(${operations}) on the 800 values, finished: the values`
    ).toEqual(LONG.slice(0, -1));
    session.dispose();
  }, 30_000);
});
