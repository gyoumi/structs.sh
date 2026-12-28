// @vitest-environment jsdom
import '@/test/setup';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { resetCanvases, setUpHashTableEnvironment } from '@/test/hashTableVisualiser';
import { PACKED, refusalMessage } from '@/test/hashTableReinsert';
import { canvasThemes } from './canvasThemes';
import Operations from './Operations';
import { VisualiserSession } from './session';
import { findTopic } from './topics';
import { SessionContext } from './useVisualiser';

/**
 * The Operations panel's error line shows the session's last error, whoever ran the command ("Where a refusal shows, on
 * every page" in 11c, section 28 of docs/structs-compiler.md):
 *
 * - the boxes are marked invalid (aria-invalid) only for an error from the panel's own run, so a refused switch marks
 *   none;
 * - editing a box or choosing another operation dismisses the error;
 * - each new error scrolls the line into view, at once with reduced motion;
 * - screen readers read out each new error, the same one twice too: the line is there all along, and each error is a new
 *   element in it.
 *
 * Renders the real Operations panel for the hash table over a real VisualiserSession holding the packed linear table
 * s00112233445566-------- (0, 11, …, 66 in buckets 0 to 6), which can't switch to quadratic probing. The switch is run
 * on the session directly, as the header's picker does.
 */

setUpHashTableEnvironment();

const REFUSED = refusalMessage(66, 'quadratic', 'linear');
const OPENED = 'Hash table s00112233445566-------- (linear) with the Operations panel on Insert';

let session: VisualiserSession;

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
  session = new VisualiserSession();
  session.attach(
    'Hash Tables',
    canvasThemes.light,
    { kind: 'state', state: PACKED },
    undefined,
    true
  );
  const topic = findTopic('hash-tables');
  if (!topic) throw new Error('test setup: the hash-tables topic is missing');
  render(
    <MemoryRouter initialEntries={['/visualiser/hash-tables?op=insert']}>
      <SessionContext.Provider value={session}>
        <Operations topic={topic} />
      </SessionContext.Provider>
    </MemoryRouter>
  );
});

afterEach(() => {
  cleanup();
  session.dispose();
  vi.restoreAllMocks();
  setCanvasTheme();
});

const errorLine = () => {
  const lines = screen.getAllByRole('status');
  if (lines.length !== 1)
    throw new Error(`want one role="status" error line in the panel, found ${lines.length}`);
  const [line] = lines;
  return line;
};
const errorText = () => (errorLine().textContent ?? '').trim();
const valueBox = () => screen.getByRole('textbox', { name: 'Value' });
const invalidBoxes = () =>
  screen
    .getAllByRole('textbox')
    .filter((box) => box.getAttribute('aria-invalid') === 'true')
    .map((box) => {
      const label = document.getElementById(box.getAttribute('aria-labelledby') ?? '');
      return `the ${label?.textContent ?? box.id} box`;
    });

const refuseSwitch = () => {
  let returned = '';
  act(() => {
    returned = session.run('switchToQuadratic', []);
  });
  expect(returned, `${OPENED}: setup, session.run('switchToQuadratic', []) is refused`).toBe(
    REFUSED
  );
};

describe('the Operations error line', () => {
  it('shows a switch the header refused, and marks no box invalid', () => {
    refuseSwitch();
    expect(
      errorText(),
      `${OPENED}, then session.run('switchToQuadratic', []) refused (not the panel's own command): the panel's error line`
    ).toBe(REFUSED);
    expect(
      invalidBoxes(),
      `${OPENED}, a refused switch: no box should have aria-invalid="true", since the error isn't about what was typed`
    ).toEqual([]);
  });

  it('editing a box clears a refused switch from the line', async () => {
    refuseSwitch();
    const user = userEvent.setup();
    await user.type(valueBox(), '5');
    expect(
      errorText(),
      `${OPENED}, a refused switch, then typing 5 in the Value box: the error line should be empty`
    ).toBe('');
    expect(
      session.getSnapshot().operationError,
      `${OPENED}, a refused switch, then typing in a box: the session's operationError is dismissed`
    ).toEqual({ status: 'none' });
  });

  it('the panel’s own error still shows and marks its box invalid', async () => {
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Run insert' }));
    expect(errorText(), `${OPENED}, Run insert with the Value box empty: the error line`).toBe(
      'Fill in every box first.'
    );
    expect(
      valueBox().getAttribute('aria-invalid'),
      `${OPENED}, Run insert with the Value box empty: the Value box should be marked aria-invalid="true"`
    ).toBe('true');
    await user.type(valueBox(), '5');
    expect(errorText(), `${OPENED}, the empty-box error, then typing 5: the error line`).toBe('');
    expect(
      valueBox().getAttribute('aria-invalid'),
      `${OPENED}, the empty-box error, then typing 5: the Value box is no longer marked invalid`
    ).not.toBe('true');
  });

  it('a refused switch replaces the panel’s own error, and unmarks its box', async () => {
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Run insert' }));
    expect(errorText(), `${OPENED}, Run insert with the Value box empty`).toBe(
      'Fill in every box first.'
    );
    refuseSwitch();
    expect(
      errorText(),
      `${OPENED}, the empty-box error, then a refused switch: the line shows the latest error`
    ).toBe(REFUSED);
    expect(
      invalidBoxes(),
      `${OPENED}, the empty-box error, then a refused switch: no box marked invalid for the switch's error`
    ).toEqual([]);
  });

  it('a run of the panel’s own that works clears a refused switch from the line', async () => {
    refuseSwitch();
    const user = userEvent.setup();
    await user.type(valueBox(), '7');
    refuseSwitch();
    await user.click(screen.getByRole('button', { name: 'Run insert' }));
    expect(
      errorText(),
      `${OPENED}, 7 typed, a refused switch, then Run insert (inserts 7): the error line should be empty`
    ).toBe('');
  });

  it('each new error scrolls the line into view, smoothly, at block "nearest"', () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    refuseSwitch();
    const line = errorLine();
    const onLine = () => scroll.mock.contexts.filter((element) => element === line).length;
    expect(
      scroll.mock.calls.filter((_, i) => scroll.mock.contexts[i] === line),
      `${OPENED}, a refused switch: scrollIntoView should be called on the error line with { block: 'nearest', behavior: 'smooth' } (motion not reduced)`
    ).toEqual([[expect.objectContaining({ block: 'nearest', behavior: 'smooth' })]]);
    refuseSwitch();
    expect(
      onLine(),
      `${OPENED}, the same switch refused a second time: a new error id, so the line is scrolled into view again (2 calls in all)`
    ).toBe(2);
  });

  it('the same error twice is a new element in the same line, so a screen reader reads it out again', () => {
    const line = errorLine();
    expect(line.childNodes.length, `${OPENED}, before any error: what the line holds`).toBe(0);
    refuseSwitch();
    expect(errorLine(), `${OPENED}, a refused switch: the line that was there while empty`).toBe(
      line
    );
    const first = [...line.children];
    expect(
      first.map((element) => element.textContent),
      `${OPENED}, a refused switch: the elements in the line`
    ).toEqual([REFUSED]);
    refuseSwitch();
    const second = [...line.children];
    expect(errorLine(), `${OPENED}, the same switch refused twice: the same line`).toBe(line);
    expect(
      second.map((element) => element.textContent),
      `${OPENED}, the same switch refused twice: the elements in the line, with the same text`
    ).toEqual([REFUSED]);
    expect(
      second[0] === first[0],
      `${OPENED}, the same switch refused twice: whether the second error reuses the first one's element, which a screen reader wouldn't read out again`
    ).toBe(false);
  });

  it('choosing another operation clears a refused switch from the line, without scrolling', async () => {
    refuseSwitch();
    expect(errorText(), `${OPENED}, a refused switch: setup, the error line shows it`).toBe(
      REFUSED
    );
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: 'Search' }));
    expect(
      errorText(),
      `${OPENED}, a refused switch, then choosing the Search operation: the error line should be empty `
    ).toBe('');
    expect(
      session.getSnapshot().operationError,
      `${OPENED}, a refused switch, then choosing Search: the session's operationError is dismissed`
    ).toEqual({ status: 'none' });
    expect(
      scroll.mock.calls.length,
      `${OPENED}, a refused switch, then choosing Search: scrollIntoView calls made by choosing it (no new error, so none)`
    ).toBe(0);
  });

  it('choosing another operation clears the panel’s own error', async () => {
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Run insert' }));
    expect(errorText(), `${OPENED}, Run insert with the Value box empty: setup`).toBe(
      'Fill in every box first.'
    );
    await user.click(screen.getByRole('radio', { name: 'Search' }));
    expect(
      errorText(),
      `${OPENED}, Run insert with the Value box empty, then choosing the Search operation: the error line should be empty`
    ).toBe('');
    expect(
      invalidBoxes(),
      `${OPENED}, the empty-box error, then choosing Search: no box marked invalid`
    ).toEqual([]);
  });

  it('with reduced motion the scroll is not smooth', () => {
    const { matchMedia } = window;
    window.matchMedia = (query: string) =>
      ({
        ...matchMedia(query),
        matches: query === '(prefers-reduced-motion: reduce)',
      }) as MediaQueryList;
    try {
      cleanup();
      const topic = findTopic('hash-tables')!;
      render(
        <MemoryRouter initialEntries={['/visualiser/hash-tables?op=insert']}>
          <SessionContext.Provider value={session}>
            <Operations topic={topic} />
          </SessionContext.Provider>
        </MemoryRouter>
      );
      const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
      refuseSwitch();
      const line = errorLine();
      const calls = scroll.mock.calls.filter((_, i) => scroll.mock.contexts[i] === line);
      expect(
        calls.map(([options]) => (options as ScrollIntoViewOptions | undefined)?.block),
        `${OPENED}, prefers-reduced-motion, a refused switch: scrollIntoView called once on the error line at block 'nearest'`
      ).toEqual(['nearest']);
      expect(
        (calls[0]?.[0] as ScrollIntoViewOptions | undefined)?.behavior,
        `${OPENED}, prefers-reduced-motion, a refused switch: the scroll's behavior should not be 'smooth'`
      ).not.toBe('smooth');
    } finally {
      window.matchMedia = matchMedia;
    }
  });
});
