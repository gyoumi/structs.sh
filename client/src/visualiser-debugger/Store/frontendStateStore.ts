import { UseBoundStore, StoreApi, create } from 'zustand';
import { drawTrees } from '../Component/Visualizer/Trees/drawTrees';
import {
  hasLinkedListAnnotation,
  initialRecomputeState,
  transition,
  type RecomputeState,
} from '../Component/Visualizer/Lists/listHistoryMachine';
import { ListPlacesHistory } from '../Component/Visualizer/Lists/listPlacesHistory';
import type { UserAnnotation } from '../Types/annotationType';
import { FrontendState, INITIAL_GRAPH } from '../Types/frontendType';
import { ProgramState, INITIAL_PROGRAM_STATE } from '../Types/programState';

type StoredStep = { programState: ProgramState };
type TimelineEntry = { programState: ProgramState; frontendState: FrontendState | undefined };

type State = {
  states: StoredStep[];
  currentIndex: number;
  isActive: boolean;
  recompute: RecomputeState;
  currentFrontendState: FrontendState | undefined;
  getCurrentStep: () => TimelineEntry;
};

type Action = {
  pushStep: (programState: ProgramState, annotation: UserAnnotation) => void;
  setAnnotation: (annotation: UserAnnotation) => void;
  stepForward: () => void;
  stepBackward: () => void;
  jumpToState: (index: number) => void;
  setActive: (active: boolean) => void;
  resetTimeline: () => void;
};

const EMPTY_ANNOTATION: UserAnnotation = { stackAnnotation: {}, typeAnnotation: {} };
const INITIAL_STEP: TimelineEntry = {
  programState: INITIAL_PROGRAM_STATE,
  frontendState: INITIAL_GRAPH,
};
const CHUNK_MAX_STEPS = 256;
const CHUNK_MAX_MS = 8;

type ScheduledHandle = { cancel: () => void };

const scheduleNext = (fn: () => void): ScheduledHandle => {
  if (typeof requestAnimationFrame === 'function') {
    const id = requestAnimationFrame(() => fn());
    return { cancel: () => cancelAnimationFrame?.(id) };
  }
  const id = setTimeout(fn, 0);
  return { cancel: () => clearTimeout(id) };
};

export const useFrontendStateStore: UseBoundStore<StoreApi<State & Action>> = create<
  State & Action
>((set, get) => {
  const history = new ListPlacesHistory();
  let scheduledHandle: ScheduledHandle | null = null;
  let cachedStep: TimelineEntry = INITIAL_STEP;

  const cancelScheduled = () => {
    scheduledHandle?.cancel();
    scheduledHandle = null;
  };

  const buildFrontendState = (
    index: number,
    states: readonly StoredStep[],
    annotation: UserAnnotation,
    recompute: RecomputeState,
    previousFrontendState: FrontendState | undefined
  ): FrontendState | undefined => {
    if (index < 0 || index >= states.length) return INITIAL_GRAPH;
    const trees = drawTrees(states[index].programState, annotation);
    let lists: FrontendState['lists'];
    if (!hasLinkedListAnnotation(annotation)) {
      lists = undefined;
    } else if (recompute.status === 'recomputing' && index >= recompute.nextIndex) {
      lists = previousFrontendState?.lists;
    } else {
      lists = history.listsAt(index, states, annotation);
    }
    if (trees === undefined && lists === undefined) return undefined;
    return { ...(trees !== undefined ? { trees } : {}), ...(lists !== undefined ? { lists } : {}) };
  };

  const processChunkSteps = (
    states: readonly StoredStep[],
    annotation: UserAnnotation,
    startIndex: number,
    total: number
  ): number => {
    const startTime = performance.now();
    let nextIndex = startIndex;
    let processed = 0;
    while (
      nextIndex < total &&
      nextIndex < states.length &&
      processed < CHUNK_MAX_STEPS &&
      (processed === 0 || performance.now() - startTime < CHUNK_MAX_MS)
    ) {
      history.append(states[nextIndex].programState, annotation);
      nextIndex += 1;
      processed += 1;
    }
    return nextIndex;
  };

  const runChunk = (requestId: number) => {
    const state = get();
    if (state.recompute.status !== 'recomputing' || state.recompute.requestId !== requestId) return;
    const { annotation, nextIndex: prevNextIndex, total } = state.recompute;
    const nextIndex = processChunkSteps(state.states, annotation, prevNextIndex, total);
    const nextRecompute = transition(state.recompute, {
      type: 'chunkProcessed',
      requestId,
      nextIndex,
    });
    const crossedCurrent =
      state.currentIndex >= 0 &&
      state.currentIndex < state.states.length &&
      prevNextIndex <= state.currentIndex &&
      nextIndex > state.currentIndex;

    if (crossedCurrent) {
      set({
        recompute: nextRecompute,
        currentFrontendState: buildFrontendState(
          state.currentIndex,
          state.states,
          annotation,
          nextRecompute,
          state.currentFrontendState
        ),
      });
    } else {
      set({ recompute: nextRecompute });
    }

    if (nextRecompute.status === 'recomputing') {
      scheduledHandle = scheduleNext(() => {
        scheduledHandle = null;
        runChunk(requestId);
      });
    }
  };

  const moveTo = (index: number) => {
    const state = get();
    set({
      currentIndex: index,
      currentFrontendState: buildFrontendState(
        index,
        state.states,
        state.recompute.annotation,
        state.recompute,
        state.currentFrontendState
      ),
    });
  };

  return {
    states: [],
    currentIndex: -1,
    isActive: false,
    recompute: initialRecomputeState(EMPTY_ANNOTATION),
    currentFrontendState: INITIAL_GRAPH,

    getCurrentStep: () => {
      const { currentIndex, states, currentFrontendState } = get();
      if (currentIndex < 0 || currentIndex >= states.length) return INITIAL_STEP;
      const { programState } = states[currentIndex];
      if (
        cachedStep.programState !== programState ||
        cachedStep.frontendState !== currentFrontendState
      ) {
        cachedStep = { programState, frontendState: currentFrontendState };
      }
      return cachedStep;
    },

    pushStep: (programState: ProgramState, annotation: UserAnnotation) => {
      const state = get();
      const nextStates = [...state.states, { programState }];
      const baseRecompute =
        state.states.length === 0
          ? transition(state.recompute, { type: 'annotationChanged', annotation, total: 0 })
          : state.recompute;

      if (baseRecompute.status === 'idle' && hasLinkedListAnnotation(baseRecompute.annotation)) {
        history.append(programState, baseRecompute.annotation);
      }

      const nextRecompute = transition(baseRecompute, {
        type: 'stepAppended',
        total: nextStates.length,
      });

      set({ states: nextStates, recompute: nextRecompute });
    },

    setAnnotation: (annotation: UserAnnotation) => {
      cancelScheduled();
      history.clear();
      const state = get();
      let nextRecompute = transition(state.recompute, {
        type: 'annotationChanged',
        annotation,
        total: state.states.length,
      });

      if (nextRecompute.status === 'recomputing') {
        const nextIndex = processChunkSteps(
          state.states,
          annotation,
          nextRecompute.nextIndex,
          nextRecompute.total
        );
        nextRecompute = transition(nextRecompute, {
          type: 'chunkProcessed',
          requestId: nextRecompute.requestId,
          nextIndex,
        });
      }

      const currentFrontendState =
        state.currentIndex >= 0 && state.currentIndex < state.states.length
          ? buildFrontendState(
              state.currentIndex,
              state.states,
              annotation,
              nextRecompute,
              state.currentFrontendState
            )
          : INITIAL_GRAPH;

      set({ recompute: nextRecompute, currentFrontendState });

      if (nextRecompute.status === 'recomputing') {
        const { requestId } = nextRecompute;
        scheduledHandle = scheduleNext(() => {
          scheduledHandle = null;
          runChunk(requestId);
        });
      }
    },

    stepForward: () => {
      const { currentIndex, states } = get();
      if (currentIndex < states.length - 1) moveTo(currentIndex + 1);
    },

    stepBackward: () => {
      const { currentIndex } = get();
      if (currentIndex > 0) moveTo(currentIndex - 1);
    },

    jumpToState: (index: number) => {
      const { currentIndex, states } = get();
      if (index >= 0 && index < states.length && index !== currentIndex) moveTo(index);
    },

    setActive: (active: boolean) => set({ isActive: active }),

    resetTimeline: () => {
      cancelScheduled();
      history.clear();
      cachedStep = INITIAL_STEP;
      set({
        isActive: false,
        states: [],
        currentIndex: -1,
        recompute: transition(get().recompute, { type: 'reset' }),
        currentFrontendState: INITIAL_GRAPH,
      });
    },
  };
});
