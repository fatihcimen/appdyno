import { describe, expect, it } from 'vitest';
import { flush } from '@appdyno/testing/mirror-fakes.js';
import { setup } from './mirror-setup.js';

/** A device held on its first input, as a simulator is while its keyboard is given a language; `go` lets it on. */
async function held() {
  const s = setup();
  await s.live();
  let go!: () => void;
  s.mirror.inputWait = new Promise((r) => (go = r));
  return {
    ...s,
    go: async () => {
      s.mirror.inputWait = undefined;
      go();
      await flush();
    },
    sent: () =>
      s.mirror.inputs.map((e) =>
        e.kind === 'text' ? e.s : `${e.kind} ${String((e as { p?: number }).p)}`,
      ),
  };
}

describe('a person on the window of a device that fell behind', () => {
  it('reaches it at the pace they typed and clicked, so that keys go before the click that came after them', async () => {
    const d = await held();
    d.viewer().say('text', { s: 'A' });
    await d.clock.advance(30);
    d.viewer().say('text', { s: 'd' });
    await d.clock.advance(30);
    d.viewer().say('text', { s: 'a' });
    await d.clock.advance(500);
    d.viewer().say('touch', { p: 0, x: 0.5, y: 0.4 });
    d.viewer().say('touch', { p: 2, x: 0.5, y: 0.4 });
    await d.clock.advance(1_000);
    expect(d.sent()).toEqual(['A']);
    // what waited longer than the person's pause goes at once; the rest keeps the gap they left
    await d.go();
    expect(d.sent()).toEqual(['A', 'd']);
    await d.clock.advance(30);
    expect(d.sent()).toEqual(['A', 'd', 'a']);
    await d.clock.advance(499);
    expect(d.sent()).toEqual(['A', 'd', 'a']);
    await d.clock.advance(1);
    expect(d.sent()).toEqual(['A', 'd', 'a', 'touch 0', 'touch 2']);
  });

  it('keeps a long pause of theirs a second at most, and an input on a device that keeps up goes at once', async () => {
    const d = await held();
    d.viewer().say('text', { s: 'x' });
    await d.clock.advance(10);
    d.viewer().say('text', { s: 'y' });
    await d.clock.advance(5_000);
    d.viewer().say('touch', { p: 0, x: 0, y: 0 });
    await d.clock.advance(1_000);
    await d.go();
    await d.clock.advance(999);
    expect(d.sent()).toEqual(['x', 'y']);
    await d.clock.advance(1);
    expect(d.sent()).toEqual(['x', 'y', 'touch 0']);
    d.viewer().say('touch', { p: 2, x: 0, y: 0 });
    await flush();
    expect(d.sent()).toEqual(['x', 'y', 'touch 0', 'touch 2']);
  });

  it('has every finger lifted and every key let go, however far the device fell behind', async () => {
    const d = await held();
    // the first is on its way; what follows waits, with no move among it to leave out
    for (let i = 0; i < 40; i++) {
      d.viewer().say('touch', { p: 0, x: 0.5, y: 0.4 });
      d.viewer().say('touch', { p: 2, x: 0.5, y: 0.4 });
    }
    // and of a drag's moves the newest is enough
    d.viewer().say('touch', { p: 0, x: 0.5, y: 0.4 });
    for (let i = 0; i < 40; i++) d.viewer().say('touch', { p: 1, x: 0.5, y: i / 40 });
    d.viewer().say('touch', { p: 2, x: 0.5, y: 1 });
    await d.go();
    await d.clock.advance(1_000);
    const sent = d.sent();
    expect(sent.filter((w) => w === 'touch 2')).toHaveLength(41);
    expect(sent.filter((w) => w === 'touch 0')).toHaveLength(41);
    expect(sent.filter((w) => w === 'touch 1').length).toBeLessThanOrEqual(1);
    expect(sent.at(-1)).toBe('touch 2');
  });

  it('has a key held down over a device that fell behind given no more often than what may wait', async () => {
    const d = await held();
    // a Mac repeats a held key some 30 times a second: a Delete held for 7 s is no 200 deletes once the device is back
    for (let i = 0; i < 200; i++) d.viewer().say('key', { page: 7, usage: 42, state: 1 });
    d.viewer().say('key', { page: 7, usage: 42, state: 2 });
    d.viewer().say('touch', { p: 0, x: 0.5, y: 0.4 });
    d.viewer().say('touch', { p: 2, x: 0.5, y: 0.4 });
    await d.go();
    await d.clock.advance(1_000);
    expect(d.mirror.inputs.filter((e) => e.kind === 'key' && e.state === 1).length).toBeLessThan(
      66,
    );
    expect(d.mirror.inputs.filter((e) => e.kind === 'key' && e.state === 2)).toHaveLength(1);
    expect(d.sent().slice(-2)).toEqual(['touch 0', 'touch 2']);
  });
});
