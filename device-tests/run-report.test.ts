import { execFile, execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RunRecord } from '@appdyno/flows';
import { assert, describe, expect, it } from 'vitest';
import { Adb, decodePng, readVideo } from './workspace.js';
import { untilWithin } from './until.js';

/**
 * A run's report with its videos, as a CI job leaves it, by the built command line on the fixture: the video of the file
 * that failed and of no other, the element it failed on outlined where the screen shows it, a packed copy with the
 * video left out, and no recorder left on the device after the run or after a Ctrl-C midway. On the device
 * APPDYNO_ANDROID_SERIAL or APPDYNO_IOS_UDID names.
 */
const APP = 'dev.appdyno.fixture';
const CLI = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));
const LONG_MS = 300_000;
/** The red an element is outlined in. */
const MARK = [255, 59, 48];

const targets = [
  ['android', process.env.APPDYNO_ANDROID_SERIAL ?? ''],
  ['ios', process.env.APPDYNO_IOS_UDID ?? ''],
] as const;

const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name));

/** Where two pictures of one size differ: each pixel there, and the box around them. */
function differ(a: Buffer, b: Buffer) {
  const [x, y] = [decodePng(a), decodePng(b)];
  assert(x && y?.width === x.width && y.height === x.height, 'two pictures of one size');
  const at: { x: number; y: number; rgb: number[] }[] = [];
  for (let i = 0; i < x.data.length; i += x.channels)
    if (x.data.subarray(i, i + 3).some((v, k) => v !== y.data[i + k]))
      at.push({
        x: (i / x.channels) % x.width,
        y: Math.floor(i / x.channels / x.width),
        rgb: [...y.data.subarray(i, i + 3)],
      });
  const xs = at.map((p) => p.x);
  const ys = at.map((p) => p.y);
  const box = {
    x0: Math.min(...xs),
    x1: Math.max(...xs),
    y0: Math.min(...ys),
    y1: Math.max(...ys),
  };
  return { at, box, width: x.width };
}

for (const [platform, serial] of targets)
  describe.skipIf(!serial)(`a run's report with its videos on ${platform}`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-report-'));
    const flows = join(dir, 'flows');
    mkdirSync(flows, { recursive: true });
    const env = { ...process.env, APPDYNO_STATE_DIR: join(dir, 'state') };
    const adb = new Adb();
    const until = untilWithin(60_000);

    const appdyno = (...args: string[]) =>
      new Promise<{ code: number; out: string }>((resolve) => {
        execFile(
          process.execPath,
          [CLI, ...args],
          { env, timeout: LONG_MS, maxBuffer: 1 << 24 },
          (e, out, err) =>
            resolve({ code: e ? ((e as { code?: number }).code ?? 1) : 0, out: `${out}${err}` }),
        );
      });
    const write = (folder: string, name: string, ...lines: string[]) => {
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, name), `${lines.join('\n')}\n`);
    };
    /** What still records the device: a simulator's recorder on this Mac, an emulator's on the device with its folder. */
    const recorders = async () =>
      platform === 'ios'
        ? execFileSync('ps', ['-Ao', 'pid,command'], { encoding: 'utf8' })
            .split('\n')
            .filter((l) => l.includes('recordVideo') && l.includes(serial))
        : (
            await adb.exec(
              serial,
              'pidof screenrecord; ls -d /data/local/tmp/appdyno/video-* 2>/dev/null; true',
            )
          )
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean);

    write(
      flows,
      'a-list.flow',
      `app ${APP}`,
      'stop',
      'launch',
      'open_link "appdyno-fixture://open/list"',
      'wait_for id=add_button',
    );
    // last, so that its screen is still there after the run to read where the button is
    write(
      flows,
      'c-form.flow',
      `app ${APP}`,
      'stop',
      'launch',
      'open_link "appdyno-fixture://open/form"',
      'type "pw-123456" id=password_input',
      'assert id=submit check=text equals="No such" timeoutMs=1000',
    );
    const artifacts = join(dir, 'on-failure');

    it(
      'keeps the video of the file that failed and of no other, and leaves no recorder running',
      async () => {
        const r = await appdyno(
          ...['test', flows, '--device', serial, '--artifacts', artifacts, '--video', 'on-failure'],
        );
        process.stderr.write(`--- ${platform} on-failure, exit ${r.code}\n${r.out}\n---\n`);
        expect(r.code).toBe(1);
        const run = JSON.parse(readFileSync(join(artifacts, 'run.json'), 'utf8')) as RunRecord;
        expect(run.cases.map((c) => [c.label, c.outcome])).toEqual([
          ['a-list.flow', 'passed'],
          ['c-form.flow', 'failed'],
        ]);
        const failed = run.cases.filter((c) => c.outcome === 'failed');
        const videos = filesUnder(artifacts).filter((f) => /^\.(mp4|mov)$/.test(extname(f)));
        expect(videos.map((f) => relative(artifacts, f)).sort()).toEqual(
          failed.map((c) => c.attempts[0]?.evidence.video).sort(),
        );
        const form = join(artifacts, String(failed.at(-1)?.attempts[0]?.evidence.video));
        expect(extname(form)).toBe(platform === 'ios' ? '.mov' : '.mp4');
        const v = await readVideo(form);
        expect(v.frames).toBeGreaterThan(0);
        // AVFoundation's reader decodes it, as a person's player would, where there is one: a Mac
        if (process.platform === 'darwin')
          expect(execFileSync('avmediainfo', [form], { encoding: 'utf8' })).toContain(
            'System support for decoding this track: Yes',
          );
        expect(run.contents.videos).toBe(videos.length);
        expect(readFileSync(join(artifacts, 'index.html'), 'utf8')).toContain(
          'A video is NOT painted over',
        );
        expect(await recorders()).toEqual([]);
        process.stderr.write(
          `${platform} video ${v.width}x${v.height} ${v.codec}, ${v.bytes} bytes, ${v.playsMs} ms; cases ${run.cases.map((c) => `${c.label} ${c.ms} ms`).join(', ')}\n`,
        );
      },
      LONG_MS,
    );

    it(
      'outlines the element the step failed on, where the device puts it',
      async () => {
        const run = JSON.parse(readFileSync(join(artifacts, 'run.json'), 'utf8')) as RunRecord;
        const e = run.cases.find((c) => c.label === 'c-form.flow')?.attempts[0]?.evidence;
        // a password typed in: the picture is painted, a PNG, and the marked one is that picture with its outline
        expect(e?.shot).toMatch(/c-form\.flow\/screen\.png$/);
        expect(e?.shotMarked).toMatch(/c-form\.flow\/screen-marked\.png$/);
        const { at, box, width } = differ(
          readFileSync(join(artifacts, String(e?.shot))),
          readFileSync(join(artifacts, String(e?.shotMarked))),
        );
        expect(at.length).toBeGreaterThan(0);
        expect(at.every((p) => p.rgb.every((v, k) => v === MARK[k]))).toBe(true);
        // where the device says the button is, in its own units, by the picture's scale
        const found = await appdyno(
          ...['read-screen', '--device', serial, '--json', '{"selector":{"id":"submit"}}'],
        );
        const [, cx, cy, w, h] =
          /([\d.]+),([\d.]+) ([\d.]+)x([\d.]+)/.exec(found.out)?.map(Number) ?? [];
        const listed = await appdyno(
          ...['list-devices', '--device', serial, '--json', '{"selected":true}'],
        );
        const units = Number(/screen ([\d.]+)x[\d.]+/.exec(listed.out)?.[1]);
        assert(cx !== undefined && cy !== undefined && w && h && units, found.out + listed.out);
        const k = width / units;
        const t = Math.max(2, Math.round(width / 200));
        const near = (got: number, want: number) =>
          expect(Math.abs(got - want)).toBeLessThanOrEqual(t + 2);
        near(box.x0, (cx - w / 2) * k - t);
        near(box.x1, (cx + w / 2) * k + t - 1);
        near(box.y0, (cy - h / 2) * k - t);
        near(box.y1, (cy + h / 2) * k + t - 1);
        process.stderr.write(
          `${platform} outline ${JSON.stringify(box)} of a ${width} px picture, button ${cx},${cy} ${w}x${h} of ${units} units\n`,
        );
      },
      LONG_MS,
    );

    it(
      'asks before packing a folder with a video, and packs it without when told',
      async () => {
        const asks = await appdyno('test', 'share', artifacts, '--zip', join(dir, 'all.zip'));
        expect(asks.code).toBe(2);
        expect(asks.out).toMatch(/\d videos?, NOT painted/);
        expect(asks.out).toContain('--without video');
        const zip = join(dir, 'no-video.zip');
        const packed = await appdyno(
          'test',
          'share',
          artifacts,
          '--zip',
          zip,
          '--without',
          'video',
        );
        expect(packed.code).toBe(0);
        const list = execFileSync('/usr/bin/unzip', ['-l', zip], { encoding: 'utf8' });
        expect(list).not.toMatch(/\.(mp4|mov)\b/);
        expect(list).toContain('screen-marked.png');
        expect(list).toContain('run.json');
      },
      LONG_MS,
    );

    it(
      'ends the recording and puts back what the run changed when a person stops it midway',
      async () => {
        const slow = join(dir, 'slow');
        write(
          slow,
          'a-list.flow',
          `app ${APP}`,
          'launch',
          'open_link "appdyno-fixture://open/list"',
        );
        write(
          slow,
          'b-wait.flow',
          `app ${APP}`,
          'setting dark_mode on',
          'launch',
          'wait_for text="Never there" timeoutMs=15000',
        );
        const dark = async () =>
          platform === 'ios'
            ? execFileSync('xcrun', ['simctl', 'ui', serial, 'appearance'], {
                encoding: 'utf8',
              }).trim() === 'dark'
            : (await adb.exec(serial, 'cmd uimode night')).includes('Night mode: yes');
        const was = await dark();
        const stopped = join(dir, 'stopped');
        const child = spawn(
          process.execPath,
          [CLI, 'test', slow, '--device', serial, '--artifacts', stopped, '--video', 'on-failure'],
          { env, stdio: ['ignore', 'pipe', 'pipe'] },
        );
        let out = '';
        child.stdout.on('data', (b: Buffer) => (out += b.toString()));
        child.stderr.on('data', (b: Buffer) => (out += b.toString()));
        const ended = new Promise<number | null>((resolve) => child.on('exit', resolve));
        try {
          // the second file has begun, under its recorder, in the dark mode it set
          await until('the second file', () => out.includes('ok   a-list.flow'));
          await until('its dark mode', dark);
          expect((await recorders()).length).toBeGreaterThan(0);
          child.kill('SIGINT');
          expect(await ended).toBe(130);
        } finally {
          child.kill('SIGKILL');
          process.stderr.write(`--- ${platform} stopped\n${out}\n---\n`);
        }
        expect(await recorders()).toEqual([]);
        expect(await dark()).toBe(was);
        // the stopped file's video, which its record never named, is asked about before it is packed
        const videos = filesUnder(stopped).filter((f) => /^\.(mp4|mov)$/.test(extname(f)));
        expect(videos.map((f) => relative(stopped, f))).toEqual([
          join(serial, 'b-wait.flow', `video.${platform === 'ios' ? 'mov' : 'mp4'}`),
        ]);
        const share = await appdyno('test', 'share', stopped, '--zip', join(dir, 'stopped.zip'));
        expect(share.code).toBe(2);
        expect(share.out).toContain('1 video, NOT painted');
      },
      LONG_MS,
    );
  });
