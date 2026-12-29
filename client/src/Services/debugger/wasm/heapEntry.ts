import { DebugType, isAnonymousStruct, resolveTypeIndex, unqualifiedType } from './debugSection';
import { formatAddress, readValue, Value } from './values';

export type HeapField = { typeName: string; value: Value };

export type HeapEntry = {
  addr: string;
  typeName: string;
  value: Record<string, HeapField>;
  /** The struct this one starts with, which is at the same address. */
  startsWith?: HeapEntry;
};

export type StructType = Extract<DebugType, { kind: 'struct' }>;

const firstStruct = (types: DebugType[], index: number): number | null => {
  const type = types[resolveTypeIndex(types, index)];
  if (type.kind === 'array') return firstStruct(types, type.of);
  return type.kind === 'struct' ? index : null;
};

/** The type of the struct that a struct starts with, or null. */
const startOf = (types: DebugType[], struct: StructType): number | null => {
  const starts = struct.fields.filter((field) =>
    // A bit-field's place is its bitOffset: its offset is always 0.
    field.bitSize === undefined
      ? field.offset === 0 && types[field.type].size > 0
      : field.bitOffset === 0
  );
  // Only a union has several, and only one of them is live.
  if (starts.length !== 1 || starts[0].bitSize !== undefined) return null;
  return firstStruct(types, starts[0].type);
};

/** Whether a struct starts with one of type `inner`, or starts with a struct that does. */
export const startsWithStruct = (types: DebugType[], struct: StructType, inner: number) => {
  let start = startOf(types, struct);
  while (start !== null) {
    const resolved = resolveTypeIndex(types, start);
    if (resolved === inner) return true;
    start = startOf(types, types[resolved] as StructType);
  }
  return false;
};

/** The struct of type `index` at an address. */
export const readHeapEntry = (
  types: DebugType[],
  index: number,
  memory: DataView,
  address: number
): HeapEntry => {
  const resolved = resolveTypeIndex(types, index);
  const type = types[resolved] as StructType;
  const whole = readValue(types, resolved, memory, address) as Record<string, Value>;
  const entry: HeapEntry = {
    addr: formatAddress(address),
    typeName: isAnonymousStruct(type) ? unqualifiedType(types, index).name : type.name,
    value: Object.fromEntries(
      type.fields.map((field) => [
        field.name,
        { typeName: types[field.type].name, value: whole[field.name] },
      ])
    ),
  };
  const start = startOf(types, type);
  if (start !== null) entry.startsWith = readHeapEntry(types, start, memory, address);
  return entry;
};
