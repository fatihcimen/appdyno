import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Adb } from '../src/adb.js';
import { AndroidNetwork, packetEntries, registersPackets, uidBytes } from '../src/network.js';

describe('Android counts', () => {
  it('adds up a uid in the UID section only, untagged', () => {
    const dump = `Dev stats:
  ident=[{type=1}] uid=-1 set=ALL tag=0x0
    st=1 rb=9 rp=9 tb=9 tp=9
UID stats:
  ident=[{type=1}] uid=10193 set=FOREGROUND tag=0x0
    NetworkStatsHistory: bucketDuration=7200
      st=1 rb=100 rp=2 tb=10 tp=1 op=0
      st=2 rb=50 rp=1 tb=5 tp=1 op=0
  ident=[{type=1}] uid=10193 set=FOREGROUND tag=0xff
    NetworkStatsHistory: bucketDuration=7200
      st=1 rb=7 rp=7 tb=7 tp=7 op=0
  ident=[{type=1}] uid=10194 set=DEFAULT tag=0x0
    NetworkStatsHistory: bucketDuration=7200
      st=1 rb=70 rp=7 tb=70 tp=7 op=0
InterfaceMapUpdater:
  ident=[{type=1}] uid=10193 set=FOREGROUND tag=0x0
      st=1 rb=9 rp=9 tb=9 tp=9 op=0
`;
    expect(uidBytes(dump, '10193')).toEqual({ rx: 150, tx: 15, packets: 5 });
    expect(uidBytes(dump, '1')).toEqual({ rx: 0, tx: 0, packets: 0 });
  });

  it('tells a build with the packet source from one without, and takes no list for neither', () => {
    const list = 'DATA SOURCES REGISTERED:\nandroid.packages_list  perfetto.traced_probes (2)\n';
    expect(registersPackets(list)).toBe(false);
    expect(registersPackets(`${list}android.network_packets  system_server (4)\n`)).toBe(true);
    expect(registersPackets('')).toBe(true);
  });

  it("reads the trace processor's rows", () => {
    const csv = `Trace loaded
"direction","packet_transport","remote_port","sum(packet_count)","sum(packet_length)"
"Received","IPPROTO_TCP",18765,141,205771
"Transmitted","IPPROTO_UDP",53,1,40
`;
    expect(packetEntries(csv)).toEqual([
      { direction: 'Received', host: 'TCP port 18765', packets: 141, bytes: 205771 },
      { direction: 'Transmitted', host: 'UDP port 53', packets: 1, bytes: 40 },
    ]);
  });
});

describe('a packet capture that stops', () => {
  it('sends the device no pid or trace but the forms its start names, as a state file may hold any', async () => {
    const asked: string[] = [];
    const net = new AndroidNetwork(
      {
        exec: (_serial: string, command: string) => {
          asked.push(command);
          return Promise.resolve('');
        },
      } as unknown as Adb,
      'R58M',
    );
    const trace = '/data/misc/perfetto-traces/appdyno-0123abcd.pftrace';
    for (const h of [
      { pid: '1; reboot', remote: trace },
      { pid: '42', remote: `${trace}; rm -rf /sdcard` },
    ])
      await expect(net.stop({ via: 'packets', uid: 10_193, ...h })).rejects.toMatchObject({
        code: 'INVALID_ARGUMENT',
      });
    expect(asked).toEqual([]);
  });
});

describe('a packet trace that may have ended by itself', () => {
  const trace = {
    via: 'packets',
    uid: 10_193,
    pid: '42',
    remote: '/data/misc/perfetto-traces/appdyno-0123abcd.pftrace',
  };
  const asking = (answer: string) => {
    const asked: string[] = [];
    const net = new AndroidNetwork(
      {
        exec: (_serial: string, command: string) => {
          asked.push(command);
          return Promise.resolve(answer);
        },
      } as unknown as Adb,
      'R58M',
    );
    return { asked, net };
  };

  it('runs while its process does, as stop waits for it', async () => {
    const { asked, net } = asking('');
    await expect(net.endedAt(trace)).resolves.toBeUndefined();
    expect(asked[0]).toMatch(/^\[ -d \/proc\/42 \] && exit; /);
  });

  it('ended as long ago as its file was last written, by the device clock', async () => {
    const before = Date.now();
    const at = await asking('30\n').net.endedAt(trace);
    expect(at).toBeGreaterThan(before - 31_000);
    expect(at).toBeLessThanOrEqual(Date.now() - 30_000);
  });

  it('is not asked of a way that runs until it is stopped', async () => {
    const { asked, net } = asking('30\n');
    const bytes = { via: 'bytes', uid: 10_193, rx: 0, tx: 0, packets: 0 };
    await expect(net.endedAt(bytes)).resolves.toBeUndefined();
    expect(asked).toEqual([]);
  });
});

describe("a capture kept in a folder on this Mac, the probe's through appdyno's proxy", () => {
  it("reads many requests' headers and bodies at once, as a save does", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-folder-'));
    mkdirSync(join(dir, 'bodies'));
    const h = { via: 'probe', dir, log: join(dir, 'log.jsonl') };
    writeFileSync(
      h.log,
      [
        { begin: 1, at: 1_000, method: 'POST', url: 'https://api.test/pay' },
        {
          at: 1_100,
          method: 'POST',
          url: 'https://api.test/pay',
          status: 200,
          n: 1,
          detail: '7-1',
        },
      ]
        .map((l) => JSON.stringify(l))
        .join('\n'),
    );
    writeFileSync(
      join(dir, 'bodies', '7-1.json'),
      JSON.stringify({ requestHeaders: {}, responseHeaders: {}, requestBody: 'amount=1' }),
    );
    const net = new AndroidNetwork({} as Adb, 'R58M');
    expect((await net.detailMany(h, [0])).get(0)?.requestBody).toBe('amount=1');
  });
});
