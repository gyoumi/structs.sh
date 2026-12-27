// Guided Bombadil actions for Checkpoint 3c.2: executes the 5 curated
// persistence, reload, cross-tab sync, storage failure, and 404/503 recovery
// scenarios in sequence, wrapping phone clicks with `reaching`.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { chooseReply } from './crumbsCustom.ts';
import { click } from './crumbsNav.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import {
  corruptStorageValue,
  QUICKSORT_DATE,
  QUICKSORT_GOAL,
  QUICKSORT_NUMBER,
  savedHistoryJson,
  yesterdayCompletedEntry,
} from './persistChecks.ts';
import {
  broadcastOtherTabResult,
  broadcastOtherTabRun,
  failStorageWrites,
  seedPersistStorage,
  syncOtherTabStorage,
} from './persistCustom.ts';
import { persistCell, type PersistModel } from './persistExtractor.ts';
import { scenarioAt, scenarioSteps, type PersistStep } from './persistPlan.ts';
import { reaching } from './reachActions.ts';

const at = (target: ClickTarget | null | undefined): ActionTemplate[] => (target ? [click(target)] : ['Wait']);

let cycle = 0;
let steps: PersistStep[] = scenarioSteps(scenarioAt(0), 0);
let stepSince: number | null = null;
let pendingReloadFrom: string | null = null;
let reloadSent = false;
let retryCookieSet = false;

function advance(): void {
  steps = steps.slice(1);
  stepSince = null;
  pendingReloadFrom = null;
  reloadSent = false;
  retryCookieSet = false;
}

function heldFor(): number {
  if (stepSince === null) stepSince = Date.now();
  return Date.now() - stepSince;
}

function triggerReload(view: PersistModel, setupAction: ActionTemplate): ActionTemplate[] {
  if (!reloadSent) {
    pendingReloadFrom = view.arrival;
    reloadSent = true;
    return [setupAction];
  }
  return ['Reload'];
}

function runStep(view: PersistModel, step: PersistStep): ActionTemplate[] | null {
  // Wait for reload to produce a new arrival before advancing setup steps.
  if (pendingReloadFrom !== null) {
    if (view.arrival !== null && view.arrival !== pendingReloadFrom) {
      if (view.loading) return ['Wait'];
      advance();
      return null;
    }
    return reloadSent ? ['Reload'] : ['Wait'];
  }

  switch (step.type) {
    case 'seedYesterday': {
      const rawHistory = savedHistoryJson([yesterdayCompletedEntry()]);
      return triggerReload(view, seedPersistStorage(JSON.stringify({ reply: 'quicksort', rawHistory, streakDays: 1 })));
    }
    case 'seedFresh':
      return triggerReload(view, seedPersistStorage(JSON.stringify({ reply: 'quicksort', rawHistory: null, streakDays: 0 })));
    case 'seedCorrupt': {
      const rawHistory = corruptStorageValue(step.cycle);
      return triggerReload(view, seedPersistStorage(JSON.stringify({ reply: 'quicksort', rawHistory, streakDays: 0 })));
    }
    case 'loadReply':
      return triggerReload(view, seedPersistStorage(JSON.stringify({ reply: step.reply, rawHistory: null, streakDays: 0 })));
    case 'swap': {
      if (view.status !== 'ready') return ['Wait'];
      const want = view.pickedSlot === null ? step.from : view.pickedSlot === step.from ? step.to : view.pickedSlot;
      const target = view.spots.slots.at(want);
      if (!target) return ['Wait'];
      if (view.pickedSlot === step.from && want === step.to) advance();
      return [click(target)];
    }
    case 'run': {
      if (view.status !== 'ready') return ['Wait'];
      if (!view.spots.run) return ['Wait'];
      advance();
      return [click(view.spots.run)];
    }
    case 'holdAndSkip': {
      if (view.status === 'scoring') return ['Wait'];
      if (view.status !== 'running') {
        advance();
        return null;
      }
      if (heldFor() < step.ms) return ['Wait'];
      if (!view.spots.skip) return ['Wait'];
      advance();
      return [click(view.spots.skip)];
    }
    case 'reloadMidGame': {
      if (view.status !== 'ready') return ['Wait'];
      pendingReloadFrom = view.arrival;
      reloadSent = true;
      return ['Reload'];
    }
    case 'reloadMidRun': {
      if (view.status !== 'running') return ['Wait'];
      if (view.savedTriesCount < step.expectSavedCount) return ['Wait'];
      pendingReloadFrom = view.arrival;
      reloadSent = true;
      return ['Reload'];
    }
    case 'reloadClean': {
      if (view.status === 'running' || view.status === 'scoring') return ['Wait'];
      pendingReloadFrom = view.arrival;
      reloadSent = true;
      return ['Reload'];
    }
    case 'syncStorage': {
      if (view.status !== 'ready') return ['Wait'];
      const rawHistory = savedHistoryJson([
        {
          date: QUICKSORT_DATE,
          number: QUICKSORT_NUMBER,
          template: 'quicksort-most-comparisons',
          goal: QUICKSORT_GOAL,
          tries: step.tries,
        },
      ]);
      const tries = step.tries.map((t) => ({ kind: 'solved' as const, score: t.score, goal: t.score >= QUICKSORT_GOAL }));
      const lastArr = step.tries.at(-1)?.arrangement ?? [];
      advance();
      return [syncOtherTabStorage(JSON.stringify({ rawHistory, tries, values: [...lastArr] }))];
    }
    case 'broadcastRun': {
      if (view.status !== 'ready') return ['Wait'];
      advance();
      return [
        broadcastOtherTabRun(
          JSON.stringify({ key: step.key, arrangement: [...step.arrangement], score: step.score, goal: step.goal }),
        ),
      ];
    }
    case 'broadcastResult': {
      if (view.status !== 'running') return ['Wait'];
      const rawHistory = savedHistoryJson([
        {
          date: QUICKSORT_DATE,
          number: QUICKSORT_NUMBER,
          template: 'quicksort-most-comparisons',
          goal: QUICKSORT_GOAL,
          tries: [{ arrangement: step.arrangement, score: step.score }],
        },
      ]);
      advance();
      return [
        broadcastOtherTabResult(
          JSON.stringify({ key: step.key, arrangement: [...step.arrangement], score: step.score, rawHistory }),
        ),
      ];
    }
    case 'failWrites': {
      if (view.status !== 'ready') return ['Wait'];
      advance();
      return [failStorageWrites()];
    }
    case 'retryCrumb': {
      if (view.status !== 'notice') return ['Wait'];
      if (!retryCookieSet) {
        retryCookieSet = true;
        return [chooseReply('quicksort')];
      }
      if (!view.spots.tryAgain) return ['Wait'];
      advance();
      return at(view.spots.tryAgain);
    }
    case 'settle': {
      if (view.status === 'scoring' || view.loading) return ['Wait'];
      if (heldFor() < step.ms) return ['Wait'];
      advance();
      return null;
    }
    case 'nextScenario': {
      cycle += 1;
      steps = scenarioSteps(scenarioAt(cycle), cycle);
      stepSince = null;
      pendingReloadFrom = null;
      reloadSent = false;
      retryCookieSet = false;
      return null;
    }
    default:
      return step satisfies never;
  }
}

function nextAction(view: PersistModel): ActionTemplate[] {
  if (view.path !== CRUMBS_PATH) return ['Back'];
  for (let i = 0; i < 6; i += 1) {
    const first = steps.at(0);
    if (first === undefined) return ['Wait'];
    const res = runStep(view, first);
    if (res !== null) return res;
  }
  return ['Wait'];
}

export const persistActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = persistCell.current;
  if (view.waitFor !== null && pendingReloadFrom === null) return ['Wait'];
  return view.phone ? reaching(view, () => nextAction(view)) : nextAction(view);
});
