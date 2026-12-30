import { defineConfig } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  testDir: './release',
  projects: [
    { name: 'chromium', use: { viewport: { width: 1280, height: 844 } } },
    {
      name: 'chromium-phone',
      use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
  // The regular Playwright server would build a client with the game enabled.
  webServer: undefined,
  use: { ...base.use, baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8080' },
});
