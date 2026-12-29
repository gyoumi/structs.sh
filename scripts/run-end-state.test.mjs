import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyRunSample, INITIAL_RUN_END, runEndTransition } from '../e2e/support/run-end-state.ts';

const BEFORE_JSON = JSON.stringify({ readout: 'Step 3 of 3', tag: 'before' });
const step = (readout, tag = 'a') => ({ readout, tag });

const eventFor = (stage, { readout, button, camera = 'still', signature = `${readout}:${button}`, tag = 'a', beforeJson = BEFORE_JSON }) => {
  const s = step(readout, tag);
  return classifyRunSample(stage, s, button, camera, signature, JSON.stringify(s), beforeJson);
};

describe('runEndTransition', () => {
  it('stays waiting until Pause or a change from before, then settles after two matching terminal samples', () => {
    let state = INITIAL_RUN_END;
    state = runEndTransition(state, eventFor(state.stage, { readout: 'Step 3 of 3', button: 'Replay', tag: 'before' }));
    assert.deepEqual(state, { stage: 'waiting' }, 'unchanged terminal state from previous run must stay waiting');

    state = runEndTransition(state, eventFor(state.stage, { readout: 'Step 1 of 4', button: 'Pause' }));
    assert.deepEqual(state, { stage: 'playing' }, 'Pause enters playing');

    state = runEndTransition(state, eventFor(state.stage, { readout: 'Step 4 of 4', button: 'Replay', signature: 'fade-0.88' }));
    assert.deepEqual(state, { stage: 'settling', signature: 'fade-0.88' }, 'first terminal sample enters settling');

    state = runEndTransition(state, eventFor(state.stage, { readout: 'Step 4 of 4', button: 'Replay', signature: 'fade-1.00', tag: 'final-1' }));
    assert.deepEqual(state, { stage: 'settling', signature: 'fade-1.00' }, 'advancing fade updates candidate without settling');

    state = runEndTransition(state, eventFor(state.stage, { readout: 'Step 4 of 4', button: 'Replay', signature: 'fade-1.00', tag: 'final-2' }));
    assert.deepEqual(state, { stage: 'settled', step: step('Step 4 of 4', 'final-2') }, 'two consecutive matching terminal samples settle');
  });

  it('settles when a second identical run finishes with the same reading it started with after Pause', () => {
    let state = INITIAL_RUN_END;
    state = runEndTransition(state, eventFor(state.stage, { readout: 'Step 3 of 3', button: 'Replay', tag: 'before' }));
    assert.deepEqual(state, { stage: 'waiting' }, 'unchanged before Pause stays waiting');

    state = runEndTransition(state, eventFor(state.stage, { readout: 'Step 1 of 3', button: 'Pause', tag: 'mid' }));
    assert.deepEqual(state, { stage: 'playing' }, 'Pause confirms playback started');

    state = runEndTransition(state, eventFor(state.stage, { readout: 'Step 3 of 3', button: 'Replay', tag: 'before', signature: 'same-end' }));
    assert.deepEqual(state, { stage: 'settling', signature: 'same-end' }, 'returning to the same terminal reading after Pause enters settling');

    state = runEndTransition(state, eventFor(state.stage, { readout: 'Step 3 of 3', button: 'Replay', tag: 'before', signature: 'same-end' }));
    assert.deepEqual(state, { stage: 'settled', step: step('Step 3 of 3', 'before') }, 'consecutive identical terminal reading settles');
  });

  it('clears settling state when interrupted by resumed playback or camera panning', () => {
    let state = runEndTransition(INITIAL_RUN_END, eventFor('waiting', { readout: 'Step 4 of 4', button: 'Replay', signature: 'end-A', tag: 'first' }));
    assert.deepEqual(state, { stage: 'settling', signature: 'end-A' });

    state = runEndTransition(state, eventFor(state.stage, { readout: 'Step 3 of 4', button: 'Pause', signature: 'mid' }));
    assert.deepEqual(state, { stage: 'playing' }, 'nonterminal sample returns to playing without retaining signature or step');

    state = runEndTransition(state, eventFor(state.stage, { readout: 'Step 4 of 4', button: 'Replay', signature: 'end-A', tag: 'second' }));
    assert.deepEqual(state, { stage: 'settling', signature: 'end-A' }, 'same terminal signature after interruption must not settle immediately');

    state = runEndTransition(state, eventFor(state.stage, { readout: 'Step 4 of 4', button: 'Replay', camera: 'panning', signature: 'end-A' }));
    assert.deepEqual(state, { stage: 'playing' }, 'camera panning interrupts settling');

    state = runEndTransition(state, eventFor(state.stage, { readout: 'Step 4 of 4', button: 'Replay', signature: 'end-A', tag: 'third' }));
    assert.deepEqual(state, { stage: 'settling', signature: 'end-A' }, 'must still require a second consecutive settled sample after pan ends');

    state = runEndTransition(state, eventFor(state.stage, { readout: 'Step 4 of 4', button: 'Replay', signature: 'end-A', tag: 'fourth' }));
    assert.deepEqual(state, { stage: 'settled', step: step('Step 4 of 4', 'fourth') });
  });

  it('supports No steps yet with Play as a terminal state', () => {
    let state = runEndTransition(INITIAL_RUN_END, eventFor('waiting', { readout: 'No steps yet', button: 'Play', signature: 'empty' }));
    assert.deepEqual(state, { stage: 'settling', signature: 'empty' });
    state = runEndTransition(state, eventFor(state.stage, { readout: 'No steps yet', button: 'Play', signature: 'empty' }));
    assert.deepEqual(state, { stage: 'settled', step: step('No steps yet') });
  });
});
