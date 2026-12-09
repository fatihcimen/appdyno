import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { figmaWays, readFigmaFrame, type FigmaWays, type SecretTool } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asHost, onHost } from '@appdyno/testing/fake-host.js';
import { figmaCommand } from '../src/figma-command.js';
import { helpFor, line } from '../src/usage.js';

// the store's fakes speak the Mac's commands, where alone a token is kept
asHost('darwin');

const TOKEN = `figd_${randomBytes(30).toString('base64url')}`;
const NO_ARGUMENT =
  'A token is never a flag or an argument, which other programs can read: type it when asked, or pipe it in.';

/** The Mac's `security`, in memory: what it was given, and the items it holds. */
function fakeKeychain() {
  const items = new Map<string, string>();
  const argv: string[] = [];
  const tool: SecretTool = (_file, args, stdin) => {
    argv.push(...args);
    const words = args[0] === '-i' ? (stdin ?? '').trim().split(' ') : args;
    const id = words[words.indexOf('-a') + 1] ?? '';
    if (args[0] === '-i') items.set(id, Buffer.from(words.at(-1) ?? '', 'hex').toString('utf8'));
    else if (!items.has(id)) return Promise.reject(Object.assign(new Error('none'), { code: 44 }));
    else if (args[0] === 'delete-generic-password') items.delete(id);
    return Promise.resolve(args.includes('-w') ? `${items.get(id) ?? ''}\n` : '');
  };
  return { items, argv, tool };
}

/** A person at a terminal who types `typed` unseen, or with none a pipe that holds `piped`. */
const person = ({ typed, piped }: { typed?: string; piped?: string }) => {
  const said: string[] = [];
  return {
    said,
    use: {
      ...(typed !== undefined && { ask: vi.fn(() => Promise.resolve(typed)) }),
      line: vi.fn(() => Promise.resolve(piped ?? '')),
      say: (l: string) => void said.push(l),
    },
  };
};

/** Figma's API, answering one frame of version 5 and its picture. */
const figma = (link: string) => {
  const url = new URL(link);
  const frame = {
    document: {
      id: '1:2',
      name: 'Login',
      type: 'FRAME',
      absoluteBoundingBox: { x: 0, y: 0, width: 393, height: 852 },
    },
  };
  const answer =
    url.hostname !== 'api.figma.com'
      ? new Response(new Uint8Array(600))
      : new Response(
          JSON.stringify(
            url.pathname.endsWith('/meta')
              ? { file: { version: '5' } }
              : url.pathname.endsWith('/nodes')
                ? { nodes: { '1:2': frame } }
                : { images: { '1:2': 'https://figma-alpha-api.s3.amazonaws.com/p' } },
          ),
        );
  return Promise.resolve(answer);
};

let keychain: ReturnType<typeof fakeKeychain>;
let was: FigmaWays;
beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-figma-cli-')));
  keychain = fakeKeychain();
  was = figmaWays({ tool: keychain.tool, fetch: figma });
});
afterEach(() => {
  figmaWays(was);
  vi.unstubAllEnvs();
});

describe('appdyno figma', () => {
  it('saves a token piped in, or typed unseen at a terminal, and says only Saved', async () => {
    const piped = person({ piped: `${TOKEN}\n` });
    expect(await figmaCommand(['token'], piped.use)).toBe(0);
    expect(piped.said).toEqual(['Saved']);
    expect(keychain.items.get('figma')).toBe(TOKEN);
    const typed = person({ typed: TOKEN });
    expect(await figmaCommand(['token'], typed.use)).toBe(0);
    expect(typed.use.ask).toHaveBeenCalledWith('Figma token: ');
    expect(typed.said).toEqual(['Saved']);
    expect(keychain.argv.join(' ')).not.toContain(TOKEN);
  });

  it('refuses a token as an argument or a flag, and one not given, without saying it back', async () => {
    for (const args of [
      ['token', TOKEN],
      ['token', `--token=${TOKEN}`],
      ['token', '--forget', TOKEN],
    ]) {
      const { use, said } = person({ piped: TOKEN });
      expect(await figmaCommand(args, use)).toBe(2);
      expect(said).toEqual([NO_ARGUMENT]);
    }
    const none = person({ piped: '' });
    expect(await figmaCommand(['token'], none.use)).toBe(1);
    expect(none.said).toEqual(['No token was given: none is saved.']);
    const bad = person({ piped: 'figd_short' });
    expect(await figmaCommand(['token'], bad.use)).toBe(1);
    expect(bad.said.join()).not.toContain('figd_short');
    expect(keychain.argv).toEqual([]);
  });

  it('forgets the token, and says whether there was one', async () => {
    await figmaCommand(['token'], person({ piped: TOKEN }).use);
    const first = person({});
    expect(await figmaCommand(['token', '--forget'], first.use)).toBe(0);
    const second = person({});
    await figmaCommand(['token', '--forget'], second.use);
    expect([first.said, second.said]).toEqual([['Forgotten'], ['No token was saved']]);
    expect(keychain.items.size).toBe(0);
  });

  it("says whether one is saved, Figma's last answer and the cache's size, never the token", async () => {
    const before = person({});
    expect(await figmaCommand(['status'], before.use)).toBe(0);
    expect(before.said).toEqual([
      'token: none saved; appdyno figma token saves one from standard input',
      'last answer: none yet',
      'cache: 0 frames, 0 kB',
    ]);
    await figmaCommand(['token'], person({ piped: TOKEN }).use);
    await readFigmaFrame({ fileKey: 'AbCdEf1234567890', nodeId: '1:2' });
    const after = person({});
    await figmaCommand(['status'], after.use);
    expect(after.said).toEqual([
      'token: saved in the login Keychain',
      expect.stringMatching(
        /^last answer: 200 at \d{4}-\d\d-\d\d \d\d:\d\d UTC: frame 1:2 of version 5, read$/,
      ),
      'cache: 1 frame, 1 kB',
    ]);
    expect(after.said.join('\n')).not.toContain(TOKEN.slice(5));
  });

  it('deletes the frames kept with forget --cache, and asks for --cache', async () => {
    await figmaCommand(['token'], person({ piped: TOKEN }).use);
    await readFigmaFrame({ fileKey: 'AbCdEf1234567890', nodeId: '1:2' });
    const bare = person({});
    expect(await figmaCommand(['forget'], bare.use)).toBe(2);
    expect(bare.said).toEqual(['usage: appdyno figma forget --cache']);
    const forget = person({});
    expect(await figmaCommand(['forget', '--cache'], forget.use)).toBe(0);
    expect(forget.said).toEqual(['Deleted 1 frame kept from Figma, 1 kB']);
    const status = person({});
    await figmaCommand(['status'], status.use);
    expect(status.said[2]).toBe('cache: 0 frames, 0 kB');
    // the token is the Keychain's still
    expect(keychain.items.get('figma')).toBe(TOKEN);
  });

  it('lists its commands for a word it does not take, and for --help', async () => {
    const { use, said } = person({});
    expect(await figmaCommand(['login'], use)).toBe(2);
    expect(said).toEqual([
      [
        'usage: appdyno figma token [--forget]',
        '       appdyno figma status',
        '       appdyno figma forget --cache',
      ].join('\n'),
    ]);
    expect(line('figma forget')).toBe('figma forget --cache');
    expect(helpFor('figma', ['token', '--help'])).toMatch(
      /^usage: appdyno figma token \[--forget\]\n {7}a Figma personal access token, for check_screen design/,
    );
  });

  it('refuses a save off a Mac, where the Keychain is not, in words that say so', () =>
    onHost('linux', async () => {
      const { use, said } = person({ piped: TOKEN });
      expect(await figmaCommand(['token'], use)).toBe(1);
      expect(said).toEqual([
        "a Figma token is kept in a Mac's login Keychain alone; this host is Linux",
      ]);
      expect(keychain.argv).toEqual([]);
    }));
});
