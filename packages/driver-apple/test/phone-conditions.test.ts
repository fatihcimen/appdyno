import { describe, expect, it } from 'vitest';
import { PhoneConditions } from '../src/phone-conditions.js';
import type { PhoneCondition, PhoneStreamModule } from '../src/phone-stream-port.js';

const UDID = '00008110-000000000000001E';

/** A phone stream that offers these conditions, and keeps what it was told to turn on. */
const phone = (offered: PhoneCondition[]) => {
  const induced: ({ id: string; profile: string } | undefined)[] = [];
  const stream = {
    conditions: () => Promise.resolve(offered),
    induce: (_: string, c?: { id: string; profile: string }) => {
      induced.push(c);
      for (const o of offered) delete o.on;
      const on = offered.find((o) => o.id === c?.id);
      if (on && c) on.on = c.profile;
      return Promise.resolve();
    },
  } as unknown as PhoneStreamModule;
  return { conditions: new PhoneConditions(UDID, () => Promise.resolve(stream)), induced };
};
const offer = (): PhoneCondition[] => [
  {
    id: 'SlowNetworkCondition',
    profiles: ['SlowNetwork3G', 'SlowNetworkEdgeAverage', 'SlowNetworkLTE'],
  },
  { id: 'ThermalCondition', profiles: ['ThermalFair', 'ThermalSerious', 'ThermalCritical'] },
];

describe("an iPhone's conditions", () => {
  it('turns one on by a word or its profile, reads it back, and off by its plain value', async () => {
    const { conditions, induced } = phone(offer());
    expect(await conditions.get('network')).toBe('full');
    expect(await conditions.set('network', 'slow')).toBe(
      "the phone's own SlowNetworkEdgeAverage, as Xcode sets it",
    );
    expect(await conditions.get('network')).toBe('SlowNetworkEdgeAverage');
    await conditions.set('network', 'lte');
    expect(await conditions.get('network')).toBe('SlowNetworkLTE');
    await conditions.set('network', 'full');
    expect(await conditions.get('network')).toBe('full');
    await conditions.set('thermal', 'serious');
    expect(await conditions.get('thermal')).toBe('ThermalSerious');
    expect(induced).toEqual([
      { id: 'SlowNetworkCondition', profile: 'SlowNetworkEdgeAverage' },
      { id: 'SlowNetworkCondition', profile: 'SlowNetworkLTE' },
      undefined,
      { id: 'ThermalCondition', profile: 'ThermalSerious' },
    ]);
  });

  it('holds one at a time, and says what it takes', async () => {
    const { conditions, induced } = phone(offer());
    await conditions.set('thermal', 'critical');
    await expect(conditions.set('network', 'slow')).rejects.toThrow(
      'an iPhone holds one condition at a time, and ThermalCondition is on: restore it first',
    );
    await expect(conditions.set('thermal', 'warm')).rejects.toThrow(
      'thermal: nominal, ThermalFair, ThermalSerious, ThermalCritical, not warm',
    );
    // what is off is left alone
    await conditions.set('network', 'full');
    expect(induced).toHaveLength(1);
  });

  it("makes a throttle's name of the profile of the phone's own that is it, as an iPhone 13 Pro Max on iOS 27 lists them", async () => {
    const listed = [
      'SlowNetwork100PctLoss',
      'SlowNetworkVeryBadNetwork',
      'SlowNetworkEdgeBad',
      'SlowNetworkEdgeAverage',
      'SlowNetworkEdgeGood',
      'SlowNetworkEdge',
      'SlowNetwork2GRural',
      'SlowNetwork2GUrban',
      'SlowNetwork3GAverage',
      'SlowNetwork3GGood',
      'SlowNetwork3G',
      'SlowNetworkLTE',
      'SlowNetworkWiFi',
      'SlowNetworkWiFi80211AC',
      'SlowNetworkDSL',
      'SlowNetworkHighLatencyDNS',
    ];
    const { conditions, induced } = phone([
      { id: 'SlowNetworkCondition', profiles: listed },
      { id: 'ThermalCondition', profiles: ['ThermalFair', 'ThermalSerious', 'ThermalCritical'] },
    ]);
    const made: Record<string, string> = {
      slow: 'SlowNetworkEdgeBad',
      edge: 'SlowNetworkEdge',
      gsm: 'SlowNetwork2GRural',
      gprs: 'SlowNetwork2GRural',
      umts: 'SlowNetwork3G',
      '3g': 'SlowNetwork3G',
      hsdpa: 'SlowNetwork3GGood',
      lte: 'SlowNetworkLTE',
      offline: 'SlowNetwork100PctLoss',
      lossy: 'SlowNetworkVeryBadNetwork',
      dsl: 'SlowNetworkDSL',
    };
    for (const [name, profile] of Object.entries(made)) {
      await conditions.set('network', name);
      expect([name, await conditions.get('network')]).toEqual([name, profile]);
    }
    expect(induced).toHaveLength(Object.keys(made).length);
    // a profile of Apple's numbers says so where it stands for a name of appdyno's
    expect(await conditions.set('network', 'lossy')).toBe(
      "the phone's own SlowNetworkVeryBadNetwork, as Xcode sets it: its loss and delay are Apple's, not those of an app's own throttle by that name",
    );
    await expect(conditions.set('network', 'flaky')).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: "network flaky: no profile of an iPhone's resets a request now and then",
    });
    for (const wrong of ['30000', 'delayMs=300', 'warp'])
      await expect(conditions.set('network', wrong)).rejects.toThrow(
        new RegExp(`^network: full, slow, SlowNetwork100PctLoss, .*, not ${wrong}$`),
      );
  });

  it('refuses a name whose profile the phone does not list, saying which it lists', async () => {
    const { conditions } = phone(offer());
    await expect(conditions.set('network', 'offline')).rejects.toThrow(
      'network: full, slow, SlowNetwork3G, SlowNetworkEdgeAverage, SlowNetworkLTE, not offline',
    );
  });

  it('refuses with why where the phone stream is not in this build', async () => {
    const gone = new PhoneConditions(UDID, () => Promise.resolve(undefined));
    await expect(gone.set('network', 'slow')).rejects.toThrow('this build has no phone stream');
    await expect(gone.get('thermal')).rejects.toThrow('this build has no phone stream');
  });
});
