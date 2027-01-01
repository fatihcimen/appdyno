import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must, onMac, startOf, type MirrorStatus } from '@appdyno/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { writeMirrorFile, type MirrorFile } from '../src/mirror-state.js';
import { connect } from './tools/shared.js';

let window: ChildProcess;

/** A process that stands for the one with the window. */
beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-close-')));
  window = spawn('sleep', ['60'], { stdio: 'ignore' });
});
afterEach(() => {
  window.kill();
});

function showing(serial: string, more: Partial<MirrorFile> = {}) {
  const pid = must(window.pid, 'the window');
  const started = must(startOf(pid), 'its start');
  const status = { state: 'live' } as MirrorStatus;
  writeMirrorFile({ pid, started, session: 's', serial, status, ...more });
}

// the live window is a Mac's alone: anywhere else its tool says so before it looks for one
it.runIf(onMac())("ends the process of a device's own window", async () => {
  const t = await connect();
  showing(t.device.serial);
  const r = await t.textOf('show_mirror', { action: 'close' });
  expect(r).toEqual({ error: false, text: `closed the mirror of ${t.device.serial}` });
  expect(window.signalCode).toBe('SIGTERM');
});

it.runIf(onMac())(
  "leaves the hub's window open, whose process has every device in it",
  async () => {
    const t = await connect();
    showing(t.device.serial, { hub: true });
    const r = await t.textOf('show_mirror', { action: 'close' });
    expect(r.error).toBe(false);
    expect(r.text).toBe(
      `left open: ${t.device.serial} shows in the hub's window, which holds other devices too and is a person's to close`,
    );
    expect(window.signalCode).toBeNull();
  },
);
