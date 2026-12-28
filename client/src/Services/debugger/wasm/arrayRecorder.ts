export type StepArray = {
  /** The `data` pointer as `"0x..."` (`"0x0"` when empty). */
  addr: string;
  /** The array's elements at the start of this statement (reused across unchanged steps). */
  values: readonly number[];
  /** Present when the annotation has a `state`: the second array's elements, shared like `values`. */
  states?: readonly number[];
  /** Distinct indices of `values` read by this statement, in the order first read. */
  reads: number[];
};

export type ArraySnapshot = {
  addr: string;
  dataAddr: number;
  elemSize: number;
  values: number[];
  states?: number[];
};

export type ArraySource = {
  read(memory: DataView): ArraySnapshot;
};

/** Tracks a single recorded step's array buffer and distinct element indices read on it. */
export type ArrayStepTracker = {
  array: StepArray;
  recordRead(address: number): void;
};

const sameNumbers = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

/** Gives back the last numbers it was given while they stay the same, and counts the size of new ones. */
const createSharing = (countSize: (size: number) => void) => {
  let last: readonly number[] | null = null;
  return (numbers: readonly number[]): readonly number[] => {
    if (last !== null && sameNumbers(last, numbers)) return last;
    countSize(JSON.stringify(numbers).length);
    last = numbers;
    return numbers;
  };
};

/** Shares unchanged `values` and `states` across steps and maps read addresses to element indices. */
export const createArrayRecorder = (
  source: ArraySource | undefined,
  countSize: (size: number) => void
) => {
  const shareValues = createSharing(countSize);
  const shareStates = createSharing(countSize);

  return {
    capture(view: DataView): ArrayStepTracker | null {
      if (!source) return null;
      const snapshot = source.read(view);
      const values = shareValues(snapshot.values);
      const array: StepArray = {
        addr: snapshot.addr,
        values,
        ...(snapshot.states ? { states: shareStates(snapshot.states) } : {}),
        reads: [],
      };
      const seen = new Set<number>();
      const endAddr = snapshot.dataAddr + values.length * snapshot.elemSize;
      return {
        array,
        recordRead(address: number) {
          if (
            snapshot.dataAddr === 0 ||
            snapshot.elemSize <= 0 ||
            address < snapshot.dataAddr ||
            address >= endAddr
          ) {
            return;
          }
          const index = Math.floor((address - snapshot.dataAddr) / snapshot.elemSize);
          if (seen.has(index)) return;
          countSize(String(index).length + 1);
          seen.add(index);
          array.reads.push(index);
        },
      };
    },
  };
};
