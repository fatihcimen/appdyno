# What asks the person first, and how to allow it ahead of time

[Türkçe](approvals.tr.md)

Which calls wait for a person's yes, how the question reaches them, and which flags answer it in advance.

## What asks

| the call                                                                                          | why it asks                                                                          | the flag that allows it ahead  |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------ |
| uninstalling an app, clearing or replacing its data, revoking a permission, emptying the keychain | it loses data. [The whole list](tools.md#what-asks-the-person-first)                 | `--allow-data-loss`            |
| the device's own power, emergency and erase controls                                              | they act on the device itself                                                        | `--allow-power`                |
| placing a call, and typing in a phone app                                                         | it costs money or reaches a person                                                   | `--allow-power`                |
| a language other than English or Turkish for the whole device                                     | the controls above could no longer be known by their words                           | `--allow-power`                |
| `inspect_app` `ax_press` on an iPhone                                                             | it presses by words alone, with no place on the screen                               | `--allow-power all`            |
| `debug_app` `evaluate`, and `break` with `when`, on an iPhone                                     | it runs code in the app, once for each debugger                                      | `--allow-data-loss all`        |
| the same on a simulator                                                                           | its app is a program of this Mac, and the code reads and changes files here          | `--allow-build`                |
| `manage_app` `build_and_run`, a flow's `prepare` step                                             | it runs a project's own scripts on this Mac                                          | `--allow-build`                |
| a link that installs an app or runs a shortcut                                                    | it acts by itself, with no screen to look at first                                   | `--allow-urls`                 |
| `capture_network` `send`, but GET, HEAD and OPTIONS                                               | a server may act on it twice                                                         | `--allow-urls`                 |
| `capture_network` `start` `via: proxy` on an iPhone                                               | all of the phone's traffic goes through this Mac, HTTPS too, until the capture stops | none: it asks for each capture |
| `set_device` `certificate`                                                                        | whoever holds its key can read what apps send                                        | none: it asks each time        |

These flags are given by a person, where the server is registered. No argument, step or file of a tool stands for a yes.

A phone of [BrowserStack or TestMu](../guides/cloud-phones.md) costs money by the minute. No question is asked for it: a server started without `--allow-cloud` refuses it.

## The device's own controls

Any input that lands on one of these asks, from any tool, `run_steps` or a flow:

- on Android: the power menu (Power off, Restart, Emergency) or its button in quick settings, a lock screen's emergency call, Settings' resets and its erase-all-data screen, and a restart or system update the system offers (Restart now, Update now)
- on iOS: the power-off screen but its Cancel, any part of Control Center, whose power button has no mark of its own, and Settings' Reset and Erase All Content and Settings
- on either: a third press of the power or side key in 5 seconds, which calls for help on many phones

appdyno never restarts, resets or erases a device. It shuts down only a simulator or an emulator, by `manage_simulator` `shutdown`.

## Calls, languages and a press by words

A link that places a call asks (`tel:`, `telprompt:`, `facetime:`, `facetime-audio:`), and so does a touch or a key in a dialer, a call screen, the contacts or the messages app. appdyno places no call by itself.

Under `--allow-apps` or `--no-home`, `inspect_app` `ax_press` is refused rather than asked.

## How the question is asked

The question comes up in your client's own window, by MCP elicitation. It names the device, the app and what is lost. The model cannot answer it.

A no, a closed prompt or 5 minutes with no answer do nothing. The call is then refused with `PERMISSION_REQUIRED`, and the hint has the flag that allows it ahead.

## Where the client cannot ask

If your client cannot ask, the Mac app does it: a sheet on the device's live window says which client asks for what, with Allow Once and Deny. If no window is open, one opens. After 2 minutes with no answer it is a no.

If the call ends before you have answered, make it again: it waits for the same question. A server run with `--silent` opens no window, and the call is refused unless one is open already.

## Where nobody can be asked

Over `--http`, on a command line with no terminal and through the library's `connect`, there is nobody to ask. Each such call is refused with `PERMISSION_REQUIRED`, unless a flag allows it ahead.

## Allowing ahead of time

`--allow-data-loss` and `--allow-power` take `virtual` for simulators and emulators, or `all` for phones too:

```sh
appdyno mcp --allow-data-loss virtual
```

A command asks on its terminal, and takes `--yes` for the answer.

## Links that ask

`open_link` opens a deep link with nothing asked, whatever app has its scheme, and with no app selected too: a web link, a link to Settings, your app's or another's. `sms:` and `mailto:` open a message that nobody has sent yet.

What asks is a link that acts by itself: `itms-services:` installs an app, `shortcuts:` and `workflow:` run a shortcut, and `tel:` and `facetime:` place a call. The first three ask nothing where they are the selected app's own.

## The client's own question

A client may ask before it runs any tool, whatever the tool does. That question is the client's, not appdyno's: `appdyno install --always-allow` [turns it off](../guides/clients.md#stop-the-client-asking-before-each-tool) where the client has a setting for it.
