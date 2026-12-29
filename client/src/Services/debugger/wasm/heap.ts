import { DebugType, resolveTypeIndex } from './debugSection';
import { findInStarts, HeapEntry, readHeapEntry, startOf, StructType } from './heapEntry';
import {
  clashesWithReached,
  ReachedByStart,
  ReachedStruct,
  indexReachedByStart,
} from './heapOverlap';
import { formatAddress } from './values';
import { fitsInMemory, LocatedVariable } from './variables';

export type Allocation = { start: number; size: number };

export const LOWEST_VALID_ADDRESS = 1024;

/** A type the walk finds at an address. */
export type Visit = {
  type: number;
  address: number;
  /** Whether it's only known of through a union, which may not hold it just now. */
  inUnion: boolean;
};

export type RememberedStructsOptions = {
  /** Each struct remembered from earlier steps. */
  roots?: Iterable<Visit>;
  onRemembered?: (struct: Visit) => void;
  /**
   * Called with a struct that overlaps a different one found in an earlier
   * stage, so it's left out and can be forgotten.
   */
  onOverlapped?: (struct: Visit) => void;
};

/** `found` is what the stage found on the heap, and `earlier` what those before it did. */
type WalkStage =
  | { from: 'variables'; found: ReachedStruct[] }
  | {
      from: 'remembered' | 'statics' | 'rememberedFromStatics';
      found: ReachedStruct[];
      earlier: ReachedStruct[][];
      byStart: ReachedByStart | null;
    };
type LaterStage = Exclude<WalkStage, { from: 'variables' }>;

const earlierByStart = (stage: LaterStage) => {
  stage.byStart ??= indexReachedByStart(stage.earlier.flat());
  return stage.byStart;
};

type ArrayType = Extract<DebugType, { kind: 'array' }>;

/**
 * The structs on the heap that the variables of every frame reach, following
 * pointers through struct fields, arrays and tables of pointers. A pointer is
 * only followed into memory `allocationOf` says is live. The ordinary variables
 * are walked first, then what's `remembered` from them, then the static
 * variables, which can outlive what they point to, then what's
 * `rememberedFromStatics`, those only static variables have reached. What's
 * found first wins: a struct that overlaps one found in an earlier stage isn't
 * recorded or followed, unless it's that struct, or one is a field inside the
 * other. The first struct found at an address has its entry, until one is found
 * that starts with it. A static variable's never replaces one, as it may be out
 * of date. Nor does one only known of through a union, which may not be the one
 * in use.
 */
export const readHeap = (
  types: DebugType[],
  /** Each frame's variables. */
  frames: LocatedVariable[][],
  memory: DataView,
  allocationOf: (address: number) => Allocation | null,
  /** Called now and then during a long walk; it may throw to stop it. */
  checkTime: () => void = () => {},
  remembered: RememberedStructsOptions = {},
  rememberedFromStatics: RememberedStructsOptions = {}
): Record<string, HeapEntry> => {
  /** The type of each heap entry, by address. */
  const entryTypes = new Map<number, number>();
  const inAllocation = (address: number, size: number) => {
    const allocation = allocationOf(address);
    return allocation !== null && address + size <= allocation.start + allocation.size;
  };
  const mayContainPointers = (index: number) => {
    const { kind } = types[resolveTypeIndex(types, index)];
    return kind === 'pointer' || kind === 'struct' || kind === 'array';
  };

  let work = 0;
  const tick = () => {
    work += 1;
    if (work % 10_000 === 0) checkTime();
  };

  // A list rather than recursion, so a long linked list can't overflow the
  // call stack.
  const pendingStack: Visit[] = [];
  const visited = new Set<string>();
  /** What's visited through a union can be visited again some other way. */
  const visit = (found: Visit) => {
    const key = `${found.type}@${found.address}`;
    if (visited.has(key)) return;
    const visitKey = found.inUnion ? `${key} in union` : key;
    if (visited.has(visitKey)) return;
    visited.add(visitKey);
    pendingStack.push(found);
  };
  const visitInGivenOrder = (structs: Iterable<Visit>) => [...structs].reverse().forEach(visit);

  let stage: WalkStage = { from: 'variables', found: [] };
  const startStage = (from: LaterStage['from']) => {
    const earlier = stage.from === 'variables' ? [] : stage.earlier;
    stage = { from, found: [], earlier: [...earlier, stage.found], byStart: null };
  };
  const stageRemembers = () =>
    stage.from === 'variables' || stage.from === 'remembered' ? remembered : rememberedFromStatics;

  const lowestSlotScanned = new Map<string, number>();
  const scanPointerTable = (slotSize: number, { type, address: firstSlot, inUnion }: Visit) => {
    const allocation = allocationOf(firstSlot);
    if (allocation === null) return;
    const alignment = firstSlot % 4;
    const table = `${type}@${allocation.start}@${alignment}@${inUnion}`;
    const scannedFrom = lowestSlotScanned.get(table) ?? allocation.start + allocation.size;
    if (firstSlot >= scannedFrom) return;
    lowestSlotScanned.set(table, firstSlot);
    for (let slot = firstSlot; slot + slotSize <= scannedFrom; slot += 4) {
      tick();
      if (memory.getUint32(slot, true) >= LOWEST_VALID_ADDRESS) {
        visit({ type, address: slot, inUnion });
      }
    }
  };

  const followPointer = (to: number, { address, inUnion }: Visit) => {
    const target = { type: to, address: memory.getUint32(address, true), inUnion };
    const pointee = types[resolveTypeIndex(types, to)];
    if (pointee.kind === 'struct' || pointee.kind === 'array') {
      if (inAllocation(target.address, pointee.size)) visit(target);
    } else if (pointee.kind === 'pointer') {
      scanPointerTable(pointee.size, target);
    }
  };

  const recordHeapStruct = (found: Visit, resolved: number, struct: StructType) => {
    const { type, address, inUnion } = found;
    if (inAllocation(address, struct.size)) {
      const reached: ReachedStruct = [address, address + struct.size, resolved];
      switch (stage.from) {
        case 'variables':
          break;
        case 'remembered':
        case 'statics':
        case 'rememberedFromStatics':
          if (clashesWithReached(types, earlierByStart(stage), ...reached)) {
            stageRemembers().onOverlapped?.(found);
            // What it starts with may still be there. A static variable's own
            // pointer may be out of date, so that says nothing.
            const start = stage.from === 'statics' ? null : startOf(types, type);
            if (start) visit({ ...found, type: start.type });
            return;
          }
          break;
        default:
          stage satisfies never;
      }
      stage.found.push(reached);

      const entryType = entryTypes.get(address);
      const entryStruct = entryType === undefined ? null : resolveTypeIndex(types, entryType);
      const isEntry = (start: number) => resolveTypeIndex(types, start) === entryStruct;
      const replaces =
        entryStruct !== null &&
        entryStruct !== resolved &&
        !inUnion &&
        stageRemembers() === remembered &&
        findInStarts(types, type, isEntry) !== null;
      if (entryStruct === null || replaces) {
        entryTypes.set(address, type);
        stageRemembers().onRemembered?.(found);
      }
    }
    struct.fields
      .filter((field) => field.bitSize === undefined && mayContainPointers(field.type))
      .forEach((field) =>
        visit({
          type: field.type,
          address: address + field.offset,
          inUnion: inUnion || field.inUnion === true,
        })
      );
  };

  const followArray = ({ of, count }: ArrayType, { address, inUnion }: Visit) => {
    const { size } = types[of];
    // Such as `struct node *a[n][0]`, which fits in memory however wrong n is.
    if (size === 0) return;
    const pointers = types[resolveTypeIndex(types, of)].kind === 'pointer';
    for (let i = 0; i < count; i += 1) {
      tick();
      const at = address + i * size;
      if (!pointers || memory.getUint32(at, true) >= LOWEST_VALID_ADDRESS) {
        visit({ type: of, address: at, inUnion });
      }
    }
  };

  const inspect = (found: Visit) => {
    const resolved = resolveTypeIndex(types, found.type);
    const type = types[resolved];
    if (type.kind === 'pointer' && type.to !== null) followPointer(type.to, found);
    else if (type.kind === 'struct') recordHeapStruct(found, resolved, type);
    else if (type.kind === 'array' && mayContainPointers(type.of)) followArray(type, found);
  };

  const walk = () => {
    while (pendingStack.length > 0) {
      tick();
      const found = pendingStack.pop()!;
      try {
        inspect(found);
      } catch (error) {
        // An address past the end of memory has nothing to follow. Anything
        // else, such as checkTime stopping the walk, goes on up.
        if (!(error instanceof RangeError)) throw error;
      }
    }
  };

  const statics: LocatedVariable[] = [];
  frames.forEach((variables) =>
    variables.forEach((variable) => {
      if (variable.heapWalk === 'skip' || !fitsInMemory(types, variable, memory)) return;
      if (variable.heapWalk === 'static') statics.push(variable);
      else visit({ type: variable.type, address: variable.address, inUnion: false });
    })
  );
  walk();
  startStage('remembered');
  visitInGivenOrder(remembered.roots ?? []);
  walk();
  startStage('statics');
  statics.forEach(({ type, address }) => visit({ type, address, inUnion: false }));
  walk();
  startStage('rememberedFromStatics');
  visitInGivenOrder(rememberedFromStatics.roots ?? []);
  walk();

  // Read only now, so that one replaced on the way isn't read for nothing.
  const heap: Record<string, HeapEntry> = Object.create(null);
  entryTypes.forEach((type, address) => {
    tick();
    heap[formatAddress(address)] = readHeapEntry(types, type, memory, address);
  });
  return heap;
};
