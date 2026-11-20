import { describe, expect, it } from 'vitest';
import { IPHONE } from './helpers.js';
import { findPhoneSigning, IosPhoneDevice, MAC_SIGNING, type SigningSources } from './workspace.js';

/**
 * The runner's signing by a team alone, on a real iPhone (APPDYNO_IPHONE_UDID), with the team APPDYNO_IPHONE_SIGNING_TEAM
 * names, which must be one of Xcode's accounts: Xcode makes the profile, the runner signed with it answers, and a profile
 * with under a day left is made again and said. It writes to that team's account what Xcode writes for an app built for
 * the phone; with a free team it spends an app id of the week's.
 */
const TEAM = process.env.APPDYNO_IPHONE_SIGNING_TEAM ?? '';

describe.runIf(IPHONE && TEAM)('the iPhone runner signed by a team alone', () => {
  it('is provisioned by Xcode, answers, and is renewed with a day left', async () => {
    await MAC_SIGNING.provision(TEAM, IPHONE).catch(() => undefined);
    const found = await findPhoneSigning(IPHONE, { given: { team: TEAM } });
    expect(found.team).toBe(TEAM);
    expect(found.profile).toBeDefined();
    const phone = new IosPhoneDevice(IPHONE, { team: TEAM });
    try {
      const hello = await phone.open();
      expect(hello.platform).toBe('ios');
    } finally {
      await phone.stopAgent();
      phone.close();
    }
    // every profile of the team as though it had two hours left, until Xcode is asked again
    let asked = 0;
    const soon = new Date(Date.now() + 2 * 3_600_000).toISOString();
    const sources: SigningSources = {
      ...MAC_SIGNING,
      profiles: async () =>
        (await MAC_SIGNING.profiles()).map((p) => (asked ? p : { ...p, expires: soon })),
      provision: async (team, udid) => {
        asked++;
        await MAC_SIGNING.provision(team, udid);
      },
    };
    const renewed = await findPhoneSigning(IPHONE, { given: { team: TEAM }, sources });
    expect(asked).toBe(1);
    expect(renewed.said).toMatch(/^the runner's signing was renewed \(/);
  }, 1_800_000);
});
