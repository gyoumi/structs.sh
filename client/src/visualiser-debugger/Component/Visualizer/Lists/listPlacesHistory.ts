import type { UserAnnotation } from '@/visualiser-debugger/Types/annotationType';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';
import { drawLists, type DrawnLists, type PlacesBefore } from './drawLists';
import type { Spot } from './listArrows';

const CHECKPOINT_INTERVAL = 256;

const toPlacesBefore = (places: ReadonlyMap<string, Spot>): PlacesBefore => ({
  nodes: [...places.entries()].map(([key, { x, y }]) => ({ key, x, y })),
});

type StateEntry = ProgramState | { readonly programState: ProgramState };

const unwrapProgramState = (entry: StateEntry): ProgramState =>
  'programState' in entry ? entry.programState : entry;

/**
 * Sparse per-step history of list node places with periodic checkpoints, so random access matches
 * sequential replay from step 0 without retaining every step's full drawing.
 */
export class ListPlacesHistory {
  private diffs: (Map<string, Spot | null> | null)[] = [];

  private checkpoints = new Map<number, Map<string, Spot>>();

  private currentPlaces = new Map<string, Spot>();

  public get length(): number {
    return this.diffs.length;
  }

  public append(state: ProgramState, annotation: UserAnnotation): DrawnLists | undefined {
    const stepIndex = this.diffs.length;
    const previous = stepIndex === 0 ? undefined : toPlacesBefore(this.currentPlaces);
    const drawn = drawLists(state, annotation, previous);

    const nextPlaces = new Map<string, Spot>();
    drawn?.nodes.forEach(({ key, x, y }) => {
      nextPlaces.set(key, { x, y });
    });

    const delta = new Map<string, Spot | null>();
    nextPlaces.forEach((spot, key) => {
      const prev = this.currentPlaces.get(key);
      if (prev === undefined || prev.x !== spot.x || prev.y !== spot.y) {
        delta.set(key, spot);
      }
    });
    this.currentPlaces.forEach((_, key) => {
      if (!nextPlaces.has(key)) {
        delta.set(key, null);
      }
    });

    this.diffs.push(delta.size === 0 ? null : delta);
    this.currentPlaces = nextPlaces;

    if (stepIndex % CHECKPOINT_INTERVAL === 0) {
      this.checkpoints.set(stepIndex, new Map(this.currentPlaces));
    }

    return drawn;
  }

  public placesBefore(index: number): PlacesBefore | undefined {
    if (index <= 0 || this.diffs.length === 0) return undefined;
    const target = index - 1;
    if (target >= this.diffs.length) return undefined;

    const cpIndex = Math.floor(target / CHECKPOINT_INTERVAL) * CHECKPOINT_INTERVAL;
    const reconstructed = new Map(this.checkpoints.get(cpIndex));
    for (let i = cpIndex + 1; i <= target; i += 1) {
      const diff = this.diffs[i];
      if (diff !== null) {
        diff.forEach((spot, key) => {
          if (spot === null) reconstructed.delete(key);
          else reconstructed.set(key, spot);
        });
      }
    }

    return toPlacesBefore(reconstructed);
  }

  public listsAt(
    index: number,
    states: readonly StateEntry[],
    annotation: UserAnnotation
  ): DrawnLists | undefined {
    const entry = states[index];
    if (entry === undefined) return undefined;
    return drawLists(unwrapProgramState(entry), annotation, this.placesBefore(index));
  }

  public clear(): void {
    this.diffs = [];
    this.checkpoints.clear();
    this.currentPlaces.clear();
  }
}
