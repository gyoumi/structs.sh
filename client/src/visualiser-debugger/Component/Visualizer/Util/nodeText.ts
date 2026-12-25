import type { Value } from '@/Services/debugger/wasm/values';
import {
  isStackVariableLabelled,
  UserAnnotation,
} from '@/visualiser-debugger/Types/annotationType';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';
import { NOT_SET } from './util';

const LONGEST_LABEL = 11;

const CHAR_ESCAPES: Record<number, string> = {
  0: '\\0',
  7: '\\a',
  8: '\\b',
  9: '\\t',
  10: '\\n',
  11: '\\v',
  12: '\\f',
  13: '\\r',
  39: "\\'",
  92: '\\\\',
};

const charLabel = (code: number) => {
  const isPrintable = code >= 32 && code <= 126;
  const written = CHAR_ESCAPES[code] ?? (isPrintable ? String.fromCharCode(code) : null);
  return written === null ? String(code) : `'${written}'`;
};

/** A value as one line of text. A struct has no short form in C, and its fields can have any name. */
const textOf = (value: Value): string => {
  if (value === null) return '';
  if (Array.isArray(value)) return value.map(textOf).join(',');
  return typeof value === 'object' ? '{…}' : String(value);
};

/** What a node says. A value that isn't set yet is null. */
export const labelOf = (value: Value, isChar: boolean) => {
  if (value === null) return NOT_SET;
  const label = isChar && typeof value === 'number' ? charLabel(value) : textOf(value);
  return label.length > LONGEST_LABEL ? `${label.slice(0, LONGEST_LABEL - 1)}…` : label;
};

/** The variables pointing at a node, in the order the step's `variables` has them. */
export type NodeNames = { key: string; names: string[] };

/** The variables labelled at each address. */
export const namesByNode = (
  { variables }: ProgramState,
  { stackAnnotation }: UserAnnotation
): Map<string, string[]> => {
  const names = new Map<string, string[]>();
  Object.entries(variables).forEach(([name, variable]) => {
    if (typeof variable.value !== 'string') return;
    if (!isStackVariableLabelled(stackAnnotation, name, variable)) return;
    names.set(variable.value, [...(names.get(variable.value) ?? []), name]);
  });
  return names;
};

/** The names at each of these nodes that has one. */
export const namesAt = (keys: string[], names: ReadonlyMap<string, string[]>): NodeNames[] =>
  keys.flatMap((key) => {
    const pointing = names.get(key);
    return pointing === undefined ? [] : [{ key, names: pointing }];
  });
