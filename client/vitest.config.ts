import { defineConfig } from 'vitest/config';
import { sessionPlugin } from './src/Services/debugger/wasm/sessionPlugin';
import { compilerFiles } from './src/Services/debugger/wasm/compilerFiles';

// Kept separate from vite.config.ts so tests don't load the type checker or
// Pigment plugins.
export default defineConfig({
  plugins: [sessionPlugin(), compilerFiles()],
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'node',
    // CI runs a test up to three times slower than usual on a busy runner, so
    // the default 5 s fails tests that normally take about 2 s.
    testTimeout: 30_000,
  },
});
