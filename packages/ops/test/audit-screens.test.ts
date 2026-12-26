import type { AuditIssue, AuditResult } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { connect } from './truth-client.js';

const issue = (ratio: number, t?: string, b?: [number, number, number, number]): AuditIssue => ({
  type: 'contrast',
  rule: 'text-contrast',
  message: 'text contrast',
  ...(b && { b }),
  ...(t && { element: { c: 'android.widget.TextView', t } }),
  source: 'appdyno',
  measured: { kind: 'contrast', ratio, fg: '#999999', bg: '#FFFFFF', colours: 'pixels' },
});
/** The fake app's home screen's issues, one of which names no element and gives no place. */
const homeIssues = [
  issue(2.1, 'Ana sayfa', [0, 100, 1080, 200]),
  issue(2.4, 'Form', [0, 300, 1080, 400]),
  issue(1.9),
];

/** An audit that takes `ms`, and over which the app opens its form, as an app puts a sheet over its screen. */
function auditing(device: FakeDevice, ms: number, issues: (n: number) => AuditIssue[]) {
  let n = 0;
  device.audit = async (): Promise<AuditResult> => {
    const these = issues(n++);
    await new Promise((r) => setTimeout(r, ms));
    device.screen = 'form';
    return { engine: 'rules', truncated: false, elapsedMs: ms, issues: these };
  };
  return () => n;
}

describe('an audit while the screen changes', () => {
  it(
    'says the screen changed under a slow one, and that its issues are of the screen before it',
    fakeTimed(async () => {
      const device = new FakeDevice();
      const audits = auditing(device, 12_500, () => homeIssues);
      const { call } = await connect(device);
      const r = await call('check_screen', { check: 'accessibility' });
      expect(audits()).toBe(1);
      const [head, note] = r.text.split('\n');
      expect(head).toMatch(/^WCAG 2\.2 AA, this screen: 3 failed, /);
      expect(note).toBe(
        'the screen changed while the audit ran (12.5 s): these issues are of the screen before it; check_screen again audits the screen now',
      );
      expect(r.text).toMatch(
        /\nF [0-9a-z]{4} 1\.4\.3 likely 1\.9:1 #999999 on #FFFFFF, no element\n/,
      );
    }),
  );

  it(
    'audits a quick one again, on the screen now, and says so',
    fakeTimed(async () => {
      const device = new FakeDevice();
      const audits = auditing(device, 400, (n) =>
        n === 0 ? homeIssues : [issue(2.9, 'Gönder', [0, 900, 1080, 1000])],
      );
      const { call } = await connect(device);
      const r = await call('check_screen', { check: 'accessibility' });
      expect(audits()).toBe(2);
      const [head, note] = r.text.split('\n');
      expect(head).toMatch(/^WCAG 2\.2 AA, this screen: 1 failed, /);
      expect(note).toBe(
        'the screen changed while a first audit ran: these issues are of a second one, of the screen now',
      );
      expect(r.text).not.toContain('Ana sayfa');
    }),
  );

  it('says nothing of a screen that held still, and audits once', async () => {
    const device = new FakeDevice();
    let n = 0;
    device.audit = () => {
      n++;
      return Promise.resolve({
        engine: 'rules',
        truncated: false,
        elapsedMs: 3,
        issues: homeIssues,
      });
    };
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility' });
    expect(n).toBe(1);
    expect(r.text).not.toContain('the screen changed');
    expect(r.text).toMatch(
      /\nF [0-9a-z]{4} 1\.4\.3 likely 2\.1:1 #999999 on #FFFFFF "Ana sayfa"\n/,
    );
  });
});
