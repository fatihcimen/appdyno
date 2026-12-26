# Vitest: test a mobile app in TypeScript

[Türkçe](README.tr.md)

Write an app's device tests the way your team writes its other tests.

An app's tests written as a team writes its other tests, in [Vitest](https://vitest.dev) 5: a fixture opens the device once for a file and lets it go at the end, one file drives the app through [`appdyno/device`](../../reference/library.md#the-device-itself), and another runs `.flow` files through [`runTests`](../../reference/library.md#test-runs). The tests use `expect` on what a read gives, with no matcher library. The simulator smoke of [CI and releases](../../reference/ci.md) runs this folder on each pull request, as a project that installed appdyno has it.

## Run it

The tests drive the app the device suites use, `dev.appdyno.fixture`. For your own app, change `APP`, the words the tests look for and the flow. In a copy of this folder:

```sh
npm install
APPDYNO_DEVICE=<serial> npm test
```

`APPDYNO_DEVICE` names the device by the serial `appdyno devices` lists, as other devices may be attached. What `runTests` writes, its record, its page and what each failure left, goes to `appdyno-artifacts` beside the tests.

## The config

One file at a time: a second file would open the device too, and be refused `DEVICE_CLAIMED`. A file's first test also waits for its fixture, and the first start of a device's agent can take a minute or more on a slow machine, more where the iOS runner is built there, so each test is given three.

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // one device: one file at a time, as a second would find it held
    fileParallelism: false,
    // a file's first test waits for its fixture too, and a device's agent can take minutes to start the first time
    testTimeout: 180_000,
  },
});
```

## The fixture

`device` is set up once for each file that takes it, and let go after its last test, so the agent starts once. On an emulator or a simulator the app's data is cleared first, so each file begins from the app's first start; a phone refuses `clearData`.

```ts
import { openDevice } from 'appdyno/device';
import { test as base } from 'vitest';

/** The app the tests drive. */
export const APP = 'dev.appdyno.fixture';

/** The device they drive it on, by the serial `appdyno devices` lists: named, as others may be attached. */
export function serial() {
  const named = process.env.APPDYNO_DEVICE;
  if (!named) throw new Error('APPDYNO_DEVICE names the device, by a serial appdyno devices lists');
  return named;
}

/**
 * `device`: opened once for a file and let go at its end. On an emulator or a simulator the app's data is cleared
 * first, so that each file begins from the app's first start.
 */
export const test = base.extend('device', { scope: 'file' }, async ({}, { onCleanup }) => {
  const device = await openDevice(serial(), { app: APP });
  onCleanup(() => device.close());
  if (device.virtual) await device.clearData(APP);
  await device.launch(APP);
  return device;
});
```

## Tests through the device

A test takes `device` as an argument. A touch aims first: `aim` waits up to 1.5 s for an element still coming, and gives where to touch and `on`, the read it found it on. `before: form.on` refuses the touch `STALE`, with nothing sent, if another window came in front since that read.

```ts
import { expect } from 'vitest';
import { test } from './fixtures.js';

test('lists its screens on the first', async ({ device }) => {
  const { elements } = await device.screen();
  expect(elements.map((e) => e.label)).toContain('Form');
});

test('sends what was typed into the form', async ({ device }) => {
  const form = await device.aim({ text: 'Form' });
  await device.tap(form.point, { before: form.on });
  const name = await device.aim({ id: 'name_input' });
  await device.typeText('Ada Lovelace', { at: name.point, replace: true });
  const send = await device.aim({ id: 'submit' });
  await device.tap(send.point, { before: send.on });
  const result = await device.aim({ id: 'result' });
  expect(result.element.label).toBe('Sent: Ada Lovelace');
});
```

## Flows through runTests

`runTests` runs the folder as `appdyno test` does and answers with the run's record. A case that did not pass carries `rerun`, the command that runs it alone, which the assertion prints.

```ts
import { join } from 'node:path';
import { runTests } from 'appdyno';
import { expect, test } from 'vitest';
import { serial } from './fixtures.js';

test('the flows pass', async () => {
  const run = await runTests({
    files: [join(import.meta.dirname, 'flows')],
    devices: [serial()],
    artifacts: join(import.meta.dirname, 'appdyno-artifacts'),
  });
  // each that did not pass, with the command that runs it alone
  const failed = run.cases.filter((c) => c.outcome !== 'passed');
  expect(failed.map((c) => `${c.label}: ${c.rerun}`)).toEqual([]);
  expect(run.verdict).toBe('PASS');
});
```

[`flows/form.flow`](flows/form.flow):

```text
# The form again, as a flow: what flows.test.ts runs
app dev.appdyno.fixture

stop
launch
tap text="Form"
type "Grace Hopper" id=name_input replace
tap id=submit
assert id=result check=text equals="Sent: Grace Hopper"
```

## In CI

`node scripts/sim-smoke.mjs` copies this folder into a project of its own, puts in it the package the repository built, laid out as npm installs it, and runs it on its simulator after its cases, with the iOS runner the cases ran, as a released package fetches its own. Its counts are in the smoke's `device-summary.md`, and a test of it that failed or did not run fails the job.
