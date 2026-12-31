# Performance reference: what each measure reads and how the gate decides

[Türkçe](perf.tr.md)

Look up a measure: what it reads, on which device, and what its number means.

To measure your app for the first time, read [Measuring performance](../guides/performance.md).

Each run is kept on your Mac with the raw output it came from, in `~/Library/Caches/appdyno/measurements`, or where `--measurements` says. On Linux that is `~/.local/state/appdyno/measurements`. Nothing leaves the machine.

## What works where

| measure             | Android emulator     | Android phone        | iOS simulator       | iPhone                        |
| ------------------- | -------------------- | -------------------- | ------------------- | ----------------------------- |
| Launch              | works                | works                | works               | works                         |
| Compile state       | works                | works                | does not apply      | does not apply                |
| Baseline Profile    | works                | not measured         | does not apply      | does not apply                |
| Why launch was slow | works                | works                | works               | works, signed for development |
| Frames, hitches     | works                | works                | works, by the probe | works                         |
| Frames of a surface | works                | works                | no                  | no                            |
| Frozen frames       | works                | works                | works               | works                         |
| Main-thread stalls  | works                | works                | works               | works                         |
| Memory              | works                | works                | works               | works                         |
| Leaks               | no count             | no count             | works               | works, signed for development |
| CPU                 | works                | works                | works               | works                         |
| Network bytes       | works                | works                | works               | works                         |
| Energy              | modelled             | modelled             | this Mac's energy   | a score, no joules            |
| Why an app started  | Android 15 and later | Android 15 and later | no                  | no                            |
| Battery signals     | works                | works                | no                  | no                            |
| Crashes, ANRs       | works                | works                | crashes only        | crashes only                  |
| Other traces        | works                | works                | works               | works                         |
| App size            | works                | works                | works               | no                            |
| Build type          | works                | works                | works               | unknown                       |

A measure a device lacks answers `UNSUPPORTED` with the reason, never zero. [Tested on each device](perf-details.md#what-works-where) has what each cell read against a known cost.

An emulator's and a simulator's numbers are relative to your Mac. Compare them only with the same kind of device. Real frame rates, frozen frames, hitches and energy need a phone.

## How each number is read

| measure            | Android                                                   | iOS simulator                                  | iPhone                                |
| ------------------ | --------------------------------------------------------- | ---------------------------------------------- | ------------------------------------- |
| launch             | the system's own report, `am start -W`                    | until the first screen can be read             | until the first screen can be read    |
| frames             | `dumpsys gfxinfo`, and Perfetto's frame timeline          | [the frame probe](#the-simulators-frame-probe) | an Animation Hitches recording        |
| frozen frames      | frames of 700 ms or longer                                | the same, by the probe                         | hitches and hangs of 700 ms or longer |
| main-thread stalls | the longest frame, or the log's "Skipped frames" line     | the probe                                      | the hangs of the recording            |
| memory             | `dumpsys meminfo`: total PSS, heaps, graphics             | `footprint`                                    | the footprint, by Activity Monitor    |
| CPU                | `/proc`, over 2 s, as a share of one core                 | `ps`, over a window                            | Activity Monitor                      |
| busiest functions  | simpleperf                                                | Time Profiler                                  | Time Profiler                         |
| leaks              | no count. More `Activities` than screens is a sign of one | `leaks`                                        | the Leaks template                    |
| network bytes      | `dumpsys netstats`                                        | `nettop`                                       | the Power Profiler instrument         |
| energy             | batterystats, or a model of CPU time and bytes            | this Mac's energy for the app                  | a score by subsystem, with no joules  |

- **Launch.** Cold stops the app first, warm goes home and comes back. One warm-up is left out, and the number is the median of the rest. `trace: true` says why a start was slow, by its phases.
- **Scrolling.** `measure_performance scroll` reads one round, and 5 when it is given a `scenario`. Name the list with `selector`, or `x` and `y`. Over 10 % janky frames it scrolls once more under the CPU profiler and names the busiest function.
- **Memory while scrolling** is called growth over 30 % from the second round's end to the last's.
- **A game or a Flutter app** draws on its own surface, which `gfxinfo` does not count. `measure_performance snapshot` with `also: surface` reads that surface, and `scroll` does so by itself.
- **On an iPhone** leaks and the reasons of a slow start need an app signed for development. One recording runs at a time: a second gets `DEVICE_CLAIMED`.

### The simulator's frame probe

A simulator has no frame source of its own. `measure_performance scroll` and `frames` therefore put a small library into the app, which times its frames. The app is started again once, and not rebuilt.

After that start the app is on its first screen. If your list is elsewhere, the call measures nothing and is refused `CHECK_FAILED`: open the screen again and call once more. `probe: false` keeps the probe out.

It measures how evenly the main thread runs, at your Mac's speed. It finds a stall and a change between two builds. It does not predict a phone's frame rate.

## The gate

The gate compares a run with a baseline you kept, and says whether the app got slower.

| command                                                              | what it does                                                                      |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `appdyno measure-performance launch --app A --mode cold --repeats 6` | measures a run and keeps it                                                       |
| `appdyno perf baseline --app A [--last 3]`                           | adds the newest runs to the baseline. Exits 1 until it holds 3 runs and 5 samples |
| `appdyno perf compare --app A [--format text\|json\|junit]`          | judges the newest run                                                             |
| `appdyno perf budget --app A`                                        | checks your own limits only                                                       |
| `appdyno perf why --app A`                                           | judges, and looks for the cause of a regression                                   |

`--scenario S` and `--device-class C` keep to one scenario or one kind of device. An agent has the same as `compare_performance`, whose `action` is `baseline`, `compare`, `budget` or `why`.

### What it answers

| first line     | exit | meaning                                          |
| -------------- | ---- | ------------------------------------------------ |
| `PASS`         | 0    | no regression                                    |
| `REGRESSION`   | 1    | slower, or over a budget                         |
| `INCONCLUSIVE` | 3    | it could not decide, which is neither of the two |

A regression anywhere wins over what is undecided elsewhere. `--inconclusive fail` makes 3 a 1, and `--inconclusive pass` makes it a 0.

Why it could not decide, and what to do:

| reason          | what to do                                                                                          |
| --------------- | --------------------------------------------------------------------------------------------------- |
| `few-samples`   | measure more: it needs 3 baseline runs and 5 samples on each side                                   |
| `noisy`         | measure again on a quiet Mac, with the device cool and no window mirroring it                       |
| `refused`       | the two sides do not compare: another build type, compile state, or a named step that is gone       |
| `steps-changed` | the flow's unnamed steps moved. Name them with `as=`, or start again with `perf baseline --replace` |

A scenario with neither a baseline nor a budget is undecided too. A single number with no baseline is `new`, and passes.

### How it decides

1. A time that moved by less than 15 %, or by less than 10 ms, is `ok`. Where the baseline's own runs move more than that, the limit is 4 standard deviations of their medians. A slower run between the two limits is `noisy` if the test below finds it.
2. Past that, both sides need enough samples, or it is `few-samples`.
3. A rank test compares all samples. Under p 0.01 the change is real: an `improvement` or a `regression`.
4. From 0.01 to 0.05, a slower run is `noisy`: probably slower, and not sure enough. Above that it is `ok`.
5. A slower run measured under load, on a hot device or with a window mirroring it is `noisy`, however sure the test is.

`measure_performance` with a `scenario`, and `appdyno test --measure`, measure once more by themselves where more samples would decide it. `remeasure` sets how often, up to 3, and 0 turns that off.

### What load keeps out

A number measured on a busy Mac, over 0.8 of load a core, is not added to a baseline, and the answer names it. The same goes for a hot or busy device and one a window mirrors. The hub's window stops its picture by itself while a run is measured.

`measure_performance launch` with `baseline: true` looks at the load before each of its three runs. Over the limit it waits up to 60 s, and an agent's call no longer than it lasts. Then it stops and says the load, the limit and what to do. What it had measured by then is kept.

A CI runner's Mac is a virtual machine, whose load says nothing. There the number is marked `host-load-unread` and kept.

### A gate for a release

A small change passes however few samples it has. For a release, ask for more: `--min-samples 5` takes no pass with fewer than 5 samples on each side, or measured under load.

### Budgets

A budget is a limit of your own, in `.appdyno/perf/budgets.json`:

```json
[{ "kind": "launch.ttid_ms", "max": 2000 }]
```

`app`, `scenario`, `deviceClass` and `min` are optional. `appdyno perf budget --app A --kind launch.ttid_ms --max 200` writes one, as an agent does with `compare_performance` `budget`.

### Where it keeps things

| what      | where                                                   | commit it |
| --------- | ------------------------------------------------------- | --------- |
| runs      | `runs/` in the measurements folder                      | no        |
| baselines | `.appdyno/perf/baselines/`, or under `APPDYNO_PERF_DIR` | yes       |
| budgets   | `.appdyno/perf/budgets.json`                            | yes       |

## Why it got worse

`appdyno perf why` is the gate, and on a regression it measures again on the device to find the cause. It says what got worse, by how much, how sure that is, and the likeliest cause with what shows it.

| command                                         | what it does                                                   |
| ----------------------------------------------- | -------------------------------------------------------------- |
| `appdyno perf reference --app A`                | on the baseline's build, keeps a profile to compare with later |
| `appdyno perf why --app A`                      | the gate, and the cause of a regression                        |
| `appdyno perf comment --app A --out comment.md` | writes the answers as Markdown, with no device                 |

What it looks at depends on the number that moved:

| number                                 | what it can name                                     |
| -------------------------------------- | ---------------------------------------------------- |
| a launch                               | the phase that grew                                  |
| a step of a journey                    | the function that grew, and what the main thread did |
| frames, frozen frames, stalls          | the same                                             |
| CPU                                    | the function that grew                               |
| memory, network, energy and the others | no cause: no measure here explains them              |

- Keep a reference before you change the code. Without one, only a frame's or a hang's own cause can be read, as the old build is no longer installed.
- A cause is named only when it accounts for 40 % of the change or more. Otherwise the answer says that none was found.
- A sleep, a timer or a wait for the network uses no CPU, so it is not named on Android or a simulator.
- On a phone, `--dsym` names an iPhone app's functions, which are addresses without it.
- A flow that needs a value takes it from the environment, not from `--param`, which is not kept.

`compare_performance` with `action: functions` and the ids of two `measure_performance cpu` runs lists which functions moved between them. So does `appdyno perf functions --from pm-a --to pm-b`.

## Why a slow frame was slow

On Android, `measure_performance frames` says for the late frames what the main thread did: waited for a lock, for a binder call or for the garbage collector, worked, or waited for a CPU. It names a cause only from 10 ms a frame and 40 % of the time. Otherwise the frames are called unexplained.

On an iPhone, `measure_performance frames` with `what: hangs` says of each hang whether the main thread was busy or blocked, and in which function.

A main thread held up in a tap may show no slow frame on Android. appdyno then takes the length from the log's "Skipped frames" line. A Samsung with One UI writes no such line, so such a stall is not seen there.

## Why an app started

On Android 15 and later, `measure_performance snapshot` with `also: startInfo` gives the reason of the newest start, its type and where its time went.

## A Baseline Profile

`measure_performance launch` with `baselineProfile: true` says whether the app's Baseline Profile is in the APK, whether Android applied it, and how much faster a cold start is with it. It takes turns with and without the profile, 3 of each.

It needs a build that is not debuggable, and the app's ProfileInstaller or a `.dm` file. No phone's gain has been measured yet: on the one phone tried, ProfileInstaller refused.

## A journey

`appdyno test <flow> --measure`, or `run_flow` `run` with `iterations`, measures each step of a flow. The first run is left out, and 5 are kept under the scenario `journey-` and the flow's path.

| kind                                                   | what it is                                                 |
| ------------------------------------------------------ | ---------------------------------------------------------- |
| `journey.total_ms`                                     | the steps of one run, added up                             |
| `journey.<n>_<line>.ms`                                | from the action to a settled screen                        |
| `journey.<n>_<line>.frames_p95_ms`, `.frames_worst_ms` | the step's frames, if it drew any                          |
| `journey.<n>_<line>.memory_kb`                         | memory once the screen settled                             |
| `journey.unsettled`                                    | how many steps never settled. They count at the time limit |

A step named with `as=checkout.submit` is kept as `journey.checkout.submit.<what>`, wherever it moves in the flow. See [A journey, measured and gated](flow-runs.md#a-journey-measured-and-gated).

## Another runner's tests

`appdyno measure -- <command>` watches your app while your own tests drive it, with nothing of appdyno's on the device. [Measure the tests you have](../guides/measure-your-tests.md) says how to run it.

| number               | Android                                       | iOS simulator                              |
| -------------------- | --------------------------------------------- | ------------------------------------------ |
| frames               | every frame the app drew, from Android 12     | each change of the screen, whoever drew it |
| frozen frames        | yes                                           | not seen                                   |
| input, `response_ms` | every input the app was handed                | not seen                                   |
| CPU                  | each second                                   | each second                                |
| memory               | every 5 s: anonymous memory and swap, not PSS | every 5 s: the footprint                   |
| log and marks        | `logcat`, every process of the app            | the simulator's log, read at the end       |
| crashes              | yes                                           | yes                                        |

An iPhone is refused, as with nothing on it none of this can be read from the Mac.

With `--scenario`, each span keeps `wrap.<span>.active_ms`, `.response_p50_ms`, `.response_p95_ms`, `.frames_p95_ms`, `.frozen` and `.memory_kb`, where it has them.

## One timeline

One HTML file with the video, touches, steps, frames, requests, log and memory of a journey, all on one clock. Click a slow frame and the video goes there.

```sh
appdyno timeline --app com.example.app --flow journey.flow
appdyno timeline --app com.example.app --seconds 30
```

The first follows a flow, the second your own hands. It takes at most 180 s. An agent calls `record_session` `timeline` `start` and `stop`.

| row      | Android                           | iOS simulator                        | iPhone                     |
| -------- | --------------------------------- | ------------------------------------ | -------------------------- |
| Video    | within 40 ms                      | within 150 ms                        | within 620 ms              |
| Frames   | every frame                       | by the probe, which restarts the app | its hitches and hangs only |
| Stalls   | from the log, but not on One UI   | a long frame shows them              | a hang shows them          |
| Touches  | what reached the app, from anyone | no                                   | no                         |
| Requests | through a proxy capture           | through the probe or a proxy         | through a proxy            |
| Log      | yes                               | yes                                  | no                         |
| Memory   | every 5 s                         | yes                                  | by its instruments         |

Look at the file before you send it. The video is not painted over, and a name or an address in a log line stays. Listed secrets and credentials are hidden, typed text is left out, and requests show no query unless you pass `--full-urls`.

### The flight recorder

```sh
appdyno flight --app com.example.app --seconds 30
```

It keeps the last 30 s of the app, from 20 to 120 as you choose, and saves them as a timeline when the app crashes or stalls for 700 ms or more. It runs until Ctrl-C. An agent uses `record_session` `flight`.

It is off until you turn it on, and it costs the device something: on one phone its CPU stood about 9.5 points higher. A measure taken during it is marked `mirrored`. At most 20 pages are saved in a run.

## The dashboard

| command                                                 | what it does                                                    |
| ------------------------------------------------------- | --------------------------------------------------------------- |
| `appdyno perf survey --app A [--device S]`              | runs every measure on that device in turn, then writes the page |
| `appdyno perf dashboard [--app A] [--out dir] [--open]` | writes the page from what is kept, with no device               |

The page has what needs attention, each measure by device, trends with the baseline's band, and the cause of a regression where `perf why` found one. It is one file with no script, at `dashboard/index.html` in the measurements folder, and is written again after each run.

## Kept traces

Traces and heap dumps are kept up to 10 GB. `--trace-limit-gb` or `APPDYNO_TRACE_LIMIT_GB` changes the limit, and `appdyno perf prune --dry-run` lists what would go.

The oldest go first. What a baseline stands on, a scenario's 30 newest runs and anything under a day old stay.

## Asking a kept trace

`compare_performance query` reads a kept trace again: one `SELECT` on Android's `.pftrace`, or a `table` of an Instruments `.trace`. With no `table` it lists them. It makes no new recording.

## Against Play's definitions

A run says whether this session would count against Google Play's limits. It is one phone in one run, never the rate Play shows, which is a share of users over 28 days.

| number                                                  | counts when                                                          | Play's definition                                                                           |
| ------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `frames.slow_percent`                                   | over 50 % of frames take over 16 ms                                  | [slow frames](https://developer.android.com/google/play/vitals/render)                      |
| `frames.frozen_percent`                                 | over 0.1 % take 700 ms or longer, from 1,000 frames                  | [frozen frames](https://developer.android.com/google/play/vitals/render)                    |
| `launch.worst_cold_ms`, `worst_warm_ms`, `worst_hot_ms` | the day's longest start is over 5 s, 2 s, 1.5 s                      | [slow start](https://developer.android.com/google/play/vitals/launch-time)                  |
| `wakelocks.percent`                                     | wake locks are held over 2 h in 24 h, at this pace                   | [excessive wake locks](https://developer.android.com/google/play/vitals/excessive-wakelock) |
| `wakelocks.longest_ms`                                  | one lock is held over 1 h                                            | [stuck wake locks](https://developer.android.com/google/play/vitals/stuck-wakelock)         |
| `wakeups.per_hour`                                      | over 10 an hour, at this pace                                        | [excessive wakeups](https://developer.android.com/google/play/vitals/wakeup)                |
| `memory.anon_swap.<state>.<tier>gb_kb`                  | over the limit for the app's state and the device's RAM              | [memory usage](https://developer.android.com/google/play/vitals/memory-usage)               |
| `memory.bitmap.<state>_kb`                              | over 200 MB in the background, 400 MB cached                         | [bitmap memory](https://developer.android.com/google/play/vitals/bitmap-memory-usage)       |
| `surface.slow_50_percent`, `surface.slow_34_percent`    | over 25 % of a game's frames come 50 or 34 ms or more after the last | [slow sessions](https://developer.android.com/google/play/vitals/slow-session)              |
| `exits.user_anrs`                                       | an ANR of `Input dispatching timed out`                              | [ANRs](https://developer.android.com/google/play/vitals/anr)                                |

Some have to be asked for: `measure_performance snapshot` takes `also: battery` for wake locks and wakeups, `anonMemory` for memory by state and `surface` for a game's frames.

## Speed

How long appdyno's own calls take: the median and the worst of 5 runs, in ms, through the MCP server.

| call                                                       | iOS simulator | Android emulator | iPhone        | Samsung       | Xiaomi        |
| ---------------------------------------------------------- | ------------- | ---------------- | ------------- | ------------- | ------------- |
| `initialize`                                               | 198 / 243     | 176 / 184        | 180 / 183     | 120 / 131     | 178 / 182     |
| `tools/list`                                               | 12 / 23       | 9 / 9            | 9 / 9         | 6 / 6         | 9 / 9         |
| `list_devices`                                             | 185 / 243     | 159 / 163        | 375 / 381     | 118 / 148     | 157 / 159     |
| `read_screen`, first of a server                           | 667 / 730     | 60 / 241         | 844 / 894     | 147 / 181     | 1,815 / 2,733 |
| `launch_app` of the fixture, cold                          | 4,241 / 5,662 | 1,079 / 1,106    | 3,423 / 3,733 | 1,548 / 1,615 | 2,444 / 2,492 |
| `read_screen`                                              | 26 / 28       | 20 / 25          | 205 / 217     | 49 / 59       | 79 / 80       |
| `swipe_screen`, the touch alone (`read: none`)             | 317 / 322     | 699 / 718        | 961 / 1,078   | 380 / 432     | 647 / 705     |
| `swipe_screen`, with the settled screen                    | 3,218 / 3,350 | 1,319 / 1,406    | 4,055 / 4,074 | 2,344 / 2,350 | 2,488 / 2,839 |
| `read_screen` with `selector`                              | 19 / 72       | 16 / 102         | 122 / 126     | 123 / 151     | 56 / 63       |
| `tap_screen` by coordinate, the touch alone (`read: none`) | 162 / 269     | 287 / 297        | 375 / 382     | 80 / 108      | 323 / 382     |
| `tap_screen` by coordinate, with the settled screen        | 1,026 / 1,069 | 501 / 530        | 1,067 / 1,073 | 711 / 1,517   | 856 / 921     |
| back                                                       | 463 / 484     | 487 / 503        | 1,208 / 1,215 | 768 / 803     | 572 / 638     |
| `tap_screen` by selector, with the settled screen          | 1,043 / 1,066 | 680 / 712        | 1,215 / 1,308 | 989 / 1,075   | 883 / 914     |
| `type_text` into a field by selector                       | 1,513 / 4,805 | 709 / 732        | 2,358 / 2,684 | 930 / 949     | 1,196 / 1,249 |
| `check_element` with `timeoutMs`, an element on the screen | 462 / 570     | 260 / 352        | 476 / 590     | 160 / 162     | 510 / 521     |
| `take_screenshot`                                          | 136 / 222     | 38 / 43          | 198 / 314     | 166 / 284     | 315 / 325     |
| `read_logs`, 20 lines                                      | 1,147 / 1,871 | 43 / 48          | 171 / 186     | 717 / 747     | 331 / 561     |

A tap that waits for the settled screen answers with what changed. With `read: none` it answers as soon as the touch has gone, and proves nothing.

The simulator, the emulator, the iPhone and the Xiaomi were timed with 1.6.0 on an M1 Pro, and the Samsung with an earlier build on an M5 Pro. [How it was timed](perf-details.md#speed) has each device, the load, and how to run it yourself.

## Mirror

What a window costs, its frame rate and its latency on each device are in [Mirror](perf-evidence.md#mirror).
