import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { deviceKind, RUNS, SEEN, seenLine, seenOn, type DeviceKind } from '../src/path-verified.js';
import { paths } from '../src/paths.js';

const root = join(import.meta.dirname, '../../..');
const page = readFileSync(join(root, 'docs/reference/tools-tested.md'), 'utf8');

/** A section of the page, from its heading to the next of its level. */
const section = (heading: string) => {
  const start = page.indexOf(`\n## ${heading}\n`);
  if (start < 0) return undefined;
  const end = page.indexOf('\n## ', start + 1);
  return page.slice(start, end < 0 ? undefined : end);
};

/** What a suite takes to run on each kind of device. */
const RUNS_ON: Record<DeviceKind, RegExp> = {
  simulator: /APPDYNO_IOS_UDID/,
  emulator: /APPDYNO_ANDROID_SERIAL/,
  iphone: /APPDYNO_IPHONE_UDID|\bIPHONE\b/,
  'android phone': /APPDYNO_ANDROID_SERIAL/,
};

describe('where each capability was run', () => {
  it('is a section of the tested page, of that date, for each kind of device', () => {
    for (const run of Object.values(RUNS)) {
      const text = section(run.section);
      expect(text, run.section).toBeDefined();
      expect(text).toContain(run.date);
      if (run.every) expect(text).toContain(run.every);
    }
  });

  it('names only a suite there is, and that the section ran', () => {
    for (const [capability, kinds] of Object.entries(SEEN))
      for (const [kind, suite] of Object.entries(kinds)) {
        const run = RUNS[kind as DeviceKind];
        const file = join(root, `device-tests/${suite}.test.ts`);
        expect(existsSync(file), suite).toBe(true);
        // a suite that runs on that kind of device: what a section that names no suite cannot say
        expect(readFileSync(file, 'utf8'), `${suite} on ${kind}`).toMatch(
          RUNS_ON[kind as DeviceKind],
        );
        const text = section(run.section) ?? '';
        expect(
          text.includes(`\`${suite}\``) || (run.every && text.includes(run.every)),
          `${capability} on ${kind}`,
        ).toBeTruthy();
      }
  });

  it('has a capability for each step that names one', () => {
    const named = paths.flatMap((p) =>
      p.steps.flatMap((st) => (typeof st.needs === 'string' ? [st.needs] : [])),
    );
    for (const c of named) expect(SEEN[c]).toBeDefined();
  });

  it('says verified where a run is recorded, and supported where none is', () => {
    expect(seenOn('flight', 'emulator')).toEqual({
      suite: 'timeline',
      section: '1.3.0 on the emulators',
      date: '2026-11-17',
    });
    expect(seenLine('flight', 'iphone')).toBe(
      'the flight recorder: supported, not yet run on an iPhone',
    );
    expect(seenLine('record', 'iphone')).toBe(
      'recording a flow: verified on an iPhone, 2026-11-17',
    );
  });

  it('tells the kind of a listed device by how it is listed', () => {
    expect(deviceKind('phone', 'ios')).toBe('iphone');
    expect(deviceKind('phone', 'android')).toBe('android phone');
    expect(deviceKind('emulator', 'android')).toBe('emulator');
  });
});
