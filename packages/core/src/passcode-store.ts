import { readdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import { onMac } from './host.js';
import { run } from './run.js';
import { deviceState, deviceStateFile, readState } from './state.js';

/**
 * A device's saved passcode: written by a person or an agent, typed only on that device's own lock screen, and given
 * back to nobody. The secret is in the system's own store alone, the login Keychain on a Mac and the secret service on
 * Linux, under this service and the device's id as its account. What is no secret is plain state: whether one is saved,
 * the mark of its one try, and the wrong tries in a row.
 *
 * shortcut: Keychain item readable by same-user processes, upgrade to a signed helper if users ask
 */
export const PASSCODE_SERVICE = 'dev.appdyno.device-passcode';

/** Wrong passcodes in a row after which nothing is tried or saved: under the number at which a phone makes its owner wait. */
export const PASSCODE_CAP = 3;

export const PASSCODE_WRONG = 'the saved passcode did not open it: save the right one';
export const PASSCODE_CAPPED = `${PASSCODE_CAP} wrong passcodes in a row: a person unlocks the device by hand first`;

/**
 * The system's store, run to its end with `stdin` as its standard input, answering its standard output. A secret goes
 * in by `stdin` and never in `args`, which every process on the host can read.
 */
export type SecretTool = (file: string, args: string[], stdin?: string) => Promise<string>;

const systemTool: SecretTool = async (file, args, stdin = '') => {
  const running = run(file, args, { timeout: 15_000 });
  running.child.stdin?.end(stdin);
  return (await running).stdout;
};

const Kept = z
  .object({
    /** The device's id, as its file's name may not spell it. */
    id: z.string(),
    saved: z.boolean(),
    /** When the saved one was tried, written before its first key: it is not tried again. */
    tried: z.number().optional(),
    /** Wrong tries in a row, across saves: only the device seen unlocked clears it. */
    wrong: z.number().int().min(0),
  })
  .strict();
type Kept = z.infer<typeof Kept>;

const kept = deviceState('passcode', Kept);

/** An id goes into a command of the keychain tool, a line each: one with a space, a quote or a line end is none. */
const DEVICE_ID = /^[\w.:-]{1,64}$/;
/** What a lock screen's keys can type, and the keychain tool says back as it is. */
const TYPEABLE = /^[\x20-\x7e]{1,64}$/;

const SECURITY = '/usr/bin/security';

/** A refusal in words of its own: what the tool said may hold the secret, and is never passed on. */
const failed = (what: string, hint?: string) => new DeviceError('UNSUPPORTED', what, hint);

const locked = (message: string) =>
  new DeviceError(
    'DEVICE_LOCKED',
    message,
    'ask the person for the right passcode, or to unlock the device: never guess one',
  );

/** What an unlock is refused with once the saved passcode was tried and the device still stands locked. */
export const passcodeRefused = (wrong: number) =>
  locked(wrong >= PASSCODE_CAP ? PASSCODE_CAPPED : PASSCODE_WRONG);

/** The Mac's login Keychain, by its own tool. */
const keychain = (tool: SecretTool) => {
  const item = (id: string) => ['-a', id, '-s', PASSCODE_SERVICE];
  const has = (id: string) =>
    tool(SECURITY, ['find-generic-password', ...item(id)]).then(
      () => true,
      () => false,
    );
  return {
    async save(id: string, secret: string) {
      // the tool's own commands on its standard input, the secret in hex: nothing of it is an argument
      const hex = Buffer.from(secret, 'utf8').toString('hex');
      await tool(
        SECURITY,
        ['-i'],
        `add-generic-password -U ${item(id).join(' ')} -X ${hex}\n`,
      ).catch(() => undefined);
      if (!(await has(id))) throw failed('the Keychain did not take the passcode: none is saved');
    },
    read: (id: string) =>
      tool(SECURITY, ['find-generic-password', ...item(id), '-w']).catch(() => {
        throw failed('the Keychain did not give the saved passcode', 'save it again');
      }),
    async forget(id: string) {
      await tool(SECURITY, ['delete-generic-password', ...item(id)]).catch(() => undefined);
      if (await has(id)) throw failed('the Keychain kept the passcode: it is still saved');
    },
  };
};

/** Linux's secret service, by its command-line client: with none running, nothing is saved, in a file least of all. */
const secretService = (tool: SecretTool) => {
  const item = (id: string) => ['service', PASSCODE_SERVICE, 'account', id];
  const none = () =>
    failed(
      'this host has no secret service to keep a passcode in: none is saved',
      'install secret-tool (libsecret) and run a secret service, as a desktop session does',
    );
  return {
    save: (id: string, secret: string) =>
      tool('secret-tool', ['store', '--label', 'appdyno device passcode', ...item(id)], secret)
        .then(() => undefined)
        .catch(() => {
          throw none();
        }),
    read: (id: string) =>
      tool('secret-tool', ['lookup', ...item(id)]).catch(() => {
        throw none();
      }),
    forget: (id: string) =>
      tool('secret-tool', ['clear', ...item(id)])
        .then(() => undefined)
        .catch(() => undefined),
  };
};

/**
 * The one way a passcode is saved, forgotten, said to be saved, and taken for its one try, whoever asks: a tool call,
 * the command line, the Mac app. Nothing here answers the secret but `forTry`, which a driver alone calls, on a lock
 * screen it has checked.
 */
export function passcodes(tool: SecretTool = systemTool) {
  const system = () => (onMac() ? keychain(tool) : secretService(tool));
  const state = (id: string): Kept => kept.read(id) ?? { id, saved: false, wrong: 0 };
  const known = (id: string) => {
    if (!DEVICE_ID.test(id)) throw new DeviceError('INVALID_ARGUMENT', 'that is no device id');
    return id;
  };
  /** The state with nothing to say is no file. */
  const write = (id: string, change: (now: Kept) => Kept) =>
    kept.update(id, (now) => {
      const next = change(now ?? { id, saved: false, wrong: 0 });
      return next.saved || next.wrong > 0 ? next : undefined;
    });
  return {
    /** Whether one is saved, whether it was tried, and the wrong tries in a row: no secret. */
    state,
    /** Every device with something written down. */
    all(): Kept[] {
      const dir = dirname(deviceStateFile('passcode', 'x'));
      try {
        return readdirSync(dir)
          .filter((f) => f.endsWith('.json'))
          .flatMap((f) => readState(`${dir}/${f}`, Kept) ?? []);
      } catch {
        return [];
      }
    },
    /** Saves `secret` for the device, in place of one saved before, which it says: a new one may be tried once. */
    async save(id: string, secret: string): Promise<{ replaced: boolean }> {
      const { saved, wrong } = state(known(id));
      // a save lifts the mark of the one before, and so never the count: guesses saved in a loop end here
      if (wrong >= PASSCODE_CAP) throw locked(PASSCODE_CAPPED);
      if (!TYPEABLE.test(secret))
        throw new DeviceError(
          'INVALID_ARGUMENT',
          'a passcode is a PIN or a password of 1 to 64 letters, digits and signs: a pattern cannot be saved',
        );
      await system().save(id, secret);
      write(id, (now) => ({ id, saved: true, wrong: now.wrong }));
      return { replaced: saved };
    },
    /** Forgets the device's passcode; whether one was saved. The count of wrong tries stays. */
    async forget(id: string): Promise<boolean> {
      const { saved } = state(known(id));
      await system().forget(id);
      write(id, (now) => ({ id, saved: false, wrong: now.wrong }));
      return saved;
    },
    /**
     * The secret, for the one try of this save: the try is written down first, with the time and as one more wrong in a
     * row, so that a crash between the keys counts as the try. Refused where it was tried already, or at the cap.
     */
    async forTry(id: string): Promise<string> {
      const refuse = (now: Kept) => {
        if (!now.saved) throw locked('no passcode is saved for this device');
        if (now.wrong >= PASSCODE_CAP || now.tried !== undefined) throw passcodeRefused(now.wrong);
      };
      refuse(state(known(id)));
      // one line end is the tool's own; any other character is the passcode's
      const secret = (await system().read(id)).replace(/\r?\n$/, '');
      // checked again under the file's lock: of two processes at once, one tries
      write(id, (now) => {
        refuse(now);
        return { ...now, tried: Date.now(), wrong: now.wrong + 1 };
      });
      return secret;
    },
    /** The device was seen unlocked: the mark and the count are cleared, by this alone. */
    opened(id: string) {
      write(id, (now) => ({ id, saved: now.saved, wrong: 0 }));
    },
  };
}

export type Passcodes = ReturnType<typeof passcodes>;
