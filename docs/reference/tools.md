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

A `swipe_screen` with `until` that finds its element cut by the edge its swipes bring things in from, to less than half of what its like neighbours show, swipes once more, as so little of it takes no touch. After a swipe that moved nothing, as one that began on a snackbar over the foot of the list, the next begins at the middle of the list, before the list is said to be at its end. One whose selector matches several on the screen has found what it looked for, as a web page gives a heading as a text, a button and a text in one row: it stops and lists each, `found 3 that match text="Names" after 1 swipes: …`, for a touch to name one by its ref or `index`. A search that passed the words with another `role` than the one asked for says which, as a web page's heading may read as a `text`. A touch on a control whose middle is a smaller control of other words, as a mini player's Pause, goes to a point of it clear of that one and says where, or says whose middle it is where none is clear: one of its own or of its container's, as a control of another part of the tree in its box, a row's scrolled under a floating tab bar within a tab, lies under the tab's bar and takes no touch there; a control whose middle another drawn over it holds, as a tab bar over a row scrolled under it, is touched at its middle still, and the answer says that one may take the touch, but not of one that holds the whole screen, as a Flutter dialog's barrier, which its tree gives after the dialog; a switch row that holds its own switch, as SwiftUI's Toggle, is touched on that switch. A touch on a control the app has turned off is sent, and the answer says `which is not enabled`.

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
Flutter widgets the app made, as built, a covered page's too (type file:line, :line in the file before it, "text" @ref of the element that shows it):
FixtureApp main.dart:13 > MaterialApp :20 > HomePage :20 > Scaffold :57
 Column main.dart:59
  Wrap main.dart:68
   ElevatedButton main.dart:71 > Text :73 "Send" @xzbf
```

The service's address is the line the app logs as it starts, `The Dart VM service is listening on …`, read from logcat or the simulator's log, its port forwarded through `adb` on Android for the call and taken back after it. A line gone from a full log is logged again by `launch_app restart:true`. A release build has no VM service: the answer says so once a session, and the views and the screen read as before. A profile build has a VM service and no widget inspector. The file and line need a build that records where its widgets are made, as `flutter run` builds and `flutter build apk --debug` do; `flutter build ios --debug` does not, and the answer says so. The first read tells the app's inspector which package is the app's, the one the widget `runApp` was given was made in, as DevTools does, and the app keeps that until it ends. While `flutter run` holds the service, the reads go to it beside the tool. On that emulator, with Flutter 3.50.1, the fixture's 54 widgets added 1,511 characters to the 498 of its native views, the same in three reads. In Wonderous, an open-source app built with Flutter 3.47.9, an artifact's page over three others was 1,475 to 1,654 widgets, a tree of 768 to 860 kB that its service gave in 22 to 238 ms on that emulator and an iPhone 17 simulator; the answer gave the artifact's page whole, in 8,538 characters on the emulator and 8,299 on the simulator, and said how many widgets built before it it left out, the same in three reads. A read without `views` is unchanged, for a Flutter app as for any other.

### Screenshots

A screenshot's answer says where its pixel is tapped: its x and y times its scale to tap units, said as a division where that is a whole one, `x/3` for an iPhone's picture at full size. The scale and `width` are of the screen as it stands now, turned or not, and a simulator's picture is stood up as its app in front stands; a picture that still stands otherwise than the screen gets no scale, and the answer says the screen's size in tap units.

With `file` it saves the picture at full size, or as wide as `width` asks, and shows the image as a screenshot does beside it, whose size and scale the answer gives, so that the file need not be read back; `inline: false` saves the file alone. Without `file` the image is at most 800 px on its long side, unless `width` or `points` asks otherwise, and a second image of a screen that has not changed is refused `INVALID_ARGUMENT`, as the last one still holds. That is told by the picture itself, taken again: a player's time that ran on is a change, though no element has another name. `watchMs` gives no image but what moved in that many ms, and `strip` adds timed frames of it. It watches the device's live picture, which an iPhone or iPad gives by iOS 27's display service: one that gives none is refused `UNSUPPORTED` with why, in the device's own words where it said any, as `This version of the OS is too old: it said "Remote control requires iOS 27.0, watchOS 27.0"`, where the display service said so. A device that gives no live picture at all, whatever its OS, is refused as `Not supported on this device: it said "Remote control is not supported on this device."`, not as one whose OS is too old.

`ref` cuts the picture to that element and 12 tap units round it, and `marks` draws each element's outline, then its ref over the outlines: just over the element's top left, so that its own words show, else inside it at its top left, bottom left or top right, where that covers no ref drawn before; a ref with no such place is left out, and the answer counts it. Both together mark the elements in the crop. The picture is then a PNG, as the host draws on it and writes no JPEG, at most 800 px on its long side unless `width` or `points` asks otherwise: for a crop the device is asked for a picture so large that the element alone fills that, never more than it has. The answer gives the crop's corner in tap units with the scale, `its pixel x,y is tapped at 4 + x/3, 154 + y/3`. Neither takes `watchMs` or `strip`; `file` saves the PNG there, as a command line's `--out` does, and a ref no longer on the screen is refused `STALE`, as a tap's is. On an iOS 27.2 simulator the fixture's Network screen came as a JPEG of 368x800 px and 13,417 B, about 390 image tokens; its Fetch button alone as 201x132 px and 2,179 B, about 35; and the whole screen marked as about 15 kB, 9 of its 10 refs drawn and one left out, each the same 3 of 3 times; on an Android 37 emulator the fixture's home screen marked was 12 kB, its 13 refs all drawn. A model read all 22 refs right off the two pictures once `q` was drawn at the height of the other small letters, and three `q` as `9` or `g` before.

### Accessibility standards

`check_screen` `accessibility` counts against one WCAG standard: `wcag22-aa` (55 criteria of Level A and AA), `wcag21-aa` (50), `wcag20-aa` (38) or `wcag22-aaa` (86, Level AAA too). Under an AA standard an AAA criterion a finding also misses is named `advisory` and not counted. EN 301 549 (V3.2.1 and V4.1.1), Section 508 and the ADA are no standard to give: `scan.json` names each criterion's clause in them. Sizes are read as WCAG2ICT reads the CSS pixel, as points on iOS and dp on Android.

What the rules measure:

| Rule                                                           | Criteria              | What it judges                                                                                                                                                                                                                               |
| -------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                                                         | 1.1.1, 4.1.2          | a control with no name; an image control fails 1.1.1 too                                                                                                                                                                                     |
| `field-label`                                                  | 3.3.2, 4.1.2          | a text field with no label or hint                                                                                                                                                                                                           |
| `text-contrast`                                                | 1.4.3; 1.4.6 advisory | the text's colours against its background, from the screenshot's pixels or the colours the app declares, with the large-text sizes of WCAG2ICT, 18 pt and 14 pt bold; between 3:1 and 4.5:1 with the text's size not known, a person decides |
| `nontext-contrast`                                             | 1.4.11                | an icon a person taps, under 3:1                                                                                                                                                                                                             |
| `duplicate-name`                                               | 2.4.6                 | two controls read alike, for a person to decide                                                                                                                                                                                              |
| `target-size`                                                  | 2.5.8; 2.5.5 advisory | under 24 a failure only where a 24 circle round its middle meets another target; under 44 pt on iOS or 48 dp on Android once rounded to a whole dp, the platform's own guidance                                                              |
| `text-clipped`                                                 | best practice         | characters the platform places nowhere at the default size                                                                                                                                                                                   |
| `clipped-at-200`                                               | 1.4.4                 | with `settings` `text`: a text cut at the larger size and not at the default; certain where the characters were counted                                                                                                                      |
| `text-not-resized`                                             | 1.4.4                 | with `text`: a text whose frame grew by under 5 %, for a person, as its type size is not read                                                                                                                                                |
| `lost-at-200`                                                  | 1.4.4                 | with `text`: a control or text gone; likely where it has an id of its own and nothing on the screen scrolls, else for a person                                                                                                               |
| `overlap-at-200`                                               | 1.4.4                 | with `text`: two that meet only at the larger size; likely for two texts, for a person where one is a control, whose frame may be larger than what it draws                                                                                  |
| `orientation-locked`                                           | 1.3.4                 | with `landscape`: the app laid out for portrait with the device turned, for a person                                                                                                                                                         |
| `contrast-pref-ignored`, `bold-pref-ignored`, `dark-unchanged` | best practice         | with `contrast`, `bold` or `dark`: under 0.1 % of the app window's pixels changed, the system's bars left out, for a person                                                                                                                  |
| `layout-not-mirrored`, `clipped-long-text`                     | best practice         | a flow's `audit settings=rtl` or `long`: elements that kept their side right to left; a text cut in long pseudo-text                                                                                                                         |

A finding's `rule` is its rule's id, as this table has it; a finding of iOS's own audit has `apple:` and the check's type, as `apple:hitRegion`.

On iOS the system's own audit runs: a target it names is judged by the same sizes from its frame, a control it names with no label of its own is a likely failure, and its other kinds are findings for a person. Its contrast finding is no second one where appdyno's own measure of the same text fails it, and a person's elsewhere; every other static text and field is measured as on Android, a switch's value not. A finding is `failed` or `cantTell`, W3C ACT's outcomes, and is `certain`, `likely` or `needs-human`, which a `cantTell` always is. A pass is never said of an element. In `scan.json` a criterion a rule ran for and found nothing against says so: no failure found by these rules; further testing is needed. No answer claims conformance, which needs every criterion evaluated over complete processes (WCAG 2.2 §5.2): the criteria no rule tested are listed each time, for a person.

How sure a contrast finding is, by what was read. Profiles read: sRGB and Display P3, by a PNG's cICP chunk, its ICC profile or its sRGB chunk; a PNG with none is read as sRGB unless its gAMA or cHRM says other than sRGB's, and any other profile is not measured.

| What was read                                                                                                                                                                                                                                                                                                                                                                                | Outcome                                | Confidence    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------- |
| colours the app declares on its own opaque background, which the pixels agree with, under the ratio its declared size needs, or under 3:1                                                                                                                                                                                                                                                    | `failed`                               | `certain`     |
| pixels of a profile read, under the ratio its size needs, or under 4.5:1 with a frame under 18.662, too small for large text, declared colours too from 3:1                                                                                                                                                                                                                                  | `failed`                               | `likely`      |
| a background of more than one colour, its best ratio still under the need; a declared size from 18 to under 18.662, between 3:1 and 4.5:1                                                                                                                                                                                                                                                    | `failed`                               | `likely`      |
| the need between the worst and the best background; a stroke too thin to reach its colour; between 3:1 and 4.5:1 with the size not known; a second colour beside the text under the need, its main ink not; declared colours the pixels disagree with, or are across 3:1 or 4.5:1 from; a field's hint; Apple's contrast finding on a text appdyno could not measure, or measured as passing | `cantTell`                             | `needs-human` |
| a disabled text                                                                                                                                                                                                                                                                                                                                                                              | not applicable, counted                |               |
| cut, covered, off the screen, a secure window's, colours altered by a filter, colours unknown (a profile or a filter not read), too small, nothing read apart from the background                                                                                                                                                                                                            | not measured, counted in `notMeasured` |               |

## Steps, gestures, apps and settings

### Steps in one call

`run_steps` runs up to 30 steps across screens. A ref or selector need exist only when its step runs. It stops at the first failure, says which step and why, and shows the screen as the failing step's own `read` asks, else the call's: what differs from the screen shown last, all of it, or, with `none`, nothing past the failing step's own line. A step that is no tool refuses the whole call before anything is done, and says so; so does one written as a client's call is, its arguments under `args`, which says a step is `{ tool, ...arguments }` and gives the step as it is written. A step may name its own `device`, else it runs on the call's; the steps run in turn, in the order written. A connected device a step names by its serial is held before any step acts, as a tool's `device` is, and a step on a device that is neither held nor connected, nor named by a `use_device` step before it, refuses the call before anything is done. Where the steps are on more than one device, each step's line starts with its device's name, and each device's screen is shown once, as it stood after its last step. A last step whose answer shows no screen, as a `capture_network` `check`, is followed by a read of the screen the steps before it touched, as the call's `read` asks. When what a step changes goes back, as a `set_device` step's, is said by the first step that says it, and by no other. A step `{ tool: 'wait', ms: 5000 }` lets that many ms pass, 1 to 15,000, with no condition and nothing sent to the device, as for a video to play before the next step reads the screen; a recording keeps it as a flow's `wait` line.

A step refused because its target is not there, after a wait in the same call showed that target on the same device, says what came between on the next line: `id="begin_button" was shown at step 2, and the screen changed to "Details" before step 4`, as an app that moves on by itself after its screen held still. A tap on the home screen, as on an app's icon there, adds once a call that `launch_app` opens an app more steadily, as it waits for the app in front and settles.

`check_element` with `timeoutMs` and selectors wait on the device, so the tree crosses the wire only when the screen changed.

### When the app dies under an action

If the app dies under an action, the action is refused with `APP_NOT_RUNNING`: the answer says what the action did, the crash report's reason and the app's last log lines, from the first line that says why. In `run_steps` this ends the call, naming the step. Where the look for the app's end could not read what it needed, as whether the app still runs or its crash reports, no death is known, and the answer says so in a line: `not checked for a crash: could not read whether it still runs: …`.

The app watched is the selected one, else the one in front as the touch was aimed, which a launch or a link earlier in the call may have opened. A later step that fails because an earlier crash left no app adds `APP_NOT_RUNNING` and what to do to its own error, and so does a flow's step.

An action still running after a second has its app's process watched, and is refused as soon as the process is gone, whatever the device answers after: a crash under a touch could hold the device's answer for its whole time, which read as a stuck agent.

### Waits and selectors

`check_element` waits 15000 ms at most a call, as its description says, and a number past an argument's limit is refused with the limit in the hint. `check` `moves` watches the element, or the whole screen, for `timeoutMs`, 2000 ms unless given, and with `expect: false` passes only where it keeps still; `equals` is the text a `text` check wants and is refused with any other, and `expect: false` asks the opposite of any check.

A wait for an element to show passes once the element is still there after the settle's quiet window, 200 ms, with the same windows in front and, on Android, none sliding: a frame of a screen on its way in or out passes no wait. On a still screen that adds the quiet window and a wait or read: on 2026-11-18 a wait alone took 226 ms where it took 13 ms before on an API 36 emulator, and 251 ms where it took 20 ms on an iOS 26.5 simulator, at host load 10 to 24. A wait that saw its element go before it held says so: `it was shown, then the screen changed to "Details"`. A screen whose content keeps moving, as a banner, holds while the element stays.

A selector goes in `selector` in every tool and step that takes one, `read_screen` and `check_element` among them, as `{"tool":"tap_screen","selector":{"text":"OK"}}`: its words given at the top are refused, with the call in that shape in the hint.

### What each tool holds

- `tap_screen` holds a double tap, as `count: 2`, and a long press, as `holdMs`; `swipe_screen` holds a drag, as `to`, a pinch, as `scale`, and free paths, as `pointers`, one way a call: two are refused. A swipe's `direction` is the way the content moves, `up` moving it up, and `until` swipes up to `maxSwipes` times, 10 unless given. `distance` is in tap units, as `x` and `y` are, from 10 to 5,000, which `exact` moves the content by: a share of the screen, as `0.6`, is refused saying so. Through the iOS runner, on a device lying flat whose screen's turn it cannot read, as an iPad on a desk, a straight path of one finger over an app that stands tall, as each stroke of `until` and `exact`, goes as XCTest's drag from its first point to its last, which takes the turn from the app, held at its start and at its end as long as the path rests there. Over an app that stands wide such a seek ran past its row in 7 of 15 tries on an iPad simulator, so there, and for a path that turns or goes back or one of several fingers, it is refused `UNSUPPORTED`, as the device does not say which way its screen stands: turn it to portrait, or stand it up.
- `press_key` holds the buttons (`back`, `home`, `app_switch`, `volume_up`, `volume_down`, `mute`, `siri`, `power`, `lock`), a keyboard's keys (`enter`, `delete`, `tab`, `escape`, `space`, the arrows `arrow_up`, `arrow_down`, `arrow_left` and `arrow_right`, and a letter or digit with the keys held first, as `command+a`, where `command` is Ctrl on Android), and `control_center`, `notification_center` and `spotlight`, which `home` closes, on an iPhone the way it stands; `app_switch` on an iPhone on its side is refused `UNSUPPORTED`, as no drag opens the switcher there; on a watch, `crown`, `crown_up` and `crown_down` (see [An Apple Watch simulator](#an-apple-watch-simulator)). A key's name is read whatever its case, and `return` is `enter`, `esc` `escape` and `backspace` `delete`; a letter is a small one, as a capital would be a shift too. `count` presses it again, up to 100 times, and `type_text` takes `replace`, for its text in place of the field's, and `submit`, for an `enter` after it. iOS has no `back` key: on a simulator and an iPhone, `back` taps the back button of the navigation bar in front, by the name UIKit gives it and not by its words, which are the screen before's title, and the answer names it by the bar, as `back: the back button "General" of the navigation bar "About"`; where the screen has none, as an app's first screen or a sheet's, it is refused as before. A bar that stays in the read a moment after its screen has gone, hidden past the screen's edge as a SwiftUI stack leaves it, is none.
- `manage_app` holds `list`, `state`, `install`, `uninstall`, `clear`, `grant`, `revoke`, `reset_permission`, `run_job`, `stop` and `build_and_run` from a project on this Mac: an Xcode project with `scheme` and `configuration`, or a Gradle folder with `scheme` as its module and `configuration` as its variant. `install` takes one package as `path` (`.apk`, `.aab`, `.apks`, `.app`, `.ipa`, a `.zip` of an app, an `.xcarchive`), or as `files` an Android app's APK with its `.dm` files or split APKs; with neither, or a folder, it offers the builds found on this Mac, and `fresh` uninstalls the app first: [Installing and building](#installing-and-building). On an iPhone it holds `suspend`, `resume`, `signal` and `await_exit` too: [An iPhone app's process](#an-iphone-apps-process). On an iPhone or iPad, `list` gives the apps a developer built and installed, as `devicectl` lists them by default, and `all` adds every other, the system's and, by `devicectl`'s own description, an App Store app's: 3 and 74 on the iPhone tried, 71 of them Apple's. Without `all` the answer says so in a line after the list, `no apps` included, so that an app from the App Store missing from it is not taken for one not installed.
- `transfer_files` holds `pull`, an app's data into a new or empty folder, `push` from one, which stops the app and takes away what the folder does not hold, `media`, and `list`, `prefs` and `sql`: [An app's files, preferences and databases](#an-apps-files-preferences-and-databases). On iOS `app` may be an App Group's id, `group.…`, for the container the app shares with its extensions: [An iPhone's own conditions, data and permissions](#an-iphones-own-conditions-data-and-permissions).
- `set_device` holds `orientation`, `location`, `clipboard`, `dark_mode`, `text_size`, `reduce_motion`, `increase_contrast`, `bold_text`, `reduce_transparency`, `animations`, `locale`, `network`, `thermal`, `proxy`, `certificate`, `battery`, `airplane`, `wifi`, `mobile_data`, `fold`, `voiceover`, `color_filter`, `status_bar`, `liquid_glass`, `show_borders`, `standby`, and on Android `doze`, `battery_saver`, `standby_bucket`, `background`, `compat`, `display` and, on an emulator, `sensor`; on an iPhone `web_inspector`, `auto_lock` and `assistive_touch`, set in its Settings app; the one-shot `biometric`, `call`, `sms`, `keychain`, `memory_warning` and `shake`; and `restore`, which puts back what was changed. `dark_mode` reads as it is set, `on` or `off`, on both platforms. `orientation` reads as the device stands, or only tall or wide where it does not say which way, as an iPhone; on a simulator `face_up` and `face_down` lay it flat by `devicectl` (Xcode 27), its screen as it stood, read back so and put back as a turn is; `location` reads the place this tool fixed, as a device does not tell its own. `call` takes a phone number, and `end` with the number hangs up; `sms` takes the text, from the number in `title`, 5551234 unless given.

### Launching an app

`launch_app` says whether it started the app or brought a running one to the front, on the screen it was on; with `restart`, `args`, `env` or `language` it stops a running one first, and says whether it started the app or restarted it. On iOS a launch that starts the app watches its screen 1 s more once it held still, and what comes in bulk then, a first-run sheet or a grid that loads, is settled and watched for 2 s more: the answer shows it. Where the runner reads the screen, on an iPhone and on a simulator whose helpers do not, a launch that starts the app, with none of `restart`, `args`, `env`, `language` or `probe`, returns once the runner has read it: a new process loads its accessibility before it can be read, which took 15 s to more than 30 s on a GitHub runner, and that wait is the launch's, up to 60 s, not its first read's 15 s. An app the device does not have is refused as `NOT_FOUND` on both platforms, with `manage_app list` in its hint. An app that ends as it starts is refused with `APP_NOT_RUNNING`, whatever `read` is and whichever app is selected, with the crash report's reason and its last log lines; the line that says why is given whole.

`language` `en-XA` starts the app in a long pseudo-language and `ar-XB` right to left, by Android's names for its pseudo-locales. On iOS they are the launch arguments of Xcode's pseudo-languages: `-NSDoubleLocalizedStrings YES`, each string the app looks up as a localized one twice over, and `-AppleTextDirection YES` with `-NSForceRightToLeftWritingDirection YES`; text the app does not look up, as `Text(verbatim:)`, stays as it is. On Android they are the app's own language, as any other, set by `cmd locale` with no developer option; its words change only where its APK holds en-XA and ar-XB versions of its string resources, which `pseudoLocalesEnabled` makes in a build, and it is laid out right to left only with `android:supportsRtl`. Text in code stays as it was. On a simulator `read_screen` gives a text's words as its accessibility gives them, which under en-XA stayed single where the screen drew them twice: the audit's words and a screenshot show what was drawn. Then `check_screen` `accessibility` with `types: ["textClipped"]` names text the screen may not show whole. On Android it counts the characters the platform places nowhere, or on one point where an ellipsis took them: on the fixture's Locale screen, on an Android 37 emulator, 3 audits in each of English, en-XA and ar-XB named the one line en-XA cuts each time and nothing else, 3 true finds and no false one. A text whose every character the platform places at one point is not judged: that is the text's own box, given for each character, as a WebView on an Android 37 emulator gave it for every text of an article shown whole, which was 29 false finds before and is none now. On iOS it is the system's own audit, which named that line each time en-XA cut it, and named it too where it fit, in English and right to left: 3 true and 6 false finds in 9 audits on an iOS 27.2 simulator, so `take_screenshot` `ref` is what shows whether a line iOS names is cut. Right to left mirrored the screen 3 of 3 times on each. The window's Apps pane launches an app as a person does, with no language: the Device pane's language row is the whole device's.

### A change is read back

Each change is read back: the answer says `changed` only when the device then reads otherwise than before, and `restore` says restored only of what then reads as it was. `text_size` on iOS is one of its sizes, from `extra-small` to `accessibility-extra-extra-extra-large`, and on Android a scale from 0.25 to 5 or `default`: another is refused, with what it takes. On a simulator an accessibility size turns on Larger Accessibility Sizes with it, which iOS 27.2 then leaves on: it is written down first, and `restore` puts it back after the size. On an iPhone `set_device` turns it on itself before such a size, written down and put back the same way. A location `set_device` `location` fixes is written down as a condition is, so `restore` and the session's end take it back to the real one. On Android a fixed place turns on what it needs where it was off, the shell's right to mock a location and the location switch, which a reboot keeps: each is written down before the place and goes back after it, the right last, as the place's test providers go by it.

Each change is written on the device too, before it is made, where appdyno has a place there: an Android device's `/data/local/tmp/appdyno.conditions`, which a reboot keeps and a wipe clears, and a simulator's own data folder. A server killed outright leaves it there, as one whose state folder the next server does not read does, and the next session on the device puts each back where the device still reads what was set, and says so once, in the answer of the call that started it: `restored what an ended session left changed: network: full`. A value another hand changed since is left as it is, and no longer written down. An Android entry goes 3 s after its put back, once the system has written the setting to its disk, as an emulator killed sooner would boot with the old value. A session's end waits for it; one a server that ended sooner left goes at the next session, as the device no longer reads what was set. An iPhone has no such place: what a server left there goes back from this Mac's state folder alone.

### Presets

`set_device` `preset` sets several conditions in one call: its `value` names each as `name=value`, apart by spaces or commas, as `dark_mode=on text_size=extra-large locale=tr-TR network=slow`, or is the name of a preset saved before. Each is set as `set_device` sets it alone, its old value written down first and read back after, so `restore` and the session's end put back every one. A name that is no condition, or a word with no `=`, is named and skipped; one the device cannot set is named and skipped with its reason; one that fails otherwise is named with why. Nothing is skipped unsaid, and what was set stays set and written down. The answer gives what the device reads of each, and `data` holds `changed`, `reads`, `skipped` and `failed`. `title` saves a preset under that name: the line given with it, or with no `value` the conditions now written down on the device, each as it reads now. With neither, it lists the presets saved. They are kept in `presets.json` in the state folder, one list for this Mac and any device. A preset holds only conditions `set_device` reads back: orientation, a location, the clipboard, a certificate and what happens once, as a call, are no part of one. It is one more name of `set_device` and a value, where a tool of its own or a parameter per condition would cost every session's catalog more, and a name saved is what a person and an agent then share: the Device pane offers the same presets.

### A route, the screen reader and colour filters

`set_device` `location` takes a GPX file as its value, where a tool reads ([below](#where-a-tool-reads-and-writes)): a track's points, else a route's, else its waypoints. Its first point is fixed at once and the rest come at their own times, a point a second where the file gives none, each by the device's own way of fixing a place; a point a slow device comes late for is passed over for the latest one due. Reading `location` says the point it is at, and `none`, another place, `restore` and the session's end stop it where it is. A command line's process ends with its command, so `appdyno set-device --name location --value route.gpx` fixes the first point alone and says so; a server, a flow and the library play the whole route. In a flow, `setting location route.gpx` names the file beside the flow. In the Mac app, the Device pane's location row has Route…, which plays a file picked anywhere.

`voiceover` turns the screen reader on or off: VoiceOver on a simulator, TalkBack on Android, beside any other accessibility service the device runs, where TalkBack is installed; where it is not, `on` is refused `UNSUPPORTED`. The answer that turns it on says once what a touch then means: on a simulator appdyno's own tap selects, as a person's does, and `tap_screen` `count: 2` acts; on Android a person's touch selects and appdyno's taps still act. `run_flow` refuses a flow while a screen reader this tool turned on stays on, unless the flow turns it with a `setting voiceover` line itself. A simulator's VoiceOver is turned by a helper inside the simulator, which marks VoiceOver's gestures notice as read so that it does not cover the app.

`color_filter` takes `grayscale`, `protanopia`, `deuteranopia`, `tritanopia` or `none`: iOS's Color Filters (red/green, green/red, blue/yellow), and Android's colour correction (protanomaly, deuteranomaly, tritanomaly, grayscale). On a simulator a screenshot shows the filter. Android applies it as the screen is drawn, after a screenshot is taken, so its screenshots keep their colours. `none` turns the filter off and leaves the last one set chosen in Settings. On an iPhone both are set through `devicectl` and read back from it, VoiceOver by `info voiceover` and the filter by `info appearance`, as a screenshot of a phone does not show its filter. Turning VoiceOver on shows iOS's own VoiceOver dialog over the app (Start Tutorial, Use VoiceOver, Cancel) for a person: VoiceOver holds with it up, and the dialog may stay over the app after VoiceOver is off again, until the screen sleeps. The first time, iOS also asks whether VoiceOver may send notifications: `answer_alert` answers it, and it does not come again. VoiceOver is watched for 3 s after it comes on: on iOS 27.2 it went off again by itself within 3 s in 6 turns of 13, and such a turn is refused `UNSUPPORTED`, saying so. Both go back at `restore` and at the session's end, as every condition does, and a session killed with one on has it put back by the next one's start.

`bold_text` turns Bold Text on or off: on a simulator by the helper inside it, as VoiceOver is, and on Android from API 31 by the weight Settings' Bold text writes, `font_weight_adjustment` 300, where `off` deletes that setting, as a device that never set it has it. Below API 31 it is refused `UNSUPPORTED`, as Android applies no weight there, and on an iPhone or iPad, as neither `devicectl` nor `simctl` sets it there.

### A clean status bar, Liquid Glass and StandBy

On a simulator, `status_bar` `on` draws the status bar of Apple's own screenshots, 9:41 with full Wi-Fi and signal, a carrier and a full battery, so that a `check_screen` visual baseline does not differ by the clock; a time as `HH:MM` draws that time instead, and `off` gives back the simulator's own. It reads `on`, `off`, or the time drawn where that is not 9:41, as `12:00`, so a time set while it is on answers as a change and `restore` puts back the one before. It is drawn only, by `simctl status_bar`: the time, network and battery an app reads are still the Mac's, and the answer says so.

On Android, `status_bar` `on` holds the status bar still by SystemUI's demo mode: the clock at 9:41, or a time given as `12:00`, a full battery, full Wi-Fi and mobile bars, and no notification or status icons. Only the status bar is drawn so: the app still reads the real battery, network and time. `off` ends it. It reads `on`, or `off` with the setting that allows demo mode beside it, as `off (allowed 0)`, which goes back as it was. Set again while on, it is refused, as the device does not tell the time it shows. A Xiaomi on HyperOS 3 held its status bar still, with its notification and network icons gone, but drew 8:16 whatever time was asked, for 9:41 and 12:05 alike, and kept its own battery icon.

`liquid_glass` takes an opacity from `0` (clear) to `1` (opaque), iOS's own being `0.5`; `show_borders` and `standby` are switches. `standby` shows StandBy, on the lock screen alone: while the simulator is unlocked it reads `off` and `on` is refused until its screen is locked, as `press_key` `lock` locks it. The first time, iOS covers it with its own Welcome to StandBy. Each is set and read back by `devicectl` (Xcode 27), which reaches a simulator, and goes back at `restore` and at the session's end, as every condition does; where `devicectl` cannot reach the simulator, each is refused `UNSUPPORTED`. iOS's tinted look (`--look-and-feel tinted`) is not offered: an iOS 27.2 simulator lists Liquid Glass as its only look, and takes tinted saying nothing and changing nothing. `liquid_glass`, `show_borders` and `standby` are a simulator's: Android and an iPhone refuse them.

### Doze, Battery Saver and an app's standby bucket

On Android, `set_device` sets the states that hold an app back overnight, each read back and put back as every condition is.

- `doze` `on` forces the device into deep Doze, and `off` lets it go. It reads `on (now IDLE)` while this tool holds it, and `off` with the state the device is in of itself. In it the system holds the app's jobs, as below, and, by Android's documentation, its network and its alarms. On an emulator with API 37 it held with the screen on and through taps.
- `battery_saver` `on` turns Battery Saver on, and `off` turns it off. Where it was never turned on, it reads `default (now off)`. `off` leaves its sticky setting off, so the next unplug does not turn it on again.
- `standby_bucket` puts an app in `active`, `working_set`, `frequent`, `rare`, `restricted` or `never`: the app `app` names, else the selected one. An exempted app, such as a system app, is refused. On the emulator a bucket set here stayed through a launch of the app.
- `background` `restricted` holds the app back in the background, as a person's Restricted battery choice does (`RUN_ANY_IN_BACKGROUND` `ignore`). `allowed` lets it run there. One never set reads `default (now allowed)`.

`doze`, `battery_saver` and `standby_bucket` hold only on battery, so each first tells the device it is unplugged. That only happens after the device has agreed to keep its battery count since the last charge: a build that does not agree is refused. `battery` is written down once, before the first of them, and goes back after them all, at `restore` and at the session's end, which plugs the charger back in. A `measure_performance` energy reading meanwhile leaves the battery as it is held. A phone's level held on its charger by `battery` is told it is unplugged for the reading, and is held at that level again after it.

`manage_app` `run_job` runs the app's scheduled jobs now, as `cmd jobscheduler run -f` does, whatever each waits for, or only the one whose id `service` gives. The answer says `ran` once the system's own job history has the start. In deep Doze the system holds even a job run this way: the answer says it waits, and on the emulator the job ran as soon as Doze ended.

### A permission back to never asked

`manage_app` `reset_permission` with `service` takes an app's permission on Android back to never asked, as a new install has it, with no data lost: it revokes it and clears the person's two flags, user-set and user-fixed. It does this for each permission the system asks for in the same prompt, of those the app asks for: `location` is the fine, coarse and background location. The system ends the app's process, as it does at a revoke, and the app asks again the next time it does. It asks the person first, as `revoke` does. The person's own answers, each runtime permission's grant and its two flags, are written down first, and go back at `restore` and at the session's end. A permission the app does not ask for is refused, with those it does.

`grant` and `revoke` on Android take the same words, `camera`, `microphone`, `location`, `contacts`, `notifications` and `photos`, or a permission's full name, and act on each permission of the word's prompt that the app asks for: `photos` is images and videos, as the system's prompt for photos and videos grants both, and `location` is fine and coarse. A grant by a word leaves what a person answers apart, background location and selected photos alone, which a grant by its full name gives; a revoke by a word takes back all of the prompt's. Another word is refused with the words and the permissions the app asks for, and a grant the device refuses says the device's reason.

### An app's target behaviours and a tablet's display

`set_device` `compat` holds Android 16's behaviours for apps that target 36, for one app (`app`, else the selected one), whatever the app targets. These are `UNIVERSAL_RESIZABLE_BY_DEFAULT`, `DISABLE_OPT_OUT_EDGE_TO_EDGE`, `DEPRECATE_UI_FONT_ENFORCE`, `ENABLE_USER_AGENT_REDUCTION`, `ALWAYS_RETURN_TRUE_HIDE_SOFT_INPUT_FROM_WINDOW`, `ENABLE_OVERLAY_TOUCH_PASS_THROUGH_OPT_IN_ENFORCEMENT`, `DO_NOT_SHOW_TOAST_WHEN_SECURE_SURFACE_SHOWN` and `REMOVE_HIDDEN_SEND_INTENT_METHOD`, each `on` or `off`, with a comma between them, or `none`. The value is the whole set held, and a change it leaves out goes back to the app's own; it reads the same way. Each change ends the app's process, as the system does, and the answer says so. On a public build, for an app that is not debuggable, the system takes only a change marked overridable, as `UNIVERSAL_RESIZABLE_BY_DEFAULT` is, and refuses the rest: the answer gives its words. `RESTRICT_LOCAL_NETWORK`, which takes effect only after a restart, is refused, as this tool never restarts a device.

`set_device` `display` sets the display apps are given, for the whole device, launcher and all. `tablet` keeps the panel's size at the density that makes its narrow side 600 dp, where Android 16's large-screen rules begin. It also takes a size as `1600x2560`, a density as `320 dpi`, or both, and `default`. It reads `default (1080x2400, 420 dpi)` with no override, `tablet (…)` at a tablet's density, else what is set. The system keeps it past a restart, so it is written down before it changes, and it is refused on a device reached over its network, where a lost link would leave it so. Its put back leaves no setting of it behind, as a device that never had one.

Each of these goes back at `restore` and at the session's end, as every condition does.

### A CA a device trusts

`set_device` `certificate` puts a CA certificate on a simulator or an emulator, so that an app's HTTPS can be read through a proxy that CA signs for: appdyno's own, as `appdyno`, the CA of the `via: proxy` capture that runs or of the proxy beside a simulator's probe ([web views](#web-views-on-a-simulator)), or one a person runs, by its file where a tool reads ([below](#where-a-tool-reads-and-writes)), PEM or DER. A file that holds a key, more than one certificate, or none that is a CA's, is refused. With no `value` it reads the CA this tool put on the device, and `none` takes it back. It asks the device whether it trusts the CA before anything else: one this tool put on that the device no longer trusts, as after a wipe, is asked about again and put on again.

It asks the person each time, naming the certificate, its issuer where that is another, its SHA-256 and the days it is valid, as whoever holds its key can read what the apps that trust it send. No flag allows it ahead, a client that cannot ask is refused, and a server started with `--locked` refuses it before anyone is asked. A CA the device trusts already is neither asked about nor written down, and is never taken back.

It is written down first, by its SHA-256, and taken back by that alone, the newest first with the other conditions: at `restore`, at `none` and at the session's end, and at the next session's start after a server that died.

- **A simulator**: added by `simctl keychain add-root-cert`, and taken back by its own row of trustd's store, which leaves the keychain and every other root as they were. `simctl keychain reset` leaves that row, and empties every app's keychain. Tried on iOS 26.5 and 27.2.
- **An emulator with root, a `google_apis` image**: put in the device's user store as Settings puts one, a file by its subject's hash, with no screen lock, and the apps that run are told, as Settings has the system tell them. An app trusts a CA of the user store only where its network security config takes user CAs, as many debug builds do in `debug-overrides` and few release builds do. A debuggable build's HTTPS is read with no CA on the device, by `capture_network` `via: probe`. Tried on API 34 and 37. The system store is not written: from Android 14 it is in a signed module, and a file put beside it is not trusted.
- **A phone, and an emulator with no root, as a Google Play image**: refused, with what a person does. On Android: copy the file to the device, then in Settings, Security & privacy, More security & privacy, Encryption & credentials, Install a certificate, CA certificate, Install anyway, and pick it; Trusted credentials, User, the certificate, Uninstall takes it back. On API 34 and 37 Settings asked for no screen lock for it. On an iPhone, the CA appdyno keeps for it is installed from the QR of the Mac app's iPhone over Wi-Fi card ([appdyno's network proxy](#appdynos-network-proxy)), as a profile named for this Mac, which a person opens with the camera in Safari and allows; or, with `appdyno` where the server was started with `--proxy-address`, from the address the answer gives, `http://<address>:<port>/appdyno-ca.crt`, which a person opens in Safari on the phone and lets it download; then Settings, General, VPN & Device Management, the profile, Install; then Settings, General, About, Certificate Trust Settings, and full trust for it under Enable full trust for root certificates, as Apple's own page names them (in Turkish, VPN ve Aygıt Yönetimi and Sertifika Güven Ayarları were read on iOS 27.2). appdyno keeps that CA for the phone, so this is done once, and while the phone trusts it the HTTPS of every app through the proxy is read, not only the app under test's. With a file, the file is opened there, sent by AirDrop or mail. Remove Profile in VPN & Device Management takes it back. appdyno sets no phone's screen lock, and puts no CA on a phone.

An app's open connections, and a TLS session it takes up again, keep the trust they were made with until they end.

### A saved device passcode

A device that locks itself stops a run nobody is watching. `set_device` `name: passcode` with a `value` saves that device's passcode, and from then on a lock is opened with it: by `set_device` `name: unlock`, or inside the call the lock would have refused, whose answer says once `unlocked with the saved passcode`. With nothing saved, a locked device is refused with `DEVICE_LOCKED`, as before. An iPhone driven with nothing installed cannot type one and says so, and nothing is tried.

**A phone with no passcode.** An iPhone that wants no passcode and shows its lock screen, or a dark screen, is opened before the next read by launching the app under test, or Settings left by Home for the home screen where there is none, and that answer says `its lock screen was up, with no passcode: opened`. Home alone lights the screen and leaves the lock screen up on iOS 27, and the home indicator's swipe up drawn by XCTest leaves it halfway. `set_device unlock` opens it too, with a passcode saved or none, and on a server started with `--no-passcode`, and answers `opened: its lock screen was up, with no passcode`. A phone that wants its passcode goes to the saved one; with none saved, `set_device unlock` is refused with `DEVICE_LOCKED`: `it is locked behind its passcode, and none is saved for it`. `devicectl` says only whether a passcode is wanted, so `list_devices` reads the lock screen by the runner where it runs, and says `on its lock screen, which no passcode guards`; where none runs it says `no passcode wanted`.

**What is stored, and where.** The passcode is in the login Keychain on a Mac, a generic password of the service `dev.appdyno.device-passcode` with the device's id as its account, and on Linux in the secret service, by `secret-tool`; where no secret service runs, saving is refused. It is never in a file, an environment variable or a flag. A folder of this user's own holds only that one is saved, the mark of its try and a count of wrong tries: `~/Library/Application Support/appdyno/passcode` on a Mac and `~/.local/state/appdyno/passcode` on Linux, which no variable moves and no tool writes in; a count that cannot be read is read as three. Both are kept for the device and not for its serial, where the device says which one it is: an emulator by its AVD, a phone by its own serial number, so a phone on a cable and over Wi-Fi is one device, and another emulator on a port finds nothing. No tool, library call, log, report or recording gives it back: `set_device passcode` with no value answers `saved`, `none saved` or `saved, and it did not open the device`, and `list_devices` says `passcode saved`. The call that saves it is shown as `set_device passcode •••` in Activity, the timeline, the flight recorder and a report. The value is on no list of secrets, so no refusal and no mask can tell what it is: it is in no answer because no answer and no error is made of it.

**Saving it.** An agent saves the one its person gave in chat, by `set_device passcode`. `appdyno passcode set --device <id>` asks for it at a terminal without showing it, and with no terminal reads one line of standard input, so a CI job pipes it from its own secret store; it is never a flag's value. A passcode given in chat stays in the chat's own transcript and in the model's context, which are the client's and not appdyno's: the command line's standard input avoids that. A flow file and a preset hold none: `setting passcode` in a file, and a `setting preset` line that names one, is refused before any step runs, and `setting unlock` is a step like any other. `appdyno passcode set` saves for a device that is connected, and none for a simulator.

**Where it is typed.** Only on that device's own lock screen, which the driver checks before the passcode is read and before the first key: never in an app, a web page, or a system prompt inside an app, such as a purchase or a profile's install. Face ID, Touch ID and purchases stay with the person. A PIN and a password are both taken; a pattern cannot be saved or typed.

- **Android**, by appdyno's agent on the device. The system says the keyguard is up behind a PIN or a password, and that the device has been unlocked once since it started: before that a person unlocks it. The screen is woken and the keyguard brought to its entry; the window with the focus is the system UI's own, nothing is over it but the system's own windows and the keyboard, and its PIN or password entry takes keys and shows no wait. The agent then presses the keys one by one, as key events by the path every key it presses goes, and Enter only where the windows are still as they were. No shell command line holds the passcode.
- **iPhone**, by the runner. `devicectl` says the phone wants its passcode, and the runner finds the home screen app in front with the lock screen's own mark or its keypad, which Home brings up. It presses each digit on its key of that keypad by XCTest's event synthesizer, which writes no key's label in what `xcodebuild` keeps. A passcode of letters, whose lock screen shows no keypad, is refused.
- **An iPhone driven with nothing installed** refuses it: the signed runner types it.
- **An iOS simulator** has no passcode.

**No picture of it.** From before the screen is woken until the try has ended, no other call reads, pictures or touches the device: each waits for it, so the timeline and the flight recorder have nothing of it. An Android recording is held meanwhile, and its movie keeps the frame before the unlock on screen over it; the answer that stops it says for how long. Anything else recording an Android screen, and a recording of an iPhone running on this Mac, refuse the unlock, as their frames would show each key. The keys reach the agent and the runner as one call's value, which no log of this Mac or of the device holds. The Mac app's live window, where one is open on the device, still shows the lock screen as it is typed on.

**A wrong one.** A saved passcode is tried once. If the device stays locked, both unlocks are refused with `DEVICE_LOCKED`, "the saved passcode did not open it: save the right one", until one is saved again. Three wrong in a row, across saves, stop everything: every unlock and every save is refused with "3 wrong passcodes in a row: a person unlocks the device by hand first", until `set_device unlock` sees the device open. A person's own unlock lifts that count and not the mark of a passcode that did not open the device: only a new save is tried. A lock screen that shows a wait is refused without a try. Saving one for an iOS simulator is refused: a simulator has no passcode.

**Turning it off.** It is on once saved. `set_device passcode` with `value: ""`, or `appdyno passcode forget --device <id>`, forgets it. `--no-passcode` on `appdyno mcp` and `appdyno test`, `APPDYNO_NO_PASSCODE=1`, or `policy: { passcode: false }` in the library turn saving and both unlocks off for a session, and `--locked` does too; the variable turns it off for the library as well, and a file run again from a run that had it off has it off. Only a client's call or a flow's step unlocks: the Mac app's own reads, the live window, `list_devices`, `doctor`, the pool and a background audit leave a locked phone locked.

**The limits.** The Keychain item can be read back by any program running as the same user on this Mac, through the system's own keychain tool. The store keeps the passcode out of files, logs, reports and answers; it does not keep it from other software of the same user. An unlocked phone with nobody there is a phone anyone near it can use. A device that a management rule erases after a few wrong tries is at risk from fewer than three. Use a dedicated test device where you can, and a passcode used nowhere else.

### An app's files, preferences and databases

`transfer_files` reads an app's data where the device opens it: a simulator's container, a debuggable Android app's by `run-as` on an emulator or a phone, and an iPhone app signed for development by `devicectl`. A release build, or an iPhone app from the App Store, is refused with why. On iOS `app` may be an App Group's id, `group.…`, for the container the app shares with its extensions.

- `list` gives its files as a tree with their sizes, under `path` or from the top, `value` levels deep, 2 unless given. A folder is what its files come to, and one past the depth says how many it holds. On iOS that is `Documents`, `Library` with `Preferences`, `Caches` and `Application Support`, `tmp` and `SystemData`; on Android `files`, `shared_prefs`, `databases`, `cache`, `code_cache` and `no_backup`, the app's `lib` link aside. A list gives 200 lines at most and says how many more there are.
- `prefs` reads its preferences, each key with its type and value: on iOS the app's own `UserDefaults` and each other suite in `Library/Preferences`, and an App Group's suite with `app: group.…`; on Android each `SharedPreferences` file. `path` names one file or suite, `key` one key, and a value past 200 characters is cut. A data value whose bytes are UTF-8 text is that text, as an app keeps `true` or JSON as data, `last-state (data, as text): {"count":4}`; other bytes stay base64. A value that looks like a token, read whole or as that text, a secret or a password, by its key or its shape, is `•••`, as logs and requests are read, and the answer says how many it hid. A person sees them in the Mac app's Data pane. On a simulator, `list` from the top and `prefs` with no `path` or `key` end by naming the App Groups the app is in, by its entitlements as the simulator lists them: `App Groups: group.dev.example.shop; app with one reads its data`.
- `prefs` with `key` and `value` sets one key, in its own type where it has one and else as JSON gives it, a string, a whole number, a number, `true` or `false`; `value: null` removes it, which asks first; a date, data, a list, a dictionary or a set, which no write could put back, is the app's to remove, and refused. The app is stopped first, as it holds its preferences in memory and would write the old ones back, and the answer reads the key back. What an agent writes is written down before it is written, and put back at `set_device` `restore` and at the session's end; a command line's stays until `restore`. A person's edit in the Data pane stays.
- `sql` lists its SQLite databases, the files ending in `.db`, `.sqlite`, `.sqlite3` or `.store`, each table with its rows counted. With `value` it runs one `SELECT` on the database `path` names and gives its first 50 rows. Each read is of a copy on this Mac, the database with its `-wal` and `-shm`, taken again where the app wrote while it was copied, and read by the Mac's `sqlite3`, read-only and in its safe mode: a second statement, a write, `ATTACH` and the shell's commands are refused, and nothing goes back to the device. What was copied must be a file: a database, a `-wal` or a `-shm` that is a link, or lies behind one, is refused `INVALID_ARGUMENT`, as it would name a file of this Mac. A cell is hidden as a preference's value is, by its column or its shape: a query that names a token's column otherwise, as `SELECT token AS t`, shows it unless its shape gives it away.

On a simulator a preference is read and written through the simulator's own `defaults`, which asks the daemon that holds them, so a value the app has just set reads back. On Android the file is edited where it stands, with the app stopped, and the backup SharedPreferences leaves after a write it did not finish is removed, as the app would read that in its place. On an iPhone a preference is read from its file, which the daemon writes a few seconds after the app, and never written: the daemon keeps the app's preferences in memory and writes them back over a file put in their place at the app's next start, as a run on iOS 27.2 showed, so a write is refused, saying so.

Not read: Android's DataStore files and encrypted preferences, which the answer names, as only the app reads them; a release build's data, which `run-as` does not open; and an iPhone app not signed for development.

## What asks the person first

These lose what a person may want, so each waits for the person's yes:

- `manage_app uninstall`: the app and all it keeps on the device
- `manage_app clear`: all the app keeps, and so a flow's `fresh clear` under `run_flow`
- `transfer_files push`: all the app keeps now, which the folder's data replaces
- `manage_app revoke`: a permission the app was given, and `reset_permission`: one put back at the session's end
- `manage_app grant`: on an iPhone only, where `grant` resets the permission to ask, which loses the answer the person gave. A simulator's and Android's lose nothing and ask nothing
- `set_device keychain`: every item apps keep in the keychain
- `transfer_files prefs`: removing a key, with `value: null`; one an agent removed is put back at the session's end

### The device's own controls

An input on the system's own power, emergency or erase controls asks too, as these act on the device itself. It may be a tap, gesture, swipe, long press, typing or key, from any tool, `run_steps` or a flow. The controls are:

- on Android: the power menu (Power off, Restart, Emergency) or its button in quick settings, a lock screen's emergency call, Settings' resets and its erase-all-data screen, and a restart or system update the system offers (Restart now, Update now)
- on iOS: the power-off screen but its Cancel, any part of Control Center, whose power button has no mark of its own, and Settings' Reset and Erase All Content and Settings
- on either: a third press of the power or side key in 5 seconds, which calls for help on many phones

They are known by the system app, the ids in any language and the words in English and Turkish, wherever the touch lands.

appdyno restarts, resets and erases no device, and powers off none but a simulator or emulator, by `manage_simulator` `shutdown`; for the rest the answer says the person does it. Reading such a screen asks nothing, nor back and home, which leave it.

Only `--allow-power virtual` or `all` lets these go ahead with nothing asked, never `--allow-data-loss`.

### Calls, languages and a press by words

A call asks too: `open_link` with a link that places one (`tel:`, `telprompt:`, `facetime:` or `facetime-audio:`), and a touch, key or text in a phone app (a dialer, its call screen or FaceTime, the contacts and messages apps, or an Android device's own default dialer) or on a button but Cancel of an iOS system alert whose text is a phone number alone, in any language, or on one that says Call or Ara. appdyno places no call, and `--allow-power` is the flag for these too.

Putting Settings, or the whole device, in a language other than English or Turkish, by `launch_app` `language` or `set_device` `locale`, asks too, as its resets and erase would then be known by no word. `--allow-power` lets it go ahead unasked.

`capture_network` `send` asks too, for a method other than GET, HEAD or OPTIONS, as its server acts on the request again: [Sending a request again](#sending-a-request-again). `--allow-urls` with a pattern its address matches lets it go ahead unasked.

`set_device` `certificate` asks each time, and nothing lets it go ahead unasked: [A CA a device trusts](#a-ca-a-device-trusts).

`inspect_app` `ax_press` on an iPhone asks at each press: it presses an element by its words or id alone, with no place on the screen to tell whether it is one of these controls. Under `--allow-apps` or `--no-home` it is refused, and `--allow-power all` lets it go ahead with nothing asked.

### How the question is asked

The server asks by the client's own prompt, MCP elicitation, where the client declared it can, at `initialize` on a 2025 revision and on each request on 2026-07-28, and names the device, the app and what is lost. The model cannot answer it.

A no or a closed prompt does nothing, and the answer, `PERMISSION_REQUIRED`, says its question got no yes, never that a person declined: a client may answer by itself, as one run headless answered no in 9 ms, with no person shown the question. Each refusal's hint, a no's too, says how a person allows it ahead of time, by the flags below.

On 2026-07-28 no request goes back to a client, so the call ends its round with the question and the client brings the answer back with the call: the call waits where it stopped, so a step before it in the same `run_steps` is not done again, and an answer that does not come in 5 minutes is a no.

### Where the client cannot ask

A client started on this Mac over stdio that cannot ask, as it declared no elicitation, has the Mac app ask in its place. The device's live window shows the question as a sheet: which client asks, what, on which device, what is lost, and Allow Once or Deny, never more, as allowing ahead is a person's flag. Where no window is open on the device, the server opens one, as `show_mirror` does, and asks there. The window writes the click back under the question's one-time id, in the state folder's `handoff/`, where no tool writes: a file a tool call names there is refused `POLICY_DENIED`. Deny, a window closed, and 2 minutes with no answer, are a no, said as above. A call waits for it within 45 s of its own start, as a client ends a request at 60 s unless it says otherwise: unanswered by then, it is refused `PERMISSION_REQUIRED`, saying the question stands there and for how long, and the same call made again waits for that question, with no other asked, so the answer the person gave meanwhile is taken, once. A server run `--silent` opens no window to ask in: with none open on the device it is refused at once, saying a window a person opens there asks. Where no window can open, as on a Mac with no screen, it is refused as below, and a notification says a question went unanswered.

### Where nobody can be asked

Over `--http` no one is asked: every client there is refused with `PERMISSION_REQUIRED` and how a person allows it, a 2026-07-28 one too, as whoever holds the token would answer the question it is asked and the person at this Mac may not be that client's. Nothing a caller answers there is a person's yes, and only the server's own flags let these go ahead. A command line with no terminal, and `connect`, are refused the same way.

### Allowing ahead of time

`--allow-data-loss virtual` on the server's command line lets these go ahead with nothing asked on simulators and emulators, and `all` on phones too. Only a person's registration of the server sets it: no argument, step or file of a tool stands for a yes. A command asks on its terminal and takes `--yes` for the answer; with neither, only the flag lets it go ahead.

### Installing and building

`manage_app install` keeps the app's data by default: it removes no app first, and asks nothing. With `fresh: true` it uninstalls the app first, then installs it, so it asks as `manage_app uninstall` does, and by the same question; only once the package has passed all that can refuse it on this Mac, its id read, and nothing is asked where the app is not on the device. An install that fails after that uninstall says the app is gone. The Apps pane's Fresh install, in the Mac app, asks in the window.

`manage_app build_and_run` asks too, each time and on any device, as a project's build runs its own Gradle or Xcode scripts on this Mac: the question names the project. Only `--allow-build` on the server's command line lets it build with nothing asked, never `--allow-data-loss`; without it, where nobody can be asked, it is refused, and a person builds the project and `manage_app install` takes what the build made. Its `path` is a project inside the folders the server writes in, with the flag too. A build that fails is refused `BUILD_FAILED`, with what the build said.

`manage_app install` names the app it installed by the id the file holds. Under `--allow-apps`, `manage_app install` installs only an app the list names, by the id the file holds, read before anything reaches the device, and refuses another, naming it; `build_and_run` is refused, as what a project builds is not known before it is built.

On Android an install the device refuses says why and what a person can do: an app signed with another key is `PERMISSION_REQUIRED`, as only `manage_app uninstall`, which loses all the app keeps and so asks a person, makes room for it; an older version is `INVALID_ARGUMENT`; no room, an Android older than the app's minSdk, or native libraries for another processor are `UNSUPPORTED`.

`manage_app install` with `files` installs one Android app's APK with its `.dm` files (dex metadata, which carry a Baseline Profile) or split APKs together, in one session, as `adb install-multiple` does, and answers the phone's prompts as for one file. Before anything reaches the device it refuses files of different apps, and a `.dm` with no APK of its name among them (`app.dm` goes with `app.apk`), which the device would drop. Where the device installs the app and warns, as of a `.dm` made for another range of API, the answer quotes the warning, as Android 17 gives it, which adb 37 exits 1 for. An iOS app is one `.app` or `.ipa`: several files are refused `UNSUPPORTED`.

#### Packages

| `path`            | device            | what it installs                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `.apk`            | Android           | the file, as `adb install` does                                                                                                                                                                                                                                                                                                                                                                                                |
| `.aab`, `.apks`   | Android           | the APKs of the device's own split set, as Google's bundletool picks them from the device's spec, read by appdyno's adb from that serial alone, then installed together as `files` are, the phone's prompts answered. An `.aab` is signed with this Mac's debug key (`~/.android/debug.keystore`), as a debug build is, and the answer says so; with no debug key it is refused. An `.apks` keeps the signing it was made with |
| `.app`, `.ipa`    | simulator, iPhone | the app, an `.ipa`'s from its `Payload`                                                                                                                                                                                                                                                                                                                                                                                        |
| `.zip`            | simulator, iPhone | the one `.app` at its top, as a CI artifact of a build holds it; none or several are refused, naming them                                                                                                                                                                                                                                                                                                                      |
| `.xcarchive`      | simulator, iPhone | its app, in `Products/Applications`                                                                                                                                                                                                                                                                                                                                                                                            |
| none, or a folder | any               | nothing: the builds found are offered instead, below                                                                                                                                                                                                                                                                                                                                                                           |

bundletool is pinned to 1.18.3 and comes from Google's release on GitHub, checked by its sha256, the first time an `.aab` or an `.apks` needs it: that is asked of the person first, as appdyno runs it on this Mac; where nobody can be asked it is refused, and `appdyno tools install bundletool` fetches it ahead. It runs on this Mac's Java: `JAVA_HOME`'s, the JDK macOS finds, or Android Studio's; with none it is refused. `APPDYNO_BUNDLETOOL` names a bundletool of your own.

A build for the other kind of device is refused `UNSUPPORTED` before anything is sent, by the platforms its `Info.plist` names (`CFBundleSupportedPlatforms`): a device build on a simulator, as every `.ipa` is, and a simulator build on an iPhone, each with what to build instead, as Xcode's destination or `xcodebuild -destination 'generic/platform=iOS Simulator'`. An Android app on an iOS device, and an iOS app on Android, are refused by what they are.

#### Builds found

With no `path`, or a `path` that is a folder and no package, `manage_app install` installs nothing and offers the newest builds on this Mac, at most 10, those the device takes first, each with its name, its kind, how old it is and the path that installs it, in `builds`. It reads only names, dates and the platform a build's folder names, and sends nothing anywhere:

- Xcode's DerivedData, `Build/Products/*-iphonesimulator` and `*-iphoneos`, each `.app`;
- the Gradle outputs, `build/outputs/apk/**/*.apk` and `build/outputs/bundle/**/*.aab`, of each project `manage_app build_and_run` built, or of the folder given, four folders down at most, past `node_modules`, `Pods` and hidden folders. In a folder given it also finds what `xcodebuild -derivedDataPath` wrote, in `Build/Products`.

### Where a tool reads and writes

A tool writes a file where its caller says only inside the folder the server runs in, unless that is the disk's root or the home folder, a folder given with `--allow-write`, or a folder of appdyno's state folder for what tools make: `appdyno-perf`, `appdyno-repro`, `appdyno-test`, `bug-reports`, `exports`, `measurements`, `measures`, `reports` and `video`. The rest of the state folder is appdyno's own, as its devices, its token and what it puts back: a path there is refused `POLICY_DENIED` by whichever folder it is reached, one `--allow-write` gives included. The tools are `take_screenshot` `file`, `check_screen` `dir` and `baseline`, `record_session` `file` and `dir`, `transfer_files` `pull` `path`, `capture_network` `save`, `run_flow` `file` and `to`. A path elsewhere is refused `POLICY_DENIED`. `transfer_files` `pull` is refused `POLICY_DENIED` as well for a folder whose name starts with a dot, or one inside it, and for `ios/SimHelper`, `ios/Appdyno.xcodeproj` and `mac` of the folder it writes in: an app wrote what lands there, and a tool reads `.appdyno` and those sources as the project's own. A copy whose data itself holds a `.appdyno`, at any depth and in any case, is refused `POLICY_DENIED` too and none of it is kept, as a test run of a folder above would take it for a project's. This holds a tool call a client makes; a path typed on a command line is written where it says, but in appdyno's own files.

A file a tool reads where its caller says is read from the same folders, its links followed, and from nowhere else, whatever folder the server runs in: `capture_network` `read`'s `har`, `mock`'s `body=@file` and the HAR its `from` names, `set_device` `location`'s GPX route and `certificate`'s CA, `run_flow` `file` and `envFile`, a folder `run_flow` `test` runs and each file in it, every file a flow brings in (the flows it runs, its `setup` and `teardown`, a folder's `_setup.flow` and `_teardown.flow`, the project's `.appdyno/test.json` and the flows it names), `transfer_files` `media` and `push`'s folder, `manage_app` `install`'s `path` and `files`, `read_logs` `symbols`, and `measure_performance` and `compare_performance` `dsym`; a package and a dSYM are read from Xcode's own folder, `~/Library/Developer/Xcode`, too, as the builds `install` offers are there, and a package from `~/Downloads` too, each by its real path, so a link there that leads out is refused. Its real path is checked before a byte of it is read, so a link named `.flow` that leads out is refused as the file it leads to would be. A file elsewhere is refused `POLICY_DENIED`, whether it is there or not, and so is one of appdyno's own in the state folder. A route or a CA a person picks in the Mac app, which may be anywhere, is read from the copy the app keeps of it for the call, and a flow a person picks for Measure Journey and a package a person drops on the window or chooses to install are read where they are. A HAR file a person opens in the Network pane is read by the app where it is, for that window alone, and goes to no tool. A command line, `appdyno test` among them, and a program's `runTests` and `replay`, read where their paths say, as a command line writes.

Listed secrets are hidden in text only: a screenshot, a `watchMs` strip and a video show the screen as it was, and their answers say so where secrets are listed.

### Links that ask

A link by a scheme the selected app does not take asks the person: `open_link` opens a web link, a link to Settings and a link the device says opens in the selected app, or whose scheme that app says it opens, with nothing asked. Any other asks, as `itms-services:`, `shortcuts:`, `sms:` or `mailto:` with no app selected, and `--allow-urls` is how a person allows links ahead.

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
