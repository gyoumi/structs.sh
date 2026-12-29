import { UseBoundStore, StoreApi, create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import { Parser } from '../Component/Visualizer/Parser/parser';
import { parserFactory } from '../Component/Visualizer/Parser/parserFactory';
import { VisualizerComponent } from '../Component/Visualizer/Visulizer/visualizer';
import { visualizerFactory } from '../Component/Visualizer/Visulizer/visualizerFactory';
import { defaultAnnotation } from '../Component/Configuration/structRoles';
import {
  DataStructureAnnotation,
  StackAnnotation,
  StructRole,
  UserAnnotation,
} from '../Types/annotationType';
import { ProgramState, INITIAL_PROGRAM_STATE } from '../Types/programState';
import { VisualizerType } from '../Types/visualizerType';
import { useFrontendStateStore } from './frontendStateStore';

export type UiState = {
  visualizerDimension: {
    width: number;
    height: number;
  };
  currFocusedTab: string;
};

export type VisualizerConfig = {
  visualizerType: VisualizerType;
  userAnnotation: UserAnnotation;
  impossibleRoles: Record<string, StructRole>;
  visComponent: VisualizerComponent;
  parser: Parser;
  typeDeclarations: TypeDeclaration[];
};

export type GlobalStateStore = {
  uiState: UiState;
  visualizer: VisualizerConfig;
  latestProgramState: ProgramState;
  consoleChunks: string[];
};

export const DEFAULT_GLOBAL_STORE: GlobalStateStore = {
  uiState: {
    visualizerDimension: {
      width: 800,
      height: 400,
    },
    currFocusedTab: '0',
  },
  visualizer: {
    visualizerType: VisualizerType.LINKED_LIST,
    userAnnotation: {
      stackAnnotation: {},
      typeAnnotation: {},
    },
    impossibleRoles: {},
    visComponent: visualizerFactory(VisualizerType.LINKED_LIST),
    parser: parserFactory(VisualizerType.LINKED_LIST),
    typeDeclarations: [],
  },
  latestProgramState: INITIAL_PROGRAM_STATE,
  consoleChunks: [],
};

type GlobalStoreActions = {
  setVisualizerType: (type: VisualizerType) => void;
  updateDimensions: (width: number, height: number) => void;
  updateCurrFocusedTab: (tab: string) => void;
  updateUserAnnotation: (annotation: UserAnnotation) => void;
  updateStackAnnotation: (annotation: StackAnnotation) => void;
  updateTypeAnnotation: (annotation: DataStructureAnnotation) => void;
  removeTypeAnnotation: (typeName: string) => void;
  setImpossibleRole: (typeName: string, role: StructRole | null) => void;
  addTypeDeclaration: (type: TypeDeclaration) => void;
  setLatestProgramState: (programState: ProgramState) => void;
  clearTypeDeclarations: () => void;
  clearUserAnnotation: () => void;
  appendConsoleChunks: (chunk: string | string[]) => void;
  resetConsoleChunks: () => void;
};

const withoutKey = <T,>(record: Record<string, T>, key: string): Record<string, T> => {
  if (!(key in record)) return record;
  const next = { ...record };
  delete next[key];
  return next;
};

export const useGlobalStore: UseBoundStore<StoreApi<GlobalStateStore & GlobalStoreActions>> =
  create<GlobalStateStore & GlobalStoreActions>()(
    devtools((set, get) => ({
      ...DEFAULT_GLOBAL_STORE,
      setVisualizerType: (type: VisualizerType) => {
        set(
          (state) => ({
            visualizer: {
              ...state.visualizer,
              visualizerType: type,
              visComponent: visualizerFactory(type),
              parser: parserFactory(type),
            },
          }),
          false,
          'setVisualizerType'
        );
      },
      updateDimensions: (width: number, height: number) => {
        set((state) => ({
          ...state,
          uiState: {
            visualizerDimension: { width, height },
            currFocusedTab: state.uiState.currFocusedTab,
          },
        }));
      },
      updateCurrFocusedTab: (tab: string) => {
        set((state) => ({
          ...state,
          uiState: {
            visualizerDimension: state.uiState.visualizerDimension,
            currFocusedTab: tab,
          },
        }));
      },
      updateUserAnnotation: (annotation: UserAnnotation) => {
        set(
          (state) => ({
            visualizer: {
              ...state.visualizer,
              userAnnotation: annotation,
            },
          }),
          false,
          'updateUserAnnotation'
        );
        useFrontendStateStore.getState().setAnnotation(get().visualizer.userAnnotation);
      },
      updateStackAnnotation: (stackAnnotation) => {
        set(
          (state) => ({
            visualizer: {
              ...state.visualizer,
              userAnnotation: {
                ...state.visualizer.userAnnotation,
                stackAnnotation: {
                  ...state.visualizer.userAnnotation.stackAnnotation,
                  ...stackAnnotation,
                },
              },
            },
          }),
          false,
          'updateStackAnnotation'
        );
        useFrontendStateStore.getState().setAnnotation(get().visualizer.userAnnotation);
      },
      updateTypeAnnotation: (typeAnnotation) => {
        set(
          (state) => ({
            visualizer: {
              ...state.visualizer,
              impossibleRoles: withoutKey(
                state.visualizer.impossibleRoles,
                typeAnnotation.typeName
              ),
              userAnnotation: {
                ...state.visualizer.userAnnotation,
                typeAnnotation: {
                  ...state.visualizer.userAnnotation.typeAnnotation,
                  [typeAnnotation.typeName]: typeAnnotation,
                },
              },
            },
          }),
          false,
          'updateTypeAnnotation'
        );
        useFrontendStateStore.getState().setAnnotation(get().visualizer.userAnnotation);
      },
      removeTypeAnnotation: (typeName) => {
        set(
          (state) => ({
            visualizer: {
              ...state.visualizer,
              impossibleRoles: withoutKey(state.visualizer.impossibleRoles, typeName),
              userAnnotation: {
                ...state.visualizer.userAnnotation,
                typeAnnotation: withoutKey(
                  state.visualizer.userAnnotation.typeAnnotation,
                  typeName
                ),
              },
            },
          }),
          false,
          'removeTypeAnnotation'
        );
        useFrontendStateStore.getState().setAnnotation(get().visualizer.userAnnotation);
      },
      setImpossibleRole: (typeName, role) => {
        set(
          (state) => ({
            visualizer: {
              ...state.visualizer,
              impossibleRoles:
                role === null
                  ? withoutKey(state.visualizer.impossibleRoles, typeName)
                  : { ...state.visualizer.impossibleRoles, [typeName]: role },
            },
          }),
          false,
          'setImpossibleRole'
        );
      },
      addTypeDeclaration: (type: TypeDeclaration) => {
        const annotation = defaultAnnotation(type);
        set(
          (state) => {
            const { userAnnotation, typeDeclarations } = state.visualizer;
            return {
              visualizer: {
                ...state.visualizer,
                typeDeclarations: [...typeDeclarations, type],
                userAnnotation:
                  annotation === null
                    ? userAnnotation
                    : {
                        ...userAnnotation,
                        typeAnnotation: {
                          ...userAnnotation.typeAnnotation,
                          [annotation.typeName]: annotation,
                        },
                      },
              },
            };
          },
          false,
          'addTypeDeclaration'
        );
        if (annotation !== null) {
          useFrontendStateStore.getState().setAnnotation(get().visualizer.userAnnotation);
        }
      },
      setLatestProgramState: (programState: ProgramState) => {
        set({ latestProgramState: programState }, false, 'setLatestProgramState');
      },
      clearTypeDeclarations: () => {
        set(
          (state) => ({
            visualizer: {
              ...state.visualizer,
              typeDeclarations: [],
              impossibleRoles: {},
              userAnnotation: {
                ...state.visualizer.userAnnotation,
                typeAnnotation: {},
              },
            },
          }),
          false,
          'clearTypeDeclarations'
        );
      },
      clearUserAnnotation: () => {
        set(
          (state) => ({
            visualizer: {
              ...state.visualizer,
              impossibleRoles: {},
              userAnnotation: {
                stackAnnotation: {},
                typeAnnotation: {},
              },
            },
          }),
          false,
          'clearUserAnnotation'
        );
        useFrontendStateStore.getState().setAnnotation(get().visualizer.userAnnotation);
      },
      appendConsoleChunks: (chunk: string | string[]) => {
        if (Array.isArray(chunk)) {
          set((state) => ({ consoleChunks: [...state.consoleChunks, ...chunk] }));
        } else {
          set((state) => ({ consoleChunks: [...state.consoleChunks, chunk] }));
        }
      },
      setConsoleChunks: (chunk: string[]) => {
        set(() => ({ consoleChunks: chunk }));
      },
      resetConsoleChunks: () => {
        set(() => ({ consoleChunks: [] }));
      },
    }))
  );
