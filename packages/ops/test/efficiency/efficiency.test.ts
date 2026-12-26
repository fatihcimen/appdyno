import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { must } from '@appdyno/core';
import { INSTRUCTIONS } from '@appdyno/mcp';
import { linkedClient } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { DEFAULT_POLICY, ServerContext } from '../../src/index.js';
import { clientOf, recorded, simulator, type Call } from './kit.js';
import { logLines, TASKS } from './tasks.js';

// whether this Mac is loaded right now is no part of what a measure answers
vi.mock('node:os', async (original) => ({
  ...(await original<typeof import('node:os')>()),
  loadavg: () => [0, 0, 0],
}));

const sum = (calls: Call[], of: 'text' | 'structured') => calls.reduce((n, c) => n + c[of], 0);

/** One answer's size, as `text / structured`. */
async function answer(
  device: FakeDevice,
  tool: string,
  args: Record<string, unknown> = {},
  before: string[] = [],
) {
  const { call, calls } = await clientOf(device, device.current().windows[0]?.pkg);
  for (const first of before) await call(first);
  await call(tool, args);
  const c = must(calls.at(-1), 'its answer');
  return `${String(c.text)} / ${String(c.structured)}`;
}

/**
 * What an agent pays for a task, with no device: the calls it takes and the characters of their answers, on the
 * recorded screens. `scripts/efficiency.mjs` prints it; here the calls are held, so that a change that costs a task
 * one more is seen.
 */
it('keeps each task within its calls', { timeout: 120_000 }, async () => {
  const rows: string[] = [
    '| task | calls | refused | text | structured |',
    '| --- | --- | --- | --- | --- |',
  ];
  // a task that did not get done counts no calls: fewer calls for a wrong answer is no gain
  const taken: Record<string, number> = {};
  const answers: string[] = [];
  for (const task of TASKS) {
    const { calls, proof } = await task.run();
    taken[task.name] = proof ? calls.length : 0;
    answers.push(...calls.map((c) => `## ${task.name}: ${c.tool}\n\n${c.said}\n`));
    rows.push(
      `| ${task.name}: ${calls.map((c) => c.tool).join(', ')} | ${calls.length} | ${calls.filter((c) => c.refused).length} | ${sum(calls, 'text')} | ${sum(calls, 'structured')} |`,
    );
  }
  const { client } = await clientOf(new FakeDevice());
  // the instructions measured are those of `appdyno mcp` with every tool
  expect(client.getInstructions()).toBe(INSTRUCTIONS);
  const list = () =>
    simulator(recorded('driver-apple/test/fixtures/ios-screens/list-under-status-bar.json'));
  const over = () => simulator(recorded('ops/test/fixtures/power/ios-control-center-app.json'));
  const article = () =>
    simulator(recorded('driver-apple/test/fixtures/ios-screens/safari-article.json'));
  const section = () =>
    Object.assign(new FakeDevice(), {
      fixture: recorded('driver-android/test/fixtures/web/chrome-section.json'),
    });
  const logs = Object.assign(new FakeDevice(), { logLines: logLines(200) });
  const sizes = [
    `catalog: ${JSON.stringify(await client.listTools()).length}`,
    `instructions: ${String(client.getInstructions()?.length)}`,
    `screen, a list of 49 elements: ${await answer(list(), 'read_screen')}`,
    `tap by a stale ref, the list: ${await answer(list(), 'tap_screen', { ref: '@gone' }, ['read_screen'])}`,
    `steps refused, 70 elements: ${await answer(over(), 'run_steps', { steps: [{ tool: 'tap_screen', selector: { text: 'Nowhere' } }] }, ['read_screen'])}`,
    `web article in Safari, 105 elements: ${await answer(article(), 'read_screen')}`,
    `web section in Chrome, 150 elements: ${await answer(section(), 'read_screen')}`,
    `logs, 200 lines: ${await answer(logs, 'read_logs')}`,
  ];
  const out = process.env.APPDYNO_EFFICIENCY_OUT;
  if (out) writeFileSync(out, [...rows, '', ...sizes, ''].join('\n'));
  if (out) writeFileSync(`${out}.answers`, answers.join('\n'));
  expect(taken).toEqual({
    'log in': 2,
    'log in, a slow result': 2,
    'three items in the basket': 2,
    'find a setting, change it': 3,
    'a crash and its log': 2,
    'record a flow, replay it': 5,
    'how long the app takes to start': 1,
    "an app's HTTPS through appdyno's proxy, read whole": 4,
    'a rule that changes the real answer': 4,
    'a stale ref, then the row': 3,
    'a selector with no match, then the row': 3,
  });
});

/** A HAR of so many requests to a few addresses of one server, one in fifty refused, as an app's own session leaves. */
const session = (requests: number) => {
  const paths = ['/v1/items', '/v1/cart', '/v1/me', '/v2/config'];
  const entries = Array.from({ length: requests }, (_, i) => ({
    startedDateTime: new Date(1_795_000_000_000 + i * 300).toISOString(),
    time: 60 + (i % 90),
    request: {
      method: 'GET',
      url: `https://api.shop.test${String(paths[i % 4])}?page=${i}`,
      headers: [],
    },
    response: {
      status: i % 50 === 49 ? 500 : 200,
      headers: [],
      content: { size: 900, mimeType: 'application/json', text: '{}' },
    },
  }));
  return JSON.stringify({
    log: { version: '1.2', creator: { name: 'test', version: '1' }, entries },
  });
};

/** A client that reads the requests of a file, as it would a capture's, and what it is given: its text and its data. */
async function requestsRead(requests: number) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-efficiency-'));
  const har = join(dir, 'a.har');
  writeFileSync(har, session(requests));
  const client = await linkedClient(
    new ServerContext({ ...DEFAULT_POLICY, writeDirs: [dir] }, [], {}),
  );
  return async (args: Record<string, unknown> = {}) => {
    const r = await client.callTool({
      name: 'capture_network',
      arguments: { action: 'read', har, ...args },
    });
    const data = r.structuredContent as {
      text: string;
      entries: { id: number }[];
      dropped: number;
    };
    return { data, size: JSON.stringify(data).length };
  };
}

it('gives a client no more requests as data than it asked for, where its text folds them all', async () => {
  const read = await requestsRead(200);
  const { data } = await read();
  // each one is told in the text, a line for those alike; the data has the latest of them, whole
  expect(data.text).toMatch(/^200 of 200 from /);
  expect(data.text).toContain('\nbodies: 200 of 200 in the file; ');
  expect(data.entries.map((e) => e.id)).toEqual(Array.from({ length: 50 }, (_, i) => 150 + i));
  expect(data.dropped).toBe(150);
  const all = await read({ limit: 200 });
  expect(all.data.entries).toHaveLength(200);
  expect(all.data.dropped).toBe(0);
});

/**
 * The most characters of the answers a session is mostly made of: as text, and as structured content, which some
 * clients hand their model in its place. One that must grow says here by how much.
 */
const BOUNDS: Record<string, [text: number, structured: number]> = {
  'a whole screen of 49 elements': [1_100, 1_250],
  'a tap that changed nothing': [150, 330],
  'three taps that changed six lines': [640, 850],
  'a check that holds': [60, 150],
  'a log of 200 lines': [16_600, 16_900],
  'a list of 200 requests': [900, 9_000],
};

it('keeps the usual answers within their size', async () => {
  const list = () =>
    simulator(recorded('driver-apple/test/fixtures/ios-screens/list-under-status-bar.json'));
  const logs = Object.assign(new FakeDevice(), { logLines: logLines(200) });
  const basket = must(
    TASKS.find((t) => t.name === 'three items in the basket'),
    'the task',
  );
  const steps = must((await basket.run()).calls.at(-1), 'its steps');
  const { data, size } = await (await requestsRead(200))();
  const sizes: Record<string, string> = {
    'a whole screen of 49 elements': await answer(list(), 'read_screen'),
    'a tap that changed nothing': await answer(list(), 'tap_screen', { x: 5, y: 5 }, [
      'read_screen',
    ]),
    'three taps that changed six lines': `${steps.text} / ${steps.structured}`,
    'a check that holds': await answer(list(), 'check_element', { selector: { text: 'Back' } }),
    'a log of 200 lines': await answer(logs, 'read_logs'),
    'a list of 200 requests': `${data.text.length} / ${size}`,
  };
  expect(Object.keys(sizes)).toEqual(Object.keys(BOUNDS));
  const past = Object.entries(sizes).filter(([name, said]) => {
    const [text = 0, structured = 0] = said.split(' / ').map(Number);
    const [most, whole] = BOUNDS[name] ?? [0, 0];
    return text > most || structured > whole;
  });
  expect(past).toEqual([]);
});
