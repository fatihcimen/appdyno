import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { must } from '@appdyno/core';
import { parseIps, phoneCrashes } from '../src/crashes.js';
import type { Devicectl } from '../src/devicectl.js';
import { appKills, jetsamFiles, killedSaid } from '../src/jetsam.js';

const PHONE = '00008110-000000000000001E';
const APP = 'dev.app';
const URL = 'file:///private/var/containers/Bundle/Application/A/Fixture.app/';

/** A process's entry as iOS 27.2 writes it in a jetsam report, cut to what is read and what tells it apart. */
const entry = (name: string, more: Record<string, unknown>) => ({
  uuid: '00000000-0000-0000-0000-000000000000',
  states: ['suspended'],
  rpages: 200,
  pid: 400,
  coalition: 1,
  lifetimeMax: 210,
  name,
  ...more,
});

/**
 * A jetsam report in the shape the phone wrote one: its header line, then every process on the phone, only the ended
 * ones with a reason, its page size under memoryStatus. The names are made up; a report's own are other apps'.
 */
const REPORT = [
  JSON.stringify({
    bug_type: '298',
    timestamp: '2026-11-21 17:46:53.00 +0300',
    os_version: 'iPhone OS 27.2 (24B119)',
    incident_id: '00000000-0000-0000-0000-000000000001',
  }),
  JSON.stringify({
    bug_type: '298',
    date: '2026-11-21 17:46:53.40 +0300',
    largestProcess: 'Fixture',
    memoryStatus: { pageSize: 16_384, compressorSize: 1 },
    processes: [
      entry('Fixture', {
        states: ['frontmost'],
        rpages: 196_608,
        reason: 'per-process-limit',
        pid: 501,
      }),
      entry('FixtureWidgetExtensionWithALongN', { rpages: 1_280, reason: 'per-process-limit' }),
      entry('somedaemond', { reason: 'vm-pageshortage', pid: 77 }),
      entry('Another App', { states: ['frontmost'], rpages: 9_000 }),
      // the app's name, not ended: a process this report does not say was ended for memory
      entry('Fixture', { pid: 499 }),
    ],
  }),
].join('\n');

const EXTENSIONS = { FixtureWidgetExtensionWithALongName: 'dev.app.widget' };

describe("an iPhone's jetsam reports", () => {
  it("keeps the app's ended entries alone, each as a report of its own, and its extension's by the build", () => {
    const kills = appKills(REPORT, APP, 'Fixture', EXTENSIONS);
    expect(kills.map((k) => k.process)).toEqual(['Fixture', 'FixtureWidgetExtensionWithALongN']);
    for (const k of kills) {
      expect(k.text).not.toMatch(/somedaemond|Another App|pid":499/);
      expect(k.text.split('\n')).toHaveLength(2);
    }
    const [own, widget] = kills.map((k) => must(parseIps(k.text), 'a report'));
    expect(own).toMatchObject({
      bundle: APP,
      at: '2026-11-21 17:46:53.00 +0300',
      reason: 'killed for memory: per-process-limit, 3072 MB, in front',
    });
    expect(own?.time).toBe(Date.parse('2026-11-21 17:46:53.40 +0300'));
    expect(widget).toMatchObject({
      bundle: 'dev.app.widget',
      reason: 'killed for memory: per-process-limit, 20 MB, in the background',
    });
    // without the build, an extension is not known to be the app's
    expect(appKills(REPORT, APP, 'Fixture').map((k) => k.process)).toEqual(['Fixture']);
    expect(appKills('not a report', APP, 'Fixture')).toEqual([]);
  });

  it('says what an entry with no reason does not', () => {
    expect(killedSaid({ processes: [{ name: 'Fixture' }] })).toBeUndefined();
    expect(killedSaid({ pageSize: 4_096, processes: [{ reason: 'highwater', rpages: 512 }] })).toBe(
      'killed for memory: highwater, 2 MB, in the background',
    );
  });

  it('are found by their name and type, since a time', () => {
    const file = (relativePath: string, bug: string, at: string) => ({
      relativePath,
      metadata: { lastModDate: at, extendedAttributes: { bug_type: bug } },
    });
    const files = [
      file('JetsamEvent-2026-11-21-174653.ips', '298', '2026-11-21T14:46:53.000Z'),
      file('Retired/JetsamEvent-2026-11-20-211649.ips', '298', '2026-11-20T18:16:49.000Z'),
      file('Fixture-2026-11-21-174653.ips', '309', '2026-11-21T14:46:53.000Z'),
    ];
    expect(jetsamFiles(files, { app: APP, limit: 5 }).map((f) => f.relativePath)).toEqual([
      'JetsamEvent-2026-11-21-174653.ips',
      'Retired/JetsamEvent-2026-11-20-211649.ips',
    ]);
    const since = Date.parse('2026-11-21T00:00:00.000Z');
    expect(jetsamFiles(files, { app: APP, limit: 5, since }).map((f) => f.relativePath)).toEqual([
      'JetsamEvent-2026-11-21-174653.ips',
    ]);
  });

  describe('read with the crash reports', () => {
    let crashDir: string;
    beforeEach(() => {
      const state = mkdtempSync(join(tmpdir(), 'appdyno-jetsam-'));
      vi.stubEnv('APPDYNO_STATE_DIR', state);
      crashDir = join(state, 'crashes', PHONE);
    });
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    /** The phone's folder: one jetsam report, as `devicectl device info files` listed it. */
    const phone = () => {
      const pulled: string[] = [];
      const ctl = {
        udid: PHONE,
        app: () => Promise.resolve({ bundleIdentifier: APP, url: URL }),
        json: (args: string[]) => {
          if (args[1] === 'info')
            return Promise.resolve({
              result: {
                files: [
                  {
                    relativePath: 'JetsamEvent-2026-11-21-174653.ips',
                    metadata: {
                      lastModDate: new Date().toISOString(),
                      extendedAttributes: { LogType: '298_LOW_PRIORITY', bug_type: '298' },
                    },
                  },
                ],
              },
            });
          const of = (flag: string) => must(args[args.indexOf(flag) + 1], flag);
          pulled.push(of('--source'));
          writeFileSync(of('--destination'), REPORT);
          return Promise.resolve({});
        },
      } as unknown as Devicectl;
      return { ctl, pulled };
    };

    it("answers why the app vanished, keeps no other process's line, and copies a report once", async () => {
      const { ctl, pulled } = phone();
      const a = await phoneCrashes(ctl, { app: APP, limit: 5, own: true }, EXTENSIONS);
      expect(a.reports.map((r) => r.reason)).toEqual([
        'killed for memory: per-process-limit, 3072 MB, in front',
      ]);
      const second = phone();
      const all = await phoneCrashes(second.ctl, { app: APP, limit: 5 }, EXTENSIONS);
      expect(second.pulled).toEqual([]);
      expect(all.reports.map((r) => r.reason).sort()).toEqual([
        'killed for memory: per-process-limit, 20 MB, in the background, in its extension dev.app.widget',
        'killed for memory: per-process-limit, 3072 MB, in front',
      ]);
      expect(pulled).toEqual(['JetsamEvent-2026-11-21-174653.ips']);
      const kept = readdirSync(crashDir).filter((n) => n.endsWith('.ips'));
      expect(kept.sort()).toEqual([
        'JetsamEvent-2026-11-21-174653-Fixture.ips',
        'JetsamEvent-2026-11-21-174653-FixtureWidgetExtensionWithALongN.ips',
      ]);
      for (const n of kept)
        expect(readFileSync(join(crashDir, n), 'utf8')).not.toMatch(/somedaemond|Another App/);
      // the report itself went with the folder it was copied into
      expect(readdirSync(crashDir).some((n) => n.startsWith('.part-'))).toBe(false);
    });
  });
});
