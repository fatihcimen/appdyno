import { mkdtempSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import { paths } from '@appdyno/hub';
import { GOALS, INSTRUCTIONS, instructionsFor } from '@appdyno/mcp';
import {
  asksOf,
  DEFAULT_POLICY,
  inToolsets,
  opsFor,
  ServerContext,
  setAskFirst,
  setOtherApps,
  TOOLSET_NAMES,
  TOOLSETS,
  toolsetsOf,
  type Policy,
  type Toolset,
} from '@appdyno/ops';
import { linkedClient } from '@appdyno/testing/calls.js';
import { policyFor } from '../src/allow.js';
import { allowFlags, drivenByAi, goalsOf, ownPaths, policyOf, tokenFromEnv } from '../src/serve.js';
import { COMMANDS } from '../src/usage.js';

it('offers each goal as a prompt where every tool it calls is listed, and no prompts where none is', () => {
  const ctx = new ServerContext(DEFAULT_POLICY, []);
  const offered = (sets?: string) =>
    goalsOf(ctx, inToolsets(opsFor(ctx), toolsetsOf(sets)))?.list.map((p) => p.name);
  expect(offered()).toEqual(['reproduce_bug', 'check_slowdown', 'make_regression_test']);
  // all but network, as 1.5.4 offered none with: reproduce_bug alone keeps the requests
  expect(offered('core,device,apps,evidence,perf')).toEqual([
    'check_slowdown',
    'make_regression_test',
  ]);
  expect(offered('core,device,evidence,network')).toEqual([
    'reproduce_bug',
    'make_regression_test',
  ]);
  expect(offered('device,evidence,perf')).toEqual(['check_slowdown']);
  // ask_person, for the steps that are a person's, is in each one
  expect(offered('core,apps,evidence,network,perf')).toBeUndefined();
  expect(offered('core,evidence')).toBeUndefined();
  for (const one of TOOLSET_NAMES) expect(offered(one)).toBeUndefined();
  ctx.close();
});

it("lists in tests' servers the goals it offers with every tool, so what they measure is what a client reads", async () => {
  const ctx = new ServerContext(DEFAULT_POLICY, []);
  expect(GOALS).toEqual(goalsOf(ctx, opsFor(ctx))?.list.map((p) => p.name));
  const client = await linkedClient(ctx);
  expect((await client.listPrompts()).prompts.map((p) => p.name)).toEqual(GOALS);
  expect(client.getInstructions()).toBe(INSTRUCTIONS);
  await client.close();
  ctx.close();
});

it('names in its instructions, whatever groups are listed, only the tools and prompts served, in fewer words', () => {
  const ctx = new ServerContext(DEFAULT_POLICY, []);
  const names = [...Object.values(TOOLSETS).flat(), ...paths.map((p) => p.id)];
  const every = TOOLSET_NAMES.reduce<Toolset[][]>(
    (all, set) => [...all, ...all.map((some) => [...some, set])],
    [[]],
  );
  for (const sets of every.slice(1)) {
    const ops = inToolsets(opsFor(ctx), sets);
    const prompts = (goalsOf(ctx, ops)?.list ?? []).map((p) => p.name);
    const text = instructionsFor(Object.keys(ops), prompts);
    const served = [...Object.keys(ops), ...prompts];
    const named = names.filter((n) => new RegExp(`\\b${n}\\b`).test(text));
    expect(
      named.filter((n) => !served.includes(n)),
      sets.join(','),
    ).toEqual([]);
    expect(text.length, sets.join(',')).toBeLessThanOrEqual(INSTRUCTIONS.length);
    if (sets.length === TOOLSET_NAMES.length) expect(text).toBe(INSTRUCTIONS);
  }
  ctx.close();
});

it('says on the tools page, in both languages, the groups each goal is offered with', () => {
  for (const [page, and] of [
    ['tools.md', 'and'],
    ['tools.tr.md', 've'],
  ] as const) {
    const text = readFileSync(join(import.meta.dirname, '../../../docs/reference', page), 'utf8');
    for (const p of paths) {
      const sets = TOOLSET_NAMES.filter((s) =>
        p.tools.some((t) => (TOOLSETS[s] as readonly string[]).includes(t)),
      ).map((s) => `\`${s}\``);
      expect(text, page).toContain(
        `- \`${p.id}\`: ${sets.slice(0, -1).join(', ')} ${and} ${sets.slice(-1).join('')}\n`,
      );
    }
  }
});

it('takes a token that is long enough and fits in a URL, and refuses any other by its fix', () => {
  expect(tokenFromEnv(undefined)).toBeUndefined();
  const good = 'a1b2c3d4'.repeat(4);
  expect(tokenFromEnv(good)).toBe(good);
  for (const bad of ['', 'short', `${good}/`, `${good} `, `${good}?a=b`])
    expect(() => tokenFromEnv(bad)).toThrow('openssl rand -hex 32');
});

it('lets other apps be used until a person turns that off, by a flag, a variable or the Mac app', () => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-serve-')));
  const uses = ({ otherApps }: Policy) =>
    typeof otherApps === 'function' ? otherApps() : otherApps;
  const serverOf = (policy: Policy) => drivenByAi(new ServerContext(policy, [])).policy;
  const plain = serverOf(policyOf({}, {}));
  expect(uses(plain)).toBe(true);
  setOtherApps(false);
  // a server that runs already hears it too, and a person's own window or command is not held
  expect([uses(plain), policyOf({}, {}).otherApps]).toEqual([false, undefined]);
  setOtherApps(true);
  expect(uses(plain)).toBe(true);
  // the flag holds whatever the app says
  expect(uses(serverOf(policyOf({ 'no-other-apps': true }, {})))).toBe(false);
  expect(policyOf({}, { APPDYNO_NO_OTHER_APPS: '1' }).otherApps).toBe(false);
});

it('asks a person first once they turn that on in the Mac app, in a server that runs already too', () => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-serve-')));
  const asksIn = (policy: Policy) => asksOf(drivenByAi(new ServerContext(policy, [])).policy);
  const running = drivenByAi(new ServerContext(policyOf({}, {}), [])).policy;
  expect(asksOf(running)).toBeUndefined();
  setAskFirst(true);
  // a person's own window or command asks nothing of them for it
  expect([asksOf(running), asksOf(policyOf({}, {}))]).toEqual(['person', undefined]);
  // where nobody can be asked, or a flag has them asked, the switch changes nothing
  expect(asksIn(policyOf({ http: '127.0.0.1:0' }, {}))).toBe('nobody');
  setAskFirst(false);
  expect([asksOf(running), asksIn(policyOf({ ask: true }, {}))]).toEqual([undefined, 'person']);
});

it('refuses an allow list given empty, by flag or variable, as it would let in every one', () => {
  for (const values of [{ 'allow-devices': '' }, { 'allow-apps': ' , ' }, { 'allow-urls': ' ' }])
    expect(() => policyOf(values, {})).toThrow('is empty, which would let in every one');
  for (const name of ['APPDYNO_ALLOW_DEVICES', 'APPDYNO_ALLOW_APPS', 'APPDYNO_ALLOW_URLS'])
    expect(() => policyOf({}, { [name]: '' })).toThrow(`(${name}) is empty`);
  // none given is no list, as before
  expect(policyOf({}, {})).toMatchObject({ apps: [] });
  expect(policyOf({}, {}).devices).toBeUndefined();
  expect(policyOf({ 'allow-devices': '^emulator-' }, {}).devices?.test('emulator-5554')).toBe(true);
});

it("writes where a command line's own path says, and holds a server's tool calls to its folders", () => {
  // a server's: the folders it was started with, and no more
  expect(policyOf({}, {}).writeDirs).toEqual([]);
  expect(policyOf({ 'allow-write': ['/a'] }, { APPDYNO_ALLOW_WRITE: '/b:/c' }).writeDirs).toEqual([
    '/a',
    '/b',
    '/c',
  ]);
  // a command's: the disk's root, which every path is inside
  expect(policyOf(ownPaths({}), {}).writeDirs).toEqual(['/']);
  expect(policyOf(ownPaths({ 'allow-write': ['/a'] }), {}).writeDirs).toEqual(['/a', '/']);
});

it("listens for appdyno's proxy on one address of this Mac's a person names, for one device's, and on no other", () => {
  const phone = { 'proxy-client': '192.168.1.30' };
  expect(policyOf({}, {}).proxyAddress).toBeUndefined();
  expect(policyOf({ 'proxy-address': '192.168.1.20', ...phone }, {})).toMatchObject({
    proxyAddress: '192.168.1.20',
    proxyClient: '192.168.1.30',
  });
  expect(
    policyOf({}, { APPDYNO_PROXY_ADDRESS: 'fd00::2', APPDYNO_PROXY_CLIENT: 'fd00::3' }),
  ).toMatchObject({ proxyAddress: 'fd00::2', proxyClient: 'fd00::3' });
  for (const bad of ['0.0.0.0', '::', 'my-mac.local', '192.168.1.20:8080']) {
    expect(() => policyOf({ 'proxy-address': bad, ...phone }, {})).toThrow('takes one address');
    expect(() => policyOf({ 'proxy-address': '192.168.1.20', 'proxy-client': bad }, {})).toThrow(
      '--proxy-client takes the one address',
    );
  }
  // an address open to the network takes the one device a person points at it, never anyone who can reach it
  expect(() => policyOf({ 'proxy-address': '192.168.1.20' }, {})).toThrow(
    '--proxy-address takes --proxy-client too',
  );
  expect(() => policyOf(phone, {})).toThrow('--proxy-client goes with --proxy-address');
});

it('lets a lease make devices of the pool only up to the number --pool-max gives', () => {
  expect(policyOf({}, {}).poolMax).toBeUndefined();
  expect(policyOf({ 'pool-max': '3' }, {}).poolMax).toBe(3);
  expect(policyOf({}, { APPDYNO_POOL_MAX: '2' }).poolMax).toBe(2);
  for (const bad of ['0', '-1', '1.5', 'x'])
    expect(() => policyOf({ 'pool-max': bad }, {})).toThrow(
      `--pool-max takes a number of devices, not ${bad}`,
    );
});

it('allows a build ahead by its own flag or variable, and by no other', () => {
  expect(policyOf({ 'allow-build': true }, {}).allowBuild).toBe(true);
  expect(policyOf({}, { APPDYNO_ALLOW_BUILD: '1' }).allowBuild).toBe(true);
  expect(policyOf({ 'allow-cloud': true }, {}).allowCloud).toBe(true);
  expect(policyOf({}, { APPDYNO_ALLOW_CLOUD: '1' }).allowCloud).toBe(true);
  expect(policyOf({}, {}).allowCloud).toBeUndefined();
  for (const env of [{}, { APPDYNO_ALLOW_BUILD: '0' }, { APPDYNO_ALLOW_DATA_LOSS: 'all' }])
    expect(policyOf({}, env).allowBuild).toBeUndefined();
});

it("takes the form's folders as a person writes them, their home by ~, and refuses one that is no whole path", () => {
  const home = homedir();
  for (const empty of ['', '  ', '${user_config.allow_write}'])
    expect(policyOf({}, { APPDYNO_FORM_ALLOW_WRITE: empty }).writeDirs).toEqual([]);
  expect(
    policyOf(
      { 'allow-write': ['/a'] },
      { APPDYNO_FORM_ALLOW_WRITE: '~/Desktop/appdyno: /tmp/shots' },
    ).writeDirs,
  ).toEqual(['/a', join(home, 'Desktop/appdyno'), '/tmp/shots']);
  expect(() => policyOf({}, { APPDYNO_FORM_ALLOW_WRITE: 'shots' })).toThrow(
    'take a whole path, as ~/Desktop/appdyno or /Users/me/shots, not shots',
  );
});

it('reads the secrets of the variable and of the file, and stops at a file it cannot read', () => {
  expect(policyOf({}, { APPDYNO_SECRETS: 'a1,b22' }).secrets).toEqual(['b22', 'a1']);
  expect(() => policyOf({}, { APPDYNO_SECRETS_FILE: '/no/such/file' })).toThrow(
    'APPDYNO_SECRETS_FILE: cannot read /no/such/file',
  );
});

it("takes an install form's field as the person left it: empty is no list, and what is written is held to the same", () => {
  const fields = ['DEVICES', 'APPS', 'URLS'].map((f) => `APPDYNO_FORM_ALLOW_${f}`);
  // empty, and the manifest's own placeholder, which a client leaves where a field has no value
  for (const empty of ['', '  ', '${user_config.allow_devices}'])
    for (const name of fields) {
      const policy = policyOf({}, { [name]: empty });
      expect(policy.apps).toEqual([]);
      expect([policy.devices, policy.urls]).toEqual([undefined, undefined]);
    }
  const policy = policyOf(
    {},
    {
      APPDYNO_FORM_ALLOW_DEVICES: '^emulator-',
      APPDYNO_FORM_ALLOW_APPS: 'a.b, c.d',
      APPDYNO_FORM_ALLOW_URLS: '^https://a\\.test/',
    },
  );
  expect(policy.devices?.test('emulator-5554')).toBe(true);
  expect(policy.devices?.test('R68')).toBe(false);
  expect(policy.apps).toEqual(['a.b', 'c.d']);
  expect(policy.urls?.test('https://a.test/x')).toBe(true);
  expect(() => policyOf({}, { APPDYNO_FORM_ALLOW_DEVICES: 'emu|' })).toThrow(
    'matches the empty text',
  );
  expect(() => policyOf({}, { APPDYNO_FORM_ALLOW_APPS: ' , ' })).toThrow('is empty');
  // a flag or the server's own variable comes first, and its empty value is refused as before
  expect(policyOf({ 'allow-apps': 'x.y' }, { APPDYNO_FORM_ALLOW_APPS: 'a.b' }).apps).toEqual([
    'x.y',
  ]);
  expect(() => policyOf({}, { APPDYNO_ALLOW_APPS: '', APPDYNO_FORM_ALLOW_APPS: 'a.b' })).toThrow(
    '(APPDYNO_ALLOW_APPS) is empty',
  );
});

it('refuses a device or link pattern that matches the empty text, as one side of it unset leaves', () => {
  for (const values of [
    { 'allow-devices': 'emu|' },
    { 'allow-devices': '|' },
    { 'allow-urls': '.*' },
  ])
    expect(() => policyOf(values, {})).toThrow('matches the empty text');
  expect(() => policyOf({}, { APPDYNO_ALLOW_DEVICES: '^R68|' })).toThrow(
    '(APPDYNO_ALLOW_DEVICES) matches the empty text',
  );
  expect(policyOf({ 'allow-devices': '^emulator-5554$|^R68' }, {}).devices?.test('x')).toBe(false);
});

it('gives a server it starts the devices and apps it keeps to, by flag, which that server reads as its own', () => {
  const hub = policyOf({ 'allow-devices': '^emulator-5554$' }, { APPDYNO_ALLOW_APPS: 'a.b, c.d' });
  const { values } = parseArgs({ args: allowFlags(hub), options: COMMANDS.mcp.flags });
  const server = policyOf(values, {});
  expect(server.devices?.source).toBe('^emulator-5554$');
  expect(server.apps).toEqual(['a.b', 'c.d']);
  expect(allowFlags(policyOf({}, {}))).toEqual([]);
});

describe('who is asked', () => {
  it('is nobody, with everything done, unless --ask or its variable says so', () => {
    expect(policyOf({}, {}).asks).toBeUndefined();
    expect(policyOf({ ask: true }, {}).asks).toBe('person');
    expect(policyOf({}, { APPDYNO_ASK: '1' }).asks).toBe('person');
    expect(policyOf({}, { APPDYNO_ASK: '0' }).asks).toBeUndefined();
    expect(policyFor({}).asks).toBeUndefined();
  });

  it('is nobody over --http, where what no flag allows is refused, --ask or not', () => {
    const http = '127.0.0.1:0';
    expect(policyOf({ http }, {}).asks).toBe('nobody');
    expect(policyOf({ http, ask: true }, { APPDYNO_ASK: '1' }).asks).toBe('nobody');
  });
});

describe('--locked', () => {
  const lists = {
    locked: true,
    'allow-devices': '^emulator-5554$',
    'allow-apps': 'a.b',
    'allow-urls': '^a:',
  };

  it('starts with every allow list given, and is held to them', () => {
    const policy = policyOf(lists, {});
    expect(policy).toMatchObject({ locked: true, apps: ['a.b'], writeDirs: [] });
    expect([policy.devices?.source, policy.urls?.source]).toEqual(['^emulator-5554$', '^a:']);
    // by the variables and the install form alike
    const env = { APPDYNO_ALLOW_DEVICES: '^emulator-', APPDYNO_FORM_ALLOW_APPS: 'a.b' };
    expect(policyOf({ locked: true, 'allow-urls': '^a:' }, env).locked).toBe(true);
    // nor is anyone asked, by its word either
    expect(policyOf({ locked: true, ask: true, 'allow-urls': '^a:' }, env).asks).toBe('nobody');
  });

  it('refuses to start with an allow list left out, naming each', () => {
    expect(() => policyOf({ locked: true }, {})).toThrow(
      '--locked needs --allow-devices, --allow-apps, --allow-urls: a locked server drives only the devices, apps and links it was given',
    );
    const { 'allow-urls': _urls, ...noLinks } = lists;
    expect(() => policyOf(noLinks, {})).toThrow('--locked needs --allow-urls:');
  });

  it('refuses to start with what lets more go ahead unasked, by flag, variable or form', () => {
    const refused: [Parameters<typeof policyOf>[0], NodeJS.ProcessEnv, string][] = [
      [{ 'allow-data-loss': 'virtual' }, {}, '--allow-data-loss'],
      [{}, { APPDYNO_ALLOW_DATA_LOSS: 'all' }, '--allow-data-loss'],
      [{ 'allow-power': 'virtual' }, {}, '--allow-power'],
      [{}, { APPDYNO_ALLOW_POWER: 'all' }, '--allow-power'],
      [{ 'allow-build': true }, {}, '--allow-build'],
      [{}, { APPDYNO_ALLOW_BUILD: '1' }, '--allow-build'],
      [{ 'allow-cloud': true }, {}, '--allow-cloud'],
      [{}, { APPDYNO_ALLOW_CLOUD: '1' }, '--allow-cloud'],
      [{ 'allow-write': ['/tmp'] }, {}, '--allow-write'],
      [{}, { APPDYNO_ALLOW_WRITE: '/tmp' }, '--allow-write'],
      [{}, { APPDYNO_FORM_ALLOW_WRITE: '/tmp' }, '--allow-write'],
    ];
    for (const [values, env, flag] of refused)
      expect(() => policyOf({ ...lists, ...values }, env), flag).toThrow(
        `--locked refuses ${flag} (or its variable)`,
      );
  });

  it("keeps a proxy address, which names one of this Mac's that a person chose and never every one", () => {
    const phone = { 'proxy-client': '192.168.1.30' };
    expect(policyOf({ ...lists, 'proxy-address': '192.168.1.20', ...phone }, {})).toMatchObject({
      locked: true,
      proxyAddress: '192.168.1.20',
    });
    for (const every of ['0.0.0.0', '::'])
      expect(() => policyOf({ ...lists, 'proxy-address': every, ...phone }, {})).toThrow(
        '--proxy-address',
      );
  });

  it('is off unless given, and the server that puts a device back after it starts as it did', () => {
    expect(policyOf({}, {}).locked).toBeUndefined();
    // the same command line, with one flag more
    const args = [
      '--locked',
      '--allow-devices',
      '^e$',
      '--allow-apps',
      'a.b',
      '--allow-urls',
      '^a:',
    ];
    const { values } = parseArgs({
      args: [...args, '--put-back-after', '1'],
      options: COMMANDS.mcp.flags,
    });
    expect(policyOf(values, {}).locked).toBe(true);
  });
});

it('turns a saved passcode off by --no-passcode or its variable, and leaves it on with neither', () => {
  expect(policyOf({ 'no-passcode': true }, {}).passcode).toBe(false);
  expect(policyOf({}, { APPDYNO_NO_PASSCODE: '1' }).passcode).toBe(false);
  expect(policyOf({}, {}).passcode).toBeUndefined();
  expect(policyFor({ policy: { passcode: false } }).passcode).toBe(false);
  expect(policyFor({ policy: {} }).passcode).toBeUndefined();
  // the variable turns it off for a program too, and off wins
  vi.stubEnv('APPDYNO_NO_PASSCODE', '1');
  try {
    expect(policyFor({ policy: {} }).passcode).toBe(false);
    expect(policyFor({ policy: { passcode: true } }).passcode).toBe(false);
  } finally {
    vi.unstubAllEnvs();
  }
});

it('gives --no-passcode to the servers the hub starts, where this one has it', () => {
  const flags = allowFlags(policyOf({ 'no-passcode': true }, {}));
  expect(flags).toEqual(['--no-passcode']);
  const { values } = parseArgs({ args: flags, options: COMMANDS.mcp.flags });
  expect(policyOf(values, {}).passcode).toBe(false);
});
