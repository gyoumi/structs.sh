// Bombadil extraction for the keys spec (3a.7a): the run reader
// (runReader.ts) with the keys' events, in one cell with the focus watch and
// the help (focusReader.ts, shared with the toolbar keys spec, 3a.7b). Each
// state the key pressed acts on the run watch, the focus and the stops of the
// state before (keyEvents.ts); then the focus and the help are compared with
// the page. The trace's words: those of 3a.3, and the focus reader's.
import { extract, type State } from '@antithesishq/bombadil/browser';
import { createFocusReader, keyCodeOf, type FocusPart } from './focusReader.ts';
import { createRunReader, type RunModel } from './runReader.ts';
import type { RunEvent } from './runWatch.ts';

export type KeyModel = Omit<RunModel, 'waitFor'> & FocusPart & {
  /** The generator only waits: for what the run reader waits for, or for the focus or the help to match. */
  waitFor: RunModel['waitFor'] | 'focus' | 'help';
};

function createKeyReader(): (state: State) => KeyModel {
  let pending: RunEvent[] = [];
  const readRun = createRunReader(() => null, null, { events: () => pending });
  const focusReader = createFocusReader();

  return (state: State): KeyModel => {
    const code = keyCodeOf(state.lastAction);
    const effect = code === null ? null : focusReader.effectOf(code);
    pending = effect?.run ? [effect.run] : [];
    const run = readRun(state);
    pending = [];
    const read = focusReader.read(state, run, effect);
    return {
      ...run,
      // A Tab or the help is something going on too.
      activity: run.activity === null ? null : `${run.activity}:${read.counts}`,
      ...read.part,
      waitFor: run.waitFor ?? read.waitFor,
      did: [...run.did, ...read.did],
    };
  };
}

/** The run watch, the focus and the help against the page, and what the generator may do. */
export const keyCell = extract(createKeyReader());
