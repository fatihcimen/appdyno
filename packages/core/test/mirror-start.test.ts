import { expect, it } from 'vitest';
import { flush } from '@appdyno/testing/mirror-fakes.js';
import { setup } from './mirror-setup.js';

it('says that it connects while the screen is still being lit, and asks for the stream once it is', async () => {
  const { session, mirror, viewer } = setup();
  let lit: () => void = () => undefined;
  mirror.wake = () => new Promise<void>((r) => (lit = r));
  void session.start();
  await flush();
  // the light of a phone's screen takes up to 2 s: the window is up, and says what goes on
  expect(viewer().of('status').at(-1)).toMatchObject({ state: 'connecting' });
  expect(mirror.checks).toBe(0);
  lit();
  await flush();
  expect(mirror.checks).toBe(1);
});

it('asks for no stream where it was stopped while the screen was being lit', async () => {
  const { session, mirror } = setup();
  let lit: () => void = () => undefined;
  mirror.wake = () => new Promise<void>((r) => (lit = r));
  void session.start();
  await flush();
  await session.stop('done');
  lit();
  await flush();
  expect([mirror.checks, mirror.opens]).toEqual([0, 0]);
});
