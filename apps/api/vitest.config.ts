import { defineConfig } from 'vitest/config';

// API tests rebuild a real local D1 from all migrations; give them time and run files one at a
// time so their databases never overlap.
export default defineConfig({
  test: {
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
