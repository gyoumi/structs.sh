import { prefetchCompilerEnabled } from '@/features';
import { useDebuggerStore } from './debuggerStore';

export interface PrefetchBrowser {
  savesData(): boolean;
  debuggerIsOpen(): boolean;
  whenIdle(run: () => void): void;
  fetch(url: string, init: RequestInit): Promise<Response>;
}

const pageBrowser: PrefetchBrowser = {
  savesData: () =>
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ===
    true,
  debuggerIsOpen: () => useDebuggerStore.getState().activeDebugger !== null,
  whenIdle(run) {
    // Safari has no requestIdleCallback.
    const afterLoad = () =>
      typeof requestIdleCallback === 'function' ? requestIdleCallback(() => run()) : run();
    if (document.readyState === 'complete') afterLoad();
    else window.addEventListener('load', afterLoad, { once: true });
  },
  fetch: (url, init) => fetch(url, init),
};

/**
 * Downloads the compiler into the HTTP cache while the page is idle, so the
 * debugger opens faster. The debugger still loads the compiler itself: Chrome
 * gives it the cached files, or lets it join a download that is still running.
 */
export const prefetchCompiler = (
  listFiles: () => Promise<string[]>,
  browser: PrefetchBrowser = pageBrowser
) => {
  if (browser.savesData()) return;

  // Reads the body without keeping it: the wasm is 75 MB unpacked.
  const download = async (url: string) => {
    const response = await browser.fetch(url, { priority: 'low' });
    await response.body?.pipeTo(new WritableStream());
  };

  browser.whenIdle(async () => {
    try {
      const urls = await listFiles();
      if (browser.debuggerIsOpen()) return;
      await Promise.allSettled(urls.map(download));
    } catch {
      // The debugger downloads whatever is missing when it opens.
    }
  });
};

export const prefetchCompilerIfEnabled = () => {
  if (!prefetchCompilerEnabled) return;
  prefetchCompiler(() => import('virtual:compiler-files').then((files) => files.default));
};
