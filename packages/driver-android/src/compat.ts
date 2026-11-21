import { must } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { assertPkg } from './adb.js';

type Shell = (command: string) => Promise<string>;

/**
 * What Android 16 changes for an app that targets 36, by the names the system gives them: each can be taken by an app
 * that targets less, or left by one that targets 36, without a new build.
 */
export const COMPAT_CHANGES = [
  'UNIVERSAL_RESIZABLE_BY_DEFAULT',
  'DISABLE_OPT_OUT_EDGE_TO_EDGE',
  'DEPRECATE_UI_FONT_ENFORCE',
  'ENABLE_USER_AGENT_REDUCTION',
  'ALWAYS_RETURN_TRUE_HIDE_SOFT_INPUT_FROM_WINDOW',
  'ENABLE_OVERLAY_TOUCH_PASS_THROUGH_OPT_IN_ENFORCEMENT',
  'DO_NOT_SHOW_TOAST_WHEN_SECURE_SURFACE_SHOWN',
  'REMOVE_HIDDEN_SEND_INTENT_METHOD',
] as const;

/** What takes effect only once the device restarts, which this tool never makes it do. */
const AFTER_REBOOT = ['RESTRICT_LOCAL_NETWORK'];

export const KILLS =
  "each change ends the app's process, as the system does: launch it again to see it";

/** Each change of the set the app holds otherwise than its target says, `on` or `off`, from `dumpsys platform_compat`. */
export function overridesOf(dump: string, pkg: string) {
  const held = new Map<string, 'on' | 'off'>();
  for (const line of dump.split('\n')) {
    const name = /name=(\w+)/.exec(line)?.[1];
    if (!name || !(COMPAT_CHANGES as readonly string[]).includes(name)) continue;
    // an override is listed by its package, in the change's own braces
    const on = new RegExp(`[{ ,]${pkg.replace(/\./g, '\\.')}=(true|false)[,}]`).exec(line)?.[1];
    if (on) held.set(name, on === 'true' ? 'on' : 'off');
  }
  return held;
}

const said = (held: Map<string, string>) =>
  [...held].map(([name, on]) => `${name} ${on}`).join(', ') || 'none';

/** What a value asks for, `NAME on, NAME off`, or none; a name outside the set, or one a reboot takes, refused. */
function askedOf(value: string) {
  const asked = new Map<string, 'on' | 'off'>();
  if (value === 'none') return asked;
  for (const part of value.split(',').map((p) => p.trim())) {
    const [name = '', on = ''] = part.split(/\s+/);
    if (AFTER_REBOOT.includes(name))
      throw new DeviceError(
        'UNSUPPORTED',
        `${name} takes effect only after the device restarts, which this tool never does: set it with am compat, then restart it`,
      );
    if (!(COMPAT_CHANGES as readonly string[]).includes(name) || (on !== 'on' && on !== 'off'))
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `compat: each of ${COMPAT_CHANGES.join(', ')} with on or off, or none, not ${part}`,
      );
    asked.set(name, on);
  }
  return asked;
}

/**
 * Android 16's target-36 behaviours of one app, each held on or off by `am compat` whatever the app targets: on a
 * public build only for a debuggable app, as the system says when it refuses. The value is the whole set held, so
 * that what was held before goes back as it was.
 */
export class AndroidCompat {
  constructor(private readonly sh: Shell) {}

  async get(app: string | undefined) {
    const pkg = assertPkg(must(app, 'an app'));
    return said(overridesOf(await this.sh('dumpsys platform_compat'), pkg));
  }

  async set(value: string, app: string | undefined) {
    const pkg = assertPkg(must(app, 'an app'));
    const asked = askedOf(value);
    // the system takes an override for a package it has not got, and keeps it
    if (!(await this.sh(`pm path ${pkg}`)).includes('package:'))
      throw new DeviceError('NOT_FOUND', `${pkg} is not installed`);
    const now = overridesOf(await this.sh('dumpsys platform_compat'), pkg);
    const changes = COMPAT_CHANGES.flatMap((name) => {
      const want = asked.get(name);
      if (want === now.get(name)) return [];
      const verb = want === 'on' ? 'enable' : want === 'off' ? 'disable' : 'reset';
      return [`am compat ${verb} ${name} ${pkg}`];
    });
    if (changes.length === 0) return undefined;
    const out = await this.sh(changes.join('; '));
    // as a Xiaomi with Android 16 said of a release build and a change that is not overridable
    const refused = /^(Cannot override .*|Unknown or invalid change.*)$/m.exec(out)?.[1];
    if (refused) throw new DeviceError('UNSUPPORTED', `the system refused it: ${refused}`);
    return KILLS;
  }
}
