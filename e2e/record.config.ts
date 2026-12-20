import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * The visualiser recorder (`pnpm run e2e:record-visualiser`): it writes e2e/fixtures/visualiser-steps/, so it has a
 * config of its own and the normal suite never runs it. It serves the build the way the normal suite does.
 */
export default defineConfig({
  ...base,
  testDir: './record',
  // Each case is played three times, and the longest runs have about a thousand steps.
  timeout: 3_600_000,
  use: { ...base.use, colorScheme: 'light' },
});
