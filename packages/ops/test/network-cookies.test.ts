import { describe, expect, it } from 'vitest';
import { cookiesOf } from '../src/network-cookies.js';
import { DEFAULT_POLICY, redactNetwork } from '../src/policy.js';

const SECRET = 's3cretS3cret42';
const clean = (text: string) => redactNetwork(DEFAULT_POLICY, text);
const real = (text: string) => text;
const sent = (value: string, show = real) => cookiesOf({ Cookie: value }, show);
const set = (value: string, show = real) => cookiesOf({ 'Set-Cookie': value }, show);

describe('the cookies of a request', () => {
  it('are each a name and a value, those sent on one line and those set with what was said of them', () => {
    expect(sent('sid=a=b; theme=dark;  empty=')).toEqual([
      { name: 'sid', value: 'a=b' },
      { name: 'theme', value: 'dark' },
      { name: 'empty', value: '' },
    ]);
    expect(
      set(
        'sid=1; Path=/; Expires=Wed, 21 Oct 2026 07:28:00 GMT; Secure, lang=tr; HttpOnly\nplain=2',
      ),
    ).toEqual([
      { name: 'sid', value: '1', about: 'Path=/; Expires=Wed, 21 Oct 2026 07:28:00 GMT; Secure' },
      { name: 'lang', value: 'tr', about: 'HttpOnly' },
      { name: 'plain', value: '2' },
    ]);
  });

  it('have their values hidden as the header they came in has its own', () => {
    expect(sent(`sid=${SECRET}; theme=dark`, clean)).toEqual([
      { name: 'sid', value: '•••' },
      { name: 'theme', value: '•••' },
    ]);
    expect(set(`sid=${SECRET}; Path=/; HttpOnly`, clean)).toEqual([
      { name: 'sid', value: '•••', about: 'Path=/; HttpOnly' },
    ]);
  });

  it('say nothing of a value in the place of a name, nor of one in what was said of a cookie', () => {
    const told = JSON.stringify([
      sent(SECRET, clean),
      sent(`${SECRET}${'x'.repeat(80)}=1`, clean),
      sent(`a b ${SECRET}=1`, clean),
      set(`sid=1,${SECRET}==; Path=/`, clean),
      set(`sid=1; Path=/in?token=${SECRET}`, clean),
      set(`sid=1; ${SECRET}`, clean),
      set(`sid=1; note=${SECRET}`, clean),
    ]);
    expect(told).not.toContain(SECRET);
    expect(sent(SECRET, clean)).toEqual([{ name: '', value: '•••' }]);
  });

  it('are none where no such header came', () => {
    expect(cookiesOf({ 'X-Cookie': 'a=1' }, real)).toEqual([]);
  });
});
