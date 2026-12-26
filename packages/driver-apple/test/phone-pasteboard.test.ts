import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Devicectl } from '../src/devicectl.js';

const PHONE = '00001234-0123456789ABCDEF';

/** An Xcode whose first launch is done and whose devicectl runs `body`. */
function devicectl(body: string) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-pasteboard-'));
  const bin = join(dir, 'usr/bin');
  mkdirSync(bin, { recursive: true });
  for (const [name, does] of [
    ['xcodebuild', 'exit 0'],
    ['devicectl', body],
  ] as const) {
    writeFileSync(join(bin, name), `#!/bin/sh\n${does}\n`);
    chmodSync(join(bin, name), 0o755);
  }
  vi.stubEnv('DEVELOPER_DIR', dir);
  return new Devicectl(PHONE);
}

afterEach(() => vi.unstubAllEnvs());

describe("an iPhone's pasteboard, by devicectl", () => {
  it('reads and writes its text, and none where it holds none', async () => {
    expect(await devicectl('printf "a line"').readPasteboard()).toBe('a line');
    expect(await devicectl('echo "No text content on it"').readPasteboard()).toBe('');
    await expect(devicectl('cat > /dev/null').writePasteboard('typed')).resolves.toBeUndefined();
  });

  it('ends a call that takes too long, as every later call on that phone waits for it', async () => {
    const asleep = devicectl('exec sleep 20');
    const late = {
      code: 'TIMEOUT',
      message: expect.stringMatching(
        /^devicectl device pasteboard \w+ took over 300 ms$/,
      ) as unknown,
    };
    await expect(asleep.readPasteboard(300)).rejects.toMatchObject(late);
    await expect(asleep.writePasteboard('typed', 300)).rejects.toMatchObject(late);
  });

  it("fails in devicectl's own words, with no command line", async () => {
    const locked = devicectl('echo "ERROR: The device is locked." >&2; exit 1');
    const said = {
      code: 'INTERNAL',
      message: 'devicectl device pasteboard paste: ERROR: The device is locked.',
    };
    await expect(locked.readPasteboard()).rejects.toMatchObject(said);
    await expect(locked.writePasteboard('typed')).rejects.toMatchObject({
      code: 'INTERNAL',
      message: 'devicectl device pasteboard copy: ERROR: The device is locked.',
    });
  });
});
