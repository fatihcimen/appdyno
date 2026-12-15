import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { asHost } from '@appdyno/testing/fake-host.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lastFigmaAnswer } from '../src/design/figma-call.js';
import { postFigmaComment } from '../src/design/figma-comment.js';
import { figmaWays, type FigmaWays } from '../src/design/figma-given.js';
import { figmaDir } from '../src/design/figma-token.js';
import { fakeKeychain } from './figma-keychain.js';

asHost('darwin');

const TOKEN = `figd_${randomBytes(30).toString('base64url')}`;
const AT = { fileKey: 'AbCdEf1234567890', nodeId: '12:34' };

type Sent = { url: string; init: RequestInit };

/** Figma's comments call as a test answers it, each call kept. */
function fakeFigma(answer: () => Response) {
  const sent: Sent[] = [];
  const fetch = (url: string, init: RequestInit) => {
    sent.push({ url, init });
    return Promise.resolve(answer());
  };
  return { fetch, sent };
}

let was: FigmaWays | undefined;
const use = (ways: FigmaWays) => {
  const before = figmaWays({
    tool: fakeKeychain(TOKEN).tool,
    wait: () => Promise.resolve(),
    ...ways,
  });
  was ??= before;
};
beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-figma-comment-')));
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

describe('a comment posted in Figma', () => {
  it("goes once to the file's comments, pinned to its node, with the token in its header alone", async () => {
    const figma = fakeFigma(() => new Response(JSON.stringify({ id: '777' })));
    use({ fetch: figma.fetch });
    const posted = await postFigmaComment(AT, '  The button stands 8 pt lower than designed.\n', {
      x: 172.5,
      y: 25,
    });
    expect(posted).toEqual({ id: '777' });
    expect(figma.sent).toHaveLength(1);
    const [{ url, init }] = figma.sent as [Sent];
    expect(url).toBe('https://api.figma.com/v1/files/AbCdEf1234567890/comments');
    expect(init.method).toBe('POST');
    expect(init.redirect).toBe('error');
    expect(new Headers(init.headers).get('x-figma-token')).toBe(TOKEN);
    expect(JSON.parse(init.body as string)).toEqual({
      message: 'The button stands 8 pt lower than designed.',
      client_meta: { node_id: '12:34', node_offset: { x: 172.5, y: 25 } },
    });
    expect(init.body as string).not.toContain(TOKEN);
    expect(lastFigmaAnswer()).toMatchObject({ status: 200, said: 'comment posted on node 12:34' });
    expect(readFileSync(join(figmaDir(), 'last.json'), 'utf8')).not.toContain(TOKEN);
  });

  it('is never sent twice: a short wait Figma asks for is said, not waited', async () => {
    const figma = fakeFigma(
      () => new Response('{}', { status: 429, headers: { 'retry-after': '3' } }),
    );
    use({ fetch: figma.fetch });
    const e = await refusal(postFigmaComment(AT, 'Lower than designed', { x: 0, y: 0 }));
    expect(e.message).toMatch(/^Figma limits this token's reads: try again in 3 seconds/);
    expect(figma.sent).toHaveLength(1);
  });

  it('says a token without the scope to comment, in words with nothing of the token', async () => {
    const figma = fakeFigma(
      () =>
        new Response(JSON.stringify({ status: 403, err: `Invalid scope for ${TOKEN}` }), {
          status: 403,
        }),
    );
    use({ fetch: figma.fetch });
    const e = await refusal(postFigmaComment(AT, 'Lower than designed', { x: 0, y: 0 }));
    expect(e.code).toBe('PERMISSION_REQUIRED');
    expect(e.message).toMatch(/it lacks a scope it needs$/);
    expect(JSON.stringify([e.message, e.hint, lastFigmaAnswer()])).not.toContain(TOKEN.slice(5));
  });

  it('sends nothing with no words, no node, or no token saved', async () => {
    const figma = fakeFigma(() => new Response('{}'));
    use({ fetch: figma.fetch });
    expect((await refusal(postFigmaComment(AT, ' \n ', { x: 0, y: 0 }))).message).toMatch(
      /^a comment is 1 to 5000 characters; this is 0$/,
    );
    const long = 'x'.repeat(5_001);
    expect((await refusal(postFigmaComment(AT, long, { x: 0, y: 0 }))).code).toBe(
      'INVALID_ARGUMENT',
    );
    const elsewhere = { ...AT, nodeId: '12:34/../x' };
    expect((await refusal(postFigmaComment(elsewhere, 'Lower', { x: 0, y: 0 }))).message).toBe(
      'that is no Figma file key and node id',
    );
    use({ fetch: figma.fetch, tool: fakeKeychain().tool });
    expect((await refusal(postFigmaComment(AT, 'Lower', { x: 0, y: 0 }))).message).toBe(
      'no Figma token is saved',
    );
    expect(figma.sent).toEqual([]);
  });

  it('reaches no Figma in a test that gives no fetch of its own', async () => {
    use({});
    const e = await refusal(postFigmaComment(AT, 'Lower', { x: 0, y: 0 }));
    expect(e.message).toBe('Figma could not be reached');
  });
});
