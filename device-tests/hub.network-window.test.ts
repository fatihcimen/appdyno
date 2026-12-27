import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { viewerTestBinary, ViewerProcess, type ViewerMessage } from '../packages/core/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { checkedOps } from '@appdyno/testing/calls.js';
import { opCaller, SIM_FIXTURE, type Call } from './helpers.js';
import { DECLINED, screenSays, talkServer } from './net-servers.js';
import { androidProvider, Simctl, simulatorProvider } from './workspace.js';
import { untilWithin } from './until.js';

/**
 * The Network window of the hub, kept off every screen, on our own emulator (APPDYNO_ANDROID_SERIAL) or simulator
 * (APPDYNO_IOS_UDID): opened from the Inspector's summary, its Start begins a capture by the probe, and a request the
 * fixture makes to a server here stands in its list, by its path and its status, within its time of the screen saying
 * it was answered; chosen, its answer's body and headers show beside the list within theirs. Judged by the words the
 * window shows and where, as its snapshot with no file says them: nothing of the screen is captured. Closed and opened
 * again, the window still lists it. Made again for another state, the two compared stand side by side in a sheet, with
 * what an agent's read with diff gives. A request written in the window goes from this Mac to the server the app
 * called, and one kept stays past Clear List. A code only an answer's body has finds its request while the capture
 * runs, and after its stop. APPDYNO_NETWINDOW_SHOTS names a folder for a picture of each state and the times.
 */
const serial = process.env.APPDYNO_ANDROID_SERIAL ?? process.env.APPDYNO_IOS_UDID ?? '';
const android = !!process.env.APPDYNO_ANDROID_SERIAL;
const shots = process.env.APPDYNO_NETWINDOW_SHOTS ?? '';
const APP = 'dev.appdyno.fixture';
const LIVE_MS = 180_000;
/** The hub reads the capture every 3 s: a request is listed by the next read, drawn after it. */
const LISTED_MS = 6_000;
/** A chosen request's parts are one read of what the capture kept. */
const OPENED_MS = 3_000;
const PATH = '/v1/orders/4217';
/** A path the app never asks for: only a request written in the window does. */
const WRITTEN = '/v1/written';

const until = untilWithin(60_000);
const quiet = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Place = { in: string; at: string; was: string; now: string };
type Part = { text: string; kind: string; x: number; y: number; w: number; h: number };

describe.runIf(serial)('the Network window, with the fixture’s own requests', () => {
  const told: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  let link: ViewerProcess;
  let done: Promise<number>;
  let ctx: ServerContext;
  let call: Call;
  let web: Awaited<ReturnType<typeof talkServer>>;
  /** The request kept past Clear List, by its id. */
  let kept: number | undefined;
  type Listed = { pins?: number[]; entries?: { id?: number; url?: string }[] };
  const lists = () => sent.filter((m) => m.op === 'network' && m.stage === serial) as Listed[];

  const ok: Call = async (name, args = {}) => {
    const r = await call(name, args);
    expect(r.error ? r.text : '').toBe('');
    return r;
  };
  const poke = (m: Record<string, unknown>) => link.send({ op: 'poke', stage: serial, ...m });
  /** A real click on a control of the window, by its name: it must be found. */
  const click = async (name: string) => {
    const from = told.length;
    poke({ clickOn: name });
    await until(`a click on ${name}`, () => told.slice(from).some((m) => m.op === 'clicked'));
    expect(told.slice(from).find((m) => m.op === 'clicked')?.found, name).toBeTruthy();
  };
  /** Words in a field of the window, by its name, as a person types them: they must stand there. */
  const type = async (field: string, value: string) => {
    const from = told.length;
    poke({ field, value });
    await until(`words in ${field}`, () => told.slice(from).some((m) => m.op === 'clicked'));
    expect(told.slice(from).find((m) => m.op === 'clicked')?.found, value).toBeTruthy();
  };
  /** Every word the Network window shows and where; a picture of it too where one is asked for, by `name`. */
  const shown = async (name = '') => {
    const from = told.length;
    const file = shots && name ? join(shots, `${name}-${android ? 'android' : 'ios'}.png`) : '';
    link.send({ op: 'snapshot', file, window: `appdynoNetwork:${serial}` });
    await until('a snapshot', () => told.slice(from).some((m) => m.op === 'snapped'));
    return (told.slice(from).find((m) => m.op === 'snapped') as unknown as { parts: Part[] }).parts;
  };
  /** Looks at the window until `test` holds of it, and how long that took from `since`; fails past `ms`. */
  const within = async (what: string, ms: number, since: number, test: (p: Part[]) => boolean) => {
    let parts: Part[] = [];
    while (Date.now() - since < ms) {
      parts = await shown();
      if (test(parts)) return Date.now() - since;
      await quiet(200);
    }
    expect.fail(
      `${what}: not in ${String(ms)} ms; the window said ${parts.map((p) => p.text).join(' | ')}`,
    );
  };
  /** The row of the fixture's request: its path, and its method and status on the same line. */
  const listed = (parts: Part[]) => {
    const path = parts.find((p) => p.text === PATH);
    const beside = (text: string) =>
      !!path &&
      parts.some((p) => p.text === text && Math.abs(p.y + p.h / 2 - (path.y + path.h / 2)) < 4);
    return beside('GET') && beside('200');
  };
  /** Whether these texts stand on one line of the window, each after the one before it. */
  const inRow = (parts: Part[], texts: string[]) =>
    parts.some((first) => {
      if (first.text !== texts[0]) return false;
      let x = first.x;
      return texts.slice(1).every((text) => {
        const next = parts.find(
          (p) =>
            p.text === text && p.x > x && Math.abs(p.y + p.h / 2 - (first.y + first.h / 2)) < 4,
        );
        x = next?.x ?? x;
        return !!next;
      });
    });
  const lines = (parts: Part[]) =>
    parts
      .filter((p) => p.kind === 'lines')
      .map((p) => p.text)
      .join('\n');

  beforeAll(async () => {
    if (shots) mkdirSync(shots, { recursive: true });
    web = await talkServer();
    if (!android) await new Simctl().install(serial, SIM_FIXTURE);
    const binary = await viewerTestBinary();
    ctx = new ServerContext(
      { ...DEFAULT_POLICY, devices: new RegExp(`^${serial}$`) },
      [android ? androidProvider() : simulatorProvider()],
      { device: serial, app: APP },
    );
    call = opCaller(checkedOps(ctx));
    done = runHub(ctx, {
      focus: false,
      behind: true,
      log: () => undefined,
      viewer: () => {
        link = new ViewerProcess(binary, ['--hub', '--behind']);
        link.onMessage((m) => told.push(m));
        const send = link.send.bind(link);
        link.send = (m) => {
          sent.push(m);
          send(m);
        };
        return link;
      },
    });
    await until('the hub', () => sent.some((m) => m.op === 'hub'));
    const live = () => told.some((m) => m.op === 'first' && m.stage === serial);
    for (let tries = 0; !live() && tries < 18; tries++) {
      link.send({ op: 'poke', id: serial });
      await quiet(10_000);
    }
    await until('the device live in the hub', live, LIVE_MS);
    await ok('launch_app');
  }, LIVE_MS + 240_000);

  afterAll(async () => {
    await call('capture_network', { action: 'stop' });
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
    link?.send({ op: 'quit' });
    await done;
    ctx.close();
    web.close();
  }, 120_000);

  it(
    'lists a request of the fixture within its time, and shows its body and headers once chosen',
    async () => {
      await click('tabNetwork');
      await click('networkOpenWindow');
      await until('the ways it has', () =>
        sent.some((m) => m.op === 'network' && Array.isArray(m.ways)),
      );
      await within('the window, with Start in it', 10_000, Date.now(), (p) =>
        p.some((x) => x.text === 'Start'),
      );
      await click('networkGo');
      await until(
        'a capture by the probe',
        () => sent.some((m) => m.op === 'network' && m.capturing === 'probe'),
        120_000,
      );
      await within('it waiting for the first request', LISTED_MS, Date.now(), (p) =>
        p.some((x) => x.text === 'Waiting for the first request'),
      );
      await shown('waiting');
      const host = android ? '10.0.2.2' : '127.0.0.1';
      const url = `http://${host}:${String(web.port)}${PATH}?state=open`;
      expect((await screenSays(ok, url, 'fetch', /fetched 200 \d+/)).said).toMatch(/^fetched 200/);
      const answered = Date.now();
      const tookToList = await within('the request in the list', LISTED_MS, answered, listed);
      await shown('listed');

      type Entry = { id?: number; url?: string };
      const entry = sent
        .filter((m) => m.op === 'network' && m.stage === serial && Array.isArray(m.entries))
        .flatMap((m) => m.entries as Entry[])
        .find((e) => e.url === url);
      expect(entry?.id, 'its id').toBeTypeOf('number');
      const chosen = Date.now();
      poke({ request: String(entry?.id) });
      await click('networkResponse');
      // JSON stands as its tree first, a line a field, and its text a click away
      const tookToOpen = await within('its body', OPENED_MS, chosen, (p) =>
        p.some((x) => x.text === 'ok: true'),
      );
      await shown('body');
      await click('networkText');
      await within('its text', OPENED_MS, Date.now(), (p) => /"ok"\s*:\s*true/.test(lines(p)));
      await click('networkHeaders');
      await within('its headers', OPENED_MS, Date.now(), (p) =>
        p.some((x) => /^content-type: application\/json$/i.test(x.text)),
      );
      await shown('headers');

      // its host and its size, in the list's own columns, which give their room to the path while one is open
      poke({ request: '' });
      await within('its host and size, the request left', OPENED_MS, Date.now(), (p) =>
        inRow(p, ['200', 'GET', PATH, `${host}:${String(web.port)}`, '26 B']),
      );

      // the same path asked for another state, and the two compared from the menu as an agent's read with diff has them
      const other = url.replace('open', 'paid');
      expect((await screenSays(ok, other, 'fetch', /fetched 200 \d+/)).said).toMatch(
        /^fetched 200/,
      );
      const ids = () =>
        sent
          .filter((m) => m.op === 'network' && m.stage === serial && Array.isArray(m.entries))
          .flatMap((m) => m.entries as Entry[])
          .flatMap((e) =>
            [url, other].includes(e.url ?? '') && typeof e.id === 'number' ? [e.id] : [],
          );
      await until('the second request, listed', () => new Set(ids()).size > 1, LISTED_MS);
      const [was = 0, now = 0] = [...new Set(ids())].sort((a, b) => a - b);
      const from = sent.length;
      poke({ request: `${String(was)},${String(now)}` });
      poke({ choose: 'networkCompare' });
      const compared = () =>
        sent.slice(from).find((m) => m.op === 'network' && m.compare) as
          { compare: { id: number; diff: number; differ: Place[] } } | undefined;
      await until('the two compared', () => !!compared(), OPENED_MS);
      const agent = await ok('capture_network', { action: 'read', id: now, diff: was });
      const differ = compared()?.compare.differ ?? [];
      expect(compared()?.compare).toMatchObject({ id: now, diff: was });
      expect(differ).toEqual([
        { in: 'query', at: 'state', was: '"open"', now: '"paid"' },
        { in: 'response', at: 'state', was: '"open"', now: '"paid"' },
      ]);
      // place by place what the agent is told
      expect((agent.data.detail ?? []).slice(1)).toEqual([
        `${String(was)} → ${String(now)}: 2 differ`,
        ...differ.map(
          (d) => `${d.in === 'query' ? 'request.query' : d.in}.${d.at}: ${d.was} → ${d.now}`,
        ),
        // seconds apart, as the steps before took them
        '1 header that always differs: Date',
      ]);
      // the same values in the later request's card, a line a place under its part, what always differs told apart
      await within('what differs, in the card', OPENED_MS, Date.now(), (p) =>
        [
          'Compared with',
          'Query 1',
          'Changed, Query · state: "open" → "paid"',
          'Response Body 1',
          'Changed, Response Body · state: "open" → "paid"',
          '1 header that always differs',
        ].every((text) => p.some((x) => x.text === text)),
      );
      await shown('compared');
      poke({ request: '' });

      // closed, the capture goes on and what it listed stays; opened again, the request is there
      poke({ network: 'close' });
      await quiet(1_000);
      await click('networkOpenWindow');
      await within('the request, the window opened again', LISTED_MS, Date.now(), listed);
      const line = `network window ${android ? 'android' : 'ios'}: listed ${String(tookToList)} ms after the screen said answered, body ${String(tookToOpen)} ms after chosen`;
      process.stderr.write(`${line}\n`);
      if (shots) appendFileSync(join(shots, 'network-window-times.txt'), `${line}\n`);
    },
    6 * LIVE_MS,
  );

  it(
    'answers the app by a rule made of a request in its form, and no longer once the rule is gone',
    async () => {
      const host = android ? '10.0.2.2' : '127.0.0.1';
      const url = `http://${host}:${String(web.port)}${PATH}?state=open`;
      type Entry = { id?: number; url?: string };
      const entry = sent
        .filter((m) => m.op === 'network' && m.stage === serial && Array.isArray(m.entries))
        .flatMap((m) => m.entries as Entry[])
        .find((e) => e.url === url);
      expect(entry?.id, 'the request to make it of').toBeTypeOf('number');
      poke({ request: String(entry?.id) });
      poke({ choose: 'networkMockFrom' });
      await within('the form of its rule', OPENED_MS, Date.now(), (p) =>
        p.some((x) => x.text === 'Save'),
      );
      await type('networkRuleStatus', '201');
      await shown('rule');
      const from = sent.length;
      await click('networkRuleSave');
      await until('the rule, told as made', () =>
        sent.slice(from).some((m) => 'text' in m && String(m.text).startsWith('Rule added')),
      );
      expect((await screenSays(ok, url, 'fetch', /fetched 201 \d+/)).said).toMatch(/^fetched 201/);
      await within('its answer in the list', LISTED_MS, Date.now(), (p) =>
        inRow(p, ['201', 'GET', PATH]),
      );
      await shown('ruled');
      // the same rule as an agent sees it, and taken out by one
      await ok('capture_network', { action: 'mock', rules: [] });
      expect((await screenSays(ok, url, 'fetch', /fetched 200 \d+/)).said).toMatch(/^fetched 200/);
      poke({ request: '' });
    },
    2 * LIVE_MS,
  );

  it(
    'sends a request written here from this Mac, to an address the app has called',
    async () => {
      const host = android ? '10.0.2.2' : '127.0.0.1';
      poke({ choose: 'networkNew' });
      await within('the form of a new request', OPENED_MS, Date.now(), (p) =>
        p.some((x) => x.text === 'Send'),
      );
      await type('networkHeldUrl', `http://${host}:${String(web.port)}${WRITTEN}?from=mac`);
      await shown('new');
      await click('networkNewSend');
      await until('the server asked for it', () => web.seen.includes(`GET ${WRITTEN}?from=mac`));
      await within('its answer in the list', LISTED_MS, Date.now(), (p) =>
        inRow(p, ['200', 'GET', WRITTEN]),
      );
      await shown('new-sent');
      poke({ request: '' });
    },
    LIVE_MS,
  );

  it(
    'keeps a request past Clear List, and lists what the app asks after it from the first',
    async () => {
      const id = lists()
        .flatMap((m) => m.entries ?? [])
        .find((e) => e.url?.includes(WRITTEN))?.id;
      expect(id, 'the request to keep').toBeTypeOf('number');
      poke({ request: String(id) });
      poke({ choose: 'networkPin' });
      await until('it kept', () => lists().some((m) => m.pins?.includes(id ?? -1)));
      kept = id;
      poke({ request: '' });
      await click('networkClear');
      const has = (p: Part[], path: string) => p.some((x) => x.text === path);
      await within(
        'it alone in the list',
        LISTED_MS,
        Date.now(),
        (p) => [WRITTEN, 'Pinned'].every((text) => has(p, text)) && !has(p, PATH),
      );
      await shown('kept');
      const url = `http://${android ? '10.0.2.2' : '127.0.0.1'}:${String(web.port)}${PATH}?state=open`;
      expect((await screenSays(ok, url, 'fetch', /fetched 200 \d+/)).said).toMatch(/^fetched 200/);
      await within(
        'the next request beside it',
        LISTED_MS,
        Date.now(),
        (p) => has(p, WRITTEN) && listed(p),
      );
    },
    LIVE_MS,
  );

  it(
    'finds a request by a code only its body has, while the capture runs and once it was stopped',
    async () => {
      const host = android ? '10.0.2.2' : '127.0.0.1';
      const url = `http://${host}:${String(web.port)}${DECLINED.path}`;
      expect((await screenSays(ok, url, 'fetch', /fetched 200 \d+/)).said).toMatch(/^fetched 200/);
      const seek = (value: string) => type('networkFilter', value);
      const has = (p: Part[], path: string) => p.some((x) => x.text === path);
      const alone = (p: Part[]) => has(p, DECLINED.path) && !has(p, PATH);
      const both = (p: Part[]) => has(p, DECLINED.path) && has(p, PATH);
      await within('it in the list with the others', LISTED_MS, Date.now(), both);
      await seek(DECLINED.code);
      await within('it alone, found as the capture runs', LISTED_MS, Date.now(), alone);
      await shown('sought');
      await seek('');
      await within('the others again', OPENED_MS, Date.now(), both);

      const from = sent.length;
      await click('networkGo');
      await until('the stop', () =>
        sent.slice(from).some((m) => m.op === 'network' && m.capturing === false),
      );
      await within('the list as it was', LISTED_MS, Date.now(), both);
      await seek(DECLINED.code);
      await within('it alone, found once it was stopped', LISTED_MS, Date.now(), alone);
      await shown('sought-stopped');
      await seek('');
    },
    2 * LIVE_MS,
  );

  it(
    "says to open an app where none of the person's is in front, and keeps the list it has",
    async () => {
      await ok('press_key', { key: 'home' });
      await click('networkGo');
      // the request kept above would go with the list, which the window asks about first. Its Start Without Saving takes
      // no click here: macOS counts none on a button that destroys in a window nobody sees, as one kept off every screen
      const asks = (p: Part[]) => p.some((x) => x.text === 'Start Without Saving');
      await within('the question about it', OPENED_MS, Date.now(), asks);
      await click('networkStartCancel');
      await within('the question gone', OPENED_MS, Date.now(), (p) => !asks(p));
      poke({ request: String(kept) });
      poke({ choose: 'networkPin' });
      await until('it kept no longer', () => lists().findLast((m) => m.pins)?.pins?.length === 0);
      poke({ request: '' });
      await click('networkGo');
      await within('what to do, in words a person can act on', LISTED_MS, Date.now(), (p) =>
        p.some((x) => x.text === 'Open an app of yours to capture its requests'),
      );
      const parts = await shown('refused');
      expect(parts.some((p) => p.text === DECLINED.path)).toBe(true);
      expect((await call('capture_network', { action: 'read' })).error).toBe(true);
    },
    LIVE_MS,
  );
});
