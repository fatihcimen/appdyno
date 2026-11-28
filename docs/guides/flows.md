# Flows

[Türkçe](flows.tr.md)

What an agent does once can run again with no model, on this device or another, and in CI.

```sh
appdyno run-flow record           # or the run_flow tool, action record: every action from here on is logged
appdyno tap-screen --json '{"selector":{"text":"Form"}}'
appdyno run-flow stop login.flow  # saves the flow, and prints it with any step to look at
appdyno run-flow run login.flow --param PASSWORD_INPUT=... --from 3
appdyno test flows/ --tag smoke --env-file ci.env --retries 1 \
  --device emulator-5554 --device <udid> --artifacts out --junit out/junit.xml
appdyno run-flow export login.flow > login.yaml
```

A flow is a text file, one step per line:

```text
app dev.appdyno.fixture
tag smoke login
param NAME
secret PASSWORD_INPUT

stop
launch
tap role=button text="Form"
type "${NAME}" id=name_input replace
type "${PASSWORD_INPUT}" id=password_input
tap id=submit
assert id=result check=text equals="Sent: ${NAME}"
tap id=add_button index=1 !ambiguous
```

| step                                                                                                                               | runs                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `launch [app] [language=] [arg=] [env=] [probe]`, `stop [app] [background]`                                                        | `launch_app`, with `args` or `env` for `arg=` or `env=`, `manage_app stop` |
| `tap`, `long_press [durationMs=]`, `double_tap`                                                                                    | `tap_screen`, with `holdMs` or `count: 2`                                  |
| `type "text" [target] [replace] [submit]`                                                                                          | `type_text`                                                                |
| `press_key back [count=]`, `swipe up [target] [distance=] [durationMs=] [exact]`, `scroll_to <selector> [direction=] [maxSwipes=]` | `press_key`, `swipe_screen`, with `until` for `scroll_to`                  |
| `wait_for <selector> [gone] [timeoutMs=]`                                                                                          | `check_element` with `timeoutMs`                                           |
| `wait 5000`                                                                                                                        | the run's own: that many ms, 1 to 15000, with no condition                 |
| `assert <selector> [check=] [equals=] [min=] [max=] [expect=false] [timeoutMs=]`                                                   | `check_element`; `check=count` is the run's own read                       |
| `open_link "url"` or `open_link settings=`, `set_location 41.0 29.0`, `alert allow`, `hide_keyboard`                               | `open_link`, `set_device`, `answer_alert`, `press_key`                     |
| `screenshot home`, `visual home [tolerance=] [mask=]...`                                                                           | `take_screenshot` with `file`, `check_screen`                              |
| `setting dark_mode on [app=]`, `setting shake`, `setting restore`, `setting orientation landscape_left`                            | `set_device`                                                               |
| `mock api.example.com/items* status=503 [body=] [fail=] [to=] [set=] [delayMs=]`                                                   | `capture_network` with `mock`                                              |
| `request "/v1/profile" [method=] [status=] [has=] [timeoutMs=]`                                                                    | `capture_network` with `check`                                             |
| `network strict`, `network strict off`                                                                                             | `capture_network` with `strict`                                            |
| `run shared/login.flow`                                                                                                            | that file's steps, in place                                                |
| `drag <target> to="120,640" !coordinates [holdMs=] [durationMs=]`, `drag <target> to="id=bin"`                                     | `swipe_screen` with `to`                                                   |
| `push alert title="Hi" [body=] [image=] [data=key=value]... [payload=] [app=]`                                                     | `send_push`                                                                |
| `web_click "#pay" [page=]`                                                                                                         | `inspect_app` with `web_click`                                             |
| `clipboard "text"`, `clipboard equals="text" [timeoutMs=]`, `clipboard contains="text"`                                            | `set_device` with `clipboard`; a check is the run's own read               |
| `notification contains="Order shipped" [timeoutMs=]`                                                                               | the run's own read, as `read_logs` with `source: notifications` reads      |
| `audit [types=] [max=]`                                                                                                            | `check_screen` with `accessibility`                                        |
| `only ios <step>`, `only android <step>`                                                                                           | that step, on that platform alone                                          |
| `prepare seed-user [gives=NAME]...`                                                                                                | the project's own command of that name: [Preparing data](#preparing-data)  |

A selector is any of `id=`, `role=` and `text=`, with `index=`, from 0, to pick one of several matches, never alone; text matches as it does in the tools. `launch` takes a `language=`, an `arg=` for each argument, an `env=NAME=value` for each variable and `probe`, as `launch_app` takes `language`, `args`, `env` and `probe`. `stop background` ends the app as the system ends one in the background, as `manage_app stop` with `background` does. `assert`'s `check=` is `check_element`'s, `exists` unless given, or `absent`, `text`, `enabled`, `checked`, `selected`, `focused` or `moves`, and `count`, the run's own.

A `#` starts a comment, to the end of its line. Where a step takes a target, `tap`, `long_press`, `double_tap`, `type`, `swipe` and `drag` also take `x= y=` with `screen=` and `!coordinates`, which a recording writes where nothing names the place. A `ref=` is refused, as a ref names an element for one session only. Four flags mark a step to look at: `!ambiguous`, `!coordinates`, `!running` and `!review`, each explained in [Recording](#recording). `as=checkout.submit` names a step, for a measure: see [A journey, measured and gated](#a-journey-measured-and-gated).

## Recording

A recording logs each action that succeeded, with a selector that finds its target alone on that
screen at that moment: the id, else role and text, else text. A control and its own text inside it are
one target there, as they are to a tap. Refs never reach the file. A touch or typing by a selector is written for the
element the action itself found and touched, on the read it found it on: a read of the recording's own a moment before
could name another, as a panel that a result's title had not come into yet. What nothing
finds alone keeps its index and is flagged `!ambiguous`. Only a point on no element, a slider or a large
area stays as coordinates, flagged `!coordinates` with the screen size they hold for; a screen of another
size refuses that step. A role is kept when both platforms name it alike (`button`, `textField`...), and
Android's own ids (`android:id/button1`) are not kept. An action with no step (a pinch or free paths of `swipe_screen`, a script run by `inspect_app` `web_eval`)
is written as `unrecorded "..."`, where a replay stops, so that it cannot pass without it. Its own answer says so at once, in a line that begins `not recorded:`. A `swipe_screen` with `to` is `drag`, from its target to where it was let go: an element where the call named one that a selector finds alone, else a point, flagged `!coordinates` with the screen size. A `send_push` that sent something is `push` with its type and fields, and one that only listed the types is nothing. A `set_device` `orientation` is `setting orientation`, put back with the settings a file changed. An `inspect_app` `web_click` is `web_click` with its CSS selector, and with `page=` where the call named a page by its title or URL. A `set_device` `clipboard` with a value is `clipboard`, and a read of it is nothing. A `check_screen` `accessibility` is `audit` with `max=` at the count it found, flagged `!review`, because that count is what the screen held, not what it should hold: set it. A `capture_network` `mock` that sets rules is a `mock` line for each, one with `from` or `unmatched` a `mock from=` or `mock unmatched=` line, `strict` a `network strict` line and a `check` a `request` line; one that changes a rule by its id (`rule`) and its other actions that change something, as `start` and `throttle`, are written as `unrecorded`. A `set_device` given a value is `setting`, as are `shake` and `memory_warning`, which need none, and its `restore` is `setting restore`; a `manage_app stop` with `background` is `stop background`; a `check_screen` `visual` is `visual` with its tolerance and masks, which a replay compares with the flow's own baselines, so run it once with `--update-baselines`; a `take_screenshot` saved to a file is `screenshot` with the file's name; a `transfer_files` `media` is `setting media` with its file. A measure is the agent measuring, not the journey: what it did to the screen stays, as the plain steps that do the same (`measure_performance launch` cold: `stop`, `launch`; `measure_performance scroll`: its swipes), and it stops no replay. A `launch_app` that started the app is written as `stop`, `launch`, so that a replay starts it anew too; one that brought a running app to the front is `launch !running`, as a replay goes on from the screen the app is on then. A `launch_app` with a `language` is `launch language=tr`, so that a replay launches the app in it too; it restarts the app, so it is not flagged. A `launch_app` with `restart`, `args` or `env` stops a running app before it starts it, on every platform, so it is written as `stop`, `launch` with its arguments and environment, whether the app ran or not. A `launch_app` with `probe` is `launch probe`, after a `stop` where the probe started the app anew. `run_flow stop` and
`run_flow save` list every step to look at, and say so where the app ends on another screen than the recording began on (`look at the end: …`): an app that opens on its last screen, as NetNewsWire does, begins a replay there, and `fresh clear` among the flow's first lines starts it anew, from a recording begun on its first screen. Where the first step is `launch !running`, its own line says it, as it tells already that a replay begins where the app is: `look at step 1: running: …`, with both ways to start anew, and a `fresh clear` line the one for an app that reopens its last screen. The Mac app's save says it too.

A value the agent typed or read becomes a parameter by `params` on `run_flow record`, `stop` or `save` (`--param NAME=Grace` on the command line): in every step that typed or read it, before or after, it becomes `${NAME}`, declared `param NAME`, and `run_flow run` takes its value in `params`. A name no recorded step holds is refused at `stop` and `save`. `stop` with `file` saves as `save` does, and `save` writes the last recording again. `save` writes the file inside the folder the server runs in, its state folder's folders for what tools make or a folder `--allow-write` names, as `export` `to` does: a path elsewhere, or one a link leads out of them, is refused, and so is a file that is there, unless `overwrite`. It answers with the file it wrote.

## Secrets

Text typed into a password field, and text in `APPDYNO_SECRETS`, become a `secret` by name:
the field's id in capitals (`PASSWORD` for a field with none), or `SECRET_1` for the first of `APPDYNO_SECRETS`. From then on the same text anywhere else,
such as a label that shows it back, becomes that name too. The file never holds a value. Neither does the
recording kept between commands, which holds a salted digest. A name is capitals, digits and `_`, as `MY_NAME`. `param` and `secret` values come from
`--param` (`params` in the tool), then `--env-file` (`envFile`; `NAME=value` lines, as a `.env` file has them, kept out of the repository by you), then, on the command line and in the library, the environment variable of that name; `$${` is a literal `${`. A server takes nothing from its own environment, which is no flow's to type, and hides each value a run took from an env file or the environment, as a secret, from then on: a value given in the call is the caller's own. A secret
is hidden from a replay's answers, report and saved tree. A screenshot shows what the screen shows, so a
secret typed into a plain field can be seen in it.

## Replay

A replay runs each step through the same operation an agent calls, with its settle: the wait until the screen has held still for 200 ms, at most 3 s. A target must hold its
place for 300 ms before it is touched, because a list still coasting takes a touch as "stop". A target gets 10 s to
come, an `assert` 10 s to hold (`timeoutMs=` changes it); then the run stops. A second try or a near match would be a guess. A failure gives `file:line`, the step number, the nearest candidates and the screen. Several
matches refuse too. A step during which the app died fails with the crash's reason. A flow's lines are all
checked before its first step acts, and a missing value is refused by name before anything runs. Each step's
time from action to settled is in the answer and the report: the device's own time for a tap or a key, all of
the step for `launch`, `open_link` and `scroll_to`.

A system prompt is asked once, so an `alert` step that finds none open passes, and a file recorded on the run that answered it replays on the next. An app's own sheet of a first start, as a welcome page, is a screen as any: a tap on it fails a run where it did not come, and [`fresh clear`](#setup-and-teardown) makes it come each time.

## One file for two platforms

`only ios` or `only android` before a step keeps it to that platform. Alone on a line it opens a block that `end` closes, and before a `run` it keeps every step of that file:

```text
launch
only ios tap text="Allow Once"
only android
  press_key back
  tap text="While using the app"
end
only android run shared/android-intro.flow
```

On the other platform the step is skipped: nothing of it reaches the device, it needs no value and no baseline, it keeps its number, and its line in the results reads `skipped, ios only`. The device decides, never what the screen shows, so the same file takes the same path on every run on one platform. A flow with no step left for the device's platform fails, as nothing ran. A file run for one platform may not hold a step for the other. An `alert` passes when no alert is up, as a prompt comes only once; beyond that there is no optional step, no repeat and no retry inside a flow, and no condition on what the screen shows: each would let a run pass by a path nobody wrote.

## Counts, the clipboard, a notification and an audit

Four checks beyond an element's own:

```text
assert id=row_name check=count equals=3
assert role=button text="Add" check=count min=1 max=20
clipboard "TR33 0006 1005"
clipboard equals="TR33 0006 1005"
clipboard contains=0006 timeoutMs=2000
notification contains="Order shipped" timeoutMs=8000
audit
audit types="contrast,hitRegion" max=2
```

`check=count` counts every element the selector names on the screen as read (rows scrolled out of a lazy list are not there), and holds the count to `equals=` or between `min=` and `max=`; an `index=` is refused. `clipboard` with a text puts it on the device's clipboard, as `set_device` with `clipboard` does, which refuses a secret. With `equals=` or `contains=` it checks what the clipboard holds. Both checks wait as an `assert` does, 10 s unless `timeoutMs=` says otherwise, and fail with `CHECK_FAILED`, saying how many matched or what the clipboard held, a secret hidden. A real iPhone's clipboard cannot be read, so the check fails there in the device's own words. `notification` waits, as they do, for the app to show a notification whose title or text has `contains=`, on an Android device, as [`read_logs` with `source: notifications`](../reference/tools.md#notifications) reads them; a dismissed one does not count, and the failure names what the app shows. `audit` runs the screen's accessibility audit, as `check_screen` with `accessibility` does, and fails when it finds more issues than `max=`, 0 unless given, or when the audit was cut short; the failure lists the first of them. `types=` names the kinds, by commas. The count, the clipboard check and the notification check are the run's own reads of the device: the tools have no such check.

## Running flows in CI

`appdyno test` runs files or directories of `.flow` one at a time on each `--device` in turn, or in [lanes](#running-in-lanes) with `--parallel`; `run_flow` `test` does the same from an agent, on the selected device, or with `devices` on several devices the session holds, at the same time, to one report. After a failure it goes on to the next file. It exits 1 if the run's verdict is FAIL or if there was nothing to run. With `--measure` it exits 3 when nothing failed and the gate could not decide a measured file: see [A journey, measured and gated](#a-journey-measured-and-gated). Assertions are steps. `--share` drives a device another process holds, and `--measurements dir` keeps what `--measure` reads there. What it leaves under `--artifacts` (default `appdyno-artifacts`) is [the run's report](#a-runs-report).

## A run's report

A run ends in one verdict, PASS or FAIL. The verdict is FAIL when a file failed or did not run, when a teardown or the project's cleanup failed, when appdyno could not put back what a file changed, when `--fail-on-flaky` met a flaky file, or when the gate calls a file measured with `--measure` slower, which reads `because: 1 measured slower`. A run that failed nothing where the gate could not decide a measured file reads INCONCLUSIVE in its first line, on its page and in its pull request text, and exits 3. A device that would not open leaves each of its files not run, not failed: the line reads `NOT RUN emulator-5554 login.flow` with what kept the device from opening, the counts end `, 2 not run`, and the run goes on to the next device. The run leaves these in its artifacts folder:

| file               | what                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `verdict.txt`      | The first line is the verdict and the counts, as `FAIL: 38 passed, 1 flaky, 1 failed on 2 devices in 6m12s`. A failed run's next line starts with `because:`. Then comes a line for each measured file the gate called slower or could not decide, or passed only once measured again, with its first reason and what measuring again did, and a line for each file that failed, did not run, was flaky or left a teardown or a cleanup failed: its device, its error, its picture's path and the command that runs it alone. After 30 such lines it says how many more the page has |
| `index.html`       | One page for the whole run: the verdict, the app, the commit and the devices, what the folder holds, every file against every device, then each file to look at with its step, its error, its picture and the command that runs it alone. Files that passed are folded                                                                                                                                                                                                                                                                                                               |
| `run.json`         | The record the other files are written from. It is kept after each file, so a run that is killed leaves what it finished                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `junit.xml`        | A suite per device and a case per file, with a case of its own for a teardown or a cleanup that failed and for a measured file's gate that did not pass. `--junit` puts it elsewhere                                                                                                                                                                                                                                                                                                                                                                                                 |
| `pr.md`            | The verdict, the files to look at, the commit, the devices and the rerun commands as Markdown, for a step of your CI to post on a pull request. `--pr-body` puts it elsewhere                                                                                                                                                                                                                                                                                                                                                                                                        |
| `<device>/<file>/` | What a failure left: `screen.jpg` or `screen.png`, `screen-marked.png`, `tree.json`, `log.txt` with the app's last 200 log messages, and `crash.txt` when the app crashed during the run; with `--video`, its video. A retry's files are under `attempt-<n>/`                                                                                                                                                                                                                                                                                                                        |

The record says what the run tested and on what:

- the commit and the branch, from git, and whether tracked files had changes;
- the repository's address, `origin`'s, with a user name or token before its host left out, as a CI checkout puts one there;
- the CI run, from the `GITHUB_*` variables where they are set;
- the versions of Xcode and adb the devices were driven through, asked once a run;
- each device's model and OS, and the conditions `locale`, `dark_mode`, `text_size`, `orientation` and `animations`, read once when the run opened the device, where one a device cannot tell is left out;
- for each file, the conditions appdyno had changed and not yet put back when the file began, and the setup files that ran before its first step;
- the installed app's version, and on Android its version code;
- each step's `as=` name, where it has one;
- for a file measured with `--measure`, its scenario and what the gate said of the run it kept, `pass`, `regression` or `inconclusive`, with its reasons, as `perf compare` would say it then, and where it was [measured again](#a-journey-measured-and-gated), how many goes and what that did.

The command that runs a file alone names the file, the device and the `--env-file`, and runs it as the run was asked: with `--no-setup`, with `--video` and its mode, and, for a file the run measured, with `--measure`, and `--iterations` and `--remeasure` where they were not the default. It never holds a value given by `--param`. The names are listed beside it, for you to set in the environment or in an env file.

The failure's picture is painted over where an element is a password field or holds a secret. It is `screen.png` when something was painted and `screen.jpg` when nothing had to be. When the step failed on an element the screen still shows, as a check of its text or a tap on it, `screen-marked.png` is the same picture, painted alike, with that element outlined in red, and the verdict, the page and the pull request text lead to it. A step whose target was not found has nothing to outline and no such file, and so has one that names several elements alike, as a count of them, unless its index picks one. Three things are not painted: text the app draws with no element behind it, a picture a `screenshot` step saved, and a video. When the screen cannot be read at the failure, no picture is kept. In the tree and the log lines, listed secrets and what looks like a credential are hidden. The page lists what the folder holds, so read that list before you send the folder to anyone.

`--video on-failure` records each go at a file with the device's own recorder, as [Video](evidence.md#video) says, from before its setup to after its teardown, and keeps the video of each go that failed beside its picture: `video.mov` from a simulator, `video.mp4` from an Android device, which records at 1 Mbps for it. The output, the record, the page and JUnit name it with the go's other files, and the page plays it. `--video always` keeps every go's, which the record names and the page leads to from the list of files that passed. A video is not painted over: anything the screen showed is in it, a password typed into a plain field included, so the page, `pr.md` and `test share` count the videos first, and `test share --zip` packs none until you say which. Starting and ending the recorder adds about a second to each file. Where the device will not record, another recording runs on it, or a video does not play, the run says so once and goes on with no video, and the file ends as it would have. Only a go's first 10 minutes are recorded, so a file that runs longer has its end, and its failure, out of its video. A measured run is not recorded, as the recorder's work would be in its numbers: `--video` with `--measure` is refused. Ctrl-C ends the run's session, which stops its recording and puts back what the run changed, and exits 130. The file it stopped keeps its video, on a phone too, where the session's end takes the agent off and the file's step fails with it.

JUnit names each of a failure's files in two forms, because the CI systems that show attachments read different ones: a property of the case called `attachment`, and a line `[[ATTACHMENT|path]]` in its `system-out`. The path is relative to the folder the command ran in. Each case also has the properties `appdyno.device`, `appdyno.commit` and `appdyno.rerun`.

A file measured with `--measure` whose gate did not pass has a case of its own beside the file's, named `login.flow (measure)`: a `<failure>` where the gate calls it slower, and `<skipped message="inconclusive: ...">` where it could not decide, as steps changed since the baseline. Its message is the gate's first reason and what measuring again did, as the verdict's line has them. The file's own case stays what its steps came to. A file a busy host kept from being measured did not run, and its own case is `<skipped>`, with its `inconclusive: host busy, ...` line, not a failure. `--inconclusive fail` or `pass` changes the exit code alone: JUnit keeps what the gate could not decide skipped, as `perf compare`'s does.

`--no-report` writes `run.json` and JUnit alone.

In the Mac app, Run Flows on the hub's Tools page runs the folder's flows, and when the run ends, passed or failed, its Open button opens the run's page in a window of the app; File → Open Report… opens a run's `index.html` there too, and any other page in the browser. What the page links to, as a tree or a log, opens in the app this Mac has for it, and its videos play in the page. The window's head says the verdict and has two buttons. **Share…** first lists what the folder holds, as `test share` says it, with a tick for videos, for logs and crash reports, and for screen trees: videos start unticked, as no video is painted over. It then packs a copy with `test share --zip` into this Mac's temporary folder, not beside the run, where it could be committed with the project, and hands it to the system's share sheet. **Run Again** lists the run's files on their devices, the ones to look at first, and runs the one you choose by the command its page shows for it, as the run was asked, into `appdyno-again` beside the run's folder; its page then takes the window. It refuses a command that names its file or its env file by a path from the folder the run ran in, as a run started in a terminal with a relative path writes, and a line it did not write itself, as one edited by hand. It also refuses a file whose project names a `prepare` or a `cleanup` in `.appdyno/test.json`, as those are commands that run on this Mac and a run's folder may be anyone's copy, and an env file outside the file's project: such a file runs again from a terminal there. A file that needs a value from the environment gets the app's, which holds nothing a terminal's shell sets: run with `--env-file`, the run's command names it, and Run Again reads it. Its Stop, as the Tools page's, is a Ctrl-C: the run puts back what it changed. A file its device kept from running says that it did not run, and is no failure; a lane's file whose device of the pool was shut down since is run once its device is booted, as [The pool](#the-pool) says. [Tools' Pool](../reference/mirror.md#tools-in-the-hub) starts a run in lanes from the hub, and opens its page as the run ends.

## Splitting a run across CI jobs

`--shard i/n` runs one part of the files and leaves the rest to other jobs: `appdyno test flows/ --shard 2/4` runs the second of four parts. The split reads nothing of the machine, so every job makes the same one. The selected files, after `--tag` and `--exclude-tag`, are put in the order of their paths under the folder they share and dealt in turn: the first to part 1, the second to part 2. A file's `_setup.flow` and `_teardown.flow` run around it in whichever part it falls to. The part is named in the first line of the output, in `verdict.txt`, on the page, in `run.json` and in JUnit, as the name of `<testsuites>` and as the property `appdyno.shard` of each case.

Dealt in turn, a part of long files takes as long as all the others. `--timings file` deals them by what each took before: the longest first, each to the part with the least time so far. The file is the `timings.json` that `test merge` writes, or a run's `run.json`; give every job the same one, as from the last merge on the main branch, and every job makes the same split. A file with no time in it counts as the middle of those that have one, so a new flow does not upset the split. A file of timings that cannot be read exits 2 before any device opens: it is never split by path instead, as two jobs that split two ways would run a file twice, or never. The first line of the output says how many of the files had a time.

A part that no file falls to runs nothing, opens no device and exits 0. That happens when there are more parts than files. A run that selects no file at all still exits 1. A `--shard` that is not `i/n`, with `i` from 1 to `n`, exits 2.

When every job has run, `appdyno test merge part-1 part-2 --out report` makes one run of their folders. It copies the files each failure left into `--out` and writes one `run.json`, `verdict.txt`, `index.html`, `junit.xml` and `pr.md` over them all, and `timings.json`, each file's time for the next split's `--timings`; `--junit` and `--pr-body` put `junit.xml` and `pr.md` elsewhere. A file that ran on several devices has the middle of their times, and a case that did not run has none. It exits 0 when the merged verdict is PASS and 1 when it is FAIL, and 3 when it is PASS and the gate could not decide a measured file, which `--inconclusive fail` or `pass` turns into 1 or 0, as with `test`: a file a busy host kept from being measured stays 3 under `pass`, as what was not run is no pass. The flag changes the exit alone, not the verdict nor JUnit. The merged verdict is FAIL when any part failed. It is also FAIL when a part of the split is not among the folders, because what never ran is no pass: the `because:` line names it, as `shard 2/4 did not run`, and JUnit fails it as a case of a suite `shards`. A merged folder merged again keeps it, and takes the shard once its folder is among them. Two jobs' emulators may have the same serial, and their files merge under it.

`merge` exits 2 and writes nothing when the folders cannot be one run:

- two of them hold the same file on the same device;
- two of them are the same part, or they are parts of different splits;
- they are of different commits. `--allow-mixed` merges those all the same.

## Running in lanes

`--parallel` runs the files in lanes, each a process of its own on a device of its own, and ends in one verdict: `appdyno test flows/ --device pool:ios:3 --parallel` runs three lanes, each on a free simulator of appdyno's pool, and `--device emulator-5554 --device emulator-5556 --parallel` runs one on each emulator. The lanes of one platform share the files: each takes the next file as it becomes free, so a long file does not hold the others up and no timings are needed. `--each-device` runs every file on each device instead, as a run across OS versions wants; it takes devices named by their serial, as the devices of a pool are alike. Without `--parallel`, `pool:ios:3` is refused; with it, a device named twice is, as a device is one lane.

Each line a lane prints comes whole, after the name of its device in brackets, as `[emulator-5554]   ok   login.flow (12 steps, 8412 ms)`, and before each file it says which it takes, as `[emulator-5554]   starting login.flow`; a lane of the pool is `[lane 2]` until it has leased its device. One lane at a time starts its device's agent on this Mac, as three runners started at once start slower than three in turn, and a lane that waits in line for a device of the pool holds no other up. On a simulator that turn ends once the simulator's helpers answer, which is at once, and the runner starts behind them at the first step that needs it, so the runners of two simulator lanes can start together. At the end the run prints a line for each lane, with its device, how long its lease took to boot it where it booted one, the files it ran, how long it waited in line and its device's memory at the peak, then the host's load at the start, at its peak and at the end, and its free memory at the lowest.

Each lane keeps what its failures left and its own `run.json` under `lane-<k>/` in the artifacts folder, and the run writes one `run.json`, `verdict.txt`, `index.html`, `junit.xml` and `pr.md` over them all. The record names each lane's device with its lane's number, and a device of the pool as one. A simulator or emulator lane's device holds `memMb`, the resident memory of its own processes in MB as its files began, at the peak and at the end, read from this Mac's process table every 5 s, and `pr.md` says the peak beside the device; shared pages count in each process, so the figure is compared only with itself. A lane ends with the run that started it, however the run ends, a stop of the run's process alone among them, and puts back what it changed as at a Ctrl-C. A lane whose process ends in the middle of a file leaves that file not run, `its lane, lane 2 on emulator-5556, ended while it ran it`, and the files it had not taken to the other lanes; with `--retries`, a lane still running takes that file once more. A lane that opens no device takes no file, and the run fails, naming it in `because:`, as the files it was there for may have run nowhere.

Lanes run at once, so they must not share an account a test changes. A value of `--param` or `--env-file` may hold `{lane}` and `{serial}`, which each lane replaces with its number and its device's serial: `--param USER=qa+{lane}@example.com`. Outside a parallel run `{lane}` is 1. Each lane hides the secrets the run hides, those of `APPDYNO_SECRETS` and `APPDYNO_SECRETS_FILE` and those a program gave in code, which reach it in a file of this user's alone, gone once the lanes end. `--update-baselines` is refused with `--parallel`, as two lanes would write one baseline.

`--shard i/n` and `--parallel` go together: the job's part of the files is taken first, then dealt to its lanes, and the merged record is that part, for `appdyno test merge`.

With `--measure`, a parallel run has two phases. First the lanes run the files that do not hold the tag `perf` (`--measure-tag T` names another). Then, once every lane has ended, the files that hold it are measured as journeys, one device at a time, each with the host to itself as [Performance](performance.md#one-measure-at-a-time) says, and kept under `measured/`. Both phases end in the one verdict and one exit code, 3 for a measured file the gate could not decide, as a file a busy host kept from being measured. A run where no file holds the tag says so and measures none. Without `--parallel`, `--measure` measures every file, as it always has, and `--retries` is refused with it either way.

## The pool

The pool is the simulators and emulators appdyno makes for lanes, listed in `pool/pool.json` in its state folder; its commands shut down and delete only those.

`appdyno pool up --ios 2 --from "iPhone 17"` brings the pool to two simulators up: those of it that are stopped are booted first, then clones of `--from`, a simulator shut down named by its id or name, are made and booted; an AVD too must be shut down the first time it is named. A clone carries the apps installed on the simulator it was made of, and is named `appdyno-pool-1`, `appdyno-pool-2` and on. It is in the default set, so Xcode and `xcrun simctl list` show it, as the runner reaches no simulator kept in a set of its own. `--android 2 --from Pixel_9` starts two instances of that AVD, each read-only on a port of its own: what a lane changes on one is gone when it stops, so each starts from the AVD as it was. A `--from` belongs to the count before it, and names a device of that count's platform, where a simulator and an AVD share the name; without one, what the pool's others were made of is copied again. `appdyno pool status` names each device, running or stopped, who holds it, who waits in line, and this Mac's free memory, load and cores (`--json` for a program, or `poolStatus()` in [the library](../reference/library.md)). `appdyno pool down` shuts the pool down and keeps the clones; `appdyno pool remove` deletes them, after a yes at the terminal or `--yes`. Both are refused whole, naming it, while another process holds a device of the pool.

A device takes this Mac's memory and a share of its cores, and a swapping Mac fails tests for no reason of theirs. `pool up` boots no more than its free memory holds, about 4 GB a simulator and 3 GB an emulator, nor more than one device up for each two cores, and says the numbers; `--force` goes past both. A clone is made only where the disk holds it grown to the size of what it was made of. `test --parallel` takes no more lanes than the cores allow, and `--force` goes past that too.

A lease of a pool name that finds no booted device free boots a stopped one of the pool, and the record and the run's last lines say how long that took. Over MCP no device is made unless the server was started with `--pool-max N` (`APPDYNO_POOL_MAX`): then a lease that finds none free makes one more like the pool's others, up to N of a platform. Under `--locked`, or with `--allow-devices`, none is made. Past this Mac's free memory, or one device for each two of its cores, a lease boots none and waits for a device to come free, or is refused with the numbers where none of the pool is up. A device of the pool named by its serial, as the line that runs a lane's file again names it, is booted the same way where it was shut down, and refused with the numbers past this Mac's room; one the pool no longer has is not booted.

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

`--zip file` packs the folder into one file, and the folder itself is not changed. `--without video,logs,trees` leaves those kinds out of the copy, where `logs` are the log lines and the crash reports. The copy's page, record, verdict and JUnit are written again, so they name no file the copy lacks, and the page says what was left out. A folder that holds a video is not packed until you say `--without video` or `--with video`, because a video is not painted. `appdyno test --video` puts videos there, and one something else put in the folder is counted too. A reproduction's folder keeps its own page in the copy, head and all, and is refused `--without logs` or `trees`, as that page holds them as text; its `repro.flow` goes as the reproduction's page shows it, with what the replay hid hidden, in a copy `--zip` or `appdyno test merge` makes, and the folder's own is left as it is. Neither copy takes a link it finds in a folder, to a file or a folder, as what a link leads to may be any file of this Mac: each says how many it left out.

`appdyno test comment <dir>` writes `pr.md` again from the folder's `run.json`, or to the file `--out` names.

## Mock rules

`mock` sets a rule for the app's requests on a simulator, and on Android in a debuggable build from Android 14, as `capture_network` with `mock` does, and the line after `mock` is the rule as that tool takes it:

```
mock api.example.com/v1/items* status=200 body=@items.json
mock api.example.com/v1/pay method=POST fail=timeout
mock "*.example.com" regex="/v\\d+/profile" query="lang=tr" status=404 body="{}" header="X-Test: 1"
mock cdn.example.com to=http://127.0.0.1:8080 delayMs=300
mock api.example.com/v1/me set="data.user.plan=premium" set="request X-Debug: 1"
launch
```

The first word is the request: a host, with a path after it, where `*` is any run of characters, or `*` alone for every request; `regex=` is a pattern for the whole path in place of one, `method=` one method, and `query=` pairs the request's query must hold, each `name=value` joined by `&` (a name alone is refused, as it would take only a request that gives it no value). `has=` is what the request's body holds, a value by its path where the body is JSON (`has=operationName=Cart`, `has=variables.items[0].id=7`) or any text of it, and `when="Name: value"` a header the request carries, with `*` in the value; each may be given more than once, and all must hold. So one GraphQL address answers each operation apart: `mock api.example.com/graphql has=operationName=Cart body=@cart.json`. A body sent as a stream is read for `has=` only up to 64 kB. Then what the rule does, one of five: an answer of its own (`status=`, 200 if left out, `type=`, a `header=` for each header, and `body=`, where `body=@file` is a file beside the flow, inside the folder the run started in); `fail=offline`, `timeout`, `reset`, `dns`, `tls`, `stall` or `cut` (what each does is in [Tools](../reference/tools.md#appdynos-network-proxy)); `to=`, another host the request is sent to; or `set=`, which lets the request go to its server and changes it and the real answer, a value in its JSON body, a header of either, its status beside it, as [Tools](../reference/tools.md#mock-rules) says; or `hold`, which holds each request it takes, and `hold=answer` its answer, until a person or an agent lets it go, or for `holdMs=` (30 s), as [Tools](../reference/tools.md#holding-a-request) says: in a run nobody watches, each request it takes waits that long. The host of `to=` is one on this Mac or its own network (`127.0.0.1`, `10.…`, `192.168.…`, `name.local`), as a request goes there with its cookies and tokens; any other needs the server started with `--allow-urls` naming it. A bare `to=localhost:8080` is `http://127.0.0.1:8080`: a local server seldom speaks TLS, and an app is let through to an address where a name may be refused. `delayMs=` waits before any of them, or alone before the real request; `times=` lets a rule run out, and `off` keeps it without effect. The first rule that takes a request wins.

Two patterns come up often. A request that fails once and then works, as a retry must survive, is one rule that runs out: `mock api.example.com/v1/pay fail=timeout times=1`. A run in which nothing leaves this Mac says so once: `mock unmatched=fail` fails every request no rule takes, as with no network, and the list marks each `[failed: no rule took it]`.

A run can replay what was recorded. `network` `read` with `save` keeps a capture's answers as a HAR file, and `mock from=checkout.har` makes a rule of each answer in it, the file found from the flow's folder: a request asked twice is answered as it was last, one asked with several queries has a rule for each, and the bodies are written to `appdyno-network/checkout/`, which is to be kept out of git as the HAR is. So `mock from=checkout.har unmatched=fail` runs a flow with no server, and fails it on the day the app asks for something the recording lacks. A HAR this tool saved has what names a credential hidden (`•••`), and that is what a rule made of it answers with: a login that must return a working token needs a rule of its own. At most 50 rules hold at once.

The rules go into the app by the network probe, so the first `mock` starts a capture by it where none runs, which restarts the app: put the `mock` lines before `launch`. A rule holds until its file has run, on a pass and on a failure, and then that rule alone is taken out: one set before the run, by an agent or in the Mac app, stays. The capture runs on until `capture_network` `stop` or the session's end. On a simulator only the app's own URLSession requests are taken: not a web view's, not a background session's, and the system still reads the Mac's network as it is; on Android, those of a client that asks the system's proxy, as [Tools](../reference/tools.md#the-probe-in-an-android-app) says. An iPhone, an Android before 14 and a build that is not debuggable refuse the step, and `appdyno test` prints the refusal's hint under its `FAIL` line.

## Requests that fail

While a capture by the network probe runs on a simulator, a step under which a request of the app's failed says so among its warnings, one line for each: `network: POST api.example.com/v1/pay 500 (id 44)`. A request counts when the server refused it (4xx, 5xx) or it failed on its way; one the app itself gave up does not.

`network strict` makes that a failure: from that line on, a step fails when a request got a 5xx or failed on its way and no rule made it, so a flow that passes on the screen while a call behind it broke does not pass. A 4xx, and what a `mock` rule answers or fails, stay warnings. `network strict off` ends it, and so does the end of the file. It starts a capture by the probe where none runs, which restarts the app, so put it before `launch`. A request is looked at when the step it happened under ends: one that fails later fails the next step, and says it came before it.

`request` passes when the app made a request that fits, and waits for one that has not come yet, 10 s unless `timeoutMs=` says otherwise: `request "/v1/profile" method=PUT status=2xx has="name=Grace"`. The first word is a part of the address; `status=` is one status, a class of them (`2xx`) or `failed`; `has=` is what the request's body holds, a value by its path in a JSON body (`user.name=Grace`, `items[0].id=7`) or any text of it, and `has="response: ok=true"` asks the same of the answer's body. `has=` needs a capture that keeps bodies: the one a `mock` or `network strict` step of the same flow starts keeps them, as does one that runs already once such a step has run, and a capture started by `network` `start` keeps them with `bodies`. Only requests since the run began count, so one from before it cannot pass the step, and a run whose capture cannot be read as it begins is refused, as are its steps on a capture that cannot be read later; a step under `network strict` fails then too. A miss names the request that came nearest and what of it differed: `nearest: PUT api.example.com/v1/profile 409 (id 52): 409, not 2xx`.

## Screenshots, visual checks and settings

`screenshot home` saves the screen as `home.png`: in `appdyno test` under `<artifacts>/<device>/<file>/`, beside what a failure leaves, and in `run_flow run` under `./appdyno-screenshots/`. A run again takes it anew.

`visual home` compares the screen with `baselines/home.png` in the folder of the flow's file, as `check_screen` `visual` does; a step of a file another flow runs looks in that file's folder. `tolerance=` is the percent of pixels that may differ, `0.1` unless given, and each `mask=` leaves a part out: `x,y,w,h` in tap units, or selector words, as `mask="id=clock"`, which fail the step where they name no element. The status bar is always left out. A `screenshot` or `visual` step first waits until the screen has looked the same for 500 ms, at most 5 s, as a fade into dark mode would otherwise be in the picture. A screen that differs past the tolerance fails the step, and the failure names the diff, where what differs is red, and the screen it read. `appdyno test` or `appdyno run-flow run` with `--update-baselines` saves each baseline in place of comparing. It saves none of a flow whose `visual` step comes after a step flagged `!ambiguous` that acts, as a `tap` does and an `assert` or a `wait_for` does not: that step may reach another element on that run, so the flow is refused before its first step, naming both lines. A flow whose baseline is missing is refused before its first step, saying so. A baseline is one screen size's: on a device of another size the step fails, saying both sizes, and `--update-baselines` on several `--device`s keeps the last one's.

`setting dark_mode on` changes a device setting as `set_device` does, with its names and values: `setting text_size accessibility-large`, `setting locale tr-TR app=org.example`, `setting biometric match`, `setting sms "Your code is 1234" title=5551234`, and with no value `setting shake` and `setting memory_warning`, which takes Android's trim level as its value. `setting location route.gpx` plays a GPX route, the file found beside the flow, as [Tools](../reference/tools.md#a-route-the-screen-reader-and-colour-filters) says. `setting restore` puts back every one changed. `setting media photo.jpg` puts a picture or a video in the device's gallery, as `transfer_files` `media` does, not `set_device`. `appdyno test` puts back what each file changed, a setting, a fixed location, or the screen's turn (an Android device's rotation lock, a simulator's turn itself), once the file has run, after each of its retries too, so that one file's dark mode is not the next one's. A measured file puts back after its iterations, not between them. What was changed before the run is left as it is. The photos and videos a `setting media` step added come out the same way where the device can take them out (an Android device or emulator); a simulator's Photos has no delete, and keeps them. What it cannot put back fails the run, though the file's own steps passed: the line reads `CLEANUP FAILED a.flow: put back failed: dark_mode (was off): …`, a case of its own named `a.flow (cleanup)` fails in the JUnit file, the file's case in `run.json` has `cleanup`, and the run exits 1. That file is not retried, and the files after it on that device do not run, as each would start from what it left: each is `not_run`, with `why` naming the file before it, a `NOT RUN` line and a failed case in JUnit. In [lanes](#running-in-lanes), that lane takes no more files, and the other lanes run them. A failed project `cleanup` stops no later file. `run_flow run` and the library's `replay` put back no setting, which the session's end does; what they take out after their steps is the mock rules their `mock` steps added, and where those cannot be taken out the run is no pass: `run_flow run` refuses with `CHECK_FAILED` after saying the steps passed, and `replay` answers `passed: false` with `cleanup`.

## Tags

`tag smoke login` before the steps; `--tag smoke` runs the files with any of the tags named, `--exclude-tag slow` leaves out those with any of these. A file that cannot be read stays, and fails, because nobody can tell how it was tagged. Selecting nothing exits 1: a job that ran nothing has not passed.

## One flow running another

`run shared/login.flow` puts that file's steps in its place, its path taken from the file that names it. They are read before the first step acts, so a missing file, a bad line or a file that runs itself, directly or through other files, is refused with the loop named, and nothing runs. A name means one thing in all of them, because all take their values from one place. You cannot pass a value to one run, and a name that is secret in one file is secret in all. A file for another app is refused. A failure names the file and line it is on, and steps are counted as they run, for `--from`, the report and the kinds of [a journey](#a-journey-measured-and-gated). An export writes the steps in place. A tag belongs to the file it is in.

## Setup and teardown

A flow may name a file whose steps run before its own and one whose steps run after, among its first lines:

```text
app dev.appdyno.fixture
setup shared/sign-in.flow
teardown shared/sign-out.flow

tap id=open_basket
```

A folder says the same for every flow in it and in the folders under it, by two files: `_setup.flow` and `_teardown.flow`. The folders count from the flow's own up to its project's root, which is the nearest folder above that holds `.appdyno` or `.git`; with neither, the flow's own folder alone. The setups run outermost first and then the file's own; the teardowns run the file's own first and then the folders', innermost first. A file whose name starts with `_` is not run as a test when `appdyno test` is given its folder, though one named alone runs, and it has no shared files of its own. Only the file a run starts from has a setup and a teardown: a file that `run` brings in brings its steps alone.

The teardown runs after the last step, after a failed step and after a failed setup, and every step of it runs whatever the one before it did, because each cleans up one thing. A failure's screen, screenshot and tree are taken before the teardown changes them. A failed setup fails the flow, its failure reads `setup step 1 failed`, and none of the flow's own steps run. A teardown that fails is told apart from the flow's own result: the flow's case stays what its steps came to, a case of its own named `login.flow (teardown)` fails in the JUnit file, the line reads `TEARDOWN FAILED login.flow`, and the run exits 1, as the next file starts from what the teardown left. `run_flow run` refuses the same way, with `CHECK_FAILED`, after saying that the steps passed. Steps are counted on their own in each part, so `--from 3` still means the flow's third step, and the setup runs before it. A measured flow runs its setup and teardown around each iteration and times neither. An export to Maestro YAML refuses a flow that has either. A cancelled run stops where it is and runs no teardown.

`fresh stop` among a flow's first lines says what the app is made before its setup, at every attempt: `keep` leaves it as it is, `stop` stops it, so that its `launch` starts it cold, and `clear` clears its data as `manage_app clear` does. On Android that is `pm clear`, which takes back the permissions the app was granted too, an install's `-g` among them, so its prompts come again, for an `alert` step to answer. Without that line the project's `.appdyno/test.json` says it for every flow, as `{"fresh": "stop"}`, and without either it is `keep`, as before. Choose `stop`: each file then starts from the app's first screen whatever the file before it left, and a retry starts as the first attempt did. Only the file a run starts from has a `fresh`; one in a file that `run` brings in, or in a setup, counts for nothing. The app is the flow's `app` or else the selected one, and a flow with neither is refused before anything runs. `appdyno test` says before its first file what it will stop or clear: `fresh clear: the data of dev.app is cleared before the setup of each attempt at 3 files`. A clear loses all the app keeps, so a tool call asks the person first, as `manage_app clear` does, where `appdyno test` at a terminal does it, as the person who ran it chose the project. A measured flow is made so before each iteration, so with `stop` each is a cold start. `--from` does it all the same, as it runs the setup, and a `fresh` that cannot be done fails the file before its first step, with no retry. An export to Maestro YAML writes `stopApp` or `clearState` first.

`appdyno test --no-setup` runs each file's own steps alone, on the app as it stands, for a file a person set up by hand to debug: no setup, no teardown, no `fresh` and no `cleanup`. What appdyno itself changed on the device, a setting or added media, is put back all the same, and a name that a `prepare` in the setup gives then needs `--param`. A run's command to run a file again keeps `--no-setup`.

## Preparing data

`prepare seed-user gives=USER_EMAIL` runs a command of the project's own before the steps after it, to make a user or empty a basket on a server. The flow holds only the name. The command is in `.appdyno/test.json` at the project's root:

```json
{
  "prepare": {
    "seed-user": ["node", "scripts/seed-user.mjs"],
    "signed-in": "flows/shared/sign-in.flow"
  }
}
```

A name with a list is a command and its arguments, run with no shell in the project's root, with `APPDYNO_DEVICE`, `APPDYNO_PLATFORM`, `APPDYNO_APP`, `APPDYNO_FLOW` and `APPDYNO_ATTEMPT` (1, then 2 at the first retry) in its environment. Each `gives=` is a name the command prints a value for, as a line `USER_EMAIL=ada@example.com`; the steps after it take it as `${USER_EMAIL}`, declared `param` or `secret` as any name is, and a `secret` is hidden as any secret is. A value given by `--param` stands over what the command printed. A command that exits with an error, takes longer than 120 s or prints no value for a name fails the step. A name with a path is a flow, run in the step's place as `run` would. Put a `prepare` in `_setup.flow` and one that cleans up in `_teardown.flow` to have them around every file and every retry.

A command is the project's own code running on this Mac, so who may start it is decided outside the flow. `appdyno test` runs it, as the person who ran that ran the project's commands, and says each first: `prepare seed-user runs the project's own command: node scripts/seed-user.mjs (in /path/to/project)`. A tool call, `run_flow` with `run`, asks the person first each time and is refused where the client cannot ask; a server started with `--allow-build` runs it with nothing asked. The project's file has to be inside the folders the server writes in. A name the file does not hold is refused before the first step.

`"cleanup": ["node", "scripts/drop-user.mjs"]` in the same file is a command `appdyno test` runs after each attempt at each file, pass or fail, once what the attempt changed on the device is put back. It has the same environment, with `APPDYNO_OUTCOME`, `passed` or `failed`, and each value the attempt's `prepare` steps printed, by its name, so it can remove the user a `prepare` made. It is said before the first file, and run or asked as a `prepare` command is. A cleanup that fails leaves the file's own result as its steps came to it and is a failure of its own: the line reads `CLEANUP FAILED login.flow`, a case named `login.flow (cleanup)` fails in the JUnit file, `run.json` keeps what it said under the case's `cleanup`, and the run exits 1, as the next file starts from what it left. A measured file runs it once, after its iterations; `run_flow run` and `--no-setup` run none.

## Retries

`--retries N` runs a file that failed on a step again, whole, from its first step, on a run of its own: within a run a failed step stays failed. A file that passes on a retry is flaky, not passed. The line reads `FLAKY login.flow: passed on attempt 2 of 3`, the run ends with a count of all it ran (`2 passed, 1 flaky, 0 failed`, in a green run too) and names it, the JUnit case holds each failed attempt as `<flakyFailure>` and its suite has `flakes="1"`, and each failed attempt's evidence stays, the later ones under `attempt-<n>/`. A flaky file exits 0, or a retry would be for nothing. To stop on one, add `--fail-on-flaky`: the run then exits 1, and its last line names each, as `failed by --fail-on-flaky: flaky, passed only on a retry: emulator-5554/login.flow`; or read `flakes`, or leave `--retries` out. A file that fails every attempt has its last as `<failure>` and the ones before it as `<rerunFailure>`. What kept a file from running at all (a line that does not parse, a value missing) is not run again, and `--measure` refuses `--retries`, because the gate would compare what a failed attempt left with what a later one read. Each retry's line names how the file starts its app, as `retry login.flow (fresh stop), attempt 1 of 3: line 4, step 3: ...`, and at the first retry the run says once what a retry resets:

| what an attempt left                                          | before the next attempt                                                                                                      |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| the failed attempt's teardown                                 | runs                                                                                                                         |
| mock rules, device settings and added media its steps changed | put back                                                                                                                     |
| the project's `cleanup`                                       | runs, with the attempt's outcome and the values its `prepare` steps printed                                                  |
| the app                                                       | as the file's `fresh` says: kept running with its data (`keep`, the default), stopped (`stop`) or its data cleared (`clear`) |
| the setup                                                     | runs again; a `prepare` command in it runs with `APPDYNO_ATTEMPT` the attempt's number, and its new values replace the old   |
| the file                                                      | runs from its first step                                                                                                     |
| the device, other apps and a server's data                    | not touched, but by what a `prepare` command does                                                                            |
| evidence                                                      | each attempt keeps its own, the later ones under `attempt-<n>/`                                                              |

## Export

`run_flow export` writes Maestro YAML, or refuses and names every step it has no form for (an `alert`, a `visual`, a `setting`, a `drag`, a `push`, a `web_click`, a `clipboard`, an `audit`, a `prepare`, a `mock`, a `network` or a `request`, an option it has no form for (as `launch language=` or `stop background`), a count, a step for one platform, `replace`,
coordinates, a role with no id or text); a `screenshot` is its `takeScreenshot`. A role beside a text is left out, because that format has no role, and the YAML
says so in a comment. A text there matches a whole label, where ours also takes a part of one. There is no
import.

The tool answers with the YAML, and `to` (`--to` on the command line) writes it to a `.yaml` file as well, inside the folder the server runs in, its state folder's folders for what tools make or a folder `--allow-write` names, as a client may have no other way to write a file. A path elsewhere, or one a link leads out of them, is refused, and so is a file that is there, unless `overwrite`.

A flow that holds a listed secret as it is, a value of `APPDYNO_SECRETS` written in a step as `type "the-password"`, is not exported: the refusal names the step's file, line and action, and the secret as `SECRET_1`, the name a recording gives it, never its value, and nothing is written. Maestro YAML has no way to hide a value, and a mask in its place would make a test that types the mask. Write it in the flow as `${SECRET_1}`, with `secret SECRET_1` among its first lines: a run takes its value from `params` or `envFile`, and the YAML keeps `${SECRET_1}`, which Maestro fills from `-e SECRET_1=…`.

## A journey, measured and gated

`appdyno test flows/login.flow --measure [--iterations 5]`, or `run_flow` `run` with `iterations` (and `scenario` for a name of your own), runs a flow as a performance scenario: a first run left out as a warm-up, then each iteration with a time and what the device reads in a moment for each step. All of it is one kept run of a scenario named by the file's path in its repository, `journey-flows-login`, so that two `smoke.flow` in two folders are two scenarios, and the gate is the usual one:

```sh
appdyno test flows/login.flow --measure --device <id>       # three times, each exit 3: no baseline yet
appdyno perf baseline --app A --scenario journey-flows-login --last 3
appdyno test flows/login.flow --measure --device <id>       # exit 1, naming the step that got slower
appdyno perf why --app A --scenario journey-flows-login           # the same, and why
```

`appdyno test --measure` exits by the gate too. Each measured file's run is judged as it is kept, against its baseline and budgets, as `perf compare` judges it. A file the gate calls slower fails the run, exit 1. Where nothing failed and the gate could not decide a file (`noisy`, `few-samples`, steps changed since the baseline, no baseline or budget yet) the run exits 3, which `--inconclusive fail` or `pass` turns into 1 or 0. A file the host gate kept from being measured, as a busy Mac does past `--wait`, did not run: its line reads `INCONCLUSIVE login.flow: host busy, ...: nothing was measured; the file was not run`, and it exits 3 under `--inconclusive pass` too, as nothing ran, and 1 under `fail`. `verdict.txt`, the page and the pull request text give a line to each measured file the gate did not pass, with its reason and what measuring again did, and to one that passed only once measured again, as `PASS emulator-5554 login.flow: journey-flows-login; measured again once in 52 s: pass, on 2 goes pooled`. JUnit gives the ones that did not pass a case of their own, as [A run's report](#a-runs-report) says.

**Measured again.** Where the gate could not decide a file for a reason more samples cure, a change under noise (`noisy`) or too few samples on the run's side, the run measures it again. It waits until this Mac and the device are as quiet as the first go's noise asks (a loaded Mac, a busy or hot device), takes the host again, runs the warm-up and the iterations once more, keeps that run too, and judges the goes pooled, as `perf compare --last 2` pools them, but with a number measured under load left out where another go has it quiet. Once by default; `--remeasure N` up to 3, `--remeasure 0` never; and no go begins later after the first was judged than a minute over MCP, or than a wait for the host lasts on the command line, 5 minutes or what `--wait` gives, a minute at least and 10 at most. A regression is never measured again, nor what no sample decides: `refused`, `steps-changed`, a baseline short of runs, no baseline at all, a change within how far the baseline's runs move apart. The answer and the case's `measured` in `run.json` say how many goes were judged, `goes`, and what measuring again did, `remeasured`, as `measured again once in 52 s: pass, on 2 goes pooled`, or why it was not done. `run_flow` `run` takes `remeasure` too. A go that fails a step ends it, and is the file's failure. `perf compare` and `perf why` read the newest go alone, unless given `--last`.

A step's kind comes from its line, `journey.04_tap_id_load.ms`, with a `${NAME}` as it is written, so a value does not change it, and a step put in renumbers the ones after it. A step named with `as=`, as `tap id=pay as=checkout.submit`, is kept by its name, `journey.checkout.submit.ms`, wherever it moves: a step put in before it keeps its history. A name is lowercase words joined by dots, the first starting with a letter. Two steps of a flow, the files it runs and its setup and teardown counted, may not have one name, but for one step of each platform (`only ios`, `only android`), and a `run` line takes none, as the file it brings in names its own. In the Mac app a person names a step by clicking it in the Flows pane, which writes `as=` on its line: see [Recording a flow](../reference/mirror.md#recording-a-flow). The record's `steps` give each step's name. The gate checks a run's steps against its baseline's: name the steps you gate on, as [The gate](../reference/perf.md#the-gate) says. On Android a step has its frames (p95, worst) and memory, and on an iPhone its time only, because a read of its memory is a recording of seconds. The answer says so. Both are proven on a phone against a known cost, and an iOS simulator has run one too, here and on a GitHub runner; an emulator has not yet. Start a flow with `stop` and `launch` to have every iteration start alike. An iteration that fails ends the run: what passed before it is kept, and the file's case fails. On the [dashboard](../reference/perf.md#the-dashboard) a journey is one bar split by step, with a table of each step's numbers.

From code, `replay(file, { onStep })` of [the library](../reference/library.md) calls `onStep` around each of the flow's own steps' action, not a setup's or a teardown's, awaited:
`before` once its target is on the screen, `after` with its time once the screen settled.
