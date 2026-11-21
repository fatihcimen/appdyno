import { DeviceError } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import type { Devicectl } from '../src/devicectl.js';
import { PhoneApps, PhoneSettings } from '../src/phone-manage.js';
import { awaitAppExit, endedSaid, signalOf } from '../src/phone-process.js';

const PHONE = '00008110-000000000000001E';
const APP = 'dev.app';
const EXE = 'file:///private/var/containers/Bundle/Application/A/Fixture.app/Fixture';

/**
 * A phone's process control as devicectl 651.32 answered it on iOS 27.2: a suspend is SIGSTOP, a resume SIGCONT, the
 * wait's end the signal that ended it; a process that is gone is refused, and so is a wait under 5 s.
 */
function phone(running = [501]) {
  const asked: string[] = [];
  const ctl = {
    udid: PHONE,
    pid: () =>
      running.length
        ? Promise.resolve(Math.max(...running))
        : Promise.reject(new DeviceError('APP_NOT_RUNNING', `${APP} is not running`)),
    pids: () => Promise.resolve([...running]),
    json: (args: string[]) => {
      const [, , verb] = args;
      const pid = Number(args[args.indexOf('--pid') + 1]);
      asked.push([verb, pid, ...args.slice(7)].join(' '));
      if (!running.includes(pid))
        return Promise.reject(
          new DeviceError('INTERNAL', `devicectl device process ${String(verb)}: No such process`),
        );
      const signal = { suspend: ['SIGSTOP', 17], resume: ['SIGCONT', 19] }[verb ?? ''];
      if (verb === 'awaitTermination')
        return Promise.resolve({
          result: {
            process: { processIdentifier: pid },
            terminationStatus: { terminatingSignal: 15 },
          },
        });
      return Promise.resolve({
        result: {
          process: { executable: EXE, processIdentifier: pid },
          signal: signal ? { name: signal[0], value: signal[1] } : { name: 'SIGTERM', value: 15 },
        },
      });
    },
  } as unknown as Devicectl;
  return { ctl, asked, running };
}

describe("an iPhone app's process", () => {
  it('reads suspended as this tool stopped it, and goes on with every process of the app', async () => {
    const { ctl, asked, running } = phone([501]);
    const settings = new PhoneSettings(ctl);
    expect(await settings.get('suspended', APP)).toBe('off');
    expect(await settings.set('suspended', 'on', APP)).toMatch(/^its process 501 is stopped/);
    expect(await settings.get('suspended', APP)).toBe('on');
    // a relaunch meanwhile: the stopped one is gone, and the new one runs
    running.splice(0, 1, 502);
    expect(await settings.get('suspended', APP)).toBe('off');
    running.push(501);
    await settings.set('suspended', 'on', APP);
    await settings.set('suspended', 'off', APP);
    expect(await settings.get('suspended', APP)).toBe('off');
    expect(asked).toEqual(['suspend 501', 'suspend 502', 'resume 502', 'resume 501']);
    await expect(settings.get('suspended')).rejects.toThrow("suspended is an app's: give app");
    await expect(settings.set('suspended', 'maybe', APP)).rejects.toThrow('on or off');
  });

  it('puts back where the process is gone, as a put back after a kill finds it', async () => {
    const { ctl, running } = phone([501]);
    const settings = new PhoneSettings(ctl);
    await settings.set('suspended', 'on', APP);
    running.length = 0;
    await settings.set('suspended', 'off', APP);
    expect(await settings.get('suspended', APP)).toBe('off');
  });

  it('takes a signal by its name, with SIG or not, or its number, and leaves stop and go to suspend', () => {
    expect(['SIGTERM', 'term', '15', 'usr1', 'SIGKILL'].map(signalOf)).toEqual([
      'SIGTERM',
      'SIGTERM',
      'SIGTERM',
      'SIGUSR1',
      'SIGKILL',
    ]);
    expect(() => signalOf('STOP')).toThrow('SIGSTOP and SIGCONT are suspend and resume');
    expect(() => signalOf('19')).toThrow('SIGSTOP and SIGCONT are suspend and resume');
    expect(() => signalOf('HUPP')).toThrow('signal: SIGHUP, SIGINT');
  });

  it('sends the signal to the newest process by the name devicectl takes', async () => {
    const { ctl, asked } = phone([501, 503]);
    expect(await new PhoneApps(ctl).signal(APP, 'term')).toBe('sent SIGTERM to dev.app (pid 503)');
    expect(asked).toEqual(['signal 503 --signal SIGTERM']);
  });

  it('says how the process ended, or that it still runs when the wait ends first', async () => {
    const { ctl, asked } = phone([501]);
    expect(await awaitAppExit(ctl, APP, 2_000)).toBe(
      'dev.app (pid 501) ended by signal 15 (SIGTERM)',
    );
    expect(asked).toEqual(['awaitTermination 501 --timeout 5']);
    expect(endedSaid(APP, 7, { result: { terminationStatus: { exitCode: 0 } } })).toBe(
      'dev.app (pid 7) exited with status 0',
    );
    const late = phone([501]);
    late.ctl.json = () => Promise.reject(new DeviceError('TIMEOUT', 'took over 50000 ms'));
    expect(await awaitAppExit(late.ctl, APP, 40_000)).toBe(
      'dev.app (pid 501) still runs after 40 s',
    );
  });
});
