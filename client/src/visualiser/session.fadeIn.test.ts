// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCanvases, setUpHashTableEnvironment } from '@/test/hashTableVisualiser';
import { VISUALISER_CANVAS } from '@/visualiser-src/common/constants';
import { canvasThemes } from './canvasThemes';
import { VisualiserSession } from './session';
import { findTopic } from './topics';

/** New values fade in for 400ms; every operation here is over well within this. */
const LONG_AFTER_MS = 60_000;
const MID_FADE_MS = 100;

setUpHashTableEnvironment();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) =>
    setTimeout(() => draw(performance.now()), 16)
  );
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  resetCanvases();
});

afterEach(() => {
  vi.advanceTimersByTime(1000);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const opacityOf = (element: Element) => Number(element.getAttribute('opacity') ?? 1);

const drawnShapes = () =>
  Array.from(document.querySelectorAll(`${VISUALISER_CANVAS} *`), (element) => ({
    shape: `${element.tagName}${element.textContent ? ` "${element.textContent}"` : ''}`,
    opacity: opacityOf(element),
    path: element.getAttribute('d'),
  }));

const startSession = (slug: string, data: number[]) => {
  const topic = findTopic(slug);
  if (!topic) throw new Error(`test setup: no ${slug} topic`);
  const session = new VisualiserSession();
  session.attach(topic.title, canvasThemes.light, data);
  return session;
};

/** The drawing long after `command` ran `waitMs` into the fade and was skipped to its end. */
const drawingAfter = (
  slug: string,
  data: number[],
  [command, ...args]: string[],
  waitMs: number
) => {
  const session = startSession(slug, data);
  vi.advanceTimersByTime(waitMs);
  const error = session.run(command, args);
  if (error) throw new Error(`test setup: ${command} ${args.join(' ')} was refused: ${error}`);
  session.finish();
  vi.advanceTimersByTime(LONG_AFTER_MS);
  const shapes = drawnShapes();
  session.dispose();
  return shapes;
};

describe('running an operation while new values are still fading in', () => {
  it('setup: new values are part way through a fade after 100ms', () => {
    const session = startSession('binary-search-trees', [4, 2, 6]);
    vi.advanceTimersByTime(MID_FADE_MS);
    const partWay = drawnShapes().filter(({ opacity }) => opacity > 0 && opacity < 1);
    expect(partWay.length, 'shapes with an opacity between 0 and 1').toBeGreaterThan(0);
    session.dispose();
  });

  it.each([
    ['binary-search-trees', [4, 2, 6, 1], ['rotateRight', '4']],
    ['binary-search-trees', [4, 2, 6, 7], ['rotateLeft', '4']],
    ['binary-search-trees', [4, 2, 6, 1, 3], ['delete', '2']],
    ['avl-trees', [4, 2, 6, 1, 3], ['delete', '2']],
    ['linked-lists', [1, 2, 3, 4], ['delete', '1']],
    ['linked-lists', [1, 2, 3, 4], ['delete', '0']],
    ['sorting-algorithms', [8, 1, 6, 3], ['quick']],
    ['sorting-algorithms', [8, 1, 6, 3], ['merge']],
    ['heaps', [1, 2, 3, 4], ['pop']],
    ['hash-tables', [1, 2, 9], ['delete', '1']],
  ])('%s %j, %j: ends on the same drawing as once the fade is over', (slug, data, run) => {
    const settled = drawingAfter(slug, data, run, LONG_AFTER_MS);
    const midFade = drawingAfter(slug, data, run, MID_FADE_MS);
    expect(midFade, `${run.join(' ')} run ${MID_FADE_MS}ms into the fade`).toEqual(settled);
  });

  it('an operation that is refused changes nothing: the fade goes on', () => {
    const session = startSession('binary-search-trees', [4, 2, 6]);
    vi.advanceTimersByTime(MID_FADE_MS);
    const before = drawnShapes();
    expect(session.run('insert', ['not a number']), 'insert "not a number"').not.toBe('');
    expect(drawnShapes(), 'the drawing just after the refusal').toEqual(before);
    session.dispose();
  });
});
