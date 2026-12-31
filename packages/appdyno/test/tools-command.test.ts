import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toolsCommand } from '../src/setup.js';

describe("tools accept-license, a person's yes to Google's terms", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('is kept as the SDK Manager keeps one, and says what was accepted and where it is', async () => {
    const tools = mkdtempSync(join(tmpdir(), 'appdyno-terms-'));
    vi.stubEnv('APPDYNO_TOOLS_DIR', tools);
    const said: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((line) => void said.push(String(line)));
    expect(await toolsCommand(['accept-license'], (line) => said.push(line))).toBe(0);
    const kept = join(tools, 'android-sdk/licenses');
    expect(existsSync(join(kept, 'android-sdk-license'))).toBe(true);
    expect(said.join('')).toContain('https://developer.android.com/studio/terms');
    expect(said.join('')).toContain(`kept in ${kept}`);
  });

  it('takes no other word with it', async () => {
    const said: string[] = [];
    expect(await toolsCommand(['accept-license', 'adb'], (line) => said.push(line))).toBe(2);
    expect(said.join('')).toContain('usage: appdyno tools install');
  });
});
