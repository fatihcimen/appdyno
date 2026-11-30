import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DeviceError, LOCKED_HINT } from '@appdyno/protocol';
import { z } from 'zod';
import { onMac, passcodeDir } from './host.js';
import { run } from './run.js';
import { readState, safeName, updateState } from './state.js';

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
/** Another process has marked a try and not yet said how it ended: said for as long as a try takes, and no longer. */
export const PASSCODE_TRYING = 'a try of the saved passcode is under way on this device';
/** A save came between a try's read of the passcode and its mark: the old one is not typed, the new one not marked. */
export const PASSCODE_CHANGED =
  'the saved passcode was replaced as it was taken: nothing was typed, and the next call tries the new one';
/** How long a marked try with no end written down is taken to be under way: past it, it is a try that crashed. */
const TRY_MS = 60_000;
/** What lifts the cap, said with it: no save does. */
export const CAP_LOCKED_HINT =
  'a person unlocks the device by hand, then set_device unlock sees it open and lifts this. Never guess a passcode';

/**
 * The system's store, run to its end with `stdin` as its standard input, answering its standard output. A secret goes
 * in by `stdin` and never in `args`, which every process on the host can read.
 */
export type SecretTool = (file: string, args: string[], stdin?: string) => Promise<string>;

/** The system's own tool. One that is not there, or that went before it read, is a rejection and never a crash. */
export const systemTool: SecretTool = async (file, args, stdin = '') => {
  const running = run(file, args, { timeout: 15_000 });
  // a program that never started has no standard input to take: said by the rejection below, and by no thrown event
  running.child.on('error', () => undefined);
  running.child.stdin?.on('error', () => undefined);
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
    /** A stamp of the save, another at each: a try that read the passcode of one marks nothing against the next. */
    savedAt: z.number().optional(),
    /** The try ended with the device still locked: until then another process's try is under way, not failed. */
    stood: z.boolean().optional(),
  })
  .strict();
type Kept = z.infer<typeof Kept>;

/**
 * Where the plain state is kept: one folder for this user (`passcodeDir`), whatever `APPDYNO_STATE_DIR` or XDG's
 * variables say, as the system's store is one for this user too. A count that moved with the state folder would begin
 * again at 0 in each, and one in a folder of caches goes with them.
 */
let folder: string | undefined;

/** The folder a test keeps the plain state in, in place of this user's own; the one it was kept in, to put back. */
export function keepPasscodeStateIn(dir: string | undefined) {
  const was = folder;
  folder = dir;
  return was;
}

/**
 * A device's state as its file has it. No file is nothing saved and nothing wrong; a file that cannot be read, or is
 * not what is written here, is read as the cap: a count nobody can read is not 0.
 */
function readKept(file: string, id: string): Kept {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { id, saved: false, wrong: 0 };
    return { id, saved: false, wrong: PASSCODE_CAP };
  }
  try {
    return Kept.parse(JSON.parse(text));
  } catch {
    return { id, saved: false, wrong: PASSCODE_CAP };
  }
}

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
    message === PASSCODE_CAPPED ? CAP_LOCKED_HINT : LOCKED_HINT,
  );

/** What a try is refused with, by what is written down: nothing saved, the cap, a try under way, or one that failed. */
function refuse(now: Kept) {
  if (!now.saved) throw locked('no passcode is saved for this device');
  if (now.wrong >= PASSCODE_CAP) throw locked(PASSCODE_CAPPED);
  if (now.tried === undefined) return;
  throw locked(!now.stood && Date.now() - now.tried < TRY_MS ? PASSCODE_TRYING : PASSCODE_WRONG);
}

/**
 * The exit of `security find-generic-password` where no item matches.
 * shortcut: 44 is the tool's documented errSecItemNotFound and unverified on this Mac, confirm at the device proof
 */
const NOT_FOUND = 44;

/** A save that did not store the new passcode: why, and whether the one saved before is gone with it. */
type NotStored = { why: DeviceError; gone: boolean };

/** The Mac's login Keychain, by its own tool. */
const keychain = (tool: SecretTool) => {
  const item = (id: string) => ['-a', id, '-s', PASSCODE_SERVICE];
  // only the tool's own "no such item" is no item: a keychain that is locked, or a tool that failed, has said nothing
  const has = (id: string) =>
    tool(SECURITY, ['find-generic-password', ...item(id)]).then(
      () => true,
      (e: unknown) => {
        if ((e as { code?: unknown }).code === NOT_FOUND) return false;
        throw failed(
          'the Keychain did not say whether a passcode is saved: unlock it and try again',
        );
      },
    );
  return {
    async save(id: string, secret: string): Promise<NotStored | undefined> {
      // the one saved before goes first, and is seen gone: an item found after the add is then the new one, with no
      // read of either
      await tool(SECURITY, ['delete-generic-password', ...item(id)]).catch(() => undefined);
      if (await has(id))
        return {
          why: failed('the Keychain kept the passcode saved before: the new one is not saved'),
          gone: false,
        };
      // the tool's own commands on its standard input, the secret in hex: nothing of it is an argument
      const hex = Buffer.from(secret, 'utf8').toString('hex');
      await tool(SECURITY, ['-i'], `add-generic-password ${item(id).join(' ')} -X ${hex}\n`).catch(
        () => undefined,
      );
      const there = await has(id).catch(() => undefined);
      if (there) return undefined;
      // not known to be there: taken out, so that nothing is kept that nothing knows of
      if (there === undefined)
        await tool(SECURITY, ['delete-generic-password', ...item(id)]).catch(() => undefined);
      return {
        why: failed('the Keychain did not take the passcode: none is saved now'),
        gone: true,
      };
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
    // its store puts the new one in place of the old or fails with the old as it was: its exit says which
    save: (id: string, secret: string): Promise<NotStored | undefined> =>
      tool(
        'secret-tool',
        ['store', '--label', 'appdyno device passcode', ...item(id)],
        secret,
      ).then(
        () => undefined,
        () => ({ why: none(), gone: false }),
      ),
    read: (id: string) =>
      tool('secret-tool', ['lookup', ...item(id)]).catch(() => {
        throw none();
      }),
    // a clear of nothing succeeds: one that failed may have left the secret, and is not said to have forgotten it
    forget: (id: string) =>
      tool('secret-tool', ['clear', ...item(id)]).then(
        () => undefined,
        () => {
          throw failed('the secret service did not forget the passcode: it may still be saved');
        },
      ),
  };
};

/**
 * The one way a passcode is saved, forgotten, said to be saved, and taken for its one try, whoever asks: a tool call,
 * the command line, the Mac app. Nothing here answers the secret but `forTry`, which a driver alone calls, on a lock
 * screen it has checked.
 */
export function passcodes(tool: SecretTool = systemTool, dir = folder ?? passcodeDir()) {
  const system = () => (onMac() ? keychain(tool) : secretService(tool));
  const fileOf = (id: string) => join(dir, `${safeName(id)}.json`);
  const state = (id: string): Kept => readKept(fileOf(id), id);
  const known = (id: string) => {
    if (!DEVICE_ID.test(id)) throw new DeviceError('INVALID_ARGUMENT', 'that is no device id');
    return id;
  };
  /** A change with nothing between its read and its write, by the file's lock. The state with nothing to say is no file. */
  const write = (id: string, change: (now: Kept) => Kept) =>
    updateState(fileOf(id), Kept, () => {
      const next = change(state(id));
      return next.saved || next.wrong > 0 || next.tried !== undefined ? next : undefined;
    });
  const capped = (now: Kept) => {
    if (now.wrong >= PASSCODE_CAP) throw locked(PASSCODE_CAPPED);
  };
  return {
    /** Whether one is saved, whether it was tried, and the wrong tries in a row: no secret. */
    state,
    /** Every device with something written down. */
    all(): Kept[] {
      try {
        return readdirSync(dir)
          .filter((f) => f.endsWith('.json'))
          .flatMap((f) => readState(join(dir, f), Kept) ?? []);
      } catch {
        return [];
      }
    },
    /**
     * Saves `secret` for the device, in place of one saved before, which it says: a new one may be tried once. One
     * that was not stored is refused with the try of the one before left as it was.
     */
    async save(id: string, secret: string): Promise<{ replaced: boolean }> {
      const { saved } = state(known(id));
      // a save lifts the mark of the one before, and so never the count: guesses saved in a loop end here. Under the
      // lock a try takes, so that the third wrong try and a save beside it cannot both pass
      write(id, (now) => {
        capped(now);
        return now;
      });
      if (!TYPEABLE.test(secret))
        throw new DeviceError(
          'INVALID_ARGUMENT',
          'a passcode is a PIN or a password of 1 to 64 letters, digits and signs: a pattern cannot be saved',
        );
      const not = await system().save(id, secret);
      if (not) {
        if (not.gone) write(id, (now) => ({ ...now, saved: false }));
        throw not.why;
      }
      try {
        write(id, (now) => {
          capped(now);
          // another stamp than the last, also within one millisecond of it
          const savedAt = Math.max(Date.now(), (now.savedAt ?? 0) + 1);
          return { id, saved: true, wrong: now.wrong, savedAt };
        });
      } catch (e) {
        // refused at the last, or not written down: the item just added is taken out again, as nothing knows of it
        await system()
          .forget(id)
          .catch(() => undefined);
        try {
          write(id, (now) => ({ ...now, saved: false }));
        } catch {
          // the refusal below is the one to say
        }
        throw e;
      }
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
      const before = state(known(id));
      refuse(before);
      // one line end is the tool's own; any other character is the passcode's
      const secret = (await system().read(id)).replace(/\r?\n$/, '');
      // checked again under the file's lock: of two processes at once, one tries. A save that came since the read has
      // another passcode in the store than the one read: this try marks nothing, and that one is tried next
      write(id, (now) => {
        refuse(now);
        if (now.savedAt !== before.savedAt) throw locked(PASSCODE_CHANGED);
        return { ...now, tried: Date.now(), wrong: now.wrong + 1, stood: undefined };
      });
      return secret;
    },
    /**
     * The try ended with the device still locked, or with no word of how it ended: written down, so that another
     * process no longer takes it to be under way. What the next unlock is refused with.
     */
    stillLocked(id: string): DeviceError {
      const now = write(id, (was) => (was.tried === undefined ? was : { ...was, stood: true }));
      return locked((now?.wrong ?? 0) >= PASSCODE_CAP ? PASSCODE_CAPPED : PASSCODE_WRONG);
    },
    /** The saved passcode opened the device: its mark and the count are cleared, and it is tried again at the next lock. */
    opened(id: string) {
      write(id, (now) => ({ id, saved: now.saved, wrong: 0, savedAt: now.savedAt }));
    },
    /**
     * The device was seen unlocked with nothing typed, as a person opened it by hand: the count is cleared, and the
     * mark of a passcode that did not open it stays, until another is saved.
     */
    seenOpen(id: string) {
      write(id, (now) => ({ ...now, wrong: 0 }));
    },
  };
}

export type Passcodes = ReturnType<typeof passcodes>;
