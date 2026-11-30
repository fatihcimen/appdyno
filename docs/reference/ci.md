# CI and releases

[Türkçe](ci.tr.md)

`scripts/ci.sh` runs every check in order and does not stop at the first failure: each step's exit code and duration go to
`.ci/runs/<stamp>.json`, its output to `.ci/logs/`. The script exits 1 when any step failed, and 3 when none did and a
measuring step was postponed, as what never ran is no pass. It needs zsh, and `mise`: each step runs under `mise exec`, but where there is no `mise`, as on a CI job that set up its own Node, `--smoke-android` runs its suites on that Node.

| step                                                | what                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| install, format, lint, lint-native, typecheck, unit | `pnpm install --frozen-lockfile`, prettier, eslint, the native linters (`scripts/lint-native.sh`), tsc, vitest (`--maxWorkers=2`)                                                                                                                                                                                                                                                                                                        |
| agent                                               | Gradle: the agent's unit tests, the agent, the network probe, the fixture app, its release build, its bundle and its test APK, and the push fixture                                                                                                                                                                                                                                                                                      |
| build                                               | `pnpm build` (packages the agent when it was built)                                                                                                                                                                                                                                                                                                                                                                                      |
| fixture-install, device-functional                  | with `--device <serial>`: the fixture app and the push fixture, then the contract, smoke and stdio suites                                                                                                                                                                                                                                                                                                                                |
| device-perf                                         | the measurement accuracy suite (a measuring step)                                                                                                                                                                                                                                                                                                                                                                                        |
| latency, regression-gate                            | with `--nightly`: the latency suite (`appdyno bench`, n = 30) and the gate                                                                                                                                                                                                                                                                                                                                                               |
| runner-core                                         | the iOS runner's Swift core (`swift test`), where Xcode is                                                                                                                                                                                                                                                                                                                                                                               |
| ios-build, ios-functional, ios-perf                 | with `--ios <simulator id>`: the runner, the contract and stdio suites, perf accuracy                                                                                                                                                                                                                                                                                                                                                    |
| iphone-build, iphone-functional                     | with `--iphone <UDID>`: the runner for phones, the iPhone suites (signing variables)                                                                                                                                                                                                                                                                                                                                                     |
| ios-build, fixture-release                          | with `--all-on <simulator id>`, before its suites: the runner, then the stripped Release fixture with its dSYM in `.ci/fixture-release`, named to the suites by `APPDYNO_IOS_RELEASE_BUILD`, which `crashes` needs on a simulator. Its process is `FixtureRelease`: macOS keeps some 25 reports a day of one process's crash of one kind, which the Debug fixture's crashes in a day of sweeps use up. A build that fails fails the step |
| a step for each file                                | with `--all-on <serial>`: every suite that device can take                                                                                                                                                                                                                                                                                                                                                                               |
| soak-fixture, soak                                  | with `--release-evidence` and `--all-on`: the fixture again, then 30 minutes of soak on that device, not on an iPhone                                                                                                                                                                                                                                                                                                                    |
| fixture-install, smoke-android, smoke-summary       | with `--smoke-android <serial>` alone, none of the steps above: the fixture, the Android smoke's suites, its `device-summary.md`                                                                                                                                                                                                                                                                                                         |

**Which suites run where.** No device suite runs by itself: each gates on a variable, and every one a run must take has to be named.

| where                                                          | what runs                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.github/workflows/ci.yml`, a push to `main` or a pull request | lint, types, unit tests, the agent's unit tests and build, the runner's core, and the simulator smoke: 22 cases of `ios`, `keys`, `views.simulator`, `flows-ci`; on Linux the unit suite and the Android smoke: `android` whole, `keys`, `flows-ci`, `run-report`. No other device suite, so their rot is seen only below                                                                                                                                     |
| `scripts/ci.sh`, no option                                     | the same, on this Mac, but the simulator smoke, which `node scripts/sim-smoke.mjs` runs                                                                                                                                                                                                                                                                                                                                                                       |
| `--device <serial>`                                            | `android`, `smoke`, `mcp-stdio`, then `perf`                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--ios <simulator id>`                                         | `ios`, `mcp-stdio`, then `ios-perf`                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `--smoke-android <serial>`                                     | `android`, `keys` but its Spotlight case, `flows-ci` and `run-report`, in one run, then `device-summary.md` in `.ci/smoke-android`; with none of the steps above                                                                                                                                                                                                                                                                                              |
| `--iphone <UDID>`                                              | `iphone`, `iphone-mcp`, `iphone-logs`. Needs `APPDYNO_IPHONE_FIXTURE_APP` and refuses to start without it: with no fixture its measures would skip and the step read ok. On iOS 27 the runner must be at hand, by a signing variable or one `appdyno ios build`: with none, the phone is driven with nothing installed                                                                                                                                        |
| `--all-on <serial>`                                            | every file that reads that device's variable, one step each, so that nobody has to remember them: 75 on Android, 67 on a simulator, 35 on an iPhone, which gets `APPDYNO_IPHONE_FIXTURE_APP` installed first                                                                                                                                                                                                                                                  |
| only when named, each by its own gate                          | `a11y-fix-bench`, `apple-watch`, `certificate`, `hub-clients-dock`, `hub-look`, `hub.clients`, `hub.connect`, `hub.connect.sim`, `hub.driving`, `hub.paths`, `hub.pool`, `hub.room`, `hub.shared`, `iphone-pair.lan`, `mirror.pair`, `netpane-look`, `netpane-messages`, `netpane-shared`, `passcode.android`, `passcode.iphone`, `pool`, `react-native`, `several-devices`, `soak`, `trace-temp`, `views-pane`: their variables are at the head of each file |

`--all-on` takes the kind of device from the id it is given, and asks nothing else of it. It runs what can reach a device you own, so give it no other: its suites install, crash and reset the fixture, and some change settings and put them back.

A sweep runs its suites in three parts, each by name. First the ones that measure, each once the Mac's load is under 0.7 a core, waited for up to 5 minutes: a measure read in the load a boot or the suites before it left failed a whole sweep. Last the ones that shut a device down, boot one or kill one. `scripts/device-suites.mjs` names both lists, `MEASURING` and `RESTARTING`, and `device-suites.test.ts` holds them to what the suites' own text does. Before its first step a sweep is refused, with exit 2 and the reason, where another run of `scripts/ci.sh` or of the device suites is going, where the volume of the home folder has under 20 GB free, as a sweep's traces in `~/Library/Caches/appdyno/traces` take GBs, where the simulator is not booted or adb does not reach the Android device, and where the host stays over that load for 5 minutes.

A vitest run that skips every test exits 0, so a step reads what the run reports. A suite named by `--device`, `--ios` or `--iphone` that ran nothing is a failure, with exit 3 in its step. Under `--all-on` such a file reads `none` and fails nothing, as a sweep takes files with a further gate of their own, and the log names what skipped; a file that ran and failed still fails the run.

**The simulator smoke.** The `sim-smoke` job of `ci.yml` runs `node scripts/sim-smoke.mjs` on GitHub's hosted macOS runner, with the Xcode its image selects: on a pull request, on a push to `main` or to a `ci-trial/**` branch, by hand from the Actions tab, and in a release's gate. The script makes a simulator of its own, the newest iPhone with a plain name on the iOS runtime of that Xcode's SDK, boots it with no window, builds the runner and the fixture, runs its cases and deletes the simulator, whatever happened. The cases are 22, named in the script, from four suites: of `ios.test.ts` the reads, taps, typing, an alert and a settle on a screen that keeps moving, of `keys.test.ts` the arrows, the shortcuts and text typed again into a field that let go of the focus, of `views.simulator.test.ts` SwiftUI, UIKit, a web view and a secure field, and of `flows-ci.test.ts` flows replayed by the built command line. The long cases, those of one iOS's own words and those that prove the simulator's helpers stay with `scripts/ci.sh --ios` and `--all-on`. A case that did not run fails it, with exit 3. After the cases it runs the library's [Vitest example](../examples/vitest/README.md) on the same simulator, in a project of its own with the package it built laid out as npm installs it: its tests open the device in a fixture and run a flow through `runTests`, by the runner the cases ran. The summary says how many passed, a test that failed fails the job, and one that did not run fails it with exit 3.

Before the cases the script asks `doctor` once whether the simulator's helpers answer. On GitHub's runner they did not, on 2026-11-16 with Xcode 26.6: it has no HID service for a simulator. A `doctor` that has not ended in 60 s is cut, and the summary says so. The cases then run by the runner alone, under `APPDYNO_SIM_DIRECT=off`, so that no case waits for a helper, and `APPDYNO_SIM_NO_DIRECT` holds why: a test of `ios.test.ts` that proves the helpers' path skips there and says it, where the runner in the helpers' place would prove nothing of them. `APPDYNO_SIM_DIRECT=off` set by hand runs the smoke so on a Mac. It measures nothing, as a hosted runner's timings say nothing of a Mac's. What it leaves is an artifact for each attempt of the job, `sim-smoke-attempt-1` and on, so that a job run again keeps the logs of the attempt before beside its own, each kept 30 days: `report.json`, as vitest wrote it, and `device-summary.md`, which has the device, its OS, the Xcode and the date in the columns of [the tested versions](tools-tested.md#tested-versions), the path the input and the reads took, `runner only` with why where it was that, and each suite's counts and seconds; beside them, for each case that failed, a picture of the simulator's screen and the runner's own xcodebuild log as it failed, named by the case. The job asks for a token that only reads, publishes nothing and keeps no cache. On a `ci-trial/**` branch the Linux jobs run beside it, and the Mac's other job does not. On a Mac the same command runs it, after `pnpm build`.

**Android is not in it.** The runner this job takes is an Apple silicon virtual machine, where GitHub offers no nested virtualization, so an Android emulator cannot start on it. The Android smoke runs on GitHub's Linux runner, below, and the other Android suites on a Mac, by `scripts/ci.sh --device` and `--all-on`.

**On Linux.** Two jobs of `ci.yml` run on GitHub's Ubuntu 24.04 runner, on each pull request, on `main`, on a `ci-trial/**` branch and in a release's gate. The runner is named, not left to `ubuntu-latest`, which moved from 24.04 to 26.04 and back while the jobs were tried: on 26.04 three tests fail, by the image's own tools. What was seen of each, and what is only inferred:

- `runner-shared`, "ends the DTServiceHub a simulator's killed xcodebuild left to launchd": its stand-in, `/bin/sleep` linked under another name, is not alive when first checked. Inferred: 26.04's coreutils, written in Rust, choose what they do by the name they are called by.
- `proxy`, "takes a host whose client refuses its certificate by its host from then on": the refusal is taken for a connection ended after its TLS handshake with no request, not for one that did not accept appdyno's certificate. Inferred: 26.04's curl and OpenSSL end a refused handshake without the alert this reads.
- `proxy`, "says a connection the app ended after its handshake with no request": two such connections are counted where one was made. Inferred: the same cause.

`linux-unit` runs lint, types, the unit suite and the build there, as a person who drives Android from Linux has them.

**The Android smoke.** The `android-smoke` job boots an Android 14 emulator, API 34 on x86-64, under KVM, with no window, no audio, no snapshot and software rendering. It builds the agent, the network probe and the fixture, and runs `scripts/ci.sh --smoke-android emulator-5554`: the Android twins of the simulator job, in one run. They are `android.test.ts`, the contract suite, whole; `keys.test.ts`; `flows-ci.test.ts`, flows replayed by the built command line; and `run-report.test.ts`, a run's report with its videos. A test of the contract suite that skipped itself fails the job, as one that did not run proves nothing of it, and so does a suite of the run that ran nothing: its step exits 3, and `scripts/ci.sh` with it 1. A release waits on this job, so a fetch that failed, of the SDK's packages or of what Gradle builds with, as a repository's outage on one runner does, is tried once more after 30 s, with a warning that says why; a build that failed is not.

- **The image** is `default`, with none of Google's apps. On a runner the Google image's search app died of SIGILL in the background and took the system with it, and no suite of the smoke needs one of Google's apps. The one case left out is the Spotlight of `keys.test.ts`, which opens Google's search app; it runs on a Mac, by `--all-on` on an image that has it.
- **What the emulator needs** on Linux: KVM, PulseAudio's library `libpulse0`, which its QEMU is linked to whatever `-no-audio` says, and one AVD folder for `avdmanager` and the emulator alike, `ANDROID_AVD_HOME`. `appdyno doctor` says each.
- **What it keeps:** nothing. The job asks for a token that only reads, publishes nothing and keeps no cache, as the simulator job keeps none. On its trials the SDK's packages, the emulator and its image among them, came in 28 and 33 s, Gradle started and found what it builds with in about 33 s, and the emulator booted in 26 to 41 s: a cache of the same bytes would not better that. A whole run took 14 to 16 minutes.
- **What it leaves** is the run's `android-smoke` artifact, kept 30 days: `device-summary.md` in `smoke-android/`, beside it, for each case that failed, a picture of the emulator's screen as it failed, named by the case, the vitest report and `scripts/ci.sh`'s logs, the emulator's log and its logcat. The summary has the emulator's model, its Android, `none` for Xcode and the date in the columns of [the tested versions](tools-tested.md#tested-versions), then the commit, the host and the emulator's version, and each suite's counts and seconds.
- **By hand**, from the Actions tab with `real_app` ticked, it then installs Wikipedia's own app as Wikimedia releases it, held to its sha256, and runs `device-tests/real-apps/wikipedia.flow` on it. No push and no release runs it.

**Not required until it has earned it.** `android-smoke` runs on each pull request, and is not a required check there until it has passed 20 runs in a row on `main`, as the simulator job began. A release needs it from the first: see [Release](#release).

**Mirror.** `device-tests/mirror.simulator.test.ts` and `mirror.android.test.ts`, with the same variables, are
headless. `APPDYNO_MIRROR_WINDOW=1` adds the one real window, closed right after. `APPDYNO_MIRROR_ROTATE=1` turns the simulator under its stream, which takes the runner. `APPDYNO_MIRROR_RESTART=1` shuts the named simulator down under its window and boots it, and `APPDYNO_MIRROR_RESTART_AVD=<avd>` kills the named emulator under its stream and boots that AVD by `manage_simulator`'s path: each costs a whole boot of a device you own. A person is needed for these,
and no suite does them: unplug a phone during a stream; unlock a phone with a passcode; an Android phone locked behind a PIN, where `DEVICE_LOCKED` was proved on an emulator only, as no suite sets a PIN on a person's phone; sleep and wake the Mac;
a `ask_person` with no window, which sounds and sends a notification; a `ask_person` on a window, with its sound; on an
iPhone, the camera or a call during a stream, Device Hub holding a stream, and a passcode-locked phone; typing into a
window a person has clicked, as a test's window never holds the keyboard.

`device-tests/mirror.iphone.test.ts` (`APPDYNO_IPHONE_UDID`) runs from what is built, as the stream's thread cannot start
from sources: `pnpm build` first. It reads the screen before each touch. `APPDYNO_MIRROR_WIFI=1` runs it by the network, to a phone paired for Wi-Fi whose address is `APPDYNO_IPHONE_ADDRESS`.

**Soak.** `device-tests/soak.test.ts` holds one session on one device for half an hour, through the library as a program drives it. Each cycle takes the fixture's screens in an order its seed shuffles: the screen and its raw tree, a form typed into and sent, a list's taps and `swipe_screen` with `until`, a dialog answered, a turn to landscape and back, the web view read and a script run in it, on iOS the copies under a moving banner, a crash, which the tap or the next read must report and `launch_app` must undo, and the device's agent ended under the session by the pid appdyno's state file keeps: the iOS runner's xcodebuild, or the agent on an Android device. It touches no other process and no other device. Each call's tool, code and time is kept, and each recovery counted: the agents started, each that took another's place, the launches after a crash and after a failure. On Android a crash the tap reported is undone by the system, which starts the app again with its task, so the next read and `launch_app` find it in front. On a simulator the crash is put in once a run, in its first cycle: macOS keeps some 25 reports a day of one process's crash of one kind, and a crash each cycle used them up, so that another suite's crash that day got no report. On 2026-11-15, with a crash each cycle on both, it ran 30 minutes on each, seed 20261115: an iPhone 17 simulator on iOS 26.5, 1312 calls of which none failed, 41 runners ended and 41 crashes each recovered; a Pixel 8 emulator on Android 15, 2900 calls of which none failed, 100 agents ended and 100 crashes each recovered.

`APPDYNO_SOAK_DEVICE` names a simulator, an emulator or an Android phone with the fixture on it, built as the device suites build it: an iOS build made with `CODE_SIGNING_ALLOWED=NO` has its web view listed under another name, where `inspect_app` finds none. `APPDYNO_SOAK_MINUTES` sets the length (30), `APPDYNO_SOAK_SEED` replays an order, `APPDYNO_SOAK_OUT` is where the report goes (else a temporary folder), and `APPDYNO_SOAK_MIN_RATE` is the share of calls that must succeed (99).

```sh
APPDYNO_SOAK_DEVICE=<id> APPDYNO_SOAK_MINUTES=60 pnpm test:device device-tests/soak.test.ts
```

`soak.json` holds every call, and `soak.md` what to read first: the success rate, p50 and p95 of each tool, each fault put in and whether it was reported, the recoveries, each call slower than 3 times its tool's median, the failures, and the host process's memory at the start and the end. The warm-up and the faults put in stay out of the rate and the times. It fails under that rate, or on a fault that was not reported as it should be.

**Release evidence.** `scripts/ci.sh --release-evidence --all-on <serial>` makes what a release is held to, one device a run. It refuses to start on a tree with a change that is not committed, as a run of other code proves nothing of a commit, and on an emulator that draws in software (SwiftShader, or a software Vulkan), whose frames and starts are not a phone's: it is booted with `-gpu host`. One that draws by ANGLE over Vulkan (`-feature GuestAngle`) prints no `GLES:` line: it is taken where its EGL is ANGLE and its SurfaceFlinger composes by a Vulkan device that is a GPU, as the host's behind gfxstream, `Goldfish GFXStream (Apple M1 Pro)`, and refused on SwiftShader's or llvmpipe's. One that does not say how it draws, not reached by adb or with neither, is refused as well. It goes with no `--smoke-android`, which runs none of the steps before the devices. Any run on an Android device ends before its first step where there is no adb in the SDK's `platform-tools` nor on the `PATH`. It runs every step `--all-on` runs, puts the fixture on the device again and runs the soak on it for 30 minutes, but on an iPhone. Then it writes the run into `docs/reference/evidence/<version>.json`: the whole commit, the device's model and OS, the Xcode, macOS and Node, each step's exit, each suite's counts and failures, and the soak's rate and length. It names no serial and no path of this Mac. The device's model and OS are read before the first step, while it answers, and kept in the run's record, so a device that dies before the end is still named as it was, and a `--rerun` on it finds its sweep. A run of another device on the same commit joins it, a run again of the same device takes its place, and a run on another commit starts the file again. `node packages/appdyno/scripts/release-evidence.mjs show` prints it as a page. It runs the steps before the devices once a commit: where the last run in `.ci/runs` that ran them was on this commit, on the tree as committed, with each of them passed, within 7 days, the sweep runs none of them and the evidence names that run, with its steps. A run's record says its whole commit and whether its tree was as committed, so a plain `scripts/ci.sh` before the two sweeps serves both, and the first sweep's own steps serve the second where there was none. `--rerun <suite>` with it runs one suite that device's sweep failed, or `soak` for its soak, alone, with what the sweep puts in place before its suites, and writes the result beside the sweep's own: once a suite, of one that did not pass, and before the evidence is committed, as it is of the commit checked out. A failed step before the devices is not run again so: after a plain `scripts/ci.sh` passed on the same commit, `node packages/appdyno/scripts/release-evidence.mjs regate` names that run in the evidence in place of each sweep's own steps.

**Regression gate** (`scripts/ci-gate.mjs`): every operation's p50 against the median p50 of the last five
passing runs in `.ci/history.jsonl`; slower by more than 20 % and 10 ms, or any failed operation, fails
the run. Every run is appended to the history with its commit, its environment (host and device load,
GPU mode) and its numbers; a failing run is kept but never becomes a baseline.

**On a shared machine**: a measuring step (device-perf, ios-perf, latency) has the Mac to itself under appdyno's host
gate, as every measure of appdyno's has: it waits while another appdyno process measures or runs flow files unmeasured,
its log saying whom for. When the host stays busy past 5 minutes it measures nothing and is postponed, a `skip` line with
its log, and the run exits 3. A device is never chosen by default: `--device` names it.

```sh
scripts/ci.sh                                      # no device
scripts/ci.sh --device emulator-5580               # + device suites
scripts/ci.sh --device emulator-5580 --nightly     # + latency history and gate
scripts/ci.sh --ios <simulator id>                 # + iOS simulator
scripts/ci.sh --iphone <UDID>                      # + iPhone (APPDYNO_IOS_PROFILE, _KEYCHAIN, _KEYCHAIN_PASSWORD, APPDYNO_IPHONE_FIXTURE_APP)
scripts/ci.sh --all-on <serial>                    # + every suite that device can take
scripts/ci.sh --release-evidence --all-on <serial>  # + a soak, kept for this version's release
scripts/ci.sh --release-evidence --rerun <suite> --all-on <serial>  # one suite that sweep failed, or its soak, again
```

## Flows in your own pipeline

`appdyno test` is made to run as the jobs of a pipeline. Each job runs one part of the flows, a last job merges the parts into one verdict, and the pull request text is a file for your own step to post:

```sh
appdyno test flows/ --shard 2/4 --artifacts part-2             # in each of the four jobs, with its own number
appdyno test merge part-1 part-2 part-3 part-4 --out report    # in a last job, with the four folders downloaded
```

The merge leaves `report/timings.json`. Keep the one from the main branch's last run where the jobs can fetch it, and give it to each as `--timings timings.json`: the parts are then dealt by time, and each takes about as long as the others.

Have each job upload its folder whether it passed or not, since a failed part's folder is what the last job needs. The last job fails when a part failed or is missing. `report/pr.md` is the text to post on the pull request, and `report/junit.xml` names each failure's picture by its path under the folder the command ran in. appdyno posts and uploads nothing. [Flows](../guides/flows.md#a-runs-report) says what each file holds.

### An Android emulator on GitHub's Linux runner

The steps `android-smoke` takes before its suites, with your app and your flows in their place, from appdyno 1.4.0. Each action is pinned by its commit, as this repository pins them.

```yaml
name: android-flows
on: [pull_request]
permissions:
  contents: read
jobs:
  flows:
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    env:
      IMAGE: system-images;android-34;default;x86_64
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version: 22
      # KVM for the emulator, and PulseAudio's library, which its QEMU will not start without
      - run: |
          echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules
          sudo udevadm control --reload-rules
          sudo udevadm trigger --name-match=kvm
          sudo apt-get update -qq && sudo apt-get install -y -qq libpulse0
      # one AVD folder for avdmanager and the emulator, which look in different places by default
      - run: |
          for d in cmdline-tools/latest/bin platform-tools emulator; do echo "$ANDROID_HOME/$d" >>"$GITHUB_PATH"; done
          echo "ANDROID_AVD_HOME=$RUNNER_TEMP/avd" >>"$GITHUB_ENV"
          mkdir -p "$RUNNER_TEMP/avd"
      - run: |
          yes | sdkmanager --install emulator "$IMAGE" >/dev/null
          echo no | avdmanager create avd --name ci --package "$IMAGE" --device pixel_6
          nohup emulator -avd ci -port 5554 -no-window -no-audio -no-boot-anim -no-snapshot \
            -gpu swiftshader_indirect >"$RUNNER_TEMP/emulator.log" 2>&1 &
          until [ "$(timeout 10 adb -s emulator-5554 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do
            sleep 5
          done
      - run: adb -s emulator-5554 install -r -g app/build/outputs/apk/debug/app-debug.apk
      - run: npx -y appdyno test flows/ --device emulator-5554 --artifacts report
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        if: ${{ !cancelled() }}
        with:
          name: flows
          path: report
```

The image has none of Google's apps; a flow that needs one wants `google_apis` in its place, whose search app has died in the background on a runner. `appdyno doctor --serial emulator-5554` says what the host lacks. GitHub's Ubuntu 24.04 and 26.04 on x86-64 were tried, and no other.

## Release

A tag publishes, and nothing else does. `.github/workflows/release.yml` runs on `v1.2.3`: `ci.yml` as its gate, the simulator smoke and the Android smoke in it, so a tag whose commit failed either publishes nothing; then a check that the tag is the version in `packages/appdyno/package.json`, the agent and the package built, the simulator runner built and zipped by `scripts/build-runner.mjs`, its sha256 named in the package, the desktop extension built and run, the Mac app, the two smokes' summaries taken from the gate, the simulator's of its last attempt, as `device-summary.md` and `device-summary-android.md`, `SHA256SUMS`, a build provenance for the disk image and the desktop extension, `npm publish --provenance --access public`, and a GitHub release with the disk image, the desktop extension, the simulator runner zip, the cask, the appcast, `device-summary.md`, `device-summary-android.md` and `SHA256SUMS`. The release notes are written before anything that cannot be taken back, and a run again after a later step failed finds the version on npm and goes on to the release. Run by hand from the Actions tab, `release.yml` is a rehearsal: the gate, the Mac app, signed and notarized, and the desktop extension, kept with the run for 3 days to open, with nothing published and nothing attested.

Once the release is public, the `tap` job puts its cask in the Homebrew tap, [fatihcimen/homebrew-appdyno](https://github.com/fatihcimen/homebrew-appdyno), which `brew install --cask fatihcimen/appdyno/appdyno` installs from. It takes `appdyno.rb` and `SHA256SUMS` from the release, and `scripts/homebrew-tap.sh` refuses a cask whose sha256 is not the one `SHA256SUMS` names. It writes the cask as `Casks/appdyno.rb`, commits it as `appdyno <version>` by the author of the tag's commit, and pushes it by the tap's deploy key, which only this job is given, and only on a tag. A tap that holds that cask already is left as it is, so the job alone can be run again when its push failed. A rehearsal takes the cask from its own run, holds it to its `SHA256SUMS` the same way, and prints what a tag would write, with nothing pushed.

Beside the gate, the `checks` job holds the tag's commit to the release before it, on a Linux runner with the repository's history. `node packages/appdyno/scripts/catalog-diff.mjs` compares the table of every tool in [Tools](tools.md#every-tool) with the one at the newest release tag below this version. A patch release that adds a tool, an input or a value an input takes publishes nothing, and neither does a release other than a major one that takes one away or makes an input required. A rehearsal says what it found and goes on.

The release notes are the changelog's section under `## <version> - YYYY-MM-DD`, written by `node packages/appdyno/scripts/release-notes.mjs`, and both languages' changelogs need that heading with its date. A tag of a version whose heading has none publishes nothing, and a rehearsal says so and goes on.

The `checks` job runs `node packages/appdyno/scripts/release-evidence.mjs check` too, which needs this version's evidence: a sweep of a simulator and one of an Android device, every suite each takes and none failed, and a soak of each of 30 minutes or more held to 99 % or more. A suite that ran nothing is refused, postponed on a busy host too, but those no release device opens: `flutter` and `fold`, on a simulator `clipboard.simulator`, and on Android `mirror.window.android`. Each run holds the steps before the devices by name, each passed: `install`, `format`, `lint`, `lint-native`, `typecheck`, `unit`, `agent`, `build`, its own or those of the run it names, which is refused where it is of another commit, of a tree with a change not committed, or over 7 days old. A suite that failed, or a soak, passes where its one rerun passed later: both results are in the file and on the page, and a second rerun of a suite is refused. All of it is run within the 7 days before the check itself runs, by the clock and not by the commit's date: the tag is pushed within 7 days of the older of the two runs, and a release job run again later than that is refused until the devices are run again. It is run on the tagged commit, or on an earlier one whose changes since are only in `docs/`, `site/`, the changelogs and the READMEs. Of `docs/`, what a device suite reads counts as code: `docs/examples/` and `docs/images/social.png`. The release attaches it as `release-evidence.md`. So a release goes: the version raised and its changelog heading dated, committed; `scripts/ci.sh` alone, then `--release-evidence` on a simulator and on an Android emulator; a `--rerun` of what failed; the evidence committed; the tag. The check stops a tag nobody ran on devices, and one whose run was of other code. It does not stop a file written by hand: it is a gate against haste.

What a release depends on:

- The repository is public. npm generates no provenance from a private repository, even for a public package, and `appdyno update` refuses a release with none.
- `repository` in `packages/appdyno/package.json` matches it, case included. npm checks this when it publishes, and `update` holds every release to that address, so a release built elsewhere is refused.
- npm takes the publish from `release.yml` as the package's trusted publisher, and by nothing else: the workflow holds no token. [Contributing](../../CONTRIBUTING.md#releases) says how the publisher is set on npmjs.com. It needs npm 11.5.1 or newer, which the publish job checks of its Node 26's npm.
- The tap has a deploy key that can write, whose private half is the repository's secret `HOMEBREW_TAP_DEPLOY_KEY`. [Contributing](../../CONTRIBUTING.md#releases) says how it is made.

`SHA256SUMS` names every other file of a release with its SHA-256, and GitHub keeps a build provenance for the disk image and the desktop extension, which says the workflow run that built each. With the files of a release in one folder, as many of them as you took:

```sh
shasum -a 256 --ignore-missing -c SHA256SUMS
gh attestation verify appdyno-<version>.mcpb --repo fatihcimen/appdyno
```

Before a tag, from a node whose folder has no pnpm, `node scripts/check-package.mjs` installs the tarball on an empty home. It stays out of the workflow, as it refuses to run where a JDK is on its path.

`node scripts/build-mcpb.mjs` makes the desktop extension, `.app-build/appdyno-<version>.mcpb`: the package as `npm pack` makes it, `packages/appdyno/mcpb/manifest.json` with the tools the packed server lists, and the Mac app's icon at 512 px, packed by `mcpb pack`, which validates the manifest. `node scripts/check-mcpb.mjs` unpacks it and runs its server over stdio by the manifest's own command, on an empty home, with the install form left empty and filled in, and holds what `tools/list` answers to the manifest's tools. The file is not signed: its build provenance says where it was built.

`scripts/check-update.mjs` runs `update` and its verification for real, on public packages in a temporary folder, with no change to this machine: a release with provenance, one without, one whose dependency alone has it, a tampered registry, and a failed install under npm and under pnpm. It needs the network and npm 11.12 or newer.

### The Mac app

`scripts/build-app.mjs` makes `Appdyno.app`, its disk image and a cask in `.app-build`, and prints what each part weighs. With no secrets it signs ad hoc. These turn on the rest, as secrets of the repository of the same name:

| secret                                                                      | what it does                                                                              |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `APPDYNO_CERTIFICATE`, `APPDYNO_CERTIFICATE_PASSWORD`                       | a Developer ID Application certificate, a base64 `.p12`, for the release's keychain       |
| `APPDYNO_SIGN_IDENTITY`                                                     | that identity's name, the only one `build-app.mjs` takes: signs with the hardened runtime |
| `APPDYNO_NOTARY_APPLE_ID`, `APPDYNO_NOTARY_PASSWORD`, `APPDYNO_NOTARY_TEAM` | notarize and staple the app and its disk image, so that a double click opens them         |
| `APPDYNO_UPDATE_KEY`                                                        | an Ed25519 private key, PEM: signs the appcast, and its public half goes in the app       |

`release.yml` runs it with `--release`, which refuses a build that is not signed and notarized: a disk image on a release opens with a double click. To notarize from a Mac, `xcrun notarytool store-credentials` keeps the password in the keychain and off the process list, and `APPDYNO_NOTARY_PROFILE` names what it stored.

**The disk image's window.** A double click on the disk image opens a window of its own: its background, drawn by `scripts/icon-art.mjs`, the app and Applications where it puts them, and the app's icon on the volume. dmgbuild writes it, in the image's `.DS_Store`, with no Finder and no AppleScript, so a runner with no one at it builds the same. `uvx` runs it from its wheel and those of the two packages it needs, each held to the digest PyPI publishes, and `build-app.mjs` checks what the image holds before it signs it. uv is in `.mise.toml`, and `release.yml` gets the same version by `setup-uv`, held to its digest.

**The hardened runtime.** Every binary is signed with it, and one holds an entitlement: Node has `com.apple.security.cs.allow-jit`, because V8 writes the code it runs. Nothing else needs one. A build signed with the Developer ID and not notarized was run on macOS 27, on a simulator: Node's JIT, WebAssembly and a worker; the viewer loading CoreSimulator by path, which library validation allows because Apple signed it; `TextScan`; the server driving Settings over MCP with its helpers; and `adb` as a child. Loading a library signed by anyone else would need `disable-library-validation`.

`openssl genpkey -algorithm ed25519` makes an update key. Keep it: an app can only ever verify releases signed by the key it was built with, so losing it means people reinstall by hand. An identity is only ever taken from these variables, never found on the machine.

`scripts/check-app.mjs` meets the app as a stranger does: a clean home and a PATH with no Node and no developer tools, where each would-be tool is a decoy that tells if it was reached. It downloads adb, opens the hub, updates from a real disk image, refuses a tampered one, and moves the app. `--android <serial>` adds a window on that device, with frames recorded, and `--iphone <udid>` the same on an iPhone. `--keep` leaves the temporary folder it made, its clean home and what it installed there, and prints where. It needs the network, and windows stay behind.
