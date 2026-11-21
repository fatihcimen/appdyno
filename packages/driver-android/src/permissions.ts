import { must } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { assertPkg, shq } from './adb.js';

type Shell = (command: string) => Promise<string>;

/** A permission by the word a call names it with, and the others the system asks for with it, in one prompt. */
const ASKED_TOGETHER: Record<string, string[]> = {
  camera: ['CAMERA'],
  microphone: ['RECORD_AUDIO'],
  location: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'ACCESS_BACKGROUND_LOCATION'],
  contacts: ['READ_CONTACTS', 'WRITE_CONTACTS'],
  notifications: ['POST_NOTIFICATIONS'],
  photos: ['READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO', 'READ_MEDIA_VISUAL_USER_SELECTED'],
};

/** What a person's answer leaves on a permission: set by them, and fixed (asked no more). */
const FLAGS = { USER_SET: 'user-set', USER_FIXED: 'user-fixed' } as const;
const PLATFORM = 'android.permission.';

type Answer = { granted: boolean; flags: string[] };

/** A permission as it is read and written down: Android's own without their common prefix. */
const short = (name: string) => (name.startsWith(PLATFORM) ? name.slice(PLATFORM.length) : name);
const full = (name: string) => (name.includes('.') ? name : `${PLATFORM}${name}`);

/** An app's runtime permissions and each one's answer, from the first user's list in `dumpsys package`. */
export function answersOf(dump: string): Map<string, Answer> {
  // the first user's, which ends at the first empty line
  const list = dump.split(/runtime permissions:\n/)[1]?.split(/\n\s*\n/)[0] ?? '';
  const answers = new Map<string, Answer>();
  for (const m of list.matchAll(/^\s*([\w.]+): granted=(true|false)(?:, flags=\[([^\]]*)\])?/gm)) {
    const flags = Object.entries(FLAGS)
      .filter(([flag]) => (m[3] ?? '').split('|').some((f) => f.trim() === flag))
      .map(([, word]) => word);
    answers.set(short(must(m[1], 'a permission')), { granted: m[2] === 'true', flags });
  }
  return answers;
}

/** An answer as `get` reads it and `set` takes it back: `never asked` where the person gave none. */
const said = ({ granted, flags }: Answer) =>
  [granted ? 'granted' : flags.length > 0 ? 'denied' : 'never asked', ...flags].join(' ');

const answerOf = (words: string): Answer => ({
  granted: words.startsWith('granted'),
  flags: Object.values(FLAGS).filter((f) => words.split(' ').includes(f)),
});

/** What a word or a name asks for, of those the app asks for. */
function namesOf(service: string, has: Map<string, Answer>) {
  const named = ASKED_TOGETHER[service.toLowerCase()] ?? [short(service).toUpperCase()];
  const asked = named.filter((p) => has.has(p));
  if (asked.length === 0)
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `the app asks for no ${service}: it asks for ${[...has.keys()].join(', ') || 'no runtime permission'}`,
    );
  return asked;
}

/**
 * An app's answers to its runtime permissions, the person's own, which `reset` takes back to never asked: written down
 * as a condition before, and put back from it after, each permission's grant and its two flags as they were.
 */
export class AndroidPermissions {
  constructor(private readonly sh: Shell) {}

  private async answers(app: string) {
    return answersOf(await this.sh(`dumpsys package ${assertPkg(app)}`));
  }

  /** Each runtime permission the app asks for, as the person answered it: `ACCESS_FINE_LOCATION: granted user-set`. */
  async get(app: string | undefined) {
    const answers = await this.answers(must(app, 'an app'));
    return [...answers].map(([name, a]) => `${name}: ${said(a)}`).join('; ') || 'none asked for';
  }

  /** `reset <word or name>` takes those back to never asked; anything else is a list as `get` reads it, put back. */
  async set(value: string, app: string | undefined) {
    const pkg = assertPkg(must(app, 'an app'));
    const now = await this.answers(pkg);
    const reset = /^reset (.+)$/.exec(value)?.[1];
    const wanted = reset
      ? new Map(namesOf(reset, now).map((n) => [n, { granted: false, flags: [] }]))
      : new Map(
          value
            .split('; ')
            .filter((e) => e.includes(': '))
            .map((e) => {
              const [name = '', words = ''] = e.split(': ');
              return [name, answerOf(words)];
            }),
        );
    const commands: string[] = [];
    for (const [name, want] of wanted) {
      const was = now.get(name);
      if (!was || said(was) === said(want)) continue;
      const p = `${pkg} ${shq(full(name))}`;
      if (was.granted !== want.granted)
        commands.push(`pm ${want.granted ? 'grant' : 'revoke'} ${p}`);
      const off = Object.values(FLAGS).filter((f) => !want.flags.includes(f));
      if (off.length > 0) commands.push(`pm clear-permission-flags ${p} ${off.join(' ')}`);
      if (want.flags.length > 0)
        commands.push(`pm set-permission-flags ${p} ${want.flags.join(' ')}`);
    }
    if (commands.length === 0) return undefined;
    const out = await this.sh(commands.join('; '));
    if (/Exception|Unknown|Error/.test(out))
      throw new DeviceError('INVALID_ARGUMENT', must(out.trim().split('\n')[0], 'a line'));
    return reset
      ? `the system ends the app's process at a revoke, and the app asks for ${reset} again the next time it does`
      : undefined;
  }
}
