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

const isFlag = ({ name }: DebugType) => name === '_Bool' || name.startsWith('enum ');

const valueField = (types: DebugType[], struct: Struct) => {
  const typeOf = (field: Struct['fields'][number]) => resolveType(types, field.type);
  const isNumber = (type: DebugType) => type.kind === 'int' || type.kind === 'float';
  const isText = (type: DebugType) => type.kind === 'array' && isChar(resolveType(types, type.of));
  const field =
    struct.fields.find((each) => isNumber(typeOf(each)) && !isFlag(typeOf(each))) ??
    struct.fields.find((each) => isText(typeOf(each))) ??
    struct.fields.find((each) => isFlag(typeOf(each)));
  return field?.name;
};

const inferTree = (types: DebugType[], struct: Struct): VisualTree | null => {
  const links = childLinks(types, struct);
  const value = valueField(types, struct);
  if (links === undefined || value === undefined) return null;
  return { struct: struct.name, value, ...links };
};

const isUnion = (struct: Struct) => struct.name.startsWith('union ');

/** The program's structs that are tree nodes, worked out from their fields unless `annotated`. */
export const findTrees = ({ types }: DebugSection, annotated: VisualTree | null): VisualTree[] => {
  const found = new Map<string, VisualTree>();
  types.forEach((type) => {
    if (type.kind !== 'struct' || isUnion(type) || found.has(type.name)) return;
    const tree = type.name === annotated?.struct ? annotated : inferTree(types, type);
    if (tree !== null) found.set(type.name, tree);
  });
  return [...found.values()];
};
