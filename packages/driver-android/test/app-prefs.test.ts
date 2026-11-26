import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Adb } from '../src/adb.js';
import { AndroidData } from '../src/app-files.js';
import { EMPTY_PREFS, prefsOfXml, withPref } from '../src/app-prefs.js';

/** A file as SharedPreferences writes it, an escaped value and an empty one among them. */
const FILE = `<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <string name="greeting">hello &amp; &lt;welcome&gt;</string>
    <int name="launches" value="3" />
    <long name="installed_at" value="1700000000000" />
    <float name="ratio" value="0.5" />
    <boolean name="onboarded" value="true" />
    <string name="empty" />
    <null name="gone" />
    <set name="tags">
        <string>a</string>
        <string>b</string>
    </set>
</map>
`;

describe('a SharedPreferences file', () => {
  it('reads each key by the type it is kept as', () => {
    expect(prefsOfXml(FILE)).toEqual([
      { key: 'greeting', type: 'string', value: 'hello & <welcome>' },
      { key: 'launches', type: 'int', value: '3' },
      { key: 'installed_at', type: 'long', value: '1700000000000' },
      { key: 'ratio', type: 'float', value: '0.5' },
      { key: 'onboarded', type: 'bool', value: 'true' },
      { key: 'empty', type: 'string', value: '' },
      { key: 'tags', type: 'set', value: '["a","b"]' },
    ]);
  });

  it('sets one key in its own type, removes one, and leaves the rest as it was', () => {
    const set = withPref(FILE, 'launches', { type: 'int', value: '4' });
    expect(prefsOfXml(set).find((p) => p.key === 'launches')).toEqual({
      key: 'launches',
      type: 'int',
      value: '4',
    });
    expect(set.match(/name="launches"/g)).toHaveLength(1);
    expect(set).toContain('<string name="greeting">hello &amp; &lt;welcome&gt;</string>');
    const removed = withPref(FILE, 'tags');
    expect(removed).not.toContain('tags');
    expect(removed).not.toMatch(/\n\s*\n/);
    expect(prefsOfXml(withPref(EMPTY_PREFS, 'a"b', { type: 'string', value: 'x<y' }))).toEqual([
      { key: 'a"b', type: 'string', value: 'x<y' },
    ]);
    expect(prefsOfXml(withPref('<map />', 'n', { type: 'bool', value: 'false' }))).toEqual([
      { key: 'n', type: 'bool', value: 'false' },
    ]);
    expect(() => withPref(FILE, 'tags', { type: 'set', value: '[]' })).toThrow('set by the app');
  });
});

describe("a debuggable app's data", () => {
  /** A phone that answers each shell command by the first rule whose words it holds, and keeps what was written. */
  const phone = (rules: [string, string][]) => {
    const said: string[] = [];
    const written: string[] = [];
    const adb = {
      exec: (_: string, c: string) => {
        said.push(c);
        return Promise.resolve(rules.find(([w]) => c.includes(w))?.[1] ?? '');
      },
      // a push: what it pushes is the file on this Mac
      run: (args: string[]) => {
        said.push(args.join(' '));
        written.push(readFileSync(args[3] ?? '', 'utf8'));
        return Promise.resolve('');
      },
    } as unknown as Adb;
    const sh = (c: string) => adb.exec('phone', `${c} 2>&1`);
    return { said, written, data: new AndroidData(adb, 'phone', sh) };
  };

  it('lists its files by stat, its own lib aside, and what find could not reach is no entry', async () => {
    const { data, said } = phone([
      [
        'find',
        '4096/directory/.\n4096/directory/./files\n12/regular file/./files/a b.json\nfind: ./x: Permission denied\n',
      ],
    ]);
    expect(await data.files('dev.app', '')).toEqual([
      { path: 'files', size: 0, folder: true },
      { path: 'files/a b.json', size: 12 },
    ]);
    expect(said.at(-1)).toBe(
      "run-as dev.app find '.' -path ./lib -prune -o -exec stat -c %s/%F/%n {} + 2>&1",
    );
    await expect(data.files('dev.app', '../x')).rejects.toThrow('never above it');
  });

  it('reads every file, says what it does not read, and writes one with the app stopped and the backup gone', async () => {
    const { data, said, written } = phone([
      [
        'for f in',
        `@@appdyno@@ shared_prefs/settings.xml\n${FILE}@@appdyno@@ shared_prefs/secure.xml\n<map><string name="__androidx_security_crypto_encrypted_prefs_key_keyset__">x</string></map>\n@@appdyno@@ datastore\nsettings.preferences_pb\n`,
      ],
      ['cat shared_prefs/settings.xml', FILE],
    ]);
    const { files, unread } = await data.prefs('dev.app');
    expect(files.map((f) => [f.name, f.prefs.length])).toEqual([['settings', 7]]);
    expect(unread).toEqual([
      'shared_prefs/secure.xml: encrypted, which only the app reads',
      'files/datastore/settings.preferences_pb: DataStore, which only the app reads',
    ]);
    await data.setPref('dev.app', 'settings', 'greeting', { type: 'string', value: 'hi' });
    expect(said).toContain('am force-stop dev.app 2>&1');
    expect(said.at(-1)).toContain(
      "'mv shared_prefs/settings.xml.appdyno shared_prefs/settings.xml && rm -f shared_prefs/settings.xml.bak'",
    );
    // staged under a name no other app can guess, and that one file copied in and removed
    const staged = /push \S+ (\/data\/local\/tmp\/appdyno-[0-9a-f]{32})$/.exec(
      said.find((c) => c.includes(' push ')) ?? '',
    )?.[1];
    expect(staged).toBeDefined();
    expect(said).toContain(
      `run-as dev.app sh -c 'mkdir -p '\\''shared_prefs'\\'' && cp ${String(staged)} '\\''shared_prefs/settings.xml.appdyno'\\''' 2>&1`,
    );
    expect(said).toContain(`rm -f ${String(staged)} 2>&1`);
    expect(prefsOfXml(written[0] ?? '')[6]).toEqual({
      key: 'greeting',
      type: 'string',
      value: 'hi',
    });
    await expect(data.setPref('dev.app', '../x', 'k')).rejects.toThrow('not a preferences file');
  });
});
