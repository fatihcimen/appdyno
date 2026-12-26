import { afterEach, expect, it, vi } from 'vitest';
import { servedVm, VM_CODE } from '@appdyno/testing/dart-vm.js';
import { elapsedSeconds, simDartVm } from '../src/sim-dart-vm.js';
import type { Simctl } from '../src/simctl.js';

vi.mock('@appdyno/core', async (actual) => ({
  ...(await actual<typeof import('@appdyno/core')>()),
  // the app's process has run for a minute and a half
  run: () => Promise.resolve({ stdout: '      01:30\n', stderr: '' }),
}));

const closing: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(closing.splice(0).map((c) => c()));
});

it("reads ps's elapsed time, of minutes, hours and days", () => {
  expect(elapsedSeconds('      01:30\n')).toBe(90);
  expect(elapsedSeconds('02:00:05')).toBe(7205);
  expect(elapsedSeconds('3-00:00:01')).toBe(3 * 86_400 + 1);
});

it("reaches the app's service on this Mac by the line its process logged in its first minutes, read once", async () => {
  const served = await servedVm();
  closing.push(served.close);
  const asked: string[][] = [];
  const simctl = {
    pid: () => Promise.resolve(42653),
    exec: (args: string[]) => {
      asked.push(args);
      return Promise.resolve(
        `Timestamp               Ty Process[PID:TID]\n2026-11-21 23:28:36.112 Df Runner[42653:527a1da] (Flutter) flutter: The Dart VM service is listening on http://127.0.0.1:${String(served.port)}/${VM_CODE}/\n`,
      );
    },
  } as unknown as Simctl;
  const reach = simDartVm(simctl, '0E3C1C4A-9B1E-4F7A-8D2C-5A6B7C8D9E0F');
  const about = await reach('dev.shop', (vm) => vm.about());
  expect(about.isolates).toEqual(['isolates/6075841658207027']);
  await reach('dev.shop', () => Promise.resolve());
  expect(asked).toHaveLength(1);
  const args = asked[0] ?? [];
  expect(args.slice(0, 4)).toEqual([
    'spawn',
    '0E3C1C4A-9B1E-4F7A-8D2C-5A6B7C8D9E0F',
    'log',
    'show',
  ]);
  expect(args.at(-1)).toBe(
    'processID == 42653 AND eventMessage CONTAINS "Dart VM service is listening"',
  );
  // from just before the process started, for five minutes
  const at = (flag: string) => Date.parse(String(args[args.indexOf(flag) + 1]).replace(' ', 'T'));
  expect(at('--end') - at('--start')).toBe(302_000);
});

it('says a debug build whose line is not in the log, with how to have it logged again', async () => {
  const simctl = {
    pid: () => Promise.resolve(7),
    exec: () => Promise.resolve('Timestamp               Ty Process[PID:TID]\n'),
  } as unknown as Simctl;
  await expect(
    simDartVm(simctl, '0E3C1C4A-9B1E-4F7A-8D2C-5A6B7C8D9E0F')('dev.shop', () => Promise.resolve()),
  ).rejects.toMatchObject({
    code: 'NOT_FOUND',
    hint: 'if it is a Flutter build, launch_app restart:true starts it again',
  });
});
