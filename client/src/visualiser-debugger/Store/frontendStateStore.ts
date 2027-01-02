import { UseBoundStore, StoreApi, create } from 'zustand';
import { drawLists, type PlacesBefore } from '../Component/Visualizer/Lists/drawLists';
import { ProgramParser } from '../Component/Visualizer/Parser/programParser';
import type { UserAnnotation } from '../Types/annotationType';
import { FrontendState, INITIAL_GRAPH } from '../Types/frontendType';
import { ProgramState, INITIAL_PROGRAM_STATE } from '../Types/programState';

type StoredStep = { programState: ProgramState };
type TimelineEntry = { programState: ProgramState; frontendState: FrontendState | undefined };

type State = {
  states: StoredStep[];
  currentIndex: number;
  isActive: boolean;
  annotation: UserAnnotation;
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

export const useFrontendStateStore: UseBoundStore<StoreApi<State & Action>> = create<
  State & Action
>((set, get) => {
  const parser = new ProgramParser();
  /** Where each step's list nodes are drawn, which the drawing of the step after it starts from. */
  let places: (PlacesBefore | undefined)[] = [];
  let cachedStep: TimelineEntry = INITIAL_STEP;

  const addPlaces = ({ programState }: StoredStep, annotation: UserAnnotation) => {
    const nodes = drawLists(programState, annotation, places.at(-1))?.nodes;
    places.push(nodes && { nodes: nodes.map(({ key, x, y }) => ({ key, x, y })) });
  };

  const buildFrontendState = (
    index: number,
    states: readonly StoredStep[],
    annotation: UserAnnotation
  ): FrontendState | undefined =>
    index >= 0 && index < states.length
      ? parser.parseState(states[index].programState, annotation, places[index - 1])
      : INITIAL_GRAPH;

  const moveTo = (index: number) => {
    const { states, annotation } = get();
    set({
      currentIndex: index,
      currentFrontendState: buildFrontendState(index, states, annotation),
    });
  };

  return {
    states: [],
    currentIndex: -1,
    isActive: false,
    annotation: EMPTY_ANNOTATION,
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

    pushStep: (programState: ProgramState, newAnnotation: UserAnnotation) => {
      const { states, annotation: current } = get();
      const annotation = states.length === 0 ? newAnnotation : current;
      const step = { programState };
      addPlaces(step, annotation);
      const next = [...states, step];
      // Publish the first step and its drawing together, then keep the user's position.
      if (states.length === 0) {
        set({
          states: next,
          annotation,
          currentIndex: 0,
          currentFrontendState: buildFrontendState(0, next, annotation),
        });
      } else {
        set({ states: next });
      }
    },

    setAnnotation: (annotation: UserAnnotation) => {
      const { states, currentIndex } = get();
      places = [];
      states.forEach((step) => addPlaces(step, annotation));
      set({
        annotation,
        currentFrontendState: buildFrontendState(currentIndex, states, annotation),
      });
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
      places = [];
      cachedStep = INITIAL_STEP;
      set({
        isActive: false,
        states: [],
        currentIndex: -1,
        currentFrontendState: INITIAL_GRAPH,
      });
    },
  };
});
