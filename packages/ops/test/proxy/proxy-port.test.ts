import { connect, createServer, type AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { folder, proxyFor } from './proxy-net.js';

const reached = (port: number, host: string) =>
  new Promise<boolean>((r) => {
    const s = connect(port, host, () => {
      s.destroy();
      r(true);
    });
    s.on('error', () => r(false));
  });

describe("the port of appdyno's proxy", () => {
  it('is another one, for this Mac and for the network alike, where either has its first taken', async () => {
    const other = createServer();
    await new Promise<void>((r) => void other.listen(0, '::1', () => r()));
    const taken = (other.address() as AddressInfo).port;
    const p = await proxyFor(folder(), { port: taken, address: '::1' });
    try {
      expect(p.port).not.toBe(taken);
      for (const host of ['127.0.0.1', '::1']) expect(await reached(p.port, host), host).toBe(true);
      expect(await reached(taken, '127.0.0.1')).toBe(false);
    } finally {
      p.close();
      other.close();
    }
  });

  it('is none on an address this Mac does not have, and nothing is left listening', async () => {
    const taken = createServer();
    await new Promise<void>((r) => void taken.listen(0, '127.0.0.1', () => r()));
    const port = (taken.address() as AddressInfo).port;
    await new Promise((r) => taken.close(r));
    await expect(proxyFor(folder(), { port, address: '192.0.2.1' })).rejects.toThrow(
      /^appdyno's proxy cannot listen on 192\.0\.2\.1: /,
    );
    expect(await reached(port, '127.0.0.1')).toBe(false);
  });
});
