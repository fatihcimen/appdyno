import { run } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { nettopBytes } from '../src/sim-network.js';

// nettop is the Mac's: the spawn is looked at, and nothing runs
vi.mock(import('@appdyno/core'), async (actual) => ({
  ...(await actual()),
  run: vi.fn(),
  sleep: () => Promise.resolve(),
}));

describe("a simulator app's network", () => {
  it('runs nettop with its stdin left an open pipe, where it waits: at an ended stdin it spins', async () => {
    vi.mocked(run).mockResolvedValue({ stdout: '', stderr: '' });
    await nettopBytes(42, 1_000);
    expect(run).toHaveBeenCalledOnce();
    const [file, args, options] = vi.mocked(run).mock.calls[0] ?? [];
    expect(file).toBe('nettop');
    expect(args).toEqual(expect.arrayContaining(['-p', '42']));
    // an async execFile's stdin is a pipe it keeps open; stdio 'ignore', an `input` or a sync spawn would end it
    expect(options).toBeTypeOf('object');
    expect(options).not.toHaveProperty('stdio');
    expect(options).not.toHaveProperty('input');
  });
});
