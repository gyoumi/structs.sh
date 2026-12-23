import {
  type DebugSection,
  type DebugType,
  resolveType,
  resolveTypeIndex,
} from '../debugger/wasm/debugSection';
import { isChar } from '../debugger/wasm/values';
import type { VisualTree } from '../debugger/wasm/visualSection';

type Struct = Extract<DebugType, { kind: 'struct' }>;

const isNamedAsPair = (left: string, right: string) => {
  const [from, to] = [left.toLowerCase(), right.toLowerCase()];
  return (
    (from.includes('left') && from.replace('left', 'right') === to) ||
    (from.startsWith('l') && `r${from.slice(1)}` === to)
  );
};

const childLinks = (types: DebugType[], struct: Struct) => {
  const index = types.indexOf(struct);
  const links = struct.fields
    .filter((field) => {
      const type = resolveType(types, field.type);
      return (
        type.kind === 'pointer' && type.to !== null && resolveTypeIndex(types, type.to) === index
      );
    })
    .map((field) => field.name);
  return links.flatMap((left) => {
    const right = links.find((other) => isNamedAsPair(left, other));
    return right === undefined ? [] : [{ left, right }];
  })[0];
};

const valueField = (types: DebugType[], struct: Struct) => {
  const isNumber = (index: number) => ['int', 'float'].includes(resolveType(types, index).kind);
  const isText = (index: number) => {
    const type = resolveType(types, index);
    return type.kind === 'array' && isChar(resolveType(types, type.of));
  };
  const field =
    struct.fields.find(({ type }) => isNumber(type)) ??
    struct.fields.find(({ type }) => isText(type));
  return field?.name;
};

const inferTree = (types: DebugType[], struct: Struct): VisualTree | null => {
  const links = childLinks(types, struct);
  const value = valueField(types, struct);
  if (links === undefined || value === undefined) return null;
  return { struct: struct.name, value, ...links };
};

/** The program's structs that are tree nodes, worked out from their fields unless `annotated`. */
export const findTrees = ({ types }: DebugSection, annotated: VisualTree | null): VisualTree[] =>
  types.flatMap((type) => {
    if (type.kind !== 'struct') return [];
    const tree = type.name === annotated?.struct ? annotated : inferTree(types, type);
    return tree === null ? [] : [tree];
  });
