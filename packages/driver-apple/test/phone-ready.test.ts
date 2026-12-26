import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Devicectl } from '../src/devicectl.js';
import { phoneReadiness, profileCheck, runnerProfile } from '../src/phone-ready.js';
import type { SigningSources } from '../src/signing-find.js';
import type { PhoneFacts, PhoneStreamModule } from '../src/phone-stream-port.js';

const PHONE = '00008110-000000000000001E';

/** `devicectl device info details` as Xcode 27.2 answered it, cut to what is read and with no device's own ids. */
const DETAILS = {
  properties: {
    connection: { pairingState: 'paired', transportType: 'wired' },
    state: { developerModeStatus: { enabled: { mode: 1 } }, bootState: 'booted' },
    software: { osVersionNumber: { stringValue: '27.2' } },
  },
  deviceProperties: { ddiServicesAvailable: true, developerModeStatus: 'enabled' },
};

const ctlOf = (details: unknown, passcodeRequired = false) =>
  ({
    udid: PHONE,
    json: (args: string[]) =>
      args[2] === 'details'
        ? Promise.resolve({ result: details })
        : Promise.reject(new Error(`not asked here: ${args.join(' ')}`)),
    lockState: () => Promise.resolve({ passcodeRequired }),
  }) as unknown as Devicectl;
const stream = (facts: PhoneFacts) => () =>
  Promise.resolve({ facts: () => Promise.resolve(facts) } as unknown as PhoneStreamModule);
const lines = (checks: { name: string; ok: boolean; detail: string }[]) =>
  checks.map((c) => `${c.ok ? 'ok' : 'warn'} ${c.name}: ${c.detail}`);

describe("an iPhone's readiness", () => {
  it('reads pairing, Developer Mode, the disk image, the lock, battery and free space, changing nothing', async () => {
    const checks = await phoneReadiness(
      ctlOf(DETAILS),
      stream({ battery: { level: 100, charging: false }, freeBytes: 206_391_275_520 }),
    );
    expect(lines(checks)).toEqual([
      'ok pairing: paired with this Mac',
      'ok developer mode: on',
      'ok developer disk image: mounted',
      'ok lock: no passcode wanted',
      'ok battery: 100%',
      'ok free space: 206.4 GB free',
    ]);
  });

  it('says what a person does where one is missing, and what it could not read', async () => {
    const off = {
      properties: {
        connection: { pairingState: 'unpaired' },
        state: { developerModeStatus: { disabled: {} } },
      },
      deviceProperties: { ddiServicesAvailable: false },
    };
    const checks = await phoneReadiness(
      ctlOf(off, true),
      stream({ battery: { level: 9, charging: false }, freeBytes: 1e9 }),
    );
    expect(lines(checks)).toEqual([
      'warn pairing: unpaired',
      'warn developer mode: disabled',
      'warn developer disk image: not mounted',
      'warn lock: locked behind its passcode',
      'warn battery: 9%',
      'warn free space: 1.0 GB free',
    ]);
    expect(checks.every((c) => c.fix)).toBe(true);
    // devicectl wants no passcode of a phone on its lock screen: the runner's read says it is up
    const lock = async (up: boolean | undefined) =>
      lines(await phoneReadiness(ctlOf(DETAILS), stream({}), () => Promise.resolve(up))).find((l) =>
        l.includes('lock'),
      );
    expect(await lock(true)).toBe('warn lock: on its lock screen, which no passcode guards');
    expect(await lock(false)).toBe('ok lock: unlocked');
    expect(await lock(undefined)).toBe('ok lock: no passcode wanted');
    const none = await phoneReadiness(ctlOf(DETAILS), () => Promise.resolve(undefined));
    expect(lines(none).at(-1)).toBe(
      'warn battery and free space: not read: this build has no phone stream, which reads them',
    );
  });

  it("reads the runner's profile and asks Xcode to make none, with a team named and no profile", async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-ready-')));
    let made = 0;
    const sources: SigningSources = {
      profiles: () => Promise.resolve([]),
      identities: () => Promise.resolve({ valid: new Set<string>(), unusable: new Map() }),
      teams: () => Promise.resolve([{ id: 'TEAMID1234', free: false }]),
      provision: () => {
        made++;
        return Promise.resolve();
      },
    };
    try {
      const check = await runnerProfile(PHONE, {
        env: { APPDYNO_IOS_TEAM: 'TEAMID1234' },
        sources,
      });
      expect(made).toBe(0);
      expect(check).toMatchObject({ name: 'runner profile', ok: false, warn: true });
      expect(check.detail).toMatch(/^none yet: provisioned by Xcode for .* at first use$/);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('says the profile that signs the runner, and warns a week before it ends', () => {
    const now = Date.parse('2026-11-21T00:00:00Z');
    const p = { appId: '*', team: 'TEAMID1234' };
    expect(profileCheck({ ...p, expires: '2027-11-20T22:14:35Z' }, now)).toMatchObject({
      ok: true,
      detail: '* (team TEAMID1234), expires in 364 days',
    });
    expect(profileCheck({ ...p, expires: '2026-11-25T00:00:00Z' }, now)).toMatchObject({
      ok: false,
      warn: true,
      detail: '* (team TEAMID1234), expires in 4 days',
    });
    expect(profileCheck({ ...p, expires: '2026-11-20T00:00:00Z' }, now).detail).toMatch(/expired$/);
  });
});
