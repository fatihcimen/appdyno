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
});
