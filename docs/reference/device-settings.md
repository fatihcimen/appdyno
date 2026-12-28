# Device settings: dark mode, language, network, battery and more

[Türkçe](device-settings.tr.md)

What `set_device` can change on each device, how each change is read back, and how it is put back.

What a simulator or an emulator goes without to be lean, such as widgets, Siri or sound, is no setting of `set_device` and does not go back by itself: see [Single features on or off](virtual-devices.md#single-features-on-or-off).

## Set, read and put back

```sh
appdyno set-device --name dark_mode --value on
appdyno set-device --name dark_mode
appdyno set-device --name restore
```

A call with a `value` sets, and one without reads. The answer to a change says how it goes back: `dark_mode: on; put back when this session ends, or by restore`.

- A client's session puts back everything it changed when it ends. If a session dies, the next one on that device does it, and says so.
- A command line has no session: what it changed stays until `restore`.
- `restore` leaves alone what another live process changed.

What happens once is not put back: the clipboard, a call, a message, a shake, a memory warning and an emptied keychain.

### The clipboard

On an iPhone and a simulator the clipboard is read and written with nothing asked on the device. A simulator's is refused while something syncs it with your Mac's, so that yours is left alone. The answer names what syncs: turn off Edit › Automatically Sync Pasteboard in Simulator, quit Device Hub and its menu bar extra, or stop `devicectl device pasteboard sync-with-host`.

An emulator's clipboard works while no emulator with a window runs here: [Simulators and emulators](virtual-devices.md#the-clipboard).

## Every setting

| `name`                                            | `value`                                                                                | where                                       |
| ------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------- |
| `orientation`                                     | `portrait`, `landscape_left`, `upside_down`, `landscape_right`, `face_up`, `face_down` | every device                                |
| `location`                                        | `41.01,28.97`, a `.gpx` file, `none`                                                   | every device                                |
| `clipboard`                                       | the text                                                                               | every device                                |
| `dark_mode`, `reduce_motion`, `increase_contrast` | `on`, `off`                                                                            | every device                                |
| `text_size`                                       | `extra-small` to `accessibility-extra-extra-extra-large` on iOS, `1.3` on Android      | every device                                |
| `bold_text`                                       | `on`, `off`                                                                            | simulator, Android 12 and later             |
| `reduce_transparency`                             | `on`, `off`                                                                            | iOS                                         |
| `animations`                                      | `on`, `off`                                                                            | Android                                     |
| `locale`                                          | `tr-TR`                                                                                | every device                                |
| `voiceover`                                       | `on`, `off`                                                                            | every device; TalkBack on Android           |
| `color_filter`                                    | `grayscale`, `protanopia`, `deuteranopia`, `tritanopia`, `none`                        | every device                                |
| `status_bar`                                      | `on`, `12:00`, `off`                                                                   | simulator, Android                          |
| `liquid_glass`, `show_borders`, `standby`         | `0` to `1`; `on`, `off`                                                                | simulator                                   |
| `network`                                         | `slow`, `3g`, `lte`, `full`                                                            | Android, iPhone                             |
| `proxy`                                           | `host:port`, `none`                                                                    | Android                                     |
| `airplane`, `wifi`, `mobile_data`                 | `on`, `off`                                                                            | Android                                     |
| `thermal`                                         | `nominal`, `fair`, `serious`, `critical`                                               | iPhone                                      |
| `battery`                                         | `0` to `100`; on an emulator also `unplugged`, `full`, `overheat`                      | Android                                     |
| `doze`, `battery_saver`                           | `on`, `off`                                                                            | Android                                     |
| `standby_bucket`                                  | `active` to `restricted`, `never`                                                      | Android                                     |
| `background`                                      | `restricted`, `allowed`                                                                | Android                                     |
| `compat`, `display`                               | [below](#an-apps-target-behaviours-and-a-tablets-display)                              | Android                                     |
| `sensor`                                          | `light 250`                                                                            | emulator                                    |
| `fold`                                            | `closed`, `half`, `open`                                                               | a foldable Android, an iPhone Duo simulator |
| `biometric`                                       | `match`, `nomatch`, `enroll`                                                           | simulator, emulator                         |
| `call`, `sms`                                     | a number; the words                                                                    | emulator                                    |
| `keychain`                                        | `reset`                                                                                | simulator                                   |
| `memory_warning`, `shake`                         | [Apps](apps.md#memory-warnings-shakes-photos-and-an-app-ended-in-the-background)       | see there                                   |
| `web_inspector`, `auto_lock`, `assistive_touch`   | `on`, `off`; `never`, `30s`, `5m`                                                      | iPhone                                      |
| `certificate`                                     | a CA file, `appdyno`, `none`                                                           | every device                                |
| `passcode`, `unlock`                              | [below](#a-saved-device-passcode)                                                      | a phone, an emulator                        |

What a device cannot do is refused with `UNSUPPORTED` and why.

## How a change is checked

Each change is read back from the device. The answer says `changed` only when the device then reads otherwise than before, and `restore` says what it could not put back.

A recording, a network capture, an open report and a flow recording are ended the same way when their session dies.

## Presets

A preset sets several conditions in one call:

```sh
appdyno set-device --name preset --value "dark_mode=on text_size=extra-large locale=tr-TR"
appdyno set-device --name preset --title evening
appdyno set-device --name preset --value evening
```

`title` saves one: the line given with it, or the conditions set now. With neither a `value` nor a `title` it lists those saved, which the Device pane offers too. A condition the device cannot set is skipped, and the answer says so.

## A route, the screen reader and colour filters

`location` with a GPX file plays the route: a track's points at their own times, or one a second where the file gives none. Reading `location` says where it is now, and `none` ends it. A command line sets the first point alone, as its process ends; a server, a flow and the library play the whole route.

`voiceover` turns VoiceOver on, or TalkBack on Android where it is installed. On a simulator a tap then only selects, and `tap_screen` with `count: 2` acts. On Android appdyno's taps still act. A flow is refused while a screen reader is on, unless the flow turns it on itself.

On an iPhone iOS shows its own VoiceOver dialog over the app the first time.

`color_filter` tints the screen as iOS's Color Filters and Android's colour correction do. Only a simulator's screenshot shows it: Android and an iPhone apply it after the picture is taken.

## A clean status bar, Liquid Glass and StandBy

`status_bar` `on` draws the bar of a store screenshot: 9:41, full Wi-Fi and a full battery, so that a visual baseline does not differ by the clock. A time as `12:00` draws that time instead. An app still reads the real time, network and battery.

On Android it uses SystemUI's demo mode. A phone's maker may change it: a Xiaomi on HyperOS 3 drew 8:16 whatever time was asked.

`liquid_glass` takes an opacity from `0` (clear) to `1` (opaque), and iOS's own is `0.5`. `standby` shows StandBy, on the lock screen alone: lock the simulator first with `press_key` `lock`. All three need Xcode 27.

## Radios, biometrics and the keychain

### Radios

A radio is done when the device itself reads as asked, within 10 s. A device reached over its network refuses `wifi off` and `airplane on`, as nothing could reach it to put them back. On an emulator, `airplane on` also cuts the way to this Mac.

### Biometrics

| device       | `match`, `nomatch`                            | `enroll`                                                         |
| ------------ | --------------------------------------------- | ---------------------------------------------------------------- |
| simulator    | answers the app's Face ID or Touch ID request | turns it on. The first two do it by themselves                   |
| emulator     | touches the fingerprint sensor                | sets the PIN 1234 and adds a fingerprint. `restore` removes both |
| a real phone | refused: only the owner's face or finger      | refused                                                          |

Send `match` once the app is asking: on Android it is refused otherwise, and on a simulator it is lost.

### The keychain

`keychain` `reset` empties what apps keep in a simulator's keychain, and says how many items there were. It asks the person first, and nothing brings them back.

## A slow network

`network` `slow` limits what the whole device downloads to 30 kB/s, on Android 13 and later. A number is bytes a second, `3g` is 240 kB/s and `lte` 21.6 MB/s. It adds no delay, and uploads stay at full speed.

To lose or fail requests, or to slow one app alone, use `capture_network` `throttle`: [Network capture](network.md#throttle). `airplane on` takes the whole device off the network.

An emulator below Android 13 is slowed by its console instead, which reaches its mobile network alone. An iPhone's profiles are Xcode's own: [An iPhone's own conditions](#an-iphones-own-conditions-data-and-permissions).

## Languages

### A language on Android

`locale` sets the selected app's own language from API 33. With `app ""`, and on older versions, it sets the whole device's. An app with a language of its own keeps it over the device's.

### A language on a simulator

`locale` holds the selected app in a language for every launch appdyno makes. The system's own text does not change, nor does an app started by an icon, a link or a push. With `app ""` it sets the whole simulator, and running apps start again in it. To try a language for one launch, use `launch_app` with `language`.

### The whole iPhone's language, and what else only its Settings app holds

These are switches only the Settings app holds, so the runner opens Settings and sets them as a person would: `locale` with `app ""`, `web_inspector`, `auto_lock` and `assistive_touch`. The app that was in front comes back after. They need the signed runner.

Changing the whole phone's language asks the person first, and the phone restarts. Save the phone's passcode before it, or the call ends `DEVICE_LOCKED` on the lock screen. Call `set_device restore` before the session ends, as a session's end cannot type the passcode to finish putting it back.

## A fold

### A foldable Android device

On Android, `fold` takes every pose the device lists: `open`, `closed`, `half_opened`, `rear_display` and `dual`. A read gives the pose and that list. The answer to a change has the display size apps then see, and whether the activity was recreated. Where closing puts the phone's screen to sleep, as it may on a Galaxy Z Fold, the answer says so, and `launch_app` shows the app again. It needs API 31.

### An iPhone Duo simulator

On an iPhone Duo simulator, with Xcode 27.1 or later, `fold` takes `closed`, `half` and `open`. While it is open, reads, touches and pictures are of the inner display. Any other simulator refuses it.

## Doze, Battery Saver and an app's standby bucket

These hold an app back as Android does overnight, so that you can see what still works.

- `doze` `on` forces the device into deep Doze, and `off` lets it go. It reads `on (now IDLE)` while this tool holds it, and `off` with the state the device is in of itself. In it the system holds the app's jobs, as below, and, by Android's documentation, its network and its alarms. On an emulator with API 37 it held with the screen on and through taps.
- `battery_saver` `on` turns Battery Saver on, and `off` turns it off. Where it was never turned on, it reads `default (now off)`. `off` leaves its sticky setting off, so the next unplug does not turn it on again.
- `standby_bucket` puts an app in `active`, `working_set`, `frequent`, `rare`, `restricted` or `never`: the app `app` names, else the selected one. An exempted app, such as a system app, is refused. On the emulator a bucket set here stayed through a launch of the app.
- `background` `restricted` holds the app back in the background, as a person's Restricted battery choice does (`RUN_ANY_IN_BACKGROUND` `ignore`). `allowed` lets it run there. One never set reads `default (now allowed)`.

They hold only on battery, so appdyno tells the device it is unplugged first, and plugs it back in at the end.

`manage_app` `run_job` runs the app's scheduled jobs now, whatever they wait for, or only the one whose id `service` gives. In deep Doze even such a job waits.

## An emulator's battery, sensors and calls

`battery` on an emulator takes a level, `plugged` or `unplugged`, a state (`charging`, `discharging`, `not-charging`, `full`), a health (`good`, `overheat`, `dead`, `overvoltage`, `failure`), and `absent` or `present`. It reads as `100, plugged, charging, good, present`. A phone takes a level alone.

`sensor` sets a sensor by the console's name: `light 250`, `proximity 0`, `pressure 990`, `humidity 40`, `temperature 30`, `magnetic-field 10:20:-30`, `heart-rate 80`. With no `value` it reads them all.

`call` `5551234` makes a call come in, `accept 5551234` answers it and `end 5551234` ends it. `sms` sends a message, its words in `value` and its sender in `title`.

## A CA a device trusts

`certificate` makes a device trust a CA, so that a proxy it signs for can read an app's HTTPS. Give `appdyno` for the CA of appdyno's own capture, or a CA file, PEM or DER. `none` takes it back.

It asks the person each time, as whoever holds the CA's key can read what the apps send. No flag allows it ahead, and `--locked` refuses it.

| device                                    | what happens                                                                                                         |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| simulator                                 | the CA is added, and taken back by itself                                                                            |
| emulator with root, a `google_apis` image | added to the user store. Only an app whose network security config trusts user CAs takes it, as many debug builds do |
| an Android phone                          | installed in the phone's Settings, as a person would. The same apps take it                                          |
| an iPhone                                 | installed in the phone's Settings as a profile named for this Mac, and trusted there                                 |
| a Play Store emulator                     | refused, with the steps for a person                                                                                 |

On a phone this takes about 20 seconds, and you see it on its screen. A phone that asks for its passcode, or shows an alert meanwhile, waits for you: the same call goes on once you have answered. A certificate or a profile of your own is not touched.

A debuggable Android build needs no CA at all: read its HTTPS with `capture_network` `via: probe`.

### Put a CA on a phone by hand

You need this only where appdyno cannot do it, as the answer then says.

On Android: copy the file to the phone, then Settings, Security & privacy, More security & privacy, Encryption & credentials, Install a certificate, CA certificate, Install anyway. Trusted credentials, User, takes it back.

On an iPhone:

1. Scan the QR the Mac app shows after Connect iPhone, or open the address the answer gives in Safari, `http://<address>:<port>/appdyno-ca.crt`, and allow the download.
2. Settings, General, VPN & Device Management, the profile, Install.
3. Settings, General, About, Certificate Trust Settings, and turn on full trust for it.

This is done once in 90 days. While the phone trusts the CA, the HTTPS of every app that goes through the proxy is read. Remove Profile in VPN & Device Management takes it back.

An app's open connections, and a TLS session it takes up again, keep the trust they were made with until they end.

## An iPhone's own conditions, data and permissions

`network` and `thermal` are the phone's own conditions, as Xcode's Devices window sets them. For `network`, give `slow`, the speeds of `capture_network` `throttle`, `offline` and `lossy`, or one of Xcode's profiles by its name. One holds at a time. `flaky` and a number are refused, as no profile does them.

iOS has no way to grant a permission: `manage_app` `grant` and `revoke` reset the app's answer, so that it asks again, and `answer_alert` answers. `manage_app clear` empties the app's data, for an app signed for development only.

### An iPhone app's process

| `manage_app` | what it does                                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------------------------- |
| `suspend`    | stops the app's process where it is, to see how a stalled app looks. `resume` lets it go on, as `restore` does |
| `signal`     | sends the signal `args` names, SIGTERM unless given. One the app does not handle ends it                       |
| `await_exit` | waits up to 40 s for the app to end, and says how: `ended by signal 15 (SIGTERM)`                              |

A simulator and Android refuse these three.

## A saved device passcode

A phone that locks itself stops a run nobody is watching. Save its passcode once, and appdyno opens the lock when a call meets it.

```sh
appdyno passcode set --device <id>
appdyno passcode forget --device <id>
```

`passcode set` asks at the terminal without showing what you type. With no terminal it reads one line of standard input, so a CI job can pipe it from its secret store. It is never a flag's value.

An agent can save one too, by `set_device` `passcode`, when its person gives it in the chat. It then stays in the chat's own transcript, which the command line avoids.

| call                                | what it does                                                |
| ----------------------------------- | ----------------------------------------------------------- |
| `set_device unlock`                 | opens the lock now                                          |
| any other call on a locked device   | opens it first, and says `unlocked with the saved passcode` |
| `set_device passcode` with no value | says whether one is saved, never what it is                 |

An iPhone with no passcode needs none of this: its lock screen is opened by launching the app under test.

### Where it is kept

In your login Keychain on a Mac, and in the secret service on Linux. It is in no file, flag, log, report or answer. Any program that runs as your user can still read the Keychain item, so use a test device, and a passcode used nowhere else.

### Where it is typed

Only on that device's own lock screen, never in an app, a web page or a system prompt. Face ID, Touch ID and purchases stay with the person. A PIN and a password work on Android; an iPhone takes digits alone, and needs the signed runner. A pattern cannot be saved. No other call reads or pictures the screen meanwhile, and a recording leaves the moment out.

### A wrong passcode

A saved passcode is tried once. If the device stays locked, every call is refused with `DEVICE_LOCKED` until you save the right one. After three wrong ones in a row nothing more is tried until you have unlocked the device by hand.

A device whose management rules erase it after a few wrong tries is at risk from fewer than three.

### Turn it off

`--no-passcode` on `appdyno mcp` and `appdyno test`, `APPDYNO_NO_PASSCODE=1`, or `policy: { passcode: false }` in the library turns saving and unlocking off, and so does `--locked`. The Mac app, `list_devices` and `doctor` never unlock a phone.

## An app's target behaviours and a tablet's display

`compat` turns on, for one app, what Android 16 does to apps that target 36, whatever the app targets. The value lists each as `on` or `off` with a comma between them, or `none`:

- `UNIVERSAL_RESIZABLE_BY_DEFAULT`
- `DISABLE_OPT_OUT_EDGE_TO_EDGE`
- `DEPRECATE_UI_FONT_ENFORCE`
- `ENABLE_USER_AGENT_REDUCTION`
- `ALWAYS_RETURN_TRUE_HIDE_SOFT_INPUT_FROM_WINDOW`
- `ENABLE_OVERLAY_TOUCH_PASS_THROUGH_OPT_IN_ENFORCEMENT`
- `DO_NOT_SHOW_TOAST_WHEN_SECURE_SURFACE_SHOWN`
- `REMOVE_HIDDEN_SEND_INTENT_METHOD`

Each change ends the app. On a public Android build an app that is not debuggable takes only some of them, as `UNIVERSAL_RESIZABLE_BY_DEFAULT`, and the answer has the system's words for the rest.

`display` changes the display size every app sees. `tablet` makes the narrow side 600 dp, where Android 16's rules for large screens begin. It also takes a size as `1600x2560`, a density as `320 dpi`, or both, and `default`. It is refused on a device reached over its network.
