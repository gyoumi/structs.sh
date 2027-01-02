import { readFileSync } from 'node:fs';
import { toProgramState } from '@/Services/debugger/formatRecording';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import type { Recording } from '@/Services/debugger/wasm/recording';
import { record } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import type { StackAnnotation, UserAnnotation } from '@/visualiser-debugger/Types/annotationType';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';
import { defaultAnnotation } from '../../../Configuration/structRoles';
import type { DrawnTrees } from '../drawTrees';

// Helpers for drawTrees' tests (docs/structs-compiler.md, section 11). A
// program is recorded for real, and each step is the ProgramState the page
// gets (toProgramState). The annotation is what the store holds after the
// recorder's types are added: each struct's defaultAnnotation.

/** A C file next to this one. Node environment only. */
export const localProgram = (name: string) =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');

/** A C file in e2e/programs. Node environment only. */
export const e2eProgram = (name: string) =>
  readFileSync(new URL(`../../../../../../../e2e/programs/${name}`, import.meta.url), 'utf8');

/** What the store's userAnnotation is once `types` are added, with `stackAnnotation`. */
export const defaultAnnotations = (
  types: TypeDeclaration[],
  stackAnnotation: StackAnnotation = {}
): UserAnnotation => ({
  typeAnnotation: Object.fromEntries(
    types.flatMap((type) => {
      const annotation = defaultAnnotation(type);
      return annotation === null ? [] : [[type.typeName, annotation]];
    })
  ),
  stackAnnotation,
});

export type Recorded = {
  name: string;
  recording: Recording;
  states: ProgramState[];
  annotation: UserAnnotation;
};

export const recorded = async (name: string, source: string): Promise<Recorded> => {
  const recording = await record(name, source);
  const file = { name, code: source };
  return {
    name,
    recording,
    states: recording.steps.map((step) => toProgramState(file, step)),
    annotation: defaultAnnotations(recording.types),
  };
};

/** The step on the line whose comment ends with `@marker`. */
export const stepAtMarker = ({ name, states }: Recorded, source: string, marker: string) => {
  const line = source.split('\n').findIndex((text) => text.trimEnd().endsWith(`@${marker}`)) + 1;
  const state = states.find((each) => each.location.lineNumber === line);
  if (!state) {
    throw new Error(
      `${name} has no step on line ${line} (@${marker}); steps: ${states.map((s) => s.location.lineNumber).join(' ')}`
    );
  }
  return state;
};

/** Each drawn node as `label@x,y`, keyed by nothing but order. */
export const showNodes = (trees: DrawnTrees | undefined) =>
  trees === undefined
    ? 'undefined'
    : trees.nodes.map(({ label, x, y }) => `${label}@${x},${y}`).join(' ') || '(none)';

/** Each edge as `fromLabel↙toLabel` (left) or `fromLabel↘toLabel` (right). */
export const showEdges = (trees: DrawnTrees | undefined) => {
  if (trees === undefined) return 'undefined';
  const label = (key: string) =>
    trees.nodes.find((node) => node.key === key)?.label ?? `(undrawn ${key})`;
  return (
    trees.edges
      .map(({ from, side, to }) => `${label(from)}${side === 'left' ? '↙' : '↘'}${label(to)}`)
      .join(' ') || '(none)'
  );
};

/**
 * Each entry of `names` as `label: name name`, sorted. An entry with no names
 * shows as `label: (no names)`: `names` has only nodes with at least one.
 */
export const showNames = (trees: DrawnTrees | undefined) => {
  if (trees === undefined) return ['undefined'];
  const label = (key: string) =>
    trees.nodes.find((node) => node.key === key)?.label ?? `(undrawn ${key})`;
  return trees.names
    .map(({ key, names }) => `${label(key)}: ${names.join(' ') || '(no names)'}`)
    .sort();
};

/** The heap and variables of a step, for messages. */
export const describeState = (state: ProgramState) =>
  `${state.location.function}:${state.location.lineNumber} \`${state.location.lineText.trim()}\``;
