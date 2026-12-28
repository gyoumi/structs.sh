// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CODE_CANVAS, CODE_CONTAINER, VISUALISER_CANVAS } from '@/visualiser-src/common/constants';
import { canvasThemes } from './canvasThemes';
import { VisualiserSession } from './session';

/**
 * The session keeps the last run's error ("Where a refusal shows, on every page" in 11c, section 28 of
 * docs/structs-compiler.md). `getSnapshot().operationError` is `{ status: 'none' }` or `{ status: 'shown'; id; command; message }`:
 *
 * - a `run()` that returns an error moves it to `shown`, with an `id` higher than any before, the command, and the
 *   message exactly as `run()` returned it;
 * - a `run()` that succeeds moves it to `none`;
 * - `showOperationError(command, message)` moves it to `shown` (the Operations panel's own index check);
 * - `dismissOperationError()` moves it to `none` (editing a box);
 * - Clear, New, loading data and attaching move it to `none`; a theme switch leaves it as it is.
 *
 * Every check runs on Linked Lists [4, 8, 15], whose `append` takes one value: `append('')` fails argument
 * validation with "Argument(s) missing", and `append('16')` runs.
 */

const resetCanvases = () => {
  const visualiserId = VISUALISER_CANVAS.replace(/^#/, '');
  const codeId = CODE_CANVAS.replace(/^#/, '');
  document.body.innerHTML = `<svg id="${visualiserId}"></svg><svg id="${codeId}"></svg><div id="${CODE_CONTAINER}"></div>`;
};

beforeAll(() => {
  (SVGElement.prototype as unknown as SVGGraphicsElement).getBBox = () =>
    ({ x: 0, y: 0, width: 0, height: 0 }) as DOMRect;
  (SVGElement.prototype as unknown as SVGGraphicsElement).getCTM = () => null;
});

beforeEach(() => resetCanvases());

afterEach(() => vi.restoreAllMocks());

const show = (value: unknown) => JSON.stringify(value);
const START = [4, 8, 15];
const MISSING = 'Argument(s) missing';

type Shown = { status: 'shown'; id: number; command: string; message: string };

const attached = () => {
  const session = new VisualiserSession();
  session.attach('Linked Lists', canvasThemes.light, START, undefined, true);
  return session;
};

/** Every snapshot field but operationError. */
const withoutError = (snapshot: object) =>
  Object.fromEntries(Object.entries(snapshot).filter(([key]) => key !== 'operationError'));

const errorOf = (session: VisualiserSession): unknown => session.getSnapshot().operationError;

/** Runs append('') (fails validation) and returns the shown error, checking its command and message. */
const failAppend = (session: VisualiserSession, what: string): Shown => {
  expect(
    session.run('append', ['']),
    `${what}: run('append', ['']) returns the validation error`
  ).toBe(MISSING);
  const error = errorOf(session);
  expect(
    error,
    `${what}: after run('append', ['']) returned ${show(MISSING)}, getSnapshot().operationError should be shown with that command and message`
  ).toEqual({ status: 'shown', id: expect.any(Number), command: 'append', message: MISSING });
  return error as Shown;
};

describe('VisualiserSession operationError (Linked Lists [4, 8, 15])', () => {
  it('is { status: "none" } once attached', () => {
    const session = attached();
    expect(errorOf(session), 'Linked Lists [4, 8, 15] just attached: operationError').toEqual({
      status: 'none',
    });
    session.dispose();
  });

  it('a run() that returns an error moves it to shown, with the command and the message as run() returned it', () => {
    const session = attached();
    failAppend(session, 'Linked Lists [4, 8, 15]');
    expect(
      session.run('append', ['100']),
      'Linked Lists [4, 8, 15]: run("append", ["100"]) fails the 0 to 99 check'
    ).toBe('Values must be between 0 and 99');
    expect(
      errorOf(session),
      'Linked Lists [4, 8, 15], append("") then append("100"): operationError should be the second error, as run() returned it'
    ).toEqual({
      status: 'shown',
      id: expect.any(Number),
      command: 'append',
      message: 'Values must be between 0 and 99',
    });
    session.dispose();
  });

  it('tells subscribers when a run() error moves it to shown', () => {
    const session = attached();
    const listener = vi.fn();
    session.subscribe(listener);
    session.run('append', ['']);
    expect(
      listener.mock.calls.length,
      'Linked Lists [4, 8, 15], subscribed, then run("append", [""]): the listener should be called so the Operations panel sees the error'
    ).toBeGreaterThan(0);
    expect(
      errorOf(session),
      'Linked Lists [4, 8, 15], run("append", [""]): operationError the listener reads'
    ).toMatchObject({ status: 'shown', command: 'append', message: MISSING });
    session.dispose();
  });

  it('each error gets an id higher than any before, even when it repeats the last one exactly', () => {
    const session = attached();
    const ids = [1, 2, 3].map((n) => failAppend(session, `append('') #${n}`).id);
    session.showOperationError('insert', 'Index needs to be between 0 and 3.');
    const shown = errorOf(session) as Shown;
    ids.push(shown.id);
    expect(
      ids.every((id, i) => i === 0 || id > ids[i - 1]),
      `Linked Lists [4, 8, 15]: append('') three times, then showOperationError(insert, …): ids should strictly increase, got ${show(ids)}`
    ).toBe(true);
    session.dispose();
  });

  it('ids keep increasing after the error is cleared, dismissed or the structure is reset', () => {
    const session = attached();
    const ids = [failAppend(session, 'first append("")').id];
    expect(session.run('append', ['16']), 'append(16) runs').toBe('');
    ids.push(failAppend(session, 'after a successful run').id);
    session.dismissOperationError();
    ids.push(failAppend(session, 'after dismissOperationError()').id);
    session.clear();
    ids.push(failAppend(session, 'after clear()').id);
    session.attach('Linked Lists', canvasThemes.light, START, undefined, true);
    ids.push(failAppend(session, 'after attach() again').id);
    expect(
      ids.every((id, i) => i === 0 || id > ids[i - 1]),
      `Linked Lists: an error, then a successful run, dismiss, clear and attach, each followed by an error: ids should strictly increase, never reused, got ${show(ids)}`
    ).toBe(true);
    session.dispose();
  });

  it('a run() that succeeds moves it to none', () => {
    const session = attached();
    failAppend(session, 'Linked Lists [4, 8, 15]');
    expect(session.run('append', ['16']), 'Linked Lists [4, 8, 15]: run("append", ["16"])').toBe(
      ''
    );
    expect(
      errorOf(session),
      'Linked Lists [4, 8, 15], append("") (error) then append(16) (runs): operationError'
    ).toEqual({ status: 'none' });
    session.dispose();
  });

  it('showOperationError(command, message) moves it to shown with that command and message', () => {
    const session = attached();
    const before = failAppend(session, 'Linked Lists [4, 8, 15]').id;
    session.showOperationError('insert', 'Index needs to be between 0 and 3.');
    const error = errorOf(session) as Shown;
    expect(
      error,
      'Linked Lists [4, 8, 15], showOperationError("insert", "Index needs to be between 0 and 3."): operationError'
    ).toEqual({
      status: 'shown',
      id: expect.any(Number),
      command: 'insert',
      message: 'Index needs to be between 0 and 3.',
    });
    expect(
      error.id,
      `showOperationError after a run error with id ${before}: its id should be higher`
    ).toBeGreaterThan(before);
    session.dispose();
  });

  it('showOperationError tells subscribers', () => {
    const session = attached();
    const listener = vi.fn();
    session.subscribe(listener);
    session.showOperationError('insert', 'Index needs to be between 0 and 3.');
    expect(
      listener.mock.calls.length,
      'Linked Lists [4, 8, 15], subscribed, then showOperationError(…): the listener should be called'
    ).toBeGreaterThan(0);
    session.dispose();
  });

  it('dismissOperationError() moves it to none', () => {
    const session = attached();
    failAppend(session, 'Linked Lists [4, 8, 15]');
    session.dismissOperationError();
    expect(
      errorOf(session),
      'Linked Lists [4, 8, 15], append("") then dismissOperationError(): operationError'
    ).toEqual({ status: 'none' });
    session.dispose();
  });

  it.each([
    ['clear()', (s: VisualiserSession) => s.clear()],
    ['generate() (New)', (s: VisualiserSession) => s.generate()],
    ['loadData([1, 2])', (s: VisualiserSession) => s.loadData([1, 2])],
    [
      'attach() again',
      (s: VisualiserSession) =>
        s.attach('Linked Lists', canvasThemes.light, START, undefined, true),
    ],
  ])('%s moves it to none', (name, act) => {
    const session = attached();
    failAppend(session, 'Linked Lists [4, 8, 15]');
    act(session);
    expect(
      errorOf(session),
      `Linked Lists [4, 8, 15], append("") (error) then ${name}: operationError`
    ).toEqual({ status: 'none' });
    session.dispose();
  });

  it('a theme switch (retheme) leaves it as it is, id included', () => {
    const session = attached();
    expect(session.run('append', ['16']), 'append(16) runs').toBe('');
    const error = failAppend(session, 'Linked Lists [4, 8, 15], append(16)');
    session.retheme(canvasThemes.dark);
    expect(
      errorOf(session),
      'Linked Lists [4, 8, 15], append(16), append("") (error), then retheme(dark): operationError unchanged'
    ).toEqual(error);
    session.dispose();
  });

  it('a failed run() leaves the run before it as it was', () => {
    const session = attached();
    expect(session.run('append', ['16'], false), 'append(16) runs, paused at its start').toBe('');
    const before = session.getSnapshot();
    failAppend(session, 'Linked Lists [4, 8, 15], append(16) paused at its start');
    const after = session.getSnapshot();
    const restAfter = withoutError(after);
    const restBefore = withoutError(before);
    expect(
      restAfter,
      'Linked Lists [4, 8, 15], append(16) paused, then append("") fails: every snapshot field but operationError unchanged'
    ).toEqual(restBefore);
    session.dispose();
  });
});
