import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ServerContext } from '@appdyno/ops';
import { checkedOps, opCaller } from '@appdyno/testing/calls.js';
import { describe, expect, it } from 'vitest';
import { SUITE_POLICY } from './helpers.js';
import { androidProvider, iphoneProvider, simulatorProvider } from './workspace.js';

/**
 * a11y-core §5.3's bench, from an accessibility finding to the code that fixes it: open-source apps, one a toolkit
 * (SwiftUI, UIKit, Compose, Android views, and React Native and Flutter beside them), each with one finding planted on
 * a branch of its checkout and its fix on another. APPDYNO_A11Y_BENCH names a JSON file of rows (`Row`); nothing runs
 * without it. For each row the planted branch is built and its screen opened, which is not counted; then the loop an
 * agent runs is, call by call: `check_screen`, the fix (the fixed branch checked out, as an agent's edit), `manage_app
 * build_and_run`, the screen opened again where the row has a link, and `check_screen`. It writes each row's calls,
 * characters read, origin, API, whether the fix changed a file its key's words find, and the verdict to
 * APPDYNO_A11Y_BENCH_OUT, and holds each row to fewer calls and fewer characters than each of its baselines (1.4.0's
 * answer, and any other loop run by the same steps), the planted finding fixed, and its API where its origin is known.
 */
type Row = {
  name: string;
  platform: 'android' | 'ios';
  /** An emulator's or a phone's serial, or a simulator's or an iPhone's UDID. */
  device: string;
  /** An iPhone, driven by its runner; else a simulator. */
  phone?: boolean;
  app: string;
  /** A checkout of the app's source, with `planted` and `fixed` as refs in it. */
  source: string;
  planted: string;
  fixed: string;
  /** `manage_app` `build_and_run`'s arguments besides `action`: `path`, `scheme`, `configuration`. */
  build: Record<string, unknown>;
  /** A link that opens the screen with the finding, sent after each build. */
  open?: string;
  /** The planted finding: its rule, its key's value, the toolkit that drew it, and a word of the API to change. */
  rule: string;
  key: string;
  framework: string;
  api: string;
  /** What other loops took on this row, by the same steps. */
  baselines?: { name: string; calls: number; chars: number }[];
};

type Finding = {
  id: string;
  rule: string;
  key?: { value: string };
  origin?: { framework: string; by: string };
  fix?: { api: string; framework: string; alt?: string; grep?: string };
};

const file = process.env.APPDYNO_A11Y_BENCH ?? '';
const rows = file ? (JSON.parse(readFileSync(file, 'utf8')) as Row[]) : [];
const out =
  process.env.APPDYNO_A11Y_BENCH_OUT ?? join(tmpdir(), `a11y-fix-bench-${Date.now()}.json`);
const BUILD_MINUTES = 30 * 60_000;

const providerOf = (row: Row) =>
  row.platform === 'android'
    ? androidProvider()
    : row.phone
      ? iphoneProvider()
      : simulatorProvider();

describe.skipIf(!rows.length)(
  'from a finding to the code, on apps with one finding planted',
  () => {
    const results: unknown[] = [];

    it.each(rows.map((r) => [r.name, r] as const))(
      '%s: fixed in fewer calls and characters than each baseline',
      async (_, row) => {
        const git = (...args: string[]) =>
          execFileSync('git', ['-C', row.source, ...args], { encoding: 'utf8' });
        const was = git('rev-parse', '--abbrev-ref', 'HEAD').trim();
        // the build runs the project's own scripts with no one to ask, in its own checkout only
        const ctx = new ServerContext(
          { ...SUITE_POLICY, allowBuild: true, writeDirs: [tmpdir(), row.source] },
          [providerOf(row)],
          {
            device: row.device,
            app: row.app,
            storage: {
              measurements: mkdtempSync(join(tmpdir(), 'appdyno-measures-')),
              perf: mkdtempSync(join(tmpdir(), 'appdyno-perf-')),
            },
          },
        );
        const call = opCaller(checkedOps(ctx));
        const build = () => call('manage_app', { action: 'build_and_run', ...row.build });
        const open = () => (row.open ? call('open_link', { url: row.open }) : undefined);
        try {
          git('checkout', '--quiet', row.planted);
          expect((await build()).error).toBe(false);
          await open();

          let calls = 0;
          let chars = 0;
          const counted = async (r: Promise<{ error: boolean; text: string; data: unknown }>) => {
            const a = await r;
            calls++;
            chars += a.text.length;
            expect(a.error, a.text).toBe(false);
            return a;
          };
          const first = await counted(call('check_screen', { check: 'accessibility' }));
          const issues = (first.data as { issues: Finding[] }).issues;
          const planted = issues.find((f) => f.rule === row.rule && f.key?.value === row.key);
          expect(planted, first.text).toBeDefined();
          const { origin, fix } = planted ?? {};
          // where its key's words are written in the planted source, and whether the fix changed one of those files
          const words = fix?.grep?.split(' or ') ?? [row.key];
          const grep = (w: string) => {
            try {
              return git('grep', '-l', '-F', '-e', w, row.planted, '--');
            } catch {
              // git grep finds nothing with a status of 1
              return '';
            }
          };
          const found = words.flatMap((w) =>
            grep(w)
              .split('\n')
              .filter(Boolean)
              .map((l) => l.slice(row.planted.length + 1)),
          );
          const changed = git('diff', '--name-only', row.planted, row.fixed).split('\n');
          const rightFile = found.some((f) => changed.includes(f));
          const rightApi = git('diff', row.planted, row.fixed).includes(row.api);

          git('checkout', '--quiet', row.fixed);
          await counted(build());
          if (row.open) await counted(call('open_link', { url: row.open }));
          const again = await counted(call('check_screen', { check: 'accessibility' }));
          const fixed = new RegExp(`fixed [\\w ]*\\b${planted?.id ?? '-'}\\b`).test(again.text);

          const result = { row: row.name, calls, chars, origin, fix, rightFile, rightApi, fixed };
          results.push(result);
          writeFileSync(out, `${JSON.stringify(results, null, 2)}\n`);
          console.log(JSON.stringify(result));

          expect(fixed, again.text).toBe(true);
          expect(rightFile, `${words.join(' | ')} in ${changed.join(', ')}`).toBe(true);
          if (origin?.framework !== 'unknown') {
            expect(origin?.framework).toBe(row.framework);
            expect(fix?.api).toContain(row.api);
          } else expect(`${fix?.api ?? ''} ${fix?.alt ?? ''}`).toContain(row.api);
          for (const b of row.baselines ?? []) {
            expect(calls, b.name).toBeLessThan(b.calls);
            expect(chars, b.name).toBeLessThan(b.chars);
          }
        } finally {
          git('checkout', '--quiet', was);
          ctx.close();
        }
      },
      BUILD_MINUTES,
    );
  },
);
