import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Each tunnel opened, whether it was closed, and what a phone answers on it. */
const at = vi.hoisted(() => ({
  tunnels: [] as { closed: boolean; end?: () => void }[],
  silent: false,
  on: undefined as string | undefined,
  services: undefined as Error | undefined,
}));

vi.mock('../../usbmux.js', async (original) => ({
  ...(await original<object>()),
  listDevices: () => Promise.resolve([{ connection: 'USB', serial: 'PHONE' }]),
}));
vi.mock('../tunnel.js', async (original) => ({
  ...(await original<object>()),
  openTunnel: () => {
    const tunnel = { closed: false };
    at.tunnels.push(tunnel);
    const stack = { tunnel, close: () => (tunnel.closed = true) };
    return Promise.resolve({ stack, rsdPort: 1 });
  },
}));
vi.mock('../services.js', async (original) => ({
  ...(await original<object>()),
  readServices: () => (at.services ? Promise.reject(at.services) : Promise.resolve({ ports: {} })),
}));
vi.mock('../conditions.js', async (original) => ({
  ...(await original<object>()),
  ConditionInducer: {
    open: ({ tunnel }: { tunnel: (typeof at.tunnels)[number] }) =>
      Promise.resolve({
        list: () =>
          tunnel.closed || at.silent
            ? Promise.reject(new Error('no answer to availableConditionInducers'))
            : Promise.resolve([{ id: 'SlowNetwork', profiles: ['3G'], on: at.on }]),
        onEnded: (listener: () => void) => {
          tunnel.end = () => {
            tunnel.closed = true;
            // the phone ends the condition with its connection
            at.on = undefined;
            listener();
          };
        },
        enable: (_: string, profile: string) => {
          at.on = profile;
          return Promise.resolve();
        },
        disable: () => {
          at.on = undefined;
          return Promise.resolve();
        },
        close: () => undefined,
      }),
  },
}));

const { default: phone } = await import('../index.js');

beforeEach(() => {
  at.tunnels.length = 0;
  at.on = at.services = undefined;
  at.silent = false;
});

describe("the connection that holds a phone's condition", () => {
  it('is opened anew once the phone ended it, as with its cable pulled, and the old one let go', async () => {
    await phone.induce('PHONE', { id: 'SlowNetwork', profile: '3G' });
    expect(await phone.conditions('PHONE')).toMatchObject([{ on: '3G' }]);
    expect(at.tunnels).toHaveLength(1);
    at.tunnels[0]?.end?.();
    expect(await phone.conditions('PHONE')).toMatchObject([{ on: undefined }]);
    expect(at.tunnels.map((t) => t.closed)).toEqual([true, true]);
    // and a condition can be set again
    await phone.induce('PHONE', { id: 'SlowNetwork', profile: '3G' });
    expect(at.on).toBe('3G');
    await phone.induce('PHONE');
  });

  it('is kept while the phone only does not answer, as closing it would end the condition', async () => {
    await phone.induce('PHONE', { id: 'SlowNetwork', profile: '3G' });
    at.silent = true;
    await expect(phone.conditions('PHONE')).rejects.toThrow('no answer');
    at.silent = false;
    expect(await phone.conditions('PHONE')).toMatchObject([{ on: '3G' }]);
    expect(at.tunnels.map((t) => t.closed)).toEqual([false]);
    await phone.induce('PHONE');
  });
});

describe("a phone's live numbers", () => {
  it('leave no tunnel open where its services cannot be read', async () => {
    at.services = new Error('the phone did not answer');
    const said: unknown[] = [];
    const stop = await phone.live('PHONE', 'dev.app', (s) => said.push(s));
    expect(JSON.stringify(said)).toContain('the phone did not answer');
    expect(at.tunnels).toEqual([{ closed: true }]);
    stop();
  });
});
