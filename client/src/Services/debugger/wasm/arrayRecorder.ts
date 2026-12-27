export type StepArray = {
  /** The `data` pointer as `"0x..."` (`"0x0"` when empty). */
  addr: string;
  /** The array's elements at the start of this statement (reused across unchanged steps). */
  values: readonly number[];
  /** Distinct element indices read by this statement, in the order first read. */
  reads: number[];
};

export type ArraySnapshot = {
  addr: string;
  dataAddr: number;
  elemSize: number;
  values: number[];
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

/** Shares unchanged `values` arrays across steps and maps read addresses to element indices. */
export const createArrayRecorder = (
  source: ArraySource | undefined,
  countSize: (size: number) => void
) => {
  let lastValues: readonly number[] | null = null;

  return {
    capture(view: DataView): ArrayStepTracker | null {
      if (!source) return null;
      const snapshot = source.read(view);
      let values: readonly number[];
      if (lastValues !== null && sameNumbers(lastValues, snapshot.values)) {
        values = lastValues;
      } else {
        countSize(JSON.stringify(snapshot.values).length);
        values = snapshot.values;
        lastValues = values;
      }
      const array: StepArray = { addr: snapshot.addr, values, reads: [] };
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
