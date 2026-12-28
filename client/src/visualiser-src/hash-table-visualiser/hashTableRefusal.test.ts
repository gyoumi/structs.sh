// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import type { VisualiserSession } from '@/visualiser/session';
import { findTopic, shareLink } from '@/visualiser/topics';
import { setUpChainingEnvironment } from '@/test/hashChains';
import { canvasElement, K, resetCanvases, withFrameClock } from '@/test/hashTableVisualiser';
import { attach, COMMAND, describeState, STRATEGIES } from '@/test/hashTablePicker';
import {
  canvasView,
  PACKED,
  REFUSALS,
  refusalMessage,
  shownLayout,
  SWITCHES,
} from '@/test/hashTableReinsert';
import { snapshotWithoutError } from '@/test/operationError';
import GraphicalHashTable from './data-structure/GraphicalHashTable';

/**
 * A switch that would lose a key is refused, and changes nothing (11c in section 28 of docs/structs-compiler.md):
 * `validateOperation` names the first key in bucket order that doesn't fit, `run()` returns that message, and the run
 * that is playing, the narration, the drawing, the saved state, the link and the picker all stay. Runs through
 * VisualiserSession, as the page does. A browser that can't open the new strategy's C is in
 * data-structure/GraphicalHashTable.switchOpening.test.ts.
 */

setUpChainingEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

/** Everything a refusal must leave alone. The snapshot's lastRun is what the narration reads. */
const everything = (session: VisualiserSession) => ({
  snapshot: snapshotWithoutError(session.getSnapshot()),
  state: session.state,
  data: session.data,
  link: shareLink('hash-tables', session.state, 'https://structs.sh'),
  picker: findTopic('hash-tables')?.variants?.current(session.state),
  view: canvasView(),
  layout: shownLayout(),
  markup: canvasElement().outerHTML,
});

describe('a switch the keys don’t fit is refused, and changes nothing', () => {
  it.each(REFUSALS)('$from table $link to $to: just opened, $key doesn’t fit', (r) => {
    const command = COMMAND[r.to];
    const what = `${r.from} table ${r.link} (${describeState(r.start)}), just opened, session.run('${command}', [])`;
    const session = attach(r.start, `the ${r.from} table ${r.link}`);
    const before = everything(session);
    expect(before.picker, `${what}: setup, the picker’s option before it`).toBe(r.from);
    expect(
      session.run(command, []),
      `${what}: run() should return the refusal naming the first key in bucket order that doesn't fit (${r.why})`
    ).toBe(refusalMessage(r.key, r.to, r.from));
    expect(
      everything(session),
      `${what}: no run starts, and the table, its drawing, link and picker stay as they were`
    ).toEqual(before);
    expect(
      session.getSnapshot().operationError,
      `${what}: operationError, for the Operations error line`
    ).toEqual({
      status: 'shown',
      id: expect.any(Number),
      command,
      message: refusalMessage(r.key, r.to, r.from),
    });
    session.dispose();
  });

  const linearWith77 = PACKED.map((slot, i) => (i === 7 ? K(77) : slot));

  it('leaves a run that is paused half-way where it is', () => {
    const ctx = `linear table ${describeState(PACKED)}, insert(77) paused at stop 2, then session.run('switchToQuadratic', [])`;
    const session = attach(PACKED, 'the linear table s00112233445566--------');
    expect(session.run('insert', ['77'], false), `${ctx}: insert(77) should run`).toBe('');
    session.seekToStep(2);
    const before = everything(session);
    expect(before.snapshot.step, `${ctx}: setup, the stop it is paused at`).toBe(2);
    expect(before.snapshot.progress, `${ctx}: setup, the insert isn't over`).toBeLessThan(100);

    expect(
      session.run('switchToQuadratic', []),
      `${ctx}: 77 is in bucket 7, after 66, so 66 is still the first key that doesn't fit`
    ).toBe(refusalMessage(66, 'quadratic', 'linear'));
    expect(everything(session), `${ctx}: everything but operationError stays`).toEqual(before);
    session.pause();
    expect(
      everything(session),
      `${ctx}, read again from the controller by pause(): the insert is still at stop 2`
    ).toEqual(before);

    session.finish();
    expect(
      session.state,
      `${ctx}, then finish(): the insert still ends with 77 in bucket 7, on linear probing`
    ).toEqual(linearWith77);
    session.dispose();
  });

  it('leaves a run that is playing to play on', () =>
    withFrameClock(() => {
      const ctx = `linear table ${describeState(PACKED)}, insert(77) playing, then session.run('switchToQuadratic', [])`;
      const session = attach(PACKED, 'the linear table s00112233445566--------');
      const unsubscribe = session.subscribe(() => {});
      expect(session.run('insert', ['77']), `${ctx}: insert(77) should run`).toBe('');
      const { duration } = session.getSnapshot();
      vi.advanceTimersByTime(duration / 8);
      const before = everything(session);
      expect(before.snapshot.playback, `${ctx}: setup, the insert is playing`).toBe('playing');
      expect(before.snapshot.progress, `${ctx}: setup, it has started`).toBeGreaterThan(0);

      expect(session.run('switchToQuadratic', []), `${ctx}: the refusal`).toBe(
        refusalMessage(66, 'quadratic', 'linear')
      );
      expect(
        everything(session),
        `${ctx}: the insert is still playing from the same place, and nothing else changed`
      ).toEqual(before);

      vi.advanceTimersByTime(duration / 8);
      const later = session.getSnapshot();
      expect(later.playback, `${ctx}, a little later: still playing`).toBe('playing');
      expect(
        later.progress,
        `${ctx}, a little later: it has moved on from ${before.snapshot.progress}`
      ).toBeGreaterThan(before.snapshot.progress);
      vi.advanceTimersByTime(duration * 4);
      expect(session.getSnapshot().playback, `${ctx}, left to play: it ends`).toBe('complete');
      expect(session.getSnapshot().lastRun, `${ctx}, left to play: the run it narrates`).toEqual(
        before.snapshot.lastRun
      );
      expect(session.state, `${ctx}, left to play: 77 in bucket 7`).toEqual(linearWith77);
      unsubscribe();
      session.dispose();
    }));
});

describe('GraphicalHashTable.validateOperation(command)', () => {
  const tableOf = (state: unknown) => {
    const table = new GraphicalHashTable();
    table.restoreState(state);
    return table;
  };

  it.each(REFUSALS)('refuses $from table $link to $to, naming $key', (r) => {
    expect(
      tableOf(r.start).validateOperation(COMMAND[r.to]),
      `GraphicalHashTable restored from ${r.link} (${describeState(r.start)}): validateOperation('${COMMAND[r.to]}') (${r.why})`
    ).toBe(refusalMessage(r.key, r.to, r.from));
  });

  it.each(SWITCHES)('does not refuse $from table $link to $to, whose keys fit', (s) => {
    const table = tableOf(s.start);
    expect(
      table.validateOperation(COMMAND[s.to]),
      `GraphicalHashTable restored from ${s.link}: validateOperation('${COMMAND[s.to]}') should be '' (${s.why})`
    ).toBe('');
    expect(
      table.snapshotState(),
      `GraphicalHashTable restored from ${s.link}: asking validateOperation('${COMMAND[s.to]}') changes nothing`
    ).toEqual(s.start);
  });

  it('refuses only the switch to quadratic on a packed table, and no other operation', () => {
    const table = tableOf(PACKED);
    const commands = ['insert', 'search', 'delete', ...STRATEGIES.map((to) => COMMAND[to])];
    expect(
      commands.filter((command) => table.validateOperation(command) !== ''),
      'GraphicalHashTable restored from s00112233445566-------- (0 to 66 in buckets 0 to 6): the commands refused. Double hashing’s steps reach every bucket, so its switch isn’t'
    ).toEqual(['switchToQuadratic']);
  });
});
