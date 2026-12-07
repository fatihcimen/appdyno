import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { must, startOf } from '@appdyno/core';
import {
  bringForward,
  focusAsked,
  liveMirror,
  liveMirrors,
  type MirrorFile,
  writeMirrorFile,
} from '../src/mirror-state.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-focus-')));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

/** A window's parent as another process finds it: here a child that the signal ends, as no handler holds it. */
function windowOf(serial: string) {
  const child = spawn('/bin/sleep', ['30']);
  const ended = new Promise<string | null>((done) =>
    child.on('exit', (_code, signal) => done(signal)),
  );
  const file = { pid: must(child.pid, 'pid'), serial } as MirrorFile;
  return { file, ended };
}

it('names the device a window is asked forward for, once, beside the signal its parent hears', async () => {
  const { file, ended } = windowOf('A');
  bringForward(file);
  expect(await ended).toBe('SIGUSR2');
  // a hub's window holds several devices: the one asked for is the one it brings forward
  expect(focusAsked('B')).toBe(false);
  expect(focusAsked('A')).toBe(true);
  expect(focusAsked('A')).toBe(false);
});

it('takes an ask its window never heard for none, once it is old', async () => {
  const { file, ended } = windowOf('A');
  vi.useFakeTimers({ toFake: ['Date'] });
  bringForward(file);
  await ended;
  vi.setSystemTime(Date.now() + 5_000);
  expect(focusAsked('A')).toBe(false);
});

it("finds a hub's device kept ready out of sight by its name, and leaves it out of the windows listed", () => {
  const status = { state: 'live' as const, since: 0, inputDropped: 0, inputFailed: 0 };
  const own = { pid: process.pid, started: startOf(process.pid), session: 's', status };
  writeMirrorFile({ ...own, serial: 'A' });
  writeMirrorFile({ ...own, serial: 'B', kept: true });
  // a question or a window asked for on B reaches the hub, which brings B forward; a list of windows is what a person sees
  expect(liveMirror('B')?.kept).toBe(true);
  expect(liveMirrors().map((m) => m.serial)).toEqual(['A']);
});
