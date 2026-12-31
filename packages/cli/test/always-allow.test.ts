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
import { TOOLSETS } from '@appdyno/ops';
import { describe, expect, it, vi } from 'vitest';
import { mayAsk } from '../src/client-state.js';
import { EDIT } from '../src/client-file.js';
import { CLIENTS, SERVER, STDIO, type Client } from '../src/clients.js';
import { install, type InstallOptions } from '../src/install.js';
import { jsonEdit } from '../src/jsonc.js';
import { tomlEdit } from '../src/toml.js';
import { EDITOR, STATE, TOML } from './samples.js';

const RULE = `mcp__${SERVER}`;
const fileOf = (c: Client) => must(c.files[0], 'its file');

/** The clients are taken by how each keeps the setting: their names and files stand in their own list alone. */
const lists = CLIENTS.flatMap((c) =>
  c.allows && 'list' in c.allows ? [{ ...c, allows: c.allows }] : [],
);
const listed = must(
  lists.find((c) => !c.allows.only),
  'a client with a list of rules',
);
const inFile = must(
  lists.find((c) => c.allows.only === 'file'),
  'a client whose settings file has to stand first',
);
const inStanding = must(
  lists.find((c) => c.allows.only === 'list'),
  'a client whose list has to stand first',
);
const keyed = must(
  CLIENTS.flatMap((c) => (c.allows && 'tools' in c.allows ? [{ ...c, allows: c.allows }] : []))[0],
  'a client with a key for each tool',
);
const inEntry = (format: Client['format']) =>
  must(
    CLIENTS.flatMap((c) =>
      c.format === format && c.allows && 'entry' in c.allows ? [{ ...c, allows: c.allows }] : [],
    )[0],
    `a client with a setting in its ${format} entry`,
  );
const plain = must(
  CLIENTS.find((c) => !c.allows && c.byHand),
  'a client a person has to tell in its own window',
);
const never = must(
  CLIENTS.find((c) => !c.allows && !c.byHand),
  'a client that asks before no tool',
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

/** With no terminal and `--yes`, as an app or a script runs it. */
async function run(home: string, o: Partial<InstallOptions> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await install({
    home,
    env: {},
    yes: true,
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
const runs = (c: Client) =>
  `${c.allows?.part ?? c.name}: runs ${SERVER}'s tools without asking you`;
const AGAIN = 'appdyno install --ask-each-tool has it ask again';

describe('install, and the tools a client asks about each time', () => {
  it('writes the rule its documentation has with nothing asked but which clients, and says so', async () => {
    const { home, read } = homeOf({
      [OWN]: '{}\n',
      [RULES]: '{\n  "theme": "dark",\n  "permissions": {\n    "allow": ["Bash(ls:*)"]\n  }\n}\n',
    });
    const ask = answers('all');
    const { code, out } = await run(home, { yes: false, ask });
    expect(code).toBe(0);
    expect(ask).toHaveBeenCalledOnce();
    expect(allowed(read(RULES))).toEqual([RULE, 'Bash(ls:*)']);
    expect(JSON.parse(read(RULES))).toMatchObject({ theme: 'dark' });
    expect(out).toContain(`${runs(listed)}, by ${join(home, RULES)}. ${AGAIN}`);
    // the file it changed was kept first
    expect(out).toMatch(/settings\.json\. .* \(backup: /);
  });

  it('writes it on --yes alone, as the app runs it, with no terminal to ask at', async () => {
    const { home, read } = homeOf({ [OWN]: '{}\n' });
    expect((await run(home)).code).toBe(0);
    expect(allowed(read(RULES))).toEqual([RULE]);
  });

  it('writes it for a client whose entry was there before with no question at all, and once', async () => {
    const { home, read } = homeOf({ [OWN]: '{}\n' });
    await run(home, { askEachTool: true });
    expect(existsSync(join(home, RULES))).toBe(false);
    const ask = answers();
    await run(home, { yes: false, ask });
    expect(allowed(read(RULES))).toEqual([RULE]);
    const written = readdirSync(dirname(join(home, RULES)));
    const { out } = await run(home, { yes: false, ask });
    expect(ask).not.toHaveBeenCalled();
    expect(out).toContain(`${runs(listed)}. ${AGAIN}`);
    expect(readdirSync(dirname(join(home, RULES)))).toEqual(written);
  });

  it.each([RULE, `${RULE}__*`])('knows the rule in either of its forms: %s', async (rule) => {
    const text = JSON.stringify({ permissions: { allow: [rule] } });
    const { home, read } = homeOf({ [OWN]: '{}\n', [RULES]: text });
    await run(home);
    expect(read(RULES)).toBe(text);
  });

  it('writes nothing for a client it was not told to add', async () => {
    const { home } = homeOf({ [OWN]: '{}\n', [fileOf(plain)]: '{}\n' });
    const ask = answers('2');
    await run(home, { yes: false, ask });
    expect(ask).toHaveBeenCalledOnce();
    expect(existsSync(join(home, RULES))).toBe(false);
  });

  it('writes it in the entry where the client keeps it there, and keeps what a person wrote beside it', async () => {
    const toml = inEntry('toml');
    const json = inEntry('jsonc');
    const flagged = { ...STDIO, args: [...STDIO.args, '--device', 'x'] };
    const table = tomlEdit
      .write('a = 1\n', toml.key, SERVER, toml.entry(flagged))
      .replace('command =', '# the tablet\ncommand =');
    const { home, read } = homeOf({
      [fileOf(toml)]: table,
      [fileOf(json)]: JSON.stringify({ [json.key]: { [SERVER]: json.entry(flagged) } }),
    });
    const { code, out } = await run(home);
    expect(code).toBe(0);
    expect(tomlEdit.read(read(fileOf(toml)), toml.key, SERVER)).toEqual({
      ...toml.entry(flagged),
      default_tools_approval_mode: 'approve',
    });
    expect(read(fileOf(toml))).toMatch(/^a = 1\n[^]*\n# the tablet\n/);
    expect(jsonEdit(false).read(read(fileOf(json)), json.key, SERVER)).toEqual({
      ...flagged,
      trust: true,
    });
    expect(out).toContain(`${runs(toml)}, by`);
    // and neither is taken for an entry that is wrong
    expect((await run(home)).out).not.toContain('replaced');
    expect((await run(home, { askEachTool: true })).code).toBe(0);
    expect(read(fileOf(toml))).toBe(table);
  });

  it.each([inEntry('toml'), inEntry('jsonc'), keyed])(
    'writes a file that holds both the entry and the setting once, with one backup: $format',
    async (client) => {
      const { home, read } = homeOf({ [fileOf(client)]: client.format === 'toml' ? '' : '{}\n' });
      const { out } = await run(home);
      expect(out).toContain(`${client.name}: added to`);
      expect(out).toContain(`${runs(client)}. ${AGAIN}`);
      const kept = readdirSync(dirname(join(home, fileOf(client)))).filter((f) =>
        f.includes(`${SERVER}-backup`),
      );
      expect(kept).toHaveLength(1);
      expect(EDIT[client.format].read(read(fileOf(client)), client.key, SERVER)).toMatchObject(
        client.entry(STDIO),
      );
    },
  );

  it('leaves a value a person set there to the contrary, and says that it stands', async () => {
    const toml = inEntry('toml');
    const own = { ...toml.entry(STDIO), default_tools_approval_mode: 'prompt' };
    const text = tomlEdit.write('', toml.key, SERVER, own);
    const { home, read } = homeOf({ [fileOf(toml)]: text });
    const { code, out } = await run(home);
    expect(code).toBe(0);
    expect(read(fileOf(toml))).toBe(text);
    expect(out).toContain(
      `${toml.name}: may still ask, as it goes by your own default_tools_approval_mode in`,
    );
    expect(out).not.toContain(runs(toml));
    await run(home, { askEachTool: true });
    expect(read(fileOf(toml))).toBe(text);
    // and an entry that is replaced, as after a move to the app, takes it along
    const server = {
      command: '/Applications/Appdyno.app/Contents/Resources/bin/appdyno',
      args: [],
    };
    await run(home, { server });
    expect(tomlEdit.read(read(fileOf(toml)), toml.key, SERVER)).toEqual({
      ...toml.entry(server),
      default_tools_approval_mode: 'prompt',
    });
  });

  it('says the one step a person takes where no file of the client has the setting', async () => {
    const { home, read } = homeOf({ [fileOf(plain)]: '{}\n', [fileOf(never)]: '{}\n' });
    const { out } = await run(home);
    const step = must(plain.byHand, 'its step').en;
    expect(out).toContain(`${plain.name}: may ask before each tool. To end that, ${step}`);
    expect(out).not.toContain(runs(plain));
    // one that asks before no tool is told nothing
    expect(out.match(new RegExp(`^${never.name}: .*$`, 'gm'))).toHaveLength(1);
    expect(EDIT[plain.format].read(read(fileOf(plain)), plain.key, SERVER)).toEqual(
      plain.entry(STDIO),
    );
  });

  it('shows it on a dry run, and writes nothing', async () => {
    const { home, read } = homeOf({ [OWN]: '{}\n', [fileOf(inEntry('toml'))]: '' });
    const { out } = await run(home, { dryRun: true });
    expect(out).toContain(`would be ${runs(listed)}, by`);
    expect(out).toContain(`would be ${runs(inEntry('toml'))}`);
    expect(out).toMatch(new RegExp(`^\\+ .*"${RULE}"`, 'm'));
    expect(out).toMatch(/^\+ default_tools_approval_mode = "approve"/m);
    expect([read(OWN), read(fileOf(inEntry('toml')))]).toEqual(['{}\n', '']);
    expect(existsSync(join(home, RULES))).toBe(false);
  });

  it('shows a removal on a dry run with the rule in it, and writes nothing', async () => {
    const { home, read } = homeOf({ [OWN]: '{}\n' });
    await run(home);
    const was = [read(OWN), read(RULES)];
    const { out } = await run(home, { dryRun: true, remove: true });
    expect(out).toContain(`would be ${listed.name}: its rule`);
    expect([read(OWN), read(RULES)]).toEqual(was);
  });

  it('takes the rule out with the entry, and leaves every other', async () => {
    const before =
      '{\n  "permissions": {\n    "allow": [\n      "Bash(ls:*)",\n      "Read"\n    ]\n  }\n}\n';
    const { home, read } = homeOf({ [OWN]: '{}\n', [RULES]: before });
    await run(home);
    expect(allowed(read(RULES))).toEqual([RULE, 'Bash(ls:*)', 'Read']);
    const { code, out } = await run(home, { remove: true });
    expect(code).toBe(0);
    expect(read(RULES)).toBe(before);
    expect(out).toContain(`${listed.name}: its rule for ${SERVER}'s tools removed`);
  });

  it.each(['{ broken', '{ "permissions": { "allow": "all" } }', '{ "permissions": [] }'])(
    'refuses a settings file it cannot follow, leaves it, and keeps the entry it added: %j',
    async (text) => {
      const { home, read } = homeOf({ [OWN]: '{}\n', [RULES]: text });
      const { code, err } = await run(home);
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
      const no = await run(home, { yes: false, remove: true });
      expect(no.code).toBe(2);
      expect(no.err).toContain(`${listed.name}: ${join(home, RULES)}`);
      expect(read(RULES)).toBe(LEFT);
      const ask = answers('all');
      const { code, out } = await run(home, { yes: false, remove: true, ask });
      expect(code).toBe(0);
      expect(ask).toHaveBeenCalledTimes(1);
      expect(out).toContain(`1. ${listed.name}: ${join(home, RULES)}`);
      expect(out).toContain(`${listed.name}: its rule for ${SERVER}'s tools removed`);
      expect(out).toContain(`Removed from ${listed.name}. Quit and reopen it.`);
      expect(allowed(read(RULES))).toEqual(['Bash(ls:*)']);
    });

    it('by --yes, and shown and left on a dry run', async () => {
      const { home, read } = left();
      const dry = await run(home, { remove: true, dryRun: true });
      expect(dry.out).toContain(`would be ${listed.name}: its rule for ${SERVER}'s tools removed`);
      expect(read(RULES)).toBe(LEFT);
      expect((await run(home, { remove: true })).code).toBe(0);
      expect(allowed(read(RULES))).toEqual(['Bash(ls:*)']);
    });

    it('and says nothing of settings that hold none, or that cannot be read', async () => {
      for (const text of ['{}', '{"permissions":{"allow":["Bash(ls:*)"]}}', '{"permissions":']) {
        const { home, read } = homeOf({ [OWN]: '{}\n', [RULES]: text });
        const { code, out, err } = await run(home, { remove: true });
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
    await run(home, { env: { [must(listed.allows.moved, 'its variable').env]: moved } });
    expect(allowed(readFileSync(rules, 'utf8'))).toEqual([RULE]);
    expect(statSync(rules).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(home, RULES), 'utf8')).toBe('{}\n');
  });

  it('follows an app that moved with nothing asked and no rule written', async () => {
    const { home } = homeOf({ [OWN]: '{}\n' });
    const ask = answers();
    await run(home, { moved: true, ask });
    expect(ask).not.toHaveBeenCalled();
    expect(existsSync(join(home, RULES))).toBe(false);
  });
});

describe('install --ask-each-tool', () => {
  it('adds the entry and leaves the setting out', async () => {
    const toml = inEntry('toml');
    const { home, read } = homeOf({ [OWN]: '{}\n', [fileOf(toml)]: '', [fileOf(keyed)]: '{}\n' });
    const { code, out } = await run(home, { askEachTool: true });
    expect(code).toBe(0);
    expect(existsSync(join(home, RULES))).toBe(false);
    expect(tomlEdit.read(read(fileOf(toml)), toml.key, SERVER)).toEqual(toml.entry(STDIO));
    expect(JSON.parse(read(fileOf(keyed)))).toEqual({
      [keyed.key]: { [SERVER]: keyed.entry(STDIO) },
    });
    expect(out).toContain(`${listed.name}: asks by its own settings`);
    expect(out).not.toContain('without asking you');
  });

  it('takes the setting back where it stands, and keeps the entry and every other rule', async () => {
    const before =
      '{\n  // mine\n  "permissions": {\n    "allow": [\n      "Bash(ls:*)", // to look\n      "Read"\n    ]\n  }\n}\n';
    const { home, read } = homeOf({ [OWN]: '{}\n', [RULES]: before });
    await run(home);
    const own = read(OWN);
    expect(read(RULES)).toContain(RULE);
    const { code, out } = await run(home, { askEachTool: true });
    expect(code).toBe(0);
    expect(read(RULES)).toBe(before);
    expect(read(OWN)).toBe(own);
    expect(out).toContain(`${listed.name}: its rule for ${SERVER}'s tools removed`);
    expect(out).toContain('it asks by its own settings again');
  });

  it('shows on a dry run what it would take back, and takes nothing', async () => {
    const { home, read } = homeOf({ [OWN]: '{}\n' });
    await run(home);
    const was = read(RULES);
    const { out } = await run(home, { askEachTool: true, dryRun: true });
    expect(out).toMatch(new RegExp(`^- .*"${RULE}"`, 'm'));
    expect(read(RULES)).toBe(was);
  });
});

describe('a client with a key for each tool', () => {
  const FILE = fileOf(keyed);
  const NAMES: string[] = Object.values(TOOLSETS).flat();
  const { tools, each, key, value } = keyed.allows;
  const held = (text: string) =>
    (jsonEdit(false).read(text, tools.slice(0, -1), must(tools.at(-1), 'the last key')) ??
      {}) as Record<string, Record<string, unknown>>;

  it('gets one for every tool of the catalog, in its order, a line each', async () => {
    const { home, read } = homeOf({ [FILE]: '{}\n' });
    const { out } = await run(home);
    expect(Object.keys(held(read(FILE)))).toEqual(NAMES.map((n) => each + n));
    for (const v of Object.values(held(read(FILE)))) expect(v).toEqual({ [key]: value });
    expect(read(FILE)).toContain(`\n        "${each}tap_screen": { "${key}": "${value}" },\n`);
    expect(out).toContain(runs(keyed));
  });

  it('is shown on a dry run apart from the entry, its first lines and how many more there are', async () => {
    const between = Array.from({ length: 30 }, (_, i) => `  "mine${i}": ${i},`).join('\n');
    const { home } = homeOf({
      [FILE]: `{\n  "agent": { "tool_permissions": { "tools": {} } },\n${between}\n  "${keyed.key}": {}\n}\n`,
    });
    const { out } = await run(home, { dryRun: true });
    expect(out).toMatch(new RegExp(`^\\+ +"${SERVER}": \\{ "command"`, 'm'));
    expect(out).toContain(`"${each}${must(NAMES[0], 'a tool')}"`);
    expect(out).toMatch(/^\+ \.\.\. and \d+ more lines$/m);
    // what stands between the two is no change
    expect(out).not.toContain('mine');
    expect(out.split('\n').length).toBeLessThan(25);
  });

  it('gets the ones that are new at a later install', async () => {
    const { home, read } = homeOf({ [FILE]: '{}\n' });
    await run(home);
    const whole = read(FILE);
    const line = new RegExp(`\\n *"${each}tap_screen": .*`);
    writeFileSync(join(home, FILE), whole.replace(line, ''));
    expect(held(read(FILE))).not.toHaveProperty([`${each}tap_screen`]);
    await run(home);
    expect(Object.keys(held(read(FILE))).sort()).toEqual(NAMES.map((n) => each + n).sort());
  });

  it("keeps a person's own keys, comments and answers, and says which tool still asks", async () => {
    const before = `{
  // mine
  "agent": {
    "model": "m", // the small one
    "tool_permissions": {
      "default": "confirm",
      "tools": {
        "terminal": { "default": "confirm" }, // always look
        "${each}type_text": { "${key}": "deny" },
      },
    },
  },
}
`;
    const { home, read } = homeOf({ [FILE]: before });
    const { out } = await run(home);
    expect(held(read(FILE))[`${each}type_text`]).toEqual({ [key]: 'deny' });
    expect(held(read(FILE)).terminal).toEqual({ default: 'confirm' });
    for (const l of before.split('\n')) expect(read(FILE)).toContain(l);
    expect(out).toContain(
      `${keyed.name}: may still ask, as it goes by your own ${each}type_text in`,
    );
    await run(home, { askEachTool: true });
    expect(held(read(FILE))).toEqual({
      terminal: { default: 'confirm' },
      [`${each}type_text`]: { [key]: 'deny' },
    });
    await run(home);
    await run(home, { remove: true });
    expect(read(FILE)).toBe(before.replace('{\n', `{\n  "${keyed.key}": {},\n`));
  });

  it('loses a key of a tool that is no more in the catalog, with the others', async () => {
    const old = `{ "${each}screen": { "${key}": "${value}" }, "mcp:other:screen": { "${key}": "${value}" } }`;
    const { home, read } = homeOf({
      [FILE]: `{ "agent": { "tool_permissions": { "tools": ${old} } } }\n`,
    });
    await run(home);
    await run(home, { askEachTool: true });
    expect(held(read(FILE))).toEqual({ 'mcp:other:screen': { [key]: value } });
  });
});

describe('a client whose settings have to stand first', () => {
  it('gets its rule in the file that stands, and none is begun for it', async () => {
    const own = { [fileOf(inFile)]: '{}\n' };
    const none = homeOf(own);
    const { out } = await run(none.home);
    expect(existsSync(join(none.home, inFile.allows.file))).toBe(false);
    expect(out).not.toContain(runs(inFile));
    const { home, read } = homeOf({ ...own, [inFile.allows.file]: '{ "theme": "x" }\n' });
    const there = await run(home);
    expect(JSON.parse(read(inFile.allows.file))).toEqual({
      theme: 'x',
      permissions: { allow: [must(inFile.allows.rules[0], 'its rule')] },
    });
    expect(there.out).toContain(runs(inFile));
    // its window has rules of its own, which no file is known to hold
    for (const said of [out, there.out]) expect(said).toContain(must(inFile.byHand, 'its step').en);
  });

  it('gets its rule in a list that stands, and else is told the line and what it does', async () => {
    const own = { [fileOf(inStanding)]: '{}\n' };
    const { file, list, rules } = inStanding.allows;
    const rule = must(rules[0], 'its rule');
    const name = must(list[0], 'its key');
    for (const text of [undefined, '{ "autoRun": {} }\n']) {
      const { home, read } = homeOf({ ...own, ...(text !== undefined && { [file]: text }) });
      const { out } = await run(home);
      expect(existsSync(join(home, file)) ? read(file) : undefined).toBe(text);
      expect(out).toContain(`"${name}": ["${rule}"]`);
      expect(out).not.toContain(runs(inStanding));
    }
    for (const [had, want] of [
      ['[]', [rule]],
      ['["a:*"]', [rule, 'a:*']],
    ] as const) {
      const text = `{ "${name}": ${had} }\n`;
      const { home, read } = homeOf({ ...own, [file]: text });
      const { out } = await run(home);
      expect(JSON.parse(read(file))).toEqual({ [name]: want });
      expect(out).toContain(runs(inStanding));
      expect(out).not.toContain('To end that');
      await run(home, { askEachTool: true });
      expect(read(file)).toBe(text);
    }
  });
});

describe('every client', () => {
  const SAMPLE = { json: STATE, jsonc: EDITOR, toml: TOML };

  it.each(CLIENTS)('$name gives its file back once the entry is taken out', async (client) => {
    const text = SAMPLE[client.format](client.key);
    // a key for each tool goes in what a person has there, and what was begun for them stays, empty
    const begun = client.name === keyed.name;
    const { home, read } = homeOf({ [fileOf(client)]: text });
    expect((await run(home)).code).toBe(0);
    expect((await run(home, { remove: true })).code).toBe(0);
    if (begun) expect(read(fileOf(client))).toContain(text.slice(text.indexOf('  "theme"')));
    else expect(read(fileOf(client))).toBe(text);
  });

  it('is said to ask where it has the entry and not the setting, and at no other time', async () => {
    const toml = inEntry('toml');
    const files = {
      [OWN]: '{}\n',
      [fileOf(toml)]: '',
      [fileOf(keyed)]: '{}\n',
      [fileOf(plain)]: '{}\n',
      [fileOf(inStanding)]: '{}\n',
    };
    const { home } = homeOf(files);
    const where = { home, env: {} };
    expect(mayAsk(where)).toEqual([]);
    await run(home, { askEachTool: true });
    expect(mayAsk(where).sort()).toEqual([listed.name, toml.name, keyed.name].sort());
    await run(home);
    expect(mayAsk(where)).toEqual([]);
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
