import { must, sleep } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { assertPkg } from './adb.js';
import { linkStates } from './links.js';

type Shell = (command: string) => Promise<string>;

/** How long a verification asked again has to come back: an emulator's verifier answered in under 5 s. */
const VERIFIED_MS = 20_000;
const READ_AGAIN_MS = 1_000;

/** What each verification state means, as `pm get-app-links` names them. */
const MEANS: Record<string, string> = {
  none: 'no answer yet',
  verified: 'verified',
  approved: 'approved by a shell',
  denied: 'denied by a shell',
  migrated: 'kept from an older answer',
  restored: 'kept from a restore',
  legacy_failure: 'refused by an older verifier',
  system_configured: "approved by the device's own configuration",
  pre_verified: 'verified by its installer',
};
const meaning = (state: string) =>
  MEANS[state] ?? (Number(state) >= 1024 ? "refused: the device's verifier's own code" : state);

/**
 * A state as it is written down, by what a shell can set back (`pm set-app-links` takes 0 to 3): a verified one by
 * any of the ways to it, and the verifier's refusals as `refused`, which only the verifier gives.
 */
const CLASSES: Record<string, string> = {
  none: 'none',
  verified: 'verified',
  migrated: 'verified',
  restored: 'verified',
  pre_verified: 'verified',
  system_configured: 'verified',
  approved: 'approved',
  denied: 'denied',
};
const classOf = (state: string) => CLASSES[state] ?? 'refused';
const CODES: Record<string, string> = { none: '0', verified: '1', approved: '2', denied: '3' };

/** The person's own choice of an app's links: whether it may open those verified, and each domain turned on or off. */
export function choiceOf(out: string) {
  const allowed = /Verification link handling allowed: (\w+)/.exec(out)?.[1];
  const listed: Record<'Enabled' | 'Disabled', string[]> = { Enabled: [], Disabled: [] };
  let under: 'Enabled' | 'Disabled' | undefined;
  for (const line of (out.split(/Selection state:\n/)[1] ?? '').split('\n')) {
    const word = line.trim();
    if (word === 'Enabled:' || word === 'Disabled:')
      under = word === 'Enabled:' ? 'Enabled' : 'Disabled';
    else if (under && /^[\w*.-]+$/.test(word)) listed[under].push(word);
    else if (word) break;
  }
  return { allowed, on: listed.Enabled, off: listed.Disabled };
}

/**
 * An app's App Links: each domain's verification state and the person's own choice of them, written down before the
 * doctor asks the verifier again and put back after; and the doctor itself, which resets the states, asks again, and
 * reads until each has an answer.
 */
export class AndroidAppLinks {
  constructor(private readonly sh: Shell) {}

  private read = (pkg: string) => this.sh(`pm get-app-links --user cur ${pkg}`);

  /** `allowed true; off example.com; example.com refused`: the choice, then each domain's state. */
  async get(app: string | undefined) {
    const out = await this.read(assertPkg(must(app, 'an app')));
    const { allowed, on, off } = choiceOf(out);
    if (!allowed)
      throw new DeviceError('UNSUPPORTED', 'this device verifies no App Links (Android 12+)');
    return [
      `allowed ${allowed}`,
      ...(on.length > 0 ? [`on ${on.join(' ')}`] : []),
      ...(off.length > 0 ? [`off ${off.join(' ')}`] : []),
      ...linkStates(out).map((s) => `${s.url.slice(8)} ${classOf(s.state ?? '')}`),
    ].join('; ');
  }

  /** `verify` asks the verifier again and says what came back; any other value is what `get` read, put back. */
  async set(value: string, app: string | undefined) {
    const pkg = assertPkg(must(app, 'an app'));
    if (value === 'verify') return this.verify(pkg);
    const parts = value.split('; ').map((p) => p.split(' '));
    const allowed = parts.find((p) => p[0] === 'allowed')?.[1];
    if (allowed !== 'true' && allowed !== 'false')
      throw new DeviceError('INVALID_ARGUMENT', `app_links: as get reads it, not ${value}`);
    const of = (word: string) => parts.find((p) => p[0] === word)?.slice(1) ?? [];
    const user = `--user cur --package ${pkg}`;
    const now = new Map(
      linkStates(await this.read(pkg)).map((s) => [s.url.slice(8), classOf(s.state ?? '')]),
    );
    const states = parts.filter(
      (p) => p.length === 2 && !['allowed', 'on', 'off'].includes(p[0] ?? ''),
    );
    // a refusal is the verifier's to give: asked of it again, where it no longer stands
    const again = states.filter(([d, c]) => c === 'refused' && now.get(d ?? '') !== 'refused');
    await this.sh(
      [
        `pm set-app-links-allowed ${user} ${allowed}`,
        ...(of('on').length > 0
          ? [`pm set-app-links-user-selection ${user} true ${of('on').join(' ')}`]
          : []),
        ...(of('off').length > 0
          ? [`pm set-app-links-user-selection ${user} false ${of('off').join(' ')}`]
          : []),
        ...states.flatMap(([d, c]) =>
          c && CODES[c] && now.get(d ?? '') !== c
            ? [`pm set-app-links --package ${pkg} ${CODES[c]} ${d ?? ''}`]
            : [],
        ),
        ...again.map(([d]) => `pm set-app-links --package ${pkg} 0 ${d ?? ''}`),
        ...(again.length > 0 ? [`pm verify-app-links --re-verify ${pkg}`] : []),
      ].join('; '),
    );
    if (again.length > 0) await this.answered(pkg);
    return undefined;
  }

  /** Each domain's state once none is left without an answer, or the time is up. */
  private async answered(pkg: string) {
    const end = Date.now() + VERIFIED_MS;
    let states = linkStates(await this.read(pkg));
    while (states.some((s) => s.state === 'none') && Date.now() < end) {
      await sleep(READ_AGAIN_MS);
      states = linkStates(await this.read(pkg));
    }
    return states;
  }

  private async verify(pkg: string) {
    await this.sh(
      `pm set-app-links --package ${pkg} 0 all; pm verify-app-links --re-verify ${pkg}`,
    );
    const states = await this.answered(pkg);
    if (states.length === 0) throw new DeviceError('NOT_FOUND', `${pkg} has no App Link to verify`);
    return states
      .map((s) => `${s.url.slice(8)}: ${s.state ?? ''} (${meaning(s.state ?? '')})`)
      .join(', ');
  }
}
