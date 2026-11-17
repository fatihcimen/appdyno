import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // one device: one file at a time, as a second would find it held
    fileParallelism: false,
    // the first start of a device's agent takes a minute on a slow machine
    hookTimeout: 180_000,
    testTimeout: 120_000,
  },
});
