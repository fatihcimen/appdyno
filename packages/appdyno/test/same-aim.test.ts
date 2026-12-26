import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { must } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { SCREENS } from '@appdyno/testing/fake-screens.js';
import { openDevice, type Aimed, type Device, type Selector } from '../src/device.js';
import { connect } from '../src/library.js';

/** Its own serial: what holds a device is a file other tests of this run write too. */
const SERIAL = 'emulator-5658';
let device = new FakeDevice(SERIAL);

vi.mock('../src/providers.js', () => ({
  deviceProviders: () => [
    {
      list: () => Promise.resolve([]),
      handles: (s: string) => s.startsWith('emulator-'),
      open: () => device,
    },
  ],
}));

/** Where each way aims: the point, or the code of its refusal. */
type Outcome = { x: number; y: number } | { code: string };

const refusal = (e: unknown): Outcome => ({ code: (e as { code: string }).code });

/** Where a tool's tap on the target lands on a new fake device showing `screen`. */
async function byTool(screen: string, target: { ref: string } | { selector: Selector }) {
  device = new FakeDevice(SERIAL);
  device.screen = screen;
  const tools = connect({ device: SERIAL, app: 'dev.app', share: true });
  try {
    await tools.tool('tap_screen', target);
    const act = must(
      device.calls.find((c) => c.name === 'act'),
      'the tap',
    ).args[0] as { x: number; y: number };
    return { x: act.x, y: act.y };
  } catch (e) {
    return refusal(e);
  } finally {
    await tools.close();
  }
}

const byDevice = (d: Device, target: Selector | { ref: string }): Promise<Outcome> =>
  d.aim(target, { waitMs: 0 }).then(({ point }: Aimed) => point, refusal);

describe('a tool and a device opened from code', () => {
  it('say alike what is drawn over a target: the device in its aim, the tool in its answer', async () => {
    device = new FakeDevice(SERIAL);
    device.screen = 'tabs';
    const opened = await openDevice(SERIAL, { app: 'dev.app', share: true });
    const aimed = await opened.aim({ text: 'Siparişler' }, { waitMs: 0 });
    await opened.close();
    expect(aimed).toMatchObject({ why: 'covered', other: { label: 'Hesap' } });
    const tools = connect({ device: SERIAL, app: 'dev.app', share: true });
    try {
      const { text } = await tools.tool('tap_screen', { selector: { text: 'Siparişler' } });
      expect(text).toContain(
        `, whose middle is ${String(aimed.other?.ref)} "Hesap"'s, which may take the touch`,
      );
    } finally {
      await tools.close();
    }
  });

  it('refuse alike a target that a panel drawn over it covers, saying what covers it', async () => {
    device = new FakeDevice(SERIAL);
    device.screen = 'covered';
    const opened = await openDevice(SERIAL, { app: 'dev.app', share: true });
    const { elements, covered } = await opened.screen();
    const refused = (e: unknown) => e as { code: string; message: string };
    const own = await opened.aim({ text: 'Sipariş 2' }, { waitMs: 0 }).catch(refused);
    await opened.close();
    expect(elements.map((e) => e.label)).not.toContain('Sipariş 2');
    expect(covered?.map((c) => [c.label, c.by.label])).toEqual([['Sipariş 2', 'Şimdi çalıyor']]);
    const said = `"Sipariş 2" is covered by ${String(covered?.[0]?.by.ref)} "Şimdi çalıyor", drawn over it`;
    expect('code' in own && own.code).toBe('NOT_FOUND');
    expect('message' in own && own.message).toContain(said);
    const tools = connect({ device: SERIAL, app: 'dev.app', share: true });
    try {
      const tool = await tools.tool('tap_screen', { ref: covered?.[0]?.ref }).catch(refused);
      expect('code' in tool && tool.code).toBe('STALE');
      expect('message' in tool && tool.message).toContain(said);
    } finally {
      await tools.close();
    }
  });

  let points = 0;

  it.each(Object.keys(SCREENS))('aim at the same point on the screen %s', async (screen) => {
    device = new FakeDevice(SERIAL);
    device.screen = screen;
    const opened = await openDevice(SERIAL, { app: 'dev.app', share: true });
    const { elements } = await opened.screen();
    const targets: ({ ref: string } | { text: string })[] = elements
      .filter((e) => e.ref !== '@keyboard')
      .flatMap((e) => [{ ref: e.ref }, ...(e.label ? [{ text: e.label }] : [])]);
    const own = await Promise.all(targets.map((t) => byDevice(opened, t)));
    await opened.close();
    for (const [n, target] of targets.entries()) {
      const tool = await byTool(screen, 'ref' in target ? target : { selector: target });
      expect({ target, at: tool }).toEqual({ target, at: own[n] });
      if ('x' in tool) points += 1;
    }
  });

  it('were compared on touches that went out, not on refusals alone', () => {
    expect(points).toBeGreaterThan(40);
  });

  it('have the rule in one place: neither aims by a rule of its own', () => {
    const source = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
    for (const file of ['../src/device.ts', '../../ops/src/targets.ts']) {
      expect(source(file)).toMatch(/\bseek(On)?\(/);
      expect(source(file)).not.toMatch(/\b(oneOf|selectIn)\(.*\bindex\b/);
    }
  });

  /**
   * What the device entry takes of the tool layer: the driver for a serial, the checks of the policy a server keeps, and
   * a device held as a server holds one, by a lease or a claim, by name.
   */
  const OF_THE_TOOLS = [
    'CALL_LINK',
    'Policy as ToolPolicy',
    'ServerContext',
    'checkApp',
    'checkApp',
    'checkUrl',
    'claimNamed',
    'inside',
    'isPoolName',
    'redact',
    'redactLog',
    'sharedPool',
  ];

  it('take of the tool layer, in the device entry, only what is named here', () => {
    const source = ['device.ts', 'device-members.ts']
      .map((file) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'))
      .join('\n');
    const taken = [...source.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from '@appdyno\/ops'/g)]
      .flatMap((m) => must(m[1], 'its names').split(','))
      .map((name) => name.replace(/\btype\b/, '').trim())
      .filter(Boolean);
    expect(taken.sort()).toEqual(OF_THE_TOOLS);
  });
});
