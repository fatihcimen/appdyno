import { homedir } from 'node:os';
import { must, type DeviceProvider } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext, text } from '@appdyno/ops';
import { expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { linkedClient } from '@appdyno/testing/calls.js';
import { structuredOf } from '../src/server.js';

type Result = { content: { text?: string }[]; structuredContent?: Record<string, unknown> };

it('holds the whole text and the summary, and no words of the text twice', () => {
  expect(
    structuredOf({
      blocks: text('tapped @k3f9 "Add"\nscreen unchanged'),
      data: { done: 'tapped @k3f9 "Add"', changed: false },
    }),
  ).toEqual({
    text: 'tapped @k3f9 "Add"\nscreen unchanged',
    changed: false,
  });
  // a warning the text says is not said again, and one it does not say stays
  expect(
    structuredOf({
      blocks: text('tapped 5,5\nno change seen in 120 ms'),
      data: {
        done: 'tapped 5,5',
        warnings: ['no change seen in 120 ms', 'the report was not written'],
      },
    }),
  ).toEqual({
    text: 'tapped 5,5\nno change seen in 120 ms',
    warnings: ['the report was not written'],
  });
  expect(structuredOf({ blocks: text('saved'), data: { done: 'saved', warnings: [] } })).toEqual({
    text: 'saved',
  });
  // words the text does not hold stay
  expect(structuredOf({ blocks: text('saved'), data: { done: 'exported' } })).toEqual({
    text: 'saved',
    done: 'exported',
  });
});

it('gives steps and a tap their text once, through a client', async () => {
  const device = new FakeDevice();
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  const client = await linkedClient(
    new ServerContext(DEFAULT_POLICY, [provider], { app: 'dev.app' }),
  );
  const call = async (name: string, args: Record<string, unknown> = {}) =>
    (await client.callTool({ name, arguments: args })) as Result;
  const home = must((await call('read_screen')).content[0]?.text, 'the screen');
  const form = must(/(@[a-z0-9-]+) \w+ "Form"/.exec(home)?.[1], 'the ref of Form');
  for (const r of [
    await call('tap_screen', { ref: form, read: 'none' }),
    await call('run_steps', { steps: [{ tool: 'press_key', key: 'back' }], read: 'none' }),
  ]) {
    expect(r.structuredContent?.text).toBe(r.content.map((c) => c.text).join('\n'));
    expect(r.structuredContent).not.toHaveProperty('done');
  }
});

it('says of a failure nobody foresaw what the error said, with no path of a home and no secret', async () => {
  const device = new FakeDevice();
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  const client = await linkedClient(
    new ServerContext({ ...DEFAULT_POLICY, secrets: ['hunter22'] }, [provider], { app: 'dev.app' }),
  );
  device.setClipboard = () =>
    Promise.reject(
      new TypeError(
        `cannot read ${homedir()}/work/app/deep/data.json of hunter22, password=abc123\n    at x (/a/b.js:1:1)`,
      ),
    );
  const r = (await client.callTool({
    name: 'set_device',
    arguments: { name: 'clipboard', value: 'a' },
  })) as Result;
  const said = r.content[0]?.text ?? '';
  expect(said).toMatch(
    /^INTERNAL: set_device failed with an internal error: cannot read \S*…\/deep\/data\.json of •••/,
  );
  for (const kept of ['hunter22', 'abc123', homedir(), 'b.js']) expect(said).not.toContain(kept);
});
