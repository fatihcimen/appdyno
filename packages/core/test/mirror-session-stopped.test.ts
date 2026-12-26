import { DeviceError } from '@appdyno/protocol';
import { describe, expect, it, vi } from 'vitest';
import { NEEDS } from '../src/mirror/need.js';
import { flush } from '@appdyno/testing/mirror-fakes.js';
import { setup } from './mirror-setup.js';

/** What the window was told, in order, of the stop and the goodbye. */
const endOf = (sent: { op: string; state?: unknown }[]) =>
  sent.filter((m) => m.op === 'quit' || (m.op === 'status' && m.state === 'stopped'));

describe('a stream that stops by itself', () => {
  it('tells its window why, and what would help, before its goodbye, and its Try Again still reaches it', async () => {
    const onWindow = vi.fn();
    const { session, mirror, viewer } = setup({ onWindow });
    // another tool holds the device: no wait clears it
    mirror.openFails = Object.assign(
      new DeviceError('AGENT_CONFLICT', 'another tool holds UI automation'),
      { fatal: true },
    );
    await session.start();
    await flush();
    expect(endOf(viewer().sent)).toEqual([
      { op: 'status', state: 'stopped', title: 'Stopped', fix: 'another tool holds UI automation' },
      { op: 'quit' },
    ]);
    // the hub's room says so where the device stood, and its Try Again is this session's to answer
    viewer().say('control', { name: 'reconnect' });
    expect(onWindow).toHaveBeenCalledWith({ op: 'control', name: 'reconnect' });
    // and nothing else of a window that said goodbye
    viewer().say('first', { w: 1, h: 2, codec: 'x' });
    expect(session.status.state).toBe('stopped');
  });

  it('says the need it gave up on, in the words of that need', async () => {
    const { session, mirror, clock, viewer } = setup();
    await session.start();
    await flush();
    const going = () => (session.status.state as string) !== 'stopped';
    // a picture that stops with no reason, each try: the eleventh gives up
    for (let i = 0; i < 11 && going(); i++) {
      const opens = mirror.opens;
      mirror.push?.('picture-stopped');
      await flush();
      while (mirror.opens === opens && going()) await clock.advance(100);
    }
    const need = NEEDS['picture-stopped'];
    expect(endOf(viewer().sent)).toEqual([
      {
        op: 'status',
        state: 'stopped',
        title: 'No picture after 10 tries',
        fix: `${need.title}. ${need.fix}`,
        need: 'picture-stopped',
      },
      { op: 'quit' },
    ]);
  });
});

describe('a stream a person or the room ends', () => {
  it('says no stop to its window, as switching away, closing or quitting does, and hears no Try Again', async () => {
    const onWindow = vi.fn();
    const { session, viewer, live } = setup({ onWindow });
    await live();
    await session.stop('another device was chosen');
    expect(endOf(viewer().sent)).toEqual([{ op: 'quit' }]);
    viewer().say('control', { name: 'reconnect' });
    expect(onWindow).not.toHaveBeenCalled();
  });

  it('says no stop where the person closed its window', async () => {
    const { session, viewer, live } = setup();
    await live();
    viewer().say('closed');
    viewer().die();
    await flush();
    expect(session.status.state).toBe('stopped');
    expect(endOf(viewer().sent)).toEqual([]);
  });

  it('waits, and says no stop, for a device a person turned off, until the room ends it', async () => {
    const { session, mirror, viewer, live } = setup();
    await live();
    mirror.push?.('simulator-off');
    await flush();
    expect(session.status).toMatchObject({ state: 'waiting', need: 'simulator-off' });
    await session.stop('another device was chosen');
    expect(endOf(viewer().sent)).toEqual([{ op: 'quit' }]);
  });
});
