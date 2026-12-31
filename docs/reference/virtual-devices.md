# Simulators and emulators: start, slim down, download and share

[Türkçe](virtual-devices.tr.md)

How `manage_simulator` boots and creates a device, what a lean one leaves out, and how two agents share one Mac.

## Starting a simulator or emulator

| you want                 | command                                                    |
| ------------------------ | ---------------------------------------------------------- |
| to see what this Mac has | `appdyno manage-simulator list`                            |
| to start one             | `appdyno manage-simulator boot --name "iPhone 17 Pro"`     |
| to make a new simulator  | `appdyno manage-simulator create --name "iPhone 17 Pro"`   |
| to make a new emulator   | `appdyno manage-simulator create --name android`           |
| to shut one down         | `appdyno manage-simulator shutdown --name "iPhone 17 Pro"` |

`create` also boots and selects what it makes. `shutdown` with no name touches only what appdyno started. No tool deletes a device.

Two variables change how an emulator starts: `APPDYNO_EMULATOR_ARGS` replaces its flags, and `APPDYNO_EMULATOR_FIRST_PORT` says where the search for a free port begins.

### The clipboard

An emulator with a window can share its clipboard with the Mac. So that yours is left alone, an emulator's clipboard is refused, `UNSUPPORTED`, while one with a window runs here. A lean emulator has no window, and its clipboard works.

### Shutting down

A `shutdown` first puts back what the session set, and says so. What the device keeps on its disk stays, so nobody is asked. There is no reboot: call `shutdown`, then `boot`.

With `--allow-devices`, `create` is refused: the new device's id could not have been on the list.

### An emulator where there is none

`create` with `name: android` makes a Pixel 7 of what this Mac has. With no emulator or image here it is refused, as Google's license is yours to accept. Make the first one in the Mac app, by [**New Emulator**](mirror.md#new-simulator-new-emulator), or have `create` ask you: start the server with `--ask`, and your yes accepts the license. On a Mac with Apple silicon that fetches 2.3 GB, 7.8 GB on disk, into appdyno's own tools folder, apart from your SDK. On another host, make one in Android Studio's Device Manager.

### A lean simulator

A simulator appdyno makes is lean: 79 of the system's services that a test does not use are off, so it takes about half the memory. `list_devices` calls it `lean iOS simulator`.

|                                 | stock           | lean          |
| ------------------------------- | --------------- | ------------- |
| memory, iPhone 17 Pro, iOS 27.2 | 10.2 to 10.7 GB | 5.4 to 5.5 GB |
| processes                       | 219 to 228      | 139 to 141    |

What is off: Siri and speech, widgets and Live Activities, Apple Intelligence, news and media, Health, Home, CarPlay, Maps' sync, Mail and FaceTime, Find My and Screen Time, Wallet's orders.

To change it:

| you want                           | command                                                                      |
| ---------------------------------- | ---------------------------------------------------------------------------- |
| a full simulator                   | `appdyno manage-simulator create --name "iPhone 17 Pro" --full`              |
| one with Siri and widgets on       | `appdyno manage-simulator create --name "iPhone 17 Pro" --keep siri,widgets` |
| your own simulator made lean       | `appdyno simulator lean <udid>`                                              |
| every service back                 | `appdyno simulator lean <udid> --undo`                                       |
| a server that makes full ones only | `APPDYNO_FULL_SIMULATORS=1` in its environment                               |

A change holds from the next boot. In the hub, uncheck Lighter in New Simulator for a full one. Only iOS 27 has a list so far, and a simulator of another version is made full.

Widgets and Live Activities do not show on a lean simulator, your app's among them. To work on one, turn on that feature alone, and boot the simulator again:

```sh
appdyno simulator features <udid> --on widgets
```

Even so, on macOS 26.7.3 an iOS 27 simulator takes several times the memory it should, by a fault of the system. macOS 27.3 or an iOS 26 simulator avoids it, and `appdyno doctor` says when yours has it.

### A lean emulator

An emulator appdyno makes of Android 16 or 17 (API 36 or 37) is lean: no window of its own, no sound, and the memory it was made with. Android itself is not changed. You see it in appdyno's live window. `list_devices` marks it `lean`.

| the Mac's memory | stock         | lean          |
| ---------------- | ------------- | ------------- |
| API 36           | 3.1 GB        | 2.6 GB        |
| API 37           | 4.4 to 4.7 GB | 3.7 to 3.8 GB |

Make a full one to time app switches and warm launches: on a lean API 36 an app came back in about 190 ms, and on a stock one in about 100.

| you want                  | command                                                 |
| ------------------------- | ------------------------------------------------------- |
| a full emulator           | `appdyno manage-simulator create --name android --full` |
| your own AVD started lean | `appdyno emulator lean <avd>`                           |
| it as before              | `appdyno emulator lean <avd> --undo`                    |

`APPDYNO_FULL_SIMULATORS=1` makes full emulators too, and `APPDYNO_EMULATOR_ARGS` replaces the lean flags. An AVD started by Android Studio runs as Android Studio starts it.

### Single features on or off

Each thing a lean device goes without has a name, and you can keep it on or turn it on later.

| on a simulator | while it is off                                                                               |
| -------------- | --------------------------------------------------------------------------------------------- |
| `siri`         | Siri does not answer, and dictation and Shortcuts do not work                                 |
| `media`        | News, Weather, Books, Music, TV, Shazam and Game Center's saved games do not work             |
| `health`       | HealthKit gives an app no data, and Health keeps loading                                      |
| `widgets`      | widgets stay empty, your app's too, and Live Activities and the wallpaper gallery do not show |
| `maps`         | Maps gives no turn-by-turn directions and syncs nothing                                       |
| `home`         | HomeKit and CarPlay do not work                                                               |
| `intelligence` | Apple Intelligence, Image Playground, translation and the analysis of photos do not work      |
| `mail`         | Mail, Exchange accounts and FaceTime calls do not work                                        |
| `family`       | Find My, Family Sharing, Emergency SOS and Screen Time limits do not work                     |
| `finance`      | Wallet's orders and financial records do not work                                             |

| on an emulator | while it is off                                                                  |
| -------------- | -------------------------------------------------------------------------------- |
| `memory`       | an app comes back from the background later, and Android keeps fewer apps there  |
| `sound`        | nothing the device plays is heard on this Mac                                    |
| `window`       | only appdyno's window shows the device, and it shares no clipboard with this Mac |

| you want                                 | command                                                     |
| ---------------------------------------- | ----------------------------------------------------------- |
| how each feature stands on a device      | `appdyno simulator features <udid>`                         |
| one back on, another off                 | `appdyno simulator features <udid> --on widgets --off siri` |
| your own simulator lean but for some     | `appdyno simulator lean <udid> --keep siri,widgets`         |
| the same on an emulator                  | `appdyno emulator features <avd> --on sound`                |
| some kept on every device a server makes | `APPDYNO_KEEP_FEATURES=siri,sound` in its environment       |

- In the hub, open **Choose What Stays On** under Lighter as you make a device. For one that exists, choose **Lighter…** in its row's menu or in the Device menu.
- A change holds from the next start. Until then a running device's feature says so: `on from its next boot`.
- What is on is read from the device, so a change made elsewhere shows too. A copy has what its source has.
- `features` with no device lists the names alone, and `--json` gives either as JSON. A program calls `deviceFeatures` and `setDeviceFeatures`: see [The library](library.md#a-devices-features).
- Two were measured: `widgets` off saves about 1.9 GB, together with one of Maps' services, and `memory` 0.5 to 0.9 GB. What the others save was not measured by itself.
- `memory` goes off at the RAM it was measured with. Where you give an AVD another amount later, `memory` is on, and `features` says why; `sound` and `window` stay off.

### Getting an iOS runtime or an Android system image

A new simulator needs an iOS runtime, and a new emulator an Android system image. `systems` lists what is here and what can be downloaded, with sizes:

```text
iOS, 79.5 GB free on this Mac:
  here (GB): iOS-18-2 8.7, iOS-26-5 8.5, iOS-27-2 8.3
  to download (GB): iOS 26.0 8.0, iOS 26.4 8.5, iOS 27.3 9.0
```

Then download one by its name, and make a device of it:

```sh
appdyno manage-simulator systems --name android-36
appdyno manage-simulator download --name "iOS 26.4"
appdyno manage-simulator create --name iOS-26-4
```

The list has Apple's releases that your Xcode offers, iOS 26.0 and newer for Xcode 27.2, and Google's stable images from Android 9 (API 28) on. Betas and previews are not in it.

An iOS runtime has no terms to accept, so an agent's `download` gets it at once. An Android image has Google's: the call is refused until you accept them on this Mac, once, by [**New Emulator**](mirror.md#new-simulator-new-emulator) in the Mac app, by `appdyno tools accept-license` or in Android Studio. With `--ask`, or `APPDYNO_ASK=1` at a terminal, each download asks you first, with its size, and your yes accepts the terms. A download is refused where the disk would be left too full, and under `--locked`.

A large download goes on after the call has answered. Call the same `download` again to see how far it is: `still downloading iOS 26.4 (23E244): 45% (3.81 GB of 8.46 GB)`.

appdyno removes no runtime and no image. Remove a runtime in Xcode's Settings › Components, and an image from `android-sdk/system-images` in appdyno's tools folder.

## Sharing a device

One process drives a device at a time. A second one is refused with `DEVICE_CLAIMED`, with the process that holds it and when it last made a call:

```text
held by pid 41022 (appdyno mcp) since 2026-11-14T09:30:00Z, its last call 4 days ago
```

You can stop that process, use another device, or share this one: `use_device` with `share: true`, `--share` on a command line, or `APPDYNO_SHARE=1`. A process that has ended holds nothing.

### A device of the pool

The pool is the simulators and emulators appdyno made for parallel runs. `use_device` with `pool:ios`, `pool:android` or `pool` gives you one that nobody holds, booting it where needed. When all are held, the call waits its turn, two minutes at most, and says its place in the line. `--pool-max N` lets it make more. See [The pool](flow-runs.md#the-pool).

### Which device is meant

With one device, it is taken. With several, a call that needs one is refused with their names, and `use_device` picks: by serial, UDID, name or model.

## An Apple Watch simulator

appdyno drives an Apple Watch simulator, not a real watch. Make one with `create`, by its model, as `Apple Watch Series 11 (46mm)`.

| works                                             | how                                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `read_screen`, `answer_alert`                     | as on an iPhone                                                                       |
| `tap_screen`, `swipe_screen`                      | as on an iPhone                                                                       |
| `press_key`                                       | `crown` presses the Digital Crown. `crown_up` and `crown_down` turn it, `count` times |
| `type_text`                                       | by the watch's own keyboard, one key after another                                    |
| `take_screenshot`, `record_session` `kind: video` | the simulator's own picture                                                           |

Refused by name: `open_link`, web views, `orientation`, `read_screen` `views`, the network and frame probes, and every other key.
