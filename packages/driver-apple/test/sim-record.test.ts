import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SimRecord } from '../src/sim-record.js';

const UDID = '0A1B2C3D-0000-4000-8000-00000000A0B1';

describe("a simulator's own record", () => {
  it('keeps an entry a name in its data folder, and goes with the last', async () => {
    const devices = mkdtempSync(join(tmpdir(), 'appdyno-sims-'));
    mkdirSync(join(devices, UDID, 'data'), { recursive: true });
    const record = new SimRecord(UDID, devices);
    expect(await record.read()).toEqual({});
    await record.write('dark_mode', '{"was":"light"}');
    await record.write('locale', '{"was":"en-US"}');
    await record.write('../x', '{}');
    expect(await record.read()).toEqual({
      dark_mode: '{"was":"light"}',
      locale: '{"was":"en-US"}',
    });
    await record.write('dark_mode', undefined);
    expect(await record.read()).toEqual({ locale: '{"was":"en-US"}' });
    await record.write('locale', undefined);
    expect(existsSync(join(devices, UDID, 'data/Library/appdyno.conditions'))).toBe(false);
  });

  it('writes nothing for a simulator this Mac has no data folder of', async () => {
    const devices = mkdtempSync(join(tmpdir(), 'appdyno-sims-'));
    const record = new SimRecord(UDID, devices);
    await record.write('dark_mode', '{"was":"light"}');
    expect(existsSync(join(devices, UDID))).toBe(false);
    expect(await record.read()).toEqual({});
  });
});
