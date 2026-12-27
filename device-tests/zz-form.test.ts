import { execFile, execFileSync } from 'node:child_process';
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
    const flow = join(dir, 'a-form.flow');
    writeFileSync(
      flow,
      [
        'app dev.appdyno.fixture',
        'param WHO',
        'secret PASSWORD_INPUT',
        'stop',
        'launch',
        'open_link "appdyno-fixture://open/form"',
        'type "${WHO}" id=name_input replace',
        'type "${PASSWORD_INPUT}" id=password_input',
        'tap id=submit',
        'assert id=result check=text equals="Sent: ${WHO}"',
        '',
      ].join('\n'),
    );
    const envFile = join(dir, 'ci.env');
    writeFileSync(envFile, 'WHO="Ayşe Yılmaz"\nPASSWORD_INPUT=hunter2-gizli\n');
    const bad: number[] = [];
    const end = Date.now() + 20 * 60_000;
    for (let i = 1; i <= 14 && Date.now() < end; i++) {
      const state = join(dir, `state-${String(i)}`);
      const said = await new Promise<{ code: number; text: string }>((r) =>
        execFile(
          process.execPath,
          [CLI, 'test', '--device', udid, '--artifacts', join(out, `run-${String(i)}`), '--env-file', envFile, flow],
          { env: { ...process.env, APPDYNO_STATE_DIR: state }, cwd: dir, timeout: 400_000, maxBuffer: 1 << 24 },
          (e, a, b) => r({ code: e ? 1 : 0, text: `${a}${b}` }),
        ),
      );
      if (said.code) bad.push(i);
      appendFileSync(join(out, 'all.txt'), `== ${String(i)} exit ${String(said.code)}\n${said.text}\n`);
      const log = execFileSync(
        'xcrun',
        ['simctl', 'spawn', udid, 'log', 'show', '--last', '4m', '--style', 'compact', '--predicate', 'eventMessage CONTAINS "ZZ " OR eventMessage CONTAINS "appdyno runner"'],
        { maxBuffer: 1 << 26 },
      );
      writeFileSync(join(out, `log-${String(i)}.txt`), log);
      console.log(`== ${String(i)} exit ${String(said.code)}`);
    }
    expect(bad).toEqual([]);
  }, 1_500_000);
});
