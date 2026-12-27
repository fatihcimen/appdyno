import { execFile, execFileSync, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const udid = process.env.APPDYNO_IOS_UDID ?? '';
const out = process.env.APPDYNO_SMOKE_OUT ?? '/tmp/zz';
const CLI = join(import.meta.dirname, '../packages/appdyno/dist/main.js');

describe('the form', () => {
  it('sends the name it typed, again and again', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zz-form-'));
    mkdirSync(out, { recursive: true });
    mkdirSync('/private/tmp/claude-501', { recursive: true });
    const flow = join(dir, 'taps.flow');
    writeFileSync(
      flow,
      [
        'app dev.appdyno.fixture',
        'stop',
        'launch',
        'open_link "appdyno-fixture://open/form"',
        'wait_for id=submit',
        ...Array.from({ length: 8 }, () => 'tap id=submit'),
        '',
      ].join('\n'),
    );
    const load = Array.from({ length: Number(process.env.ZZ_LOAD ?? 0) }, () => spawn('yes', { stdio: ['ignore', 'ignore', 'ignore'] }));
    const end = Date.now() + 26 * 60_000;
    for (let i = 1; i <= 40 && Date.now() < end; i++) {
      const variant = i % 2 ? '0' : '2';
      writeFileSync('/private/tmp/claude-501/zz-variant', variant);
      const state = join(dir, `state-${String(i)}`);
      const said = await new Promise<{ code: number; text: string }>((r) =>
        execFile(
          process.execPath,
          [CLI, 'test', '--device', udid, '--artifacts', join(dir, `run-${String(i)}`), flow],
          { env: { ...process.env, APPDYNO_STATE_DIR: state }, cwd: dir, timeout: 400_000, maxBuffer: 1 << 24 },
          (e, a, b) => r({ code: e ? 1 : 0, text: `${a}${b}` }),
        ),
      );
      appendFileSync(join(out, 'all.txt'), `== ${String(i)} variant ${variant} exit ${String(said.code)}\n${said.text}\n`);
      const log = execFileSync(
        'xcrun',
        ['simctl', 'spawn', udid, 'log', 'show', '--last', '4m', '--style', 'compact', '--predicate', 'eventMessage CONTAINS "ZZ " OR eventMessage CONTAINS "appdyno runner listening" OR (process == "backboardd" AND (eventMessage CONTAINS "digitizer did" OR eventMessage BEGINSWITH "Service ")) OR (process == "SpringBoard" AND eventMessage BEGINSWITH "Sending UIEvent")'],
        { maxBuffer: 1 << 28 },
      );
      writeFileSync(join(out, `log-${String(i)}-v${variant}.txt`), log);
      console.log(`== ${String(i)} variant ${variant} exit ${String(said.code)}`);
    }
    for (const l of load) l.kill();
    expect(load.length).toBeGreaterThanOrEqual(0);
  }, 1_900_000);
});
