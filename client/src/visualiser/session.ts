import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { defaultSpeed } from '@/visualiser-src/common/constants';
import {
  CanvasTarget,
  DEFAULT_CANVAS_TARGET,
  withCanvasTarget,
} from '@/visualiser-src/common/canvasTarget';
import { CanvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { finishDrawing } from '@/visualiser-src/common/finishDrawing';
import {
  applyInitialContent,
  initialSnapshot,
  sampleChanged,
  sampleOf,
  type InitialContent,
  type InitialDataSource,
  type RunStart,
  type VisualiserSnapshot,
} from './sessionSnapshot';
import { positionOf, returnTo } from './runPosition';
import { FrameTicker } from './sessionTicker';

export type { StepComparison, StepTrace } from '@/visualiser-src/common/AnimationProducer';
export type { InitialContent, InitialDataSource, VisualiserSnapshot } from './sessionSnapshot';
export type { OperationError } from './sessionSnapshot';

export class VisualiserSession {
  private controller = new VisualiserController();

  private snapshot: VisualiserSnapshot = initialSnapshot;

  private listeners = new Set<() => void>();

  private readonly ticker = new FrameTicker(
    () => this.syncFromController(),
    () => this.snapshot.playback === 'playing'
  );

  private runCounter = 0;

  private errorCounter = 0;

  private getInitialData?: InitialDataSource;

  /** The state the last run started on, so a theme switch can build it again. */
  private runStart: RunStart = { status: 'none' };

  private readonly target: CanvasTarget;

  constructor(target: CanvasTarget = DEFAULT_CANVAS_TARGET) {
    this.target = target;
    this.controller.setSpeed(defaultSpeed);
  }

  private draw<T>(drawing: () => T): T {
    return withCanvasTarget(this.target, drawing);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.ticker.sleep();
    };
  };

  getSnapshot = (): VisualiserSnapshot => this.snapshot;

  /** The values in the structure now, including the result of a run still animating. */
  get data(): number[] {
    return this.controller.data;
  }

  get state(): unknown {
    return this.controller.snapshotState();
  }

  attach(
    topicTitle: string,
    canvasTheme: Partial<CanvasTheme>,
    initial?: InitialContent | number[],
    getInitialData?: InitialDataSource,
    immediate = false
  ): void {
    setCanvasTheme(canvasTheme);
    this.getInitialData = getInitialData;
    this.draw(() => {
      this.controller.applyTopicTitle(topicTitle);
      applyInitialContent(this.controller, topicTitle, initial, this.getInitialData);
      if (immediate) finishDrawing(this.target);
    });
    this.resetPlayback({ topicTitle });
  }

  /**
   * Redraws in another theme at once. Colours are fixed when drawn, so the last run is built again in
   * the new theme from the values it started on, and returned to the same point: playing, playing one
   * step, paused or ended. The run keeps its id. Only the colours change, so this is not a new
   * layout and the stage keeps its pan and zoom.
   */
  retheme(canvasTheme: Partial<CanvasTheme>): void {
    const run = this.snapshot.lastRun;
    const { controller } = this;
    setCanvasTheme(canvasTheme);
    if (!run || this.runStart.status === 'none') {
      const state = controller.snapshotState();
      this.draw(() => {
        controller.restoreState(state);
        finishDrawing(this.target);
      });
      return;
    }
    const { state } = this.runStart;
    const position = positionOf(controller);
    this.draw(() => {
      controller.restoreState(state);
      finishDrawing(this.target);
      controller.doOperation(run.command, () => {}, ...run.args);
    });
    returnTo(controller, position);
    const { stepTimes, duration } = controller;
    const sample = sampleOf(controller, duration, stepTimes);
    this.update({ stepTimes, stepCount: stepTimes.length, duration, ...sample });
    this.ticker.wake();
  }

  run(command: string, args: string[], autoPlay = true): string {
    const start = this.controller.snapshotState();
    const { layout } = this.controller;
    const error = this.draw(() => this.controller.doOperation(command, () => {}, ...args));
    if (error) {
      this.showOperationError(command, error);
      return error;
    }
    this.runStart = { status: 'captured', state: start };
    if (!autoPlay) {
      this.controller.pause();
      this.controller.seekTime(0);
    }
    this.runCounter += 1;
    const { stepTimes } = this.controller;
    const relaidOut =
      this.controller.layout !== layout || this.snapshot.documentation[command]?.noTimeline;
    this.update({
      lastRun: { id: this.runCounter, command, args },
      documentation: this.controller.documentation,
      operationError: { status: 'none' },
      stepTimes,
      stepCount: stepTimes.length,
      duration: this.controller.duration,
      code: this.controller.code ? this.controller.code.split('\n') : [],
      layoutVersion: relaidOut ? this.snapshot.layoutVersion + 1 : this.snapshot.layoutVersion,
      ...sampleOf(this.controller, this.controller.duration, stepTimes),
    });
    if (autoPlay) this.ticker.wake();
    return '';
  }

  /** Shows `message` as the error from `command` on the Operations error line. */
  showOperationError = (command: string, message: string): void => {
    this.errorCounter += 1;
    this.update({ operationError: { status: 'shown', id: this.errorCounter, command, message } });
  };

  dismissOperationError = (): void => {
    if (this.snapshot.operationError.status === 'none') return;
    this.update({ operationError: { status: 'none' } });
  };

  play = (): void => {
    if (this.snapshot.playback === 'complete') this.controller.seekPercent(0);
    this.controller.play();
    this.syncAndWake();
  };

  pause = (): void => {
    this.controller.pause();
    this.syncAndWake();
  };

  togglePlay = (): void => {
    if (this.snapshot.playback === 'playing') this.pause();
    else this.play();
  };

  stepForward = (): void => {
    if (this.snapshot.playback === 'complete') return;
    this.controller.stepForwards();
    this.syncAndWake();
  };

  stepBackward = (): void => {
    this.controller.pause();
    this.controller.stepBackwards();
    this.syncAndWake();
  };

  rewind = (): void => {
    this.controller.pause();
    this.controller.seekPercent(0);
    this.syncAndWake();
  };

  finish = (): void => {
    this.controller.seekPercent(100);
    this.controller.pause();
    this.syncAndWake();
  };

  seekToTime = (time: number): void => {
    this.controller.pause();
    this.controller.seekTime(time);
    this.syncFromController(true);
  };

  seekToPercent = (percent: number): void => {
    this.controller.pause();
    this.controller.seekPercent(percent);
    this.syncAndWake();
  };

  private syncAndWake(): void {
    this.syncFromController(true);
    this.ticker.wake();
  }

  seekToStep = (step: number): void => {
    const { stepTimes, duration } = this.snapshot;
    if (duration === 0) return;
    const target = step <= 0 ? 0 : stepTimes[Math.min(step, stepTimes.length) - 1];
    this.seekToPercent((Math.min(target, duration) / duration) * 100);
  };

  setSpeed = (speed: number): void => {
    this.controller.setSpeed(speed * defaultSpeed);
    this.update({ speed });
  };

  /** Draws `data` as the structure's values, dropping any run. Given a theme, draws in it. */
  loadData = (data: number[], canvasTheme?: Partial<CanvasTheme>, immediate = false): void => {
    if (canvasTheme) setCanvasTheme(canvasTheme);
    this.draw(() => {
      this.controller.loadData(data);
      if (immediate) finishDrawing(this.target);
    });
    this.resetPlayback();
  };

  generate = (): void => {
    const { controller, snapshot, getInitialData } = this;
    this.draw(() =>
      applyInitialContent(controller, snapshot.topicTitle, undefined, getInitialData)
    );
    this.resetPlayback();
  };

  clear = (): void => {
    this.draw(() => this.controller.clearDataStructure());
    this.resetPlayback();
  };

  dispose(): void {
    this.ticker.sleep();
    this.controller.finish();
  }

  private resetPlayback(patch?: Partial<VisualiserSnapshot>): void {
    this.runStart = { status: 'none' };
    this.update({
      ...initialSnapshot,
      speed: this.snapshot.speed,
      topicTitle: this.snapshot.topicTitle,
      documentation: this.controller.documentation,
      layoutVersion: this.snapshot.layoutVersion + 1,
      size: this.controller.data.length,
      ...patch,
    });
  }

  private update(patch: Partial<VisualiserSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  private syncFromController(exact = false): boolean {
    const { snapshot } = this;
    const sample = sampleOf(this.controller, snapshot.duration, snapshot.stepTimes);
    const changed = sampleChanged(snapshot, sample, exact);
    if (changed) this.update(sample);
    return changed;
  }
}
