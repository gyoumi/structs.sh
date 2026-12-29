import { DebugType, isAnonymousStruct, resolveTypeIndex, unqualifiedType } from './debugSection';
import type { Visit } from './heap';
import { formatAddress, readValue, Value } from './values';

export type HeapField = { typeName: string; value: Value };

/**
 * A struct that another starts with: its `field`, or that array's first element.
 * `fieldTypes` has the type name of each of the starting struct's own fields.
 */
export type StructStart = {
  field: string;
  typeName: string;
  fieldTypes: Record<string, string>;
  startsWith?: StructStart;
};

export type HeapEntry = {
  addr: string;
  typeName: string;
  value: Record<string, HeapField>;
  startsWith?: StructStart;
};

export type StructType = Extract<DebugType, { kind: 'struct' }>;

const structName = (types: DebugType[], index: number) => {
  const type = types[resolveTypeIndex(types, index)];
  return isAnonymousStruct(type) ? unqualifiedType(types, index).name : type.name;
};

const firstStruct = (types: DebugType[], index: number): number | null => {
  const type = types[resolveTypeIndex(types, index)];
  if (type.kind === 'array') return firstStruct(types, type.of);
  return type.kind === 'struct' ? index : null;
};

/** The field a struct starts with. In a union, nothing says which field is in use. */
const firstField = (types: DebugType[], { fields }: StructType) => {
  const first = fields.find(({ offset, type }) => offset === 0 && types[type].size > 0);
  return first && !first.inUnion && first.bitSize === undefined ? first : null;
};

type Start = { type: number; description: StructStart };
const starts = new WeakMap<StructType, Start | null>();

/** What the struct of type `index` starts with, worked out once for each struct. */
const startOfType = (types: DebugType[], index: number): Start | null => {
  const struct = types[resolveTypeIndex(types, index)] as StructType;
  const known = starts.get(struct);
  if (known !== undefined) return known;

  const field = firstField(types, struct);
  const type = field && firstStruct(types, field.type);
  let start: Start | null = null;
  if (field && type !== null) {
    const { fields } = types[resolveTypeIndex(types, type)] as StructType;
    const fieldTypes = Object.fromEntries(fields.map((f) => [f.name, types[f.type].name]));
    const typeName = structName(types, type);
    start = { type, description: { field: field.name, typeName, fieldTypes } };
    const next = startOfType(types, type);
    if (next) start.description.startsWith = next.description;
  }
  starts.set(struct, start);
  return start;
};

/**
 * What a struct the walk found starts with. Nothing if it's only known of
 * through a union, which may not hold it.
 */
export const startOf = (types: DebugType[], { type, inUnion }: Visit): Start | null =>
  inUnion ? null : startOfType(types, type);

/**
 * The first type that passes `test`, of a struct the walk found, the one it
 * starts with, the one that starts with, and so on. null if none does.
 */
export const findInStarts = (
  types: DebugType[],
  struct: Visit,
  test: (type: number) => boolean
): number | null => {
  let { type }: { type: number | null } = struct;
  while (type !== null && !test(type)) type = startOf(types, { ...struct, type })?.type ?? null;
  return type;
};

/** The entry of a struct the walk found. */
export const readHeapEntry = (types: DebugType[], struct: Visit, memory: DataView): HeapEntry => {
  const { type: index, address } = struct;
  const resolved = resolveTypeIndex(types, index);
  const { fields } = types[resolved] as StructType;
  const whole = readValue(types, resolved, memory, address) as Record<string, Value>;
  const entry: HeapEntry = {
    addr: formatAddress(address),
    typeName: structName(types, index),
    value: Object.fromEntries(
      fields.map(({ name, type }) => [name, { typeName: types[type].name, value: whole[name] }])
    ),
  };
  const start = startOf(types, struct);
  if (start) entry.startsWith = start.description;
  return entry;
};
