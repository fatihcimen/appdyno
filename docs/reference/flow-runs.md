# The appdyno test command: reports, retries, shards, lanes and exit codes

[Türkçe](flow-runs.tr.md)

What `appdyno test` runs, what it leaves behind, and how to split a run over jobs or devices.

For a job to copy, read [Mobile regression tests in GitHub Actions](../guides/flows-ci.md). The lines of a flow file are in [Flow files](flow-files.md), and every flag is in [Command line](cli.md).

## What it runs

```sh
appdyno test flows/ --tag smoke --exclude-tag slow --device emulator-5554 --artifacts out
```

Files and folders of `.flow` run one at a time, on each `--device` in turn. After a failure the run goes on to the next file. `--tag` takes the files with any of the tags named, and `--exclude-tag` leaves out those with any of these. A file that cannot be read stays and fails, as nobody can tell how it was tagged.

`--share` drives a device another process holds. An agent does the same with `run_flow` `test`, on the selected device or on several of its session's with `devices`.

### Exit codes

| exit | when                                                                                           |
| ---- | ---------------------------------------------------------------------------------------------- |
| 0    | the verdict is PASS; a flaky file passes                                                       |
| 1    | the verdict is FAIL, or no file was selected                                                   |
| 2    | the command could not start: a `--shard` that is not `i/n`, a timings file that cannot be read |
| 3    | nothing failed, and the performance gate could not decide a file measured with `--measure`     |
| 130  | Ctrl-C; the run puts back what it changed                                                      |

`--inconclusive fail` or `pass` turns 3 into 1 or 0. A file a busy Mac kept from being measured stays 3 under `pass`, as nothing ran.

### The verdict

The verdict is FAIL when any of these happened:

- a file failed or did not run;
- a teardown or the project's `cleanup` failed;
- appdyno could not put back what a file changed;
- `--fail-on-flaky` met a flaky file;
- the gate calls a measured file slower.

A device that would not open leaves its files not run: `NOT RUN emulator-5554 login.flow`, with what kept it from opening. The run goes on to the next device.

## In GitHub Actions

Where `GITHUB_ACTIONS` is `true`, `appdyno test` prints an `::error` for each step that failed, at its line of the flow file, and a `::warning` for each accessibility finding an `audit` step counted. GitHub shows them as annotations on the run's page, and in a pull request's changes where the file is among them.

The first 50 are printed, failed steps first, and a `::notice` says how many are not. `--no-annotations` or `APPDYNO_NO_ANNOTATIONS=1` prints none. A run in lanes prints them once, and `test merge` prints none.

### Code scanning

`--sarif file` writes the run as a SARIF 2.1.0 log, which GitHub's code scanning reads. Upload it with GitHub's own action, in a job that may write security events:

```yaml
jobs:
  flows:
    permissions:
      contents: read
      security-events: write
    steps:
      # the checkout, the device and the app
      - run: npx -y appdyno test flows/ --device emulator-5554 --artifacts report --sarif appdyno.sarif
      - uses: github/codeql-action/upload-sarif@915412ff23e8b7659517e607487dbeae018f2934 # v4.39.5
        if: ${{ !cancelled() }}
        with:
          sarif_file: appdyno.sarif
          category: appdyno-android
```

The log holds a result for each step that failed and for each accessibility finding, once, at the first `audit` step that found it.

| level     | the finding                    |
| --------- | ------------------------------ |
| `error`   | was counted by a step's gate   |
| `warning` | failed, and no gate counted it |
| `note`    | is for a person to decide      |

What failed with no step of a file is not in the log: a device that would not open, a failed teardown or cleanup, a slower measure. It is in the verdict and in JUnit. The log is not a conformance result.

Good to know before you use it:

- Give each job a `category` of its own, as a later upload with the same one takes the earlier one's place. For a run in parts, upload the log of `test merge --sarif` and not each part's.
- Run `test merge` in the same folder of the checkout as the parts, as files are named from the repository's root.
- An alert stays one alert when its step moves to another line. GitHub's action warns that the log's fingerprint is not the one it would have made; that is as it should be.
- Code scanning does not read what a baseline holds or waives: such a finding is an alert there too.
- An alert shows in a pull request's changes only where its line, the `audit` step's, is among them.
- Code scanning has to be on for the repository. For a private one it is a paid GitHub product.

## What a run leaves

In `--artifacts`, `appdyno-artifacts` unless given:

| file               | holds                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `verdict.txt`      | the verdict and the counts in the first line, then each file to look at with its error and the command that runs it alone |
| `index.html`       | the whole run on one page: every file against every device, and each failure with its picture                             |
| `run.json`         | the record the other files are written from                                                                               |
| `junit.xml`        | a suite for each device and a case for each file; `--junit` puts it elsewhere                                             |
| `pr.md`            | a text to post on a pull request; `--pr-body` puts it elsewhere                                                           |
| `a11y.json`        | where a file audited: every audit and each finding once                                                                   |
| `<device>/<file>/` | what a failure left: its picture, screen tree, last 200 log messages, and `crash.txt` when the app crashed                |

`run.json` is kept after each file. A run that was killed so leaves what it finished: `left` names the files it had not run, and the verdict is FAIL.

`--no-report` writes `run.json` and JUnit alone, and the log `--sarif` names.

### What the record says

- the commit and branch, whether tracked files had changes, the repository's address without a user name or token, and the CI run;
- the versions of Xcode and adb;
- each device's model, OS, language, dark mode, text size, orientation and animations;
- the installed app's version;
- for each file, what appdyno had changed before it began, and the setup files that ran;
- for a measured file, its scenario and what the gate said, with its reasons.

The command that runs a file alone holds the device, the `--env-file` and the flags it was run with. It never holds a value given by `--param`: those names are listed beside it.

### A failure's picture

It is painted over where an element is a password field or holds a secret: `screen.png` when something was painted, `screen.jpg` when nothing had to be. `screen-marked.png` is the same with the failed step's element outlined in red, where the screen still shows it.

Three things are not painted: text the app draws with no element behind it, a picture a `screenshot` step saved, and a video. A screen that cannot be read at the failure leaves no picture. In the tree and the log, listed secrets and what looks like a credential are hidden.

### Video

`--video on-failure` keeps the video of each attempt that failed, beside its picture. `--video always` keeps every one.

- A video is not painted over: a password typed into a plain field is in it.
- Starting and ending the recorder adds about a second to each file, and only an attempt's first 10 minutes are recorded.
- Where the device will not record, the run says so once and goes on without.
- `--video` with `--measure` is refused, as the recorder's work would be in the numbers.

### In JUnit

A teardown, a cleanup and a measured file's gate that did not pass have a case of their own, such as `login.flow (teardown)`. What failed the run as a whole is a case of the suite `run`, or `shards` for a missing part.

Each failure's files are named in two forms, as CI systems read different ones: a property `attachment`, and a line `[[ATTACHMENT|path]]` in `system-out`. The path is relative to the folder the command ran in. Each case also has `appdyno.device`, `appdyno.commit` and `appdyno.rerun`, and one that ran on [a phone in the cloud](../guides/cloud-phones.md) has `appdyno.session`, the page of its session there.

`login.flow (measure)` is a `<failure>` where the gate calls the file slower, and `<skipped message="inconclusive: ...">` where it could not decide.

### In the Mac app

**Run My Tests**, on the hub's Tests page, runs a folder, and **Open the Report** then shows the run's page in a window of the app. Under a run that failed each test says why and at which step, three at most, and **Show the Step** shows that step in the device's Flow pane. File → Open… (⌘O) opens any run's `index.html` there.

- **Share…** lists what the folder holds, with a tick for videos, for logs and crash reports, and for screen trees. Videos start unticked. It packs a copy and hands it to the system's share sheet.
- **Run Again** lists the files and runs the one you choose, into `appdyno-again` beside the run's folder.

Run Again refuses what a run's folder from someone else could abuse: a command it did not write itself, an env file outside the flow's project, and a project with a `prepare` or `cleanup` command. A run that was not made on this Mac, as a report in Downloads, is also refused where its command names a file, build or env file by a relative path, its folder or build is outside the flow's project, or its command is for another file or device than its list names. appdyno knows this Mac's own runs by a digest it keeps of the last 500, with the folder each was started in, and starts them there again; a run from before 1.7.0, or one whose `run.json` was changed, counts as made elsewhere. Run those from a terminal. The app does not see your shell's variables, so use `--env-file` for values.

## Retries

`--retries N` runs a file that failed on a step again, whole, up to N times. A file that then passes is flaky, not passed: `FLAKY login.flow: passed on attempt 2 of 3`. The exit is still 0. Add `--fail-on-flaky` to exit 1 on one.

What kept a file from running at all, as a line that does not parse, is not tried again. `--measure` refuses `--retries`.

| what an attempt left                             | before the next one                                                                 |
| ------------------------------------------------ | ----------------------------------------------------------------------------------- |
| mock rules, settings and media its steps changed | put back                                                                            |
| the teardown, and the project's `cleanup`        | run                                                                                 |
| the app                                          | as the file's [`fresh`](flow-files.md#a-fresh-start) says; kept as it is by default |
| the setup                                        | runs again, a `prepare` in it with the next `APPDYNO_ATTEMPT`                       |
| the device, other apps, a server's data          | not touched                                                                         |
| evidence                                         | kept, the later attempts' under `attempt-<n>/`                                      |

In JUnit a flaky file holds each failed attempt as `<flakyFailure>`, and a file that failed every time holds the earlier ones as `<rerunFailure>`.

## Splitting a run across CI jobs

```sh
appdyno test flows/ --shard 2/4 --artifacts part-2
appdyno test merge part-1 part-2 part-3 part-4 --out report
```

`--shard 2/4` runs the second of four parts. Every job makes the same split: the files in the order of their paths, dealt in turn. A file's setup and teardown go with it. A part that no file falls to runs nothing and exits 0.

**By time.** Give every job the same `--timings timings.json`, from the last merge on the main branch, and the parts take about as long as each other. A file with no time in it counts as the middle of the others.

**The merge** writes one `run.json`, `verdict.txt`, `index.html`, `junit.xml`, `pr.md` and `timings.json` over all the parts. It takes `--junit`, `--pr-body`, `--sarif` and `--inconclusive`, and exits as `test` does. It fails when:

- a part failed;
- a part is not among the folders: `shard 2/4 did not run`;
- a part ended before all its files: `shard 1/2 stopped before cart.flow on emulator-5554`;
- no part ran a file: `no shard ran cart.flow`.

It exits 2 and writes nothing when the folders cannot be one run: the same file on the same device twice, the same part twice, parts of different splits, or different commits or selections of files. `--allow-mixed` allows the last, with a `NOTE` line.

A part recorded by an older version does not say whether it ended. The first line then reads `PASS, but may be incomplete`.

## Running in lanes

```sh
appdyno test flows/ --device pool:ios:3 --parallel
appdyno test flows/ --device emulator-5554 --device emulator-5556 --parallel
```

`--parallel` runs the files at the same time, each lane on a device of its own. A lane takes the next file as it becomes free, so a long file holds no other up. `--each-device` runs every file on each device instead, as for several OS versions.

- **What it prints.** Each line begins with the lane's device: `[emulator-5554]   ok   login.flow (12 steps, 8412 ms)`. The end lists each lane's files, waits and memory, and the Mac's load.
- **What it leaves.** One report over all lanes, and each lane's own files under `lane-<k>/`. `pr.md` says each simulator's or emulator's memory at its peak; compare it only with itself.
- **Accounts.** Lanes must not share an account a test changes. `{lane}` and `{serial}` in a value are replaced for each lane: `--param USER=qa+{lane}@example.com`.
- **A lane that dies** leaves its file not run and its other files to the other lanes. With `--retries` another lane takes that file once more. A lane that opens no device fails the run.
- **Baselines.** `--update-baselines` is refused with `--parallel`.
- **With shards.** `--shard` picks the job's part first, then the lanes share it.
- **With `--measure`** the lanes first run the files without the tag `perf` (`--measure-tag T` names another). Then the files with it are measured, one device at a time: [One measure at a time](../guides/performance.md#one-measure-at-a-time).

## The pool

The pool is a set of simulators and emulators appdyno makes for lanes. Its commands touch only those.

```sh
appdyno pool up --ios 2 --from "iPhone 17"
appdyno pool up --android 2 --from Pixel_9
appdyno pool status
appdyno pool down
appdyno pool remove
```

- **On iOS** the pool holds clones of `--from`, with the apps installed on it, named `appdyno-pool-1` and on. The simulator must be shut down the first time it is named. Xcode lists the clones too.
- **On Android** it starts read-only instances of the AVD. What a lane changes is gone when the instance stops.
- Without `--from`, what the pool's other devices were made of is copied again.
- `down` keeps the clones to boot again; `remove` deletes them, after a yes or `--yes`. Both are refused while a process holds a device of the pool.
- `status` says who holds each device and who waits, and this Mac's free memory and load. `--json` is for a program, and `poolStatus()` for [the library](library.md).

**How many.** A Mac that swaps fails tests for no reason of theirs. `pool up` boots no more than its free memory holds, about 4 GB a simulator and 3 GB an emulator, and one device for each two cores. `--force` goes past both. A clone is made only where the disk has room for it.

**Asking for one.** `pool:ios` in place of a serial takes a free device, or boots a stopped one. Over MCP a new one is made only where the server was started with `--pool-max N` (`APPDYNO_POOL_MAX`), and never under `--locked` or with `--allow-devices`. Past this Mac's room the call waits for a device, or is refused with the numbers.

## Sending a report to someone

appdyno uploads nothing. `appdyno test share <dir>` prints what a run's folder holds, the least hidden first:

```
This folder holds:
  2 videos, NOT painted: anything shown on screen is in them, typed passwords included
  14 pictures: painted over where an element is a password field or holds a listed secret (3 had one); text drawn with no element behind it is not, and neither is a picture a screenshot step saved
  3 screen trees, 5 log tails and 0 crash reports, with listed secrets and what looks like a credential hidden
  0 network captures
  41.0 MB. Listed secrets: 2.
```

`--zip file` packs a copy, and `--without video,logs,trees` leaves those kinds out of it. A folder that holds a video is not packed until you say `--without video` or `--with video`. The copy's page, record and JUnit name no file it lacks. Links in the folder are never followed.

A reproduction's folder keeps its own page in the copy, so it is refused `--without logs` or `trees`, which that page holds as text.

`appdyno test comment <dir>` writes `pr.md` again from the folder's `run.json`, or to the file `--out` names.

## A journey, measured and gated

A journey is a flow run several times with each step timed. The gate then says which step got slower:

```sh
appdyno test flows/login.flow --measure --device <id>       # three times, each exit 3: no baseline yet
appdyno perf baseline --app A --scenario journey-flows-login --last 3
appdyno test flows/login.flow --measure --device <id>       # exit 1, naming the step that got slower
appdyno perf why --app A --scenario journey-flows-login           # the same, and why
```

The first run is a warm-up and is left out. `--iterations 5` sets how many follow. The runs are kept under a scenario named by the file's path, `journey-flows-login`. An agent asks for one by `run_flow` `run` with `iterations`, and `scenario` for a name of your own.

Start the flow with `stop` and `launch`, so that every iteration starts alike. An iteration that fails ends the run and fails the file's case.

### What the gate can say

| the gate                                                                 | the file     | exit |
| ------------------------------------------------------------------------ | ------------ | ---- |
| slower                                                                   | fails        | 1    |
| could not decide: `noisy`, `few-samples`, steps changed, no baseline yet | INCONCLUSIVE | 3    |
| the Mac was too busy to measure                                          | not run      | 3    |
| not slower                                                               | passes       | 0    |

`--min-samples 5` asks for 5 samples a side and a quiet machine, as for a release.

**Measured again.** Where more samples would settle it, the file is measured once more and both goes are judged together: `measured again once in 52 s: pass, on 2 goes pooled`. `--remeasure N` allows up to 3, and `--remeasure 0` none. A regression is never measured again, nor what no sample settles, as steps that changed.

### Naming a step

A step is kept by its place and words, `journey.04_tap_id_load.ms`, so a step put in before it renumbers it. Give a step you gate on a name:

```text
tap id=pay as=checkout.submit
```

It is then kept as `journey.checkout.submit.ms`, wherever it moves. A name is lowercase words joined by dots, and no two steps of a flow may share one, but one for each platform. A `run` line takes none. In the Mac app, click a step in the Recording pane to name it.

### What is measured

On Android each step has its time, its frames (p95 and worst) and memory. On an iPhone it has its time only, as reading memory there takes seconds. Both were checked on a phone against a known cost. An iOS simulator has run one too, on a Mac and on a GitHub runner; an emulator has not yet.

On the [dashboard](perf.md#the-dashboard) a journey is one bar, split by step. From code, `replay(file, { onStep })` of [the library](library.md) calls `onStep` around each step's action: `before` once its target is on the screen, `after` with its time once the screen settled.
