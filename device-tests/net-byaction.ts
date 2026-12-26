import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assert, expect } from 'vitest';
import type { Timeline } from '@appdyno/perf';
import type { Call } from './helpers.js';

/** The ids a `requests:` line names, its ranges spread out: none past a `+n`, which a test of three never has. */
export function idsOf(line: string) {
  const ids = /^requests: ([\d–, +]+?)(?:, \d+ failed|;|$)/.exec(line)?.[1] ?? '';
  expect(ids, line).not.toContain('+');
  return ids.split(', ').flatMap((run) => {
    const [a, b = a] = run.split('–').map(Number) as [number, number?];
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  });
}

/** What a timeline's page was drawn from, out of the page itself. */
export function timelineIn(file: string) {
  const json = /id="timeline">([\s\S]*?)<\/script>/.exec(readFileSync(file, 'utf8'));
  return JSON.parse(json?.[1] ?? '{}') as Timeline;
}

/**
 * The fixture's Burst pressed for `url` while a capture by the probe runs, under a timeline: it sends a GET of it twice
 * and a POST once, and logs a line as it sends each. The tap's answer names the three by their ids and the GET as made
 * twice; the timeline marks each on the row of that tap, with the app's lines beside them; `read` of one gives it whole,
 * and no `log:` yet, as no log reader runs beside a capture. `out` gets what each said.
 */
export async function burstTold(call: Call, url: string, out: (line: string) => unknown) {
  const ok: Call = async (name, args) => {
    const r = await call(name, args);
    expect(r.error ? r.text : '').toBe('');
    return r;
  };
  // under the state folder's reports, which a call may write in
  const dir = join(process.env.APPDYNO_STATE_DIR ?? '', 'reports', `burst-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  await ok('record_session', { kind: 'timeline', action: 'start', dir });
  await ok('open_link', { url: 'appdyno-fixture://open/network' });
  await ok('type_text', { selector: { id: 'url_input' }, text: url, replace: true });
  const tap = await ok('tap_screen', { selector: { id: 'burst' } });
  const done = await ok('record_session', { kind: 'report', action: 'stop' });
  const line = tap.text.split('\n').find((l) => l.startsWith('requests:')) ?? '';
  out(`BURST tap: ${line}`);
  expect(line).toMatch(/; GET \/burst ×2$/);
  const ids = idsOf(line);
  expect(ids).toHaveLength(3);

  assert(done.data.timeline, done.text);
  const page = timelineIn(done.data.timeline);
  const marks = page.network.marks.filter((m) => m.id !== undefined && ids.includes(m.id));
  out(`BURST marks: ${JSON.stringify(marks)}`);
  expect(marks.map((m) => m.id).sort()).toEqual(ids.toSorted());
  // the tap is the last on the page: every mark is on its row
  const tapped = page.steps.marks.findLastIndex((m) => m.name === 'tap_screen');
  expect(marks.map((m) => m.step)).toEqual(ids.map(() => tapped));
  // a line per request sent: three logged in one millisecond by one thread are one entry of logcat's, as a message of
  // three lines is, and so one mark of the page's
  const sent = page.logs.marks.flatMap((l) => l.text.match(/burst: sending/g)?.map(() => l) ?? []);
  out(`BURST log: ${page.logs.absent ?? sent.map((l) => `${l.at} ${l.text}`).join(' | ')}`);
  // both fixtures log each send: a page with no lines would pass the checks of them unread
  expect(page.logs.absent, 'the log beside the requests').toBeUndefined();
  expect(sent).toHaveLength(3);
  // each line within a second of a request's start, as `read`'s `log:` would take it
  for (const l of sent) expect(marks.some((m) => Math.abs(m.at - l.at) <= 1_000)).toBe(true);

  const one = await ok('capture_network', { action: 'read', id: ids[0] });
  out(`BURST read: ${one.text}`);
  expect(one.text).toContain('/burst');
  expect(one.text).not.toMatch(/^log:/m);
}
