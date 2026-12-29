import { DebugType, isAnonymousStruct, resolveTypeIndex, unqualifiedType } from './debugSection';
import { formatAddress, readValue, Value } from './values';

export type HeapField = { typeName: string; value: Value };

/** A struct that another starts with: its `field`, or that array's first element. */
export type StructStart = { field: string; typeName: string; startsWith?: StructStart };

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

/** The field at a struct's address, if no other shares any of its memory. */
const firstField = (types: DebugType[], { fields }: StructType) => {
  const first = fields.find(
    ({ offset, bitSize, type }) => offset === 0 && bitSize === undefined && types[type].size > 0
  );
  if (!first) return null;
  const { size } = types[first.type];
  // In a union, nothing says which of the fields that share memory is live.
  const shared = fields.some(
    (other) =>
      other !== first &&
      (other.bitOffset === undefined
        ? other.offset < size && types[other.type].size > 0
        : other.bitOffset < size * 8)
  );
  return shared ? null : first;
};

type Start = { type: number; description: StructStart };
const starts = new WeakMap<StructType, Start | null>();

/** What the struct of type `index` starts with, worked out once for each struct. */
const startOf = (types: DebugType[], index: number): Start | null => {
  const struct = types[resolveTypeIndex(types, index)] as StructType;
  const known = starts.get(struct);
  if (known !== undefined) return known;

  const field = firstField(types, struct);
  const type = field && firstStruct(types, field.type);
  let start: Start | null = null;
  if (field && type !== null) {
    start = { type, description: { field: field.name, typeName: structName(types, type) } };
    const next = startOf(types, type);
    if (next) start.description.startsWith = next.description;
  }
  starts.set(struct, start);
  return start;
};

/**
 * The first type that passes `test`, of the struct of type `index`, the one it
 * starts with, the one that starts with, and so on. null if none does.
 */
export const findInStarts = (
  types: DebugType[],
  index: number,
  test: (type: number) => boolean
): number | null => {
  let type: number | null = index;
  while (type !== null && !test(type)) type = startOf(types, type)?.type ?? null;
  return type;
};

/** The struct of type `index` at an address. */
export const readHeapEntry = (
  types: DebugType[],
  index: number,
  memory: DataView,
  address: number
): HeapEntry => {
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
  const start = startOf(types, index);
  if (start) entry.startsWith = start.description;
  return entry;
};
