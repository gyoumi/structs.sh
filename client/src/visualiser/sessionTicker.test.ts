// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrameTicker } from './sessionTicker';

afterEach(() => {
  vi.useRealTimers();
});

describe('FrameTicker cancellation during a notification', () => {
  it.each([false, true])('respects sleep during sync (wake again: %s)', (restart) => {
    vi.useFakeTimers();
    let samples = 0;
    const ticker = new FrameTicker(
      () => {
        samples += 1;
        if (samples === 1) {
          ticker.sleep();
          if (restart) ticker.wake();
        }
        return true;
      },
      () => true
    );

    ticker.wake();
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
    expect(samples, 'only a new wake may sample on the next frame').toBe(restart ? 2 : 1);
    ticker.sleep();
    vi.advanceTimersToNextFrame();
    expect(samples, 'sleep cancels all further samples').toBe(restart ? 2 : 1);
  });
});
