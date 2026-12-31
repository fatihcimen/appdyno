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
|                                 | `compare_performance` | gate runs against a baseline                                                 |
| [Replaying](#replaying)         | `run_flow`            | record a flow, replay it with no model, export it                            |

Coming from an older version: [from 1.2](../guides/upgrade-1.3.md), [from 1.3](../guides/upgrade-1.4.md), [from 1.4](../guides/upgrade-1.5.md), [from 1.7](../guides/upgrade-1.8.md).

## How a call runs

- On this page a _window_ is a live window of a device, which `show_mirror`, the hub or the Mac app opens.
- The _runner_ is appdyno's helper app on an iPhone or a simulator, and the _agent_ is its helper on Android. The _fixture_ is appdyno's own test app, `dev.appdyno.fixture`.
- A _condition_ is a device setting that appdyno changed and puts back.
- The _allow list_ is what `--allow-devices`, `--allow-apps` and `--allow-urls` let this server touch.

Which device: every tool but `list_devices` and `use_device` takes `device`, a serial or the name `use_device` gave it with `as`. A call that names none acts on the selected device. With none selected, it takes the server's `--device`, or the only device connected. Naming another device in one call does not change the selected one.

Which app: a call that names none is for the app `use_device` `app` or the server's `--app` chose. With none chosen, it is for the app `launch_app` or `manage_app` `build_and_run` opened last, or, before one is opened, the one `manage_app` `install` put on the device. The answer that changes this says `later calls mean it`. What cannot be undone, `clear`, `uninstall` and `transfer_files` `push`, takes only an app you name or chose. With no such app, the call is refused, and the refusal names the app in front.

Several devices: a session holds up to 4. `use_device` with `as` holds one more beside the selected one, under a short name of yours, and `list_devices` marks it `← held`.

In what order: calls that act run one at a time, as they arrive. The second of two taps sent at once meets the screen the first one left, so a ref that is gone is refused as `STALE`. Calls that only read do not wait.

The server speaks MCP's revisions from 2024-10-07 to 2025-11-25, and 2026-07-28, over stdio and `--http`. The tools are the same on each.

## Every tool

Each entry has one shape: when to use the tool, its inputs, a call's arguments with the answer a run gave, and what is refused.

- A bold input is required. After a colon come its values, or its default.
- `read` says how much of the screen comes back after an action: what changed (`diff`), all of it (`full`) or nothing (`none`).
- A target is a `ref`, `x` and `y`, or a `selector`: [Targets](answers.md#targets).
- An input an action does not take is refused with `INVALID_ARGUMENT`, and nothing is done. The hint names those it takes.
- On a command line, `appdyno tap-screen --json '{…}'` takes the same arguments.

[Refusal codes](answers.md#refusal-codes) has every code and what to do next.

### Devices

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

Under `--allow-devices` the others are counted and not named: `2 more, not allowed on this server`.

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
- `PERMISSION_REQUIRED`: with [`--ask`](approvals.md), nobody said yes to `keychain`, `certificate` or the whole device's language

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
- `PERMISSION_REQUIRED`: a download of Android's, whose terms a person accepts in the Mac app, and with `--ask` any download nobody said yes to
- `POLICY_DENIED`: `create` under `--allow-devices`

More: [Simulators and emulators](virtual-devices.md).

### The window

#### `show_mirror`

Use it when a person wants to watch, or has to touch the device. The agent sees nothing in it: it reads with `read_screen`. The window stays until `close`, or until the person closes it. `close` leaves the hub's window open, as it holds other devices too.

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

Use it for what no tool can do, as Face ID on an iPhone or a code from another phone. The person sees `reason` in the live window or a notification, and says that it is done, or that they cannot and why. After an "a person said they cannot", go on another way. With no window, a screen that changed and has been still for 3 s ends the wait: read it to see whether it is done.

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
- `POLICY_DENIED`: a link that places a call, on a phone
- `PERMISSION_REQUIRED`: with `--ask`, nobody said yes to a link that [acts by itself](approvals.md#links-that-ask)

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

- `POLICY_DENIED`: what [loses data](#what-asks-the-person-first), on a phone under `--allow-data-loss virtual`
- `PERMISSION_REQUIRED`: with `--ask`, nobody said yes to what loses data, or to `build_and_run`
- `BUILD_FAILED`: the project did not build. The answer quotes why
- `UNSUPPORTED`: an action of another platform, as `suspend` on Android
- `NOT_FOUND`: the app is not installed. A `stop` of one that was not running is no refusal: the answer says so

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
- `NOT_FOUND`: the app has no such database. The hint names those it has
- `PERMISSION_REQUIRED`: with `--ask`, nobody said yes to `push`, or to removing a preference
- `POLICY_DENIED`: `path` is outside the folders this server reads and writes in, or `--allow-data-loss virtual` keeps the phone's data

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
- `PERMISSION_REQUIRED`: with [`--ask`](approvals.md), nobody said yes to `send`, for all but GET, HEAD and OPTIONS, or to `start` with `via: proxy` on an iPhone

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
- `PERMISSION_REQUIRED`: with `--ask`, nobody said yes to `evaluate`, or to `break` with `when`: both run code in the app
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
- `TIMEOUT`: with `baseline`, this Mac's load stayed over what a baseline may have. Nothing was measured

More: [Measuring performance](../guides/performance.md), [Performance](perf.md).

#### `compare_performance`

Use it after a change, to know whether the app got slower. Its first line is `PASS`, `REGRESSION` or `INCONCLUSIVE`. It needs a baseline of three runs, or a budget.

| tool                  | what it does                                                     | inputs                                                                                                                                                                                                                           |
| --------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compare_performance` | The performance gate: kept runs against the baseline and budgets | `action`: `compare` (default), `why`, `reference`, `budget`, `baseline`; `app`; `scenario`; `deviceClass`; `last`: `1` (default); `replace`; `kind`; `max`; `min`; `format`: `text` (default), `json`, `junit`; `dsym`; `device` |

```json
{ "action": "compare" }
```

```text
INCONCLUSIVE: dev.app idle: no baseline and no budget, so nothing judged it: keep one with compare_performance baseline
```

The jobs a person does stay commands, and are not in the list an agent reads: `appdyno perf dashboard`, `appdyno perf functions`, `appdyno perf prune` and `appdyno compare-performance query`. An older call with one of those as its `action` is answered as before.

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

to run it: run_flow run with file: "…/flows/article.flow"
```

Refused:

- the first step of a `run` that fails, with its own code and the step's number. The teardown still runs
- `PERMISSION_REQUIRED`: with `--ask`, nobody said yes to a flow's `prepare` step, which runs a command on this Mac
- `NOT_FOUND`: a device of `devices` is neither held nor connected. Nothing ran
- `INVALID_ARGUMENT`: an `import` over a file that is there, with no `overwrite`. Nothing was written

More: [Flows](../guides/flows.md), [Move from Maestro](../guides/move-from-maestro.md), [Flow files](flow-files.md), [Running flows](flow-runs.md).

## Listing only some tools

A client reads the whole list of tools in every session. `--toolsets`, or `APPDYNO_TOOLSETS` in its environment, makes a server list only the groups it names:

```sh
appdyno mcp --toolsets core,network,perf
```

The sizes are characters of the list a client is sent; the whole list is 36,324.

| group      | tools                                                                                                                                                                                           | size   |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `core`     | `list_devices`, `use_device`, `read_screen`, `take_screenshot`, `check_element`, `tap_screen`, `swipe_screen`, `type_text`, `press_key`, `run_steps`, `answer_alert`, `launch_app`, `open_link` | 12,582 |
| `device`   | `manage_simulator`, `set_device`, `ask_person`, `show_mirror`                                                                                                                                   | 3,804  |
| `apps`     | `manage_app`, `transfer_files`, `send_push`, `inspect_app`                                                                                                                                      | 5,169  |
| `evidence` | `read_logs`, `check_screen`, `record_session`, `run_flow`, `debug_app`                                                                                                                          | 7,231  |
| `network`  | `capture_network`                                                                                                                                                                               | 3,291  |
| `perf`     | `measure_performance`, `compare_performance`                                                                                                                                                    | 4,302  |

The whole list is about 8,700 tokens, counted with the open `o200k_base` tokenizer. A model is given about 8,200 of them: titles and hints are for the client and the person. Some clients load less: the tools' names and the server's instructions first, and a tool's words when they look for one.

The list says of each argument, in a few words, what its name does not. The rest is said where it is asked for:

- `appdyno <command> --help` has each argument in full.
- An argument in the wrong form is refused with its full words.
- A wrong word, as a condition's value or a key, is refused with those that are taken.

The groups are chosen when the server starts, not while it runs. MCP's 2026-07-28 revision asks for the same tools on every connection, and not every client reads a list that changed.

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
| [What goes ahead](approvals.md)                     | what a phone refuses, and `--ask`, which asks you first      |

### Accessibility standards

An audit measures WCAG 2.2 AA, or the standard you name: [Standards](accessibility.md#standards).

### A saved device passcode

A passcode you save opens a locked phone, and nothing reads it back: [A saved device passcode](device-settings.md#a-saved-device-passcode).

## What asks the person first

These lose at once what a person may want, and are what `--ask` asks of. With no `--ask` nobody is asked, and the answer says what cannot be undone. On a phone, `--allow-data-loss virtual` refuses them. With `--ask`, the power controls, calls and some links ask too: [What goes ahead](approvals.md).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/approval.dark.svg">
  <img src="../images/approval.svg" alt="With --ask: an AI agent asks to clear an app's data. appdyno stops, as this loses data, and asks the person in the client's own prompt, naming the app, the device and what is lost. The person says yes, and only then does appdyno clear the data and answer the agent. On a no, or no answer, nothing is done">
</picture>

The picture shows a server started with `--ask`. The list:

- `manage_app uninstall`: the app and all it keeps on the device
- `manage_app clear`: all the app keeps, and so a flow's `fresh clear` and its `clear` step under `run_flow`
- `transfer_files push`: all the app keeps now, which the folder's data replaces
- `manage_app revoke`: a permission the app was given, and `reset_permission`: one put back at the session's end
- `manage_app grant`: on an iPhone only, where `grant` resets the permission to ask, which loses the answer the person gave. A simulator's and Android's lose nothing and ask nothing
- `set_device keychain`: every item apps keep in the keychain
- `transfer_files prefs`: removing a key, with `value: null`; one an agent removed is put back at the session's end
- `debug_app evaluate`, and `break` with `when`: code of the caller's run in the app; with `--ask`, asked once for each debugger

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
