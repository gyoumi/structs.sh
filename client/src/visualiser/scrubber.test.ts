import { describe, expect, it } from 'vitest';
import { endAt, shownProgress } from './scrubber';

/** A tenth written as the slider shows it: 1.1, never 1.1000000000000001. */
const isExactTenth = (value: number) => Number(value.toFixed(1)) === value;

describe('shownProgress: the value the Animation progress slider shows and steps from', () => {
  it.each([
    [0, 0],
    [100, 100],
    [0.03, 0.1],
    [99.97, 99.9],
    [1.0526, 1.1],
    [42.5, 42.5],
    [18.891352549889135, 18.9],
    [37.73835920177383, 37.7],
    [0.0070821529745042485, 0.1],
    [99.99370475291155, 99.9],
  ])('progress %s shows %s', (progress, shown) => {
    expect(shownProgress(progress), `progress ${progress}: the slider should show ${shown}`).toBe(
      shown
    );
  });

  it('sweeping 0 to 100 by 0.001: an exact tenth, at most 0.1 off, and 0 or 100 only at that very end', () => {
    const wrong: string[] = [];
    for (let thousandths = 0; thousandths <= 100_000; thousandths += 1) {
      const progress = thousandths / 1000;
      const shown = shownProgress(progress);
      const atEnd = progress === 0 || progress === 100;
      if (!isExactTenth(shown)) wrong.push(`${progress} -> ${shown} (not an exact tenth)`);
      else if (Math.abs(shown - progress) > 0.1 + 1e-9)
        wrong.push(`${progress} -> ${shown} (more than 0.1 off)`);
      else if (!atEnd && (shown === 0 || shown === 100))
        wrong.push(`${progress} -> ${shown} (an end shown short of it)`);
      else if (atEnd && shown !== progress)
        wrong.push(`${progress} -> ${shown} (the end itself not shown)`);
      if (wrong.length >= 10) break;
    }
    expect(
      wrong,
      'progress -> shown, for every progress from 0 to 100 in steps of 0.001 (first 10 wrong)'
    ).toEqual([]);
  });
});

describe('endAt: the end of the run a pointer is at or past', () => {
  const rail = { left: 604, right: 814 };

  it.each([
    [844, 100, 'past the right end'],
    [814, 100, 'on the right end'],
    [813.9, null, 'just inside the right end'],
    [709, null, 'in the middle'],
    [604.1, null, 'just inside the left end'],
    [604, 0, 'on the left end'],
    [574, 0, 'past the left end'],
  ] as const)('clientX %s on a rail from 604 to 814 is at end %s (%s)', (clientX, end, where) => {
    expect(
      endAt(clientX, rail),
      `clientX ${clientX}, ${where} of a rail from 604 to 814: expected ${end}`
    ).toBe(end);
  });

  it('a rail with no width has no ends', () => {
    [-10, 300, 310].forEach((clientX) => {
      expect(
        endAt(clientX, { left: 300, right: 300 }),
        `clientX ${clientX} on a rail from 300 to 300 (no width): expected null`
      ).toBeNull();
    });
  });
});
