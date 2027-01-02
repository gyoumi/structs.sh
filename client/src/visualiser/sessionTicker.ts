const IDLE_FRAMES_BEFORE_SLEEP = 20;

type TickerState =
  | { status: 'sleeping' }
  | { status: 'running'; requestId: number; frame: number; idleFrames: number };

/**
 * Calls `sync` once a frame while it reports a change or `busy` holds, and sleeps once 20 frames in a
 * row have had neither.
 */
export class FrameTicker {
  private state: TickerState = { status: 'sleeping' };

  private nextRequestId = 0;

  constructor(
    private readonly sync: () => boolean,
    private readonly busy: () => boolean
  ) {}

  wake(): void {
    switch (this.state.status) {
      case 'sleeping':
        this.schedule(0);
        return;
      case 'running':
        this.state = { ...this.state, idleFrames: 0 };
        return;
      default:
        this.state satisfies never;
    }
  }

  sleep(): void {
    if (this.state.status === 'running') {
      cancelAnimationFrame(this.state.frame);
      this.state = { status: 'sleeping' };
    }
  }

  private schedule(idleFrames: number): void {
    const requestId = ++this.nextRequestId;
    const frame = requestAnimationFrame(() => this.tick(requestId));
    this.state = { status: 'running', requestId, frame, idleFrames };
  }

  private tick(requestId: number): void {
    if (this.state.status !== 'running' || this.state.requestId !== requestId) return;
    const changed = this.sync();
    // A listener can put us to sleep and even start a new frame during sync.
    if (this.state.status !== 'running' || this.state.requestId !== requestId) return;
    const idleFrames = changed ? 0 : this.state.idleFrames + 1;
    if (this.busy() || idleFrames < IDLE_FRAMES_BEFORE_SLEEP) {
      this.schedule(idleFrames);
    } else {
      this.state = { status: 'sleeping' };
    }
  }
}
