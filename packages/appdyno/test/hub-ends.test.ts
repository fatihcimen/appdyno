import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hostCan } from '@appdyno/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STOP_MS } from '../src/lifetime.js';
import { childFile } from './child-file.js';

const dir = mkdtempSync(join(tmpdir(), 'appdyno-hub-ends-'));
const hub = join(dir, 'hub.mjs');

beforeAll(() => childFile('test/hub-ends.child.ts', hub));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

// the hub is a Mac's, and this is a process of its own
describe.runIf(hostCan('hub'))('a hub whose window has closed', () => {
  it('ends, whatever it started is still under way', async () => {
    const child = spawn(process.execPath, [hub], { stdio: ['ignore', 'pipe', 'inherit'] });
    let said = '';
    child.stdout.on('data', (chunk) => (said += String(chunk)));
    const began = Date.now();
    const ended = await new Promise<number | null>((resolve) => {
      const late = setTimeout(() => {
        child.kill('SIGKILL');
        resolve(null);
      }, STOP_MS + 10_000);
      child.once('exit', (code) => {
        clearTimeout(late);
        resolve(code);
      });
    });
    expect(said).toContain('closed');
    expect(ended).toBe(0);
    expect(Date.now() - began).toBeLessThan(STOP_MS + 5_000);
  }, 30_000);
});

describe.runIf(hostCan('hub'))('a hub that an app started', () => {
  const standing = async (...args: string[]) => {
    const child = spawn(process.execPath, [hub, ...args], { stdio: ['pipe', 'pipe', 'inherit'] });
    let said = '';
    await new Promise<void>((resolve) => {
      child.stdout.on('data', (chunk) => {
        said += String(chunk);
        if (said.includes('stands')) resolve();
      });
    });
    const ended = new Promise<number | null>((resolve) => child.once('exit', resolve));
    return { child, ended, said: () => said };
  };
  const within = (ended: Promise<number | null>, ms: number) =>
    Promise.race([ended, new Promise<string>((r) => setTimeout(() => r('still up'), ms))]);

  it('closes its window as that app goes, however it went', async () => {
    const { child, ended, said } = await standing('--end-with-parent');
    // what the system does with the pipe of an app that was killed
    child.stdin.end();
    expect(await within(ended, 10_000)).toBe(0);
    expect(said()).toContain('closed');
  }, 30_000);

  it('started from a terminal, leaves its stdin alone', async () => {
    const { child, ended } = await standing('--focus');
    child.stdin.end();
    expect(await within(ended, 1_500)).toBe('still up');
    child.kill('SIGTERM');
    expect(await ended).toBe(0);
  }, 30_000);
});
