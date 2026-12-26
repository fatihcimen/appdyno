import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { memory } from '../src/perf/memory.js';
import type { PerfDevice } from '../src/perf/shared.js';

const MEMINFO = readFileSync(
  new URL('./fixtures/android/android-meminfo.txt', import.meta.url),
  'utf8',
);

it("tells the app's other processes, whose memory is not in the reading", async () => {
  const read = (ps: string) => {
    const said = `${MEMINFO}\n==others==\n${ps}`;
    const d = { shell: () => Promise.resolve(said) } as unknown as PerfDevice;
    return memory(d, 'com.example.app');
  };
  expect((await read('com.example.app:gpu\ncom.example.app:tab_2\n')).value).toMatchObject({
    others: ['gpu', 'tab_2'],
  });
  expect((await read('')).value).not.toHaveProperty('others');
  // another app whose name ends in this one's is no process of it
  expect((await read('org.com.example.app:remote\n')).value).not.toHaveProperty('others');
});

it("names a web view's page process by the app it runs for, only where the others are asked for", async () => {
  const page = 'com.google.android.webview:sandboxed_process0:org.chromium.content.app.Service0:';
  // as Android 16 lists them: the page of this app, of two others, and a crash handler under the app's own process
  const records = [
    '21438:com.example.app/u0a350',
    `22101:${page}0/u0a350i199`,
    `27012:${page}0/u0a160i155`,
    `27621:${page}2/u0a35i183`,
    '14784:com.google.android.webview:webview_service/u0a203',
    '21700:com.example.app:sandboxed_process1:org.example.Page1/u0a350i200',
    '21531:21438:libcrashpad_handler.so/u0a350',
  ];
  const asked: string[] = [];
  const d = {
    shell: (cmd: string) => {
      asked.push(cmd);
      return Promise.resolve(
        `${MEMINFO}\n==others==\ncom.example.app:sandboxed_process1:org.example.Page1\n==records==\n${records.map((x) => `ProcessRecord{1da ${x}`).join('\n')}\n`,
      );
    },
  } as unknown as PerfDevice;
  expect((await memory(d, 'com.example.app', { others: true })).value.others).toEqual([
    'sandboxed_process1:org.example.Page1',
    'com.google.android.webview:sandboxed_process0',
  ]);
  expect(asked.at(-1)).toContain('dumpsys activity processes');
  await memory(d, 'com.example.app');
  expect(asked.at(-1)).not.toContain('dumpsys activity processes');
});
