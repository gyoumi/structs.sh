import {
  type DebugSection,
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

const optionsFor = (types: DebugType[], struct: Struct): ListOptions | null => {
  const links = selfLinks(types, struct);
  if (links.length === 0) return null;
  const typeOf = (field: Field) => resolveType(types, field.type);
  const isPlainValue = (type: DebugType) => isNumber(type) || isText(types, type);
  const values = struct.fields.filter((field) => {
    const type = typeOf(field);
    return (
      isPlainValue(type) || type.kind === 'pointer' || (type.kind === 'struct' && !isUnion(type))
    );
  });
  // An address says little about a node, so a pointer is only shown when there's nothing else.
  const value =
    values.find((field) => isPlainValue(typeOf(field)) && !isFlag(typeOf(field))) ??
    values.find((field) => isFlag(typeOf(field))) ??
    values.find((field) => !links.includes(field)) ??
    values[0];
  return { values: values.map((field) => toTreeField(types, field)), value: value.name };
};

/** By name, each struct that could be drawn as a list: it has a pointer to itself. */
export const listOptions = ({ types }: DebugSection): Map<string, ListOptions> => {
  const options = new Map<string, ListOptions>();
  types.forEach((type) => {
    if (type.kind !== 'struct' || isUnion(type) || options.has(type.name)) return;
    const each = optionsFor(types, type);
    if (each !== null) options.set(type.name, each);
  });
  return options;
};
