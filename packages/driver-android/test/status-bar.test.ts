import { describe, expect, it } from 'vitest';
import { AndroidStatusBar, DRAWN_ONLY } from '../src/status-bar.js';

/** SystemUI's demo mode as an emulator with API 37 answered: its state read from SystemUI's dump, the setting beside. */
function device(allowed = '0') {
  const s = { allowed, demo: false, clock: '' };
  const sent: string[] = [];
  const one = (c: string) => {
    sent.push(c);
    if (c.startsWith('dumpsys activity service com.android.systemui'))
      return `    DemoModeController state -\n      isInDemoMode=${String(s.demo)}\n`;
    if (c === 'settings get global sysui_demo_allowed') return `${s.allowed}\n`;
    const put = /^settings (put|delete) global sysui_demo_allowed ?(\w*)$/.exec(c);
    if (put) s.allowed = put[1] === 'delete' ? 'null' : (put[2] ?? '');
    const demo = /^am broadcast -a com\.android\.systemui\.demo -e command (\w+)(.*)$/.exec(c);
    // demo mode comes only where it is allowed
    if (demo?.[1] === 'enter' && s.allowed === '1') s.demo = true;
    // and leaves it only while it is allowed, as SystemUI does
    if (demo?.[1] === 'exit' && s.allowed === '1') s.demo = false;
    if (demo?.[1] === 'clock') s.clock = /hhmm (\d+)/.exec(demo[2] ?? '')?.[1] ?? '';
    return '';
  };
  const sh = (command: string) => Promise.resolve(command.split('; ').map(one).join(''));
  return { bar: new AndroidStatusBar(sh), s, sent };
}

describe("Android's status bar, still", () => {
  it('fixes it at 9:41 with all else full, and puts the setting that allows it back as it was', async () => {
    const { bar, s, sent } = device();
    const was = await bar.get();
    expect(was).toBe('off (allowed 0)');
    expect(await bar.set('on')).toBe(DRAWN_ONLY);
    expect([await bar.get(), s.clock]).toEqual(['on', '0941']);
    expect(sent.some((c) => c.includes('-e level 100 -e plugged false'))).toBe(true);
    expect(sent.some((c) => c.includes('notifications -e visible false'))).toBe(true);
    await expect(bar.set('10:00')).rejects.toThrow(/on already/);
    // a plain off leaves demo mode and no more: the setting is its put back's
    await bar.set('off');
    expect([await bar.get(), s.allowed]).toEqual(['off (allowed 1)', '1']);
    await bar.set(was);
    expect([await bar.get(), s.allowed]).toEqual(['off (allowed 0)', '0']);
  });

  it('leaves demo mode held with its setting turned off, as an emulator was left once', async () => {
    const { bar, s } = device('0');
    s.demo = true;
    expect(await bar.get()).toBe('on');
    await bar.set('off (allowed 0)');
    expect([s.demo, s.allowed]).toEqual([false, '0']);
  });

  it('takes a time of its own, and leaves no setting where the device had none', async () => {
    const { bar, s } = device('null');
    const was = await bar.get();
    expect(was).toBe('off (allowed unset)');
    await bar.set('12:05');
    expect(s.clock).toBe('1205');
    await bar.set(was);
    expect([await bar.get(), s.allowed]).toEqual(['off (allowed unset)', 'null']);
    await expect(bar.set('25:00')).rejects.toThrow(
      /status_bar: on \(9:41\), a time as 12:00, or off/,
    );
  });
});
