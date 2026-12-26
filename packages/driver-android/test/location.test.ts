import { describe, expect, it } from 'vitest';
import {
  clearStaleTestLocation,
  clearTestLocation,
  locationScript,
  locationSwitch,
  mockLocationRight,
  parseLocationRun,
  parseTestLocation,
  removableProviders,
  setTestLocation,
} from '../src/location.js';

describe('test location bookkeeping', () => {
  it('knows its own file and nothing else as ours', () => {
    expect(parseTestLocation('4242 gps fused\n')).toEqual({
      pid: 4242,
      providers: ['gps', 'fused'],
    });
    expect(parseTestLocation('4242\n')).toEqual({ pid: 4242, providers: [] });
    // no file, or one not written by this library: nothing is removed
    for (const other of ['', 'cat: no such file', 'gps network', '12 passive x;rm'])
      expect(parseTestLocation(other).providers.filter((p) => p === 'passive')).toEqual([]);
    expect(parseTestLocation('').pid).toBeUndefined();
    expect(parseTestLocation('gps network').pid).toBeUndefined();
  });

  const block = (p: string, tags?: string) =>
    [
      `    ${p} provider [mock]:`,
      '      enabled=true',
      ...(tags ? [`      extra attribution tags={${tags}}`] : []),
      '      last mock location=null',
    ].join('\n');

  it('takes as ours only what its own add created, never a provider by its absence from a snapshot', () => {
    // the owner's network mock was not in the snapshot taken before (it appeared late): the probe of its
    // test state succeeded on the device, so it is used as it is, never added, never listed
    const out = 'had network\nmade gps\nmade fused/plain\ndone\n';
    expect(parseLocationRun(out)).toEqual({ had: ['network'], made: ['gps', 'fused/plain'] });
    // the device script decides by that probe, then adds with our tag (and without it where none is taken)
    const script = locationScript('41.008200,28.978400');
    expect(script).toContain(
      'if cmd location providers set-test-provider-enabled network true >/dev/null 2>&1; then echo "had network"',
    );
    expect(script).toContain('add-test-provider gps --extraAttributionTags appdyno');
    expect(script).not.toContain('dumpsys');
  });

  it('removes a listed provider only while it is still a test provider with our tag', () => {
    const dump = [
      '  Location Providers:',
      block('gps', 'appdyno'),
      block('network'),
      block('fused'),
      '    passive provider:',
      '      enabled=true',
    ].join('\n');
    // gps: ours; network: not listed (the owner's); fused: listed with our tag but replaced since by
    // someone's own mock without it
    expect(removableProviders(['gps', 'fused'], dump)).toEqual(['gps']);
    // created where the release takes no tag: still a test provider is enough
    expect(removableProviders(['fused/plain'], dump)).toEqual(['fused']);
    // gone already: nothing to remove
    expect(
      removableProviders(['gps'], '  Location Providers:\n    gps provider:\n      enabled=true\n'),
    ).toEqual([]);
    expect(parseTestLocation('4242 gps fused/plain\n')).toEqual({
      pid: 4242,
      providers: ['gps', 'fused/plain'],
    });
  });
});

describe('clearing the test location', () => {
  const dumpsys = `    gps provider [mock]:
      extra attribution tags={appdyno}
`;
  /** A device's shell with this marker file; what it was told to do comes back in `ran`. */
  const shellWith = (marker: string) => {
    const ran: string[] = [];
    return {
      ran,
      shell: (command: string) => {
        ran.push(command);
        if (command.startsWith('cat ')) return Promise.resolve(marker);
        return Promise.resolve(command === 'dumpsys location' ? dumpsys : '');
      },
    };
  };
  const removal = (ran: string[]) => ran.filter((c) => c.includes('remove-test-provider'));
  const GONE = 999_999;

  it('removes what is still ours, and the marker', async () => {
    const { ran, shell } = shellWith(`${process.pid} gps`);
    await clearTestLocation(shell);
    expect(removal(ran)[0]).toMatch(/remove-test-provider gps; rm -f /);
  });

  it('at a new agent, leaves the providers of a host that still runs', async () => {
    const { ran, shell } = shellWith(`${process.pid} gps`);
    await clearStaleTestLocation(shell);
    expect(removal(ran)).toEqual([]);
  });

  it('at a new agent, removes the providers of a host that has gone', async () => {
    const { ran, shell } = shellWith(`${GONE} gps`);
    await clearStaleTestLocation(shell);
    expect(removal(ran)).toHaveLength(1);
  });

  it("keeps another host's providers listed when it fixes a place over them, so a clear still removes them", async () => {
    // a device that keeps the marker, and answers the fix as one whose three providers are test providers already
    let marker = `${GONE} gps network fused`;
    const ran: string[] = [];
    const shell = (command: string) => {
      ran.push(command);
      const wrote = /echo (.*) > /.exec(command)?.[1];
      if (wrote !== undefined) marker = wrote;
      if (command.startsWith('cat ')) return Promise.resolve(marker);
      if (command === 'dumpsys location')
        return Promise.resolve(dumpsys.concat(dumpsys.replace(/gps/, 'fused')));
      return Promise.resolve(
        command.includes('set-test-provider-enabled')
          ? 'had gps\nhad network\nhad fused\ndone\n'
          : '',
      );
    };
    await setTestLocation(shell, 41.0082, 28.9784);
    expect(marker).toBe(`${process.pid} gps network fused`);
    await clearTestLocation(shell);
    expect(removal(ran)[0]).toMatch(
      /remove-test-provider gps; .*remove-test-provider fused; rm -f /,
    );
  });
});

describe('what a fixed place turns on', () => {
  /** A shell that answers each command by the first of `answers` it starts with, and keeps what it ran. */
  const shellOf = (answers: Record<string, string>) => {
    const ran: string[] = [];
    const shell = (c: string) => {
      ran.push(c);
      const key = Object.keys(answers).find((k) => c.startsWith(k));
      return Promise.resolve(key === undefined ? '' : (answers[key] ?? ''));
    };
    return { ran, shell };
  };

  it("reads the shell's right to mock a location by its app op, default where none was set", async () => {
    const set = shellOf({ 'appops get': 'MOCK_LOCATION: allow; time=+1m2s ago\n' });
    expect(await mockLocationRight(set.shell).get()).toBe('allow');
    expect(await mockLocationRight(shellOf({ 'appops get': 'No operations.\n' }).shell).get()).toBe(
      'default',
    );
    await mockLocationRight(set.shell).set('default');
    expect(set.ran.at(-1)).toBe('appops set com.android.shell android:mock_location default');
    await expect(mockLocationRight(set.shell).set('allow; reboot')).rejects.toThrow(/mode/);
  });

  it('reads the location switch as on or off, and refuses a device that does not say', async () => {
    const on = shellOf({ 'cmd location is-location-enabled': 'true\n' });
    expect(await locationSwitch(on.shell).get()).toBe('on');
    await locationSwitch(on.shell).set('off');
    expect(on.ran.at(-1)).toBe('cmd location set-location-enabled false');
    const old = shellOf({ 'cmd location': 'Unknown command: is-location-enabled' });
    await expect(locationSwitch(old.shell).get()).rejects.toMatchObject({ code: 'UNSUPPORTED' });
  });
});
