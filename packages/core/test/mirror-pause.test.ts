import { describe, expect, it } from 'vitest';
import { must } from '../src/must.js';
import { flush } from '@appdyno/testing/mirror-fakes.js';
import { setup } from './mirror-setup.js';

describe('a mirror paused while its window measures', () => {
  it('ends the stream on both sides, says why on the window, takes no touch, and comes back on resume', async () => {
    const { session, mirror, viewer, seen, live } = setup();
    await live();
    await session.pause();
    expect(session.status.state).toBe('paused');
    // the parent writes each status to the mirror's file: what a measure reads there says paused
    expect(seen.at(-1)?.state).toBe('paused');
    expect(viewer().of('detach')).toHaveLength(1);
    expect(mirror.closes).toBe(1);
    expect(viewer().of('status').at(-1)).toMatchObject({
      state: 'paused',
      title: 'Paused while measuring',
      fix: 'The picture comes back when the measure ends.',
    });
    viewer().say('touch', { p: 0, x: 0.5, y: 0.5 });
    await flush();
    expect(mirror.inputs).toEqual([]);
    expect(session.status.inputDropped).toBe(1);
    session.resume();
    await flush();
    expect(mirror.opens).toBe(2);
    expect(session.status.state).toBe('connecting');
    viewer().say('first', { w: 1, h: 2, codec: 'x' });
    expect(session.status.state).toBe('live');
  });

  it('is started again by nothing but its resume: not the device, a person, a timer, a new viewer or the Mac waking', async () => {
    const { session, mirror, clock, viewer, viewers, live } = setup();
    await live();
    await session.pause();
    must(mirror.push, 'a session that listens')('ok');
    must(mirror.push, 'a session that listens')('asleep');
    session.askAgain();
    viewer().say('lost', { why: 'the stream ended', fatal: false });
    viewer().say('wake');
    await clock.advance(60_000);
    viewer().die('a crash');
    await flush();
    // a viewer that came back says it is paused, and is attached to nothing
    expect(viewers).toHaveLength(2);
    expect(viewer().of('status').at(-1)).toMatchObject({ state: 'paused' });
    expect(viewer().of('attach')).toEqual([]);
    expect(mirror.opens).toBe(1);
    expect(session.status.state).toBe('paused');
    session.resume();
    await flush();
    expect(mirror.opens).toBe(2);
    expect(viewer().of('attach')).toHaveLength(1);
  });

  it('comes back only once the Mac is awake and the measure is over, in either order', async () => {
    for (const order of [
      ['wake', 'resume'],
      ['resume', 'wake'],
    ]) {
      const { session, mirror, viewer, live } = setup();
      await live();
      await session.pause();
      viewer().say('sleep');
      await flush();
      const [first, second] = order;
      for (const step of [first, second]) {
        expect(mirror.opens, `before ${String(step)}`).toBe(1);
        if (step === 'wake') viewer().say('wake');
        else session.resume();
        await flush();
      }
      expect(mirror.opens).toBe(2);
    }
  });

  it('stays stopped when the window closed while it measured', async () => {
    const { session, mirror, live } = setup();
    await live();
    await session.pause();
    await session.stop('the window was closed');
    session.resume();
    await flush();
    expect(mirror.opens).toBe(1);
    expect(session.status).toMatchObject({ state: 'stopped', why: 'the window was closed' });
  });

  it('a stopped session pauses nothing', async () => {
    const { session, mirror, live } = setup();
    await live();
    await session.stop('done');
    await session.pause();
    expect(session.status.state).toBe('stopped');
    expect(mirror.closes).toBe(1);
  });
});
