import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { namedHidden } from '../src/hidden-values.js';
import { cleanHeaders } from '../src/network-har.js';
import { DEFAULT_POLICY, redactLog, redactNetwork } from '../src/policy.js';
import { projectHidden } from '../src/redact-file.js';

const clean = (s: string) => redactNetwork(DEFAULT_POLICY, s);

describe("a payment card's number", () => {
  it('is hidden as a body, a form and a log hold it, at each length a card has', () => {
    const hidden = {
      '{"card":"4111111111111111","cvv":"123"}': '{"card":"•••","cvv":"123"}',
      'pan=5500000000000004&exp=12/28': 'pan=•••&exp=12/28',
      '{"n": 30569309025904}': '{"n": •••}',
      'fifteen 378282246310005 declined': 'fifteen ••• declined',
      'x: 6011111111111117, y: 2223003122003222': 'x: •••, y: •••',
      'local scheme 9792000000000003': 'local scheme •••',
      'long 4000000000000000006 end': 'long ••• end',
      'card 4111111111111111.': 'card •••.',
    };
    for (const [line, shown] of Object.entries(hidden)) expect(clean(line), line).toBe(shown);
  });

  it('is hidden as it is printed, in fours or as four, six and five, by spaces or by hyphens', () => {
    const hidden = {
      'paid with 4111 1111 1111 1111 today': 'paid with ••• today',
      '{"card":"4111-1111-1111-1111"}': '{"card":"•••"}',
      'fifteen 3782 822463 10005 ok': 'fifteen ••• ok',
      'fourteen 3056 930902 5904': 'fourteen •••',
      'long 4000 0000 0000 0000 006': 'long •••',
      'no-break 4111\u00a01111\u00a01111\u00a01111, 4111\u202f1111\u202f1111\u202f1111':
        'no-break •••, •••',
      'number=4111+1111+1111+1111&n=1': 'number=•••&n=1',
      'number=4111%201111%201111%201111&n=1': 'number=•••&n=1',
    };
    for (const [line, shown] of Object.entries(hidden)) expect(clean(line), line).toBe(shown);
  });

  it('is none where the digits are a time, an id, a phone number or a part of something longer', () => {
    const ordinary = [
      // a count since 1970 in ms, µs and ns, and a clock's ticks: 13 digits, or a first digit no card has
      '{"at": 1765000000000, "us": 1765000000000000, "ns": 1765000000000000000}',
      'now: 4986292486976 timestamps: 0=433894334439707',
      // its check digit holds, and no card starts with 1
      '{"id": 1000000000000008}',
      // a card's first digits and length, and a check digit that does not hold
      '{"n": 4111111111111112} n=5500000000000005',
      // each would be a card's number standing alone
      'tel +4111111111111111',
      'order #5500000000000004 shipped',
      'ORD5500000000000004 row_5500000000000004',
      'GET https://api.example/orders/5500000000000004 200',
      '{"lat": 0.4111111111111111, "v": 4111111111111111.5}',
      'ref 4111111111111111-01 and 12-4111111111111111',
      // 20 digits, and groups no card is printed in
      '41111111111111111111',
      'TR33 0006 1005 1978 6457 8413 26',
      '1234-5678-9012-3456-7890',
      '4111 1111-1111 1111',
      '4111 1111 1111 1111 22',
      'a=4111+1111+1111+1111+22&b=22%204111%201111%201111%201111',
      '41 11 11 11 11 11 11 11',
      'isolates/6075841658207027',
    ];
    for (const line of ordinary) expect(clean(line), line).toBe(line);
  });
});

describe('an e-mail address', () => {
  it('is hidden in a body, a form, a header and a log, its @ written either way', () => {
    const hidden = {
      '{"email":"ayse.yilmaz@example.com","n":1}': '{"email":"•••","n":1}',
      'email=qa%2B2%40example.com&next=1': 'email=•••&next=1',
      'GET https://api.example/users/qa+2@example.com/orders 200':
        'GET https://api.example/users/•••/orders 200',
      'To: Ayse <ayse@example.com.tr>, b@x.io': 'To: Ayse <•••>, •••',
      'signed in as me@123.example.': 'signed in as •••.',
      'row_ayse@example.com tapped': '••• tapped',
      'mailto:bob@example.com from host:8080': 'mailto:••• from host:8080',
    };
    for (const [line, shown] of Object.entries(hidden)) expect(clean(line), line).toBe(shown);
  });

  it('is hidden with letters past a to z, in its name and in its domain', () => {
    const hidden = {
      '{"m":"çağrı@site.test","n":1}': '{"m":"•••","n":1}',
      'to çağrı.demir@site.test, ada@örnek.com.tr': 'to •••, •••',
      'иван@почта.рф и νίκος%40site.test': '••• и •••',
      // a letter and its mark, as some keyboards write one
      'c\u0327ag\u0306@site.test': '•••',
      // what a script with no spaces says beside it is none of its name
      '请联系ada@site.test谢谢': '请联系•••谢谢',
    };
    for (const [line, shown] of Object.entries(hidden)) expect(clean(line), line).toBe(shown);
  });

  it('is none where an @ is a scale, a version, an object, a link or a repository', () => {
    const ordinary = [
      'AppIcon60x60@3x.png icon@2x.png bg@1.5x.png tab@2x~ipad.png',
      'react@18.3.1 lodash@4.17.21.tgz node_modules/@scope/pkg/index.js',
      'com.example.Main@7f3a2b1 StandaloneCoroutine{Active}@5f2c',
      'GET https://example.com:8080/a@b 200',
      'https://key123@o1.ingest.example/42',
      'git@code.example:team/app.git',
      'user@localhost a@b @media @Override',
    ];
    for (const line of ordinary) expect(clean(line), line).toBe(line);
  });

  it('leaves a link its user and its host where the password is hidden', () => {
    expect(clean('https://bob:hunter2@db.example.com/x')).toBe('https://bob:•••@db.example.com/x');
  });

  it('reads a long body with no @ once', () => {
    const long = 'a'.repeat(64 * 1024);
    const started = Date.now();
    expect(clean(long)).toBe(long);
    expect(clean(`${long}@example.com`)).toBe(`${long}@example.com`);
    expect(clean('ç'.repeat(64 * 1024))).toHaveLength(64 * 1024);
    // from each character in turn it would be thousands of millions of steps
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});

const named = namedHidden(['X-User', 'device_id', 'a.b', 'not a name', 'x*', '']);

describe('a header of cookies over several lines', () => {
  const headers = (value: string) => cleanHeaders(clean, { 'Set-Cookie': value })[0]?.value;

  it('has each of them hidden, as a file holds several of one name', () => {
    expect(headers('lang=tr; Path=/\nsid=SECRET; HttpOnly\r\n_u=SECRET')).toBe('•••\n•••\r\n•••');
  });

  it('is told from the lines of a body', () => {
    const body = 'Cookie: a=1\nHost: app.test\nand more = less';
    expect(clean(body)).toBe('Cookie: •••\nHost: app.test\nand more = less');
  });
});

describe("a project's list of names", () => {
  const listed = (s: string) => redactNetwork({ ...DEFAULT_POLICY, named }, s);

  it("hides a listed header's value to the end of its line, spaces and all", () => {
    expect(listed('  X-User: Jane Doe\n  Accept: */*')).toBe('  X-User: •••\n  Accept: */*');
    expect(cleanHeaders(listed, { 'x-user': 'Jane Doe', Accept: 'a b' })).toEqual([
      { name: 'x-user', value: '•••' },
      { name: 'Accept', value: 'a b' },
    ]);
  });

  it("hides a listed field's value as a credential's is, quoted, a list or bare", () => {
    const hidden = {
      '{"device_id": "A1 B2", "n": 1}': '{"device_id": "•••", "n": 1}',
      'device_id=abc123&x=1': 'device_id=•••&x=1',
      '{"DEVICE_ID": [1, 2], "ok": true}': '{"DEVICE_ID": "•••", "ok": true}',
      '{"a.b": 5, "aXb": 6}': '{"a.b": "•••", "aXb": 6}',
    };
    for (const [line, shown] of Object.entries(hidden)) expect(listed(line), line).toBe(shown);
  });

  it('takes a name whole, and a line that is no name names nothing', () => {
    const ordinary = [
      'x-user-agent: okhttp/4.12',
      'my_device_id=7 device_ids=8',
      'not a name: 5',
      'x: 1 xx: 2',
    ];
    for (const line of ordinary) expect(listed(line), line).toBe(line);
    expect(namedHidden(['not a name', 'x*', '', '   '])).toEqual([]);
    expect(clean('X-User: Jane Doe')).toBe('X-User: Jane Doe');
  });
});

describe('what a log, a screen and a web page say', () => {
  it('keeps a card and an address the network cleaner hides, a listed name too', () => {
    const policy = { ...DEFAULT_POLICY, named };
    const lines = [
      'web textbox "ayse.yilmaz@example.com" 40,212',
      'I/Signup: sent a code to ayse.yilmaz@example.com',
      'mailto:bob@example.com from host:8080',
      'paid with 4111 1111 1111 1111 today {"card":"4111111111111111"}',
      'X-User: Jane Doe device_id=abc123',
    ];
    for (const line of lines) {
      expect(redactLog(policy, line), line).toBe(line);
      expect(redactNetwork(policy, line), line).not.toBe(line);
      expect(redactNetwork(policy, line), line).not.toMatch(/@example|4111|Jane|abc123/);
    }
    // what a log hid before, both hide
    const token = 'Authorization: Bearer abcdefgh12345678';
    expect(redactLog(policy, token)).toBe('Authorization: •••');
    expect(redactNetwork(policy, token)).toBe('Authorization: •••');
  });
});

describe("a project's .appdyno/redact", () => {
  const project = (text?: string) => {
    const root = mkdtempSync(join(tmpdir(), 'appdyno-redact-'));
    mkdirSync(join(root, '.appdyno'));
    mkdirSync(join(root, 'app', 'src'), { recursive: true });
    if (text !== undefined) writeFileSync(join(root, '.appdyno', 'redact'), text);
    return root;
  };
  const shown = (dir: string, s: string) =>
    redactNetwork({ ...DEFAULT_POLICY, named: projectHidden(dir) }, s);

  it('is a name to a line, with notes after #, found from any folder of the project', () => {
    const root = project(
      '# what the API calls a person by\nX-User\r\n\ndevice_id  # the phone\nx user\n',
    );
    for (const dir of [root, join(root, 'app', 'src')]) {
      expect(shown(dir, 'X-User: Jane Doe')).toBe('X-User: •••');
      expect(shown(dir, 'device_id=abc123&x=1')).toBe('device_id=•••&x=1');
      expect(shown(dir, 'x: 1 user: 2')).toBe('x: 1 user: 2');
    }
  });

  it('names nothing, and fails nothing, where it is not there, is empty or is no file', () => {
    expect(projectHidden(project())).toEqual([]);
    expect(projectHidden(project(''))).toEqual([]);
    expect(projectHidden(project('# nothing yet\n'))).toEqual([]);
    const folder = project();
    mkdirSync(join(folder, '.appdyno', 'redact'));
    expect(projectHidden(folder)).toEqual([]);
    const large = project(`${'x'.repeat(70 * 1024)}\nX-User\n`);
    expect(projectHidden(large)).toEqual([]);
  });
});

describe('a quoted value with a quote in it', () => {
  it('is hidden to its own closing quote, under a credential, in a header and by a listed name', () => {
    const body = JSON.stringify({ password: 'ab"cd ef', cookie: 'g"h', 'x-device': 'i"j', n: 1 });
    const policy = { ...DEFAULT_POLICY, named: namedHidden(['x-device']) };
    const shown = '{"password":"•••","cookie":"•••","x-device":"•••","n":1}';
    expect(redactNetwork(policy, body)).toBe(shown);
    expect(redactLog(DEFAULT_POLICY, JSON.stringify({ secret: 'end\\', n: 'x' }))).toBe(
      '{"secret":"•••","n":"x"}',
    );
  });
});
