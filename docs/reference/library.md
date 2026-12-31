# TypeScript library: drive a device and run flows from code

[Türkçe](library.tr.md)

Call every tool, replay flows and write device tests from TypeScript.

```sh
npm install --save-dev appdyno
```

The types stand alone: nothing else has to be installed, zod included.

| you want to                                              | use                                     |
| -------------------------------------------------------- | --------------------------------------- |
| call the tools an agent calls, and replay a flow         | [`connect`](#connect)                   |
| run a folder of flows, as `appdyno test` does            | [`runTests`](#test-runs)                |
| make flows of a folder of Maestro tests                  | [`importMaestro`](#tests-from-maestro)  |
| see which device of the pool is free                     | [`poolStatus`](#the-pools-state)        |
| read or change what a lean simulator or emulator has off | [`deviceFeatures`](#a-devices-features) |
| read and touch the screen yourself, with no tool between | [`appdyno/device`](library-device.md)   |

## A first program

```ts
import { connect, type Refusal } from 'appdyno';

/** Taps through an app by the words on its screen, replays a flow, and says what each step took. */
export async function drive(flow: string, log: (line: string) => void) {
  const device = connect({ app: 'dev.appdyno.fixture' });
  try {
    await device.tool('launch_app', {});
    const form = await device.tool('tap_screen', { selector: { text: 'Form' } });
    log(form.text);
    const run = await device.replay(flow, {
      onStep: (e) => {
        if (e.phase === 'after') log(`${e.result.step}: ${e.result.ms} ms`);
      },
    });
    await device
      .tool('tap_screen', { selector: { text: 'Not on this screen' } })
      .catch((e: unknown) => {
        const { code, hint } = e as Refusal;
        log(`${code}: ${hint ?? ''}`);
      });
    return run.passed;
  } finally {
    await device.close();
  }
}
```

`tool` takes a tool's name and the arguments it takes from an agent. Both the arguments and the answer are typed from the tool's own schema. [Tools](tools.md) lists them.

An answer has `text`, the words an agent would read, `images`, and `data`, the same as fields.

## connect

Nothing is opened until the first call.

| option         | what it does                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------ |
| `device`       | a serial or a pool name. With none, the only device connected                                                |
| `devices`      | [several devices](#several-devices), each by a short name                                                    |
| `app`          | the app the tools act on when a call names none                                                              |
| `waitMs`       | how long to wait for a device that another process holds                                                     |
| `share`        | `true` drives a device beside the process that holds it, and holds it against none                           |
| `secrets`      | texts no answer shows back                                                                                   |
| `allowDevices` | the devices it may drive, a regular expression                                                               |
| `allowUrls`    | the links `open_link` opens, a regular expression                                                            |
| `allowWrite`   | more folders a tool may write a file in                                                                      |
| `allowBuild`   | needed only with `APPDYNO_ASK=1`: `true` lets a project's build, and an expression in a simulator's app, run |
| `policy`       | [the limits in one object](#the-policy-object)                                                               |
| `signing`      | [what signs an iPhone's runner](#signing-an-iphones-runner)                                                  |

### Which device

`pool:ios`, `pool:android` and `pool` lease a free device of [the pool](flow-runs.md#the-pool). With every one held, the call waits 5 minutes, or `waitMs`, and is then refused `DEVICE_CLAIMED`.

A device named by its serial is not waited for unless you give `waitMs`. `APPDYNO_SHARE=1` does what `share: true` does, for a program that names no `share`.

`browserstack:Google Pixel 9-16.0` names [a phone in the cloud](../guides/cloud-phones.md). It is billed from `manage_app` `install` until `close`, and a program needs no option for it.

### What it may do

| what                                           | with no option                                                 | otherwise refused     |
| ---------------------------------------------- | -------------------------------------------------------------- | --------------------- |
| open a link                                    | any deep link, but on a phone one that places a call           | `POLICY_DENIED`       |
| write a file                                   | in the folder the program runs in, and appdyno's state folder  | `POLICY_DENIED`       |
| `manage_app build_and_run`, a flow's `prepare` | yes, for a project in the folders above                        | `POLICY_DENIED`       |
| `debug_app evaluate`, and `break` with `when`  | yes. In a simulator's app the code runs on this Mac            | nothing               |
| lose data                                      | yes, on a phone too                                            | nothing               |
| touch the system's power controls, or call     | on a simulator and an emulator. No option allows it on a phone | `POLICY_DENIED`       |
| download an Android emulator or system image   | no. A person accepts Google's terms, in the Mac app            | `PERMISSION_REQUIRED` |

The answer says what cannot be undone. A program that must not lose data, build or evaluate runs with `APPDYNO_ASK=1` in its environment. It has no person to ask, so each is then refused `PERMISSION_REQUIRED`, but for what `allowBuild` and `allowUrls` allow: [What `--ask` asks of](approvals.md#be-asked-first).

The folder the program runs in does not count if it is the disk's root or your home folder. `APPDYNO_ALLOW_WRITE` lists more folders, as `PATH` does.

`APPDYNO_SECRETS` and the file `APPDYNO_SECRETS_FILE` names add to `secrets`. They are hidden in text, not in a screenshot or a video.

### The policy object

`policy` holds the same limits in one object, which [`openDevice`](library-device.md#opendevice) takes too:

| field      | what it does on `connect`                                              |
| ---------- | ---------------------------------------------------------------------- |
| `secrets`  | adds to `secrets`                                                      |
| `write`    | adds to `allowWrite`                                                   |
| `urls`     | stands in place of `allowUrls`                                         |
| `apps`     | the only apps the tools launch and stop                                |
| `passcode` | `false` saves no device passcode, and opens no device with a saved one |

### Signing an iPhone's runner

`signing` is for this device alone, so phones with a profile each need no environment for each process. Give one of two:

- `{ profile, keychain, keychainPassword }`: the path of a development provisioning profile, and the keychain that holds its identity if it has one of its own. It stands in place of `APPDYNO_IOS_PROFILE`, `APPDYNO_IOS_KEYCHAIN` and `APPDYNO_IOS_KEYCHAIN_PASSWORD`.
- `{ team }`: a team's 10-character id in Xcode's accounts, in place of `APPDYNO_IOS_TEAM`. Xcode makes the profile, and makes it again when less than a day of it is left.

The password is neither printed nor kept. Read it from where you keep secrets, not from the source.

## A refused call

It throws a `Refusal`, an `Error` with three fields more:

| field        | what it says                                                           |
| ------------ | ---------------------------------------------------------------------- |
| `code`       | one of the `ErrorCode` type: [Refusal codes](answers.md#refusal-codes) |
| `hint`       | what to do about it                                                    |
| `dispatched` | whether its touch had gone out: `true`, `false`, or `'unknown'`        |

After `'unknown'`, read the screen before you try again.

## Stop a call

An `AbortSignal` stops one, down to the device's own wait: `device.tool(name, args, { signal })`. `replay` takes `signal` among its options. The call rejects with the code `CANCELLED`.

| `dispatched` | a call                                                               | a `replay`                     |
| ------------ | -------------------------------------------------------------------- | ------------------------------ |
| `false`      | stopped before it began, or while it waited for the action before it | stopped before its first step  |
| `true`       | never                                                                | a step was done, a setup's too |
| `'unknown'`  | its action had left for the device                                   | a step had begun               |

The types are `CallOptions` and `StopSignal`. They need no library that declares an `AbortSignal`.

## Replay a flow

`device.replay(file, options)` takes:

| option     | what it does                                                 |
| ---------- | ------------------------------------------------------------ |
| `params`   | the values of the flow's parameters                          |
| `from`     | the step to begin at                                         |
| `onStep`   | is called before and after each step                         |
| `evidence` | a folder for a failure's screenshot and tree                 |
| `devices`  | runs the flow on [several devices](#several-devices) at once |
| `signal`   | [stops it](#stop-a-call)                                     |

It answers with:

| field               | what it holds                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------- |
| `passed`            | whether all of it passed, the teardown included                                                               |
| `steps`             | each step done: `n`, `step`, `ms`, `settledMs`, and `skipped` for one of the other platform                   |
| `failure`           | the step that ended it: `n`, `step`, `message`, `code`, `hint` and `phase`                                    |
| `setup`, `teardown` | their steps, where the flow has [them](flow-files.md#setup-and-teardown). `teardown.failed` lists what failed |
| `teardownFailed`    | `true` where the teardown failed. If every step passed, there is no `failure` then                            |
| `cleanup`           | why the mock rules the flow added could not be taken out. `passed` is then `false`                            |

Read `passed`, not `failure`, to know whether it went well. A step's `step` is its line of the file, never a value. `phase` is `setup` or `teardown` where the failure is not the flow's own.

## Several devices

```ts
const device = connect({ devices: { ios: '<udid>', android: 'emulator-5554' } });
await device.tool('tap_screen', { selector: { text: 'Send' }, device: 'android' });
await device.other('android').replay('answer.flow');
const both = await device.replay('login.flow', { devices: ['ios', 'android'] });
```

Each is a serial or a pool name, held at the first call. The first is the default, for a call that names no device. A connected device that is not in the list can be named by its serial, and is held from then on. Any other name is refused `NOT_FOUND`, with the names of those held.

`replay` with `devices` runs the flow on each at the same time. In its answer `devices` has each one's run by name, `passed` is true if all passed, and `failure` is the first one's, led by its device's name.

## Every element of the screen

`read_screen` answers with the folded list an agent reads. For the whole tree, ask with `raw: true`: `data.nodes` then has every element, each a `ScreenNode` with its `type`, words, `rect`, `flags` and the index of its `parent`.

After an action, `device.tool(name, args, { raw: true })` adds the same list to the answer as `nodes`, at no extra read. Only after a call with `read: 'none'` does it cost one.

An element that can be touched has a `ref`, which `tap_screen` takes. There is none on:

- the keyboard and the system's bars
- what is marked not visible, has no size, or is less than half on the screen
- on iOS, what lies under the status bar or under a navigation bar at the top
- rows a list has not placed yet, piled at one point

## Close

`close` puts back what the tools changed on the device, and lets the device go. It answers `{ cleanup }`: a line for each thing it could not put back, also written to stderr. It does not reject for them, so it is safe in a `finally`.

## Test runs

`runTests` runs flow files on devices, and leaves the folder that `appdyno test` leaves: [A run's report](flow-runs.md#what-a-run-leaves).

```ts
import { runTests, type RunRecord } from 'appdyno';

/** Runs a folder of flows, a failed file once more, and says each that did not pass and how to run it alone. */
export async function check(folder: string, artifacts: string, log: (line: string) => void) {
  const run: RunRecord = await runTests({ files: [folder], artifacts, retries: 1 });
  for (const c of run.cases)
    if (c.outcome !== 'passed') log(`${c.outcome} ${c.device} ${c.label}: ${c.rerun}`);
  return run.verdict === 'PASS';
}
```

It answers with a `RunRecord`: the `verdict` and `why`, and for each case its `outcome`, its `attempts` with each failure's step and files, and `rerun`, the command that runs that file alone. A failed run is a record whose `verdict` is `FAIL`. It throws only when it cannot begin, as for a folder with no flow in it.

It takes `files`, `connect`'s options but `device`, and these, which are `appdyno test`'s [flags](cli.md#options-of-appdyno-test): `devices`, `artifacts`, `tags`, `excludeTags`, `params`, `envFile`, `retries`, `failOnFlaky`, `shard` and `timings`. `log` gets each line the command would print.

As the command does, it runs a flow's `prepare` commands and the project's `cleanup`, and clears an app's data for a `fresh clear` or a `clear` step, with nothing asked.

[The Vitest example](../examples/vitest/README.md) runs it beside tests that open the device in a fixture.

### Tests from Maestro

`importMaestro` does what `appdyno run-flow import` does, with no device: [Move from Maestro](../guides/move-from-maestro.md).

```ts
import { importMaestro } from 'appdyno';

/** Writes a folder's Maestro tests as flows, and says each command that has no step. */
export function move(folder: string, to: string, log: (line: string) => void) {
  const { flows, notes } = importMaestro({ file: folder, to });
  for (const n of notes)
    if (n.kind === 'none') log(`${n.file}:${n.line} ${n.command}: ${n.instead ?? n.why}`);
  return flows.length;
}
```

It takes `file`, a `.yaml` file or a folder, and `to`, the folder to write in. With no `to` it writes nothing. `overwrite` replaces what is there, and `secrets` are texts no flow may hold.

It answers with `flows`, each with its `text`, and with `notes`, a line for each command that is not the same. `counts` has how many are the `same`, how many `differs` and how many have `none`. `refused` has the files it could not read. It throws where there is no Maestro flow, and where a file is in the way.

### The pool's state

`poolStatus` answers what `appdyno pool status --json` prints: each device of [the pool](flow-runs.md#the-pool), running or stopped and who holds it, who waits in line, and this Mac's free memory, load and cores.

### A device's features

`deviceFeatures` says what a simulator or an emulator [can go without](virtual-devices.md#single-features-on-or-off) and how each feature stands on it, and `setDeviceFeatures` changes them. Name the device by its id, its serial or its name.

```ts
import { deviceFeatures, setDeviceFeatures } from 'appdyno';

const { features } = await deviceFeatures('iPhone 17 Pro');
const off = features.filter((f) => f.state === 'off').map((f) => f.id);
await setDeviceFeatures('iPhone 17 Pro', { on: ['widgets'], off: ['siri'] });
```

`{ keep: ['widgets'] }` turns off all but those, and `{ undo: true }` turns every one on. `waits` marks a feature that a running device has the other way until its next start.

## What a release may change

Both entries, `appdyno` and `appdyno/device`, follow semantic versioning. What counts is the functions they export, the members of the device, and the fields of the types.

| a minor or a patch release may                                      | only a major release may                              |
| ------------------------------------------------------------------- | ----------------------------------------------------- |
| add a function, a member, an optional option or an optional field   | remove or rename one, or change its type              |
| widen the type of a tool's argument                                 | narrow it, or make an optional argument required      |
| add a field to a tool's `data`                                      | take a field out of it, or change its type            |
| add a value to `role`, `flags`, `why`, `type` or a refusal's `code` | change what a `ref`, a `hash` or a point's units mean |

A minor or a patch release may also move the point `aim` gives, or change the element a selector names, where a touch went to the wrong place. The changelog then says so.

A program that takes each `code` or `role` apart therefore needs a default.

Each build checks both entries against the types 1.3.1 published, kept in `packages/appdyno/published/1.3.1`, and fails on anything a program written for 1.3.1 could not use as it did.

What the entries do not export may change in any release: the drivers, the tree a device sends, the tool layer and the other files under `dist`.
