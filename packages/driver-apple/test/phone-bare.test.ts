import { TIMEOUTS, type InputEvent } from '@appdyno/core';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { describe, expect, it } from 'vitest';
import { IosBarePhone } from '../src/phone-bare.js';
import type { BarePhoneLink } from '../src/phone-stream-port.js';

const UDID = '00001234-0123456789ABCDEF';

/** A phone's link as the bare device sees it: what it was sent, and what it answers. */
function fakeLink(over: Partial<BarePhoneLink> = {}) {
  const sent: InputEvent[] = [];
  let ended: string | undefined;
  const make = (): BarePhoneLink => ({
    screen: { w: 428, h: 926, density: 3 },
    keyboard: 'tr_TR@sw=Turkish-Q;hw=Automatic',
    osVersion: '27.2',
    model: 'iPhone14,3',
    ended: () => ended,
    front: () => Promise.resolve('dev.appdyno.fixture'),
    input: (e) => {
      sent.push(e);
      return Promise.resolve();
    },
    freshInput: () => undefined,
    picture: () => Promise.reject(new Error('no picture in this test')),
    elements: () => Promise.resolve([]),
    typedValue: () => Promise.resolve(undefined),
    close: () => undefined,
    ...over,
  });
  const opened: BarePhoneLink[] = [];
  const phone = new IosBarePhone(UDID, () =>
    Promise.resolve({
      bare: () => {
        // each opening is a connection of its own, which nothing has ended yet
        ended = undefined;
        const link = make();
        opened.push(link);
        return Promise.resolve(link);
      },
    }),
  );
  return { phone, sent, opened, end: (why: string) => (ended = why) };
}

const keysDown = (sent: InputEvent[]) =>
  sent.flatMap((e) => (e.kind === 'key' && e.state === 1 ? [e.usage] : []));

describe('an iPhone driven with nothing installed', () => {
  it("says hello as the phone's own services describe it", async () => {
    const { phone } = fakeLink();
    expect(await phone.open()).toMatchObject({
      agentVersion: 'bare',
      platform: 'ios',
      osVersion: '27.2',
      screen: { w: 428, h: 926, density: 3, rotation: 0 },
    });
    expect(await phone.foreground()).toBe('dev.appdyno.fixture');
    phone.close();
  });

  it('taps as a finger down and up, at its share of the screen', async () => {
    const { phone, sent } = fakeLink();
    await phone.tap({ x: 214, y: 463 }, { settle: false });
    expect(sent).toEqual([
      { kind: 'touch', p: 0, x: 0.5, y: 0.5 },
      { kind: 'touch', p: 2, x: 0.5, y: 0.5 },
    ]);
    phone.close();
  });

  it('types by the keys of the layout the phone names, and refuses another before any key goes', async () => {
    const { phone, sent } = fakeLink();
    await phone.typeText('ıi', { settle: false });
    expect(keysDown(sent)).toEqual([0x0c, 0x34]);
    phone.close();
    const us = fakeLink({ keyboard: 'de_DE@sw=QWERTZ;hw=Automatic' });
    await expect(us.phone.typeText('a', { settle: false })).rejects.toMatchObject({
      code: 'UNSUPPORTED',
    });
    expect(us.sent).toEqual([]);
    us.phone.close();
  });

  it('does not submit a field that reads back other text, and says it did not', async () => {
    const { phone, sent } = fakeLink({ typedValue: () => Promise.resolve('other') });
    const r = await phone.typeText('ab', { settle: false, submit: true });
    expect(r).toMatchObject({ mode: 'keys', verified: false, submitted: false });
    expect(keysDown(sent)).not.toContain(0x28);
    phone.close();
  });

  it('refuses what only the runner does, naming the command that builds it', async () => {
    const { phone, sent } = fakeLink();
    await expect(phone.audit()).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      hint: expect.stringContaining('appdyno ios build') as unknown,
    });
    await expect(phone.setOrientation(1)).rejects.toMatchObject({ code: 'UNSUPPORTED' });
    expect(sent).toEqual([]);
    phone.close();
  });

  it(
    'gives up a read past its own time, as the agent here takes no ping and so says nothing of its work',
    fakeTimed(async () => {
      const { phone } = fakeLink({ picture: () => new Promise<never>(() => undefined) });
      await phone.open();
      const began = Date.now();
      await expect(phone.tree()).rejects.toMatchObject({
        code: 'TIMEOUT',
        message: `tree.get did not answer within ${TIMEOUTS.read} ms`,
      });
      // its time and a second, then the ping refused at once: not the 15 s more a runner that answers it is given
      expect(Date.now() - began).toBeLessThan(TIMEOUTS.read + 2 * 1_000);
      phone.close();
    }),
  );

  it('says the phone is gone once its connection ended, and opens it again for a read asked once more', async () => {
    const { phone, opened, end } = fakeLink();
    await phone.open();
    end('the cable was pulled');
    await expect(phone.tap({ x: 1, y: 1 }, { settle: false })).rejects.toMatchObject({
      code: 'AGENT_UNAVAILABLE',
    });
    expect(opened).toHaveLength(1);
    end('the cable was pulled');
    expect(await phone.foreground()).toBe('dev.appdyno.fixture');
    expect(opened).toHaveLength(2);
    phone.close();
  });
});
