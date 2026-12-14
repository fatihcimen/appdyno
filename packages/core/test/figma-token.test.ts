import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { asHost, onHost } from '@appdyno/testing/fake-host.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { figmaStatus } from '../src/design/figma-api.js';
import { figmaWays, type FigmaWays } from '../src/design/figma-given.js';
import { FIGMA_SERVICE, figmaDir, figmaToken } from '../src/design/figma-token.js';
import { fakeKeychain } from './figma-keychain.js';

// the fakes speak the Mac's `security`, where alone a token is kept
asHost('darwin');

/** A token no other test or person has: a search for it finds this test's alone. */
const TOKEN = `figd_${randomBytes(30).toString('base64url')}`;

let was: FigmaWays | undefined;
const use = (ways: FigmaWays) => {
  const before = figmaWays(ways);
  was ??= before;
};
beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-figma-token-')));
});
afterEach(() => {
  if (was) figmaWays(was);
  was = undefined;
  vi.unstubAllEnvs();
});

const refusal = async (work: Promise<unknown>) => {
  const e = await work.then(
    () => undefined,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(DeviceError);
  return e as DeviceError;
};

const note = () => join(figmaDir(), 'scopes.json');

describe('the saved Figma token', () => {
  it('is saved and read by security, on its standard input alone, under its own service', async () => {
    const keychain = fakeKeychain();
    use({ tool: keychain.tool });
    const store = figmaToken();
    expect(await store.has()).toBe(false);
    await store.save(TOKEN);
    expect(keychain.items.get('figma')).toBe(TOKEN);
    expect(await store.read()).toBe(TOKEN);
    expect(await store.forget()).toBe(true);
    expect(await store.forget()).toBe(false);
    const hex = Buffer.from(TOKEN).toString('hex');
    for (const c of keychain.calls) {
      expect(c.file).toBe('/usr/bin/security');
      expect(c.args.join(' ')).not.toContain(TOKEN);
      expect(c.args.join(' ')).not.toContain(hex);
      if (c.args[0] !== '-i') expect(c.args).toContain(FIGMA_SERVICE);
    }
    expect(keychain.calls.find((c) => c.args[0] === '-i')?.stdin).toContain(FIGMA_SERVICE);
  });

  it('refuses what is no token without saying it back', async () => {
    const keychain = fakeKeychain();
    use({ tool: keychain.tool });
    const word = `figd_${'x'.repeat(10)} and more`;
    const e = await refusal(figmaToken().save(word));
    expect(e.message).not.toContain('figd_');
    expect(keychain.calls).toEqual([]);
  });

  it('is kept on a Mac alone: elsewhere none is saved and a save is refused', () =>
    onHost('linux', async () => {
      const keychain = fakeKeychain(TOKEN);
      use({ tool: keychain.tool });
      expect(await figmaToken().has()).toBe(false);
      expect(await figmaToken().read()).toBeUndefined();
      expect((await refusal(figmaToken().save(TOKEN))).message).toMatch(
        /^a Figma token is kept in a Mac's login Keychain alone; this host is Linux/,
      );
      expect(keychain.calls).toEqual([]);
    }));
});

describe("the saved token's scopes", () => {
  it('are the ones a person said, of those appdyno knows, kept beside it with nothing of the token', async () => {
    use({ tool: fakeKeychain().tool });
    await figmaToken().save(TOKEN, ['file_metadata:read', 'file_comments:write', 'files:read']);
    expect(figmaToken().scopes()).toEqual(['file_metadata:read', 'file_comments:write']);
    const kept = readFileSync(note(), 'utf8');
    expect(kept).not.toContain(TOKEN);
    expect(kept).not.toContain(TOKEN.slice(5));
    expect(await figmaStatus()).toEqual({
      saved: true,
      scopes: ['file_metadata:read', 'file_comments:write'],
      cache: { frames: 0, bytes: 0 },
    });
  });

  it('are unknown after a save that names none, as the command line saves, and after a forget', async () => {
    use({ tool: fakeKeychain().tool });
    await figmaToken().save(TOKEN, ['file_comments:write']);
    await figmaToken().save(TOKEN);
    expect(existsSync(note())).toBe(false);
    expect((await figmaStatus()).scopes).toBeUndefined();
    await figmaToken().save(TOKEN, []);
    expect((await figmaStatus()).scopes).toEqual([]);
    await figmaToken().forget();
    expect(existsSync(note())).toBe(false);
    expect(await figmaStatus()).toEqual({ saved: false, cache: { frames: 0, bytes: 0 } });
  });

  it('are set beside the token saved with nothing of it read or written, and refused where none is', async () => {
    const keychain = fakeKeychain(TOKEN);
    use({ tool: keychain.tool });
    await figmaToken().setScopes(['file_comments:write', 'file_content:read', 'files:read']);
    expect(figmaToken().scopes()).toEqual(['file_content:read', 'file_comments:write']);
    // one look that it is there, by its attributes: never its secret, and no write
    expect(keychain.calls).toEqual([
      {
        file: '/usr/bin/security',
        args: ['find-generic-password', '-a', 'figma', '-s', FIGMA_SERVICE],
        stdin: undefined,
      },
    ]);
    expect(keychain.items.get('figma')).toBe(TOKEN);
    await figmaToken().setScopes([]);
    expect(figmaToken().scopes()).toEqual([]);
    use({ tool: fakeKeychain().tool });
    await figmaToken().forget();
    const e = await refusal(figmaToken().setScopes(['file_comments:write']));
    expect(e.message).toBe('no Figma token is saved: its scopes are kept only beside one');
    expect(existsSync(note())).toBe(false);
  });

  it('are none of a token no longer saved, and none of a note that is not whole', async () => {
    const keychain = fakeKeychain();
    use({ tool: keychain.tool });
    await figmaToken().save(TOKEN, ['file_comments:write']);
    // gone from the Keychain by a person's own hand, its note left behind
    keychain.items.clear();
    expect((await figmaStatus()).scopes).toBeUndefined();
    await figmaToken().save(TOKEN, ['file_comments:write']);
    writeFileSync(note(), '{"scopes":["file_comments:write"');
    expect(figmaToken().scopes()).toBeUndefined();
  });
});
