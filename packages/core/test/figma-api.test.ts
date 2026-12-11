import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { asHost, onHost } from '@appdyno/testing/fake-host.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  figmaDir,
  figmaPicture,
  forgetFigmaFrames,
  keptFigmaFrames,
  lastFigmaAnswer,
  readFigmaFrame,
  waitWords,
} from '../src/design/figma-api.js';
import { figmaWays, type FigmaWays } from '../src/design/figma-given.js';
import { FIGMA_SERVICE, figmaToken } from '../src/design/figma-token.js';
import type { SecretTool } from '../src/passcode-store.js';

// the fakes speak the Mac's `security`, where alone a token is kept
asHost('darwin');

/** A token no other test or person has: a search for it finds this test's alone. */
const TOKEN = `figd_${randomBytes(30).toString('base64url')}`;
const KEY = 'AbCdEf1234567890';
const AT = {
  fileKey: KEY,
  nodeId: '1:2',
  url: `https://www.figma.com/design/${KEY}/App?node-id=1-2`,
};
const PNG_URL = 'https://figma-alpha-api.s3.us-west-2.amazonaws.com/images/frame-1-2';

type Call = { file: string; args: string[]; stdin: string | undefined };

/** The Mac's keychain tool, in memory, holding `saved` where given: nothing of a real keychain. */
function fakeKeychain(saved?: string) {
  const items = new Map<string, string>(saved === undefined ? [] : [['figma', saved]]);
  const calls: Call[] = [];
  const tool: SecretTool = (file, args, stdin) => {
    calls.push({ file, args, stdin });
    const account = (words: string[]) => words[words.indexOf('-a') + 1] ?? '';
    if (args[0] === '-i') {
      const words = (stdin ?? '').trim().split(' ');
      items.set(account(words), Buffer.from(words.at(-1) ?? '', 'hex').toString('utf8'));
      return Promise.resolve('');
    }
    const had = items.get(account(args));
    if (had === undefined)
      return Promise.reject(Object.assign(new Error('not found'), { code: 44 }));
    if (args[0] === 'delete-generic-password') items.delete(account(args));
    return Promise.resolve(args.includes('-w') ? `${had}\n` : 'attributes');
  };
  return { tool, items, calls };
}

const json = (value: unknown, init: { status?: number; headers?: Record<string, string> } = {}) =>
  new Response(JSON.stringify(value), {
    ...init,
    headers: { 'content-type': 'application/json', ...init.headers },
  });

/** A frame of one title, as Figma's nodes answer gives it. */
const NODES = {
  name: 'App',
  nodes: {
    '1:2': {
      document: {
        id: '1:2',
        name: 'Login',
        type: 'FRAME',
        absoluteBoundingBox: { x: 0, y: 0, width: 393, height: 852 },
        children: [
          {
            id: '1:3',
            name: 'Title',
            type: 'TEXT',
            characters: 'Welcome',
            absoluteBoundingBox: { x: 24, y: 100, width: 200, height: 34 },
          },
        ],
      },
      styles: {},
    },
  },
};

type Kind = 'meta' | 'nodes' | 'images' | 'png';
type Seen = { kind: Kind; url: URL; token: string | null; redirect: RequestInit['redirect'] };

/** Figma's API as a test answers it, each call kept: an answer of its own by kind, else one that reads the frame. */
function fakeFigma(answers: Partial<Record<Kind, () => Response>> = {}, version = { now: '101' }) {
  const seen: Seen[] = [];
  const fallback: Record<Kind, () => Response> = {
    meta: () => json({ file: { name: 'App', version: version.now } }),
    nodes: () => json(NODES),
    images: () => json({ err: null, images: { '1:2': PNG_URL } }),
    png: () => new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47])),
  };
  const fetch = (link: string, init: RequestInit) => {
    const url = new URL(link);
    const kind: Kind =
      url.hostname !== 'api.figma.com'
        ? 'png'
        : url.pathname.endsWith('/meta')
          ? 'meta'
          : url.pathname.endsWith('/nodes')
            ? 'nodes'
            : 'images';
    seen.push({
      kind,
      url,
      token: new Headers(init.headers).get('x-figma-token'),
      redirect: init.redirect,
    });
    return Promise.resolve((answers[kind] ?? fallback[kind])());
  };
  return { fetch, seen, kinds: () => seen.map((s) => s.kind), version };
}

let waits: number[];
/** The ways before this test's, put back after it. */
let was: FigmaWays | undefined;
const use = (ways: FigmaWays) => {
  const before = figmaWays({
    wait: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
    ...ways,
  });
  was ??= before;
};
beforeEach(() => {
  waits = [];
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-figma-')));
});
afterEach(() => {
  if (was) figmaWays(was);
  was = undefined;
  vi.unstubAllEnvs();
});

/** The refusal a read ends in. */
const refusal = async (read: Promise<unknown>) => {
  const e = await read.then(
    () => undefined,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(DeviceError);
  return e as DeviceError;
};

/** Every file the state folder holds, with its bytes as text. */
const kept = (dir = figmaDir()): string[] =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((f) => {
        const p = join(dir, f);
        return statSync(p).isDirectory() ? kept(p) : [readFileSync(p, 'latin1')];
      })
    : [];

describe('a Figma frame read by its link', () => {
  it('asks the meta, then the nodes, and the picture apart, with the token sent to Figma alone', async () => {
    const figma = fakeFigma();
    use({ tool: fakeKeychain(TOKEN).tool, fetch: figma.fetch });
    const read = await readFigmaFrame(AT);
    expect(figma.kinds()).toEqual(['meta', 'nodes']);
    expect(read.picture).toBeUndefined();
    const drawn = await figmaPicture(AT, read.version, 3);
    expect(figma.kinds()).toEqual(['meta', 'nodes', 'images', 'png']);
    const [meta, nodes, images, png] = figma.seen;
    expect(meta?.url.href).toBe(`https://api.figma.com/v1/files/${KEY}/meta`);
    expect(nodes?.url.pathname).toBe(`/v1/files/${KEY}/nodes`);
    expect(nodes?.url.searchParams.get('ids')).toBe('1:2');
    expect(Object.fromEntries(images?.url.searchParams ?? [])).toEqual({
      ids: '1:2',
      scale: '3',
      format: 'png',
    });
    expect(png?.url.href).toBe(PNG_URL);
    // the token in the header of a call to Figma's API, which follows no redirect; none to the picture's host
    for (const s of figma.seen)
      expect([s.kind, s.token, s.redirect]).toEqual(
        s.url.origin === 'https://api.figma.com'
          ? [s.kind, TOKEN, 'error']
          : [s.kind, null, undefined],
      );
    expect(read).toMatchObject({ version: '101', cached: false });
    expect(read.frame.frame).toMatchObject({ name: 'Login', width: 393, url: AT.url });
    expect(read.frame.nodes).toMatchObject([{ id: '1:3', text: 'Welcome', x: 24, y: 100 }]);
    expect(drawn.subarray(1, 4).toString()).toBe('PNG');
    expect(lastFigmaAnswer()).toMatchObject({
      status: 200,
      said: 'picture of frame 1:2 of version 101, drawn',
    });
  });

  it('draws the picture at 4 times at most', async () => {
    const figma = fakeFigma();
    use({ tool: fakeKeychain(TOKEN).tool, fetch: figma.fetch });
    await figmaPicture(AT, '101', 9);
    expect(figma.seen.find((s) => s.kind === 'images')?.url.searchParams.get('scale')).toBe('4');
  });

  it('reads a version kept before by the meta alone, with no Tier 1 call, its picture kept beside it once drawn', async () => {
    const figma = fakeFigma();
    use({ tool: fakeKeychain(TOKEN).tool, fetch: figma.fetch });
    await readFigmaFrame(AT);
    await figmaPicture(AT, '101', 2);
    figma.seen.length = 0;
    const again = await readFigmaFrame(AT);
    expect(figma.kinds()).toEqual(['meta']);
    expect(again).toMatchObject({ version: '101', cached: true });
    expect(again.frame.nodes).toMatchObject([{ id: '1:3', text: 'Welcome' }]);
    expect(again.picture && readFileSync(again.picture).subarray(1, 4).toString()).toBe('PNG');
    expect(keptFigmaFrames()).toMatchObject({ frames: 1 });
  });

  it("asks a kept frame's picture of the images call alone, and says a refusal of it in that refusal's words", async () => {
    const limited = () =>
      json(
        { status: 429, err: 'Rate limit exceeded' },
        { status: 429, headers: { 'Retry-After': '600' } },
      );
    const figma = fakeFigma({ images: limited });
    use({ tool: fakeKeychain(TOKEN).tool, fetch: figma.fetch });
    await readFigmaFrame(AT);
    figma.seen.length = 0;
    const e = await refusal(figmaPicture(AT, '101', 2));
    expect([e.code, e.message]).toEqual([
      'OFFLINE',
      "Figma limits this token's reads: try again in 10 minutes",
    ]);
    // never the nodes again, nor the meta: the version is the read's
    expect(figma.kinds()).toEqual(['images']);
    expect(lastFigmaAnswer()?.status).toBe(429);
    expect(await readFigmaFrame(AT)).toMatchObject({ cached: true });
    expect((await readFigmaFrame(AT)).picture).toBeUndefined();
    // a token refused, a picture Figma drew none of, and one that could not be fetched
    const refusedBy = async (answers: Parameters<typeof fakeFigma>[0]) => {
      use({ tool: fakeKeychain(TOKEN).tool, fetch: fakeFigma(answers).fetch });
      const x = await refusal(figmaPicture(AT, '101', 2));
      return [x.code, x.message];
    };
    expect(
      await refusedBy({
        images: () => json({ status: 403, err: 'Invalid token' }, { status: 403 }),
      }),
    ).toEqual([
      'PERMISSION_REQUIRED',
      'Figma refused the saved token (403, "Invalid token"): it is expired, revoked, lacks a scope, or its account cannot open this file',
    ]);
    expect(
      await refusedBy({ images: () => json({ err: 'Render timeout', images: { '1:2': null } }) }),
    ).toEqual(['NOT_FOUND', 'Figma drew no picture of node 1:2, "Render timeout"']);
    const reset = () => {
      throw new Error(`reset ${TOKEN}`);
    };
    expect(await refusedBy({ png: reset })).toEqual(['OFFLINE', 'Figma could not be reached']);
    expect(await refusedBy({ png: () => new Response('gone', { status: 403 }) })).toEqual([
      'OFFLINE',
      "Figma's picture could not be fetched (403)",
    ]);
  });

  it('reads it again where the version changed, and keeps the newest alone', async () => {
    const figma = fakeFigma();
    use({ tool: fakeKeychain(TOKEN).tool, fetch: figma.fetch });
    await readFigmaFrame(AT);
    figma.version.now = '102';
    figma.seen.length = 0;
    expect(await readFigmaFrame(AT)).toMatchObject({ version: '102', cached: false });
    expect(figma.kinds()).toEqual(['meta', 'nodes']);
    const node = join(figmaDir(), 'frames', KEY, '1_2');
    expect(readdirSync(node)).toEqual(['102']);
    expect(forgetFigmaFrames()).toMatchObject({ frames: 1 });
    expect(keptFigmaFrames()).toEqual({ frames: 0, bytes: 0 });
  });

  it('refuses with no token saved, and calls nothing', async () => {
    const figma = fakeFigma();
    use({ tool: fakeKeychain().tool, fetch: figma.fetch });
    const e = await refusal(readFigmaFrame(AT));
    expect([e.code, e.message]).toEqual(['INVALID_ARGUMENT', 'no Figma token is saved']);
    expect(e.hint).toMatch(/^save one with appdyno figma token/);
    expect(figma.seen).toEqual([]);
  });

  it('refuses where Figma refuses the token, says which and how to make one, and tries nothing again', async () => {
    for (const [status, err, which] of [
      [403, 'Token expired', 'it has expired'],
      [403, 'Invalid token', 'it is expired, revoked, lacks a scope, or its account cannot open'],
      [401, undefined, 'it is expired, revoked or no token'],
    ] as const) {
      const figma = fakeFigma({ meta: () => json({ status, ...(err && { err }) }, { status }) });
      use({ tool: fakeKeychain(TOKEN).tool, fetch: figma.fetch });
      const e = await refusal(readFigmaFrame(AT));
      expect(e.code).toBe('PERMISSION_REQUIRED');
      expect(e.message).toContain(`Figma refused the saved token (${status}`);
      expect(e.message).toContain(which);
      expect(e.hint).toBe(
        'make a new one in Figma › Settings › Security, a personal access token with file_content:read and file_metadata:read; tokens last at most 90 days; save it with appdyno figma token',
      );
      expect(figma.kinds()).toEqual(['meta']);
      expect(lastFigmaAnswer()?.status).toBe(status);
    }
  });

  it('says the wait of a 429 in words, and on a low seat that a file has no such limit, and tries it not again', async () => {
    const figma = fakeFigma({
      nodes: () =>
        json(
          { status: 429, err: 'Rate limit exceeded' },
          { status: 429, headers: { 'Retry-After': '345600', 'X-Figma-Rate-Limit-Type': 'low' } },
        ),
    });
    use({ tool: fakeKeychain(TOKEN).tool, fetch: figma.fetch });
    const e = await refusal(readFigmaFrame(AT));
    expect(e.message).toBe(
      "Figma limits this token's reads: try again in 4 days. This seat allows only a few file reads a month; a file has no such limit, an export or an agent's own Figma tool",
    );
    expect(figma.kinds()).toEqual(['meta', 'nodes']);
    expect(waits).toEqual([]);
    expect(keptFigmaFrames().frames).toBe(0);
  });

  it('waits a 429 under 10 s once, and calls once more', async () => {
    let busy = 2;
    const limited = () =>
      busy-- > 0
        ? json({ status: 429 }, { status: 429, headers: { 'Retry-After': '3' } })
        : json({ file: { version: '7' } });
    const figma = fakeFigma({ meta: limited });
    use({ tool: fakeKeychain(TOKEN).tool, fetch: figma.fetch });
    // twice in a row: one wait, one more call, and the second refusal is said
    const e = await refusal(readFigmaFrame(AT));
    expect(e.message).toBe("Figma limits this token's reads: try again in 3 seconds");
    expect([figma.kinds(), waits]).toEqual([['meta', 'meta'], [3_000]]);
    // once: waited, and read
    busy = 1;
    figma.seen.length = 0;
    expect(await readFigmaFrame(AT)).toMatchObject({ version: '7' });
    expect(figma.kinds()).toEqual(['meta', 'meta', 'nodes']);
  });

  it('says an unreachable Figma, an answer cut off or with no version, and a node gone, in words of its own', async () => {
    const cut = () => Promise.reject(new Error(`connect failed with header ${TOKEN}`));
    use({ tool: fakeKeychain(TOKEN).tool, fetch: cut });
    const e = await refusal(readFigmaFrame(AT));
    expect([e.code, e.message]).toEqual(['OFFLINE', 'Figma could not be reached']);
    expect(lastFigmaAnswer()).toMatchObject({ status: 0 });
    use({ tool: fakeKeychain(TOKEN).tool, fetch: fakeFigma({ meta: () => json({}) }).fetch });
    expect((await refusal(readFigmaFrame(AT))).message).toBe(
      "Figma's answer of the file gave no version",
    );
    // an answer cut off as it is read
    const cutOff = () =>
      new Response(
        new ReadableStream({
          start: (c) => {
            c.error(new Error(`reset ${TOKEN}`));
          },
        }),
      );
    use({ tool: fakeKeychain(TOKEN).tool, fetch: fakeFigma({ nodes: cutOff }).fetch });
    expect((await refusal(readFigmaFrame(AT))).message).toBe('Figma could not be reached');
    // a node the file does not hold
    const none = () => json({ nodes: { '1:2': null } });
    use({ tool: fakeKeychain(TOKEN).tool, fetch: fakeFigma({ nodes: none }).fetch });
    const gone = await refusal(readFigmaFrame(AT));
    expect([gone.code, gone.message]).toEqual(['NOT_FOUND', 'the file has no node 1:2']);
  });

  it('refuses what is no file key or node id before any call', async () => {
    const figma = fakeFigma();
    use({ tool: fakeKeychain(TOKEN).tool, fetch: figma.fetch });
    for (const at of [
      { fileKey: '../etc', nodeId: '1:2' },
      { fileKey: KEY, nodeId: '1:2/../../x' },
    ])
      expect((await refusal(readFigmaFrame(at))).code).toBe('INVALID_ARGUMENT');
    expect(figma.seen).toEqual([]);
  });

  it('reaches no Figma in a test that gives no fetch of its own: the run refuses it', async () => {
    use({ tool: fakeKeychain(TOKEN).tool });
    expect((await refusal(readFigmaFrame(AT))).message).toBe('Figma could not be reached');
    for (const link of [
      `https://api.figma.com/v1/files/${KEY}/meta`,
      PNG_URL,
      'https://www.figma.com/',
    ])
      await expect(globalThis.fetch(link)).rejects.toThrow('a test reaches no Figma');
  });

  it('says the token in no answer, error, log line or file, whatever Figma says back', async () => {
    const logged: unknown[] = [];
    for (const out of ['log', 'error', 'warn', 'info', 'debug'] as const)
      vi.spyOn(console, out).mockImplementation((...a: unknown[]) => void logged.push(...a));
    const write = vi.spyOn(process.stderr, 'write').mockImplementation((s) => {
      logged.push(s);
      return true;
    });
    const said: unknown[] = [];
    const echo = (status: number) => () =>
      json({ status, err: `bad token ${TOKEN}` }, { status, headers: { 'Retry-After': '1' } });
    const drawnEcho = () => json({ err: `bad token ${TOKEN}`, images: { '1:2': null } });
    for (const answers of [
      {},
      { meta: echo(403) },
      { meta: echo(401) },
      { nodes: echo(429) },
      { meta: echo(404) },
      { images: echo(403) },
      { images: echo(429) },
      { images: echo(500) },
      { images: drawnEcho },
    ]) {
      use({ tool: fakeKeychain(TOKEN).tool, fetch: fakeFigma(answers).fetch });
      for (const read of [() => readFigmaFrame(AT), () => figmaPicture(AT, '101', 2)]) {
        const e = await read().then(
          (r) => r,
          (x: unknown) => x,
        );
        said.push(e instanceof DeviceError ? [e.message, e.hint] : JSON.stringify(e));
        said.push(JSON.stringify(lastFigmaAnswer()));
      }
    }
    write.mockRestore();
    vi.restoreAllMocks();
    const all = JSON.stringify([said, logged, kept()]);
    expect(all).toContain('bad token •••');
    expect(all).not.toContain(TOKEN);
    expect(all).not.toContain(TOKEN.slice(5));
  });
});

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

it('says a wait in words, rounded up', () => {
  expect([1, 9.2, 60, 90, 3_600, 5_400, 86_400, 345_600].map(waitWords)).toEqual([
    '1 second',
    '10 seconds',
    '1 minute',
    '2 minutes',
    '1 hour',
    '2 hours',
    '1 day',
    '4 days',
  ]);
});
