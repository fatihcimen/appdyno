# The checks: ci.sh, the smokes on GitHub and the device suites

[Türkçe](ci.tr.md)

For whoever changes appdyno: which check to run when, what each step does, and which device suite runs where.

To run your own app's flows in CI, read [Mobile regression tests in GitHub Actions](../guides/flows-ci.md). To publish a version, read [Releasing](release.md).

## What to run

```sh
scripts/ci.sh                                      # no device
scripts/ci.sh --quick                              # before a commit: format, lint, types, the rule tests
scripts/ci.sh --device emulator-5580               # + device suites
scripts/ci.sh --device emulator-5580 --nightly     # + latency history and gate
scripts/ci.sh --ios <simulator id>                 # + iOS simulator
scripts/ci.sh --iphone <UDID>                      # + iPhone (APPDYNO_IOS_PROFILE, _KEYCHAIN, _KEYCHAIN_PASSWORD, APPDYNO_IPHONE_FIXTURE_APP)
scripts/ci.sh --all-on <serial>                    # + every suite that device can take
scripts/ci.sh --release-evidence --all-on <serial>  # + a soak, kept for this version's release
scripts/ci.sh --release-evidence --rerun <suite> --all-on <serial>  # one suite that sweep failed, or its soak, again
```

It exits with:

| code | meaning                                                                                      |
| ---- | -------------------------------------------------------------------------------------------- |
| 0    | every step passed                                                                            |
| 1    | a step failed, or with `--release-evidence` the release's check would refuse the run it kept |
| 2    | a sweep was refused before its first step, with the reason                                   |
| 3    | nothing failed, but a measuring step was postponed, and what never ran is no pass            |

Every check runs in order, past a failure too. Only a sweep of a device stops early, as [below](#what-refuses-a-sweep) and in [Releasing](release.md#the-evidence). Each step's exit code and duration go to `.ci/runs/<stamp>.json`, and its output to `.ci/logs/`.

It needs zsh and `mise`. Where there is no `mise`, as on a CI job that set up its own Node, only `--smoke-android` runs.

It gives Gradle and the suites the Android SDK it finds, `ANDROID_HOME` or Android Studio's. A worktree has no `android/local.properties`, so without an SDK `lint-native` and `agent` fail.

### Before a commit

**Before a commit**, `scripts/ci.sh --quick` checks what fails a change most often, with no `install`, `lint-native`, `unit`, `build` and no device: the format, the lint and the types as the steps of those names check them, then the rule tests, which hold every file to the repository's rules (`structure`, `function-size`, `words`, `mac-words`, `docs`, `platforms`, `host`) and `ci.sh` and its parts to what they do.

It goes with no other option. Its record is kept in `.ci/quick` and never in `.ci/runs`, as a release's sweep takes the last run there that ran the steps before the devices for its commit's gates, and a quick run passed few of them. A plain `scripts/ci.sh` runs them all, and is the run a release's sweep takes.

### On a shared machine

**On a shared machine**: a measuring step (device-perf, ios-perf, latency) has the Mac to itself under appdyno's host gate, as every measure of appdyno's has: it waits while another appdyno process measures or runs flow files unmeasured, its log saying whom for.

When the host stays busy past 5 minutes it measures nothing and is postponed, a `skip` line with its log, and the run exits 3.

A device is never chosen by default: `--device` names it.

## The steps

Without a device:

| step                    | what it runs                                                                  |
| ----------------------- | ----------------------------------------------------------------------------- |
| install                 | `pnpm install --frozen-lockfile`                                              |
| format, lint, typecheck | prettier, oxlint, tsc                                                         |
| lint-native             | the native linters, `scripts/lint-native.sh`                                  |
| unit                    | vitest, with `--maxWorkers=2`                                                 |
| agent                   | Gradle: the agent and its unit tests, the network probe, the two fixture apps |
| build                   | `pnpm build`, which packages the agent if it was built                        |
| runner-core             | the iOS runner's Swift core, `swift test`, where Xcode is                     |
| samples                 | the sample app `appdyno demo` installs, for both platforms, where Xcode is    |
| rules                   | with `--quick`: the rule tests, `QUICK_RULES` in `scripts/ci-lib.sh`          |

On a device:

| step                                          | with                                | what it runs                                                          |
| --------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------- |
| fixture-install, device-functional            | `--device <serial>`                 | the two fixture apps, then the contract and stdio suites              |
| device-perf                                   | `--device <serial>`                 | the measurement accuracy suite, a measuring step                      |
| latency, regression-gate                      | `--nightly`                         | `appdyno bench`, n = 30, and [the gate](#speed-against-the-last-runs) |
| ios-build, ios-functional, ios-perf           | `--ios <simulator id>`              | the runner, the contract and stdio suites, perf accuracy              |
| iphone-build, iphone-functional               | `--iphone <UDID>`                   | the runner for phones and the iPhone suites                           |
| ios-build, fixture-release                    | `--all-on <simulator id>`           | the runner, and a stripped Release fixture with its dSYM              |
| a step for each file                          | `--all-on <serial>`                 | every suite that device can take                                      |
| soak-fixture, soak                            | `--release-evidence` and `--all-on` | the fixture again, then [the soak](#soak), not on a phone             |
| phone-before, phone-as-found                  | the same, on a phone                | [the phone's apps](#a-persons-own-phone) read, then looked for again  |
| fixture-install, smoke-android, smoke-summary | `--smoke-android <serial>` alone    | the Android smoke's suites and its `device-summary.md`                |

- `--quick` and `--smoke-android` run only their own steps.
- `crashes` needs the Release fixture on a simulator. It is in `.ci/fixture-release`, and `APPDYNO_IOS_RELEASE_BUILD` names it to the suites.
- That fixture's process is `FixtureRelease`, a name of its own: macOS keeps some 25 reports a day of one process's crash of one kind, and a day of sweeps uses up the Debug fixture's.

### The native linters

`scripts/lint-native.sh` says each check's time. It compiles and analyzes each Objective-C file by itself, 2 at a time, as every build here runs, and keeps the clean pass of a file in `.ci/cache/lint-native` under the file, every header in `mac/Viewer` and `ios/SimHelper`, the script with its flags, clang's version and the SDK: a file none of them changed for is not compiled again, and a file that said anything is never kept.

Each check's line says how many of its files were so; `rm -rf .ci/cache/lint-native` takes them all again. The window's Swift is one module, so `viewer-swift` checks it as one each time, which takes seconds.

## Which suites run where

No device suite runs by itself: each gates on a variable, and every one a run must take has to be named.

| where                                           | what runs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`, on a push to `main` or a pull request | the steps without a device, the viewer's self test, and the two smokes below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `scripts/ci.sh`, no option                      | the same on this Mac, but the simulator smoke: `node scripts/sim-smoke.mjs` runs that                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--device <serial>`                             | `android`, `mcp-stdio`, then `perf`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `--ios <simulator id>`                          | `ios`, `mcp-stdio`, then `ios-perf`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `--smoke-android <serial>`                      | `android`, `keys` but its Spotlight case, `flows-ci` and `run-report`, in one run                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `--iphone <UDID>`                               | `iphone`, `iphone-mcp`, `iphone-logs`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--all-on <serial>`                             | every file that reads that device's variable, a step each: 80 on Android, 80 on a simulator, 38 on an iPhone                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| only when named, each by its own gate           | `a11y-fix-bench`, `apple-watch`, `certificate`, `hub-clients-dock`, `hub-look`, `hub.builds`, `hub.clients`, `hub.connect`, `hub.connect.sim`, `hub.driving`, `hub.paths`, `hub.pool`, `hub.room`, `hub.shared`, `iphone-connect.lan`, `iphone-pair.lan`, `lock.iphone`, `mirror.pair`, `netpane-look`, `netpane-messages`, `netpane-shared`, `passcode.android`, `passcode.iphone`, `pool`, `react-native`, `readme-pictures`, `settings-app.iphone`, `several-devices`, `soak`, `soak-mcp`, `trace-temp`, `views-pane`: their variables are at the head of each file |

- GitHub runs the simulator smoke: 20 cases of `ios`, `keys`, `views.simulator` and `flows-ci`. On Linux it runs the unit suite and the Android smoke. No other device suite runs there, so their rot is seen only on a Mac.
- `--iphone` needs `APPDYNO_IPHONE_FIXTURE_APP`, and refuses to start without it. `--all-on` installs that app first.
- On iOS 27 name the signing, by `APPDYNO_IOS_TEAM` or `APPDYNO_IOS_PROFILE`. A suite with a state folder of its own does not see a runner that `appdyno ios build` signed, and drives the phone with nothing installed. A release's sweep of an iPhone does not start without one of the two and the fixture.

`--all-on` takes the kind of device from the id it is given, and asks nothing else of it. It runs what can reach a device you own, so give it no other: its suites install, crash and reset the fixture, and some change settings and put them back.

### A person's own phone

With `--release-evidence`, `--all-on` on a phone runs a list of its own, `ON_A_PHONE` in `scripts/device-suites.mjs`: 19 suites on an Android phone, 12 on an iPhone. Each drives the fixture alone. None opens another app, reads the home or the lock screen, the clipboard or a notification, or changes a setting it does not put back, and `phone-evidence.test.ts` reads their text for it.

- It starts only on a phone that is reached and open: no sweep types a passcode.
- Before anything is installed, `scripts/phone-found.mjs` reads which apps the phone has. The list stays in `.ci` on this Mac and is deleted at the end.
- After the last suite it takes off the fixture, the runner and the agent's files, where they were not there before, and looks for each of the person's apps again. One that is gone fails the run, and so does one of ours that stayed.
- An Android phone gets the fixture by `manage_app install`, as some phones ask on their screen before adb installs anything, and say no by themselves.
- No soak runs there: half an hour of faults belongs on an emulator.

### A step that ran nothing

A vitest run that skips every test exits 0, so a step reads what the run reports.

- A suite named by `--device`, `--ios` or `--iphone` that ran nothing is a failure, with exit 3 in its step.
- Under `--all-on` such a file reads `none` and fails nothing, as a sweep takes files with a further gate of their own, and the log names what skipped; a file that ran and failed still fails the run.
- With `--release-evidence`, one the release's check refuses fails the run, as above.

## A sweep of a device

`--all-on` runs a device's suites in three parts, each by name:

1. The ones that measure. Each waits until the Mac's load is under 0.7 a core, for up to 5 minutes. `mac-use` is last of them, as it keeps every core but two busy.
2. The rest. A release's soak comes after them.
3. The ones that shut a device down, boot one or kill one, as a boot loads the Mac for minutes. `hub-switch` is first of them, as it waits for a quiet Mac too.

The run's record keeps each wait for a quiet Mac before a measure or the soak in `waits`, with its seconds and whether the Mac was quiet by then.

`scripts/device-suites.mjs` names both lists, `MEASURING` and `RESTARTING`, and `device-suites.test.ts` holds them to what the suites' own text does.

### What refuses a sweep

Before its first step, with exit 2 and the reason:

- another run of `scripts/ci.sh` or of the device suites is going
- the volume of the home folder has under 20 GB free. A sweep's traces in `~/Library/Caches/appdyno/traces` take GBs
- macOS refuses the clicks the window suites make, as the app that started the sweep has no Accessibility, or `swift` cannot tell
- the simulator is not booted, or adb does not reach the Android device
- the Mac stays over that load for 5 minutes

Before each suite that starts the viewer or the hub, as `device-suites.mjs windows` lists them by their text, the sweep asks again, and on a no it stops at once, with exit 1 and the reason, its run's record kept with `stopped` and nothing written into the evidence: Accessibility taken from the app mid-sweep failed every window suite after it.

## The simulator smoke

The `sim-smoke` job of `ci.yml` runs `node scripts/sim-smoke.mjs` on GitHub's hosted macOS runner, with the Xcode its image selects: on a pull request, on a push to `main` or to a `ci-trial/**` branch, by hand from the Actions tab, and in a release's gate.

The script makes a simulator of its own, the newest iPhone with a plain name on the iOS runtime of that Xcode's SDK, boots it with no window, builds the runner and the fixture, runs its cases and deletes the simulator, whatever happened. Before the cases it waits, 5 minutes at most, for a load under 30 a core: a new simulator's first start holds GitHub's Mac far over that.

The cases are 20, named in the script, from four suites: of `ios.test.ts` the reads, taps, typing, an alert and a settle on a screen that keeps moving, of `keys.test.ts` the arrows, the shortcuts and text typed again into a field that let go of the focus, of `views.simulator.test.ts` SwiftUI, UIKit, a web view and a secure field, and of `flows-ci.test.ts` flows replayed by the built command line.

The long cases, those of one iOS's own words and those that prove the simulator's helpers stay with `scripts/ci.sh --ios` and `--all-on`.

A case that did not run fails it, with exit 3. The summary says how many passed, a test that failed fails the job, and one that did not run fails it with exit 3.

After the cases it runs the library's [Vitest example](../examples/vitest/README.md) on the same simulator, in a project of its own with the package it built laid out as npm installs it: its tests open the device in a fixture and run a flow through `runTests`, by the runner the cases ran.

On a Mac the same command runs it, after `pnpm build`. It measures nothing, as a hosted runner's timings say nothing of a Mac's.

### When the simulator's helpers do not answer

Before the cases the script asks `doctor` once whether the simulator's helpers answer. On GitHub's runner they did not, on 2026-11-16 with Xcode 26.6: it has no HID service for a simulator. A `doctor` that has not ended in 60 s is cut, and the summary says so.

The cases then run by the runner alone, under `APPDYNO_SIM_DIRECT=off`, so that no case waits for a helper, and `APPDYNO_SIM_NO_DIRECT` holds why: a test of `ios.test.ts` that proves the helpers' path skips there and says it, where the runner in the helpers' place would prove nothing of them.

`APPDYNO_SIM_DIRECT=off` set by hand runs the smoke so on a Mac.

### What it leaves

What it leaves is an artifact for each attempt of the job, `sim-smoke-attempt-1` and on, so that a job run again keeps the logs of the attempt before beside its own, each kept 30 days: `report.json`, as vitest wrote it, and `device-summary.md`, which has the device, its OS, the Xcode and the date in the columns of [the tested versions](tools-tested.md#tested-versions), the path the input and the reads took, `runner only` with why where it was that, and each suite's counts and seconds; beside them, for each case that failed, a picture of the simulator's screen and the runner's own xcodebuild log as it failed, named by the case.

The job asks for a token that only reads, publishes nothing and keeps no cache.

On a `ci-trial/**` branch the Linux jobs run beside it, and the Mac's other job does not.

**Android is not in it.** The runner this job takes is an Apple silicon virtual machine, where GitHub offers no nested virtualization, so an Android emulator cannot start on it. The Android smoke runs on GitHub's Linux runner, below, and the other Android suites on a Mac, by `scripts/ci.sh --device` and `--all-on`.

## On Linux

Two jobs of `ci.yml` run on GitHub's Ubuntu 24.04 runner, on each pull request, on `main`, on a `ci-trial/**` branch and in a release's gate.

The runner is named, not left to `ubuntu-latest`, which moved from 24.04 to 26.04 and back while the jobs were tried: on 26.04 three tests fail, by the image's own tools.

What was seen of each, and what is only inferred:

- `runner-shared`, "ends the DTServiceHub a simulator's killed xcodebuild left to launchd": its stand-in, `/bin/sleep` linked under another name, is not alive when first checked. Inferred: 26.04's coreutils, written in Rust, choose what they do by the name they are called by.
- `proxy`, "takes a host whose client refuses its certificate by its host from then on": the refusal is taken for a connection ended after its TLS handshake with no request, not for one that did not accept appdyno's certificate. Inferred: 26.04's curl and OpenSSL end a refused handshake without the alert this reads.
- `proxy`, "says a connection the app ended after its handshake with no request": two such connections are counted where one was made. Inferred: the same cause.

`linux-unit` runs lint, types, the unit suite and the build there, as a person who drives Android from Linux has them.

Lint and types run there alone, on Node 26 and then on Node 22, and on no Mac: they say the same on both, and took 7 of the 28 minutes `main` and a release wait for `check`.

### The Android smoke

The `android-smoke` job boots an Android 14 emulator, API 34 on x86-64, under KVM, with no window, no audio, no snapshot and software rendering.

It builds the agent, the network probe and the fixture, and runs `scripts/ci.sh --smoke-android emulator-5554`: the Android twins of the simulator job, in one run. They are `android.test.ts`, the contract suite, whole; `keys.test.ts`; `flows-ci.test.ts`, flows replayed by the built command line; and `run-report.test.ts`, a run's report with its videos.

A test of the contract suite that skipped itself fails the job, as one that did not run proves nothing of it, and so does a suite of the run that ran nothing: its step exits 3, and `scripts/ci.sh` with it 1.

A release waits on this job, so a fetch that failed, of the SDK's packages or of what Gradle builds with, as a repository's outage on one runner does, is tried once more after 30 s, with a warning that says why; a build that failed is not. Every Gradle build, of this job, of the unit job and of a release, goes through `scripts/gradle.sh`, which does that.

- **The image** is `default`, with none of Google's apps. On a runner the Google image's search app died of SIGILL in the background and took the system with it, and no suite of the smoke needs one of Google's apps. The one case left out is the Spotlight of `keys.test.ts`, which opens Google's search app; it runs on a Mac, by `--all-on` on an image that has it.
- **What the emulator needs** on Linux: KVM, PulseAudio's library `libpulse0`, which its QEMU is linked to whatever `-no-audio` says, and one AVD folder for `avdmanager` and the emulator alike, `ANDROID_AVD_HOME`. `appdyno doctor` says each.
- **What it keeps:** nothing. The job asks for a token that only reads, publishes nothing and keeps no cache, as the simulator job keeps none. On its trials the SDK's packages, the emulator and its image among them, came in 28 and 33 s, Gradle started and found what it builds with in about 33 s, and the emulator booted in 26 to 41 s: a cache of the same bytes would not better that. A whole run took 14 to 16 minutes.
- **What it leaves** is the run's `android-smoke` artifact, kept 30 days: `device-summary.md` in `smoke-android/`, beside it, for each case that failed, a picture of the emulator's screen as it failed, named by the case, the vitest report and `scripts/ci.sh`'s logs, the emulator's log and its logcat. The summary has the emulator's model, its Android, `none` for Xcode and the date in the columns of [the tested versions](tools-tested.md#tested-versions), then the commit, the host and the emulator's version, and each suite's counts and seconds.
- **By hand**, from the Actions tab with `real_app` ticked, it then installs Wikipedia's own app as Wikimedia releases it, held to its sha256, and runs `device-tests/real-apps/wikipedia.flow` on it. No push and no release runs it.

`android-smoke` runs on each pull request, and is not a required check there until it has passed 20 runs in a row on `main`, as the simulator job began. A release needs it from the first: see [Release](release.md).

## A pull request's Macs

GitHub gives this repository five Macs at once, and one run of `ci.yml` takes five. So all pull requests together take one at a time: their Mac jobs wait in one concurrency group, `ci-pull-request-mac`, with `queue: max`, as by default a group keeps one waiting job and cancels the rest.

None runs before Linux has passed: `linux-first`, a small job on Linux, ends as `linux-unit` does, and where that failed each Mac job fails too, on a Linux runner. It is not left out, as a required check that was left out reads as passed.

`main`, a tag, a trial branch and a run by hand wait for none of this.

A newer push to a pull request or a trial branch ends the run before it; no other run is ended by a newer one, as a release takes the result of `main`'s.

Dependabot opens its updates on Sundays at 02:00 UTC and brings none up to date by itself: comment `@dependabot rebase` on one before it is merged.

## The window's suites

`device-tests/mirror.simulator.test.ts` and `mirror.android.test.ts`, with the same variables, are headless.

- `APPDYNO_MIRROR_WINDOW=1` adds the one real window, closed right after.
- `APPDYNO_MIRROR_ROTATE=1` turns the simulator under its stream, which takes the runner.
- `APPDYNO_MIRROR_RESTART=1` shuts the named simulator down under its window and boots it, and `APPDYNO_MIRROR_RESTART_AVD=<avd>` kills the named emulator under its stream and boots that AVD by `manage_simulator`'s path: each costs a whole boot of a device you own.

A person is needed for these, and no suite does them: unplug a phone during a stream; unlock a phone with a passcode; an Android phone locked behind a PIN, where `DEVICE_LOCKED` was proved on an emulator only, as no suite sets a PIN on a person's phone; sleep and wake the Mac; a `ask_person` with no window, which sounds and sends a notification; a `ask_person` on a window, with its sound; on an iPhone, the camera or a call during a stream, Device Hub holding a stream, and a passcode-locked phone; typing into a window a person has clicked, as a test's window never holds the keyboard.

`device-tests/mirror.iphone.test.ts` (`APPDYNO_IPHONE_UDID`) runs from what is built, as the stream's thread cannot start
from sources: `pnpm build` first. It reads the screen before each touch. `APPDYNO_MIRROR_WIFI=1` runs it by the network, to a phone paired for Wi-Fi whose address is `APPDYNO_IPHONE_ADDRESS`.

## Soak

`device-tests/soak.test.ts` holds one session on one device for half an hour, through the library as a program drives it.

Each cycle takes the fixture's screens in an order its seed shuffles: the screen and its raw tree, a form typed into and sent, a list's taps and `swipe_screen` with `until`, a dialog answered, a turn to landscape and back, the web view read and a script run in it, on iOS the copies under a moving banner, a crash, which the tap or the next read must report and `launch_app` must undo, and the device's agent ended under the session by the pid appdyno's state file keeps: the iOS runner's xcodebuild, or the agent on an Android device.

It touches no other process and no other device. Each call's tool, code and time is kept, and each recovery counted: the agents started, each that took another's place, the launches after a crash and after a failure.

On Android a crash the tap reported is undone by the system, which starts the app again with its task, so the next read and `launch_app` find it in front.

On a simulator the crash is put in once a run, in its first cycle: macOS keeps some 25 reports a day of one process's crash of one kind, and a crash each cycle used them up, so that another suite's crash that day got no report.

On 2026-11-15, with a crash each cycle on both, it ran 30 minutes on each, seed 20261115: an iPhone 17 simulator on iOS 26.5, 1312 calls of which none failed, 41 runners ended and 41 crashes each recovered; a Pixel 8 emulator on Android 15, 2900 calls of which none failed, 100 agents ended and 100 crashes each recovered.

`APPDYNO_SOAK_DEVICE` names a simulator, an emulator or an Android phone with the fixture on it, built as the device suites build it: an iOS build made with `CODE_SIGNING_ALLOWED=NO` has its web view listed under another name, where `inspect_app` finds none. `APPDYNO_SOAK_MINUTES` sets the length (30), `APPDYNO_SOAK_SEED` replays an order, `APPDYNO_SOAK_OUT` is where the report goes (else a temporary folder), and `APPDYNO_SOAK_MIN_RATE` is the share of calls that must succeed (99).

```sh
APPDYNO_SOAK_DEVICE=<id> APPDYNO_SOAK_MINUTES=60 pnpm test:device device-tests/soak.test.ts
```

`soak.json` holds every call, and `soak.md` what to read first: the success rate, p50 and p95 of each tool, each fault put in and whether it was reported, the recoveries, each call slower than 3 times its tool's median, the failures, the host process's memory at the start and the end, and its budgets. The warm-up and the faults put in stay out of the rate and the times. It fails under that rate, on a fault that was not reported as it should be, past a budget, or on anything left behind.

### What a long run is held to

At each cycle's end the soak reads the host process's resident size and heap in use, the processes it started, and the device agent's memory: an Android agent's PSS from `/proc/<pid>/smaps_rollup`, as the agent is a class `app_process` runs and no package `dumpsys meminfo` names, and a simulator runner's resident size on this Mac.

After 3 cycles of warm-up, the last third of the run is held against the first: memory by the median of each third; the p50 of each call in its place in its scenario, as `list: tap_screen #2`, as a tool's two taps of a round are two measures whose median together moves between them with neither any slower; its p95 where every call of it comes after the same scenario and a third holds 30 of them, as the MCP run's; and, of the places whose p95 is not judged, the stalls of each tool and of every tool together, a call over twice the median of its place's calls before the last third after the same scenario, or of all of them where fewer than 3 came after it, and 100 ms past it, as a read 115 ms after one scenario and 18 after the rest counted as stalls where the shuffle dealt that one before it more in the last third.

A place's p50 holds each call of the last third against the median of the first third's calls after the same scenario, as what that scenario leaves sets it: on 2026-12-03 on the simulator `list: tap_screen` took 770 to 860 ms after one scenario and 1570 to 1720 after another, the same from the run's start to its end, and the mix the shuffle dealt each third moved its median from 1214 to 1618 ms.

A place's third holds 14 calls of a 30 minute soak on the simulator and 31 on the emulator, of a mix of what came before that the shuffle deals each third, so a read slow one time in six was that third's p95, and two places' p95 failed 23 and 13 of 300 orders of an emulator's soak with nothing slower: the soak counts stalls instead, which fail at over 3 more in the last third than in the first and over twice the root of both together, as every tool's came 6 fewer to 6 more over 1000 orders, that read's among them.

Over 300 orders of that run's cycles the judge before this one failed 145 and this one 8, over 300 of the MCP run's neither, and over 300 of each of three earlier soaks this one 11 to 19; a run 30 % slower at its end in one place alone, or in every call, failed it 48 to 50 times of 50, and so did 6 calls of one place 2.5 times as slow; 10 calls 5 times as slow anywhere failed it 42 times.

A measure fails past both a share and a floor, `BUDGETS` in `device-tests/soak-report.ts`: resident size 25 % and 80 MB, heap in use 50 % and 25 MB, the agent 20 % and 15 MB, a call's p50 25 % and 50 ms, its p95 50 % and 100 ms, stalls 3 more, and no process more at the end than at the start.

A call with under 30 samples is not judged, nor its p95 with under 30 calls a third or after more than one scenario, and a run under 20 minutes passes with its memory not judged.

Once the session is closed and its agent stopped, what is on this Mac and the device is held against what was there before it: a process the host started, a runner or its xcodebuild, a service hub launchd holds, a port the host listens on, an `adb forward`, an agent on the device. Each one more fails the run.

The soak ends its agent every cycle, so the agent it reads is always a new one: what an agent keeps over a long life shows in the MCP run.

### One MCP server for a long run

`device-tests/soak-mcp.test.ts` starts the built server over stdio as a client does, by the code `scripts/speed.mjs` times it with, and for 20 minutes makes one round after another on the fixture with no fault put in: the screen read, the form opened and typed into, a screenshot, back, the list opened and swiped, back.

One server and one agent live the whole run. Each round's end reads the server's resident size, the processes it started and the agent's memory, and the run is held to the same budgets and to nothing left behind; `soak-mcp.json` and `soak-mcp.md` go where the soak's go.

It runs where `APPDYNO_SOAK_DEVICE` is set, for `APPDYNO_SOAK_MCP_MINUTES` (20; 0 skips it), on what `pnpm build` built.

```sh
APPDYNO_SOAK_DEVICE=<id> pnpm test:device device-tests/soak-mcp.test.ts
```

On 2026-12-02, first third against last, on an iPhone 17 Pro simulator on iOS 27.2 and a Pixel 6 emulator on API 37.

- The soak, 30 minutes of 1.5.0: on the simulator 1382 calls, the host 256 to 260 MB resident and 95 to 95 MB of heap, each new runner 341 MB; on the emulator 2784 calls, the host 242 to 248 MB and 86 to 92 MB of heap, each new agent 48 MB; 1.4.2 moved as little in 20 minutes on each, and nothing was left behind by either.
- One MCP server, 20 minutes of 1.5.0: on the simulator 1264 calls, the server 212 to 215 MB, the runner 345.6 MB throughout; on the emulator 2097 calls, the server 150 to 196 MB, the agent 55.2 to 55.5 MB.

The server's step on the emulator is 1.4.2's too, 149 to 190 MB, and is no heap kept: three heap snapshots of it, near rounds 30, 220 and 380 of a 34 minute run, held 40.0, 39.4 and 39.5 MB, while its resident size rose and fell between 276 and 331 MB after the first snapshot.

No call in its place moved its p50 by over 11 % or its p95 by over 25 %, but the soak's read of whichever screen the shuffle left, 43 to 74 ms.

What the run found is in the changelog: 1.4.2's runner went from 374 to 1476 MB in 10 minutes of the MCP run on the simulator, which fails its budget.

### A night's soak

`scripts/ci.sh --soak <serial>` runs the soak and the MCP server's run alone, on a simulator or an Android device, as a night is for: after the steps before the devices, unless a run of the same content passed them, and with no suite of the sweep. It opens no window and clicks nothing, so `launchd` may start it.

It is refused as a sweep is, on a tree with a change not committed, with an `APPDYNO_` variable of the caller's, on a nearly full disk, beside another run or on a busy host.

It keeps what it made in `~/.appdyno-ci/soaks`, one file a soak, where a release's sweep in any checkout of this Mac finds it: the device, the commit, whether the tree was as committed, and the soak's and the server's numbers.

A sweep that soaks for itself keeps its own there too, as it ends and not with the sweep, and so does `--rerun soak`: a sweep made again of the same product soaks no second time.

A release's sweep then takes the last soak kept in place of its own, some 50 minutes a device, if it has all of this:

- the same model and OS
- the same [product](release.md#what-makes-the-devices-run-again), from a tree as committed
- half an hour and 20 minutes, at the rates a release is held to
- less than 2 days since it began, 24 hours of them left for the sweep and the tag

The last one counts and not the last green one: a soak that failed, or was cut short, is not looked past for the one before it, and one that was killed is there from its beginning, with no soak.

Where that soak lacks anything, the sweep soaks for itself.

The evidence names its commit, time and numbers under `night`, and the tag's check asks all of it again, on this Mac also whether a later soak was red; what it refuses, one `--rerun soak` mends.

A version raised is another product, as what ships names its version: raise it, and commit it, before the night whose soak the release is to take.

## The Mac app used as a person uses it

`device-tests/mac-use.test.ts`, on the simulator `APPDYNO_IOS_UDID` names, opens a device's own window, scrolls it and closes it, then the hub on the same simulator: Settings scrolled and tapped, the fixture's form typed into and its list scrolled, every pane shown, a Network pane of 3,000 requests opened from a HAR, the Logs and AI Client's Steps panes left to fill, dark mode set and put back, another device chosen and this one again, and the hub left at rest on the home screen and quit.

All the while every core but two is kept busy by loops the test starts, which end with it, as on a Mac that builds an app while it is watched.

It fails on a pass of the main thread over 100 ms, by its length with the windows on the screen and by its CPU time behind, where a window runs at priority 31 and waits for a core; on the simulator chosen again taking 250 ms or more to its first picture, from a place and right after another device; on the viewer over 2 % of a core at rest, or the hub with every process it started over 10 %; and on any process a closed window or a quit hub leaves, but the simulator's runner, which a session leaves on purpose and which ends with its simulator by the watch started beside it.

1.4.2 fails it in each of three runs on the screen with eight of ten cores busy: its window held the main thread 86 to 181 ms as it opened, its Network pane 76 to 123 ms for those requests, and the simulator chosen again took 428 to 456 ms from a place and 842 to 925 ms right after another device.

`APPDYNO_MAC_USE_OTHER` names the other device, an emulator or a simulator, else AI Clients is chosen in its place.

`APPDYNO_MAC_USE_LOAD` sets the busy loops (the cores less two), `APPDYNO_MAC_USE_SHOW=1` puts the windows on the screen, only after ten minutes with no input on this Mac, and stops at once on a person's; `APPDYNO_MAC_USE_SAMPLE` names a folder for each step's stacks by `sample`, `APPDYNO_MAC_USE_OUT` a file for every number as JSON, and `APPDYNO_MAC_USE_LOG` one for the hub's lines.

`APPDYNO_MAC_USE_MINUTES` adds a soak: after the rest, rounds of Settings, the panes read most, another device and back and the home screen for so many minutes, each held to the same passes, and each process's memory in the last round to a tenth over the second's.

## Speed against the last runs

**Regression gate** (`scripts/ci-gate.mjs`): every operation's p50 against the median p50 of the last five passing runs in `.ci/history.jsonl`; slower by more than 20 % and 10 ms, or any failed operation, fails the run.

Every run is appended to the history with its commit, its environment (host and device load, GPU mode) and its numbers; a failing run is kept but never becomes a baseline.
