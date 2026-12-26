import { describe, expect, it, vi } from 'vitest';
import { IosPhonePerf } from '../src/phone-perf.js';

const leaks = vi.hoisted(() => vi.fn());
vi.mock('../src/phone-leaks.js', async (actual) => ({
  ...(await actual<typeof import('../src/phone-leaks.js')>()),
  phoneLeaks: leaks,
}));

describe("a phone app's leaks", () => {
  it('are refused for an app not signed for development, before the trace tool is asked to attach', async () => {
    const inFront = vi.fn(() => Promise.resolve());
    const app = vi.fn(() =>
      Promise.resolve({ bundleIdentifier: 'com.apple.Preferences', builtByDeveloper: false }),
    );
    const perf = new IosPhonePerf({
      serial: '00001234-0123456789ABCDEF',
      ctl: { app },
      inFront,
    } as never);
    await expect(perf.heap('com.apple.Preferences', '/tmp')).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: expect.stringMatching(/task port/) as unknown,
      hint: expect.stringMatching(/signed for development/) as unknown,
    });
    expect(leaks).not.toHaveBeenCalled();
    expect(inFront).not.toHaveBeenCalled();
  });

  it('are recorded for an app built for development, and one devicectl says nothing of', async () => {
    for (const listed of [{ builtByDeveloper: true }, undefined]) {
      leaks.mockClear();
      const app = vi.fn(() => Promise.resolve(listed));
      const perf = new IosPhonePerf({
        serial: '00001234-0123456789ABCDEF',
        ctl: { app },
        inFront: () => Promise.resolve(),
      } as never);
      await perf.heap('dev.appdyno.fixture', '/tmp');
      expect(leaks).toHaveBeenCalledOnce();
    }
  });
});
