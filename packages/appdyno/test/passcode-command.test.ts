import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SecretTool } from '@appdyno/core';
import { passcodeTool } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { passcodeAsFlag, passcodeCommand } from '../src/passcode-command.js';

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
    else if (!items.has(id)) return Promise.reject(new Error('none'));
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

describe('appdyno passcode', () => {
  it('saves what a person types unseen, and what a pipe holds, by the one store, and says neither back', async () => {
    const typed = random();
    const person = use({ typed });
    expect(await passcodeCommand(['set', '--device', ID], person.use)).toBe(0);
    expect(person.use.ask).toHaveBeenCalledOnce();
    expect(person.use.line).not.toHaveBeenCalled();
    expect(store.items.get(ID)).toBe(typed);
    const piped = random();
    const job = use({ piped });
    expect(await passcodeCommand(['set', '--device', ID], job.use)).toBe(0);
    expect(store.items.get(ID)).toBe(piped);
    expect(person.said).toEqual([`a passcode is saved for ${ID}`]);
    expect(job.said).toEqual([`a passcode is saved for ${ID}: it replaced the one saved`]);
    for (const value of [typed, piped]) {
      expect(store.argv.join(' ')).not.toContain(value);
      expect(everythingIn(state)).not.toContain(value);
    }
  });

  it('says whether one is saved, for a device and for all, and forgets it', async () => {
    const value = random();
    await passcodeCommand(['set', '--device', ID], use({ piped: value }).use);
    const { said, use: u } = use({});
    expect(await passcodeCommand(['status', '--device', ID], u)).toBe(0);
    expect(await passcodeCommand(['status'], u)).toBe(0);
    expect(await passcodeCommand(['forget', '--device', ID], u)).toBe(0);
    expect(await passcodeCommand(['status', '--device', ID], u)).toBe(0);
    expect(await passcodeCommand(['status'], u)).toBe(0);
    expect(said).toEqual([
      `${ID}: saved`,
      `${ID}: saved`,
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
      expect(await passcodeCommand(args, u)).toBe(2);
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
    await passcodeCommand(['set', '--device', ID], use({ piped: random() }).use);
    vi.stubEnv('APPDYNO_NO_PASSCODE', '1');
    const value = random();
    const off = use({ piped: value });
    expect(await passcodeCommand(['set', '--device', ID], off.use)).toBe(1);
    expect(off.said.join('\n')).toContain('a saved passcode is off');
    expect(store.items.get(ID)).not.toBe(value);
    expect(await passcodeCommand(['status', '--device', ID], off.use)).toBe(0);
    expect(await passcodeCommand(['forget', '--device', ID], off.use)).toBe(0);
    expect(store.items.size).toBe(0);
  });

  it('saves nothing where nothing was given, and names its use where no device was', async () => {
    const none = use({ piped: '' });
    expect(await passcodeCommand(['set', '--device', ID], none.use)).toBe(1);
    expect(await passcodeCommand(['set'], none.use)).toBe(2);
    expect(store.items.size).toBe(0);
  });
});
