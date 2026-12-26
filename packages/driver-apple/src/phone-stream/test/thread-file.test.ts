import { describe, expect, it } from 'vitest';
import { streamThread } from '../index.js';

describe("a phone stream's thread", () => {
  const built = 'file:///app/node_modules/@appdyno/driver-apple/dist/phone-stream/index.js';
  const source = 'file:///repo/packages/driver-apple/src/phone-stream/index.ts';

  it('is the one beside its module, once built', () => {
    expect(streamThread(built, () => true).href).toBe(
      'file:///app/node_modules/@appdyno/driver-apple/dist/phone-stream/worker.js',
    );
  });

  it("is the build's own in a run from the sources, which has none beside it", () => {
    expect(streamThread(source, (url) => url.href.includes('/dist/')).href).toBe(
      'file:///repo/packages/driver-apple/dist/phone-stream/worker.js',
    );
  });
});
