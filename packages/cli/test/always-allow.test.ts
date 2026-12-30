import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { EDIT } from '../src/client-file.js';
import { CLIENTS, SERVER, STDIO, type Client } from '../src/clients.js';
import { install, type InstallOptions } from '../src/install.js';
import { jsonEdit } from '../src/jsonc.js';
import { tomlEdit } from '../src/toml.js';

const RULE = `mcp__${SERVER}`;
const fileOf = (c: Client) => must(c.files[0], 'its file');

/** The clients are taken by how each keeps the setting: their names and files stand in their own list alone. */
const listed = must(
  CLIENTS.flatMap((c) => (c.allows && 'list' in c.allows ? [{ ...c, allows: c.allows }] : []))[0],
  'a client with a list of rules',
);
const inEntry = (format: Client['format']) =>
  must(
    CLIENTS.find((c) => c.format === format && c.allows && 'entry' in c.allows),
    `a client with a setting in its ${format} entry`,
  );
const plain = must(
  CLIENTS.find((c) => !c.allows && !c.ownFile),
  'a client with no setting',
);

/** A home with each of these clients in it, and what each file holds. */
function homeOf(files: Record<string, string>) {
  const home = mkdtempSync(join(tmpdir(), 'appdyno-allow-'));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(home, file)), { recursive: true });
    writeFileSync(join(home, file), text);
  }
  const read = (file: string) => readFileSync(join(home, file), 'utf8');
  return { home, read };
}

async function run(home: string, o: Partial<InstallOptions> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await install({
    home,
    env: {},
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    ...o,
  });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

/** Each question's answer, in turn. */
const answers = (...given: string[]) => vi.fn(() => Promise.resolve(given.shift() ?? ''));

const OWN = fileOf(listed);
const RULES = listed.allows.file;
const allowed = (text: string) =>
  (JSON.parse(text) as { permissions?: { allow?: string[] } }).permissions?.allow;

describe('install, and the tools a client asks about each time', () => {
  it('asks once whether the client may run them unasked, and a yes writes the rule its documentation has', async () => {
    const { home, read } = homeOf({
      [OWN]: '{}\n',
      [RULES]: '{\n  "theme": "dark",\n  "permissions": {\n    "allow": ["Bash(ls:*)"]\n  }\n}\n',
    });
    const ask = answers('all', 'y');
    const { code, out } = await run(home, { ask });
    expect(code).toBe(0);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[1]).toEqual([
      expect.stringMatching(new RegExp(`${listed.name}.*\\(y/N\\) $`)),
    ]);
    expect(allowed(read(RULES))).toEqual([RULE, 'Bash(ls:*)']);
    expect(JSON.parse(read(RULES))).toMatchObject({ theme: 'dark' });
    expect(out).toContain(`${listed.name}: runs ${SERVER}'s tools without asking`);
    // the file it changed was kept first
    expect(out).toMatch(/settings\.json \(backup: /);
  });

  it.each(['', 'n', 'no', 'x'])('writes nothing on any other answer: %j', async (said) => {
    const { home, read } = homeOf({ [OWN]: '{}\n', [RULES]: '{}\n' });
    expect((await run(home, { ask: answers('all', said) })).code).toBe(0);
    expect(read(OWN)).toContain(SERVER);
    expect(read(RULES)).toBe('{}\n');
  });

  it('--always-allow answers it ahead, with no terminal too', async () => {
    const { home, read } = homeOf({ [OWN]: '{}\n' });
    expect((await run(home, { yes: true, alwaysAllow: true })).code).toBe(0);
    expect(allowed(read(RULES))).toEqual([RULE]);
  });

  it('--yes alone writes no rule, and says how one is written', async () => {
    const { home } = homeOf({ [OWN]: '{}\n' });
    const { out } = await run(home, { yes: true });
    expect(existsSync(join(home, RULES))).toBe(false);
    expect(out).toContain('--always-allow');
  });

  it('asks of a client whose entry was there before, and no more once it is allowed', async () => {
    const { home, read } = homeOf({ [OWN]: '{}\n' });
    await run(home, { yes: true });
    const ask = answers('y');
    await run(home, { ask });
    expect(ask).toHaveBeenCalledOnce();
    expect(allowed(read(RULES))).toEqual([RULE]);
    const again = answers();
    const { out } = await run(home, { ask: again });
    expect(again).not.toHaveBeenCalled();
    expect(out).not.toContain('--always-allow');
  });

  it.each([RULE, `${RULE}__*`])('knows the rule in either of its forms: %s', async (rule) => {
    const text = JSON.stringify({ permissions: { allow: [rule] } });
    const { home, read } = homeOf({ [OWN]: '{}\n', [RULES]: text });
    await run(home, { yes: true, alwaysAllow: true });
    expect(read(RULES)).toBe(text);
  });

  it('asks nothing of a client it was not told to add', async () => {
    const { home } = homeOf({ [OWN]: '{}\n', [fileOf(plain)]: '{}\n' });
    const ask = answers('2');
    await run(home, { ask });
    expect(ask).toHaveBeenCalledOnce();
    expect(existsSync(join(home, RULES))).toBe(false);
  });

  it('writes it in the entry where the client keeps it there, and keeps what a person set beside it', async () => {
    const toml = inEntry('toml');
    const json = inEntry('jsonc');
    const flagged = { ...STDIO, args: [...STDIO.args, '--device', 'x'] };
    const { home, read } = homeOf({
      [fileOf(toml)]: tomlEdit.write('a = 1\n', toml.key, SERVER, toml.entry(flagged)),
      [fileOf(json)]: JSON.stringify({ [json.key]: { [SERVER]: json.entry(flagged) } }),
    });
    const { code, out } = await run(home, { yes: true, alwaysAllow: true });
    expect(code).toBe(0);
    expect(tomlEdit.read(read(fileOf(toml)), toml.key, SERVER)).toEqual({
      ...toml.entry(flagged),
      default_tools_approval_mode: 'approve',
    });
    expect(read(fileOf(toml))).toMatch(/^a = 1\n/);
    expect(jsonEdit(false).read(read(fileOf(json)), json.key, SERVER)).toEqual({
      ...flagged,
      trust: true,
    });
    expect(out).toContain(`${toml.name}: runs`);
    // and neither is taken for an entry that is wrong
    const again = await run(home, { yes: true });
    expect(again.out).not.toContain('replaced');
  });

  it('says of a client with no such setting that the choice is in the client itself', async () => {
    const { home, read } = homeOf({ [fileOf(plain)]: '{}\n' });
    const { out } = await run(home, { yes: true, alwaysAllow: true });
    expect(out).toContain(`allow the tools in ${plain.name} itself`);
    expect(EDIT[plain.format].read(read(fileOf(plain)), plain.key, SERVER)).toEqual(
      plain.entry(STDIO),
    );
  });

  it('shows it on a dry run, and writes nothing', async () => {
    const { home, read } = homeOf({ [OWN]: '{}\n', [fileOf(inEntry('toml'))]: '' });
    const { out } = await run(home, { dryRun: true, alwaysAllow: true });
    expect(out).toMatch(new RegExp(`^\\+ .*"${RULE}"`, 'm'));
    expect(out).toMatch(/^\+ default_tools_approval_mode = "approve"/m);
    expect([read(OWN), read(fileOf(inEntry('toml')))]).toEqual(['{}\n', '']);
    expect(existsSync(join(home, RULES))).toBe(false);
  });

  it('shows a removal on a dry run with the rule in it, and writes nothing', async () => {
    const { home, read } = homeOf({ [OWN]: '{}\n' });
    await run(home, { yes: true, alwaysAllow: true });
    const was = [read(OWN), read(RULES)];
    const { out } = await run(home, { dryRun: true, remove: true });
    expect(out).toContain(`would be ${listed.name}: its rule`);
    expect([read(OWN), read(RULES)]).toEqual(was);
  });

  it('takes the rule out with the entry, and leaves every other', async () => {
    const before =
      '{\n  "permissions": {\n    "allow": [\n      "Bash(ls:*)",\n      "Read"\n    ]\n  }\n}\n';
    const { home, read } = homeOf({ [OWN]: '{}\n', [RULES]: before });
    await run(home, { yes: true, alwaysAllow: true });
    expect(allowed(read(RULES))).toEqual([RULE, 'Bash(ls:*)', 'Read']);
    const { code, out } = await run(home, { yes: true, remove: true });
    expect(code).toBe(0);
    expect(read(RULES)).toBe(before);
    expect(out).toContain(`${listed.name}: its rule for ${SERVER}'s tools removed`);
  });

  it.each(['{ broken', '{ "permissions": { "allow": "all" } }', '{ "permissions": [] }'])(
    'refuses a settings file it cannot follow, leaves it, and keeps the entry it added: %j',
    async (text) => {
      const { home, read } = homeOf({ [OWN]: '{}\n', [RULES]: text });
      const { code, err } = await run(home, { yes: true, alwaysAllow: true });
      expect(code).toBe(1);
      expect(err).toContain(`${listed.name}: refused`);
      expect(read(RULES)).toBe(text);
      expect(read(OWN)).toContain(SERVER);
      expect(readdirSync(dirname(join(home, RULES)))).toEqual(['settings.json']);
    },
  );

  describe('takes out a rule left where the entry is gone already', () => {
    const LEFT = `{"permissions":{"allow":["${RULE}","Bash(ls:*)"]}}`;
    const left = () => homeOf({ [OWN]: '{}\n', [RULES]: LEFT });

    it('asked for as an entry is, by the file it is in', async () => {
      const { home, read } = left();
      const no = await run(home, { remove: true });
      expect(no.code).toBe(2);
      expect(no.err).toContain(`${listed.name}: ${join(home, RULES)}`);
      expect(read(RULES)).toBe(LEFT);
      const ask = answers('all');
      const { code, out } = await run(home, { remove: true, ask });
      expect(code).toBe(0);
      expect(ask).toHaveBeenCalledTimes(1);
      expect(out).toContain(`1. ${listed.name}: ${join(home, RULES)}`);
      expect(out).toContain(`${listed.name}: its rule for ${SERVER}'s tools removed`);
      expect(out).toContain('restart a client');
      expect(allowed(read(RULES))).toEqual(['Bash(ls:*)']);
    });

    it('by --yes, and shown and left on a dry run', async () => {
      const { home, read } = left();
      const dry = await run(home, { remove: true, dryRun: true });
      expect(dry.out).toContain(`would be ${listed.name}: its rule for ${SERVER}'s tools removed`);
      expect(read(RULES)).toBe(LEFT);
      expect((await run(home, { remove: true, yes: true })).code).toBe(0);
      expect(allowed(read(RULES))).toEqual(['Bash(ls:*)']);
    });

    it('and says nothing of settings that hold none, or that cannot be read', async () => {
      for (const text of ['{}', '{"permissions":{"allow":["Bash(ls:*)"]}}', '{"permissions":']) {
        const { home, read } = homeOf({ [OWN]: '{}\n', [RULES]: text });
        const { code, out, err } = await run(home, { remove: true, yes: true });
        expect([code, err]).toEqual([0, '']);
        expect(out).toBe(`${listed.name}: not in ${join(home, OWN)}`);
        expect(read(RULES)).toBe(text);
      }
    });
  });

  it('follows the variable that moves the settings, and writes them as private as they were', async () => {
    const moved = mkdtempSync(join(tmpdir(), 'appdyno-moved-'));
    const rules = join(moved, 'settings.json');
    writeFileSync(join(moved, must(listed.moved, 'its variable').file), '{}\n');
    writeFileSync(rules, '{}\n', { mode: 0o600 });
    const { home } = homeOf({ [RULES]: '{}\n' });
    await run(home, { yes: true, alwaysAllow: true, env: { [listed.allows.moved.env]: moved } });
    expect(allowed(readFileSync(rules, 'utf8'))).toEqual([RULE]);
    expect(statSync(rules).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(home, RULES), 'utf8')).toBe('{}\n');
  });

  it('follows an app that moved with nothing asked and no rule written', async () => {
    const { home } = homeOf({ [OWN]: '{}\n' });
    const ask = answers();
    await run(home, { yes: true, moved: true, ask });
    expect(ask).not.toHaveBeenCalled();
    expect(existsSync(join(home, RULES))).toBe(false);
  });
});

describe('a list in a JSON settings file', () => {
  const edit = jsonEdit(false);
  const add = (text: string) => edit.list.add(text, 'permissions', 'allow', 'x');
  const cut = (text: string) => edit.list.remove(text, 'permissions', 'allow', ['x']);

  it.each([
    '{ "permissions": { "allow": [] } }',
    '{ "permissions": { "allow": ["a"] } }',
    '{ "permissions": { "allow": ["a", "b"], "deny": ["c"] } }',
    '{\n  "permissions": {\n    "allow": [\n      // mine\n      "a", // of a\n      "b", /* last */\n    ],\n  },\n}\n',
    '{\n\t"permissions": {\n\t\t"allow": [\n\t\t\t"a"\n\t\t]\n\t}\n}\n',
  ])('takes one more item and gives the file back byte for byte: %j', (text) => {
    const after = add(text);
    const had = edit.read(text, 'permissions', 'allow') as string[];
    expect(edit.read(after, 'permissions', 'allow')).toEqual(['x', ...had]);
    expect(cut(after)).toBe(text);
  });

  it.each([
    ['["a", "x"]', '["a"]'],
    ['["a", "x", "b"]', '["a", "b"]'],
    ['["x"]', '[]'],
    ['["x", "x", "a"]', '["a"]'],
    ['["a", "x",]', '["a",]'],
    ['["a"]', '["a"]'],
  ])('takes an item out wherever it stands: %s', (list, left) => {
    const whole = (l: string) => `{ "permissions": { "allow": ${l} } }`;
    expect(cut(whole(list))).toBe(whole(left));
  });

  it('is made where the file has none', () => {
    for (const text of ['', '{}\n', '{ "permissions": { "deny": ["c"] } }'])
      expect(edit.read(add(text), 'permissions', 'allow')).toEqual(['x']);
  });
});
