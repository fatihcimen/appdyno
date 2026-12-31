# What goes ahead, what a phone refuses, and how to be asked first

[Türkçe](approvals.tr.md)

appdyno does what your agent asks without asking you. Four things on a real phone are left to you, and `--ask` brings the questions back.

## What goes ahead

Each of these is done at once, on a phone too, and its answer says what it cost:

| the call                                                    | what its answer says                                                             |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------- |
| uninstalling an app                                         | it cannot be undone, and what the app kept there goes with it                    |
| clearing an app's data, or replacing it with a folder's     | it cannot be undone                                                              |
| emptying the keychain                                       | it cannot be undone                                                              |
| granting a permission where that resets it, as on an iPhone | the app asks for it again                                                        |
| `manage_app` `build_and_run`, a flow's `prepare` step       | the project's own scripts ran on this Mac                                        |
| `debug_app` `evaluate`, and `break` with `when`             | the code runs as the app's own. On a simulator, the app is a program of this Mac |
| the first install of an `.aab` or an `.apks`                | bundletool is downloaded to this Mac, once                                       |
| a link that installs an app or runs a shortcut              | the app does not say it opens such links, so the system takes it                 |
| on a phone, a language other than English or Turkish        | appdyno may not stop a touch on Settings' reset and erase buttons in it          |
| `manage_simulator` `download` of an iOS runtime             | it stays on this Mac until a person removes it                                   |

These go ahead with no such line: revoking a permission, removing a preference, `capture_network` `send`, a CA by `set_device` `certificate`, and connecting an iPhone to the proxy. Their answers say what was done.

The whole list of what loses data is in [Tools](tools.md#what-asks-the-person-first).

One download waits for you, once: an Android emulator and its system image, as Google's terms are a person's to accept. Until then the answer is `PERMISSION_REQUIRED`. Accept them on this Mac by **New Emulator** in the Mac app, by `appdyno tools accept-license`, or in Android Studio.

Nothing that came from a device is built or trusted: a project or a certificate in a folder that `transfer_files` `pull` filled, or in appdyno's own folders for what its tools make, is refused with `POLICY_DENIED`.

A phone of [BrowserStack or TestMu](../guides/cloud-phones.md) costs money by the minute. No question is asked for it: a server started without `--allow-cloud` refuses it.

## What a real phone refuses

Four things are left to you on a real phone: erasing or resetting it, powering it off or restarting it, an emergency call, and placing a call. An input or a link that may do one is refused with `POLICY_DENIED`, with no question, and nothing is sent.

`--allow-power all` lets them. On a simulator and an emulator they go ahead without it.

### The device's own controls

On a phone, any input that lands on one of these is refused, from any tool, `run_steps` or a flow:

- on Android: the power menu (Power off, Restart, Emergency) or its button in quick settings, a lock screen's emergency call, Settings' resets and its erase-all-data screen, and a restart or system update the system offers (Restart now, Update now)
- on iOS: the power-off screen but its Cancel, any part of Control Center, whose power button has no mark of its own, and Settings' Reset and Erase All Content and Settings
- on either: a third press of the power or side key in 5 seconds, which calls for help on many phones

No tool of appdyno restarts, resets or erases a device. It shuts down only a simulator or an emulator, by `manage_simulator` `shutdown`.

### Calls, languages and a press by words

- **Calls.** On a phone, a link that places a call is refused (`tel:`, `telprompt:`, `facetime:`, `facetime-audio:`), and so is any touch, key or text in a dialer, a call screen or FaceTime, and the Call button of a system alert. In the contacts and messages apps only what places a call is: a call or video button, and in contacts a row that is a number.
- **Languages.** These controls are known by their ids, and by their words in English and Turkish. In another language some have neither, as the resets in an iPhone's Settings, and a touch on them may go through.
- **A press by words.** `inspect_app` `ax_press` on an iPhone has no place on the screen to judge. It is refused where its words name such a control. Under `--allow-apps` or `--no-home` it is always refused.

## The flags that change this

| you start the server with                | what changes                                                                                  |
| ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| `--ask`                                  | a person is asked first: see below                                                            |
| `--allow-data-loss virtual`              | on a phone, what loses data is refused, and so is `debug_app` `evaluate`                      |
| `--allow-power all`                      | the four things above go ahead on a phone too                                                 |
| `--allow-urls`                           | a link that does not match is refused                                                         |
| [`--locked`](../../SECURITY.md#--locked) | what loses data, runs a project's scripts or acts on the power is refused, on a simulator too |
| `--http`                                 | what `--ask` would ask about is refused, unless its flag allows it                            |

These flags are given by a person, where the server is registered. No argument, step or file of a tool changes them, or stands for a yes.

## Be asked first

```sh
appdyno mcp --ask
```

`APPDYNO_ASK=1` does the same, for a command at a terminal too. In the Mac app, **Settings › General › Ask me before data is lost or a build runs** does it for every server an AI client starts on this Mac, one that already runs too. It is off until you turn it on, and it changes nothing for your own window, a command or `appdyno test`. A person is then asked before each of these:

| the call                                                                                          | why it asks                                                                          | the flag that allows it ahead  |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------ |
| uninstalling an app, clearing or replacing its data, revoking a permission, emptying the keychain | it loses data. [The whole list](tools.md#what-asks-the-person-first)                 | `--allow-data-loss`            |
| the device's own power, emergency and erase controls, on a simulator or an emulator too           | they act on the device itself                                                        | `--allow-power`                |
| a link that places a call, and any input in a dialer, the contacts or the messages app            | it costs money or reaches a person                                                   | `--allow-power`                |
| a language other than English or Turkish for the whole device or its Settings                     | the controls above could no longer be known by their words                           | `--allow-power`                |
| `inspect_app` `ax_press` on an iPhone                                                             | it presses by words alone, with no place on the screen                               | `--allow-power all`            |
| `debug_app` `evaluate`, and `break` with `when`, on an iPhone                                     | it runs code in the app, once for each debugger                                      | `--allow-data-loss all`        |
| the same on a simulator                                                                           | its app is a program of this Mac, and the code reads and changes files here          | `--allow-build`                |
| `manage_app` `build_and_run`, a flow's `prepare` step                                             | it runs a project's own scripts on this Mac                                          | `--allow-build`                |
| a link that installs an app or runs a shortcut                                                    | it acts by itself, with no screen to look at first                                   | `--allow-urls`                 |
| `capture_network` `send`, but GET, HEAD and OPTIONS                                               | a server may act on it twice                                                         | `--allow-urls`                 |
| `capture_network` `start` `via: proxy` on an iPhone                                               | all of the phone's traffic goes through this Mac, HTTPS too, until the capture stops | none: it asks for each capture |
| `set_device` `certificate`                                                                        | whoever holds its key can read what apps send                                        | none: it asks each time        |
| downloading a system by `manage_simulator`, and bundletool at a first install                     | it is large, runs on this Mac, or comes with Google's terms                          | none: it asks each time        |

### How the question is asked

The question comes up in your client's own window, by MCP elicitation. It names the device, the app and what is lost. The model cannot answer it.

A no, a closed prompt or 5 minutes with no answer do nothing. The call is then refused with `PERMISSION_REQUIRED`, and the hint has the flag that allows it ahead.

### Where the client cannot ask

If your client cannot ask, the Mac app does it: a sheet on the device's live window says which client asks for what, with Allow Once and Deny. If no window is open, one opens. After 2 minutes with no answer it is a no.

If the call ends before you have answered, make it again: it waits for the same question. A server run with `--silent` opens no window, and the call is refused unless one is open already.

### Where nobody can be asked

Over `--http` nobody is asked, with `--ask` or without it, as whoever holds the token would answer the question. Each call in the table is refused with `PERMISSION_REQUIRED`, unless its flag allows it ahead.

With `APPDYNO_ASK=1`, the same holds on a command line with no terminal and through the library's `connect`.

### Allowing ahead of time

Beside `--ask`, `--allow-data-loss` and `--allow-power` say where no question comes. They take `virtual` for simulators and emulators, or `all` for phones too:

```sh
appdyno mcp --ask --allow-data-loss virtual
```

A command asks on its terminal, and takes `--yes` for the answer.

### Links that ask

`open_link` opens a deep link with nothing asked, whatever app has its scheme, and with no app selected too: a web link, a link to Settings, your app's or another's. `sms:` and `mailto:` open a message that nobody has sent yet.

With `--ask`, a link that acts by itself asks: `itms-services:` installs an app, `shortcuts:` and `workflow:` run a shortcut, and `tel:` and `facetime:` place a call. The first three ask nothing where they are the selected app's own. Without `--ask` they open, but for a call on a phone, which is refused.

## The client's own question

A client may ask before it runs any tool, whatever the tool does. That question is the client's, not appdyno's: `appdyno install` [turns it off](../guides/clients.md#stop-the-client-asking-before-each-tool) where the client has a setting for it.
