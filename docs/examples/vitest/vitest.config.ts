import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // one device: one file at a time, as a second would find it held
    fileParallelism: false,
    // a file's first test waits for its fixture too, and a device's agent can take minutes to start the first time
    testTimeout: 180_000,
  },
});
