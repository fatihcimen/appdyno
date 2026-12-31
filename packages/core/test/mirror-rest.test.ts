import { describe, expect, it } from 'vitest';
import { must } from '../src/must.js';
import { flush } from '@appdyno/testing/mirror-fakes.js';
import { setup } from './mirror-setup.js';

describe('a mirror at rest, its device left for another', () => {
  it('ends the stream and asks the device for nothing, and shown again it lights the screen and streams', async () => {
    const { session, mirror, viewer, clock, live } = setup();
    await live();
    session.shown(false);
    await session.rest();
    expect(session.status).toMatchObject({ state: 'paused', left: true });
    expect(viewer().of('detach')).toHaveLength(1);
    expect(mirror.closes).toBe(1);
    const { checks, wakes } = mirror;
    await clock.advance(3_600_000);
    expect([mirror.checks, mirror.opens, mirror.wakes]).toEqual([checks, 1, wakes]);
    session.shown(true);
    await flush();
    expect(mirror.wakes).toBe(wakes + 1);
    expect(mirror.opens).toBe(2);
    expect(session.status.state).toBe('connecting');
    viewer().say('first', { w: 1, h: 2, codec: 'x' });
    expect(session.status.state).toBe('live');
  });

  it('goes to rest from a screen gone dark, and asks for it no more', async () => {
    const { session, mirror, clock, live } = setup();
    await live();
    session.shown(false);
    mirror.checkAnswer = { ok: false, need: 'asleep' };
    must(mirror.push, 'a session that listens')('asleep');
    await clock.advance(3_000);
    await session.rest();
    const { checks } = mirror;
    await clock.advance(60_000);
    expect(mirror.checks).toBe(checks);
    // gone meanwhile: shown again, it says what the device waits for, and comes back by itself
    mirror.checkAnswer = { ok: false, need: 'not-connected' };
    session.shown(true);
    await flush();
    expect(session.status).toMatchObject({ state: 'waiting', need: 'not-connected' });
    mirror.checkAnswer = { ok: true, routes: ['test'] };
    await clock.advance(1_000);
    expect(mirror.opens).toBe(2);
  });

  it('is woken by nothing but its being shown: not the device, the Mac, a timer or a new viewer', async () => {
    const { session, mirror, viewer, clock, live } = setup();
    await live();
    session.shown(false);
    await session.rest();
    must(mirror.push, 'a session that listens')('ok');
    viewer().say('sleep');
    viewer().say('wake');
    viewer().die('a crash');
    await clock.advance(60_000);
    expect(mirror.opens).toBe(1);
    session.shown(true);
    await flush();
    expect(mirror.opens).toBe(2);
  });

  it('streams again only once it is shown and the measure on it is over, in either order', async () => {
    for (const shownFirst of [true, false]) {
      const { session, mirror, live } = setup();
      await live();
      session.shown(false);
      await session.rest();
      await session.pause();
      const steps = [() => session.shown(true), () => session.resume()];
      for (const step of shownFirst ? steps : steps.toReversed()) {
        expect(mirror.opens).toBe(1);
        step();
        await flush();
      }
      expect(mirror.opens).toBe(2);
    }
  });

  it('left and shown again before it rested, it lights the screen, which may have gone dark, on the same stream', async () => {
    const { session, mirror, live } = setup();
    await live();
    session.shown(true);
    expect(mirror.wakes).toBe(1);
    session.shown(false);
    session.shown(true);
    await flush();
    expect([mirror.wakes, mirror.opens]).toEqual([2, 1]);
  });

  it('a stopped session rests no more', async () => {
    const { session, live } = setup();
    await live();
    await session.stop('the window was closed');
    await session.rest();
    expect(session.status.state).toBe('stopped');
  });
});
