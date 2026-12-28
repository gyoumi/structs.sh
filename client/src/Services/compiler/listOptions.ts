import {
  type DebugType,
  type ListOptions,
  resolveType,
  selfLinks,
} from '../debugger/wasm/debugSection';
import {
  type Field,
  isFlag,
  isNumber,
  isText,
  isUnion,
  type Struct,
  toTreeField,
} from './findTrees';

/** The debugger can't read a longer number, such as a `long double`: see readNumber in values.ts. */
const LONGEST_NUMBER = 8;

/** What the struct's nodes can show in a list. Null: it has no pointer to itself, or is a union. */
export const listOptions = (types: DebugType[], struct: Struct): ListOptions | null => {
  const links = selfLinks(types, struct);
  if (links.length === 0 || isUnion(struct)) return null;
  const typeOf = (field: Field) => resolveType(types, field.type);
  const isPlainValue = (type: DebugType) => isNumber(type) || isText(types, type);
  const values = struct.fields.filter((field) => {
    const type = typeOf(field);
    return (
      isPlainValue(type) || type.kind === 'pointer' || (type.kind === 'struct' && !isUnion(type))
    );
  });
  const isReadable = (type: DebugType) =>
    isPlainValue(type) && (type.kind === 'array' || type.size <= LONGEST_NUMBER);
  // An address says little about a node, so a pointer is only shown when there's nothing else.
  const value =
    values.find((field) => isReadable(typeOf(field)) && !isFlag(typeOf(field))) ??
    values.find((field) => isFlag(typeOf(field))) ??
    values.find((field) => !links.includes(field)) ??
    values[0];
  return { values: values.map((field) => toTreeField(types, field)), value: value.name };
};
