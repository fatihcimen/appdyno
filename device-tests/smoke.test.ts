import { assert, describe, expect, it } from 'vitest';
import { AndroidDevice, renderScreen } from './workspace.js';

const serial = process.env.APPDYNO_ANDROID_SERIAL ?? '';

describe.skipIf(!serial)('smoke', () => {
  it('connects, reads, taps, screenshots', async () => {
    const d = new AndroidDevice(serial);
    let t = performance.now();
    const hello = await d.open();
    console.log(
      'open',
      Math.round(performance.now() - t),
      'ms cold',
      d.lastStartWasCold,
      JSON.stringify(hello),
    );
    // from its first screen, wherever a suite before left it
    await d.shell('am force-stop dev.appdyno.fixture');
    await d.launch('dev.appdyno.fixture');
    let nodes = 0;
    for (let i = 0; i < 3; i++) {
      t = performance.now();
      const s = await d.read();
      console.log(
        'read',
        Math.round(performance.now() - t),
        'ms agent',
        s.tree.elapsedMs,
        'nodes',
        s.tree.nodes.length,
        'fg',
        s.foreground,
      );
      if (i === 0) console.log(renderScreen(s.list));
      nodes = s.tree.nodes.length;
    }
    // the fixture's own button to its form, which changes nothing on the device; a Turkish phone writes it FORM too
    const home = await d.read();
    const form = home.list.find((e) => /^form$/i.test(e.label));
    assert(form, `FORM on the fixture's first screen: ${renderScreen(home.list)}`);
    t = performance.now();
    await d.tap(form, { settle: { quietMs: 200, maxMs: 3_000 } });
    console.log('tap', Math.round(performance.now() - t), 'ms');
    const tapped = (await d.read()).list.map((e) => e.label);
    t = performance.now();
    const shot = await d.screenshot({ maxPx: 1024 });
    console.log('shot', Math.round(performance.now() - t), 'ms', JSON.stringify(shot.meta));
    d.close();
    expect(hello.platform).toBe('android');
    expect(nodes).toBeGreaterThan(0);
    expect(tapped).toContain('Enter your details');
    expect(shot.data.length).toBeGreaterThan(0);
  });
});
