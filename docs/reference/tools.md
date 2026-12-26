# Tools: what an AI agent can do on an iOS or Android device

[Türkçe](tools.tr.md)

The 29 tools an MCP client can call to read, tap, test and measure an app, each with an example and its answer.

Each is also [a command](cli.md), and a call in [the library](library.md). What each one was run on is in [How the tools were tested](tools-tested.md).

## At a glance

| group                           | tool                  | use it to                                                                    |
| ------------------------------- | --------------------- | ---------------------------------------------------------------------------- |
| [Devices](#devices)             | `list_devices`        | see what is connected, and which device is in use                            |
|                                 | `use_device`          | pick the device to drive, and the app under test                             |
|                                 | `set_device`          | read or change a condition: dark mode, location, network, fold               |
|                                 | `manage_simulator`    | list, boot, create, shut down a simulator or emulator; download its system   |
| [The window](#the-window)       | `show_mirror`         | open a live window a person can watch and touch                              |
|                                 | `ask_person`          | hand over to a person, as at Face ID, and wait                               |
| [Reading](#reading)             | `read_screen`         | read the screen as elements, or as native views                              |
|                                 | `check_element`       | check an element, or wait until the check holds                              |
|                                 | `take_screenshot`     | take a picture, or see what moved                                            |
| [Acting](#acting)               | `tap_screen`          | tap, double tap or long press                                                |
|                                 | `swipe_screen`        | swipe, scroll to an element, drag or pinch                                   |
|                                 | `type_text`           | type into a field                                                            |
|                                 | `press_key`           | press a key or a button, or close the keyboard                               |
|                                 | `run_steps`           | run several tools in one call                                                |
|                                 | `answer_alert`        | read or answer a system alert                                                |
| [Apps](#apps)                   | `open_link`           | open a deep link or a Settings page, or list an app's links                  |
|                                 | `launch_app`          | launch the app, or start it fresh                                            |
|                                 | `manage_app`          | install, stop, clear, grant, or build and run                                |
|                                 | `transfer_files`      | an app's data out or in, its files, preferences and databases, and photos    |
|                                 | `send_push`           | send the app a push notification                                             |
| [Checks](#checks)               | `check_screen`        | audit accessibility, or compare with a saved image                           |
|                                 | `read_logs`           | read the app's log, its crashes or notifications                             |
| [Evidence](#evidence)           | `record_session`      | keep a video, a report, a timeline or an app's last seconds                  |
|                                 | `capture_network`     | inspect, mock, throttle and check HTTP traffic                               |
| [Inside an app](#inside-an-app) | `inspect_app`         | reach a web view, a React Native app, or an iPhone's screen with no signing  |
|                                 | `debug_app`           | see what each thread does, stop at a line or a crash, and read its variables |
| [Measuring](#measuring)         | `measure_performance` | measure launch, scroll, frames, CPU, heap, or a snapshot of now              |
|                                 | `compare_performance` | gate runs against a baseline, or query a kept trace                          |
| [Replaying](#replaying)         | `run_flow`            | record a flow, replay it with no model, export it                            |

Coming from an older version: [from 1.2](../guides/upgrade-1.3.md), [from 1.3](../guides/upgrade-1.4.md), [from 1.4](../guides/upgrade-1.5.md).

## How a call runs

- On this page a _window_ is a live window of a device, which `show_mirror`, the hub or the Mac app opens.
- The _runner_ is appdyno's helper app on an iPhone or a simulator, and the _agent_ is its helper on Android. The _fixture_ is appdyno's own test app, `dev.appdyno.fixture`.
- A _condition_ is a device setting that appdyno changed and puts back.
- The _allow list_ is what `--allow-devices`, `--allow-apps` and `--allow-urls` let this server touch.

Which device: every tool but `list_devices` and `use_device` takes `device`, a serial or the name `use_device` gave it with `as`. A call that names none acts on the selected device. With none selected, it takes the server's `--device`, or the only device connected. Naming another device in one call does not change the selected one.

Several devices: a session holds up to 4. `use_device` with `as` holds one more beside the selected one, under a short name of yours, and `list_devices` marks it `← held`.

In what order: calls that act run one at a time, as they arrive. The second of two taps sent at once meets the screen the first one left, so a ref that is gone is refused as `STALE`. Calls that only read do not wait.

The server speaks MCP's revisions from 2024-10-07 to 2025-11-25, and 2026-07-28, over stdio and `--http`. The tools are the same on each.

## Every tool

The inputs below are read from each tool's schema. A bold input is required. After a colon come the values an input takes, or its default, which is marked. On a tool that acts, `read` picks how much of the screen its answer holds: what changed (`diff`), all of it (`full`) or none of it (`none`). A diff that would say more than the whole screen is sent as the whole: a page's paragraphs say in fewer words what its changed lines would. A target is a `ref`, `x` and `y`, or a `selector`, as [Targets](#targets) says. An input given to an action that does not take it is refused `INVALID_ARGUMENT`, naming it and what it goes with, and nothing is done: `strip` with no `watchMs`, `file` with one, `key` with a `transfer_files` `pull`, `since` with `read_logs` `notifications`, `swipes` with a `frames` measure. `check_element` answers with the screen after a wait, and with `read: full` after any check.

### Devices

| tool               | what it does                                                                                                                                                                                                                                    | inputs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `list_devices`     | Connected phones, simulators and emulators: which this server may drive, who holds each, and what blocks each; with `selected`, the device in use: its model, OS version, screen, agent version and the app in front, and an iPhone's readiness | `selected`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `use_device`       | Selects the device to drive, and the app under test                                                                                                                                                                                             | **`device`**; `as`; `app`; `share`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `set_device`       | Reads or sets a condition, such as dark mode, the orientation, a fake GPS location, the clipboard, text size or a slow network; with no `value` it reads                                                                                        | **`name`**: `orientation`, `location`, `clipboard`, `dark_mode`, `text_size`, `reduce_motion`, `increase_contrast`, `bold_text`, `reduce_transparency`, `animations`, `locale`, `network`, `proxy`, `battery`, `airplane`, `wifi`, `mobile_data`, `fold`, `thermal`, `voiceover`, `color_filter`, `status_bar`, `liquid_glass`, `show_borders`, `standby`, `doze`, `battery_saver`, `standby_bucket`, `background`, `compat`, `display`, `sensor`, `web_inspector`, `auto_lock`, `assistive_touch`, `certificate`, `restore`, `preset`, `passcode`, `biometric`, `call`, `sms`, `keychain`, `memory_warning`, `shake`, `unlock`; `value`; `title`; `app`; `read`: `diff` (default), `full`, `none`; `device` |
| `manage_simulator` | Lists, boots, creates and shuts down simulators and emulators; downloads iOS runtimes and Android images                                                                                                                                        | **`action`**: `list`, `boot`, `create`, `shutdown`, `systems`, `download`; `name`; `device`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

More: [Sharing a device](#sharing-a-device), [Starting a simulator or emulator](#starting-a-simulator-or-emulator), [Reaching a phone](#reaching-a-phone), [Putting a device back](#putting-a-device-back), [Radios, biometrics and the keychain](#radios-biometrics-and-the-keychain), [A slow network](#a-slow-network), [A fold](#a-fold), [Languages](#languages), [An iPhone's own conditions, data and permissions](#an-iphones-own-conditions-data-and-permissions).

### The window

| tool          | what it does                                                                             | inputs                                                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `show_mirror` | A live window of the device, which a person can watch and touch                          | **`action`**: `open`, `close`, `status`, `stats`; `quality`: `auto` (default), `high`, `standard`; `wifi`: `false` (default); `device` |
| `ask_person`  | Asks the person to do what a tool cannot, such as Face ID, and waits until they are done | **`reason`**; `timeoutS`: `300` (default); `device`                                                                                    |

More: [The window and the hub](mirror.md).

### Reading

| tool              | what it does                                                                                                      | inputs                                                                                                                                                                                                                                       |
| ----------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read_screen`     | The screen's elements, each with a ref; with `selector`, the elements it matches, with their state and bounds     | `selector`; `raw`; `views`; `device`                                                                                                                                                                                                         |
| `check_element`   | Checks an element, pass or fail, or with `timeoutMs` waits until the check holds: `CHECK_FAILED` when it does not | `ref`; `selector`; `check`: `exists` (default), `absent`, `text`, `enabled`, `checked`, `selected`, `focused`, `moves`; `equals`; `expect`: `true` (default); `timeoutMs`: `0` (default); `read`: `diff` (default), `full`, `none`; `device` |
| `take_screenshot` | An image of the screen, or with `watchMs` what moved on it                                                        | `points`; `width`; `watchMs`; `strip`; `file`; `overwrite`; `inline`; `ref`; `marks`; `device`                                                                                                                                               |

More: [Reading the screen](#reading-the-screen), [Targets](#targets), [Screenshots](#screenshots).

### Acting

| tool           | what it does                                                                                                           | inputs                                                                                                                                                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tap_screen`   | Taps a target; `count: 2` is a double tap, `holdMs` a long press                                                       | `ref`; `x`; `y`; `selector`; `count`; `holdMs`; `read`: `diff` (default), `full`, `none`; `device`                                                                                                                        |
| `swipe_screen` | Moves a finger: a swipe, a scroll until an element is on the screen, a drag, a pinch, or free paths of several fingers | `direction`: `up`, `down`, `left`, `right`; `ref`; `x`; `y`; `selector`; `until`; `maxSwipes`; `distance`; `exact`; `to`; `durationMs`; `holdMs`; `scale`; `pointers`; `read`: `diff` (default), `full`, `none`; `device` |
| `type_text`    | Types up to 500 characters into the focused field, or into a target                                                    | **`text`**; `ref`; `x`; `y`; `selector`; `replace`; `submit`; `read`: `diff` (default), `full`, `none`; `device`                                                                                                          |
| `press_key`    | Presses a key or a button; `hide_keyboard` closes the on-screen keyboard                                               | **`key`**; `count`; `read`: `diff` (default), `full`, `none`; `device`                                                                                                                                                    |
| `run_steps`    | Up to 30 tools in one call                                                                                             | **`steps`**; `read`: `diff` (default), `full`, `none`; `device`                                                                                                                                                           |
| `answer_alert` | Reads the open system alert, or answers it                                                                             | `answer`; `read`: `diff` (default), `full`, `none`; `device`                                                                                                                                                              |

More: [What an action answers](#what-an-action-answers), [Steps, gestures, apps and settings](#steps-gestures-apps-and-settings), [System alerts](#system-alerts).

### Apps

| tool             | what it does                                                                                                                                                                   | inputs                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `open_link`      | Opens a link or a Settings page, or lists the links an app opens                                                                                                               | `url`; `settings`; `links`; `verify`; `restart`; `read`: `diff` (default), `full`, `none`; `device`                                                                                                                                                                                                                                                                      |
| `launch_app`     | Launches the app, or brings it to the front; `restart` starts it fresh                                                                                                         | `app`; `restart`; `args`; `env`; `language`; `probe`; `read`: `diff` (default), `full`, `none`; `device`                                                                                                                                                                                                                                                                 |
| `manage_app`     | Installs, lists, stops and manages apps and their permissions, and builds and runs a project                                                                                   | **`action`**: `list`, `state`, `install`, `uninstall`, `clear`, `grant`, `revoke`, `reset_permission`, `run_job`, `build_and_run`, `stop`, `suspend`, `resume`, `signal`, `await_exit`; `app`; `path`; `files`; `fresh`; `service`; `scheme`; `configuration`; `args`; `env`; `all`: `false` (default); `read`: `diff` (default), `full`, `none`; `background`; `device` |
| `transfer_files` | Moves files between this Mac and the device: an app's data out or in, and photos or videos into the gallery; reads its files, preferences and databases, and sets a preference | **`action`**: `pull`, `push`, `media`, `list`, `prefs`, `sql`; `path`; `app`; `key`; `value`; `device`                                                                                                                                                                                                                                                                   |
| `send_push`      | Sends the app a push notification; with no `type`, says what this device takes                                                                                                 | `app`; `type`; `title`; `body`; `image`; `data`; `payload`; `read`: `diff` (default), `full`, `none`; `device`                                                                                                                                                                                                                                                           |

More: [What asks the person first](#what-asks-the-person-first), [Push notifications](#push-notifications), [Links](#links), [Memory warnings, shakes, photos and an app ended in the background](#memory-warnings-shakes-photos-and-an-app-ended-in-the-background).

### Checks

| tool           | what it does                                                                                                                                            | inputs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check_screen` | Checks the whole screen: its accessibility findings by WCAG, the screen against a saved image or a Figma frame, or that frame's accessibility           | **`check`**: `accessibility`, `visual`, `visual_baseline`, `accessibility_baseline`, `design`; `name`; `dir`; `tolerance`: `0.1` (default); `masks`; `types`: `contrast`, `elementDetection`, `hitRegion`, `sufficientElementDescription`, `dynamicType`, `textClipped`, `trait`, `imageContrast`, `duplicateLabel`; `maxIssues`: `50` (default); `standard`: `wcag22-aa`, `wcag21-aa`, `wcag20-aa`, `wcag22-aaa`; `settings`: `text`, `dark`, `contrast`, `bold`, `landscape`; `baseline`; `design`; `node`; `device` |
| `read_logs`    | The app's log with secrets hidden, or with `source: crashes` its crash, ANR and exit reports, or with `source: notifications` those it posted (Android) | `source`: `app` (default), `crashes`, `notifications`; `app`; `since`; `level`: `verbose`, `debug`, `info` (default), `warn`, `error`; `contains`; `limit`; `symbols`; `device`                                                                                                                                                                                                                                                                                                                                        |

`check_screen` `accessibility` judges what the device's checks observed by appdyno's rules, against a WCAG standard: `wcag22-aa` unless `standard` names another. Its first line counts the screen's WCAG findings, failed and those for a person, and how many of the standard's criteria a rule ran for, as `WCAG 2.2 AA, this screen: 3 failed, 1 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.` Then a line a finding: `F` failed or `?` for a person to decide, its id, its criteria, how sure (`certain`, `likely`, `needs-human`), what was measured, and what to search the source for, as `F k3m9 1.4.3 likely 1.6671:1 #C8C8C8 on #FFFFFF id/a11y_faint "Faint text"`. Values are cut toward failing, never rounded toward passing. More than three of one rule are one line with the elements, the same place once with how many, as `at 540,500 ×12`. Two or three that say the same at one place are one line, with the first one's id and how many, as `×2`. A finding that names no element and gives no place says `no element`. A line `also:` folds Apple's or Android's own guidance and best practice, which are never WCAG failures, as `platform 1 (under 48 dp: id/a11y_small)`. A line `fix` for each rule of the failed findings listed names the API to change in the toolkit that drew the element, as `fix name: React Native accessibilityLabel`, never the words; each finding's `key`, `origin` and `fix` are in the data, as [From a finding to the code](../guides/evidence.md#from-a-finding-to-the-code) has them. The last line lists the criteria no rule tested, which a person has to. The id stays the same after the element's own fix: an app's last scan on a device is kept, and the next one's line `since the last scan` says which ids were fixed, are still failing, are new or are gone, where the two are of one screen, standard and rule version. `dir` keeps `scan.json`, with each criterion's EN 301 549, Section 508 and ADA standing, `screen.png`, and an outlined crop of each finding. `settings` checks the screen again under each, one at a time: `text` at the size nearest 200 % (iOS's AX3, `accessibility-extra-large`; Android's 2.0 from Android 14, 1.3 before), `dark` the other way, `contrast` and `bold` on, `landscape` turned. Each is written down before it changes, as `set_device` writes one, put back after its check whatever happens, and read back; one an earlier `set_device` holds goes back to what it held, still held. One the device reads as asked already is not set, and a screen another setting brings up is not checked. One that cannot be put back ends the sweep there, and the answer says `set_device restore`. A finding only a setting shows names it, in `issues[].variant`. Under `text`, a text cut at the larger size and not at the default, a control or text gone, and two that meet only there count toward 1.4.4, as does a text whose frame did not grow, for a person; under `landscape` an app laid out for portrait while turned is for a person, as it may be essential (1.3.4); under `contrast`, `bold` and `dark`, a setting that changed under 0.1 % of the app window's pixels is a best practice for a person. A contrast finding gone with `increase_contrast` on says so, and is still judged at the default setting. The line `settings:` says how each ended and what was put back, and `sweep` holds the same. A sweep waits for the actions sent before it, as an action does; its client need not ask first, as nothing it changes is left changed. On iOS the system's audit may step the text size while it runs: what it left is set back after each audit, and said. `baseline` names a file of the findings a team accepted and its waivers, which the repository keeps: the answer then lists only the findings new against it, and its line `against` counts them with those it knows and those its waivers let through, names the ones in it that are fixed and the waivers that ran out, and each finding's `baseline` says `new`, `known` or `waived`. `accessibility_baseline` with `baseline` writes what the screen holds into that file, inside the folders the server writes in; a file there that is no baseline is refused, not written over. [Accessibility baseline](../guides/accessibility-baseline.md) says what the file holds. With `settings`, a finding only a setting shows is matched with that setting by its name alone, so one file reads alike on a light and a dark phone. The audit reads the screen before and after it. Where it changed while the audit ran, as when an app's sheet comes over it, an audit that took under 3 s runs once more on the screen now; after a longer one, the answer says the screen changed and which of the two screens its findings are of, by the elements they name. [Accessibility standards](#accessibility-standards) says what is measured and what is left to a person. With `design`, it judges that design's frame in place of the screen, by the same rules, and audits no screen: [A design's accessibility](../guides/evidence.md#a-designs-accessibility). `check_screen` `design` compares the screen with a design's frame, and `dir` keeps pictures of what differs: [Against a design](../guides/evidence.md#against-a-design).

More: [Logs and crashes](#logs-and-crashes), and for `check_screen` the guide [Evidence](../guides/evidence.md).

### Evidence

| tool              | what it does                                                                                                                                                                                                                                                        | inputs                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `record_session`  | Keeps evidence: a video of the screen, a test report in one HTML file, a timeline, an app's last seconds, kept on a crash or a stall, or what an app did while tests run elsewhere, with nothing on its device; or a problem report to read before opening an issue | **`kind`**: `video`, `report`, `timeline`, `flight`, `measure`, `bug`; **`action`**: `start`, `stop`, `write`; `file`; `overwrite`; `maxSeconds`: `1800` (default); `dir`; `app`; `scenario`; `device`                                                                                                                                                                                                                                                 |
| `capture_network` | The app's HTTP traffic                                                                                                                                                                                                                                              | **`action`**: `paths`, `start`, `read`, `stop`, `mock`, `throttle`, `check`, `release`, `send`; `via`: `proxy`, `probe`, `packets`, `bytes`, `trace`, `dart`; `proxy`; `app`; `bodies`; `har`; `id`; `ids`; `path`; `shape`; `diff`; `after`; `contains`; `method`; `status`; `limit`; `save`; `overwrite`; `rules`; `add`; `rule`; `has`; `edit`; `timeoutMs`; `absent`; `count`; `from`; `unmatched`: `pass`, `fail`; `strict`; `throttle`; `device` |

More: [Network on a simulator](#network-on-a-simulator), [appdyno's network proxy](#appdynos-network-proxy), [The probe in an Android app](#the-probe-in-an-android-app), and the guide [Evidence](../guides/evidence.md), for `record_session` and `inspect_app`: a `video` takes `start` and `stop` alone.

### Inside an app

| tool          | what it does                                                                                                                                                        | inputs                                                                                                                                                                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inspect_app` | Inside an app: a debuggable app's web view, a debug React Native app through Metro, or an iPhone's screen with no signing, by the phone's own accessibility service | **`action`**: `web_pages`, `web_elements`, `web_click`, `web_eval`, `web_measure`, `rn_targets`, `rn_logs`, `rn_reload`, `rn_dev_menu`, `ax_list`, `ax_press`; `app`; `page`; `selector`; `js`; `metro`: `localhost:8081` (default); `target`; `ms`: `3000` (default); `name`; `device` |

### Measuring

| tool                  | what it does                                                                                                                                                                  | inputs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `measure_performance` | Measures by `metric`: launch time, a list's frames as it scrolls, why frames were slow and an iPhone's hangs, where CPU time goes, a heap dump, or CPU, memory and frames now | **`metric`**: `snapshot`, `launch`, `scroll`, `frames`, `cpu`, `heap`; `app`; `cpuWindowMs`: `2000` (default); `also`: `threads`, `network`, `energy`, `anonMemory`, `startInfo`, `surface`, `battery`, `exits`, `size`; `batteryWindowMs`: `30000` (default); `scenario`; `remeasure`; `mode`: `cold` (default), `warm`, `hot`; `repeats`; `compile`: `speed`, `speed-profile`, `verify`; `trace`; `baselineProfile`; `probe`; `baseline`; `direction`: `up`, `down`; `swipes`; `x`; `y`; `selector`; `seconds`; `what`: `frames` (default), `hangs`, `xct_hitches`, `xct_launch`; `dsym`; `profile`: `java_hprof`, `heapprofd`; `device` |
| `compare_performance` | The performance gate: kept runs against the baseline and budgets; with `query`, a table from a kept trace, by SQL or by its name                                              | `action`: `compare` (default), `why`, `reference`, `budget`, `baseline`, `dashboard`, `functions`, `prune`, `query`; `limitGb`; `dryRun`; `from`; `to`; `app`; `scenario`; `deviceClass`; `last`: `1` (default); `replace`; `kind`; `max`; `min`; `format`: `text` (default), `json`, `junit`; `dsym`; `trace`; `sql`; `table`; `limit`: `50` (default); `device`                                                                                                                                                                                                                                                                          |

More: [Performance](perf.md), and the guide [Measuring performance](../guides/performance.md).

### Replaying

| tool       | what it does                                                                                                                         | inputs                                                                                                                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `run_flow` | Records actions as a repeatable test, replays it with no model, runs a folder of them to one verdict, and exports it as Maestro YAML | **`action`**: `record`, `stop`, `save`, `run`, `test`, `export`; `file`; `to`; `from`; `params`; `envFile`; `overwrite`; `iterations`; `remeasure`; `retries`; `tags`; `scenario`; `devices`; `device` |

`run_flow` `test` runs a `.flow` file or a folder of them on the selected device, as `appdyno test` does, and writes [the run's report](../guides/flows.md#a-runs-report) in the folder `to` names, `appdyno-artifacts` unless given. It answers with the lines of `verdict.txt`, and its data holds `verdict`, the paths of `record` and `page`, the files that `failed`, and in `notRun` those a device that would not open kept from running. A run that fails is an answer and not a refused call. `tags` selects the files that hold one of them, and `retries` runs a failed file again.

`run_flow` `test` and `run` take `devices`, two to 4 devices, by their serials or the names `use_device` gave them, a connected one not held yet held as a tool's `device` holds it: the file or folder runs on each at the same time, in the server's own session of each, and the selected device stays selected. `test` answers with the run's verdict, then a line a device, as `android (emulator-5554): FAIL: 0 passed, 0 flaky, 1 failed`, then the lines of `verdict.txt`; the run's report is one, in the folder `to` names, what each device left in a folder named for it. `run` answers `passed on 2 devices` and a line a device, and is refused where it failed on any, with each device's line and what it failed on. A device neither held nor connected is refused `NOT_FOUND`, naming those held, and so is a device named twice, `INVALID_ARGUMENT`, before anything runs. A measured run, with `iterations`, `remeasure` or `scenario`, is refused with `devices`: two at once would spoil each other's numbers; and so is a run on a server started with `--update-baselines`, as two devices would write one baseline. A run in a process of its own is a command line's: `appdyno test --device`, and `--parallel` for its lanes.

`run_flow` `run` runs a flow's setup before its steps and its teardown after them, and a teardown that fails is refused with `CHECK_FAILED`, after saying that the steps passed. A `prepare` step runs a project's own command on this Mac, so it asks the person first each time, and a server started with `--allow-build` runs it with nothing asked. A recording writes a step for each action that has one, among them `drag` for a `swipe_screen` with `to`, `push` for a `send_push`, `setting orientation` and `clipboard` for a `set_device` `orientation` and `clipboard`, `web_click` for an `inspect_app` `web_click`, and `audit` for a `check_screen` `accessibility`. It writes `unrecorded` for a `swipe_screen` with `scale` or `pointers` and an `inspect_app` `web_eval`, where a replay stops. [Flows](../guides/flows.md) has the format, and what each recorded action becomes.

## Listing only some tools

A client reads the whole list of tools in every session. A server started with `--toolsets`, or with `APPDYNO_TOOLSETS` in its environment, lists only the groups it names, with a comma between them, as `appdyno mcp --toolsets core,network,perf`. Left out, it lists every tool. A word that names no group is refused, and the server does not start. The sizes are characters of the list a client is sent; the whole list is 46,690.

| group      | tools                                                                                                                                                                                           | size   |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `core`     | `list_devices`, `use_device`, `read_screen`, `take_screenshot`, `check_element`, `tap_screen`, `swipe_screen`, `type_text`, `press_key`, `run_steps`, `answer_alert`, `launch_app`, `open_link` | 16,297 |
| `device`   | `manage_simulator`, `set_device`, `ask_person`, `show_mirror`                                                                                                                                   | 5,522  |
| `apps`     | `manage_app`, `transfer_files`, `send_push`, `inspect_app`                                                                                                                                      | 6,636  |
| `evidence` | `read_logs`, `check_screen`, `record_session`, `run_flow`                                                                                                                                       | 7,738  |
| `network`  | `capture_network`                                                                                                                                                                               | 4,296  |
| `perf`     | `measure_performance`, `compare_performance`                                                                                                                                                    | 6,256  |

A group is a shorter list, not a permission. What a server may do is said by its `--allow-` flags. [The command line](cli.md) and [the library](library.md) reach every tool, whatever is listed, and `run_steps` every tool but `run_steps` and `run_flow`. The server's instructions name only the tools and prompts it serves, so a shorter list makes them shorter too.

A [goal's prompt](../guides/clients.md#goals) is offered only where every tool its steps call is listed, so a shorter list offers fewer of them. Each needs these groups:

- `reproduce_bug`: `core`, `device`, `evidence` and `network`
- `check_slowdown`: `device`, `evidence` and `perf`
- `make_regression_test`: `core`, `device` and `evidence`

## What an action answers

An action answers with the settled screen. `settled` means the screen was still for the window. `changed` means the screen differs from before the action, in layout or text; it does not say the action caused it. On iOS a touch on an item of a popover's menu is answered once the popover has gone: its surround goes first, the popover is drawn on a while, and what the item opens comes after it. A web view over half the screen or more that names at most two things, as a placeholder before its page or a page not in the tree yet, is watched for its page until 10 s after the touch, link or launch that brought it up, where no such web view was shown before or the one before had a page, as after a link in an article to the next. The answer is that page; where it had not come by then, the answer says `the web page was still loading` and is not settled. On Android a link and a launch wait so for Android's own web view, Chrome's and GeckoView's, which each give their page a web view's class: GeckoView puts its page in the tree a moment after its bar, as a browser of it did on an API 37 emulator, reads 130 to 133 of one session listing its paragraphs. A touch there, which the agent settles on the device, is answered as it settled, and says `the web page was still loading` where its page has not come. A page that has a paragraph has come, though it names nothing else, as an episode's notes. A touch that loads another page in a web view in place of the one before, as a link on its site does, is answered with the whole screen, its paragraphs read, as a navigation is, not with its lines that changed: where the web view names its page by its title, as Android's does, and not in Safari, whose web view names none.

A launch or a link waits the same way, by reads, for its screen to hold still for 200 ms, at most 3 s, a link 5 s. On iOS a spinner on the screen holds that wait, as it holds an action's, so that a screen that loads is answered with what it loaded; where one never stops, the answer's first line says so in place of the screen may still be changing, as `(a spinner kept turning)`, with the spinner's id or label where it has one. A part that moves by itself, under half the screen, as a carousel on an app's first screen, holds it no longer once the reads have seen that part alone move for 1 s while the rest held still: the answer is `settled`, and its first line names the part, as `(moving: promo_slide at y 162-182)`. Two parts that move, or one over half the screen, are waited for as before, and what a launch learns of a part is not kept for the next action. Android's reads leave such a part out already.

A launch whose screen lists nothing once it holds still, as a React Native app's while its code loads, is watched 3 s more for its first content, and answered with it. Where none has come, as of a game or a canvas that draws all it shows, the answer says `the screen lists nothing after 3 s: its content may be still to come, or the app draws it itself, as a game or a canvas does; read_screen again, or take_screenshot`, and that watch is all it waited.

If nothing changed the answer says "no change seen in N ms; if a slow reaction is expected, use check_element with timeoutMs"; where the screen it lists had changed before the action, it says "no change seen in N ms after the action: the screen changed before it". An action that read what it moved between its own strokes, as a `swipe_screen` with `distance` and `exact` does, changed the screen by them and says neither.

While a capture by the probe runs, an answer also names the requests the action began, by their ids, with those that failed and one it made more than once: [The requests an action began](#the-requests-an-action-began).

### The structured answer

Every answer's `structuredContent` holds its whole text as `text`, beside the summary, as a client may show either part alone; what was done (`done`) is the text's first words, and is left out of `structuredContent` where the text holds it. A failed call is an `isError` answer whose text starts with its `code` and ends with its `hint`, both in `structuredContent` too, and a failed action says whether its touch went out (`dispatched`).

An action reads a screen nobody has seen before it touches it, and on a locked phone it is refused with `DEVICE_LOCKED`. Cancelling a request reaches the device, and long operations report progress.

### When another app is in front

An answer warns that the app is not in front when it left by itself, naming the app in front and the one expected, not after a key, a Settings page, another app's launch or a stop that left it on purpose. With `read: none` a touch by words or by a ref warns so too, by the read that found its target. An action that began with the app in front and brought another up, as a link it opened in Safari, says which app came to the front.

**A failed action says whether it touched anything.** Its answer ends "no touch was sent", "the touch was sent", or, for a device that stopped answering, "the touch may have been sent: read the screen before trying again", and a client has `dispatched`: `true`, `false` or `unknown`. A target that is not there and a refusal by the device come before any touch; a scroll that ran out of list swiped first, and a typing at a target that found no field there touched it first, for the focus, so its touch may have been sent. A read after an action can fail too, on a dark screen or a frozen app: the action had gone out, so that answer says it may have been sent, whatever else it says.

**A touch looks first.** Every action reads the screen unless a read was taken since the last action and under 20 s ago, as a phone locks itself about a minute after the last touch, and a blind swipe can open Spotlight from a lock screen. It costs a read only where there was none. A read that is refused leaves nothing to go on, so the next touch reads again. Within those 20 s a screen that locked while on is still touched; one that went dark is refused by the agent, and on Android is then woken and touched again, or refused `DEVICE_LOCKED` where a lock stays.

**A locked phone is refused with `DEVICE_LOCKED`**, reads and touches alike. On Android that is a keyguard that stays after a wake and a dismissal. An iPhone with no passcode is opened by a launch, tried up to three times, and the app comes back, as [a phone with no passcode](#a-saved-device-passcode) says. An iPhone with a passcode and none [saved](#a-saved-device-passcode) refuses the read, by `devicectl device info lockState`, and one driven with nothing installed does so on its lock screen lit as well as dark, where the phone marks `com.apple.AccessibilityUIServer` in front. What was run is in [How the tools were tested](tools-tested.md#a-locked-phone).

### Refusal codes

A refused call's `code` is one of these, and its `hint` says what to do next. `TIMEOUT`, `DEVICE_GONE` and `AGENT_UNAVAILABLE` are worth one more try, as the device may answer the next time; the others fail the same way until something changes. The library exports them as `ErrorCode`, and [Protocol](protocol.md#errors) has each one's number on the wire.

| code                     | what it means                                                                                                                               | what to do                                                                                                                                                                                                                                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TIMEOUT`                | the device did not answer in time, or the call waited 5 minutes for its turn on it                                                          | read the screen, as the touch may have gone, then try once more                                                                                                                                                                                                                                       |
| `CANCELLED`              | the client cancelled the call                                                                                                               | read the screen: the touch may have gone                                                                                                                                                                                                                                                              |
| `DEVICE_GONE`            | the device was disconnected, or stopped answering                                                                                           | try once more; `list_devices` says whether it is still there                                                                                                                                                                                                                                          |
| `AGENT_UNAVAILABLE`      | appdyno's helper on the device, the agent or the runner, could not be reached                                                               | try once more                                                                                                                                                                                                                                                                                         |
| `AGENT_CONFLICT`         | another UI automation tool holds an Android device, or another process uses its agent                                                       | the answer names it and how to stop it; a server started with `--takeover` stops it itself                                                                                                                                                                                                            |
| `AGENT_VERSION_MISMATCH` | the helper on the device, or the one built here, is of another version than this appdyno                                                    | the hint says which: build it again, or update or close the process that uses it                                                                                                                                                                                                                      |
| `UNSUPPORTED`            | this device or platform cannot do it                                                                                                        | the hint says what to use instead, where there is something                                                                                                                                                                                                                                           |
| `PERMISSION_REQUIRED`    | it waits for a person: what loses data, the power controls, a build, a link that asks, or a prompt on the device that only a person answers | a person answers, or allows it ahead of time: [What asks the person first](#what-asks-the-person-first)                                                                                                                                                                                               |
| `NOT_FOUND`              | nothing matches the target, or no app or file has that name                                                                                 | a touch's answer shows the screen as it is now; `manage_app` `list` names the apps                                                                                                                                                                                                                    |
| `NO_FOCUS`               | there is text to type and no field has the focus                                                                                            | tap the field first, or give it as the target                                                                                                                                                                                                                                                         |
| `APP_NOT_RUNNING`        | the app is not running, or died under the action                                                                                            | the answer says why it died, with its last log lines; `launch_app` starts it again                                                                                                                                                                                                                    |
| `POLICY_DENIED`          | it is outside what the server allows: its devices, apps, links and folders, or `--no-home`                                                  | a path can be one inside the allowed folders; the rest only the person who starts the server changes, by its flags                                                                                                                                                                                    |
| `INVALID_ARGUMENT`       | the arguments are wrong                                                                                                                     | the hint says which one, and what it takes                                                                                                                                                                                                                                                            |
| `STALE`                  | the target was read on a screen that has since been replaced                                                                                | read the screen again, then act                                                                                                                                                                                                                                                                       |
| `SCREEN_OFF`             | the screen is dark, so a touch would reach no window                                                                                        | on Android the host wakes the phone and touches again by itself; where it still comes, wake the phone and try again                                                                                                                                                                                   |
| `INTERNAL`               | appdyno failed in a way it did not expect                                                                                                   | read the screen; if it comes again, report it with its message                                                                                                                                                                                                                                        |
| `AMBIGUOUS`              | more than one element matches the selector                                                                                                  | narrow the selector, or use a ref: [No match, or several](#no-match-or-several)                                                                                                                                                                                                                       |
| `CHECK_FAILED`           | a check does not hold, or a wait for one ran out                                                                                            | the answer says what it found                                                                                                                                                                                                                                                                         |
| `BUILD_FAILED`           | the project's own build failed                                                                                                              | the answer quotes what the build said                                                                                                                                                                                                                                                                 |
| `DEVICE_CLAIMED`         | another live process holds the device, or a recording or capture of it still runs                                                           | stop it, or share the device: [Sharing a device](#sharing-a-device); the hint says how it ends                                                                                                                                                                                                        |
| `DEVICE_LOCKED`          | the phone is locked, and no saved passcode opened it                                                                                        | if `list_devices` says a passcode is saved, `set_device unlock` opens it; if none is, ask the person to unlock it, or to give its passcode, and save that with `set_device passcode`. Never guess a passcode, and never repeat one a person gave: [A saved device passcode](#a-saved-device-passcode) |
| `OFFLINE`                | the package registry, or a pinned tool's release, cannot be reached                                                                         | try again when online                                                                                                                                                                                                                                                                                 |

An Android device takes one UI automation client at a time, and appdyno's agent holds it while a server or a command is connected to it: `adb shell uiautomator dump` then ends `Killed` and writes nothing. `read_screen` reads the same tree.

## Targets

A target is a `ref`, `x` and `y`, or a `selector` `{ text, id, role, index }`, resolved on a fresh read just before the action. A selector the device refuses because another window came in front between that read and the touch, as a dialog the app opened again, is looked for once more on the screen in front, and touched there where it matches; a ref or a point is refused `STALE`, as what it named was on the screen before.

### How text matches

Text matches as `read_screen` with `selector` does, without case or accents ("İstanbul", "istanbul"), on an element's whole words, past where the list cuts a long label short, and on the cut label a flow may have kept; an exact match beats a partial one. A touch or a `swipe_screen` with `until` that found the text only as a part of a paragraph says so, as nothing on the screen read it alone. A text that a row of a list names, and the list's frame too where it takes a touch and its label is all its rows' words, as a search's results are, names the row: a frame is never touched at its middle for one of its rows, and two of its rows that the text names are several.

### Where the touch lands

A `swipe_screen` with `until` that finds its element cut by the edge its swipes bring things in from, to less than half of what its like neighbours show, swipes once more, as so little of it takes no touch. After a swipe that moved nothing, as one that began on a snackbar over the foot of the list, the next begins at the middle of the list, before the list is said to be at its end. One whose selector matches several on the screen has found what it looked for, as a web page gives a heading as a text, a button and a text in one row: it stops and lists each, `found 3 that match text="Names" after 1 swipes: …`, for a touch to name one by its ref or `index`. A touch on a control whose middle is a smaller control of other words, as a mini player's Pause, goes to a point of it clear of that one and says where, or says whose middle it is where none is clear: one of its own or of its container's, as a control of another part of the tree in its box, a row's scrolled under a floating tab bar within a tab, lies under the tab's bar and takes no touch there; a control whose middle another drawn over it holds, as a tab bar over a row scrolled under it, is touched at its middle still, and the answer says that one may take the touch, but not of one that holds the whole screen, as a Flutter dialog's barrier, which its tree gives after the dialog; a switch row that holds its own switch, as SwiftUI's Toggle, is touched on that switch. A touch on a control the app has turned off is sent, and the answer says `which is not enabled`.

### No match, or several

Several matches refuse with `AMBIGUOUS` and list them with their refs, and an index past the last match says how many there are; no match waits a moment, then refuses with the nearest labels, or, where another app is in front and the app did not leave on purpose, says that the app is not, once a read more has it so too, as an iPhone's runner can read the home screen app a moment while the app is in front; the screen the refusal shows is the read it was decided on. Where what is in front is a system alert, as a permission prompt, the refusal says so, and that `answer_alert` answers it, or in a flow an `alert allow` or `alert deny` step. A `check_element` with `timeoutMs` that runs out says the same, and that calling again waits longer.

Where the app shows a sheet or a dialog over the rest of its screen, a read lists nothing of the app under it. A target not found, a wait that ran out and a check that found nothing then say so first, with the first words in it and how it closes: `a bottom sheet is open over the app: "Choose a plan"; close it (back, or a tap outside) or act in it`. On Android that is Material's modal bottom sheet, by its `touch_outside` and `design_bottom_sheet`, and a dialog, by its window standing clear of the screen's sides and below the status bar; on iOS the app's own alert or action sheet, and a sheet, by the region a tap outside it closes it by. A system alert is said as before, as the system asking.

Where a view of the app's own is drawn over the rest of its window, as a video player kept open over the search results, a read leaves out what it covers too, where Android tells what is drawn over what: an element whose part on the screen lies wholly inside a view drawn after it that takes a touch and has something of its own there, its words or a view it holds as large, or inside a row of a list that has words anywhere, as a drawer's. Where only a view as wide as the screen lies over it, as a screen kept over a drawer or a list whose rows begin lower down, the picture tells: a small screenshot, once for each element at its place, and a second where the first shows one blank. An element whose box shows one colour alone in both, the colour around it, is left out too. A selector or a ref that names a covered element is refused saying what covers it: `text="Result 9" names @a1b2 "Result 9" is covered by @c3d4 "Now playing Pause", drawn over it: a touch there lands on that`. A view that draws nothing over a row, as one that takes a touch outside a popup, hides nothing seen through it, and nothing is covered where the tree tells no order: in a web view on Android. iOS's tree tells no drawing order either, and a SwiftUI panel's background is no element of it, but a panel's words come after the list they lie over. Where words given after a part of the tree lie inside it and meet words it holds, as a player's title over the search results, what that part holds from those words down is asked of the picture as above, and what shows nothing is left out, by the helper's read and the runner's alike. The panel's own words are left out of that look, so a row under them is left out too where nothing else of it shows. A row whose words the tree gives a box of, as a UIKit cell's text, stays where they show above the panel, however little of the row that is; a SwiftUI row, whose words have no box of their own, is judged over its whole box, and the tops of its words alone above the panel do not keep it. What a navigation bar, a tab bar or a toolbar holds asks for no picture: content scrolled under a bar is seen through it. Safari's own bar is kept over a page's foot, and the lines under it are asked once at each place.

- A bold input is required. After a colon come its values, or its default.
- `read` says how much of the screen comes back after an action: what changed (`diff`), all of it (`full`) or nothing (`none`).
- A target is a `ref`, `x` and `y`, or a `selector`: [Targets](answers.md#targets).
- An input an action does not take is refused with `INVALID_ARGUMENT`, and nothing is done.
- On a command line, `appdyno tap-screen --json '{…}'` takes the same arguments.

[Refusal codes](answers.md#refusal-codes) has every code and what to do next.

On Android, `type_text` with a target types into the field its touch focuses, and where none takes the focus, into the one field of the small element the touch is in, as a text-input layout holds its field. A touch on another control, or on a screen or a page whose one field is elsewhere, is refused with `NO_FOCUS`, never typed into that field. Nor is the field that had the focus before the touch, where the touch is not on it, as Chrome tells a new field's focus late: the typing waits for the focus to move, then asks the field at the touch for it, and where none takes it the text is refused, not typed into the field typed before.

An editor the app draws, as a Flutter note's rich-text page, is no field: where it has held the focus for half a second with the keyboard up, and holds the touch where there is one, with no field there, `type_text` types plain ASCII into it as keys, not read back. Other letters, and `replace`, are refused with `UNSUPPORTED` at once, saying so.

On an iOS simulator, with its helpers or without them, a keyboard's key pressed into the field with the focus is read back by the runner, from the field's text and selection; an iPhone's keys go as before, not read back. A key the field shows nothing of after 1.5 s is pressed again, as XCTest on a hosted Mac now and then sent one that reached no app, and the field is read 1.5 s more: a first that comes late is taken back, so that the key goes in once. One that went in as its plain key, as XCTest's first key with a modifier to an app just started can, is taken back and pressed again. One the field still does not show is said in the answer: "but the field read back does not show it". A plain letter or digit goes into a field as typed text: the keyboard's shift stays on for a while after `type_text`, and a key pressed then came as a capital. A key whose doing cannot be read is pressed once: `enter`, `tab`, `escape`, `arrow_up`, `arrow_down`, an arrow with `option` or `command`, another shortcut, or a key into a secure field. A key pressed with no field holding the keyboard focus goes to the screen, and the answer says "no field had the keyboard focus: … went to the screen, and nothing was read back"; `enter`, `escape` and `tab`, whose doing is the app's, say nothing of it.

iOS's keyboard may rewrite text after it is typed: autocorrection as the field loses the focus ("Grace Hopper" became "Good" on iOS 27.2), a period for two spaces, curled quotes and a dash for two hyphens. On a simulator, a session's first `type_text` turns those off, put back as any condition is; on an iPhone nothing can be set, and an `assert` after the step catches it.

### What a read leaves out

On iOS what lies under the status bar, above a navigation bar at the top of the screen, and what of that bar's own screen has scrolled under the bar, are left out as what is past the screen's edge is, since a touch on either bar scrolls a list to its top; the bar's own buttons stay, and so does a sheet over that screen.

Four or more elements at one point, none holding another, are rows a list has not placed yet, piled where it begins: they are left out too.

What an element wholly off the screen holds is left out with it, wherever the tree places it: iOS 27.2 gives a table's rows below the screen texts at the top of the screen, called visible, where a touch by their words would land on what is really there. On a web page only the web view does so: an element of the page may hold what is drawn outside its box, as a body one screen tall holds a long article.

A character of Unicode's private use areas, where an icon font draws an icon, as a React Native app's, says nothing to a reader and is no word of a label or a text: a text of such characters alone is left out, and a control named by one alone is a nameless one, as its icon was to a screen reader.

A nameless control that takes the very box of a named one is left out, wherever it stands in the tree, as a React Native app draws a touchable beside the button a screen reader names: a touch on the named one is a touch on it.

What is named by its kind alone has no words of its own: on iOS a bar its type names, `Tab Bar` or `Toolbar`, and a web page's rule, `separator`, are not listed, and one named otherwise is. Nor is a nameless row 24 tap units high or less that holds nothing, the gap a list leaves between its rows.

A picture a page names by its file, as one with no words of its own, is named by the file's own name, as `120px-Harbour_map.svg.png`, with no folder and no query. A control named by the words it holds says a field among them by the field's name, not by what was typed in it, so a search bar is not named by what is looked for. `check_screen` `accessibility`, and the Mac app's Accessibility pane, name an element as a read does: a filled field by its label or hint, not by what it holds.

### Refs

A ref names an element by what it is, so it holds across scrolls and redraws; a field with no id of its own is named by the words around it, so its ref holds while its placeholder comes and as it is typed in. Where what is around it holds another field too, as a form whose fields stand each alone in its row, it is named by its own placeholder, else its label, so that no two fields take one ref and a count after it, as `@k3f9` and `@k3f9-2`, and a ref read before a form changed names the field it named or none. A field with a name of its own, only a placeholder, or a label it draws inside it, as Compose's text field does, is listed with what it holds after the name, as `textField "Search" ="shoes"` or `textField "URL" ="https://example.com/feed.xml"`, and a selector's `text` matches the name whether the field is filled or not; a password's is left out; what takes typing is a `textField` whatever the app calls it, and an iOS text view that does not say it takes typing, as a footer of Settings, is a `text`.

A selected control, as the tab in front or a chosen row, has `selected` among its flags, as `tappable "Library" 270,1860 selected`: the outermost one alone, as Android selects what a selected view holds too. A tab that takes no touch while it is selected, as Android's bottom navigation has it, is the control its siblings of its row or column are, not a text. `read_screen` with `selector` says of a match, and `check_element` with `check` `selected` checks, what the tree says, so a selected tab's own text is selected there too; a selector that names a control and its own text inside it names the control, as a touch does.

### What a whole screen folds

A whole screen in an answer folds what repeats.

- A plain text or image inside a row whose label already holds it, in any case, gets no line of its own, as an icon named "home" in the tab "Home", as a web link's own text and a footnote's marks do not, nor does a control named as the row at the row's very place, an element the app gives twice at one place, or a plain element named by the words of a plain text inside it, as an alert by its title, which is said at the title; the first line counts what was folded.
- A web page Safari or Chrome shows is said as it is read. The texts and links that one block of the page holds side by side are one line, its paragraph: `p` and its place, its texts quoted whole, and each link by its ref and its words where the page has it, as `p 200,516 "Istanbul," @c7e3 "[b]" "historically known as" @zkr4 "Constantinople" "," @exfo "[c]" "is the" …`. A tap takes that ref, and a selector finds a link or a text of it by its own words, as before. The page's lines come in the order the page has them, a heading before the paragraph it heads, where the tree's breadth-first order would put a heading before the paragraphs above it. A heading is a line of its own, `heading` (Chrome marks one, and Safari gives one its level), and so are a control, a field, an image and a lone link; a list is said item by item, with no line for an item's mark. A landmark of the page that holds what is listed, as `banner` or `Names, region`, and a heading's own text get none.
- A toggle that holds its own switch, as SwiftUI's, is one line: the switch inside it, a control of its words inside it, and the cell around it named by its words and its state ("Bold Text 0") get none, nor does a cell around a toggle of its words, or on its very box, as a SwiftUI Form gives a row.
- A cell of iOS 27's Settings holds a button of its words over its middle: the cell's line says both, though it joins its texts with a space more ("Capacity, 494, 38 GB" for the button's "Capacity, 494,38 GB"). So does a cell whose words begin with those of a button over all of it, as a SwiftUI List's row named "Send Feedback Paper Plane Send Feedback" by its button, the button's icon and its text, with the button "Send Feedback" over it. The mark at a row's end, a `button "chevron"` the system turns off, is not listed at all: a touch reaches the row.
- A button inside a named one on its very box is said by the named one, whatever its words, as SwiftUI gives a Button holding a Label: the app names the outer one, as "Repost", and the symbol and the text it draws name the inner one, as "Arrow Loop 12". A count at the end of the inner one's words is the outer one's value, `button "Repost" ="12"`. A button beside it in the tree on the same box stays, as it may do something else.
- A row named by the words inside it says a name that comes right after the same once; a value with no letter or of one character, as a score of 3 to 3, stays as many times as it is there.
- Placeholders an app draws while their words load, as SwiftUI draws each word as a run of one SF Symbols glyph of the private use area of plane 16, are one line, `12 placeholders (loading): their words are not drawn yet; read again`, and their glyphs name nothing. One such glyph alone, and an icon font's glyphs, as a rating's five stars, are no placeholders: they are left out of the words, as every character of the private use areas is.
- Three or more like rows in a sequence share one header (`cell x=201 clickable: ref "label" y`).
- Rows that only their context tells apart share one too, each with its context after its place (`button x=339 clickable: ref "label" y — context`, then `@d62s "Add" 137 — Product 35`). A control's context is the words of its own row alone: where those are hidden, as a first row's under a status bar the app draws behind, it has none, and never the next row's.
- A label that an element gives twice is shown once, and what tells two like elements apart, such as their place, is shown only when another line has the same name. Like names with nothing around them to tell them apart say the ids the app gave them (`button "Aa" 606,1978 clickable — id=button_theme_dark`), in the list and in a refusal that lists several matches.

Only the text is folded: `read_screen` with `selector`, selectors, refs, diffs, flows and `record_session` still reach every element. `read_screen` with `selector` gives each match's whole words where it finds 3 at most, which a read of the screen cuts past a line's length, so a paragraph a native app shows, as an article or a comment, is read whole there. `raw: true` gives every element of the tree in the structured answer as well, with its rect and the index of its parent, as [the library](library.md) has it, and a ref it gives is one `tap_screen` takes.

### Native views on Android

`read_screen` with `views` on Android reads the activity in front from the system's own dump of it, of any build, debuggable or not, with no probe: each view's class, its place in tap units, its resource id and its flags (`clickable`, `disabled`, `focused`, `selected`, `gone`, `invisible`), headed by the framework that draws most of the screen. It gives no words: `read_screen` reads them. Two or more views after one of their shape, the same classes, ids and flags all through what they hold, as a list's rows, are one line after the first, said whole, with where each is: `ConstraintLayout ×7 more as the one above, at 0,440 0,680 …`; with `selector` each is reached as before.

The answer ends with what the views leave out: under a scroll view or a view pager that holds more than it shows, places are its layout's, as its scroll moves what it draws and not its views; a dialog or a menu over the activity is a window of its own and is not there; and where views a minified build's shrinker named hold the screen, as R8 names Flutter's `V4.v` and Compose's `p3`, the framework is told by what the app's package ships: Flutter's or React Native's engine (`libflutter.so`, `libreactnative*.so`, `libhermes*.so`), or Compose where a renamed view takes the focus and draws as Compose's own does, on a screen where the agent marked none of the app's nodes as Compose's. The note says what the label goes by; where the package tells nothing, the label stays Android views and the note says that no name tells what draws there.

Compose's own content comes from the screen's elements, read first: the agent marks each node Compose made by the key `androidx.compose.ui.semantics.id` it lists, a field the node already holds, so a shrinker's names change nothing. Each marked node is a view under the view that holds it, its origin Compose, its class its role as `read_screen` names it (`button`, `text`, `image`, `textField`, `node`), its place the element's, and a password field's text is not there. The holding view is the dump's view with the holding element's resource id, else the one at its place within a pixel where no view above it scrolls; where neither gives one view, as for a dialog, whose window is not in the dump, the nodes are listed apart after the activity's views, with the note `Compose content whose holding view this read did not find`, and nothing is matched by nearness. The views Compose draws with are counted and not listed, and an app's view in an `AndroidView` stays under its holder as Android views, with a note that the composable holding it is not known in a release build. The label then goes by Compose's nodes, and the package is not read. A note says once what the elements cannot give: layout-only composables (`Row`, `Column`, `Box` with no semantics) and merged children are not listed, and a release build names no composable.

The screen is read first, as `read_screen` reads it: a lock that asks for nothing is opened, and a lock behind a PIN, pattern or password is refused with `DEVICE_LOCKED`.

On Android, while the assistant's sheet is in front a read finds no window: `read_screen` and `launch_app` answer `NOT_FOUND`, saying so, and `press_key` `home` closes the sheet once the assistant has stopped listening, some 10 s: while it listens it may take no key. An app that ended behind another app's window in its task, as its permission prompt after `manage_app stop` with `background`, is not started by a launch, which only brings that window forward: `launch_app` answers `APP_NOT_RUNNING`, naming the app in front.

An app whose main thread does not answer the system within 5 s is refused with `TIMEOUT`. `launch_app` with `probe` on Android launches as asked, and says that no probe is needed.

### Native views on a simulator

`read_screen` with `views` on a simulator reads the app's views by the view probe, which `launch_app` with `probe` puts in the app and this tool's later launches of it keep until the session ends; a read only asks the probe, and never starts the app again.

It asks at once the app reads take, each app the probe is held in and the app in front, and gives the views of the one on the screen: each view's class, a Swift name demangled and a type private to its file by its own name, with no hash of the file, its place in tap units, its accessibility identifier and label, its text (a label's, a field's, a button's title; never a secure field's, nor that of anything in one), how clear it is, and the view controller where it changes, headed by the framework that draws most of the screen, SwiftUI told from UIKit. SwiftUI draws its own text and shapes, so a SwiftUI screen has few views and fewer words: its hosting views, the UIKit views it is built on, as a field, a list or a navigation bar, and what the app gives as UIKit. On iOS 27.2 the views hold none of SwiftUI's own words: on the fixture's SwiftUI screens on an iOS 27.2 simulator, none of the 7 words `read_screen` has on its home screen and none of the 9 on its accessibility screen were in the views, and of the 9 on its form only the 3 its UIKit fields hold. `read_screen` without `views` gives those words and where they are.

Where the device tells it, the answer says whose API the app changes each view through, on a simulator and on Android. A line `origins: 212 SwiftUI, 31 UIKit, 9 system` follows the framework, and a line whose origin differs from the line above it carries a tag: `[SwiftUI]`, `[UIKit]`, `[Compose]` or `[Android views]`. The first of a run of views SwiftUI made says `(made by SwiftUI)`, a host says `host`, and a representable is named by its own type, as `MapView (UIViewRepresentable)`. SwiftUI's modifiers and wrappers, bare drawing layers and the views Compose draws with are left out of the lines and counted in a line of their own; `raw` has them, with each view's `origin`, `part`, `from`, `clip`, `quad`, `order`, `paints` and `modifiers`. With a `selector`, a SwiftUI view answers with its modifiers and `placed by SwiftUI: no constraints`, a Compose node with `placed by Compose: no layout parameters`. A read with no origin in it answers as before.

A read of an app without the probe is refused with `UNSUPPORTED`, saying what the app's bundle holds (Flutter, by `Flutter.framework`; React Native, by Hermes or `main.jsbundle`), with `launch_app restart:true probe:true` in its hint, but for a Flutter debug build, whose own widgets come all the same, as below; an app whose main thread has not answered within 2 s is refused with `TIMEOUT`, and one behind another, which iOS suspends, with `APP_NOT_RUNNING`.

On an iPhone 17 simulator, iOS 26.5, a read took 2 to 26 ms on the fixture's screens and 2 to 17 ms on apps of up to 273 views.

With a `selector` as well, the answer is the one view it names and the constraints that place it, a line each, the view's own attribute first: `leading = superview.margins.leading + 16 @1000`. A constraint the app did not make says what did, as a stack view's `(UISV-spacing)`, and a size the content gives says how hard it holds, `(content size, hugs @250, resists @750)`. The selector names a view as it names an element: `id` by its accessibility identifier, `text` by its label or text, `role` by its class, whole or by its own name (`UILabel`), and `index` one of several. Where several match, each is listed with the index that names it, and none of their constraints is read. A view with none says what places it: `placed by SwiftUI` for what SwiftUI lays out, which has none, else `placed by its frame`. The probe reads them for that view alone, in a second walk, so a read of the whole screen carries none. A view the screen moved between the two walks is found once more, and a screen that keeps moving is refused with `STALE`. On an iPhone 17 Pro simulator, iOS 27.2, the fixture's UIKit screen of 131 views gave its stack view's four, its badge's and its dot's as `UIKitScreen.swift` sets them, in 42 to 150 ms with the read of the screen before them. On Android the lines are its layout parameters.

On Android the lines are the view's layout parameters, read from inside a debuggable build, one that sets `android:debuggable`. The parent comes first, with the kind of layout it is where it only extends one, as `in LinearLayout, horizontal, gravity center_vertical, weightSum 3` or `in ScrollView, a FrameLayout`; then `width` and `height`, as `match_parent`, `wrap_content` or so many dp (`0dp (match_constraint)` in a ConstraintLayout); then what that kind places a view by. A ConstraintLayout's anchors come with their margins, as `start = parent.start + 16dp` and `top = @id/title.bottom + 8dp`, then its bias, the chain the view is in with the chain's style, the view's weight in it and its ratio. A RelativeLayout's rules are written the same way, and a LinearLayout's `weight` and `layout_gravity` and a FrameLayout's `layout_gravity` as they are named. The margins no anchor took follow as they were written (`marginStart = 4dp`, `margin = 10dp`), then the padding. A value is given in the dp it was written in, and an id by its resource name. A kind of layout whose own rules are not read, as a CoordinatorLayout's, says so in its last line. They are read as a debugger's variables pane reads them, over a debugger's connection to the app's process, the way `capture_network` `via: probe` goes in: field by field, with no method of the app called and no thread held, and the connection is let go after, so the app goes on as it was. A view inside the one a Compose layout is drawn in says `placed by Compose: no layout parameters`, and that view itself says after its own that what it holds is placed by Compose, whose modifiers this read does not reach. An app that is no debuggable build says `no layout parameters: they are read from inside a debuggable build, which this app is not`. A view no longer as the screen's read had it is refused with `STALE`, and an app another debugger holds, as Android Studio's does, with `UNSUPPORTED`. On an API 36 emulator the fixture's layouts screen gave each of its views as `res/layout/layouts.xml` writes it, in a ConstraintLayout, a LinearLayout, a RelativeLayout and a FrameLayout, each answer in 220 to 360 ms with the read of the screen before it.

An app that does not run, or that iOS suspends while its probe answers, as one asked a second after `home`, is refused with `APP_NOT_RUNNING`: this tool's next launch of it puts the probe in where its launches hold one, and `launch_app` with `probe` otherwise.

A probe held from the command line stays until `set_device restore`, or until a server that holds probes on that simulator ends, which lets them all go. `restore`, and a session's end, keep the network probe of a capture that still runs, and say so: `capture_network` `stop` lets it go.

#### `list_devices`

Call it first, or when a device does not answer. It touches nothing.

| tool           | what it does                                                                                                                                                                                                                                                                                                                                                          | inputs              |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| `list_devices` | Connected phones, simulators and emulators: which this server may drive, who holds each, and what blocks each; with `selected`, the device in use: its model, OS version, screen, agent version and the app in front, and an iPhone's readiness; with `cloud`, words of a phone, what [BrowserStack and TestMu](../guides/cloud-phones.md) offer in place of all that | `selected`; `cloud` |

```json
{}
```

```text
emulator-5554 device sdk_gphone64_arm64 (emulator)
```

Refused:

- `DEVICE_GONE`: no device is connected, and every list was read. If adb or Xcode did not answer, it says that instead

More: [Troubleshooting](../guides/troubleshooting.md), [Sharing a device](virtual-devices.md#sharing-a-device).

#### `use_device`

Use it when more than one device is connected, and to name the app under test, so that later calls need not. `device` takes a serial, a UDID, a name, a model or [a pool name](virtual-devices.md#a-device-of-the-pool).

| tool         | what it does                                        | inputs                             |
| ------------ | --------------------------------------------------- | ---------------------------------- |
| `use_device` | Selects the device to drive, and the app under test | **`device`**; `as`; `app`; `share` |

```json
{ "device": "emulator-5554", "app": "org.wikipedia" }
```

```text
selected emulator-5554: Google sdk_gphone64_arm64, Android 17, screen 1080x2400 (agent started); app org.wikipedia
```

Refused:

- `DEVICE_CLAIMED`: another process holds it. Stop that one, or give `share: true`
- `POLICY_DENIED`: the device or the app is outside `--allow-devices` or `--allow-apps`
- `INVALID_ARGUMENT`: a fifth device. A session holds 4 at most

More: [How a call runs](#how-a-call-runs), [Sharing a device](virtual-devices.md#sharing-a-device).

#### `set_device`

Use it to see your app in the dark, in another language, on a slow network or in another place. With no `value` it reads. What it sets goes back at the session's end, or with `restore`.

| tool         | what it does                                                                                                                                             | inputs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `set_device` | Reads or sets a condition, such as dark mode, the orientation, a fake GPS location, the clipboard, text size or a slow network; with no `value` it reads | **`name`**: `orientation`, `location`, `clipboard`, `dark_mode`, `text_size`, `reduce_motion`, `increase_contrast`, `bold_text`, `reduce_transparency`, `animations`, `locale`, `network`, `proxy`, `battery`, `airplane`, `wifi`, `mobile_data`, `fold`, `thermal`, `voiceover`, `color_filter`, `status_bar`, `liquid_glass`, `show_borders`, `standby`, `doze`, `battery_saver`, `standby_bucket`, `background`, `compat`, `display`, `sensor`, `web_inspector`, `auto_lock`, `assistive_touch`, `certificate`, `restore`, `preset`, `passcode`, `biometric`, `call`, `sms`, `keychain`, `memory_warning`, `shake`, `unlock`; `value`; `title`; `app`; `read`: `diff` (default), `full`, `none`; `device` |

```json
{ "name": "dark_mode", "value": "on", "read": "none" }
```

```text
dark_mode: on; put back when this session ends, or by restore; it cannot be kept past the session
```

Refused:

- `UNSUPPORTED`: this device has no such setting. See [What each platform can do](#what-each-platform-can-do)
- `PERMISSION_REQUIRED`: `keychain`, `certificate` and the whole device's language [ask the person](approvals.md)

More: [Device settings](device-settings.md) has every setting and its values.

#### `manage_simulator`

Use it when no device runs, or to make one like your user's. After `boot`, select the device with `use_device`; `create` boots and selects by itself.

| tool               | what it does                                                                                             | inputs                                                                                      |
| ------------------ | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `manage_simulator` | Lists, boots, creates and shuts down simulators and emulators; downloads iOS runtimes and Android images | **`action`**: `list`, `boot`, `create`, `shutdown`, `systems`, `download`; `name`; `device` |

```json
{ "action": "systems", "name": "iOS 27" }
```

```text
iOS, 79.0 GB free on this Mac:
  to download (GB): iOS 27.0 8.1, iOS 27.1 7.9, iOS 27.3 9.0
```

Refused:

- `NOT_FOUND`: no simulator or emulator has that name. `list` gives them
- `PERMISSION_REQUIRED`: a download, which is gigabytes, asks the person
- `POLICY_DENIED`: `create` under `--allow-devices`

More: [Simulators and emulators](virtual-devices.md).

### The window

#### `show_mirror`

Use it when a person wants to watch, or has to touch the device. The agent sees nothing in it: it reads with `read_screen`. The window stays until `close`, or until the person closes it.

| tool          | what it does                                                    | inputs                                                                                                                                 |
| ------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `show_mirror` | A live window of the device, which a person can watch and touch | **`action`**: `open`, `close`, `status`, `stats`; `quality`: `auto` (default), `high`, `standard`; `wifi`: `false` (default); `device` |

```json
{ "action": "status" }
```

```text
no mirror is open
```

Refused:

- `TIMEOUT`: the first window is still being built. Call `open` again: it waits for the same one
- `UNSUPPORTED`: this host is no Mac

More: [The window and the hub](mirror.md), [The Mac app](../guides/mac-app.md).

#### `ask_person`

Use it for what no tool can do, as Face ID on an iPhone or a code from another phone. The person sees `reason` in the live window or a notification, and presses done. With no window, a change of the screen ends the wait.

| tool         | what it does                                                                             | inputs                                              |
| ------------ | ---------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `ask_person` | Asks the person to do what a tool cannot, such as Face ID, and waits until they are done | **`reason`**; `timeoutS`: `300` (default); `device` |

```json
{ "reason": "Face ID", "timeoutS": 1 }
```

```text
no answer in 1 s: Face ID
```

Refused:

- `TIMEOUT`: the client's own time ran out first. Call it again: it waits on

More: [The Mac app](../guides/mac-app.md).

### Reading

#### `read_screen`

Use it before a touch, and whenever you need to know what is there. It is quicker and smaller than a picture, and each element has a ref to act on. `views` gives the native views instead, `raw` leaves nothing out.

| tool          | what it does                                                                                                  | inputs                               |
| ------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `read_screen` | The screen's elements, each with a ref; with `selector`, the elements it matches, with their state and bounds | `selector`; `raw`; `views`; `device` |

```json
{ "selector": { "text": "Community" } }
```

```text
@etu5 tappable "Community" 148,354 254x126
@dou1 text "Community" 148,345 190x53
```

Refused:

- `DEVICE_LOCKED`: the phone is locked, and no saved passcode opened it
- `UNSUPPORTED`: `views`, on an iPhone

More: [Reading the screen](screen.md).

#### `check_element`

Use it to prove a result, and to wait for a screen that loads: `timeoutMs` waits up to 15,000 ms. It touches nothing.

| tool            | what it does                                                                                                      | inputs                                                                                                                                                                                                                                       |
| --------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check_element` | Checks an element, pass or fail, or with `timeoutMs` waits until the check holds: `CHECK_FAILED` when it does not | `ref`; `selector`; `check`: `exists` (default), `absent`, `text`, `enabled`, `checked`, `selected`, `focused`, `moves`; `equals`; `expect`: `true` (default); `timeoutMs`: `0` (default); `read`: `diff` (default), `full`, `none`; `device` |

```json
{ "selector": { "text": "Subscribe" }, "timeoutMs": 15000, "read": "none" }
```

```text
found: @56h7 "Subscribe"
```

Refused:

- `CHECK_FAILED`: the check does not hold. The answer has what it found, and the nearest elements
- `AMBIGUOUS`: more than one element matches

More: [Waits](answers.md#waits).

#### `take_screenshot`

Use it for what has no words: a chart, a colour, a layout. `width` makes it small, `ref` cuts out one element, and `watchMs` says what moved. For everything else `read_screen` costs less.

| tool              | what it does                                               | inputs                                                                                         |
| ----------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `take_screenshot` | An image of the screen, or with `watchMs` what moved on it | `points`; `width`; `watchMs`; `strip`; `file`; `overwrite`; `inline`; `ref`; `marks`; `device` |

```json
{ "width": 540 }
```

```text
image 540x1200 px; its pixel x,y is tapped at x × 2.000, y × 2.000
```

Refused:

- `POLICY_DENIED`: `file` is outside the folders this server writes in
- `INVALID_ARGUMENT`: `file` is there already. Give `overwrite: true`

More: [Screenshots](screen.md#screenshots).

### Acting

#### `tap_screen`

Use it for every touch that stays in place. `count: 2` is a double tap, and `holdMs` a long press.

| tool         | what it does                                                     | inputs                                                                                             |
| ------------ | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `tap_screen` | Taps a target; `count: 2` is a double tap, `holdMs` a long press | `ref`; `x`; `y`; `selector`; `count`; `holdMs`; `read`: `diff` (default), `full`, `none`; `device` |

```json
{ "selector": { "text": "Save" }, "read": "none" }
```

```text
tapped @0mqo "Save"
```

Refused:

- `AMBIGUOUS`: more than one element matches. The answer lists their refs: use one
- `NOT_FOUND`: nothing matches. The answer has the nearest labels
- `STALE`: the screen was replaced since the ref was read. Read it again

More: [Targets](answers.md#targets).

#### `swipe_screen`

Give one of five: `direction` for a swipe, `until` to scroll to an element, `to` to drag, `scale` to pinch, `pointers` for free paths. `until` is the way to a row that is off the screen.

| tool           | what it does                                                                                                           | inputs                                                                                                                                                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `swipe_screen` | Moves a finger: a swipe, a scroll until an element is on the screen, a drag, a pinch, or free paths of several fingers | `direction`: `up`, `down`, `left`, `right`; `ref`; `x`; `y`; `selector`; `until`; `maxSwipes`; `distance`; `exact`; `to`; `durationMs`; `holdMs`; `scale`; `pointers`; `read`: `diff` (default), `full`, `none`; `device` |

```json
{ "direction": "up", "until": { "text": "Political borders" }, "maxSwipes": 25, "read": "none" }
```

```text
found @gcu1 text "According to Kevork Bardakjian, in Armenian literature, Ara…" 517,2139 after 23 swipes (only a part of its words: nothing here reads "Political borders" alone)
```

Refused:

- `NOT_FOUND`: the list ended, or `maxSwipes` ran out. The answer says which
- `INVALID_ARGUMENT`: two of the five at once

More: [What an action answers](answers.md#what-an-action-answers).

#### `type_text`

Use it to fill a field. Give the field as the target, and it is tapped first. The text is added to what is there, unless `replace` is `true`. `submit` presses enter after it.

| tool        | what it does                                                        | inputs                                                                                                           |
| ----------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `type_text` | Types up to 500 characters into the focused field, or into a target | **`text`**; `ref`; `x`; `y`; `selector`; `replace`; `submit`; `read`: `diff` (default), `full`, `none`; `device` |

```json
{ "text": "Ağrı Dağı", "selector": { "text": "Search Wikipedia" }, "read": "none" }
```

```text
typed (9 characters)
```

Refused:

- `NO_FOCUS`: no field has the focus, and none was given

More: [The on-screen keyboard](screen.md#the-on-screen-keyboard).

#### `press_key`

Use it for `back`, `home`, `enter`, the volume, or a shortcut as `command+a`. `hide_keyboard` closes the keyboard. On iOS, `back` taps the back button of the navigation bar.

| tool        | what it does                                                             | inputs                                                                 |
| ----------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| `press_key` | Presses a key or a button; `hide_keyboard` closes the on-screen keyboard | **`key`**; `count`; `read`: `diff` (default), `full`, `none`; `device` |

```json
{ "key": "back", "read": "none" }
```

```text
pressed back
```

Refused:

- `UNSUPPORTED`: the device has no such key, or this screen no back button
- `POLICY_DENIED`: `home` and `app_switch`, on a server started with `--no-home`

More: [What each platform can do](#what-each-platform-can-do).

#### `run_steps`

Use it when you know the next few actions: it saves a round trip for each. `run_steps` runs up to 30 steps, each another tool's call. All are checked before the first one acts.

| tool        | what it does               | inputs                                                          |
| ----------- | -------------------------- | --------------------------------------------------------------- |
| `run_steps` | Up to 30 tools in one call | **`steps`**; `read`: `diff` (default), `full`, `none`; `device` |

```json
{
  "steps": [
    { "tool": "tap_screen", "selector": { "text": "Contents" } },
    { "tool": "swipe_screen", "direction": "up", "until": { "text": "Cuisine" } },
    { "tool": "tap_screen", "selector": { "text": "Cuisine" } }
  ]
}
```

```text
1. tapped @cl6z "Contents"
2. found @47uw tappable "Cuisine" 686,2214 after 2 swipes
3. tapped @47uw "Cuisine"
```

Refused:

- the first step that fails, with its own code. The steps before it stand, the rest are not run
- `INVALID_ARGUMENT`: a step is wrong. Nothing was done

More: [Steps in one call](answers.md#steps-in-one-call).

#### `answer_alert`

Use it when the system asks something over your app, as a permission. With no `answer` it reads the alert. `answer` takes a button's words, or `allow` and `deny` in any language of the device.

| tool           | what it does                               | inputs                                                       |
| -------------- | ------------------------------------------ | ------------------------------------------------------------ |
| `answer_alert` | Reads the open system alert, or answers it | `answer`; `read`: `diff` (default), `full`, `none`; `device` |

```json
{ "answer": "Don’t allow" }
```

```text
answered the system alert: "Don’t allow"
```

Refused:

- `NOT_FOUND`: no system alert is open, or it has no such button. An alert of the app itself is `tap_screen`'s

More: [System alerts](push-and-links.md#system-alerts).

### Apps

#### `open_link`

Use it to reach a screen without tapping there. `settings` opens a page of Settings, and `links` lists what an app opens, opening nothing.

| tool        | what it does                                                     | inputs                                                                                              |
| ----------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `open_link` | Opens a link or a Settings page, or lists the links an app opens | `url`; `settings`; `links`; `verify`; `restart`; `read`: `diff` (default), `full`, `none`; `device` |

```json
{ "url": "https://en.wikipedia.org/wiki/Mount_Ararat", "read": "none" }
```

```text
opened https://en.wikipedia.org/wiki/Mount_Ararat
```

Refused:

- `NOT_FOUND`: no app opens the link
- `PERMISSION_REQUIRED`: a scheme the selected app does not take, or a link that calls a number, [asks the person](approvals.md#links-that-ask)

More: [Links](push-and-links.md#links).

#### `launch_app`

Use it to bring the app to the front, or with `restart: true` to begin on its first screen. Its saved data stays: to begin with none, `manage_app` `clear`.

| tool         | what it does                                                           | inputs                                                                                                   |
| ------------ | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `launch_app` | Launches the app, or brings it to the front; `restart` starts it fresh | `app`; `restart`; `args`; `env`; `language`; `probe`; `read`: `diff` (default), `full`, `none`; `device` |

```json
{ "restart": true, "read": "none" }
```

```text
restarted org.wikipedia, which was running
```

Refused:

- `NOT_FOUND`: the app is not installed
- `APP_NOT_RUNNING`: it died as it started. The answer has its last log lines
- `POLICY_DENIED`: the app is outside `--allow-apps`

More: [Launching an app](apps.md#launching-an-app).

#### `manage_app`

Use it to install a build, stop the app, empty its data, set a permission, or build your project and run it.

| tool         | what it does                                                                                 | inputs                                                                                                                                                                                                                                                                                                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `manage_app` | Installs, lists, stops and manages apps and their permissions, and builds and runs a project | **`action`**: `list`, `state`, `install`, `uninstall`, `clear`, `grant`, `revoke`, `reset_permission`, `run_job`, `build_and_run`, `stop`, `suspend`, `resume`, `signal`, `await_exit`; `app`; `path`; `files`; `fresh`; `service`; `scheme`; `configuration`; `args`; `env`; `all`: `false` (default); `read`: `diff` (default), `full`, `none`; `background`; `device` |

```json
{ "action": "state" }
```

```text
org.wikipedia: foreground
```

Refused:

- `PERMISSION_REQUIRED`: what loses data, and `build_and_run`, [ask the person](#what-asks-the-person-first)
- `BUILD_FAILED`: the project did not build. The answer quotes why
- `UNSUPPORTED`: an action of another platform, as `suspend` on Android

More: [Installing and building](apps.md#installing-and-building).

#### `transfer_files`

Use it to see what your app saved, to start it with prepared data, or to put a photo in the gallery. `list`, `prefs` and `sql` read; `pull` and `push` move the whole data.

| tool             | what it does                                                                                                                                                                   | inputs                                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `transfer_files` | Moves files between this Mac and the device: an app's data out or in, and photos or videos into the gallery; reads its files, preferences and databases, and sets a preference | **`action`**: `pull`, `push`, `media`, `list`, `prefs`, `sql`; `path`; `app`; `key`; `value`; `device` |

```json
{ "action": "list" }
```

```text
dev.app: 7 B in 1 file
Documents/ 7 B
  notes.json 7 B
```

Refused:

- `UNSUPPORTED`: a release build on Android, or an app on an iPhone not signed for development
- `PERMISSION_REQUIRED`: `push`, and removing a preference
- `POLICY_DENIED`: `path` is outside the folders this server reads and writes in

More: [An app's files, preferences and databases](apps.md#an-apps-files-preferences-and-databases).

#### `send_push`

Use it to see how the app takes a push, with no server. With no `type` and no content it sends nothing, and says which types this device takes.

| tool        | what it does                                                                   | inputs                                                                                                         |
| ----------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `send_push` | Sends the app a push notification; with no `type`, says what this device takes | `app`; `type`; `title`; `body`; `image`; `data`; `payload`; `read`: `diff` (default), `full`, `none`; `device` |

```json
{ "title": "Order 42 shipped", "read": "none" }
```

```text
pushed to dev.app (as alert: no type was given)
```

Refused:

- `UNSUPPORTED`: this device or build takes no push of that type. The hint names those that work
- `INVALID_ARGUMENT`: `payload` beside `title`, `body`, `image` or `data`

More: [Push notifications](push-and-links.md#push-notifications).

### Checks

#### `check_screen`

Use it when a screen is done, for its accessibility, or to compare it with a saved picture or its design. It touches nothing in the app. An audit's first lines read like `WCAG 2.2 AA, this screen: 3 failed, 1 for a person; 8 of 55 criteria tested, 47 not`, then each finding.

| tool           | what it does                                                                                                                                  | inputs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check_screen` | Checks the whole screen: its accessibility findings by WCAG, the screen against a saved image or a Figma frame, or that frame's accessibility | **`check`**: `accessibility`, `visual`, `visual_baseline`, `accessibility_baseline`, `design`; `name`; `dir`; `tolerance`: `0.1` (default); `masks`; `types`: `contrast`, `elementDetection`, `hitRegion`, `sufficientElementDescription`, `dynamicType`, `textClipped`, `trait`, `imageContrast`, `duplicateLabel`; `maxIssues`: `50` (default); `standard`: `wcag22-aa`, `wcag21-aa`, `wcag20-aa`, `wcag22-aaa`; `settings`: `text`, `dark`, `contrast`, `bold`, `landscape`; `baseline`; `design`; `node`; `device` |

```json
{ "check": "accessibility" }
```

```text
WCAG 2.2 AA, this screen: 0 failed, 0 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.
```

Refused:

- `CHECK_FAILED`: `visual` differs past `tolerance`
- `NOT_FOUND`: no saved picture has that name. Make one with `visual_baseline`

More: [The accessibility audit](accessibility.md), [With a design](../guides/compare-a-screen.md#with-a-design).

#### `read_logs`

Use it after a crash, a freeze or a failed step. It gives the app's own lines since the last action. `source: crashes` gives why the app died.

| tool        | what it does                                                                                                                                            | inputs                                                                                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read_logs` | The app's log with secrets hidden, or with `source: crashes` its crash, ANR and exit reports, or with `source: notifications` those it posted (Android) | `source`: `app` (default), `crashes`, `notifications`; `app`; `since`; `level`: `verbose`, `debug`, `info` (default), `warn`, `error`; `contains`; `limit`; `symbols`; `device` |

```json
{ "level": "warn", "limit": 25, "since": "3m" }
```

```text
25 lines of org.wikipedia from logcat --pid=22648 since 2026-12-26T10:04:31.105Z (262 older lines left out)
every line: 12-26, pid 22648, left out below
13:07:10.646 23026 W libc    : Access denied finding property "vendor.mesa.virtgpu.kumquat"
13:07:10.646 23026 E MESA    : Failed to open rendernode: No such file or directory
```

Refused:

- `UNSUPPORTED`: `source: notifications`, on iOS

More: [Logs and crashes](logs.md), [Debugging a failure](../guides/debugging.md).

### Evidence

#### `record_session`

Use it when somebody else has to see what happened. `video` and `report` keep a test, `flight` an app's last seconds before a crash, `timeline` the screen, the log and the frames on one clock. Call `start`, do the steps, then `stop`; `bug` takes `write` alone.

| tool             | what it does                                                                                                                                                                                                                                                        | inputs                                                                                                                                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `record_session` | Keeps evidence: a video of the screen, a test report in one HTML file, a timeline, an app's last seconds, kept on a crash or a stall, or what an app did while tests run elsewhere, with nothing on its device; or a problem report to read before opening an issue | **`kind`**: `video`, `report`, `timeline`, `flight`, `measure`, `bug`; **`action`**: `start`, `stop`, `write`; `file`; `overwrite`; `maxSeconds`: `1800` (default); `dir`; `app`; `scenario`; `device` |

```json
{ "kind": "video", "action": "stop" }
```

```text
checkout.mp4: 7.4 s, 2 frames, 1080x2400, avc1
```

Refused:

- `NOT_FOUND`: `stop` with none started
- `DEVICE_CLAIMED`: a recording of this device runs already
- `UNSUPPORTED`: `flight` and `timeline`, on an iPhone with no runner

More: [Evidence](../guides/evidence.md).

#### `capture_network`

Use it when the screen shows an error, to see which request failed and what came back, and to make requests fail on purpose. `har` reads a saved file with no device.

| tool              | what it does           | inputs                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `capture_network` | The app's HTTP traffic | **`action`**: `paths`, `start`, `read`, `stop`, `mock`, `throttle`, `check`, `release`, `send`; `via`: `proxy`, `probe`, `packets`, `bytes`, `trace`, `dart`; `proxy`; `app`; `bodies`; `har`; `id`; `ids`; `path`; `shape`; `diff`; `after`; `contains`; `method`; `status`; `limit`; `save`; `overwrite`; `rules`; `add`; `rule`; `has`; `edit`; `timeoutMs`; `absent`; `count`; `from`; `unmatched`: `pass`, `fail`; `strict`; `throttle`; `device` |

```json
{ "action": "read", "har": "shop.har", "contains": "checkout" }
```

```text
3 of 3 that match, of 16 from shop.har; last id 9
bodies: 3 of 3 in the file; read with har and id gives one request whole
7 POST https://api.shop.test/v1/checkout 401 96 ms 55 B
8 POST https://api.shop.test/v1/checkout 500 2367 ms 75 B
9 POST https://api.shop.test/v1/checkout 201 96 ms 34 B
```

Refused:

- `UNSUPPORTED`: that way does not reach this app, as the probe a release build. The hint names one that does
- `CHECK_FAILED`: `check` found no such request
- `PERMISSION_REQUIRED`: `send`, for all but GET, HEAD and OPTIONS

More: [Network debugging](../guides/network.md), [every action](network.md), [Which way to take](network-sources.md#which-way-to-take).

### Inside an app

#### `inspect_app`

Use it where `read_screen` cannot see: the page of a web view (`web_`), the console of a React Native app (`rn_`), an iPhone with nothing installed (`ax_`).

| tool          | what it does                                                                                                                                                        | inputs                                                                                                                                                                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inspect_app` | Inside an app: a debuggable app's web view, a debug React Native app through Metro, or an iPhone's screen with no signing, by the phone's own accessibility service | **`action`**: `web_pages`, `web_elements`, `web_click`, `web_eval`, `web_measure`, `rn_targets`, `rn_logs`, `rn_reload`, `rn_dev_menu`, `ax_list`, `ax_press`; `app`; `page`; `selector`; `js`; `metro`: `localhost:8081` (default); `target`; `ms`: `3000` (default); `name`; `device` |

```json
{ "action": "web_click", "selector": "#pay" }
```

```text
clicked button "Pay"
```

Refused:

- `NOT_FOUND`: nothing on the page matches, no Metro answers at `metro`, or the app shows no web view that can be inspected, as in a release build
- `POLICY_DENIED`: `web_eval`, on a server started with `--locked`

More: [Web views](web-views.md), [Testing a React Native app](../guides/react-native.md).

#### `debug_app`

Use it when the app crashes, hangs or shows a wrong value and the log does not say why. `stacks` says what each thread does now. `break` sets a breakpoint: go on with the other tools, and the call that meets it returns the stack and the variables. A stopped app takes no input until `continue` or `detach`.

| tool        | what it does                                                                                                                                                                     | inputs                                                                                                                                                                                          |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `debug_app` | A debugger on the running app: every thread's stack, a stop at a line, a function, a throw or a crash, the variables there, an expression and steps. On Android the stacks alone | **`action`**: `stacks`, `break`, `clear`, `wait`, `variables`, `evaluate`, `over`, `into`, `out`, `continue`, `detach`; `at`; `when`; `hits`; `expression`; `frame`; `seconds`; `app`; `device` |

```json
{ "action": "variables" }
```

```text
in #0:
  ms: Double = 7
  end: Date = 2026-12-26 13:42:59 UTC
```

Refused:

- `APP_STOPPED`: any other tool that would touch or read the app while it stands still
- `NOT_FOUND`: no code of the app at that line or by that name
- `PERMISSION_REQUIRED`: `evaluate`, or `break` with `when`, and nobody said yes: both run code in the app
- `UNSUPPORTED`: an app that is not built for debugging, one that another debugger holds, or `break` on Android

More: [The debugger](debugger.md), [Debugging a failure](../guides/debugging.md).

### Measuring

#### `measure_performance`

Use it for a number: `launch`, `scroll`, `frames`, `cpu`, `heap`, or a `snapshot` of now. The run is kept, so that `compare_performance` can judge the next one.

| tool                  | what it does                                                                                                                                                                  | inputs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `measure_performance` | Measures by `metric`: launch time, a list's frames as it scrolls, why frames were slow and an iPhone's hangs, where CPU time goes, a heap dump, or CPU, memory and frames now | **`metric`**: `snapshot`, `launch`, `scroll`, `frames`, `cpu`, `heap`; `app`; `cpuWindowMs`: `2000` (default); `also`: `threads`, `network`, `energy`, `anonMemory`, `startInfo`, `surface`, `battery`, `exits`, `size`; `batteryWindowMs`: `30000` (default); `scenario`; `remeasure`; `mode`: `cold` (default), `warm`, `hot`; `repeats`; `compile`: `speed`, `speed-profile`, `verify`; `trace`; `baselineProfile`; `probe`; `baseline`; `direction`: `up`, `down`; `swipes`; `x`; `y`; `selector`; `seconds`; `what`: `frames` (default), `hangs`, `xct_hitches`, `xct_launch`; `dsym`; `profile`: `java_hprof`, `heapprofd`; `device` |

```json
{ "metric": "launch", "repeats": 5 }
```

```text
measurement pm-efb30c97 (virtual device: relative, compare only with the same kind of device)
cold launch: 986 ms (COLD), 658 ms (COLD), 693 ms (COLD), 724 ms (COLD), 810 ms (COLD)
median: 724 ms, longest 986 ms
noise: this Mac was loaded
```

Refused:

- `UNSUPPORTED`: an iPhone with no runner, or a metric of the other platform
- `APP_NOT_RUNNING`: the app is not in front, for a measure of a running app

More: [Measuring performance](../guides/performance.md), [Performance](perf.md).

#### `compare_performance`

Use it after a change, to know whether the app got slower. Its first line is `PASS`, `REGRESSION` or `INCONCLUSIVE`. It needs a baseline of three runs, or a budget.

| tool                  | what it does                                                                                                                     | inputs                                                                                                                                                                                                                                                                                                                                                            |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compare_performance` | The performance gate: kept runs against the baseline and budgets; with `query`, a table from a kept trace, by SQL or by its name | `action`: `compare` (default), `why`, `reference`, `budget`, `baseline`, `dashboard`, `functions`, `prune`, `query`; `limitGb`; `dryRun`; `from`; `to`; `app`; `scenario`; `deviceClass`; `last`: `1` (default); `replace`; `kind`; `max`; `min`; `format`: `text` (default), `json`, `junit`; `dsym`; `trace`; `sql`; `table`; `limit`: `50` (default); `device` |

```json
{ "action": "compare" }
```

```text
INCONCLUSIVE: dev.app idle: no baseline and no budget, so nothing judged it: keep one with compare_performance baseline, or appdyno perf baseline
```

Refused:

- `NOT_FOUND`: no run was kept yet. Measure first

More: [How the gate decides](../guides/performance.md#how-the-gate-decides).

### Replaying

#### `run_flow`

Use it to keep what you just did as a test. `record`, do the steps with the other tools, then `stop` with `file`. `run` replays one file; `test` runs a file or a folder to one verdict, with [a report](flow-runs.md#what-a-run-leaves). `devices` takes 2 to 4 at once.

| tool       | what it does                                                                                                                                      | inputs                                                                                                                                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run_flow` | Records actions as a repeatable test, replays it with no model, runs a folder of them to one verdict, exports it as Maestro YAML and imports that | **`action`**: `record`, `stop`, `save`, `run`, `test`, `export`, `import`; `file`; `to`; `from`; `params`; `envFile`; `overwrite`; `iterations`; `remeasure`; `retries`; `tags`; `scenario`; `devices`; `device` |

```json
{ "action": "stop", "file": "flows/article.flow", "overwrite": true }
```

```text
stopped, and saved 4 steps to …/flows/article.flow

app org.wikipedia

stop
launch
tap text="Search"
type "Ağrı Dağı" id=search_text_view
```

Refused:

- the first step of a `run` that fails, with its own code and the step's number. The teardown still runs
- `PERMISSION_REQUIRED`: a flow's `prepare` step, which runs a command on this Mac
- `NOT_FOUND`: a device of `devices` is neither held nor connected. Nothing ran
- `INVALID_ARGUMENT`: an `import` over a file that is there, with no `overwrite`. Nothing was written

More: [Flows](../guides/flows.md), [Move from Maestro](../guides/move-from-maestro.md), [Flow files](flow-files.md), [Running flows](flow-runs.md).

## Listing only some tools

A client reads the whole list of tools in every session. `--toolsets`, or `APPDYNO_TOOLSETS` in its environment, makes a server list only the groups it names:

```sh
appdyno mcp --toolsets core,network,perf
```

The sizes are characters of the list a client is sent; the whole list is 48,056.

| group      | tools                                                                                                                                                                                           | size   |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `core`     | `list_devices`, `use_device`, `read_screen`, `take_screenshot`, `check_element`, `tap_screen`, `swipe_screen`, `type_text`, `press_key`, `run_steps`, `answer_alert`, `launch_app`, `open_link` | 16,392 |
| `device`   | `manage_simulator`, `set_device`, `ask_person`, `show_mirror`                                                                                                                                   | 5,522  |
| `apps`     | `manage_app`, `transfer_files`, `send_push`, `inspect_app`                                                                                                                                      | 6,636  |
| `evidence` | `read_logs`, `check_screen`, `record_session`, `run_flow`, `debug_app`                                                                                                                          | 9,009  |
| `network`  | `capture_network`                                                                                                                                                                               | 4,296  |
| `perf`     | `measure_performance`, `compare_performance`                                                                                                                                                    | 6,256  |

A group is a shorter list, not a permission: those are the server's `--allow-` flags. The command line, the library and `run_steps` reach every tool, whatever is listed.

A [goal's prompt](../guides/goals.md) is offered only where every tool it calls is listed. Each needs these groups:

- `reproduce_bug`: `core`, `device`, `evidence` and `network`
- `check_slowdown`: `device`, `evidence` and `perf`
- `make_regression_test`: `core`, `device` and `evidence`

## Pages with the details

| page                                                | what it answers                                              |
| --------------------------------------------------- | ------------------------------------------------------------ |
| [Answers and targets](answers.md)                   | what comes back, how an element is found, every refusal code |
| [Reading the screen](screen.md)                     | elements, refs, native views, pictures                       |
| [The accessibility audit](accessibility.md)         | what is measured against WCAG                                |
| [Apps](apps.md)                                     | launch, install, data, permissions, photos                   |
| [Push, links and alerts](push-and-links.md)         | what a push reaches, which app opens a link                  |
| [Device settings](device-settings.md)               | every setting, and how it is put back                        |
| [Network capture](network.md)                       | every action, with its rules                                 |
| [Where a capture sees requests](network-sources.md) | the probe, the proxy, the trace                              |
| [Logs and crashes](logs.md)                         | what is read on which device                                 |
| [The debugger](debugger.md)                         | stacks, breakpoints and values of a running app              |
| [Simulators and emulators](virtual-devices.md)      | start, slim down, download, share                            |
| [What asks the person](approvals.md)                | how it asks, and how to allow it ahead                       |

### Accessibility standards

An audit measures WCAG 2.2 AA, or the standard you name: [Standards](accessibility.md#standards).

### A saved device passcode

A passcode you save opens a locked phone, and nothing reads it back: [A saved device passcode](device-settings.md#a-saved-device-passcode).

## What asks the person first

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/approval.dark.svg">
  <img src="../images/approval.svg" alt="An AI agent asks to clear an app's data. appdyno stops, as this loses data, and asks the person in the client's own prompt, naming the app, the device and what is lost. The person says yes, and only then does appdyno clear the data and answer the agent. On a no, or no answer, nothing is done">
</picture>

These lose what a person may want, so each waits for the person's yes. The power controls, calls and some links ask too: [What asks the person first](approvals.md).

- `manage_app uninstall`: the app and all it keeps on the device
- `manage_app clear`: all the app keeps, and so a flow's `fresh clear` and its `clear` step under `run_flow`
- `transfer_files push`: all the app keeps now, which the folder's data replaces
- `manage_app revoke`: a permission the app was given, and `reset_permission`: one put back at the session's end
- `manage_app grant`: on an iPhone only, where `grant` resets the permission to ask, which loses the answer the person gave. A simulator's and Android's lose nothing and ask nothing
- `set_device keychain`: every item apps keep in the keychain
- `transfer_files prefs`: removing a key, with `value: null`; one an agent removed is put back at the session's end
- `debug_app evaluate`, and `break` with `when`: code of the caller's run in the app, asked once for each debugger

## What each platform can do

What a platform cannot do is refused with `UNSUPPORTED` and the reason. To connect a device: [an Android phone](../guides/android-phone.md), [an Android emulator](../guides/android-emulator.md), [an iPhone](../guides/iphone.md), [an iOS simulator](../guides/ios-simulator.md).

| feature                                          | Android                                                      | simulator                                                                                            | iPhone                                                               | iPhone, nothing installed                                      |
| ------------------------------------------------ | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------- |
| volume buttons                                   | yes                                                          | yes (no way to read back)                                                                            | the runner                                                           | its input services                                             |
| clear an app's data                              | `pm clear`                                                   | empties its container                                                                                | development-signed apps                                              | development-signed apps                                        |
| reads with no signing                            | no need                                                      | no need                                                                                              | `inspect_app` `ax_list`: words and ids                               | every read: the picture's words, the walk's ids                |
| an app's log while it runs                       | logcat                                                       | `log show`                                                                                           | its log relay, from the first launch or read                         | its log relay, as with the runner                              |
| what each thread does now (`debug_app` `stacks`) | debuggable builds: Kotlin and Java (not yet run on a device) | yes, the app running on                                                                              | development-signed apps (not yet run on a phone)                     | development-signed apps (not yet run on a phone)               |
| breakpoints, values, steps (`debug_app`)         | no                                                           | yes                                                                                                  | development-signed apps (not yet run on a phone)                     | development-signed apps (not yet run on a phone)               |
| native views (`read_screen` `views`)             | the system's dump, no probe                                  | the view probe: `launch_app` `probe`                                                                 | no                                                                   | no                                                             |
| download, replace app data                       | debuggable builds                                            | yes                                                                                                  | development-signed apps                                              | development-signed apps                                        |
| grant, revoke a permission                       | `pm grant`, `pm revoke`                                      | `simctl privacy`                                                                                     | reset to ask, then `answer_alert`                                    | no: the runner resets one                                      |
| a permission back to never asked                 | revoked, its two flags cleared, put back                     | no                                                                                                   | no                                                                   |
| launch environment                               | no: args are intent extras                                   | yes                                                                                                  | yes                                                                  | yes                                                            |
| dark mode, text, motion, contrast                | yes                                                          | yes                                                                                                  | `devicectl`                                                          | `devicectl`                                                    |
| reduce transparency                              | no: its blurs are a developer option                         | yes                                                                                                  | `devicectl`                                                          | `devicectl`                                                    |
| animations                                       | yes                                                          | no: use `reduce_motion`                                                                              | no                                                                   | no                                                             |
| locale                                           | per app, API 33+; `app ""` or below: the whole device        | per app; `app ""`: the whole simulator                                                               | per app, the tool's launches; `app ""`: the whole phone, in Settings | per app, the tool's launches; `app ""`: no, the runner sets it |
| Web Inspector, Auto-Lock, AssistiveTouch         | no                                                           | no: its Settings has none                                                                            | in Settings, by the runner                                           | no, the runner sets them                                       |
| slow network                                     | emulator; a phone's downloads, 13+                           | no                                                                                                   | Xcode's conditions                                                   | Xcode's conditions                                             |
| thermal state                                    | no                                                           | no                                                                                                   | Xcode's conditions                                                   | Xcode's conditions                                             |
| biometrics                                       | an emulator's fingerprint                                    | yes                                                                                                  | no: `devicectl` simulates none                                       | no                                                             |
| airplane, Wi-Fi, mobile data                     | yes, read back                                               | no: it has the Mac's network                                                                         | no                                                                   | no                                                             |
| keychain                                         | no: Android has none                                         | emptied, counted                                                                                     | no                                                                   | no                                                             |
| fold pose                                        | a foldable, API 31+: every pose it lists, put back           | a simulator with two displays (iPhone Duo, Xcode 27.1+): closed, half, open, put back; any other: no | no                                                                   | no                                                             |
| incoming call, SMS                               | emulator only                                                | no: no telephony                                                                                     | no                                                                   | no                                                             |
| battery level                                    | yes                                                          | no: it only draws one                                                                                | no                                                                   | no                                                             |
| battery charger, health; sensors                 | emulator only                                                | no                                                                                                   | no                                                                   | no                                                             |
| answering a call                                 | emulator only                                                | no                                                                                                   | no                                                                   | no                                                             |
| proxy                                            | yes, put back                                                | follows the Mac's                                                                                    | no: its Wi-Fi settings                                               | no: its Wi-Fi settings                                         |
| memory warning                                   | a trim level above the app's                                 | every app on it, one a call                                                                          | `devicectl` (not yet run on a phone)                                 | `devicectl` (not yet run on a phone)                           |
| shake                                            | an emulator's accelerometer                                  | yes                                                                                                  | no: only by hand                                                     | no: only by hand                                               |
| photos and videos into the library               | pushed, scanned, taken out at `restore`                      | `simctl addmedia`, no delete                                                                         | no                                                                   | no                                                             |
| app ended in the background                      | `am kill`                                                    | SIGKILL of its process                                                                               | `devicectl` (not yet run on a phone)                                 | `devicectl` (not yet run on a phone)                           |
| Doze, Battery Saver, standby bucket, background  | yes, on battery, put back                                    | no                                                                                                   | no                                                                   |
| an app's jobs run now                            | `cmd jobscheduler run -f`                                    | no                                                                                                   | no                                                                   |
| App Links verified again                         | API 31+, states and choice put back                          | no                                                                                                   | no                                                                   |
| an app's target behaviours (`am compat`)         | a debuggable app, or any on a userdebug build; put back      | no                                                                                                   | no                                                                   |
| display size and density                         | yes, put back; not over its network                          | no                                                                                                   | no                                                                   |
| a still status bar                               | SystemUI's demo mode, put back                               | `simctl status_bar`, put back                                                                        | no                                                                   |

An iPad on a cable is driven as an iPhone is.

### An iPhone with nothing installed

On iOS 27 and later an iPhone works with no runner on it. Its screen is read from its picture, and touched through its own input services. What that changes:

- A read takes about 1.5 s, where the runner takes 0.1 s.
- `measure_performance`, `record_session` `flight` and `timeline`, and a measured `run_flow` are refused.
- Typing goes by the keyboard layout the phone reports. If the field then holds other text, the answer says so and names the layout to switch the phone to.
- A touch on a screen that changed since the read is not refused as `STALE`.

`appdyno ios build` installs [the runner](../guides/iphone.md#the-runner). `list_devices` says which way is in use: `drive: bare` or `drive: runner`.

### An Android app that targets API 37

Such an app reaches this Mac or the local network only with the `ACCESS_LOCAL_NETWORK` permission. Without it, its requests hang, and `measure_performance` `snapshot` and `capture_network` count 0 bytes.

### On a Linux host

On Linux appdyno drives Android alone. What only a Mac does is refused with `UNSUPPORTED`, in a sentence that names the host. The guide is [appdyno on Linux](../guides/linux.md).

| asked for                                                                                                                                                                                                                                                       | the answer                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| an iOS device: `use_device` with a simulator's or an iPhone's id, `manage_simulator` `create`, iOS devices for the pool, `manage_app` `build_and_run` of an Xcode project, `inspect_app` `ax_list` and `ax_press`, `appdyno ios build`, `appdyno pair --device` | `iOS devices need a Mac; this host is Linux`                                               |
| `show_mirror`, each of its actions, and `appdyno mirror`                                                                                                                                                                                                        | `the live window needs a Mac; this host is Linux`                                          |
| `appdyno hub`                                                                                                                                                                                                                                                   | `the hub needs a Mac; this host is Linux`                                                  |
| the words of a screen whose tree has none, read from its picture                                                                                                                                                                                                | the read says why it has none: `reading a picture's words needs a Mac; this host is Linux` |

appdyno's network proxy, and `set_device` `certificate`, need `openssl` on the PATH. `appdyno test share --zip` needs `zip`.
