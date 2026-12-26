import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { keptRouteDir, parseGpx } from '../../src/route.js';
import { connect } from './shared.js';

const trk = (points: [number, number, string?][]) =>
  `<?xml version="1.0"?><gpx version="1.1"><trk><trkseg>${points
    .map(
      ([lat, lon, time]) =>
        `<trkpt lat="${lat}" lon="${lon}">${time ? `<time>${time}</time>` : ''}</trkpt>`,
    )
    .join('')}</trkseg></trk></gpx>`;

const WALK = trk([
  [41, 29, '2026-11-20T10:00:00Z'],
  [41.001, 29, '2026-11-20T10:00:05Z'],
  [41.002, 29, '2026-11-20T10:00:10Z'],
]);

describe('a GPX file', () => {
  it("reads a track's points at their times, a route's a second apart, and waypoints where it has neither", () => {
    expect(parseGpx(WALK)).toEqual({
      timed: true,
      points: [
        { lat: 41, lon: 29, at: 0 },
        { lat: 41.001, lon: 29, at: 5_000 },
        { lat: 41.002, lon: 29, at: 10_000 },
      ],
    });
    const route = `<gpx><wpt lat="1" lon="1"/><rte><rtept lon='2' lat='1'/><rtept lat="1.5" lon="2"></rtept></rte></gpx>`;
    expect(parseGpx(route)).toEqual({
      timed: false,
      points: [
        { lat: 1, lon: 2, at: 0 },
        { lat: 1.5, lon: 2, at: 1_000 },
      ],
    });
    expect(parseGpx('<gpx><wpt lat="3" lon="4"/></gpx>').points).toEqual([
      { lat: 3, lon: 4, at: 0 },
    ]);
  });

  it('reads a large file whose points never end once, and finds no point in it', () => {
    const began = performance.now();
    expect(() => parseGpx('<trkpt lat="1" lon="1">'.repeat(40_000))).toThrow(/no point/);
    // read again for each point, this takes minutes
    expect(performance.now() - began).toBeLessThan(2_000);
  });

  it('refuses a file with no point, one out of range, and times that go back', () => {
    expect(() => parseGpx('<gpx></gpx>', 'a.gpx')).toThrow(/^a\.gpx: no point/);
    expect(() => parseGpx(trk([[91, 0]]))).toThrow(/point 1 has no lat and lon in range/);
    expect(() =>
      parseGpx(
        trk([
          [1, 1, '2026-11-20T10:00:05Z'],
          [1, 2, '2026-11-20T10:00:00Z'],
        ]),
      ),
    ).toThrow(/point 2 comes before the one ahead of it/);
  });
});

describe('set_device location with a route', () => {
  beforeEach(() => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-route-')));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    mkdirSync(keptRouteDir(), { recursive: true });
    writeFileSync(join(keptRouteDir(), 'walk.gpx'), WALK);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
  const placed = (d: FakeDevice) =>
    d.calls.filter((c) => c.name === 'setLocation').map((c) => c.args.join(','));

  it('plays each point at its time, says where it is, and stops at none', async () => {
    const d = new FakeDevice();
    const { call } = await connect(d);
    const file = join(keptRouteDir(), 'walk.gpx');
    const played = await call('set_device', { name: 'location', value: file });
    expect(played.text).toBe(
      "location: route walk.gpx, 3 points over 10 s, from 41.000000, 29.000000 to 41.002000, 29.000000; it stops at none, restore or the session's end",
    );
    expect(placed(d)).toEqual(['41,29']);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(placed(d)).toEqual(['41,29', '41.001,29']);
    expect((await call('set_device', { name: 'location' })).text).toBe(
      'location: route walk.gpx, 3 points, at point 2 of 3; none puts back the real one',
    );
    await call('set_device', { name: 'location', value: 'none' });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(placed(d)).toEqual(['41,29', '41.001,29']);
    expect(d.calls.some((c) => c.name === 'clearLocation')).toBe(true);
  });

  it('stops a route at restore, and a place fixed after it is the one that stays', async () => {
    const d = new FakeDevice();
    const { call } = await connect(d);
    await call('set_device', { name: 'location', value: join(keptRouteDir(), 'walk.gpx') });
    await call('set_device', { name: 'location', value: '40,28' });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(placed(d)).toEqual(['41,29', '40,28']);
    await call('set_device', { name: 'location', value: join(keptRouteDir(), 'walk.gpx') });
    expect((await call('set_device', { name: 'restore' })).text).toContain('restored location');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(placed(d)).toEqual(['41,29', '40,28', '41,29']);
  });

  it("fixes a command line's first point alone, and refuses a file outside the server's folders", async () => {
    const d = new FakeDevice();
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-cli-'));
    const { call } = await connect(d, {
      defaults: { storage: { remember: join(dir, 'cli.json') } },
      policy: { writeDirs: [] },
    });
    const first = await call('set_device', {
      name: 'location',
      value: join(keptRouteDir(), 'walk.gpx'),
    });
    expect(first.text).toMatch(
      /^location: 41\.000000, 29\.000000, the first point of route walk\.gpx, 3 points: a command line/,
    );
    await vi.advanceTimersByTimeAsync(10_000);
    expect(placed(d)).toEqual(['41,29']);
    writeFileSync(join(dir, 'away.gpx'), WALK);
    const away = await call('set_device', { name: 'location', value: join(dir, 'away.gpx') });
    expect(away.text).toMatch(
      /^POLICY_DENIED: .*away\.gpx is outside the folders this server reads and writes in/,
    );
    // a server started at the root of the disk reads no file of it
    vi.spyOn(process, 'cwd').mockReturnValue('/');
    const root = await call('set_device', { name: 'location', value: join(dir, 'away.gpx') });
    expect(root.text).toMatch(/^POLICY_DENIED: .*away\.gpx is outside the folders/);
    vi.restoreAllMocks();
  });

  it('reads a route in a folder --allow-write gives, in run_steps as alone, and a refusal names that folder', async () => {
    const given = mkdtempSync(join(tmpdir(), 'appdyno-given-'));
    writeFileSync(join(given, 'walk.gpx'), WALK);
    const { call } = await connect(new FakeDevice(), { policy: { writeDirs: [given] } });
    const r = await call('run_steps', {
      steps: [{ tool: 'set_device', name: 'location', value: join(given, 'walk.gpx') }],
      read: 'none',
    });
    expect(r.text).toMatch(/^1\. location: route walk\.gpx, 3 points over 10 s/);
    const elsewhere = mkdtempSync(join(tmpdir(), 'appdyno-elsewhere-'));
    writeFileSync(join(elsewhere, 'x.gpx'), WALK);
    const away = await call('set_device', { name: 'location', value: join(elsewhere, 'x.gpx') });
    expect(away.text).toMatch(/^POLICY_DENIED: .*x\.gpx is outside the folders/);
    expect(away.text).toContain(given);
  });
});
