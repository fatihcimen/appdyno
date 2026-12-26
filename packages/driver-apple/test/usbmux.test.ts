import { createServer } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assert, describe, expect, it } from 'vitest';
import {
  connectPort,
  frame,
  listDevices,
  lockdownFrame,
  lockdownValue,
  nextLockdownMessage,
  parsePlist,
  plistXml,
} from '../src/usbmux.js';

describe('usbmux', () => {
  it('round-trips a property list', () => {
    const v = {
      MessageType: 'Connect',
      DeviceID: 7,
      PortNumber: 0x1f90,
      Flag: true,
      List: ['a&b', 2, ' '],
      Empty: {},
    };
    expect(parsePlist(plistXml(v))).toEqual(v);
  });

  it('frames with a little-endian header', () => {
    const f = frame({ MessageType: 'ListDevices' }, 3);
    expect(f.readUInt32LE(0)).toBe(f.length);
    expect([f.readUInt32LE(4), f.readUInt32LE(8), f.readUInt32LE(12)]).toEqual([1, 8, 3]);
  });

  it('lists devices and connects to a port in network byte order, USB only', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'appdyno-mux-')), 'mux.sock');
    const seen: Record<string, unknown>[] = [];
    const server = createServer((s) => {
      let buf = Buffer.alloc(0);
      s.on('data', (c) => {
        buf = Buffer.concat([buf, c]);
        const len = buf.readUInt32LE(0);
        if (buf.length < len) return;
        const msg = parsePlist(buf.subarray(16, len).toString()) as Record<string, unknown>;
        seen.push(msg);
        buf = buf.subarray(len);
        if (msg.MessageType === 'ListDevices')
          s.write(
            frame(
              {
                DeviceList: [
                  {
                    DeviceID: 4,
                    Properties: {
                      SerialNumber: '00001234-0123456789ABCDEF',
                      ConnectionType: 'Network',
                    },
                  },
                  {
                    DeviceID: 5,
                    Properties: { SerialNumber: '000012340123456789ABCDEF', ConnectionType: 'USB' },
                  },
                ],
              },
              1,
            ),
          );
        else {
          s.write(frame({ MessageType: 'Result', Number: 0 }, 1));
          s.write('hello');
        }
      });
    });
    await new Promise<void>((r) => server.listen(path, r));
    try {
      expect((await listDevices(path)).map((d) => d.deviceId)).toEqual([4, 5]);
      const { socket, rest } = await connectPort('00001234-0123456789ABCDEF', 8100, path);
      const data = await new Promise<string>((r) => {
        if (rest.length) {
          r(rest.toString());
          return;
        }
        socket.once('data', (d) => r(d.toString()));
        socket.resume();
      });
      socket.destroy();
      expect(data).toBe('hello');
      const connect = seen.find((m) => m.MessageType === 'Connect');
      assert(connect);
      expect(connect.DeviceID).toBe(5); // the USB one, not the Wi-Fi one
      expect(connect.PortNumber).toBe(0xa41f); // 8100 = 0x1fa4, swapped
    } finally {
      server.close();
    }
  });
  it("reads a value lockdown gives with no session, on the phone's own port", async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'appdyno-mux-')), 'mux.sock');
    const asked: unknown[] = [];
    const server = createServer((s) => {
      let buf = Buffer.alloc(0);
      let through = false;
      s.on('data', (c) => {
        buf = Buffer.concat([buf, c]);
        if (through) {
          const next = nextLockdownMessage(buf);
          if (!next) return;
          asked.push(next.message);
          s.write(lockdownFrame({ Key: 'ProductVersion', Value: '27.2' }));
          return;
        }
        const len = buf.readUInt32LE(0);
        if (buf.length < len) return;
        const msg = parsePlist(buf.subarray(16, len).toString()) as Record<string, unknown>;
        buf = buf.subarray(len);
        if (msg.MessageType === 'ListDevices')
          s.write(
            frame(
              {
                DeviceList: [
                  {
                    DeviceID: 7,
                    Properties: { SerialNumber: '000012340123456789ABCDEF', ConnectionType: 'USB' },
                  },
                ],
              },
              1,
            ),
          );
        else {
          asked.push(msg.PortNumber);
          through = true;
          s.write(frame({ MessageType: 'Result', Number: 0 }, 1));
        }
      });
    });
    await new Promise<void>((r) => server.listen(path, r));
    try {
      await expect(
        lockdownValue('00001234-0123456789ABCDEF', 'ProductVersion', path),
      ).resolves.toBe('27.2');
      // 62078 in network byte order
      expect(asked).toEqual([
        ((62_078 & 0xff) << 8) | (62_078 >> 8),
        { Label: 'appdyno', Request: 'GetValue', Key: 'ProductVersion' },
      ]);
    } finally {
      server.close();
    }
  });
});
