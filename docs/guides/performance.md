# Measuring performance: find out whether your app got slower

[Türkçe](performance.tr.md)

Read launch time, frames, memory and CPU from the device, keep them, and fail the pull request that made the app slower.

**Real measurement needs a real device.** An emulator's or a simulator's numbers are relative to your Mac. Real frame rates, frozen frames, hitches and energy need a phone. A simulator is still good for catching a change between two builds on one machine.

## A first number

Ask your agent, or use the command line. `A` is your app's id: `com.example.app`.

```sh
appdyno measure-performance launch --app A --mode cold --repeats 6  # launch time, with repeats
appdyno measure-performance snapshot --app A                        # CPU, memory, frames, the device's load
appdyno perf survey --app A                                         # every measure on this device, then a page
```

Each run is kept with the raw output it came from. Nothing leaves your Mac.

`perf survey` ends by writing [the dashboard](../reference/perf.md#the-dashboard), one page of an app's numbers on all your devices. `appdyno perf dashboard --open` opens it again.

## A baseline and a gate

A gate compares a run against what you kept before. It needs three runs to know how far your app moves by itself. Runs are kept by scenario, a name for what was measured: `launch-cold` for a cold launch, `idle` for a snapshot, and `--scenario` picks one.

```sh
appdyno measure-performance launch --app A --mode cold --repeats 6  # three times, then:
appdyno perf baseline --app A --scenario launch-cold --last 3
appdyno measure-performance launch --app A --mode cold --repeats 6  # after your change
appdyno perf compare --app A --scenario launch-cold                 # exit 1 on a regression, 3 if undecided
```

Through your agent, `measure_performance launch` with `baseline` measures the three runs and keeps them as the baseline in one call. Every other launch's answer has a `next` line that says what the run was kept as, and which call makes a baseline of it: one run alone is no baseline.

The baseline goes to `.appdyno/perf/baselines/`. Commit it. Limits of your own go in `.appdyno/perf/budgets.json`:

```json
[{ "kind": "launch.ttid_ms", "max": 2000 }]
```

Through your agent, "keep the cold launch under 200 ms" is `compare_performance` `budget` with `kind` and `max`, which writes that file, with or without a run measured: `launch.ttid_ms` on Android, `launch.until_ms` on an iPhone or a simulator.

## How the gate decides

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/perf-gate.dark.svg">
  <img src="../images/perf-gate.svg" alt="How the gate decides: seven questions in order, each ending in a verdict: new, refused, ok, few-samples, improvement, noisy or regression">
</picture>

A gate comes to one of three outcomes, and says which on its first line: `PASS` (exit 0), `REGRESSION` on a regression or a broken budget (exit 1), or `INCONCLUSIVE` when it could not decide (exit 3). A gate that could not decide does not pass, and it is not a regression either: `few-samples`, `noisy`, `refused` and `steps-changed` (a flow's unnamed steps moved since its baseline) exit 3, and so does a scenario with neither a baseline nor a budget. Each says why, and what would decide it. A regression anywhere wins: one scenario slower and another undecided exits 1. For a pipeline that wants two states, `--inconclusive fail` exits 1 where it would exit 3, and `--inconclusive pass` exits 0. For a release, `--min-samples 5` takes no pass of fewer samples, or measured under load: see [a gate for a release](../reference/perf.md#the-gate). [The gate](../reference/perf.md#the-gate) has the method, and why it needs all three tests.

## Why it got worse

`appdyno perf why --app A` does what `compare` does, and on a regression it also looks for the cause. See [Why it got worse](../reference/perf.md#why-it-got-worse).

## A journey

To measure a whole path through your app, record a [flow](flows.md) and [run it with `--measure`](../reference/flow-runs.md#a-journey-measured-and-gated). Each step gets its own time, so the gate can name the step that got slower. Its runs are kept as the scenario `journey-` and the flow's path in its repository, with `-` for each `/` and no `.flow`.

```sh
appdyno test flows/login.flow --measure --device <id>       # three times, each exit 3: no baseline yet
appdyno perf baseline --app A --scenario journey-flows-login --last 3
appdyno test flows/login.flow --measure --device <id>       # exit 1, naming the step
```

The run judges each file it measured as `perf compare` would, and exits 1 for one slower and 3 for one the gate could not decide: see [A journey, measured and gated](../reference/flow-runs.md#a-journey-measured-and-gated).

## Tests you already have

`appdyno measure` watches your app while your own tests run, in whatever runner they are written for. Nothing of appdyno's goes on the device: no agent, no runner, nothing put into the app, and the device is held from no one, so Espresso, UI Automator or XCUITest have it as they would alone. It runs your command with no shell, in this folder, passes its output through, and exits with the command's own exit code.

```sh
appdyno measure --app A --device emulator-5554 -- adb shell am instrument -r -w com.example.test/androidx.test.runner.AndroidJUnitRunner
appdyno measure --app A --device <udid> --scenario checkout --gate -- xcodebuild test -scheme App -destination id=<udid>
```

The line to read comes after the command's own output: `tests exit 0; 14 spans; app active 2m10s of 9m02s (24 %); 0 crashes; slowest: checkout.pay 4.1 s active`. `measure.json`, the page `index.html` and `verdict.txt` go in `--dir`, `appdyno-measure/<time>/` unless given. The command finds the device, the app and that folder in `APPDYNO_DEVICE`, `APPDYNO_APP` and `APPDYNO_MEASURE_DIR`.

**Spans.** A span is a named stretch of the run. A test or the app marks one with a line `APPDYNO_MARK <id> begin`, and later `APPDYNO_MARK <id> end`, in the app's log (`Log.i`, `os_log` or `NSLog`, at info level or above) or on the command's output. An id is lowercase words joined by dots, as `checkout.pay`. A mark in the app's log is on the device's own clock; one in the output is read on this Mac, and the span says how far off its ends can be. The test cases `xcodebuild test` and `adb shell am instrument -r` print are spans too, beside any marks: `./gradlew connectedAndroidTest` prints none of its cases, so wrapping it gives one span, and `am instrument -r` gives one a case. With nothing that marks it the run is one span, named by `--scenario`. `--marks log`, `stdout` or `off` reads marks in the log only, in the output only, or nowhere; the default reads both. A runner's cases are read from the output, so `log` and `off` leave them out too.

**The app's time, apart from the waiting.** `active_ms` is inferred, not the app's own statement: the stretches of a span in which the app drew frames less than 200 ms apart, or used over a tenth of a core. The rest is `waiting_ms`, the app still while the runner waited, polled or talked to its driver. An app polling in the background reads as active; one waiting on the network reads as waiting. It is not a response time: `response_ms` is that, from an input's end to the end of the frames it set off, where the device says what input reached the app. On a simulator the frames are the screen's changes, whoever drew them, as [the reference](../reference/perf.md#another-runners-tests) says.

**Crashes.** Each crash is put in the span it came in, with the 50 log lines before it, and its report is copied into the folder. One between spans is the run's. A number a device cannot give is left out with its reason, never written as 0.

**The gate.** `--scenario checkout` keeps each span's numbers as `wrap.<span>.<number>`, as any run is kept, and `--gate` judges them against the scenario's baseline and budgets. A run whose command failed keeps nothing. One pass of a suite keeps one sample of each span: a budget judges a span at once, and a baseline judges it once it holds 3 runs and each side has five samples, from a span that comes five times in a run or from `appdyno perf compare --last 5` over five runs; before that the gate is undecided, `few-samples`. The exit code is the command's own, whatever the gate says, unless the command passed: then a regression exits 1 and an undecided gate 3, which `--inconclusive fail` or `pass` turns into 1 or 0. A measure that could not be written exits 1 where the command passed, with `--until-stopped` too; under `--gate` it measured nothing, and exits 3, which `--inconclusive fail` makes 1 and `pass` leaves 3, as for a busy host. A measure cannot measure again, as it does not own the command.

**Tests run elsewhere.** `appdyno measure --app A --until-stopped` watches until Ctrl-C, while you run the tests from Xcode or Android Studio. Through your agent it is `record_session` `kind: measure` `start` with `app` (and `scenario` to keep it), then the tests, then `stop`, which answers with the same line, without its `tests exit`, and the folder. Its spans come from the app's log only. A server with its own agent up on that device says so: another UI test runner may be refused the device then, and `appdyno measure` from a terminal measures with nothing on it.

## One measure at a time

A measure has this Mac to itself. `appdyno test --measure`, `run_flow` `run` with `iterations`, `measure_performance` with `scenario` or `baseline`, `appdyno measure`, `record_session` `measure` and `appdyno bench` take the host first: one at a time across every appdyno process here, and none while another process runs flow files unmeasured, as `appdyno test` does. Such a run that comes to its next file while another process measures waits there, says whom it waits for, and goes on when the measure ends, unless that measure is the `appdyno measure` that runs it: `appdyno measure -- appdyno test …` names its pid to its command in `APPDYNO_MEASURE_PID`, and the run's files and measures are the measure's own. A measure that waits says what for. It waits two minutes over MCP and 5 minutes on the command line, or what `--wait S` gives; past that it measures nothing and is refused, `inconclusive: host busy`, with what kept the host busy, never with a number read under load. Over MCP a call waits within 45 s of its start all the same, as a client ends a request at 60 s, and is refused so then, saying the same call made again waits again: the host keeps no line. `run_flow` `run` and `test` wait their whole two minutes, as a run lasts as long as its steps. `appdyno test --measure` leaves such a file not run and exits 3; `appdyno measure` does not run your command then, and exits 3 too. Both stay 3 under `--inconclusive pass`, as nothing ran, and exit 1 under `fail`. A person's open session is no such run: a measure does not wait for it, and the noise check still marks a loaded Mac. The lock is `host/measuring.lock` in the state folder, and each run's file is in `host/busy/`. `appdyno test --parallel --measure` measures its files tagged `perf` once its lanes have ended, one device at a time: see [Running in lanes](../reference/flow-runs.md#running-in-lanes).

## On a pull request

[`perf-gate.yml`](../examples/perf-gate.yml) is a job to copy to `.github/workflows/perf-gate.yml`. Set the values under its `env`: the app, the flow, the simulator and how the app builds.

The job has run on GitHub's `macos-latest` runner, with Xcode 26.6 and an iPhone 17 simulator on iOS 26.5: a pull request that changed no code passed with no regression, and one that made a step slower failed the job as a regression at that step, by name. Its gate step keeps the gate's exit code since: that step's `run:` block ran on a Mac and kept 3 for a change it could not decide and 1 for a slower one, and the two steps that read the code have not run yet. The measured step's check that the flow itself passed ran on a Mac too, and not yet on a runner. If it fails on yours, please report it.

The job runs on a macOS runner with a simulator, so its numbers are relative to that runner. What it does is catch a change between two builds on one machine, and say why.

It measures the pull request's base and head in one job, because a baseline from another machine does not compare:

1. builds the base, measures the flow until three runs are in the baseline, and takes the [reference](../reference/perf.md#why-it-got-worse);
2. builds the head and measures the flow, which exits by the gate as well: 1 and 3 go on to the next step, and only a flow that did not pass stops the job there, as it kept nothing to judge;
3. `appdyno perf why`, whose exit code the job keeps;
4. `appdyno perf comment --out perf-comment.md`, whatever the gate said;
5. uploads that file, and posts it with `gh pr comment` and the repository's own token;
6. fails the job by that exit code, in a step of its own for each: 1 on a regression or a broken budget, 3 on a change it could not decide (`few-samples`, `noisy`, `refused`, `steps-changed`, or no baseline at all), which fails too, as no pass, with a warning that says it is not a regression. The comment puts what it could not decide under a heading of its own, "Could not decide", each with what would decide it.

appdyno has no service and no token, and posts nothing. It writes a file, and your job posts it. A pull request from a fork gets a token that cannot comment, so there the comment is only in the job's artifacts. Each run writes a new comment, because `gh pr comment --edit-last` edits the token's last comment, which may belong to another workflow.

### What to expect of a runner

- On a Mac of your own, a change seen under load is `noisy`: it exits 3 and fails the job as not decided, not as slower, and the answer tells you to measure again. A run under load is refused as a baseline, and several refused for one reason say it once, with how many, as `not added, high-host-load: measure launch-cold again ×3`.
- A GitHub runner is a virtual Mac, whose load average says nothing of how busy it is (a runner of 3 cores read 115 to 650 at rest), so appdyno does not read it there: its numbers say `host-load-unread`, and the gate's own tests judge the noise. The job measures until `perf baseline` says, by its exit code, that three runs are in.
- A new simulator is busy by itself at first: about 3 minutes and 7 cores on an M5 Pro with iOS 27.2. So on a Mac of your own the job waits for the load to fall before the base's build and again after the head's; on a virtual Mac it does not wait.
- `macos-latest` is an arm64 runner, and [those have no nested virtualization](https://docs.github.com/en/actions/reference/runners/github-hosted-runners). An Android emulator runs on GitHub's Linux runner on x86-64 instead, under KVM, as this repository's Android smoke does: see [An Android emulator on GitHub's Linux runner](../reference/ci.md#an-android-emulator-on-githubs-linux-runner).
- A new simulator asks once whether a link may open the app, and that stops a flow at its first `open_link`. Answer it once before the first measured run, or reach the screen by its buttons.
