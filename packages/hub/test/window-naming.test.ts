import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type DeviceProvider } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import {
  addSteps,
  DEFAULT_POLICY,
  loadRecording,
  ServerContext,
  startRecording,
  stepOf,
} from '@appdyno/ops';
import { describe, expect, it } from 'vitest';
import { windowNaming } from '../src/window-naming.js';
import { nextSerial, serialsFrom } from './window-setup.js';

serialsFrom(7400);

function setup() {
  const device = new FakeDevice(nextSerial());
  const told: Record<string, unknown>[] = [];
  const provider: DeviceProvider = {
    list: () => Promise.resolve([]),
    handles: () => true,
    open: () => device,
  };
  const ctx = new ServerContext(DEFAULT_POLICY, [provider], { device: device.serial });
  let turns = 0;
  const naming = windowNaming(
    ctx,
    device,
    () => ({ tell: (m) => void told.push(m) }),
    (work) => {
      turns++;
      return work();
    },
  );
  const name = async (step: number, as: string, file?: string) => {
    const taken = naming.onWindow({
      op: 'control',
      name: 'nameStep',
      step,
      as,
      ...(file && { file }),
    });
    await new Promise((done) => setTimeout(done, 10));
    return taken;
  };
  const notes = () => told.filter((m) => m.op === 'note').map((m) => String(m.text));
  const flow = () => told.filter((m) => m.op === 'flow').at(-1);
  return { ctx, device, name, notes, flow, turns: () => turns };
}

/** A project of its own, with a folder's shared setup that names a step. */
function project() {
  const root = mkdtempSync(join(tmpdir(), 'naming-'));
  mkdirSync(join(root, '.git'));
  mkdirSync(join(root, 'flows'));
  writeFileSync(join(root, 'flows', '_setup.flow'), 'tap id=go as=sign.in\n');
  const file = join(root, 'flows', 'pay.flow');
  writeFileSync(file, 'app dev.app\n\nlaunch\ntap id=pay\ntap id=send\n');
  return file;
}

describe('a step named in the Flow pane', () => {
  it('writes as= on its line of the file the pane shows, and the pane is told the file as it is now', async () => {
    const t = setup();
    const file = project();
    expect(await t.name(2, ' checkout.pay ', file)).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe(
      'app dev.app\n\nlaunch\ntap id=pay as=checkout.pay\ntap id=send\n',
    );
    expect(t.flow()).toMatchObject({
      on: false,
      file,
      lines: ['launch', 'tap id=pay as=checkout.pay', 'tap id=send'],
    });
    expect(t.notes()).toEqual([]);
  });

  it('refuses a name taken in the whole flow, its setup counted, or one that is no name, and writes nothing', async () => {
    const t = setup();
    const file = project();
    await t.name(2, 'checkout.pay', file);
    const was = readFileSync(file, 'utf8');
    await t.name(3, 'checkout.pay', file);
    await t.name(3, 'sign.in', file);
    await t.name(3, 'Send It', file);
    expect(readFileSync(file, 'utf8')).toBe(was);
    expect(t.notes()).toEqual([
      expect.stringMatching(/^as=checkout\.pay names two steps, .*pay\.flow:4 and .*pay\.flow:5/),
      expect.stringMatching(/^as=sign\.in names two steps, .*_setup\.flow:1 and .*pay\.flow:5/),
      'line 5: as= is one name of lowercase words joined by dots, the first starting with a letter: as=checkout.submit, not as=Send It',
    ]);
  });

  it('takes a name off with an empty one, and never writes a file that is no flow', async () => {
    const t = setup();
    const file = project();
    await t.name(2, 'checkout.pay', file);
    await t.name(2, '', file);
    expect(readFileSync(file, 'utf8')).toContain('\ntap id=pay\n');
    const other = join(tmpdir(), 'notes.txt');
    writeFileSync(other, 'launch\ntap id=a\n');
    await t.name(2, 'a', other);
    expect(readFileSync(other, 'utf8')).toBe('launch\ntap id=a\n');
    expect(t.notes()).toEqual([expect.stringContaining("a flow's file ends in .flow")]);
  });

  it('names a step of the recording under way, in turn with what it writes', async () => {
    const t = setup();
    startRecording(t.ctx, t.device.serial, 'dev.app', undefined);
    const r = loadRecording(t.ctx, t.device.serial);
    if (!r) throw new Error('no recording');
    addSteps(r, [
      stepOf('launch', {}),
      stepOf('tap', { selector: { id: 'pay' } }),
      stepOf('tap', { selector: { id: 'send' } }),
    ]);
    await t.name(3, 'checkout.send');
    expect(t.turns()).toBe(1);
    expect(loadRecording(t.ctx, t.device.serial)?.state.steps[2]?.id).toBe('checkout.send');
    expect(t.flow()).toMatchObject({
      on: true,
      lines: ['launch', 'tap id=pay', 'tap id=send as=checkout.send'],
    });
    await t.name(2, 'checkout.send');
    expect(t.notes()).toEqual([expect.stringMatching(/^as=checkout\.send names two steps/)]);
    await t.name(9, 'late');
    expect(t.notes().at(-1)).toBe('That step is no longer in the recording');
  });
});
