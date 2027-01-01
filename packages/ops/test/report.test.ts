import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeviceProvider } from '@appdyno/core';
import { decodePng, encodePng, must } from '@appdyno/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ServerContext } from '../src/context.js';
import { DEFAULT_POLICY } from '../src/policy.js';
import { reportFor } from '../src/report.js';
import { ACT, defineOp, READ, reply, ToolError, type ToolAnnotations } from '../src/tool.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf } from '@appdyno/testing/calls.js';
import { madeFiles } from '@appdyno/testing/served-folder.js';

/** A package a call names, where a tool reads it. */
const P = madeFiles(['a.apk']);

const SECRET = 's3cr3t-pass';

function connect(device = new FakeDevice()) {
  const provider: DeviceProvider = {
    list: () =>
      Promise.resolve([{ serial: device.serial, state: 'device', ready: true, model: 'Fake' }]),
    handles: () => true,
    open: () => device,
  };
  const ctx = new ServerContext(
    { ...DEFAULT_POLICY, secrets: [SECRET], writeDirs: [tmpdir()] },
    [provider],
    {
      app: 'dev.app',
      storage: { measurements: mkdtempSync(join(tmpdir(), 'appdyno-measure-')) },
    },
  );
  const call = callerOf(ctx);
  return { ctx, call, device };
}

/** A device whose images are real PNGs: white, one pixel of tap units per pixel. */
class ImagingDevice extends FakeDevice {
  override screenshot(): ReturnType<FakeDevice['screenshot']> {
    const img = {
      width: 1080,
      height: 2400,
      channels: 3 as const,
      data: new Uint8Array(1080 * 2400 * 3).fill(255),
    };
    const data = encodePng(img);
    return Promise.resolve({ meta: { w: 1080, h: 2400, format: 'png', bytes: data.length }, data });
  }
}

describe('report', () => {
  let dir: string;
  beforeEach(() => {
    process.env.APPDYNO_STATE_DIR = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
    dir = join(mkdtempSync(join(tmpdir(), 'appdyno-report-')), 'session');
  });

  it('writes steps, screens and images, and loads nothing from anywhere', async () => {
    const { call } = connect();
    await call('record_session', { kind: 'report', action: 'start', dir });
    await call('tap_screen', { selector: { text: 'Form' } });
    await call('read_screen');
    const r = await call('record_session', { kind: 'report', action: 'stop' });
    expect(r.data).toMatchObject({ steps: 2, file: join(dir, 'index.html') });
    const html = readFileSync(join(dir, 'index.html'), 'utf8');
    expect(html).toContain('Content-Security-Policy');
    expect(html).toMatch(/>1<\/span>tap/);
    expect(html).toMatch(/>2<\/span>read_screen/);
    expect(html).toContain('Bilgiler');
    expect(readdirSync(join(dir, 'shots'))).toEqual(['0001.jpg']);
    expect(html).toContain('src="shots/0001.jpg"');
    expect(html).not.toMatch(/<script|<link|https?:\/\/|<iframe/i);
    // ended: nothing more is kept
    await expect(call('record_session', { kind: 'report', action: 'stop' })).rejects.toThrow(
      /no report is open/,
    );
  });

  it('a stop of a timeline that none began says so of a timeline, not of a report', async () => {
    const { call } = connect();
    await expect(
      call('record_session', { kind: 'timeline', action: 'stop' }),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: expect.stringMatching(/^no report is open on .+, and no timeline$/) as unknown,
      hint: 'record_session with action start, and kind report or timeline, begins one',
    });
  });

  it("writes over no page of a folder's own: an index.html there already is said", async () => {
    const { call } = connect();
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), 'kept');
    await expect(call('record_session', { kind: 'report', action: 'start', dir })).rejects.toThrow(
      /holds an index\.html already/,
    );
    await expect(call('record_session', { kind: 'report', action: 'write', dir })).rejects.toThrow(
      /holds an index\.html already/,
    );
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toBe('kept');
  });

  it('keeps what an install answered on the phone', async () => {
    const device = Object.assign(new FakeDevice(), {
      apps: { install: () => Promise.resolve(['passed a Play Protect warning for dev.app']) },
    });
    const { call } = connect(device);
    await call('record_session', { kind: 'report', action: 'start', dir });
    await call('manage_app', { action: 'install', path: `${P}/a.apk` });
    await call('record_session', { kind: 'report', action: 'stop' });
    for (const f of ['index.html', 'steps.jsonl'])
      expect(readFileSync(join(dir, f), 'utf8')).toContain(
        'passed a Play Protect warning for dev.app',
      );
  });

  it('keeps every element of a screen an answer folds', async () => {
    const device = new FakeDevice();
    const { call } = connect(device);
    device.screen = 'settings';
    await call('record_session', { kind: 'report', action: 'start', dir });
    await call('record_session', { kind: 'report', action: 'write' });
    const html = readFileSync(join(dir, 'index.html'), 'utf8');
    expect(html).toMatch(/10 elements/);
    expect(html).toContain('text &#34;Bluetooth&#34; 300,430');
    expect(html).not.toContain('folded in, by selector');
    device.screen = 'doubled';
    await call('record_session', { kind: 'report', action: 'write' });
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toMatch(
      /button &#34;General&#34; 540,350/,
    );
  });

  it('hides secrets in every text, and never writes what was typed', async () => {
    const { call, ctx } = connect();
    await call('record_session', { kind: 'report', action: 'start', dir });
    await call('tap_screen', { selector: { text: 'Form' } });
    await call('type_text', { selector: { text: 'Adınız' }, text: 'hidden-words' });
    await call('open_link', { url: `app://x?token=abc123&secret=${SECRET}` }).catch(
      () => undefined,
    );
    await ctx.end();
    const all =
      readFileSync(join(dir, 'index.html'), 'utf8') +
      readFileSync(join(dir, 'steps.jsonl'), 'utf8');
    expect(all).not.toContain(SECRET);
    expect(all).not.toContain('abc123');
    expect(all).not.toContain('hidden-words');
    expect(all).toContain('(12 characters)');
  });

  it('shows by its length what it does not know to name something, whatever the op', async () => {
    const { ctx, call } = connect();
    await call('record_session', { kind: 'report', action: 'start', dir });
    const made = (annotations: ToolAnnotations) =>
      reportFor(ctx).wrap(
        defineOp({
          name: 'new_op',
          title: 'x',
          description: 'x',
          input: z.object({}).loose(),
          output: z.object({}),
          annotations,
          run: () => Promise.resolve(reply('done', {})),
        }),
      );
    await made(ACT).handler({
      words: 'hidden-words',
      deep: { list: ['hidden-deep'] },
      app: 'dev.app',
      selector: { text: 'Form' },
    });
    await call('run_steps', {
      steps: [
        { tool: 'check_element', selector: { text: 'Form' }, timeoutMs: 300 },
        { tool: 'type_text', text: 'hidden-step', x: 5, y: 5 },
      ],
    });
    await call('run_flow', {
      action: 'run',
      file: '/no/such.flow',
      params: ['A=hidden-param'],
    }).catch(() => undefined);
    await made(READ).handler({ text: 'on the screen' });
    await call('record_session', { kind: 'report', action: 'stop' });
    const journal = readFileSync(join(dir, 'steps.jsonl'), 'utf8');
    for (const typed of ['hidden-words', 'hidden-deep', 'hidden-step', 'hidden-param'])
      expect(journal).not.toContain(typed);
    expect(journal).toContain('(12 characters)');
    for (const named of ['dev.app', '"text":"Form"', 'on the screen', '"tool":"check_element"'])
      expect(journal).toContain(named);
  });

  it('paints over an element that holds a secret, in the image too', async () => {
    const device = new ImagingDevice();
    const { call } = connect(device);
    device.screen = 'login';
    await call('record_session', { kind: 'report', action: 'start', dir });
    await call('tap_screen', { selector: { text: 'Add', index: 0 } });
    await call('record_session', { kind: 'report', action: 'write' });
    const name = must(readdirSync(join(dir, 'shots'))[0], 'a shot');
    expect(name).toBe('0001.png');
    const img = must(decodePng(readFileSync(join(dir, 'shots', name))), 'its image');
    const red = (x: number, y: number) => img.data[(y * img.width + x) * img.channels];
    expect(red(540, 950)).toBe(0); // the greeting holding the secret
    expect(red(540, 350)).toBe(0); // the password field
    expect(red(540, 150)).toBe(255); // a field holding neither
  });

  it('says at its head what the folder holds, and answers with the same counts', async () => {
    const device = new ImagingDevice();
    const { call } = connect(device);
    device.screen = 'login';
    device.logLines = ['drew the list'];
    await call('record_session', { kind: 'report', action: 'start', dir });
    await call('tap_screen', { selector: { text: 'Add', index: 0 } });
    const r = await call('record_session', { kind: 'report', action: 'write' });
    expect(r.data.contents).toMatchObject({
      shots: 1,
      painted: 1,
      videos: 0,
      trees: 1,
      logs: 1,
      crashes: 0,
      secretsListed: 1,
    });
    const html = readFileSync(join(dir, 'index.html'), 'utf8');
    expect(html).toContain('<h2>What this folder holds</h2>');
    expect(html).toContain('1 picture: painted over where');
    expect(html).toContain('1 screen tree, 1 log tail and 0 crash reports');
    expect(html).not.toContain('NOT painted');
  });

  it('leaves out an image it cannot paint over', async () => {
    const { call, device } = connect();
    device.screen = 'login';
    await call('record_session', { kind: 'report', action: 'start', dir });
    await call('tap_screen', { selector: { text: 'Add', index: 0 } });
    const r = await call('record_session', { kind: 'report', action: 'write' });
    expect(existsSync(join(dir, 'shots'))).toBe(true);
    expect(readdirSync(join(dir, 'shots'))).toEqual([]);
    expect(readFileSync(String(r.data.file), 'utf8')).not.toContain('<img');
  });

  it('writes a report of the screen as it is, with no start', async () => {
    const { call } = connect();
    const r = await call('record_session', { kind: 'report', action: 'write', dir });
    const html = readFileSync(String(r.data.file), 'utf8');
    expect(html).toContain('The screen now');
    expect(html).toContain('none kept');
    expect(existsSync(join(dir, 'shots', 'now.jpg'))).toBe(true);
  });

  it('refuses a second report, and writes the open one at the session end', async () => {
    const { call, ctx } = connect();
    await call('record_session', { kind: 'report', action: 'start', dir });
    await expect(
      call('record_session', { kind: 'report', action: 'start', dir }),
    ).rejects.toBeInstanceOf(ToolError);
    await call('tap_screen', { selector: { text: 'Form' } });
    expect(await ctx.end()).toEqual([]);
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toMatch(/>1<\/span>tap/);
  });
});
