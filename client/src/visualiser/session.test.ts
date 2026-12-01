// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CODE_CANVAS, CODE_CONTAINER, VISUALISER_CANVAS } from '@/visualiser-src/common/constants';
import GraphicalDataStructure from '@/visualiser-src/common/GraphicalDataStructure';
import GraphicalDataStructureFactory from '@/visualiser-src/common/GraphicalDataStructureFactory';
import type { Documentation } from '@/visualiser-src/common/typedefs';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { canvasThemes } from './canvasThemes';
import { VisualiserSession } from './session';
import { findTopic } from './topics';

const resetCanvases = () => {
  const visualiserId = VISUALISER_CANVAS.replace(/^#/, '');
  const codeId = CODE_CANVAS.replace(/^#/, '');
  document.body.innerHTML = `<svg id="${visualiserId}"></svg><svg id="${codeId}"></svg><div id="${CODE_CONTAINER}"></div>`;
};

beforeAll(() => {
  (SVGElement.prototype as unknown as SVGGraphicsElement).getBBox = () =>
    ({ x: 0, y: 0, width: 0, height: 0 }) as DOMRect;
  (SVGElement.prototype as unknown as SVGGraphicsElement).getCTM = () => null;
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) =>
    setTimeout(() => draw(performance.now()), 16)
  );
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
});

afterEach(() => {
  vi.advanceTimersByTime(1000);
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('VisualiserSession explicit playback sync', () => {
  it('publishes exact progress on finish() even when already within 0.05% of the end', () => {
    resetCanvases();
    const sorting = findTopic('sorting-algorithms');
    if (!sorting) throw new Error('The sorting topic is missing.');
    const session = new VisualiserSession();
    session.attach(sorting.title, canvasThemes.light, [8, 1, 6, 3, 2, 7, 4, 5], undefined, true);
    const error = session.run('quick', []);
    expect(error, 'running quick on Sorting should succeed without error').toBe('');
    expect(
      session.getSnapshot().playback,
      'session.run() should synchronously report playing'
    ).toBe('playing');

    const { duration } = session.getSnapshot();
    const nearEndPercent = ((duration - 0.5) / duration) * 100;
    session.seekToPercent(nearEndPercent);
    expect(
      session.getSnapshot().progress,
      `seekToPercent(${nearEndPercent}) should stop below 100% before finish()`
    ).toBeLessThan(100);

    session.finish();
    expect(
      session.getSnapshot().progress,
      'finish() must publish exact progress 100 even within the 0.05% ticker deadband'
    ).toBe(100);
    expect(session.getSnapshot().playback, 'finish() must leave playback at complete').toBe(
      'complete'
    );

    session.dispose();
  });

  it('preserves paused, playing, stepping, and complete positions across retheme()', () => {
    resetCanvases();
    const sorting = findTopic('sorting-algorithms');
    if (!sorting) throw new Error('The sorting topic is missing.');
    const session = new VisualiserSession();
    session.attach(sorting.title, canvasThemes.light, [8, 1, 6, 3, 2, 7, 4, 5], undefined, true);
    expect(session.run('quick', []), 'running quick should succeed without error').toBe('');

    session.seekToStep(2);
    const pausedStep = session.getSnapshot().step;
    session.retheme(canvasThemes.dark);
    expect(session.getSnapshot().playback, 'paused run should remain paused across retheme()').toBe(
      'paused'
    );
    expect(session.getSnapshot().step, 'paused step should be preserved across retheme()').toBe(
      pausedStep
    );

    session.play();
    session.retheme(canvasThemes.light);
    expect(session.getSnapshot().playback, 'playing run should keep playing across retheme()').toBe(
      'playing'
    );

    session.finish();
    session.retheme(canvasThemes.dark);
    expect(
      session.getSnapshot().playback,
      'complete run should remain complete across retheme()'
    ).toBe('complete');

    session.rewind();
    session.stepForward();
    session.retheme(canvasThemes.light);
    expect(
      session.getSnapshot().playback,
      'stepping run should still be playing right after retheme()'
    ).toBe('playing');
    vi.advanceTimersByTime(10_000);
    expect(
      session.getSnapshot().playback,
      'stepping run rebuilt by retheme() must pause after that single step rather than playing through to complete'
    ).toBe('paused');
    expect(
      session.getSnapshot().step,
      'stepping run rebuilt by retheme() should advance by only one step'
    ).toBe(1);

    session.dispose();
  });
});

const show = (value: unknown) => JSON.stringify(value);

/** Optional in the types so this file still compiles, and the client still builds, before these exist. */
type WithEmptyState = { emptyState: () => unknown };
const clearDataStructure = (controller: VisualiserController) => {
  const { clearDataStructure: clear } = controller as Partial<{ clearDataStructure: () => void }>;
  expect(typeof clear, 'VisualiserController should have a clearDataStructure() method').toBe(
    'function'
  );
  clear?.call(controller);
};

describe('emptyState() on a visualiser that keeps no variant (Linked Lists)', () => {
  it('returns undefined by default, and session.clear() / session.generate() still work', () => {
    resetCanvases();
    const list = GraphicalDataStructureFactory.create('Linked Lists') as Partial<WithEmptyState>;
    expect(
      typeof list.emptyState,
      'GraphicalDataStructure should have an emptyState() method (the Linked Lists structure inherits it)'
    ).toBe('function');
    expect(
      list.emptyState?.call(list),
      'Linked Lists emptyState(): the default keeps no variant, so it returns undefined'
    ).toBe(undefined);

    const session = new VisualiserSession();
    session.attach('Linked Lists', canvasThemes.light, [4, 8, 15], undefined, true);
    session.clear();
    expect(session.data, 'Linked Lists [4, 8, 15], then session.clear(): data').toEqual([]);
    session.generate();
    expect(
      session.data.length,
      `Linked Lists, cleared, then session.generate(): want random values, got ${show(session.data)}`
    ).toBeGreaterThan(0);
    session.dispose();
  });
});

type Variant = 'alpha' | 'beta';
type FakeState = { variant: Variant; values: number[] };
const isFakeState = (state: unknown): state is FakeState =>
  typeof state === 'object' && state !== null && 'variant' in state && 'values' in state;
const GENERATED: Record<Variant, number[]> = { alpha: [1, 2, 3], beta: [7, 8, 9] };

/** A structure with a variant that Clear and New should keep, recording what the controller calls on it. */
class VariantStructure extends GraphicalDataStructure {
  static made: VariantStructure[] = [];

  static emptyKeepsVariant = true;

  variant: Variant = 'alpha';

  values: number[] = [];

  calls: string[] = [];

  restored: unknown[] = [];

  constructor() {
    super();
    VariantStructure.made.push(this);
  }

  get documentation(): Documentation {
    return {};
  }

  get data(): number[] {
    return [...this.values];
  }

  load(values: number[]): void {
    this.calls.push(`load(${show(values)})`);
    this.values = [...values];
  }

  generate(): void {
    this.calls.push('generate()');
    this.values = [...GENERATED[this.variant]];
  }

  emptyState(): FakeState | undefined {
    this.calls.push('emptyState()');
    return VariantStructure.emptyKeepsVariant ? { variant: this.variant, values: [] } : undefined;
  }

  snapshotState(): FakeState {
    return { variant: this.variant, values: this.data };
  }

  restoreState(state: unknown): void {
    this.calls.push(`restoreState(${show(state)})`);
    this.restored.push(JSON.parse(JSON.stringify(state)));
    if (!isFakeState(state)) {
      super.restoreState(state);
      return;
    }
    this.variant = state.variant;
    this.values = [...state.values];
  }
}

const BETA: FakeState = { variant: 'beta', values: [5, 6] };
const latest = () => VariantStructure.made[VariantStructure.made.length - 1];
const allCalls = () =>
  VariantStructure.made.map((s, i) => `#${i}: ${s.calls.join(', ')}`).join(' | ');

const useVariantStructure = (emptyKeepsVariant = true) => {
  resetCanvases();
  VariantStructure.made = [];
  VariantStructure.emptyKeepsVariant = emptyKeepsVariant;
  vi.spyOn(GraphicalDataStructureFactory, 'create').mockImplementation(
    () => new VariantStructure()
  );
};

const controllerOnBeta = () => {
  const controller = new VisualiserController('Variant');
  controller.restoreState(BETA);
  return { controller, before: latest() };
};

const sessionOnBeta = () => {
  const session = new VisualiserSession();
  session.attach('Variant', canvasThemes.light, { kind: 'state', state: BETA }, undefined, true);
  return { session, before: latest() };
};

describe('VisualiserController keeps the variant emptyState() reports through Clear and New', () => {
  it('clearDataStructure() builds a new structure, restores the old one’s emptyState() and keeps the variant', () => {
    useVariantStructure();
    const { controller, before } = controllerOnBeta();
    clearDataStructure(controller);
    const what = `restoreState(${show(BETA)}), then clearDataStructure()`;
    const after = latest();
    expect(after !== before, `${what}: want a new structure from the factory`).toBe(true);
    expect(
      before.calls.filter((c) => c === 'emptyState()'),
      `${what}: emptyState() should be asked once of the old structure; calls ${allCalls()}`
    ).toEqual(['emptyState()']);
    expect(
      after.restored,
      `${what}: the new structure should get restoreState(old emptyState()) once; calls ${allCalls()}`
    ).toEqual([{ variant: 'beta', values: [] }]);
    expect(controller.snapshotState(), `${what}: snapshotState()`).toEqual({
      variant: 'beta',
      values: [],
    });
    expect(controller.data, `${what}: data`).toEqual([]);
    expect(controller.duration, `${what}: the timeline should be cleared`).toBe(0);
  });

  it('clearDataStructure() restores nothing when emptyState() returns undefined', () => {
    useVariantStructure(false);
    const { controller } = controllerOnBeta();
    clearDataStructure(controller);
    const what = `emptyState() returning undefined, restoreState(${show(BETA)}), clearDataStructure()`;
    expect(latest().restored, `${what}: no restoreState call on the new structure`).toEqual([]);
    expect(controller.snapshotState(), `${what}: a fresh default structure`).toEqual({
      variant: 'alpha',
      values: [],
    });
  });

  it('generateDataStructure() restores emptyState() before generate(), so it generates in the variant', () => {
    useVariantStructure();
    const { controller, before } = controllerOnBeta();
    controller.generateDataStructure();
    const what = `restoreState(${show(BETA)}), then generateDataStructure()`;
    const after = latest();
    expect(after !== before, `${what}: want a new structure from the factory`).toBe(true);
    expect(
      after.calls,
      `${what}: the new structure should get restoreState(old emptyState()) then generate(); calls ${allCalls()}`
    ).toEqual([`restoreState(${show({ variant: 'beta', values: [] })})`, 'generate()']);
    expect(controller.snapshotState(), `${what}: generated in the beta variant`).toEqual({
      variant: 'beta',
      values: GENERATED.beta,
    });
  });

  it.each([
    {
      what: 'loadData([3, 4])',
      run: (c: VisualiserController) => c.loadData([3, 4]),
      want: { variant: 'alpha', values: [3, 4] },
    },
    {
      what: `restoreState(${show({ variant: 'alpha', values: [9] })})`,
      run: (c: VisualiserController) => c.restoreState({ variant: 'alpha', values: [9] }),
      want: { variant: 'alpha', values: [9] },
    },
  ])('$what still resets cleanly without asking emptyState()', ({ what, run, want }) => {
    useVariantStructure();
    const { controller } = controllerOnBeta();
    run(controller);
    const label = `restoreState(${show(BETA)}), then ${what}`;
    expect(
      VariantStructure.made.flatMap((s) => s.calls).filter((c) => c === 'emptyState()'),
      `${label}: emptyState() should not be asked; calls ${allCalls()}`
    ).toEqual([]);
    expect(controller.snapshotState(), `${label}: a clean reset, not the beta variant`).toEqual(
      want
    );
  });
});

describe('VisualiserSession keeps the variant through clear() and generate()', () => {
  it('clear() empties the structure in the variant it had', () => {
    useVariantStructure();
    const { session, before } = sessionOnBeta();
    session.clear();
    const what = `session attached to ${show(BETA)}, then clear()`;
    expect(latest() !== before, `${what}: want a new structure from the factory`).toBe(true);
    expect(session.state, `${what}: session.state; calls ${allCalls()}`).toEqual({
      variant: 'beta',
      values: [],
    });
    expect(session.data, `${what}: session.data`).toEqual([]);
    expect(session.getSnapshot().lastRun, `${what}: lastRun`).toBe(null);
    session.dispose();
  });

  it('generate() generates in the variant it had', () => {
    useVariantStructure();
    const { session } = sessionOnBeta();
    session.generate();
    const what = `session attached to ${show(BETA)}, then generate()`;
    expect(session.state, `${what}: session.state; calls ${allCalls()}`).toEqual({
      variant: 'beta',
      values: GENERATED.beta,
    });
    expect(session.getSnapshot().lastRun, `${what}: lastRun`).toBe(null);
    session.dispose();
  });
});
