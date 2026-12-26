import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { iosScreen } from '@appdyno/driver-apple';
import { SIGN_UP } from '@appdyno/testing/design-frames.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { toolStep } from '../src/flow/tool-steps.js';
import { connect } from './driving/shared.js';

/** The sign-up frame, with its faint hint and its small close button, as a file a tool reads. */
const signUp = () => {
  const file = join(mkdtempSync(join(tmpdir(), 'appdyno-design-')), 'sign-up.json');
  writeFileSync(file, JSON.stringify(SIGN_UP));
  return file;
};

describe("check_screen accessibility of a design's frame", () => {
  it('judges the frame in place of the screen, the faint text and the small target alone found, by their nodes', async () => {
    const d = Object.assign(new FakeDevice(), { platform: 'ios', platformScreen: iosScreen });
    const audit = vi.spyOn(d, 'audit');
    const { call } = await connect(d);
    const design = signUp();
    // the device selected an iPhone, nothing started on it: a frame is in pt, by Apple's guidance
    const r = await call('check_screen', { check: 'accessibility', design });
    expect(r.error, r.text).toBe(false);
    const lines = r.text.split('\n');
    expect(lines[0]).toMatch(
      /^WCAG 2\.2 AA, design frame "Sign up" 393×852 pt: 1 failed, 0 for a person; \d+ of \d+ criteria tested/,
    );
    expect(lines[1]).toMatch(
      /^F \w{4} 1\.4\.3 certain 2\.67\d*:1 #9E9E9E on #FFFFFF node 1:3 "We never share your email"$/,
    );
    expect(r.text).toContain('also: platform 1 (under 44 pt: node 1:6)');
    expect(r.data).toMatchObject({ engine: 'design', failed: 1, cantTell: 0 });
    expect(
      (r.data.issues as { rule: string; key?: { value: string } }[]).map((i) => [
        i.rule,
        i.key?.value,
      ]),
    ).toEqual([
      ['text-contrast', '1:3'],
      ['target-size', '1:6'],
    ]);
    expect(audit).not.toHaveBeenCalled();
    // an Android one in use: in dp, by Android's guidance; and its screen never audited
    const android = new FakeDevice();
    const audited = vi.spyOn(android, 'audit');
    const on = await connect(android);
    await on.call('read_screen');
    const dp = await on.call('check_screen', { check: 'accessibility', design });
    expect(dp.text.split('\n')[0]).toMatch(/^WCAG 2\.2 AA, design frame "Sign up" 393×852 dp: /);
    expect(dp.text).toContain('also: platform 1 (under 48 dp: node 1:6)');
    expect(audited).not.toHaveBeenCalled();
  });

  it("refuses with design what is a screen's, a setting, a folder or a baseline, and node with no design", async () => {
    const { call } = await connect(new FakeDevice());
    const design = signUp();
    for (const [more, word] of [
      [{ settings: ['text'] }, 'settings'],
      [{ dir: join(tmpdir(), 'scan') }, 'dir'],
      [{ baseline: join(tmpdir(), 'a11y.json') }, 'baseline'],
    ] as const) {
      const r = await call('check_screen', { check: 'accessibility', design, ...more });
      expect(r.text).toMatch(new RegExp(`^INVALID_ARGUMENT: ${word} does not go with design`));
    }
    expect((await call('check_screen', { check: 'accessibility', node: '1:2' })).text).toMatch(
      /^INVALID_ARGUMENT: node does not go with a screen/,
    );
  });

  it('is no step of a recorded flow: it judges no screen', () => {
    expect(
      toolStep('check_screen')({ check: 'accessibility', design: '/tmp/sign-up.json' }, {}),
    ).toBe(undefined);
  });
});
