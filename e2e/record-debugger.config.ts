import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * The debugger recorder (`pnpm run e2e:record-debugger`): it writes e2e/fixtures/debugger-steps/, so it has a
 * config of its own and the normal suite never runs it. It serves the build the way the normal suite does.
 */
export default defineConfig({
  ...base,
  testDir: './record-debugger',
  // Each program is stepped twice, once in real time at about two seconds a step.
  timeout: 600_000,
  use: { ...base.use, colorScheme: 'light' },
});
