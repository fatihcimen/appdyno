import { describe, expect, it } from 'vitest';
import { AndroidAppLinks, choiceOf } from '../src/app-links.js';

const APP = 'dev.appdyno.fixture';
const CODES: Record<string, string> = {
  '0': 'none',
  '1': 'verified',
  '2': 'approved',
  '3': 'denied',
};

/** `pm get-app-links --user cur` as an emulator with API 37 printed it. */
const printed = (state: string, allowed: string, on: string[], off: string[]) => `  ${APP}:
    ID: 92fac19e-312f-4539-b9dc-70ea229b5c3a
    Signatures: [BE:8E:73]
    Domain verification state:
      example.com: ${state}
    User 0:
      Verification link handling allowed: ${allowed}
      Selection state:
${on.length ? `        Enabled:\n${on.map((d) => `          ${d}\n`).join('')}` : ''}${off.length ? `        Disabled:\n${off.map((d) => `          ${d}\n`).join('')}` : ''}`;

/** A device whose verifier refuses the domain with its code 1024 a read or two after it is asked, as the emulator's did. */
function device(state = 'legacy_failure') {
  const s = { state, allowed: 'true', on: [] as string[], off: ['example.com'], reads: 0 };
  const sent: string[] = [];
  const one = (c: string) => {
    sent.push(c);
    if (c === `pm get-app-links --user cur ${APP}`) {
      if (s.state === 'asked' && ++s.reads > 1) s.state = '1024';
      return printed(s.state === 'asked' ? 'none' : s.state, s.allowed, s.on, s.off);
    }
    const code = new RegExp(`^pm set-app-links --package ${APP} (\\d) (all|example\\.com)$`).exec(
      c,
    )?.[1];
    if (code) s.state = CODES[code] ?? s.state;
    if (c === `pm verify-app-links --re-verify ${APP}` && s.state === 'none')
      [s.state, s.reads] = ['asked', 0];
    const allowed = /^pm set-app-links-allowed --user cur --package \S+ (\w+)$/.exec(c)?.[1];
    if (allowed) s.allowed = allowed;
    const picked =
      /^pm set-app-links-user-selection --user cur --package \S+ (true|false) (.+)$/.exec(c);
    if (picked) {
      const domains = (picked[2] ?? '').split(' ');
      s.on = picked[1] === 'true' ? domains : s.on.filter((d) => !domains.includes(d));
      s.off = picked[1] === 'false' ? domains : s.off.filter((d) => !domains.includes(d));
    }
    return '';
  };
  const sh = (command: string) => Promise.resolve(command.split('; ').map(one).join(''));
  return { links: new AndroidAppLinks(sh), s, sent };
}

describe("an Android app's App Links", () => {
  it("reads the person's choice: links allowed, and each domain on or off", () => {
    expect(choiceOf(printed('none', 'false', ['a.example'], ['b.example', 'c.example']))).toEqual({
      allowed: 'false',
      on: ['a.example'],
      off: ['b.example', 'c.example'],
    });
  });

  it('verifies again, reads until the domain has an answer, and says what it means', async () => {
    const { links, sent } = device();
    const was = await links.get(APP);
    expect(was).toBe('allowed true; off example.com; example.com refused');
    expect(await links.set('verify', APP)).toBe(
      "example.com: 1024 (refused: the device's verifier's own code)",
    );
    expect(sent).toContain(`pm verify-app-links --re-verify ${APP}`);
    // a refusal before and one after are one state: nothing moved
    expect(await links.get(APP)).toBe(was);
  });

  it('puts back a state a shell forced, and the choice, where the verification moved them', async () => {
    const { links, s } = device('approved');
    const was = await links.get(APP);
    expect(was).toBe('allowed true; off example.com; example.com approved');
    await links.set('verify', APP);
    expect(await links.get(APP)).toBe('allowed true; off example.com; example.com refused');
    [s.allowed, s.on, s.off] = ['false', ['example.com'], []];
    await links.set(was, APP);
    expect([await links.get(APP), s.state]).toEqual([was, 'approved']);
  });

  it('asks the verifier again for a refusal that no longer stands, which only it gives', async () => {
    const { links, s, sent } = device();
    s.state = 'verified';
    await links.set('allowed true; off example.com; example.com refused', APP);
    expect(
      sent.filter((c) => c.includes('example.com') && c.startsWith('pm set-app-links ')).at(-1),
    ).toBe(`pm set-app-links --package ${APP} 0 example.com`);
    expect(s.state).toBe('1024');
  });
});
