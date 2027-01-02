import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

const wsEndpoint = process.env.PW_SCREENSHOT_WS_ENDPOINT;

/**
 * Visual screenshot baselines (`pnpm run e2e:screenshots` / `pnpm run e2e:screenshots:update`).
 *
 * Kept outside e2e/tests/ so the normal suite never runs screenshot diffs against host fonts.
 * scripts/screenshots.mjs launches the pinned Playwright Linux Docker container serving
 * client/build on 127.0.0.1:4173 and exposes its browser over PW_SCREENSHOT_WS_ENDPOINT.
 */
export default defineConfig({
  ...base,
  testDir: './screenshots',
  testIgnore: [],
  snapshotPathTemplate: '{testDir}/baselines/{arg}{ext}',
  workers: 2,
  webServer: undefined,
  expect: {
    ...base.expect,
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
    },
  },
  use: {
    ...base.use,
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4173',
    // Settles JS hero animations (useTimeline) and makes CodeListing scroll instantly.
    reducedMotion: 'reduce',
    ...(wsEndpoint ? { connectOptions: { wsEndpoint } } : {}),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
