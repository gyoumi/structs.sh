/**
 * Pure state machine tracking when a visualiser `Run` has started, reached its
 * terminal readout/button with the camera at rest, and held the same reading
 * across two consecutive animation-frame-gated polls.
 */

export type RunEndState<Step> =
  | { stage: 'waiting' }
  | { stage: 'playing' }
  | { stage: 'settling'; signature: string }
  | { stage: 'settled'; step: Step };

export type RunEndEvent<Step> =
  | { type: 'unchanged' }
  | { type: 'active' }
  | { type: 'terminal'; step: Step; signature: string };

export const INITIAL_RUN_END: RunEndState<never> = { stage: 'waiting' };

/** Whether the readout and play button indicate the run has reached its end. */
export const isTerminalReadout = (readout: string, button: string): boolean =>
  /^Step (\d+) of \1$/.test(readout) ? button === 'Replay' : readout === 'No steps yet' && button === 'Play';

/** Classifies one polled page sample into a `RunEndEvent`. The unchanged guard applies only while `waiting`. */
export function classifyRunSample<Step extends { readout: string }>(
  stage: RunEndState<Step>['stage'],
  step: Step,
  button: string,
  camera: 'panning' | 'still',
  signature: string,
  shownJson: string,
  beforeJson: string,
): RunEndEvent<Step> {
  if (stage === 'waiting' && button !== 'Pause' && shownJson === beforeJson) return { type: 'unchanged' };
  if (camera === 'panning' || !isTerminalReadout(step.readout, button)) return { type: 'active' };
  return { type: 'terminal', step, signature };
}

/** Advances `state` on one classified sample; pure and exhaustive across stages and events. */
export function runEndTransition<Step>(state: RunEndState<Step>, event: RunEndEvent<Step>): RunEndState<Step> {
  switch (state.stage) {
    case 'waiting':
      switch (event.type) {
        case 'unchanged':
          return state;
        case 'active':
          return { stage: 'playing' };
        case 'terminal':
          return { stage: 'settling', signature: event.signature };
        default:
          return event satisfies never;
      }
    case 'playing':
      switch (event.type) {
        case 'unchanged':
        case 'active':
          return state;
        case 'terminal':
          return { stage: 'settling', signature: event.signature };
        default:
          return event satisfies never;
      }
    case 'settling':
      switch (event.type) {
        case 'unchanged':
        case 'active':
          return { stage: 'playing' };
        case 'terminal':
          return event.signature === state.signature
            ? { stage: 'settled', step: event.step }
            : { stage: 'settling', signature: event.signature };
        default:
          return event satisfies never;
      }
    case 'settled':
      return state;
    default:
      return state satisfies never;
  }
}
