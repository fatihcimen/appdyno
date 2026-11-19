import { must } from '../src/must.js';
import { MirrorSession, type MirrorSessionOptions, type MirrorStatus } from '../src/index.js';
import { FakeClock, FakeMirror, FakeViewer, flush } from '@appdyno/testing/mirror-fakes.js';

/** A session on a fake device and fake viewers, on a clock a test runs by hand, and all it said of itself. */
export function setup(over: Partial<MirrorSessionOptions> = {}) {
  const clock = new FakeClock();
  const mirror = new FakeMirror();
  const viewers: FakeViewer[] = [];
  const seen: MirrorStatus[] = [];
  const session = new MirrorSession({
    mirror,
    viewer: () => {
      const v = new FakeViewer();
      viewers.push(v);
      return Promise.resolve(v);
    },
    options: { quality: 'auto' },
    title: 'a device',
    clock,
    onChange: (s) => seen.push(s),
    ...over,
  });
  const viewer = () => must(viewers.at(-1), 'a viewer');
  const live = async () => {
    await session.start();
    await flush();
    viewer().say('first', { w: 1080, h: 2400, codec: 'h264' });
  };
  return { clock, mirror, viewers, viewer, seen, session, live };
}
