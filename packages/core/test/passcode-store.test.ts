import { randomBytes } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onHost } from '@appdyno/testing/fake-host.js';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  PASSCODE_CAP,
  PASSCODE_CAPPED,
  PASSCODE_SERVICE,
  PASSCODE_WRONG,
  keepPasscodeStateIn,
  passcodes,
  systemTool,
  type SecretTool,
} from '../src/passcode-store.js';

/** A passcode no other test or person has: a search for it finds this test's alone. */
const random = () => randomBytes(9).toString('base64url');

type Call = { file: string; args: string[]; stdin: string | undefined };

/** The Mac's keychain tool, in memory: the commands the store sends, and nothing of a real keychain. */
function fakeKeychain() {
  const items = new Map<string, string>();
  const calls: Call[] = [];
  const tool: SecretTool = (file, args, stdin) => {
    calls.push({ file, args, stdin });
    const account = (words: string[]) => words[words.indexOf('-a') + 1] ?? '';
    if (args[0] === '-i') {
      const words = (stdin ?? '').trim().split(' ');
      const hex = words[words.indexOf('-X') + 1] ?? '';
      items.set(account(words), Buffer.from(hex, 'hex').toString('utf8'));
      return Promise.resolve('');
    }
    const had = items.get(account(args));
    if (had === undefined) return Promise.reject(new Error('could not be found'));
    if (args[0] === 'delete-generic-password') items.delete(account(args));
    return Promise.resolve(args.includes('-w') ? `${had}\n` : 'attributes');
  };
  return { tool, items, calls };
}

/** Linux's secret-tool, in memory; `running: false` is a host with no secret service. */
function fakeSecretTool(running = true) {
  const items = new Map<string, string>();
  const calls: Call[] = [];
  const tool: SecretTool = (file, args, stdin) => {
    calls.push({ file, args, stdin });
    if (!running) return Promise.reject(new Error('no service'));
    const account = args.at(-1) ?? '';
    if (args[0] === 'store') items.set(account, stdin ?? '');
    if (args[0] === 'clear') items.delete(account);
    if (args[0] === 'lookup' && !items.has(account)) return Promise.reject(new Error('none'));
    return Promise.resolve(args[0] === 'lookup' ? (items.get(account) ?? '') : '');
  };
  return { tool, items, calls };
}

/** Every file under `dir`, with its text. */
const filesOf = (dir: string): Record<string, string> =>
  Object.fromEntries(
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory()
        ? Object.entries(filesOf(p))
        : [[p, readFileSync(p, 'utf8')]];
    }),
  );

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-passcode-'));
  process.env.APPDYNO_STATE_DIR = state;
});

const ID = 'emulator-5554';

describe.each([
  ['darwin', fakeKeychain],
  ['linux', fakeSecretTool],
] as const)('the passcode store on %s', (host, fake) => {
  it('saves, reads for the try and forgets with the secret in no argument and no file', () =>
    onHost(host, async () => {
      const secret = random();
      const { tool, items, calls } = fake();
      const store = passcodes(tool, state);
      expect(await store.save(ID, secret)).toEqual({ replaced: false });
      expect(items.get(ID)).toBe(secret);
      expect(await store.save(ID, secret)).toEqual({ replaced: true });
      expect(store.state(ID)).toEqual({ id: ID, saved: true, wrong: 0 });
      expect(await store.forTry(ID)).toBe(secret);
      expect(await store.forget(ID)).toBe(true);
      expect(items.has(ID)).toBe(false);
      const hex = Buffer.from(secret).toString('hex');
      for (const c of calls) {
        expect(c.args.join(' ')).not.toContain(secret);
        expect(c.args.join(' ')).not.toContain(hex);
      }
      expect(calls.some((c) => c.args.includes(PASSCODE_SERVICE))).toBe(true);
    }));

  it('writes nothing to disk at any call of the tool', () =>
    onHost(host, async () => {
      const secret = random();
      const { tool: real } = fake();
      const diffs: boolean[] = [];
      // the state folder before and after each call of the system's tool: the adapters write no file
      const tool: SecretTool = async (...a) => {
        const before = filesOf(state);
        try {
          return await real(...a);
        } finally {
          diffs.push(JSON.stringify(filesOf(state)) === JSON.stringify(before));
        }
      };
      const store = passcodes(tool, state);
      await store.save(ID, secret);
      await store.forTry(ID);
      await store.forget(ID);
      expect(diffs.length).toBeGreaterThan(2);
      expect(diffs.every(Boolean)).toBe(true);
    }));

  it('keeps plain state with no secret in it', () =>
    onHost(host, async () => {
      const secret = random();
      const store = passcodes(fake().tool, state);
      await store.save(ID, secret);
      await store.forTry(ID);
      const text = Object.values(filesOf(state)).join();
      expect(text).toContain('"saved":true');
      expect(text).not.toContain(secret);
      expect(text).not.toContain(Buffer.from(secret).toString('hex'));
      expect(store.all().map((k) => k.id)).toEqual([ID]);
    }));
});

describe('the passcode store', () => {
  it('refuses a save where Linux has no secret service, and keeps nothing', () =>
    onHost('linux', async () => {
      const store = passcodes(fakeSecretTool(false).tool, state);
      await expect(store.save(ID, random())).rejects.toThrow(/no secret service/);
      expect(store.state(ID).saved).toBe(false);
      expect(filesOf(state)).toEqual({});
    }));

  it('says nothing the tool said in a refusal', () =>
    onHost('darwin', async () => {
      const secret = random();
      const tool: SecretTool = () => Promise.reject(new Error(`failed: -X ${secret}`));
      const e = await passcodes(tool, state)
        .save(ID, secret)
        .catch((x: unknown) => x as Error);
      expect(JSON.stringify([e, (e as Error).message, (e as Error).stack])).not.toContain(secret);
    }));

  it('takes no id that could be a second command, and no passcode a lock screen cannot type', () =>
    onHost('darwin', async () => {
      const { tool, calls } = fakeKeychain();
      const store = passcodes(tool, state);
      await expect(store.save('a\ndelete-keychain', random())).rejects.toThrow(/no device id/);
      await expect(store.save('a b', random())).rejects.toThrow(/no device id/);
      await expect(store.save(ID, 'two\nlines')).rejects.toThrow(/PIN or a password/);
      await expect(store.save(ID, '')).rejects.toThrow(/PIN or a password/);
      expect(calls).toEqual([]);
    }));
});

describe('one try per save, and a cap no save lifts', () => {
  const on = (work: (store: ReturnType<typeof passcodes>) => Promise<void>) =>
    onHost('darwin', () => work(passcodes(fakeKeychain().tool, state)));

  it('marks the try before the secret is given, so a crash after it is the try', () =>
    on(async (store) => {
      await store.save(ID, random());
      await store.forTry(ID);
      // nothing more happened: the keys, a crash, a new process
      const again = passcodes(fakeKeychain().tool, state);
      expect(again.state(ID)).toMatchObject({ saved: true, wrong: 1 });
      expect(again.state(ID).tried).toBeTypeOf('number');
      await expect(again.forTry(ID)).rejects.toThrow(PASSCODE_WRONG);
      await expect(store.forTry(ID)).rejects.toMatchObject({ code: 'DEVICE_LOCKED' });
    }));

  it('gives no secret where none is saved or the store gave none, and counts nothing', () =>
    on(async (store) => {
      await expect(store.forTry(ID)).rejects.toThrow(/no passcode is saved/);
      expect(store.state(ID).wrong).toBe(0);
      await store.save(ID, random());
      const broken = passcodes(() => Promise.reject(new Error('gone')), state);
      await expect(broken.forTry(ID)).rejects.toThrow(/did not give/);
      expect(store.state(ID)).toEqual({ id: ID, saved: true, wrong: 0 });
    }));

  it('a save lifts the mark and keeps the count; the device seen unlocked clears both', () =>
    on(async (store) => {
      await store.save(ID, random());
      await store.forTry(ID);
      await store.save(ID, random());
      expect(store.state(ID)).toEqual({ id: ID, saved: true, wrong: 1 });
      await store.forTry(ID);
      expect(store.state(ID).wrong).toBe(2);
      store.opened(ID);
      expect(store.state(ID)).toEqual({ id: ID, saved: true, wrong: 0 });
      // the one that opened it is tried again the next time the device locks
      await expect(store.forTry(ID)).resolves.toBeTypeOf('string');
    }));

  it(`refuses every try and every save at ${PASSCODE_CAP} wrong in a row, whatever is forgotten or saved between`, () =>
    on(async (store) => {
      for (let n = 0; n < PASSCODE_CAP; n++) {
        await store.save(ID, random());
        // forgetting between the saves changes nothing of the count
        if (n === 1) {
          await store.forget(ID);
          expect(store.state(ID)).toEqual({ id: ID, saved: false, wrong: 1 });
          await store.save(ID, random());
        }
        await store.forTry(ID);
      }
      await expect(store.forTry(ID)).rejects.toThrow(PASSCODE_CAPPED);
      await expect(store.save(ID, random())).rejects.toThrow(PASSCODE_CAPPED);
      await store.forget(ID);
      await expect(store.save(ID, random())).rejects.toThrow(PASSCODE_CAPPED);
      expect(store.state(ID).wrong).toBe(PASSCODE_CAP);
      store.opened(ID);
      expect(filesOf(state)).toEqual({});
      await expect(store.save(ID, random())).resolves.toEqual({ replaced: false });
    }));

  it('gives the secret to one of two tries at once', () =>
    on(async (store) => {
      await store.save(ID, random());
      const both = await Promise.allSettled([store.forTry(ID), store.forTry(ID)]);
      expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
      expect(store.state(ID).wrong).toBe(1);
    }));
});

describe('a save proves the new passcode was stored', () => {
  it('refuses where the Keychain took no new one, with the old one gone, and leaves its try as it was', () =>
    onHost('darwin', async () => {
      const [old, next] = [random(), random()];
      const { tool, items } = fakeKeychain();
      const store = passcodes(tool, state);
      await store.save(ID, old);
      await store.forTry(ID);
      const { tried } = store.state(ID);
      // the add fails, as a locked keychain's does
      const failing: SecretTool = (file, args, stdin) =>
        args[0] === '-i' ? Promise.reject(new Error('add failed')) : tool(file, args, stdin);
      await expect(passcodes(failing, state).save(ID, next)).rejects.toThrow(/none is saved now/);
      expect(items.has(ID)).toBe(false);
      // not "replaced", and the wrong one's mark and count stand: nothing is typed again
      expect(store.state(ID)).toEqual({ id: ID, saved: false, tried, wrong: 1 });
      await expect(store.forTry(ID)).rejects.toThrow(/no passcode is saved/);
    }));

  it('refuses where the one saved before would not go, and changes nothing', () =>
    onHost('darwin', async () => {
      const [old, next] = [random(), random()];
      const { tool, items } = fakeKeychain();
      const store = passcodes(tool, state);
      await store.save(ID, old);
      await store.forTry(ID);
      const before = store.state(ID);
      const keeping: SecretTool = (file, args, stdin) =>
        args[0] === 'delete-generic-password' || args[0] === '-i'
          ? Promise.reject(new Error('refused'))
          : tool(file, args, stdin);
      const e = await passcodes(keeping, state)
        .save(ID, next)
        .catch((x: unknown) => x as Error);
      expect((e as Error).message).toMatch(/kept the passcode saved before/);
      expect((e as Error).message).not.toContain(next);
      expect(items.get(ID)).toBe(old);
      expect(store.state(ID)).toEqual(before);
      // the old one, known wrong, is not typed again
      await expect(store.forTry(ID)).rejects.toThrow(PASSCODE_WRONG);
    }));

  it('deletes the old item before it adds, and reads neither', () =>
    onHost('darwin', async () => {
      const { tool, calls } = fakeKeychain();
      const store = passcodes(tool, state);
      await store.save(ID, random());
      calls.length = 0;
      await store.save(ID, random());
      expect(calls.map((c) => c.args[0])).toEqual([
        'delete-generic-password',
        'find-generic-password',
        '-i',
        'find-generic-password',
      ]);
      expect(calls.some((c) => c.args.includes('-w'))).toBe(false);
    }));

  it('says a forget failed where the secret service did not clear it, and keeps it as saved', () =>
    onHost('linux', async () => {
      const { tool } = fakeSecretTool();
      const store = passcodes(tool, state);
      await store.save(ID, random());
      const failing: SecretTool = (file, args, stdin) =>
        args[0] === 'clear' ? Promise.reject(new Error('no service')) : tool(file, args, stdin);
      await expect(passcodes(failing, state).forget(ID)).rejects.toThrow(/may still be saved/);
      expect(store.state(ID).saved).toBe(true);
    }));

  it('rejects, and does not crash, where the tool cannot be started', async () => {
    await expect(systemTool('/nonexistent/appdyno-no-such-tool', [], 'x')).rejects.toThrow();
  });
});

describe('the count of wrong tries', () => {
  const on = (work: (store: ReturnType<typeof passcodes>) => Promise<void>) =>
    onHost('darwin', () => work(passcodes(fakeKeychain().tool, state)));

  it.each([
    ['not JSON', '{"id":"emulator-5554","saved":tr'],
    ['not what is written here', JSON.stringify({ id: ID, saved: true, wrong: -1 })],
    ['empty', ''],
  ])('reads a file that is %s as the cap, never as 0', (_what, text) =>
    on(async (store) => {
      await store.save(ID, random());
      writeFileSync(join(state, `${ID}.json`), text);
      expect(store.state(ID).wrong).toBe(PASSCODE_CAP);
      await expect(store.forTry(ID)).rejects.toThrow(/no passcode is saved|in a row/);
      await expect(store.save(ID, random())).rejects.toThrow(PASSCODE_CAPPED);
      // the device seen unlocked lifts it, as it lifts a count
      store.seenOpen(ID);
      await expect(store.save(ID, random())).resolves.toEqual({ replaced: false });
    }),
  );

  it('stays where it is when the state folder moves', () =>
    onHost('darwin', async () => {
      const own = mkdtempSync(join(tmpdir(), 'appdyno-passcode-own-'));
      const was = keepPasscodeStateIn(own);
      try {
        const { tool } = fakeKeychain();
        const first = passcodes(tool);
        await first.save(ID, random());
        await first.forTry(ID);
        process.env.APPDYNO_STATE_DIR = mkdtempSync(join(tmpdir(), 'appdyno-other-state-'));
        expect(passcodes(tool).state(ID)).toMatchObject({ saved: true, wrong: 1 });
        expect(filesOf(process.env.APPDYNO_STATE_DIR)).toEqual({});
        expect(filesOf(state)).toEqual({});
      } finally {
        keepPasscodeStateIn(was);
      }
    }));

  it('is lifted by the device seen open by hand, which leaves the mark of a wrong passcode', () =>
    on(async (store) => {
      await store.save(ID, random());
      await store.forTry(ID);
      const { tried } = store.state(ID);
      store.seenOpen(ID);
      expect(store.state(ID)).toEqual({ id: ID, saved: true, tried, wrong: 0 });
      await expect(store.forTry(ID)).rejects.toThrow(PASSCODE_WRONG);
      // only a new save lifts the mark
      await store.save(ID, random());
      await expect(store.forTry(ID)).resolves.toBeTypeOf('string');
    }));

  it('refuses a save that a third wrong try came beside', () =>
    onHost('darwin', async () => {
      const { tool } = fakeKeychain();
      const store = passcodes(tool, state);
      for (let n = 0; n < PASSCODE_CAP - 1; n++) {
        await store.save(ID, random());
        await store.forTry(ID);
      }
      await store.save(ID, random());
      // the third try is marked after the save's first look at the count, and before the save is written down
      const beside: SecretTool = async (file, args, stdin) => {
        if (args[0] === 'delete-generic-password') await store.forTry(ID);
        return tool(file, args, stdin);
      };
      await expect(passcodes(beside, state).save(ID, random())).rejects.toThrow(PASSCODE_CAPPED);
      expect(store.state(ID).wrong).toBe(PASSCODE_CAP);
      expect(store.state(ID).tried).toBeTypeOf('number');
    }));
});
