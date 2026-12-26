import { afterEach, expect, it } from 'vitest';
import { servedVm, VM_CODE } from '@appdyno/testing/dart-vm.js';
import type { Adb } from '../src/adb.js';
import { androidDartVm } from '../src/dart-vm.js';

/** What logcat kept of the app's tag as the emulator's build started, its VM service's line among it. */
const LOGGED = (port: number) => `pid=3139
--------- beginning of main
11-21 23:11:50.572  3139  3323 I flutter : [IMPORTANT:flutter/shell/platform/android/android_context_gl_impeller.cc(105)] Using the Impeller rendering backend (OpenGLES).
11-21 23:11:50.676  3139  3330 I flutter : The Dart VM service is listening on http://127.0.0.1:${String(port)}/${VM_CODE}/
`;

const closing: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(closing.splice(0).map((c) => c()));
});

/** A device whose app logged `log`, and whose forwards reach the recorded service on this Mac; what it was told. */
async function device(log: (port: number) => string, runAs = '') {
  const served = await servedVm();
  closing.push(served.close);
  const told: string[] = [];
  const adb = {
    exec: (_serial: string, command: string) => {
      told.push(command);
      return Promise.resolve(command.startsWith('run-as') ? runAs : log(41205));
    },
    run: (args: string[]) => {
      told.push(args.join(' '));
      return Promise.resolve(args.includes('--remove') ? '' : `${String(served.port)}\n`);
    },
  } as unknown as Adb;
  return { reach: androidDartVm(adb, 'emulator-5740'), told };
}

it("reaches the app's service by the port its log names, forwarded for the call and taken back", async () => {
  const { reach, told } = await device(LOGGED);
  const isolates = await reach('dev.shop', async (vm) => (await vm.about()).isolates);
  expect(isolates).toEqual(['isolates/6075841658207027']);
  expect(told).toEqual([
    `pid=$(pidof 'dev.shop'); echo "pid=$pid"; [ -n "$pid" ] && logcat -d --pid=$pid -s flutter:I`,
    '-s emulator-5740 forward tcp:0 tcp:41205',
    expect.stringMatching(/^-s emulator-5740 forward --remove tcp:\d+$/),
  ]);
});

it('keeps an address once read, as the line goes when the log fills', async () => {
  const { reach } = await device(LOGGED);
  await reach('dev.shop', () => Promise.resolve());
  const gone = await device(() => 'pid=3139\n');
  // the same device and process, read by another reach of it
  await expect(reach('dev.shop', () => Promise.resolve('read'))).resolves.toBe('read');
  await expect(gone.reach('dev.shop', () => Promise.resolve('read'))).resolves.toBe('read');
});

it('says a release build apart from a debug build whose line has gone, and an app that does not run', async () => {
  const release = await device(() => 'pid=4242\n', 'run-as: package not debuggable: dev.shop');
  await expect(release.reach('dev.shop', () => Promise.resolve())).rejects.toMatchObject({
    code: 'UNSUPPORTED',
  });
  const debug = await device(() => 'pid=4243\n');
  await expect(debug.reach('dev.shop', () => Promise.resolve())).rejects.toMatchObject({
    code: 'NOT_FOUND',
    hint: 'if it is a Flutter build, launch_app restart:true starts it again',
  });
  const stopped = await device(() => 'pid=\n');
  await expect(stopped.reach('dev.shop', () => Promise.resolve())).rejects.toMatchObject({
    code: 'APP_NOT_RUNNING',
  });
});
