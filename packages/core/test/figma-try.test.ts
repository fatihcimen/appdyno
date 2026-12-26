import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { asHost } from '@appdyno/testing/fake-host.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lastFigmaAnswer } from '../src/design/figma-call.js';
import { figmaWays, type FigmaWays } from '../src/design/figma-given.js';
import { figmaToken } from '../src/design/figma-token.js';
import { tryFigmaToken } from '../src/design/figma-try.js';
import { fakeKeychain } from './figma-keychain.js';

// the fake speaks the Mac's `security`, where alone a token is kept
asHost('darwin');

const TOKEN = `figd_${randomBytes(30).toString('base64url')}`;
const KEY = 'AbCdEf1234567890';
const LINK = `https://www.figma.com/design/${KEY}/App?node-id=1-2`;

/** Figma as a test answers for it: what it was asked, and the answer `answer` gives. */
function figma(answer: () => Response | Promise<Response>) {
  const asked: { url: string; token: string | null }[] = [];
  const fetch = (url: string, init: RequestInit) => {
    asked.push({ url, token: new Headers(init.headers).get('x-figma-token') });
    return Promise.resolve(answer());
  };
  return { asked, fetch };
}

let was: FigmaWays;
beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-figma-try-')));
});
afterEach(() => {
  figmaWays(was);
  vi.unstubAllEnvs();
});

/** Ways with a saved token, or none, and Figma's answer. */
async function given(answer: () => Response | Promise<Response>, saved = true) {
  const server = figma(answer);
  was = figmaWays({ tool: fakeKeychain().tool, fetch: server.fetch });
  if (saved) await figmaToken().save(TOKEN);
  return server;
}

const refusal = (tried: Promise<unknown>) =>
  tried.then(
    () => expect.unreachable('it was refused'),
    (e: unknown) => {
      expect(e).toBeInstanceOf(DeviceError);
      return (e as DeviceError).message;
    },
  );

describe("the saved Figma token's test", () => {
  it("reads the file's details alone, with the token sent to Figma alone, and says what Figma answered", async () => {
    const server = await given(() => Response.json({ file: { name: 'Shop\nApp', version: '7' } }));
    expect(await tryFigmaToken(`  ${LINK}\n`)).toBe('Figma read the details of “Shop App”');
    // a file's link with no frame in it is enough
    await tryFigmaToken(`https://www.figma.com/design/${KEY}/App`);
    expect(server.asked).toEqual(
      Array(2).fill({ url: `https://api.figma.com/v1/files/${KEY}/meta`, token: TOKEN }),
    );
    expect(lastFigmaAnswer()).toMatchObject({
      status: 200,
      said: 'Figma read the details of “Shop App”',
    });
  });

  it('says which fault Figma named, quoting it with nothing of the token, and keeps it as its last answer', async () => {
    await given(() =>
      Response.json(
        { status: 403, err: `Invalid scope(s): file_metadata:read for ${TOKEN}` },
        { status: 403 },
      ),
    );
    const said = await refusal(tryFigmaToken(LINK));
    expect(said).toMatch(
      /^Figma refused the saved token \(403, "Invalid scope\(s\): file_metadata:read for •••"\): it lacks a scope it needs$/,
    );
    expect(said).not.toContain(TOKEN);
    expect(lastFigmaAnswer()).toMatchObject({ status: 403 });
  });

  it('says Figma could not be reached, and asks nothing where no token is saved or the link is no file', async () => {
    await given(() => Promise.reject(new Error(`ENOTFOUND api.figma.com ${TOKEN}`)));
    expect(await refusal(tryFigmaToken(LINK))).toBe('Figma could not be reached');
    const none = await given(() => Response.json({}), false);
    expect(await refusal(tryFigmaToken(LINK))).toBe('no Figma token is saved');
    expect(await refusal(tryFigmaToken('https://example.com/design/x'))).toBe(
      'that is no Figma file link',
    );
    expect(none.asked).toEqual([]);
  });
});
