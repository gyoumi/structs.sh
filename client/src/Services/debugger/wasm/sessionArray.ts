import { type DebugSection, type DebugType, resolveType } from './debugSection';
import { createTypeTable } from './typeTable';
import type { Allocation } from './heap';
import type { ArraySnapshot } from './recorder';
import { formatAddress, readValue } from './values';
import type { VisualArray } from './visualSection';

/** Where a struct keeps the pointer to one of its arrays, and what the pointer points to. */
type ElementsLayout = { offset: number; elemType: number; elemSize: number };

export type ArrayLayout = {
  structSize: number;
  data: ElementsLayout;
  /** The second array, if the annotation has a `state`. */
  state: ElementsLayout | null;
  sizeOffset: number;
  sizeType: number;
};

const inAllocation = (
  allocationOf: (address: number) => Allocation | null,
  address: number,
  size: number
) => {
  const allocation = allocationOf(address);
  return allocation !== null && address + size <= allocation.start + allocation.size;
};

/** Whether `readValue` can read it. An `__int128` is an integer too, but too wide. */
const isReadableInteger = (type: DebugType) =>
  type.kind === 'int' && [1, 2, 4, 8].includes(type.size);

type StructType = Extract<DebugType, { kind: 'struct' }>;

const fieldNamed = (struct: StructType, name: string, part: string) => {
  const field = struct.fields.find((candidate) => candidate.name === name);
  if (!field) throw new Error(`${struct.name} has no field ${name} for the array's ${part}.`);
  return field;
};

/** The array that the field `name` points to, for the annotation's `part`. */
const elementsLayout = (
  types: DebugType[],
  struct: StructType,
  name: string,
  part: 'data' | 'state'
): ElementsLayout => {
  const field = fieldNamed(struct, name, part);
  const pointer = resolveType(types, field.type);
  if (pointer.kind !== 'pointer' || pointer.to === null) {
    throw new Error(
      `${struct.name}.${name} has type ${types[field.type].name}, not a pointer to an integer.`
    );
  }
  const element = resolveType(types, pointer.to);
  if (!isReadableInteger(element)) {
    throw new Error(
      `${struct.name}.${name} points to ${types[pointer.to].name}, not an integer of 1, 2, 4 or 8 bytes.`
    );
  }
  return { offset: field.offset, elemType: pointer.to, elemSize: element.size };
};

/** Resolves and validates `visual.array` against DWARF types for `openSession`. */
export const resolveArrayLayout = (debug: DebugSection, array: VisualArray): ArrayLayout => {
  const { types } = createTypeTable(debug.types);
  const struct = types.find(
    (type): type is StructType => type.kind === 'struct' && type.name === array.struct
  );
  if (!struct) {
    throw new Error(`The array struct ${array.struct} wasn't found in debug info.`);
  }
  const data = elementsLayout(types, struct, array.data, 'data');
  const state = array.state === null ? null : elementsLayout(types, struct, array.state, 'state');
  const sizeField = fieldNamed(struct, array.size, 'size');
  const sizeType = resolveType(types, sizeField.type);
  if (!isReadableInteger(sizeType)) {
    throw new Error(
      `${array.struct}.${array.size} has type ${types[sizeField.type].name}, not an integer of 1, 2, 4 or 8 bytes.`
    );
  }
  return {
    structSize: struct.size,
    data,
    state,
    sizeOffset: sizeField.offset,
    sizeType: sizeField.type,
  };
};

/** Reads the live array's pointer, size and elements from the struct at `root`. */
export const readArrayFromRoot = (
  layout: ArrayLayout,
  types: DebugType[],
  memory: DataView,
  allocationOf: (address: number) => Allocation | null,
  root: number
): ArraySnapshot & { size: number } => {
  const { elemSize } = layout.data;
  if (root === 0 || !inAllocation(allocationOf, root, layout.structSize)) {
    const none = { addr: '0x0', dataAddr: 0, elemSize, size: 0, values: [] };
    return layout.state ? { ...none, states: [] } : none;
  }
  const rawSize = readValue(types, layout.sizeType, memory, root + layout.sizeOffset);
  const size = typeof rawSize === 'number' && Number.isFinite(rawSize) ? Math.trunc(rawSize) : 0;

  const elementsOf = (elements: ElementsLayout) => {
    const address = memory.getUint32(root + elements.offset, true);
    const readable =
      size > 0 && address !== 0 && inAllocation(allocationOf, address, size * elements.elemSize);
    const values = Array.from(
      { length: readable ? size : 0 },
      (_, index) =>
        readValue(types, elements.elemType, memory, address + index * elements.elemSize) as number
    );
    return { address, values };
  };

  const { address: dataAddr, values } = elementsOf(layout.data);
  return {
    addr: formatAddress(dataAddr),
    dataAddr,
    elemSize,
    size,
    values,
    ...(layout.state ? { states: elementsOf(layout.state).values } : {}),
  };
};
