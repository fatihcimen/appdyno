# Command line: every appdyno command, flag and variable

[Türkçe](cli.tr.md)

Look up a command, a flag of the server, or an environment variable.

- [Tools as commands](#tools-as-commands): every tool an agent has, from your terminal
- [Exit codes](#exit-codes): what a script can rely on
- [Other commands](#other-commands): install, doctor, test, perf and the rest
- [Every flag](#every-flag): each command with all it takes
- [Server options](#server-options): what `appdyno mcp` takes, and its variables

## Tools as commands

Every tool is a command, with dashes for underscores:

```sh
appdyno devices
appdyno read-screen --device emulator-5554
appdyno check-element --selector '{"text":"Done"}' --timeout-ms 5000
appdyno tap-screen --help
appdyno help --all
```

- **An action** is the first word: `appdyno capture-network stop`, `appdyno record-session video start`.
- **A list** is words with commas between them, `--also surface,battery`, or JSON: `--files '["app.apk","app.dm"]'`.
- **All arguments at once** go as JSON: `--json '{...}'`.
- **An image** is written to `--out <file>`.
- **A device** is chosen with `--device <serial>`, or by its name: a simulator's, an emulator's or a model. The next commands in the same folder use it too, so two terminals in two folders do not share one.
- **An app** is given with `--app <id>`. A command that gives none is for the app `use-device --app` chose in the same folder. With none chosen, it is for the one `launch-app` opened there last.

The answer is the text an agent gets. What it says to do next is a command here, and a tool's call for an agent: `appdyno run-flow run a.flow --from 8`, and `run_flow run with file: "a.flow", from: 8`. `read-screen` has two more: `--raw` adds the elements, one JSON line each, and `--views` prints the app's [native views](screen.md#a-read-line-by-line).

A command that loses data does it at once, and its answer says so. With `APPDYNO_ASK=1` it asks in the terminal first, and `--yes` answers it; with no terminal and no `--yes` it is then refused. [What asks the person first](tools.md#what-asks-the-person-first) lists them.

## Exit codes

| code | meaning                                                   |
| ---- | --------------------------------------------------------- |
| 0    | done                                                      |
| 1    | refused, a flow failed, or the app got slower             |
| 2    | the arguments were wrong                                  |
| 3    | the [performance gate](perf.md#the-gate) could not decide |
| 130  | stopped with Ctrl-C                                       |

Code 3 comes only from the commands that judge or time: `perf compare`, `perf budget`, `perf why`, `test --measure`, `test merge`, `measure --gate` and `bench`. For the gate, `--inconclusive fail` turns it into 1, and `--inconclusive pass` into 0.

## Other commands

Setting up:

| command                    | what it does                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `install`                  | adds appdyno to the MCP clients on this Mac, and has them run its tools without asking you. `--ask-each-tool` [has them ask](../guides/clients.md#stop-the-client-asking-before-each-tool), `--dry-run` only shows it, `--remove` takes it out, `--always-allow` is what it does anyway, `--project` adds it to [the repository you are in](../guides/team.md) for everyone who works there, `--check` [tries it](../guides/clients.md#check-that-it-works) |
| `update`                   | moves to the latest release, after verifying it, and says which clients may still ask before a tool. `--check` only looks: see [Updating](../guides/updating.md)                                                                                                                                                                                                                                                                                            |
| `doctor`                   | says what this Mac or a device lacks and how to fix it. Exits 1 if something needed is missing                                                                                                                                                                                                                                                                                                                                                              |
| `devices`, `version`       | the connected devices, and which version this is                                                                                                                                                                                                                                                                                                                                                                                                            |
| `demo`                     | puts [a sample app with a bug left in](../examples/shop/README.md) on the simulator or emulator that runs, opens it, and prints what to ask your agent. `--device` names one of several, or an Android phone                                                                                                                                                                                                                                                |
| `path`                     | from the Mac app: puts `appdyno` on every shell's PATH, or takes it off with `--remove`                                                                                                                                                                                                                                                                                                                                                                     |
| `ios build`                | gets the iOS runners ready now, not on first use, and signs the one for each iPhone on a cable                                                                                                                                                                                                                                                                                                                                                              |
| `ios team`                 | shows or keeps the Apple team that signs the iPhone runner: see [An iPhone](../guides/iphone.md#signing-by-a-team)                                                                                                                                                                                                                                                                                                                                          |
| `tools install`            | fetches the pinned Perfetto trace processor                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `tools install adb`        | fetches Google's platform-tools. `--accept-license` accepts Google's terms                                                                                                                                                                                                                                                                                                                                                                                  |
| `tools install bundletool` | fetches Google's bundletool, which installs an `.aab` or an `.apks`                                                                                                                                                                                                                                                                                                                                                                                         |
| `tools accept-license`     | accepts Google's Android SDK terms on this Mac, once. An agent may then download what an emulator is made of                                                                                                                                                                                                                                                                                                                                                |
| `passcode`                 | saves a device's passcode, forgets it, or lists the devices that have one: see [Device settings](device-settings.md#a-saved-device-passcode)                                                                                                                                                                                                                                                                                                                |
| `figma`                    | saves a Figma token, so that a screen can be compared with a frame by its link: see [With a design](../guides/compare-a-screen.md#with-a-design)                                                                                                                                                                                                                                                                                                            |
| `push setup`               | keeps the credentials of `apns` or `fcm`: see [Push](push-and-links.md#push-to-a-phone-and-a-simulator-by-apple-and-google)                                                                                                                                                                                                                                                                                                                                 |

Devices and windows:

| command                                   | what it does                                                                                                                                        |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hub`, `mirror`                           | open the live window: see [The device window and the hub](mirror.md)                                                                                |
| `pair`                                    | pairs this Mac with a phone for Wi-Fi, once                                                                                                         |
| `pool`                                    | makes and keeps simulators and emulators for parallel runs: see [The pool](flow-runs.md#the-pool)                                                   |
| `simulator lean`                          | turns off what a test device does not need, from the next boot: see [A lean simulator](virtual-devices.md#a-lean-simulator)                         |
| `emulator lean`                           | the same for an AVD: see [A lean emulator](virtual-devices.md#a-lean-emulator)                                                                      |
| `simulator features`, `emulator features` | lists what a lean device goes without, and turns one thing on or off: see [Single features on or off](virtual-devices.md#single-features-on-or-off) |

Testing and measuring:

| command                      | what it does                                                                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `goal`                       | the steps of a [goal](../guides/goals.md) for the device and app in use. `--new` begins again                                       |
| `test`                       | replays flows: see [Options of `appdyno test`](#options-of-appdyno-test)                                                            |
| `test merge`                 | makes one report of several runs: see [Splitting a run](flow-runs.md#splitting-a-run-across-ci-jobs)                                |
| `test share`, `test comment` | what a report holds before you send it, and the pull request text: see [Sending a report](flow-runs.md#sending-a-report-to-someone) |
| `measure`                    | watches the app while your own tests run: see [Measure the tests you have](../guides/measure-your-tests.md)                         |
| `perf`                       | the performance gate, the dashboard and kept traces: see [Performance](perf.md)                                                     |
| `timeline`, `flight`         | video, touches, frames, requests and log on one page: see [One timeline](perf.md#one-timeline)                                      |
| `debug`                      | a debugger on the running app, kept from command to command: see [The debugger](debugger.md)                                        |
| `bench`                      | times reads, taps and typing on an Android device                                                                                   |

- `passcode`, `figma token` and `push setup` never take a secret as an argument. A passcode and a Figma token come from a hidden prompt, or from one line of standard input.
- `figma status` says whether a token is saved, and what the kept frames take on the disk. `figma forget --cache` deletes those.
- `ios build --no-fetch` builds the simulator's runner here, in place of fetching it from the release.
- `bench` runs each `--n` times after three warm-ups, and `--out` keeps the numbers as JSON. It exits 3 when the Mac's load is over `--max-load`, or when another measure keeps the Mac past 5 minutes.
- `devices` says on stderr which list it could not read, and why. If nothing else is listed, it exits 1.
- `devices --cloud "pixel 16"` lists what [BrowserStack and TestMu](../guides/cloud-phones.md) offer by those words, and no device of yours.

## Every flag

This is what `appdyno <command> --help` prints. `[]` may be left out, and `...` may be given again. `appdyno` alone prints the commands to start with, and `appdyno help --all` prints them all, the tools too.

```text
appdyno mcp [--device S] [--app A] [--allow-devices RE] [--allow-apps a,b] [--allow-urls RE] [--allow-data-loss virtual|all] [--allow-power virtual|all] [--ask] [--allow-write dir]... [--allow-build] [--allow-cloud] [--locked] [--toolsets core,device,apps,evidence,network,perf] [--no-other-apps] [--no-home] [--no-passcode] [--silent] [--quiet] [--takeover] [--share] [--animations on|off] [--measurements dir] [--trace-limit-gb N] [--flight-seconds N] [--full-urls] [--proxy-address IP] [--proxy-client IP] [--pool-max N] [--no-install-consent] [--accept-install-warnings] [--no-fetch] [--http 127.0.0.1:PORT]
appdyno install [--yes] [--dry-run] [--remove] [--project] [--ask-each-tool] [--always-allow] [--check [--serial S]]
appdyno update [--check]
appdyno path [--remove]
appdyno devices [--cloud words]
appdyno demo [--device S] [--share]
appdyno version
appdyno help [command] [--all]
appdyno goal reproduce_bug|check_slowdown|make_regression_test [--device S] [--app A] [--flow file] [--measure launch|scroll|file] [--new]
appdyno test <dir or files> [--device S]... [--install build]... [--param NAME=value]... [--env-file F] [--tag T]... [--exclude-tag T]... [--shard i/n [--timings file]] [--parallel [--each-device] [--force]] [--artifacts dir] [--junit file] [--sarif file] [--pr-body file] [--no-report] [--no-annotations] [--share] [--wait S] [--retries N [--fail-on-flaky]] [--update-baselines] [--measure [--iterations N] [--measurements dir] [--measure-tag T] [--remeasure N] [--inconclusive fail|pass] [--min-samples N]] [--no-setup] [--no-passcode] [--video off|on-failure|always] [--record-network] [--replay-network] [--scenarios a,b] [--faults [--fault-budget N]]
appdyno test merge <dir>... --out dir [--allow-mixed] [--junit file] [--sarif file] [--pr-body file] [--inconclusive fail|pass]
appdyno test share <dir> [--zip file] [--with video] [--without video,logs,trees]
appdyno test comment <dir> [--out file]
appdyno pool up [--ios N] [--android N] [--from S]... [--force]
appdyno pool status [--json]
appdyno pool down
appdyno pool remove [--yes]
appdyno simulator lean <udid|name> [--keep a,b] [--undo]
appdyno simulator features [udid|name] [--on a,b] [--off a,b] [--json]
appdyno emulator lean <avd> [--keep a,b] [--undo]
appdyno emulator features [avd|serial] [--on a,b] [--off a,b] [--json]
appdyno doctor [--serial S]
appdyno ios build [--no-fetch]
appdyno ios team [id] [--forget]
appdyno push setup apns|fcm [--forget]
appdyno passcode set|forget|status [--device S]
appdyno figma token [--forget]
appdyno figma status
appdyno figma forget --cache
appdyno tools install [adb|bundletool] [--accept-license]
appdyno tools accept-license
appdyno bench --serial S [--n 50] [--out file] [--max-load N]
appdyno mirror [open] [--device S]... [--all [--watch]] [--max N] [--detach] [--quality auto|high|standard] [--codec h264|hevc] [--wifi] [--no-input] [--headless] [--pair] [--seconds N] [--takeover] [--record file.mp4] [--focus] [--allow-devices RE]
appdyno mirror close|status|stats
appdyno pair [address code] [--device S] [--forget]
appdyno hub [--focus] [--allow-devices RE]
appdyno debug stacks|break|clear|wait|variables|evaluate|over|into|out|continue|detach [place] [--device S] [--app A] [--when C] [--hits N] [--frame N] [--seconds N]
appdyno perf compare|baseline|budget [--app A] [--scenario S] [--device-class C] [--last N] [--replace] [--kind K] [--max N] [--min N] [--format text|json|junit] [--inconclusive fail|pass] [--min-samples N] [--measurements dir]
appdyno perf why|reference [--app A] [--scenario S] [--device-class C] [--device S] [--dsym path] [--format text|json|junit] [--inconclusive fail|pass] [--min-samples N] [--measurements dir] [--share]
appdyno perf comment --out file [--app A] [--scenario S] [--device-class C] [--min-samples N] [--measurements dir]
appdyno perf functions --from pm-a --to pm-b [--measurements dir]
appdyno perf prune [--limit-gb N] [--dry-run]
appdyno timeline --app A [--device S] [--flow file] [--seconds N] [--dir dir] [--full-urls]
appdyno flight --app A [--device S] [--seconds N] [--dir dir] [--full-urls]
appdyno measure --app A [--device S] [--scenario name] [--gate [--inconclusive fail|pass] [--min-samples N]] [--dir dir] [--marks both|log|stdout|off] [--until-stopped] [--wait S] [--measurements dir] -- command [args]
appdyno perf dashboard [--app A] [--out dir] [--open] [--measurements dir]
appdyno perf survey --app A [--device S] [--measurements dir] [--share]
```

### Options of `appdyno test`

| option                     | what it does                                                                                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--device pool:ios`        | takes a free device of [the pool](flow-runs.md#the-pool). `pool:android` and `pool` work too                                                                          |
| `--install build`          | installs an `.apk`, an `.ipa` or a `.app` on each device before its files: give it once for each platform. [A phone in the cloud](../guides/cloud-phones.md) needs it |
| `--wait S`                 | how long to wait for a device in use. A pool waits 300 s if you do not say; a named device is refused at once                                                         |
| `--retries N`              | runs a failed file again: see [Retries](flow-runs.md#retries). With `--fail-on-flaky`, a pass on a retry exits 1                                                      |
| `--parallel`               | runs the files on several devices: see [Lanes](flow-runs.md#running-in-lanes). `--each-device` runs every file on each                                                |
| `--shard i/n`              | runs one part of the files in a CI job. `--timings` balances the parts by an earlier run                                                                              |
| `--video on-failure`       | keeps a [video](flow-runs.md#video) of each file that failed. `always` keeps all                                                                                      |
| `--sarif`, `--junit`       | where to write a report for [code scanning](flow-runs.md#code-scanning), and where the JUnit file goes                                                                |
| `--pr-body`, `--no-report` | where the pull request text goes, and only `run.json` and JUnit                                                                                                       |
| `--no-annotations`         | prints no annotations in a GitHub Actions job                                                                                                                         |
| `--no-setup`               | runs each file's own steps alone, on the app as it stands: for a file you are debugging                                                                               |
| `--update-baselines`       | saves the [pictures](flow-files.md#pictures) and [accessibility baselines](../guides/accessibility-baseline.md) in place of comparing                                 |
| `--measure`                | measures each step, and judges it: see [A journey](flow-runs.md#a-journey-measured-and-gated)                                                                         |
| `--remeasure N`            | how often an undecided file is measured again: once if you do not say, 3 at most, `0` never                                                                           |
| `--record-network`         | saves the server's answers beside the file, as [a recording](flow-network.md#a-runs-network-recorded-and-replayed)                                                    |
| `--replay-network`         | runs each file on its recording, with no server                                                                                                                       |
| `--scenarios offline,slow` | runs each file once in each [scenario](flow-network.md#scenarios)                                                                                                     |
| `--faults`                 | runs each file again with each endpoint [broken](flow-network.md#faults): the first 3, or `--fault-budget`, up to 50                                                  |

- In a folder, `test` runs `_setup.flow` before each flow and `_teardown.flow` after it. A file whose name starts with `_` is not a test of its own.
- It runs a flow's `prepare` commands and the project's `cleanup` without asking, and prints each first: see [Preparing data](flow-files.md#preparing-data).
- Ctrl-C ends the run, and puts back what appdyno changed on the device.
- The pool names and `--wait` work on every tool command. `run-flow run` and `run-flow test` also take `--devices`, 2 to 4 serials with commas between them: the file runs on each at once.
- With `--update-baselines`, a flow that acts on an `!ambiguous` step before a `visual` step is refused, and none of its pictures is saved. Where the project keeps `.appdyno/network-baseline.json`, the shapes of the JSON answers are saved too: see [Answers that change shape](flow-network.md#answers-that-change-shape).

## Server options

`appdyno mcp [flags]`. Most flags have a variable too, for a client that sets only the environment.

What the server may touch:

| flag                 | variable                  | what it does                                                                                                                               |
| -------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `--device S`         | `APPDYNO_SERIAL`          | the device to use: an adb serial, a simulator's id, an iPhone's UDID or its name                                                           |
| `--app A`            | `APPDYNO_APP`             | the app to use, by its bundle or package id                                                                                                |
| `--allow-devices RE` | `APPDYNO_ALLOW_DEVICES`   | only devices whose serial, UDID or name matches                                                                                            |
| `--allow-apps a,b`   | `APPDYNO_ALLOW_APPS`      | only these apps: a touch, a key or a link that would reach another is refused                                                              |
| `--allow-urls RE`    | `APPDYNO_ALLOW_URLS`      | only links that match. They open without asking                                                                                            |
| `--allow-write DIR`  | `APPDYNO_ALLOW_WRITE`     | one more folder a tool may write in. The variable takes several, as `PATH` does                                                            |
| `--no-other-apps`    | `APPDYNO_NO_OTHER_APPS=1` | the AI touches only the app it selected. Without it, it may use any app and the home screen. Every screen can be read either way           |
| `--no-home`          |                           | blocks the keys that leave the app, and Settings                                                                                           |
| `--no-passcode`      | `APPDYNO_NO_PASSCODE=1`   | saves no device passcode, and unlocks no device with one                                                                                   |
| `--toolsets`         | `APPDYNO_TOOLSETS`        | lists only these [groups of tools](tools.md#listing-only-some-tools), as in `core,network,perf`                                            |
| `--locked`           |                           | for CI or a shared Mac: refuses what may lose data, and starts only with all three allow lists: see [SECURITY](../../SECURITY.md#--locked) |

Nothing asks a person first. What each of these changes:

| flag                  | variable                  | what it does                                                                                                                                           |
| --------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--ask`               | `APPDYNO_ASK=1`           | asks a person before what loses data, runs a project's own scripts, sends a request again or acts on the device's power: see [What asks](approvals.md) |
| `--allow-data-loss V` | `APPDYNO_ALLOW_DATA_LOSS` | with `virtual`, what loses data is done on simulators and emulators, and on a phone refused, or asked with `--ask`. `all`, or no flag: on every device |
| `--allow-power V`     | `APPDYNO_ALLOW_POWER`     | the system's own power, emergency and erase controls, and placing a call: `virtual`, or no flag, on simulators and emulators; `all` on phones too      |

What a person allows besides:

| flag                        | variable                            | what it does                                                                                                                                        |
| --------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--allow-build`             | `APPDYNO_ALLOW_BUILD=1`             | what runs on this Mac: `manage_app build_and_run` in a folder the server may write in, `debug_app evaluate` on a simulator, a launch's `DYLD_…` env |
| `--allow-cloud`             | `APPDYNO_ALLOW_CLOUD=1`             | a phone of [BrowserStack or TestMu](../guides/cloud-phones.md), billed by the minute                                                                |
| `--accept-install-warnings` | `APPDYNO_ACCEPT_INSTALL_WARNINGS=1` | passes a Play Protect warning, and quotes it in the answer                                                                                          |
| `--no-install-consent`      | `APPDYNO_NO_INSTALL_CONSENT=1`      | the other way: a person answers every prompt a phone shows on an install                                                                            |

In CI, use `virtual`. With `--allow-power all`, a touch on a phone's power-off, emergency-call or erase screen goes ahead. Give it only for a test phone that holds nothing you need. Over `--http` nobody can be asked: what loses data, runs scripts or acts on the power is refused unless its flag is given, `--allow-build` for the scripts.

How it behaves:

| flag                    | variable                 | what it does                                                                                                          |
| ----------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `--silent`              | `APPDYNO_SILENT=1`       | no sound and no macOS notification when a person is needed                                                            |
| `--quiet`               | `APPDYNO_QUIET=1`        | tells nobody that a device waits for Face ID, a passcode or a purchase. The answer still says so                      |
| `--share`               | `APPDYNO_SHARE=1`        | uses a device another appdyno process holds                                                                           |
| `--takeover`            |                          | stops another tool that holds UI automation on Android                                                                |
| `--animations off`      | `APPDYNO_ANIMATIONS`     | turns an Android device's animations off while it is driven                                                           |
| `--no-fetch`            | `APPDYNO_NO_FETCH=1`     | builds the simulator's iOS runner on this Mac, and never fetches it. The variable also has `demo` fetch no sample app |
| `--pool-max N`          | `APPDYNO_POOL_MAX`       | makes one more device when no pool device is free, up to N of a platform                                              |
| `--measurements dir`    |                          | where measurements are kept: `measurements` in the state directory if you do not say                                  |
| `--trace-limit-gb N`    | `APPDYNO_TRACE_LIMIT_GB` | what [kept traces](perf.md#kept-traces) may take, 10 if you do not say                                                |
| `--flight-seconds N`    | `APPDYNO_FLIGHT_SECONDS` | how much the [flight recorder](perf.md#the-flight-recorder) keeps, from 20 to 120 s                                   |
| `--full-urls`           | `APPDYNO_FULL_URLS=1`    | keeps a request's query in a timeline. Secrets stay hidden                                                            |
| `--proxy-address IP`    | `APPDYNO_PROXY_ADDRESS`  | the network proxy listens on this address of the Mac too, for a device you point at it by hand                        |
| `--proxy-client IP`     | `APPDYNO_PROXY_CLIENT`   | the one device that may connect there. `--proxy-address` is refused without it                                        |
| `--http 127.0.0.1:PORT` |                          | serves over [HTTP](#over-http) in place of stdio. No variable turns it on                                             |

- An iPhone needs neither proxy flag: the Mac app [pairs it with a QR code](network-sources.md#an-iphone-over-wi-fi).
- With no `--takeover`, the tool that holds a device is never stopped. The error names it, and gives the command that stops it.
- `--pool-max` makes nothing under `--locked` or `--allow-devices`.
- `--no-other-apps` is also a switch in the Mac app: **Settings › General › Use other apps**. It is on until you turn it off, and holds every server on this Mac. A server started with `--allow-apps` goes by that list instead.
- `--ask` is one too: **Settings › General › Ask me before data is lost or a build runs**. It is off until you turn it on, and `--ask` on a server asks whatever it says.
- `--no-home` does not see where a touch by x and y goes. `--allow-apps` does, and refuses one that would leave the app.
- With no `--allow-urls`, every deep link opens without asking. One that places a call is refused on a phone, and with `--ask` one that acts by itself asks: see [Links that ask](approvals.md#links-that-ask).

### Writing an allow list

`--allow-devices` and `--allow-urls` are JavaScript regular expressions, and they match anywhere in the text. Anchor them, or they let in more than you meant:

| pattern                             | what it lets in                                                                               |
| ----------------------------------- | --------------------------------------------------------------------------------------------- |
| `'https://staging.example.com'`     | also `https://staging.example.com.evil.test/` and `evilapp://x?u=https://staging.example.com` |
| `'^https://staging\.example\.com/'` | only that host. The `/` ends its name                                                         |
| `'^emulator-5554$'`                 | that emulator                                                                                 |
| `'^emulator-'`                      | every emulator                                                                                |

An empty list would let everything in, so the server refuses to start with one. So it does with a pattern that matches the empty text, as `"$A|$B"` does when one of the two is not set.

### Settings that have only a variable

Folders and secrets:

| variable                    | what it sets                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `APPDYNO_STATE_DIR`         | the state directory: `~/Library/Caches/appdyno`. On Linux `$XDG_STATE_HOME/appdyno` or `~/.local/state/appdyno`                      |
| `APPDYNO_TRACES_DIR`        | where traces are written: `traces` in the state directory. `perf prune` leaves another folder alone                                  |
| `APPDYNO_TOOLS_DIR`         | where fetched tools are kept: `~/Library/Caches/appdyno/tools`. On Linux `$XDG_CACHE_HOME/appdyno/tools` or `~/.cache/appdyno/tools` |
| `APPDYNO_PERF_DIR`          | where baselines and budgets are kept: `.appdyno/perf` in the working directory, or in your home folder for the hub                   |
| `APPDYNO_SECRETS=a,b`       | values never shown back or put on the clipboard                                                                                      |
| `APPDYNO_SECRETS_FILE=path` | the same from a file, one to a line, for a value with a comma. The server does not start if it cannot read it                        |
| `APPDYNO_HTTP_TOKEN`        | the token `--http` asks for, 32 characters or more. If not set, one is made and printed                                              |

Devices and builds:

| variable                           | what it sets                                                                                                          |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `APPDYNO_IOS_TEAM`                 | the Apple team that [signs the iPhone runner](../guides/iphone.md#signing-by-a-team), before the one `ios team` keeps |
| `APPDYNO_IOS_PROFILE`              | a provisioning profile for that runner, with `APPDYNO_IOS_KEYCHAIN` and `APPDYNO_IOS_KEYCHAIN_PASSWORD`               |
| `APPDYNO_FULL_SIMULATORS=1`        | makes new simulators and emulators full, not [lean](virtual-devices.md#a-lean-simulator)                              |
| `APPDYNO_KEEP_FEATURES=siri,sound` | keeps those [features](virtual-devices.md#single-features-on-or-off) on in the lean devices it makes                  |
| `APPDYNO_EMULATOR_ARGS`            | flags for an emulator that `manage_simulator` [starts](virtual-devices.md#starting-a-simulator-or-emulator)           |
| `APPDYNO_EMULATOR_FIRST_PORT`      | the first port to try for such an emulator: 5554                                                                      |
| `APPDYNO_KEEP_AGENT=1`             | leaves the Android agent on a phone at the end, for a faster next start: about 6 s on HyperOS                         |
| `APPDYNO_ANIMATION_WAIT=0`         | an iOS touch does not wait for the app's animations to end                                                            |
| `APPDYNO_FAST_TAP=0`               | the iOS runner taps the slower way, by XCUI. It takes about twice as long                                             |
| `APPDYNO_HOST_VIRTUAL=0`           | trusts the load of a virtual Mac: see [What load keeps out](perf.md#what-load-keeps-out)                              |
| `APPDYNO_NO_ANNOTATIONS=1`         | the same as `test --no-annotations`                                                                                   |

A build of your own in place of the package's:

| variable                      | what it sets                                                             |
| ----------------------------- | ------------------------------------------------------------------------ |
| `APPDYNO_ANDROID_AGENT`       | the Android agent's `.apk`                                               |
| `APPDYNO_IOS_PRODUCTS`        | a folder with the iOS runner built for a simulator, and its `.xctestrun` |
| `APPDYNO_IOS_DEVICE_PRODUCTS` | the same for a phone                                                     |
| `APPDYNO_TRACE_PROCESSOR`     | the `trace_processor_shell` that reads Android's traces                  |

### When the server ends

It ends when its client closes stdin or stops reading, and at SIGTERM, SIGINT or SIGHUP. What it changed on a device then goes back, even if the client kills it. That can take some 5 s, so a check right after may still read the changed value.

### Over HTTP

`--http` is for a client that cannot start a program on this Mac. It is off unless you give it, and it listens only on this Mac. Anything further needs a tunnel that you run.

**Whoever has the address and the token drives your devices**, and reads and writes files here where a tool takes a path. Read [Clients in a browser](../guides/clients.md#clients-in-a-browser) before you open one.

- The token goes in the header, `Authorization: Bearer <token>` on `/mcp`. A client with no field for a header uses `/mcp/<token>`, which shows in a tunnel's logs.
- It is set by `APPDYNO_HTTP_TOKEN` and not by a flag, as a flag would show in `ps`.
- One client at a time: once it has called a tool, it holds the server until 10 minutes after its last call. Another is refused with a 409 that names it.
- A request with another site's `Origin` is refused with 403. A broken connection stops its call.
