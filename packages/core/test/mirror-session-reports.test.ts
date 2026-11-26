import { describe, expect, it } from 'vitest';
import { flush } from '@appdyno/testing/mirror-fakes.js';
import { setup } from './mirror-setup.js';

describe('what the session reports', () => {
  it('keeps no reading the viewer has none of, which it sends as -1', async () => {
    const { session, viewer, live } = setup();
    await live();
    viewer().say('stats', { arrived: 0, captureP50: -1, decodeP95: -1, shown: 0 });
    expect(session.status.stats).toMatchObject({ arrived: 0, shown: 0 });
    expect(session.status.stats).not.toHaveProperty('captureP50');
    expect(session.status.stats).not.toHaveProperty('decodeP95');
  });

  it('keeps the viewer numbers for whoever asks, and tells each change', async () => {
    const { session, viewer, seen, live } = setup();
    await live();
    viewer().say('stats', { arrived: 60, shown: 60 });
    expect(session.status.stats).toMatchObject({ arrived: 60 });
    expect(seen.at(-1)?.stats).toMatchObject({ shown: 60 });
  });

  it('times the next frame for the bench', async () => {
    const { session, viewer, live } = setup();
    await live();
    const marked = session.mark();
    expect(viewer().of('mark')).toHaveLength(1);
    viewer().say('marked', { ms: 72.5 });
    await expect(marked).resolves.toBe(72.5);
  });

  it('answers what it asked a viewer that died, as nothing else will', async () => {
    const { session, viewer, live } = setup();
    await live();
    const watching = session.watch(1_000, false);
    const marked = session.mark();
    viewer().die('a crash');
    await expect(watching).resolves.toEqual({ why: 'its window went' });
    await expect(marked).resolves.toBeNaN();
  });

  it("answers a movie's stop at once when the viewer asked has gone", async () => {
    const { session, viewer, live } = setup();
    await live();
    const stopping = session.recording.stop(50);
    viewer().die('a crash');
    await expect(stopping).resolves.toEqual({ frames: 0, why: 'the window had gone' });
    const second = session.recording.stop(50);
    await session.stop('done');
    await expect(second).resolves.toEqual({ frames: 0, why: 'the window had gone' });
  });

  it('keeps what a window said of a movie it ended itself, for the stop that comes after', async () => {
    const { session, viewer, live } = setup();
    await live();
    const heard: unknown[] = [];
    session.recording.start('/m.mp4', (r) => heard.push(r));
    viewer().say('recorded', { frames: 90, seconds: 3 });
    expect(heard).toMatchObject([{ frames: 90, seconds: 3 }]);
    await expect(session.recording.stop(50)).resolves.toMatchObject({ frames: 90, seconds: 3 });
    expect(viewer().of('recordStop')).toHaveLength(0);
    // said once: the next movie's stop is the viewer's to answer
    session.recording.start('/n.mp4', (r) => heard.push(r));
    const next = session.recording.stop(50);
    expect(viewer().of('recordStop')).toHaveLength(1);
    viewer().say('recorded', { frames: 7 });
    await expect(next).resolves.toMatchObject({ frames: 7 });
    expect(heard).toHaveLength(1);
  });

  it('a window closed while it made a movie says what the movie came to, and the stop after has it', async () => {
    const { session, viewer, live } = setup();
    await live();
    session.recording.start('/m.mp4');
    viewer().say('recorded', { frames: 90, seconds: 3 });
    viewer().say('closed');
    viewer().die();
    await flush();
    expect(session.status.state).toBe('stopped');
    await expect(session.recording.stop(50)).resolves.toMatchObject({ frames: 90, seconds: 3 });
  });

  it('answers what it asked when it stops, and leaves no wait with no viewer', async () => {
    const { session, live } = setup();
    await live();
    const watching = session.watch(1_000, false);
    await session.stop('done');
    await expect(watching).resolves.toEqual({ why: 'its window went' });
    await expect(session.watch(1_000, false)).resolves.toEqual({ why: 'its window went' });
    await expect(session.mark()).resolves.toBeNaN();
  });
});
