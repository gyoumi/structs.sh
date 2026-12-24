import type { HeapEntry, HeapField } from '../heap';
import type { Recording, Step } from '../recording';
import { describeHeap, stepsOf } from './recordingTestKit';

// Helpers for the tests of `unset` on a heap entry's fields (docs/
// structs-compiler.md, section 12): a field none of whose bytes were written
// since its allocation has `unset: true`, and any other field no `unset`.

/** "unset", "set", or what's wrong with its `unset` key, for one field. */
export const stateOf = (field: HeapField): string => {
  if (!('unset' in field)) return 'set';
  return field.unset === true
    ? 'unset'
    : `unset: ${JSON.stringify(field.unset)} (should be true or absent)`;
};

/** Each field of an entry as "unset" or "set", by name. */
export const statesOf = (entry: HeapEntry | undefined): Record<string, string> | undefined =>
  entry &&
  Object.fromEntries(Object.entries(entry.value).map(([name, field]) => [name, stateOf(field)]));

/** Each field of an entry with its value as recorded, unset or not, by name. */
export const rawValuesOf = (entry: HeapEntry | undefined) =>
  entry &&
  Object.fromEntries(Object.entries(entry.value).map(([name, field]) => [name, field.value]));

/** An entry as "<type> at <address> {field: value (unset), ...}", for messages. */
export const describeFields = (entry: HeapEntry | undefined) =>
  entry === undefined
    ? 'no entry'
    : `${entry.typeName} at ${entry.addr} {${Object.entries(entry.value)
        .map(
          ([name, field]) =>
            `${name}: ${JSON.stringify(field.value)}${'unset' in field ? ` (unset: ${JSON.stringify(field.unset)})` : ''}`
        )
        .join(', ')}}`;

/** The line of the source whose text ends with `// @marker`. */
export const markerLine = (source: string, marker: string) => {
  const line = source.split('\n').findIndex((text) => text.trimEnd().endsWith(`// @${marker}`)) + 1;
  if (line === 0) throw new Error(`no line marked @${marker}`);
  return line;
};

/** The index of the first step on the line marked `@marker`: the state before that line runs. */
export const stepIndexAt = (recording: Recording, source: string, marker: string) => {
  const line = markerLine(source, marker);
  const index = recording.steps.findIndex((step) => step.line === line);
  if (index === -1) {
    throw new Error(
      `no step on line ${line} (@${marker}); steps: ${stepsOf(recording).join(', ')}`
    );
  }
  return index;
};

/** The heap entry a pointer variable points at, at a step. */
export const entryOf = (step: Step, variable: string): HeapEntry | undefined => {
  const pointer = step.variables[variable]?.value;
  return typeof pointer === 'string' ? step.heap[pointer] : undefined;
};

/** "@marker (line N): <entry>", with the whole heap when there's no entry, for messages. */
export const describeAt = (step: Step, marker: string, variable: string) => {
  const entry = entryOf(step, variable);
  return `@${marker} (line ${step.line}), ${variable} = ${JSON.stringify(step.variables[variable]?.value)}: ${
    entry ? describeFields(entry) : `no entry; the heap holds ${describeHeap(step)}`
  }`;
};

/** Every field, at every step, whose `unset` key is there but isn't `true`, as "step N line L: <address>.<field>". */
export const badUnsetKeys = (steps: Step[]) =>
  steps.flatMap((step, index) =>
    Object.values(step.heap).flatMap((entry) =>
      Object.entries(entry.value)
        .filter(([, field]) => 'unset' in field && field.unset !== true)
        .map(
          ([name, field]) =>
            `step ${index + 1} line ${step.line}: ${entry.addr}.${name} has ${stateOf(field)}`
        )
    )
  );

/** Every field, at every step, that has an `unset` key, as "step N line L: <address>.<field>". */
export const fieldsWithUnsetKey = (steps: Step[]) =>
  steps.flatMap((step, index) =>
    Object.values(step.heap).flatMap((entry) =>
      Object.entries(entry.value)
        .filter(([, field]) => 'unset' in field)
        .map(
          ([name]) =>
            `step ${index + 1} ${step.function}:${step.line}: ${entry.typeName} at ${entry.addr}.${name}`
        )
    )
  );
