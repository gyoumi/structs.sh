import { describe, expect, it, vi } from 'vitest';
import { flush } from './__tests__/wasmDebuggerTestKit';
import { prefetchCompiler, PrefetchBrowser } from './prefetchCompiler';

const URLS = ['/llvm.core.wasm', '/llvm-resources.tar'];

const createBrowser = (overrides: Partial<PrefetchBrowser> = {}) => {
  let goIdle = () => {};
  const browser = {
    savesData: () => false,
    debuggerIsOpen: () => false,
    whenIdle: (run: () => void) => {
      goIdle = run;
    },
    fetch: vi.fn<PrefetchBrowser['fetch']>(async () => new Response('bytes')),
    ...overrides,
  };
  return { browser, goIdle: () => goIdle() };
};

describe('prefetchCompiler', () => {
  it('waits for the page to go idle, then reads every file to the end at low priority', async () => {
    const responses = URLS.map(() => new Response('bytes'));
    const { browser, goIdle } = createBrowser({
      fetch: vi.fn(async (url: string) => responses[URLS.indexOf(url)]),
    });
    const listFiles = vi.fn(async () => URLS);

    prefetchCompiler(listFiles, browser);
    await flush();
    expect(listFiles, 'page not idle yet: listFiles calls').not.toHaveBeenCalled();

    goIdle();
    await flush();
    expect(browser.fetch, `page idle, files ${URLS}: fetches`).toHaveBeenCalledTimes(URLS.length);
    URLS.forEach((url) =>
      expect(browser.fetch, `page idle: fetch of ${url}`).toHaveBeenCalledWith(url, {
        priority: 'low',
      })
    );
    // A body nobody reads stops downloading once the browser's buffer is full.
    expect(
      responses.map(({ bodyUsed }) => bodyUsed),
      `page idle, files ${URLS}: bodies read`
    ).toEqual([true, true]);
  });

  it('downloads nothing with data saver on', async () => {
    const { browser, goIdle } = createBrowser({ savesData: () => true });
    prefetchCompiler(async () => URLS, browser);
    goIdle();
    await flush();
    expect(browser.fetch, 'data saver on, page idle: fetches').not.toHaveBeenCalled();
  });

  it('leaves the download to the debugger when that is already open', async () => {
    const { browser, goIdle } = createBrowser({ debuggerIsOpen: () => true });
    prefetchCompiler(async () => URLS, browser);
    goIdle();
    await flush();
    expect(browser.fetch, 'debugger open, page idle: fetches').not.toHaveBeenCalled();
  });

  it('ignores failures, because the debugger downloads the compiler itself', async () => {
    const { browser, goIdle } = createBrowser({
      fetch: vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    });
    // Vitest fails the run if either rejection is left unhandled.
    prefetchCompiler(async () => URLS, browser);
    goIdle();
    prefetchCompiler(() => Promise.reject(new Error('no file list')), browser);
    goIdle();
    await flush();
    expect(browser.fetch, 'first file refused: fetches').toHaveBeenCalledTimes(URLS.length);
  });
});
