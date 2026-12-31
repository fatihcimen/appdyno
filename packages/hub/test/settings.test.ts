import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  figmaDir,
  figmaToken,
  figmaWays,
  stateDir,
  type FigmaTold,
  type FigmaWays,
  type SecretTool,
  type ViewerLink,
  type ViewerMessage,
  type ViewerOrder,
} from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asHost } from '@appdyno/testing/fake-host.js';
import { fakeSecretTool } from '@appdyno/testing/fake-secrets.js';
import { askFirstOn, DEFAULT_POLICY, noticesOn, otherAppsOn, ServerContext } from '@appdyno/ops';
import { hubArgs, runHub, windowArgs } from '../src/hub.js';
import { SETTINGS_SAY, settingsAsked, windowSettings } from '../src/settings.js';
import { UNDO_GONE } from '../src/window-undo.js';

// a token is kept in a Mac's login Keychain alone, whose commands the fake speaks
asHost('darwin');

const TOKEN = `figd_${randomBytes(30).toString('base64url')}`;

let was: FigmaWays;
let argv: string[];
/** Each call of the secret tool, by its arguments. */
let calls: string[][];
/** Figma, as a test answers for it: what it was asked. */
let asked: string[];
let answer: () => Promise<Response>;
beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-settings-')));
  argv = [];
  calls = [];
  const store = fakeSecretTool();
  const tool: SecretTool = (file, args, stdin) => {
    argv.push(...args);
    calls.push(args);
    return store(file, args, stdin);
  };
  asked = [];
  answer = () => Promise.reject(new Error('a test reaches no network'));
  const fetch = (url: string) => {
    asked.push(url);
    return answer();
  };
  was = figmaWays({ tool, fetch });
});
afterEach(() => {
  figmaWays(was);
  vi.unstubAllEnvs();
});

/** What the window is told of one ask. */
async function ask(m: Parameters<typeof settingsAsked>[0]) {
  const told: ViewerOrder[] = [];
  await settingsAsked(m, (t) => void told.push(t));
  expect(told).toHaveLength(1);
  return told[0] as Extract<ViewerOrder, { op: 'hub' }> & Record<string, unknown>;
}

describe("Settings' Figma token", () => {
  it('saves a token as `appdyno figma token` does, and tells the window that it is saved and nothing of it', async () => {
    expect((await ask({ op: 'hub', action: 'figma', do: 'status' })).figma).toEqual({
      saved: false,
      cache: { frames: 0, bytes: 0 },
    });
    const told = await ask({ op: 'hub', action: 'figma', do: 'save', token: `  ${TOKEN}\n` });
    expect(told.figma).toMatchObject({
      saved: true,
      answer: { to: 'save', ok: true, said: SETTINGS_SAY.saved },
    });
    // on the tool's standard input alone, never in its arguments, and never in what the window is told
    expect(argv.join(' ')).not.toContain(TOKEN);
    expect(JSON.stringify(told)).not.toContain(TOKEN);
    expect(JSON.stringify(told)).not.toContain(Buffer.from(TOKEN).toString('hex'));
  });

  it('refuses what is no token, and an empty field, in words of its own, and saves nothing', async () => {
    const short = await ask({ op: 'hub', action: 'figma', do: 'save', token: 'figd_short' });
    expect(short.figma).toMatchObject({ saved: false, answer: { to: 'save', ok: false } });
    expect(JSON.stringify(short)).not.toContain('figd_short');
    // a token pasted with more after it is refused whole, and nothing of it said back
    const more = await ask({ op: 'hub', action: 'figma', do: 'save', token: `${TOKEN} and more` });
    expect(more.figma).toMatchObject({ saved: false, answer: { to: 'save', ok: false } });
    expect(JSON.stringify(more)).not.toContain(TOKEN.slice(5, 25));
    const empty = await ask({ op: 'hub', action: 'figma', do: 'save', token: '  ' });
    expect(empty.figma).toMatchObject({
      saved: false,
      answer: { to: 'save', ok: false, said: SETTINGS_SAY.noneGiven },
    });
  });

  it('forgets the token at once, and puts it back with its scopes for a minute, never telling it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const scopes = ['file_content:read' as const];
      await ask({ op: 'hub', action: 'figma', do: 'save', token: TOKEN, scopes });
      const forget = async () =>
        (await ask({ op: 'hub', action: 'figma', do: 'forget' })).figma as FigmaTold;
      const gone = await forget();
      expect(gone).toMatchObject({
        saved: false,
        answer: { to: 'forget', ok: true, said: SETTINGS_SAY.forgotten },
      });
      expect(JSON.stringify(gone)).not.toContain(TOKEN);
      const undo = (id: number | undefined) =>
        ask({ op: 'hub', action: 'figma', do: 'undo', ...(id !== undefined && { id }) });
      expect((await undo(gone.answer?.undo)).figma).toMatchObject({
        saved: true,
        scopes,
        answer: { to: 'undo', ok: true, said: SETTINGS_SAY.saved },
      });
      expect(await figmaToken().read()).toBe(TOKEN);
      const again = await forget();
      vi.advanceTimersByTime(60_000);
      expect((await undo(again.answer?.undo)).figma).toMatchObject({
        saved: false,
        answer: { to: 'undo', ok: false, said: UNDO_GONE },
      });
      // with none saved there is nothing to put back
      expect((await forget()).answer).toEqual({
        to: 'forget',
        ok: true,
        said: SETTINGS_SAY.noneSaved,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the scopes ticked as it was saved, sets them again alone, and forgets them with it', async () => {
    const saved = await ask({
      op: 'hub',
      action: 'figma',
      do: 'save',
      token: TOKEN,
      scopes: ['file_content:read', 'file_metadata:read'],
    });
    expect(saved.figma).toMatchObject({ scopes: ['file_content:read', 'file_metadata:read'] });
    calls = [];
    const more = await ask({
      op: 'hub',
      action: 'figma',
      do: 'scopes',
      scopes: ['file_content:read', 'file_metadata:read', 'file_comments:write'],
    });
    expect(more.figma).toMatchObject({
      saved: true,
      scopes: ['file_content:read', 'file_metadata:read', 'file_comments:write'],
      answer: { to: 'scopes', ok: true },
    });
    expect(JSON.stringify(more)).not.toContain(TOKEN);
    // the token looked for, and neither read, written again nor deleted: the item is as it was
    expect(calls.length).toBeGreaterThan(0);
    expect(
      calls.filter(
        (args) => args.includes('-w') || args[0] === '-i' || args[0]?.startsWith('delete'),
      ),
    ).toEqual([]);
    expect(await figmaToken().read()).toBe(TOKEN);
    const gone = await ask({ op: 'hub', action: 'figma', do: 'forget' });
    expect(gone.figma).not.toHaveProperty('scopes');
    expect(
      (await ask({ op: 'hub', action: 'figma', do: 'scopes', scopes: [] })).figma,
    ).toMatchObject({
      saved: false,
      answer: {
        to: 'scopes',
        ok: false,
        said: expect.stringMatching(/^no Figma token is saved/) as unknown,
      },
    });
  });

  it('forgets the token saved, says when there was none, and clears the frames kept', async () => {
    await ask({ op: 'hub', action: 'figma', do: 'save', token: TOKEN });
    expect((await ask({ op: 'hub', action: 'figma', do: 'forget' })).figma).toMatchObject({
      saved: false,
      answer: { ok: true, said: SETTINGS_SAY.forgotten },
    });
    expect((await ask({ op: 'hub', action: 'figma', do: 'forget' })).figma).toMatchObject({
      answer: { ok: true, said: SETTINGS_SAY.noneSaved },
    });
    const frame = join(figmaDir(), 'frames', 'KEY', '1_2', '5');
    mkdirSync(frame, { recursive: true });
    writeFileSync(join(frame, 'nodes.json'), '{"nodes":{}}');
    expect((await ask({ op: 'hub', action: 'figma', do: 'status' })).figma).toMatchObject({
      cache: { frames: 1, bytes: 12 },
    });
    expect((await ask({ op: 'hub', action: 'figma', do: 'clear' })).figma).toMatchObject({
      cache: { frames: 0, bytes: 0 },
      answer: { to: 'clear', ok: true, said: SETTINGS_SAY.cleared },
    });
  });

  it("tries the token on a link's file, and says what Figma answered, Figma's last answer with it", async () => {
    await ask({ op: 'hub', action: 'figma', do: 'save', token: TOKEN });
    answer = () => Promise.resolve(Response.json({ file: { name: 'Shop', version: '7' } }));
    const link = 'https://www.figma.com/design/AbCdEf1234567890/Shop?node-id=1-2';
    const read = await ask({ op: 'hub', action: 'figma', do: 'test', link });
    expect(read.figma).toMatchObject({
      saved: true,
      last: { status: 200 },
      answer: { to: 'test', ok: true, said: 'Figma read the details of “Shop”' },
    });
    expect(asked).toEqual(['https://api.figma.com/v1/files/AbCdEf1234567890/meta']);
    answer = () => Promise.resolve(Response.json({ err: 'Token expired' }, { status: 403 }));
    expect((await ask({ op: 'hub', action: 'figma', do: 'test', link })).figma).toMatchObject({
      last: { status: 403 },
      answer: {
        to: 'test',
        ok: false,
        said: expect.stringMatching(/: it has expired$/) as unknown,
      },
    });
  });

  it("says Figma's last answer as `appdyno figma status` does", async () => {
    mkdirSync(figmaDir(), { recursive: true });
    const last = {
      at: 1,
      status: 403,
      said: 'Figma refused the saved token (403): it has expired',
    };
    writeFileSync(join(figmaDir(), 'last.json'), JSON.stringify(last));
    expect((await ask({ op: 'hub', action: 'figma', do: 'status' })).figma).toMatchObject({ last });
  });
});

describe("Settings' switch for notices", () => {
  it('is read with no word, set with one, and said as it stands after each', async () => {
    expect(await ask({ op: 'hub', action: 'notices' })).toEqual({ op: 'hub', notices: true });
    expect(await ask({ op: 'hub', action: 'notices', on: false })).toEqual({
      op: 'hub',
      notices: false,
    });
    expect(noticesOn()).toBe(false);
    expect(await ask({ op: 'hub', action: 'notices', on: true })).toEqual({
      op: 'hub',
      notices: true,
    });
  });

  it('is one of two: the use of other apps is on until a person turns it off, for every server on this Mac', async () => {
    expect(await ask({ op: 'hub', action: 'otherApps' })).toEqual({ op: 'hub', otherApps: true });
    expect(await ask({ op: 'hub', action: 'otherApps', on: false })).toEqual({
      op: 'hub',
      otherApps: false,
    });
    expect([otherAppsOn(), noticesOn()]).toEqual([false, true]);
    expect(hubArgs({ focus: false })).toContain('--other-apps-off');
    await ask({ op: 'hub', action: 'otherApps', on: true });
    expect([otherAppsOn(), hubArgs({ focus: false })]).toEqual([true, ['--hub']]);
  });

  it('is one of three: an agent asks first only once a person turns that on, for every server on this Mac', async () => {
    expect(await ask({ op: 'hub', action: 'askFirst' })).toEqual({ op: 'hub', askFirst: false });
    expect(await ask({ op: 'hub', action: 'askFirst', on: true })).toEqual({
      op: 'hub',
      askFirst: true,
    });
    expect([askFirstOn(), otherAppsOn(), noticesOn()]).toEqual([true, true, true]);
    expect(hubArgs({ focus: false })).toContain('--ask-first-on');
    await ask({ op: 'hub', action: 'askFirst', on: false });
    expect([askFirstOn(), hubArgs({ focus: false })]).toEqual([false, ['--hub']]);
  });

  it('asks where what a person chose of that cannot be read, until they choose again', async () => {
    const file = join(stateDir(), 'ask-first.json');
    for (const broken of ['', '{"on":', '{"on":"yes"}']) {
      writeFileSync(file, broken);
      expect(askFirstOn(), broken).toBe(true);
    }
    await ask({ op: 'hub', action: 'askFirst', on: false });
    expect(askFirstOn()).toBe(false);
    rmSync(file);
    expect(askFirstOn()).toBe(false);
  });

  it('is what its window starts with, beside the tile the Dock shows and its welcome', () => {
    const args = windowArgs({ focus: true });
    expect(args.slice(0, 2)).toEqual(['--hub', '--focus']);
    for (const name of ['--tile', '--welcome']) {
      const file = args[args.indexOf(name) + 1];
      expect(args).toContain(name);
      expect(existsSync(String(file)), `${name} ${String(file)}`).toBe(true);
    }
  });

  it("is answered on the hub's window, as an ask of its Settings", async () => {
    let listener: (m: ViewerMessage) => void = () => undefined;
    let ended: (tail: string) => void = () => undefined;
    const told: Record<string, unknown>[] = [];
    const link: ViewerLink = {
      send: (m) => told.push(m),
      onMessage: (l) => (listener = l),
      onExit: (l) => (ended = l),
      kill: () => ended(''),
    };
    const done = runHub(new ServerContext(DEFAULT_POLICY, []), {
      focus: false,
      log: () => undefined,
      viewer: () => link,
    });
    // its first list says the window is heard
    await vi.waitFor(() => expect(told.length).toBeGreaterThan(0));
    listener({ op: 'hub', action: 'figma', do: 'save', token: TOKEN });
    await vi.waitFor(() =>
      expect(told.find((m) => 'figma' in m)).toMatchObject({ figma: { saved: true } }),
    );
    expect(JSON.stringify(told)).not.toContain(TOKEN);
    listener({ op: 'closed' });
    ended('');
    expect(await done).toBe(0);
  });

  it("is answered on a device's own window, to that window, and leaves the hub's other asks to its parts", async () => {
    const told: ViewerOrder[] = [];
    const part = windowSettings(() => ({ tell: (m) => void told.push(m) }));
    expect(part.onWindow({ op: 'hub', action: 'notices', on: false })).toBe(true);
    expect(part.onWindow({ op: 'hub', action: 'figma', do: 'status' })).toBe(true);
    expect(part.onWindow({ op: 'hub', action: 'stop', id: 'x' })).toBe(false);
    expect(part.onWindow({ op: 'control', name: 'screenshot' })).toBe(false);
    await vi.waitFor(() => expect(told).toHaveLength(2));
    expect(told).toEqual([
      { op: 'hub', notices: false },
      { op: 'hub', figma: { saved: false, cache: { frames: 0, bytes: 0 } } },
    ]);
    // a keychain that fails as it is read is said, and no promise is left to reject
    figmaWays({
      tool: () => Promise.reject(Object.assign(new Error('the keychain is locked'), { code: 36 })),
    });
    expect(part.onWindow({ op: 'hub', action: 'figma', do: 'status' })).toBe(true);
    await vi.waitFor(() => expect(told).toHaveLength(3));
    expect(told[2]).toMatchObject({ op: 'note' });
  });
});
