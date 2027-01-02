import {
  type DebugSection,
  type DebugType,
  resolveType,
  selfLinks,
  type TreeField,
  type TreeOptions,
} from '../debugger/wasm/debugSection';
import { createTypeTable } from '../debugger/wasm/typeTable';
import { isChar } from '../debugger/wasm/values';
import type { VisualTree } from '../debugger/wasm/visualSection';

export type Struct = Extract<DebugType, { kind: 'struct' }>;

export type Field = Struct['fields'][number];

const isNamedAsPair = (left: string, right: string) => {
  const [from, to] = [left.toLowerCase(), right.toLowerCase()];
  return (
    (from.includes('left') && from.replace('left', 'right') === to) ||
    (from.startsWith('l') && `r${from.slice(1)}` === to)
  );
};

const childLinks = (types: DebugType[], struct: Struct) => {
  const links = selfLinks(types, struct).map((field) => field.name);
  return links.flatMap((left) => {
    const right = links.find((other) => isNamedAsPair(left, other));
    return right === undefined ? [] : [{ left, right }];
  })[0];
};

export const isFlag = ({ name }: DebugType) => name === '_Bool' || name.startsWith('enum ');

export const isNumber = (type: DebugType) => type.kind === 'int' || type.kind === 'float';

export const isText = (types: DebugType[], type: DebugType) =>
  type.kind === 'array' && isChar(resolveType(types, type.of));

const valueField = (types: DebugType[], struct: Struct) => {
  const typeOf = (field: Field) => resolveType(types, field.type);
  const field =
    struct.fields.find((each) => isNumber(typeOf(each)) && !isFlag(typeOf(each))) ??
    struct.fields.find((each) => isText(types, typeOf(each))) ??
    struct.fields.find((each) => isFlag(typeOf(each)));
  return field?.name;
};

const inferTree = (types: DebugType[], struct: Struct): VisualTree | null => {
  const links = childLinks(types, struct);
  const value = valueField(types, struct);
  if (links === undefined || value === undefined) return null;
  return { struct: struct.name, value, ...links };
};

export const isUnion = (struct: Struct) => struct.name.startsWith('union ');

const treeStructs = (types: DebugType[], annotated: VisualTree | null) => {
  const found = new Map<string, { struct: Struct; tree: VisualTree }>();
  types.forEach((type) => {
    if (type.kind !== 'struct' || isUnion(type) || found.has(type.name)) return;
    const tree = type.name === annotated?.struct ? annotated : inferTree(types, type);
    if (tree !== null) found.set(type.name, { struct: type, tree });
  });
  return found;
};

/** The program's structs that are tree nodes, worked out from their fields unless `annotated`. */
export const findTrees = (debug: DebugSection, annotated: VisualTree | null): VisualTree[] =>
  [...treeStructs(createTypeTable(debug.types).types, annotated).values()].map(({ tree }) => tree);

export const toTreeField = (types: DebugType[], { name, type }: Field): TreeField => {
  const resolved = resolveType(types, type);
  return {
    name,
    typeName: types[type].name,
    isChar: resolved.kind === 'int' && resolved.name === 'char',
  };
};

const optionsFor = (types: DebugType[], struct: Struct, tree: VisualTree | null): TreeOptions => {
  const links = selfLinks(types, struct);
  const canBeValue = (field: Field) => {
    const type = resolveType(types, field.type);
    return isNumber(type) || isText(types, type) || field.name === tree?.value;
  };
  return {
    values: struct.fields.filter(canBeValue).map((field) => toTreeField(types, field)),
    links: struct.fields
      .filter(
        (field) => links.includes(field) || field.name === tree?.left || field.name === tree?.right
      )
      .map((field) => toTreeField(types, field)),
    found: tree && { value: tree.value, left: tree.left, right: tree.right },
  };
};

/** By name, each struct that could be drawn as a tree: it has a value and two links to itself. */
export const treeOptions = (
  debug: DebugSection,
  annotated: VisualTree | null
): Map<string, TreeOptions> => {
  const { types } = createTypeTable(debug.types);
  const trees = treeStructs(types, annotated);
  const options = new Map<string, TreeOptions>();
  types.forEach((type) => {
    if (type.kind !== 'struct' || isUnion(type) || options.has(type.name)) return;
    const found = trees.get(type.name);
    const struct = found?.struct ?? type;
    const each = optionsFor(types, struct, found?.tree ?? null);
    if (each.values.length >= 1 && each.links.length >= 2) options.set(type.name, each);
  });
  return options;
};
