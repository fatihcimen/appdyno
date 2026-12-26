import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Device, DeviceProvider, SecretTool } from '@appdyno/core';
import { passcodeTool } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asHost } from '@appdyno/testing/fake-host.js';
import { passcodeAsFlag, passcodeCommand } from '../src/passcode-command.js';

// the store's fakes speak the Mac's commands: on Linux the store would take its secret service's
asHost('darwin');

const random = () => `pc-${randomBytes(9).toString('base64url')}`;

/** What the store was given, by the Mac's commands, in memory: no keychain hears of a test. */
function fakeStore() {
  const items = new Map<string, string>();
  const argv: string[] = [];
  const tool: SecretTool = (_file, args, stdin) => {
    argv.push(...args);
    const words = args[0] === '-i' ? (stdin ?? '').trim().split(' ') : args;
    const id = words[words.indexOf('-a') + 1] ?? '';
    if (args[0] === '-i') items.set(id, Buffer.from(words.at(-1) ?? '', 'hex').toString('utf8'));
    else if (!items.has(id)) return Promise.reject(Object.assign(new Error('none'), { code: 44 }));
    else if (args[0] === 'delete-generic-password') items.delete(id);
    return Promise.resolve('');
  };
  return { items, argv, tool };
}

/** A person at a terminal who types `typed` unseen, or with none a pipe that holds `piped`. */
const use = ({ typed, piped }: { typed?: string; piped?: string }) => {
  const said: string[] = [];
  return {
    said,
    use: {
      ...(typed !== undefined && { ask: vi.fn(() => Promise.resolve(typed)) }),
      line: vi.fn(() => Promise.resolve(piped ?? '')),
      say: (line: string) => void said.push(line),
    },
  };
};

const everythingIn = (dir: string): string =>
  existsSync(dir)
    ? readdirSync(dir)
        .map((f) => {
          const p = join(dir, f);
          return statSync(p).isDirectory() ? everythingIn(p) : readFileSync(p, 'utf8');
        })
        .join('\n')
    : '';

let state: string;
let store: ReturnType<typeof fakeStore>;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-passcode-cli-'));
  vi.stubEnv('APPDYNO_STATE_DIR', state);
  store = fakeStore();
  passcodeTool(store.tool, join(state, 'passcode'));
});
afterEach(() => {
  vi.unstubAllEnvs();
  passcodeTool(() => Promise.reject(new Error('no store outside a test')));
});

const ID = 'emulator-5554';
/** What the emulator behind that serial is, which its passcode is kept under: its AVD. */
const AVD = 'Pixel_9_API_36';
const SIMULATOR = 'B789FCB7-884F-447C-A1CF-2C5A59EB9B9D';

/** The devices connected: an emulator, and a booted simulator. */
const provider: DeviceProvider = {
  list: () =>
    Promise.resolve([
      { serial: ID, state: 'device', ready: true },
      { serial: SIMULATOR, state: 'booted', ready: true },
    ]),
  handles: (serial) => serial === ID || serial === SIMULATOR,
  open: (serial) =>
    ({ serial, ...(serial === ID && { identity: () => Promise.resolve(AVD) }) }) as Device,
};
const run = (args: string[], use: Parameters<typeof passcodeCommand>[1]) =>
  passcodeCommand(args, use, [provider]);

describe('appdyno passcode', () => {
  it('saves what a person types unseen, and what a pipe holds, by the one store, and says neither back', async () => {
    const typed = random();
    const person = use({ typed });
    expect(await run(['set', '--device', ID], person.use)).toBe(0);
    expect(person.use.ask).toHaveBeenCalledOnce();
    expect(person.use.line).not.toHaveBeenCalled();
    expect(store.items.get(AVD)).toBe(typed);
    const piped = random();
    const job = use({ piped });
    expect(await run(['set', '--device', ID], job.use)).toBe(0);
    expect(store.items.get(AVD)).toBe(piped);
    expect(person.said).toEqual([`a passcode is saved for ${ID}`]);
    expect(job.said).toEqual([`a passcode is saved for ${ID}: it replaced the one saved`]);
    for (const value of [typed, piped]) {
      expect(store.argv.join(' ')).not.toContain(value);
      expect(everythingIn(state)).not.toContain(value);
    }
  });

  it('says whether one is saved, for a device and for all, and forgets it', async () => {
    const value = random();
    await run(['set', '--device', ID], use({ piped: value }).use);
    const { said, use: u } = use({});
    expect(await run(['status', '--device', ID], u)).toBe(0);
    expect(await run(['status'], u)).toBe(0);
    expect(await run(['forget', '--device', ID], u)).toBe(0);
    expect(await run(['status', '--device', ID], u)).toBe(0);
    expect(await run(['status'], u)).toBe(0);
    expect(said).toEqual([
      `${ID}: saved`,
      `${AVD}: saved`,
      `the passcode of ${ID} is forgotten`,
      `${ID}: none saved`,
      'no passcode is saved',
    ]);
    expect(said.join()).not.toContain(value);
    expect(store.items.size).toBe(0);
  });

  it('refuses a passcode given as a flag or an argument, in words without it, and saves nothing', async () => {
    const value = random();
    for (const args of [
      ['set', '--device', ID, '--passcode', value],
      ['set', '--device', ID, `--value=${value}`],
      ['set', value, '--device', ID],
    ]) {
      const { said, use: u } = use({ typed: random() });
      expect(await run(args, u)).toBe(2);
      expect(said.join('\n')).toContain('never a flag or an argument');
      expect(said.join('\n')).not.toContain(value);
      expect(u.ask).not.toHaveBeenCalled();
    }
    expect(store.items.size).toBe(0);
  });

  it('refuses one given to set-device as a flag, and lets its status be read', () => {
    const value = random();
    for (const args of [
      ['--name', 'passcode', '--value', value],
      ['--name=passcode', `--value=${value}`],
      ['passcode', value],
      ['--device', 'emulator-5554', 'passcode', value],
      ['--json', JSON.stringify({ name: 'passcode', value })],
      ['--name', 'passcode', '--value', ''],
    ]) {
      const said = passcodeAsFlag('set-device', args);
      expect(said).toContain('never a flag or an argument');
      expect(said).not.toContain(value);
    }
    expect(passcodeAsFlag('set-device', ['--name', 'passcode'])).toBeUndefined();
    expect(passcodeAsFlag('set-device', ['passcode', '--device', 'emulator-5554'])).toBeUndefined();
    expect(passcodeAsFlag('set-device', ['--name', 'locale', '--value', 'tr-TR'])).toBeUndefined();
    expect(passcodeAsFlag('type-text', ['--text', 'passcode', '--value', 'x'])).toBeUndefined();
  });

  it('saves nothing where APPDYNO_NO_PASSCODE turns it off, and still forgets and says', async () => {
    await run(['set', '--device', ID], use({ piped: random() }).use);
    vi.stubEnv('APPDYNO_NO_PASSCODE', '1');
    const value = random();
    const off = use({ piped: value });
    expect(await run(['set', '--device', ID], off.use)).toBe(1);
    expect(off.said.join('\n')).toContain('a saved passcode is off');
    expect(store.items.get(AVD)).not.toBe(value);
    expect(await run(['status', '--device', ID], off.use)).toBe(0);
    expect(await run(['forget', '--device', ID], off.use)).toBe(0);
    expect(store.items.size).toBe(0);
  });

  it('keeps it for the device behind the serial, which another serial of that device finds', async () => {
    await run(['set', '--device', ID], use({ piped: random() }).use);
    // the same emulator on another port, and another emulator on this one
    const moved: DeviceProvider = {
      ...provider,
      list: () => Promise.resolve([{ serial: 'emulator-5556', state: 'device', ready: true }]),
      handles: () => true,
      open: (serial) => ({ serial, identity: () => Promise.resolve(AVD) }) as Device,
    };
    const other: DeviceProvider = {
      ...provider,
      open: (serial) => ({ serial, identity: () => Promise.resolve('Another_AVD') }) as Device,
    };
    const { said, use: u } = use({});
    expect(await passcodeCommand(['status', '--device', 'emulator-5556'], u, [moved])).toBe(0);
    expect(await passcodeCommand(['status', '--device', ID], u, [other])).toBe(0);
    expect(said).toEqual(['emulator-5556: saved', `${ID}: none saved`]);
  });

  it('saves none for a simulator, nor for a device that is not connected', async () => {
    const value = random();
    const sim = use({ piped: value });
    expect(await run(['set', '--device', SIMULATOR], sim.use)).toBe(1);
    expect(sim.said.join('\n')).toContain('A simulator has no passcode');
    const gone = use({ piped: value });
    expect(await run(['set', '--device', 'emulator-5560'], gone.use)).toBe(1);
    expect(gone.said.join('\n')).toContain('is not connected');
    expect(sim.use.line).not.toHaveBeenCalled();
    expect(gone.use.line).not.toHaveBeenCalled();
    expect(store.items.size).toBe(0);
    // one not connected is still forgotten and said, by what status lists it under
    await run(['set', '--device', ID], use({ piped: random() }).use);
    const { said, use: u } = use({});
    expect(await passcodeCommand(['status', '--device', AVD], u)).toBe(0);
    expect(await passcodeCommand(['forget', '--device', AVD], u)).toBe(0);
    expect(said).toEqual([`${AVD}: saved`, `the passcode of ${AVD} is forgotten`]);
    expect(store.items.size).toBe(0);
  });

  it('saves nothing where nothing was given, and names its use where no device was', async () => {
    const none = use({ piped: '' });
    expect(await run(['set', '--device', ID], none.use)).toBe(1);
    expect(await run(['set'], none.use)).toBe(2);
    expect(store.items.size).toBe(0);
  });
});
