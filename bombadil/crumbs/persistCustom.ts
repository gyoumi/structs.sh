// Custom actions for Checkpoint 3c.2 (localStorage seeding/corruption,
// QuotaExceededError injection, cross-tab StorageEvent & BroadcastChannel
// delivery) plus the spec's independent sessionStorage ledger (never reading
// the client's own localStorage to decide expectations).
import { registerCustomAction } from '@antithesishq/bombadil/browser';
import { REPLY_COOKIE } from './crumbReplies.ts';
import type { Tried } from './crumbScores.ts';
import { storage } from './crumbsClicks.ts';
import { HISTORY_KEY } from './crumbsCustom.ts';
import { QUICKSORT_DATE, QUICKSORT_GOAL, QUICKSORT_START } from './persistChecks.ts';

export const PERSIST_LEDGER_KEY = 'bombadil.persist.ledger';
export const PERSIST_SIGNAL_KEY = 'bombadil.persist.signal';

export type PersistLedger = { streakDays: number; tries: Tried[]; values: number[] };

export type PersistSignal =
  | { seq: number; type: 'externalSync'; tries: Tried[]; values: number[] }
  | { seq: number; type: 'followed'; values: number[]; score: number; goal: boolean }
  | { seq: number; type: 'setStorageFailing'; failing: boolean };

let signalSeq = 0;

function writeLedger(win: Window, ledger: PersistLedger): void {
  storage(win)?.setItem(PERSIST_LEDGER_KEY, JSON.stringify(ledger));
}

export function readLedger(win: Window): PersistLedger {
  const raw = storage(win)?.getItem(PERSIST_LEDGER_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<PersistLedger>;
      if (typeof parsed.streakDays === 'number' && Array.isArray(parsed.tries) && Array.isArray(parsed.values)) {
        return { streakDays: parsed.streakDays, tries: parsed.tries as Tried[], values: parsed.values as number[] };
      }
    } catch {
      // fall through to default
    }
  }
  return { streakDays: 0, tries: [], values: [...QUICKSORT_START] };
}

export function updateLedger(win: Window, next: PersistLedger): void {
  writeLedger(win, next);
}

function writeSignal(win: Window, signal: PersistSignal): void {
  storage(win)?.setItem(PERSIST_SIGNAL_KEY, JSON.stringify(signal));
}

export function readSignal(win: Window): PersistSignal | null {
  const raw = storage(win)?.getItem(PERSIST_SIGNAL_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PersistSignal;
  } catch {
    return null;
  }
}

/** Sets the fixture reply cookie, seeds localStorage['crumbs.history'], and resets the spec's ledger. */
export const seedPersistStorage = registerCustomAction(
  'seedPersistStorage',
  async (doc: Document, win: Window, payload: string) => {
    const { reply, rawHistory, streakDays } = JSON.parse(payload) as {
      reply: string;
      rawHistory: string | null;
      streakDays: number;
    };
    doc.cookie = `${REPLY_COOKIE}=${reply}; path=/; SameSite=Lax`;
    if (rawHistory === null) win.localStorage.removeItem(HISTORY_KEY);
    else win.localStorage.setItem(HISTORY_KEY, rawHistory);
    writeLedger(win, { streakDays, tries: [], values: [...QUICKSORT_START] });
    storage(win)?.removeItem(PERSIST_SIGNAL_KEY);
  },
);

/** Simulates another tab updating crumbs.history and firing a real browser StorageEvent. */
export const syncOtherTabStorage = registerCustomAction(
  'syncOtherTabStorage',
  async (_doc: Document, win: Window, payload: string) => {
    const { rawHistory, tries, values } = JSON.parse(payload) as {
      rawHistory: string;
      tries: Tried[];
      values: number[];
    };
    const oldValue = win.localStorage.getItem(HISTORY_KEY);
    win.localStorage.setItem(HISTORY_KEY, rawHistory);
    win.dispatchEvent(
      new StorageEvent('storage', {
        key: HISTORY_KEY,
        oldValue,
        newValue: rawHistory,
        storageArea: win.localStorage,
        url: win.location.href,
      }),
    );
    const cur = readLedger(win);
    writeLedger(win, {
      streakDays: tries.length >= 3 ? cur.streakDays + 1 : cur.streakDays,
      tries,
      values,
    });
    signalSeq += 1;
    writeSignal(win, { seq: signalSeq, type: 'externalSync', tries, values });
  },
);

/** Simulates another tab starting a run over the real BroadcastChannel('crumbs'). */
export const broadcastOtherTabRun = registerCustomAction(
  'broadcastOtherTabRun',
  async (_doc: Document, win: Window, payload: string) => {
    const { key, arrangement, score, goal } = JSON.parse(payload) as {
      key: string;
      arrangement: number[];
      score: number;
      goal: boolean;
    };
    const ch = new BroadcastChannel('crumbs');
    ch.postMessage({
      type: 'run',
      key,
      input: { kind: 'arrangement', arrangement },
      scores: [],
      speed: 5,
      date: QUICKSORT_DATE,
    });
    ch.close();
    signalSeq += 1;
    writeSignal(win, { seq: signalSeq, type: 'followed', values: arrangement, score, goal });
  },
);

/** Simulates another tab finishing and saving its BroadcastChannel run. */
export const broadcastOtherTabResult = registerCustomAction(
  'broadcastOtherTabResult',
  async (_doc: Document, win: Window, payload: string) => {
    const { key, arrangement, score, rawHistory } = JSON.parse(payload) as {
      key: string;
      arrangement: number[];
      score: number;
      rawHistory: string;
    };
    win.localStorage.setItem(HISTORY_KEY, rawHistory);
    const history = JSON.parse(rawHistory) as { results: Record<string, { tries: unknown[] }> };
    const tries = history.results[QUICKSORT_DATE]?.tries ?? [];
    const ch = new BroadcastChannel('crumbs');
    ch.postMessage({ type: 'playback', key, change: { action: 'finish' }, date: QUICKSORT_DATE });
    ch.postMessage({
      type: 'result',
      key,
      result: { score, tries, outcome: { status: 'saved', history, tries } },
      date: QUICKSORT_DATE,
    });
    ch.close();
    const cur = readLedger(win);
    writeLedger(win, {
      streakDays: cur.streakDays,
      tries: [{ kind: 'solved', score, goal: score >= QUICKSORT_GOAL }],
      values: arrangement,
    });
  },
);

/** Injects QuotaExceededError for localStorage['crumbs.history'] on the current document only (resets on Reload). */
export const failStorageWrites = registerCustomAction(
  'failStorageWrites',
  async (_doc: Document, win: Window) => {
    const proto = Object.getPrototypeOf(win.localStorage) as Storage;
    const origSetItem = proto.setItem;
    proto.setItem = function patchedSetItem(this: Storage, key: string, value: string): void {
      if (this === win.localStorage && key === HISTORY_KEY) {
        throw new DOMException('QuotaExceededError', 'QuotaExceededError');
      }
      origSetItem.call(this, key, value);
    };
    signalSeq += 1;
    writeSignal(win, { seq: signalSeq, type: 'setStorageFailing', failing: true });
  },
);
