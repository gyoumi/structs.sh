// Pure discriminated-union state machine for Checkpoint 3c.2 (persistence,
// mid-game/mid-run reload restoration, cross-tab sync, storage failure alert,
// and 404/503 API recovery). No Bombadil imports; unit tested in Node.
import type { Tried } from './crumbScores.ts';
import type { ExpectedPersistView } from './persistChecks.ts';

const MAX_TRIES = 3;

export type PersistWatch =
  | { status: 'away' }
  | { status: 'loading'; arrival: string; moves: number }
  | { status: 'notice'; arrival: string; notice: 'unavailable' | 'unreachable'; moves: number }
  | {
      status: 'ready';
      arrival: string;
      values: readonly number[];
      tries: readonly Tried[];
      streakDays: number;
      syncedNote: boolean;
      saveFailed: boolean;
      storageFailing: boolean;
      moves: number;
      runs: number;
    }
  | {
      status: 'running';
      arrival: string;
      runId: string;
      values: readonly number[];
      tries: readonly Tried[];
      streakDays: number;
      pendingTry: Extract<Tried, { kind: 'solved' }>;
      expectHeldCount: number | null;
      skipped: boolean;
      storageFailing: boolean;
      saveFailed: boolean;
      moves: number;
      runs: number;
    }
  | {
      status: 'scoring';
      arrival: string;
      runId: string;
      values: readonly number[];
      tries: readonly Tried[];
      streakDays: number;
      pendingTry: Extract<Tried, { kind: 'solved' }>;
      storageFailing: boolean;
      saveFailed: boolean;
      moves: number;
      runs: number;
    }
  | {
      status: 'over';
      arrival: string;
      values: readonly number[];
      tries: readonly Tried[];
      streakDays: number;
      saveFailed: boolean;
      moves: number;
      runs: number;
    };

export type PersistWatchEvent =
  | { type: 'left' }
  | { type: 'arrived'; arrival: string }
  | { type: 'retrying' }
  | { type: 'shownNotice'; notice: 'unavailable' | 'unreachable' }
  | { type: 'shownCrumb'; restoredTries: readonly Tried[]; streakDays: number; values: readonly number[] }
  | { type: 'swap'; a: number; b: number }
  | { type: 'setStorageFailing'; failing: boolean }
  | { type: 'run'; score: number; goal: boolean; expectSaved: boolean }
  | { type: 'followed'; values: readonly number[]; score: number; goal: boolean }
  | { type: 'skip' }
  | { type: 'animationDone' }
  | { type: 'scored' }
  | { type: 'externalSync'; tries: readonly Tried[]; values: readonly number[] };

export const AWAY_PERSIST: PersistWatch = { status: 'away' };

export function persistWatchTransition(watch: PersistWatch, event: PersistWatchEvent): PersistWatch {
  switch (event.type) {
    case 'left':
      return AWAY_PERSIST;
    case 'arrived':
      if ('arrival' in watch && watch.arrival === event.arrival) return watch;
      return { status: 'loading', arrival: event.arrival, moves: 0 };
    case 'retrying':
      if (watch.status !== 'notice') return watch;
      return { status: 'loading', arrival: watch.arrival, moves: watch.moves + 1 };
    case 'shownNotice':
      if (watch.status !== 'loading') return watch;
      return { status: 'notice', arrival: watch.arrival, notice: event.notice, moves: watch.moves + 1 };
    case 'shownCrumb': {
      if (watch.status !== 'loading') return watch;
      const capped = event.restoredTries.slice(0, MAX_TRIES);
      if (capped.length >= MAX_TRIES) {
        return {
          status: 'over',
          arrival: watch.arrival,
          values: [...event.values],
          tries: capped,
          streakDays: event.streakDays,
          saveFailed: false,
          moves: watch.moves + 1,
          runs: 0,
        };
      }
      return {
        status: 'ready',
        arrival: watch.arrival,
        values: [...event.values],
        tries: capped,
        streakDays: event.streakDays,
        syncedNote: false,
        saveFailed: false,
        storageFailing: false,
        moves: watch.moves + 1,
        runs: 0,
      };
    }
    case 'swap': {
      if (watch.status !== 'ready') return watch;
      if (event.a === event.b || event.a < 0 || event.b < 0 || event.a >= watch.values.length || event.b >= watch.values.length) {
        return watch;
      }
      const next = [...watch.values];
      [next[event.a], next[event.b]] = [next[event.b], next[event.a]];
      return { ...watch, values: next, moves: watch.moves + 1 };
    }
    case 'setStorageFailing':
      if (watch.status !== 'ready') return watch;
      return { ...watch, storageFailing: event.failing };
    case 'run': {
      if (watch.status !== 'ready') return watch;
      const runs = watch.runs + 1;
      return {
        status: 'running',
        arrival: watch.arrival,
        runId: `${watch.arrival}:${runs}`,
        values: watch.values,
        tries: watch.tries,
        streakDays: watch.streakDays,
        pendingTry: { kind: 'solved', score: event.score, goal: event.goal },
        expectHeldCount: event.expectSaved ? watch.tries.length + 1 : null,
        skipped: false,
        storageFailing: watch.storageFailing,
        saveFailed: watch.saveFailed,
        moves: watch.moves + 1,
        runs,
      };
    }
    case 'followed': {
      if (watch.status !== 'ready') return watch;
      const runs = watch.runs + 1;
      return {
        status: 'running',
        arrival: watch.arrival,
        runId: `${watch.arrival}:${runs}`,
        values: [...event.values],
        tries: watch.tries,
        streakDays: watch.streakDays,
        pendingTry: { kind: 'solved', score: event.score, goal: event.goal },
        expectHeldCount: null,
        skipped: false,
        storageFailing: false,
        saveFailed: false,
        moves: watch.moves + 1,
        runs,
      };
    }
    case 'skip':
      if (watch.status !== 'running' || watch.skipped) return watch;
      return { ...watch, skipped: true, moves: watch.moves + 1 };
    case 'animationDone':
      if (watch.status !== 'running') return watch;
      return {
        status: 'scoring',
        arrival: watch.arrival,
        runId: watch.runId,
        values: watch.values,
        tries: watch.tries,
        streakDays: watch.streakDays,
        pendingTry: watch.pendingTry,
        storageFailing: watch.storageFailing,
        saveFailed: watch.saveFailed,
        moves: watch.moves + 1,
        runs: watch.runs,
      };
    case 'scored': {
      if (watch.status !== 'scoring' && watch.status !== 'running') return watch;
      const tries = [...watch.tries, watch.pendingTry];
      const saveFailed = watch.storageFailing;
      if (tries.length >= MAX_TRIES) {
        return {
          status: 'over',
          arrival: watch.arrival,
          values: watch.values,
          tries,
          streakDays: !saveFailed ? watch.streakDays + 1 : watch.streakDays,
          saveFailed,
          moves: watch.moves + 1,
          runs: watch.runs,
        };
      }
      return {
        status: 'ready',
        arrival: watch.arrival,
        values: watch.values,
        tries,
        streakDays: watch.streakDays,
        syncedNote: false,
        saveFailed,
        storageFailing: watch.storageFailing,
        moves: watch.moves + 1,
        runs: watch.runs,
      };
    }
    case 'externalSync': {
      if (watch.status !== 'ready') return watch;
      const capped = event.tries.slice(0, MAX_TRIES);
      if (capped.length >= MAX_TRIES) {
        return {
          status: 'over',
          arrival: watch.arrival,
          values: [...event.values],
          tries: capped,
          streakDays: watch.streakDays + 1,
          saveFailed: false,
          moves: watch.moves + 1,
          runs: watch.runs,
        };
      }
      return {
        ...watch,
        tries: capped,
        syncedNote: true,
        saveFailed: false,
        moves: watch.moves + 1,
      };
    }
    default:
      return event satisfies never;
  }
}

export const persistWatchArrival = (w: PersistWatch): string | null => ('arrival' in w ? w.arrival : null);
export const persistWatchMove = (w: PersistWatch): string | null => ('moves' in w ? `${w.arrival}:${w.moves}` : null);

export function expectedPersistView(w: PersistWatch): ExpectedPersistView | null {
  switch (w.status) {
    case 'away':
    case 'loading':
      return null;
    case 'notice':
      return { kind: 'notice', notice: w.notice };
    case 'ready':
      return { kind: 'crumb', status: 'ready', values: w.values, tries: w.tries, streakDays: w.streakDays, syncedNote: w.syncedNote, saveFailed: w.saveFailed };
    case 'running':
    case 'scoring':
    case 'over':
      return { kind: 'crumb', status: w.status, values: w.values, tries: w.tries, streakDays: w.streakDays, syncedNote: false, saveFailed: w.saveFailed };
    default:
      return w satisfies never;
  }
}
