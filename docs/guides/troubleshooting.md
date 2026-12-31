# Troubleshooting: an error message and its way out

[Türkçe](troubleshooting.tr.md)

Find the words on your screen below. Each entry says what happened and what to do next.

Start with this. It checks Node, `adb`, Xcode, the helpers and each device, and prints a fix under each thing that is missing:

```sh
npx -y appdyno doctor
```

A refusal starts with a code and ends with a hint:

```text
DEVICE_GONE: no connected device this server may drive (list_devices)
hint: manage_simulator list names the simulators and emulators it can start, and boot starts one; a phone is joined by its cable
```

A hint names tools and their inputs, as your agent calls them. In a terminal, `use_device` is `--device`, and a tool's name takes dashes: `appdyno manage-simulator list`.

## The client shows no tools

Restart the client: most read their list of servers only when they start. Then run `appdyno install --dry-run`, which says whether the entry is there.

### spawn npx ENOENT

The client was opened from the Dock and does not find Node. [An app cannot find npx or adb](clients.md#an-app-cannot-find-npx-or-adb) has the entry to write.

## No device

### no connected device this server may drive

Code `DEVICE_GONE`. Run `appdyno devices`.

- It lists nothing: start a simulator or an emulator, or connect a phone. `appdyno manage-simulator list` names what this Mac can start.
- It lists your device: the server's `--allow-devices` shuts it out. Whoever starts the server changes that flag.
- It lists the phone as `debugging-off`: turn on **USB debugging** in the phone's Settings, Developer options. As `no-adb`: this Mac has no adb, and `appdyno tools install adb --accept-license` gets it.
- It lists the phone as `unauthorized`: unlock the phone and answer Allow. No question on the phone usually means a cable that only charges.
- It misses an Android device, and `doctor` says `adb: not found`: run `appdyno tools install adb --accept-license`, or set `ANDROID_HOME`.
- It misses an iPhone: answer Trust on the phone, and turn on Developer Mode. See [A real iPhone](iphone.md).

### more than one device this server may drive

The answer lists them. Ask your agent to use the one you mean. In a terminal, name it once, and the next commands in the same folder keep it:

```sh
appdyno read-screen --device emulator-5554
```

### is not allowed on this server

Code `POLICY_DENIED`. The device, app, link or folder is outside what the server was started with. No call can widen that: change `--allow-devices`, `--allow-apps`, `--allow-urls` or `--allow-write` where the server starts, and restart it.

`is left to a person on a real phone`: erasing, powering off, restarting and calling are yours on a phone. Do it by hand, or start the server with `--allow-power all`. `is off on a real phone`: the server was started with `--allow-data-loss virtual`, which keeps a phone's data.

## DEVICE_LOCKED

The phone is locked behind its passcode, so nothing was read or touched. Unlock it by hand, and ask again.

For runs nobody watches, save the passcode of a test device once. appdyno then opens the lock by itself:

```sh
appdyno passcode set --device <id>
```

It asks without showing what you type. `the saved passcode did not open it` means the wrong one was saved: save the right one. After three wrong in a row, every unlock is refused until a person opens the device by hand.

An iPhone needs [the runner](iphone.md#the-runner) for this. [A saved device passcode](../reference/device-settings.md#a-saved-device-passcode) says where it is kept and what its limits are.

## DEVICE_CLAIMED

Another process drives this device, and the answer names it: `is held by pid 41022 (appdyno mcp) since …`. Usually it is a second client, or a window you left open.

Close that process, or share the device: ask your agent to call `use_device` with `share: true`, or start the server with `--share`. [Sharing a device](../reference/virtual-devices.md#sharing-a-device) has the rules.

## The iOS runner does not start

The runner is appdyno's helper on a simulator or an iPhone.

### The first call fails or times out

The runner was still being fetched or built, and the client gave up. Do it ahead of time, and ask again:

```sh
appdyno ios build
```

A build takes a few minutes the first time. `appdyno doctor` then says `ok` beside `ios runner`.

### the iOS runner did not start within

Code `AGENT_UNAVAILABLE`. The answer says how far it got, and its hint quotes the last lines of Xcode's own log.

- `the developer, Trust` in the hint: on the phone, open Settings, General, VPN & Device Management, choose the developer, and tap Trust.
- `preparing the device`: keep the phone unlocked and on its cable, and ask again.
- Anything else: open Xcode once so that it can finish its setup, check the device in Xcode's Devices window, and ask again. A busy Mac can also be the cause: a start gets three minutes.

### no signing for the iPhone runner

Xcode holds no account that can sign for this phone. [The runner](iphone.md#the-runner) sets it up. On iOS 27 and later you can go without it: the phone is then read and touched with nothing installed, and only measuring needs the runner.

### AGENT_VERSION_MISMATCH

The helper on the device is from another release. Do what the hint says: run `appdyno ios build`, or restart the client that still runs the old version.

## The agent on Android does not start

### AGENT_CONFLICT

Android lets one UI automation tool at a time hold a device, and another one does. The answer names it and how to stop it. A server started with `--takeover` stops it itself.

It works the other way round too: while appdyno is connected, `adb shell uiautomator dump` ends with `Killed`. Read the screen with `read_screen` instead.

### An install is refused

`PERMISSION_REQUIRED` on a Xiaomi, Redmi or POCO: turn on Install via USB in Developer options. HyperOS may ask you to sign in to a Mi account first.

## The action did not work

### NOT_FOUND

Nothing on the screen matches the words, id or ref. The answer shows the screen as it is now, so your agent can choose again.

- `a bottom sheet is open over the app`: close it, or act in it. What lies under it is not listed.
- `the app is not in front`: open it again with `launch_app`.
- The element comes later: wait with `check_element` and `timeoutMs`.
- It is drawn, but not in the list: the app gives it no accessibility label. Take a screenshot, and tap by `x` and `y`.

### AMBIGUOUS

Several elements match, and the answer lists each with its ref:

```text
AMBIGUOUS: 4 elements match text="Save": @pvr5 tappable "Mount Ararat Highest mountain in Turkey Saved" 540,1381; @bi2r tappable "Saved" 996,1381; …
```

Use one of the refs, add a `role` or an `id`, or choose by `index`.

### STALE

The screen changed after it was read. Read it again, and act on what it shows now.

### NO_FOCUS

There was text to type and no field had the focus. Tap the field first, or give it to `type_text` as its target.

### APP_NOT_RUNNING

The app is not running, or it died under the action. The answer carries its last log lines. [Debugging a failure](debugging.md) goes on from there.

### UNSUPPORTED

This device cannot do it, and the hint says what to use instead. [What each platform can do](../reference/tools.md#what-each-platform-can-do) has the whole table.

### PERMISSION_REQUIRED

It needs a person, and the hint says for what.

- An Android emulator or system image comes with Google's terms. Accept them on this Mac once: in the Mac app, by **New Emulator**, or by `appdyno tools accept-license`.
- A server started with `--ask` got no yes. Answer the question in the client or in the Mac app, or start the server without `--ask`.
- Over `--http` nobody can be asked. Allow it when the server starts: [The flags](../reference/approvals.md#be-asked-first).

## A flow run fails

- `NOT RUN … no connected device this server may drive`: the job has no device. A file that did not run fails the job with exit 1, as a failed one does.
- Exit 1: a flow failed, or a measure is slower than its baseline. The run's `index.html` shows which.
- Exit 3: a measure changed, and the gate could not decide. `--inconclusive fail` or `pass` turns it into 1 or 0.

## Other codes

| code                | what happened                                    | what to do                                                      |
| ------------------- | ------------------------------------------------ | --------------------------------------------------------------- |
| `TIMEOUT`           | the device did not answer in time                | read the screen, as the touch may have gone, then try once more |
| `DEVICE_GONE`       | the device was disconnected                      | check the cable, then try once more                             |
| `AGENT_UNAVAILABLE` | the helper on the device stopped answering       | try once more                                                   |
| `SCREEN_OFF`        | the screen is dark                               | wake the phone and try again                                    |
| `CHECK_FAILED`      | a check does not hold, or its wait ran out       | the answer says what it found                                   |
| `BUILD_FAILED`      | your project's own build failed                  | the answer quotes the build                                     |
| `INVALID_ARGUMENT`  | the call was wrong                               | the hint says which input, and what it takes                    |
| `CANCELLED`         | the client cancelled the call                    | read the screen, as the touch may have gone                     |
| `OFFLINE`           | npm or a pinned tool's release cannot be reached | try again when online                                           |
| `APP_STOPPED`       | the app stands still in a debugger               | `debug_app` `continue` or `detach`                              |
| `INTERNAL`          | appdyno failed in a way it did not expect        | read the screen; if it comes again, report it                   |

## Report a problem

```sh
appdyno record-session bug write
```

This writes a file to read before you send it: versions, the device's model, the last 20 calls with their error codes, when each device came, stopped and left and why, and what `doctor` says. It holds no screen text, no arguments and no serials. Nothing is sent: open an issue with the link in the answer, and paste what you want to share.

In the Mac app: Help, Report a Problem.
