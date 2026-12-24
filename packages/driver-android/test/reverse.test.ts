import { describe, expect, it } from 'vitest';
import type { Adb } from '../src/adb.js';
import { AndroidSettings } from '../src/settings.js';

const SERIAL = 'emulator-5554';

/** adb with these ports of the device led to this Mac: a connection lost takes them all, as `adb reconnect` was seen to. */
function linked() {
  const ran: string[] = [];
  const ports = new Set<string>();
  const run = (args: string[]) => {
    const [, , verb, first = '', second = ''] = args;
    ran.push(args.slice(2).join(' '));
    if (verb !== 'reverse') return Promise.resolve('');
    if (first === '--list')
      return Promise.resolve([...ports].map((p) => `host-15 ${p}\n`).join('') + '\n');
    if (first === '--remove') ports.delete(`${second} ${second}`);
    else ports.add(`${first} ${second}`);
    return Promise.resolve('');
  };
  let held = ':0';
  const exec = (_: string, command: string) => {
    held = /^settings put global http_proxy '?([^' ]*)'?/.exec(command)?.[1] ?? held;
    return Promise.resolve(command.startsWith('settings get') ? held : '');
  };
  const adb = { run, exec } as unknown as Adb;
  return { settings: new AndroidSettings(adb, SERIAL), ran, lost: () => ports.clear() };
}

describe("a proxy on this Mac by the device's own port", () => {
  it('has its way made again where the connection that held it was lost, and says what that did', async () => {
    const { settings, ran, lost } = linked();
    await settings.set('proxy', '127.0.0.1:8080');
    expect(await settings.proxyAgain('127.0.0.1:8080')).toBeUndefined();
    expect(ran.filter((c) => c === 'reverse tcp:8080 tcp:8080')).toHaveLength(1);
    lost();
    expect(await settings.proxyAgain('127.0.0.1:8080')).toBe(
      "the device lost its way to appdyno's proxy, as a cable pulled takes it: what the app asked for meanwhile failed, and from now on goes through again",
    );
    expect(ran.filter((c) => c === 'reverse tcp:8080 tcp:8080')).toHaveLength(2);
    expect(await settings.proxyAgain('127.0.0.1:8080')).toBeUndefined();
  });

  it('is not asked of a proxy elsewhere, nor where the device goes by this one no more', async () => {
    const { settings, ran } = linked();
    expect(await settings.proxyAgain('10.0.0.2:8888')).toBeUndefined();
    expect(ran).toEqual([]);
    await settings.set('proxy', '127.0.0.1:8080');
    await settings.set('proxy', 'none');
    expect(await settings.proxyAgain('127.0.0.1:8080')).toBeUndefined();
    expect(ran.at(-1)).toBe('reverse --remove tcp:8080');
  });
});
