import { DataStructureType, type UserAnnotation } from '@/visualiser-debugger/Types/annotationType';

export type RecomputeState =
  | {
      readonly status: 'idle';
      readonly annotation: UserAnnotation;
      readonly builtCount: number;
      readonly requestId: number;
    }
  | {
      readonly status: 'recomputing';
      readonly annotation: UserAnnotation;
      readonly nextIndex: number;
      readonly total: number;
      readonly requestId: number;
    };

export type RecomputeEvent =
  | { readonly type: 'reset' }
  | {
      readonly type: 'annotationChanged';
      readonly annotation: UserAnnotation;
      readonly total: number;
    }
  | { readonly type: 'stepAppended'; readonly total: number }
  | { readonly type: 'chunkProcessed'; readonly requestId: number; readonly nextIndex: number };

export const hasLinkedListAnnotation = (annotation: UserAnnotation): boolean =>
  Object.values(annotation.typeAnnotation).some(
    (entry) => entry.type === DataStructureType.LinkedList
  );

export const initialRecomputeState = (annotation: UserAnnotation): RecomputeState => ({
  status: 'idle',
  annotation,
  builtCount: 0,
  requestId: 0,
});

export const transition = (state: RecomputeState, event: RecomputeEvent): RecomputeState => {
  switch (event.type) {
    case 'reset':
      return {
        status: 'idle',
        annotation: state.annotation,
        builtCount: 0,
        requestId: state.requestId + 1,
      };
    case 'annotationChanged': {
      const requestId = state.requestId + 1;
      if (event.total === 0 || !hasLinkedListAnnotation(event.annotation)) {
        return {
          status: 'idle',
          annotation: event.annotation,
          builtCount: event.total,
          requestId,
        };
      }
      return {
        status: 'recomputing',
        annotation: event.annotation,
        nextIndex: 0,
        total: event.total,
        requestId,
      };
    }
    case 'stepAppended':
      switch (state.status) {
        case 'idle':
          return { ...state, builtCount: event.total };
        case 'recomputing':
          return { ...state, total: event.total };
        default:
          return state satisfies never;
      }
    case 'chunkProcessed':
      if (state.status !== 'recomputing' || event.requestId !== state.requestId) {
        return state;
      }
      if (event.nextIndex >= state.total) {
        return {
          status: 'idle',
          annotation: state.annotation,
          builtCount: state.total,
          requestId: state.requestId,
        };
      }
      return { ...state, nextIndex: event.nextIndex };
    default:
      return event satisfies never;
  }
};
