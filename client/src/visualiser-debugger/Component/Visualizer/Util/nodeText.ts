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

/** What a node says. A value that isn't set yet is null. */
export const labelOf = (value: Value, isChar: boolean) => {
  if (value === null) return NOT_SET;
  const label = isChar && typeof value === 'number' ? charLabel(value) : String(value);
  return label.length > LONGEST_LABEL ? `${label.slice(0, LONGEST_LABEL - 1)}…` : label;
};

/** The variables labelled at each address, in the order the step has them. */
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
