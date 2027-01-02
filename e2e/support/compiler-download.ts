import type { Page } from '@playwright/test';

/** What the page has shown of the compiler's download so far. */
type CompilerDownload = { stage: 'unseen' | 'downloading' | 'finished'; lastStatus: string };

/**
 * Before the page loads, starts watching for the "Loading compiler" status,
 * so waitForCompilerDownload() knows it came and went even if that happened
 * before it was called.
 */
export async function watchCompilerDownload(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const download: CompilerDownload = { stage: 'unseen', lastStatus: '' };
    (window as unknown as { __e2eCompilerDownload: CompilerDownload }).__e2eCompilerDownload = download;
    const check = () => {
      const status = Array.from(document.querySelectorAll('[role="status"]')).find((el) =>
        el.textContent?.startsWith('Loading compiler'),
      );
      if (status) {
        if (download.stage === 'unseen') download.stage = 'downloading';
        download.lastStatus = status.textContent ?? '';
      } else if (download.stage === 'downloading') {
        download.stage = 'finished';
      }
    };
    new MutationObserver(check).observe(document, { childList: true, subtree: true, characterData: true });
  });
}

/**
 * Waits until the compiler has finished downloading: the "Loading compiler
 * N%" status appeared and has gone again. Needs watchCompilerDownload() first.
 *
 * The status can come and go before this is called, or not be shown yet, so
 * this reads what the watcher installed before the page loaded saw, rather
 * than the status as it is now.
 */
export async function waitForCompilerDownload(page: Page, timeoutMs: number): Promise<void> {
  try {
    await page.waitForFunction(
      () =>
        (window as unknown as { __e2eCompilerDownload?: CompilerDownload }).__e2eCompilerDownload?.stage ===
        'finished',
      null,
      { timeout: timeoutMs },
    );
  } catch {
    const seen = await page.evaluate(
      () => (window as unknown as { __e2eCompilerDownload?: CompilerDownload }).__e2eCompilerDownload,
    );
    throw new Error(
      `the compiler did not finish downloading within ${timeoutMs}ms: ` +
        (seen?.lastStatus
          ? `the status still read "${seen.lastStatus}"`
          : 'the "Loading compiler" status never appeared'),
    );
  }
}
