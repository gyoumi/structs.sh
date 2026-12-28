// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { CURRENT, PREV } from '@/visualiser-src/linked-list-visualiser/util/constants';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { VisualiserSession } from '@/visualiser/session';
import { chainCallText, chained, chains, describeChains } from '@/test/chainedTables';
import { chainAnswer } from '@/test/chainModel';
import {
  allChainLayoutProblems,
  chainColours,
  drawnChains,
  markerAt,
  setUpChainingEnvironment,
} from '@/test/hashChains';
import { bucketRole } from '@/test/hashTableLook';
import { del, ins } from '@/test/hashTables';
import { resetCanvases } from '@/test/hashTableVisualiser';

/**
 * VisualiserSession with a chained table (11b in section 28 of docs/structs-compiler.md): retheme() redraws it, idle or in
 * the middle of a run, and the redrawn table shows the same chains, stop, colours by name and markers.
 */

setUpChainingEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

const START = chains({ 0: [0, 11], 1: [12, 23, 34], 5: [16] });

const attach = () => {
  const session = new VisualiserSession();
  const initial = { kind: 'state' as const, state: chained(START) };
  session.attach('Hash Tables', canvasThemes.light, initial, undefined, true);
  return session;
};

/** What the page shows, with colours by their names in the theme, so both themes should give the same. */
const shown = (session: VisualiserSession, bucket: number) => {
  const { step, line, code, playback } = session.getSnapshot();
  return {
    step,
    playback,
    line,
    code: code.join('\n'),
    chains: drawnChains(),
    bucket: bucketRole(bucket),
    nodes: chainColours(bucket),
    curr: markerAt(CURRENT),
    prev: markerAt(PREV),
  };
};

describe('VisualiserSession.retheme() of a chained table', () => {
  it('idle: redraws the same chains in the dark theme', () => {
    const session = attach();
    session.retheme(canvasThemes.dark);
    const what = 'an idle chained table, retheme(dark)';
    expect(session.state, `${what}: the table`).toEqual(chained(START));
    expect(drawnChains(), `${what}: the chains drawn`).toEqual(describeChains(START));
    expect(allChainLayoutProblems(), `${what}: where they are drawn`).toEqual([]);
    session.dispose();
  });

  it.each([
    { op: ins(45), stop: 2, what: 'walking the chain' },
    { op: ins(45), stop: 4, what: 'the new node linked in' },
    { op: ins(45), stop: 5, what: 'settled' },
    { op: del(23), stop: 2, what: 'on the node to delete, with prev before it' },
    { op: del(23), stop: 4, what: 'freed' },
  ])(
    'mid-run, $op.kind($op.key) at stop $stop ($what): shows the same in the dark theme',
    ({ op, stop }) => {
      const call = chainCallText(op, START);
      const bucket = op.key % 11;
      const after = chainAnswer(START, op).chains;
      const session = attach();
      expect(session.run(op.kind, [String(op.key)]), `${call}: no message, as it runs`).toBe('');
      session.pause();
      session.seekToTime(session.getSnapshot().stepTimes[stop]);
      const before = shown(session, bucket);

      session.retheme(canvasThemes.dark);
      expect(
        shown(session, bucket),
        `${call}, retheme(dark) at stop ${stop}: what the page shows, as in the light theme`
      ).toEqual(before);

      session.finish();
      expect(session.state, `${call}, retheme(dark), then the end: the table`).toEqual(
        chained(after)
      );
      expect(drawnChains(), `${call}, retheme(dark), then the end: the chains drawn`).toEqual(
        describeChains(after)
      );
      expect(
        allChainLayoutProblems(),
        `${call}, retheme(dark), then the end: where they are drawn`
      ).toEqual([]);
      session.dispose();
    }
  );
});
