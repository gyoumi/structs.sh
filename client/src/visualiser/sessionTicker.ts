const IDLE_FRAMES_BEFORE_SLEEP = 20;

type TickerState =
  | { status: 'sleeping' }
  | { status: 'running'; frame: number; idleFrames: number };

/**
 * Calls `sync` once a frame while it reports a change or `busy` holds, and sleeps once 20 frames in a
 * row have had neither.
 */
export class FrameTicker {
  private state: TickerState = { status: 'sleeping' };

  constructor(
    private readonly sync: () => boolean,
    private readonly busy: () => boolean
  ) {}

  wake(): void {
    if (this.state.status === 'sleeping') {
      this.state = { status: 'running', frame: requestAnimationFrame(this.tick), idleFrames: 0 };
    } else {
      this.state.idleFrames = 0;
    }
  }

  sleep(): void {
    if (this.state.status === 'running') {
      cancelAnimationFrame(this.state.frame);
      this.state = { status: 'sleeping' };
    }
  }

  private tick = (): void => {
    const changed = this.sync();
    const prevIdle = this.state.status === 'running' ? this.state.idleFrames : 0;
    const idleFrames = changed ? 0 : prevIdle + 1;
    if (this.busy() || idleFrames < IDLE_FRAMES_BEFORE_SLEEP) {
      this.state = { status: 'running', frame: requestAnimationFrame(this.tick), idleFrames };
    } else {
      this.state = { status: 'sleeping' };
    }
  };
}
