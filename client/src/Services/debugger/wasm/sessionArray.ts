import { type DebugSection, type DebugType, resolveType } from './debugSection';
import type { Allocation } from './heap';
import type { ArraySnapshot } from './recorder';
import { formatAddress, readValue } from './values';
import type { VisualArray } from './visualSection';

export type ArrayLayout = {
  structSize: number;
  dataOffset: number;
  elemType: number;
  elemSize: number;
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

/** Resolves and validates `visual.array` against DWARF types for `openSession`. */
export const resolveArrayLayout = (debug: DebugSection, array: VisualArray): ArrayLayout => {
  const { types } = debug;
  const struct = types.find(
    (type): type is Extract<DebugType, { kind: 'struct' }> =>
      type.kind === 'struct' && type.name === array.struct
  );
  if (!struct) {
    throw new Error(`The array struct ${array.struct} wasn't found in debug info.`);
  }
  const dataField = struct.fields.find((field) => field.name === array.data);
  if (!dataField) {
    throw new Error(`${array.struct} has no field ${array.data} for the array's data.`);
  }
  const dataType = resolveType(types, dataField.type);
  if (dataType.kind !== 'pointer' || dataType.to === null) {
    throw new Error(
      `${array.struct}.${array.data} has type ${types[dataField.type].name}, not a pointer to an integer.`
    );
  }
  const elemType = resolveType(types, dataType.to);
  if (elemType.kind !== 'int' || elemType.size <= 0) {
    throw new Error(
      `${array.struct}.${array.data} points to ${types[dataType.to].name}, not an integer type.`
    );
  }
  const sizeField = struct.fields.find((field) => field.name === array.size);
  if (!sizeField) {
    throw new Error(`${array.struct} has no field ${array.size} for the array's size.`);
  }
  const sizeType = resolveType(types, sizeField.type);
  if (sizeType.kind !== 'int' || sizeType.size <= 0) {
    throw new Error(
      `${array.struct}.${array.size} has type ${types[sizeField.type].name}, not an integer type.`
    );
  }
  return {
    structSize: struct.size,
    dataOffset: dataField.offset,
    elemType: dataType.to,
    elemSize: elemType.size,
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
  if (root === 0 || !inAllocation(allocationOf, root, layout.structSize)) {
    return { addr: '0x0', dataAddr: 0, elemSize: layout.elemSize, size: 0, values: [] };
  }
  const dataAddr = memory.getUint32(root + layout.dataOffset, true);
  const rawSize = readValue(types, layout.sizeType, memory, root + layout.sizeOffset);
  const size = typeof rawSize === 'number' && Number.isFinite(rawSize) ? Math.trunc(rawSize) : 0;
  const addr = formatAddress(dataAddr);
  if (
    size <= 0 ||
    dataAddr === 0 ||
    !inAllocation(allocationOf, dataAddr, size * layout.elemSize)
  ) {
    return { addr, dataAddr, elemSize: layout.elemSize, size, values: [] };
  }
  const values = Array.from(
    { length: size },
    (_, index) =>
      readValue(types, layout.elemType, memory, dataAddr + index * layout.elemSize) as number
  );
  return { addr, dataAddr, elemSize: layout.elemSize, size, values };
};
