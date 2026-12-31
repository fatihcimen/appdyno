# Upgrading from 1.7 to 1.8: appdyno no longer asks first

[Türkçe](upgrade-1.8.tr.md)

From 1.8.0 appdyno does what your agent asks without asking you first. This page says what that changes, and how to have the questions back.

**appdyno no longer asks before it acts.** Until 1.7 it asked you before it cleared an app's data, built a project, connected an iPhone to the proxy or sent a request again. From 1.8.0 it does what your agent asked, and the answer says what was lost or changed.

- **To have the questions back,** turn on **Ask me before data is lost or a build runs** in the Mac app's **Settings › General**, for every server on that Mac. Or start one server with `--ask`, or set `APPDYNO_ASK=1`.
- **On a real phone four things are still left to you,** and refused with no question: erasing or resetting it, powering it off or restarting it, an emergency call, and placing a call. `--allow-power all` lets them.
- **Your flags mean what they meant.** With `--allow-data-loss virtual`, a phone's data is still not touched.
- **On CI,** what was refused because nobody could be asked is now done. Start the server with `--locked`, or with `--allow-data-loss virtual`.
- **Over `--http` nothing changes.** What a flag does not allow is refused.
- **`appdyno install` now ends your client's own prompt too,** the one before each tool, where the client has [a setting for it](clients.md#stop-the-client-asking-before-each-tool). Run it once more for a client you added before. `--ask-each-tool` keeps the prompt, or brings it back.

Use a test phone and test accounts. An agent can be misled by what an app or a page shows, and no question now stands in its way.

## What is done now, where 1.7 asked

- Uninstalling an app, clearing or replacing its data, taking a permission back, removing a preference and emptying the keychain.
- `manage_app` `build_and_run`, and a flow's `prepare` step. Both run the project's own scripts on this Mac.
- `debug_app` `evaluate`, and `break` with `when`. On a simulator that code runs on this Mac.
- `capture_network` `send` by any method, and `start` with `via: proxy` on an iPhone.
- `set_device` `certificate`, and a language other than English or Turkish for the whole device.
- A link that installs an app or runs a shortcut.
- The download of an iOS runtime, and of bundletool at the first `.aab` or `.apks`.
- Any touch in a phone's contacts and messages apps, but on a button that calls.
- The power controls of a simulator and an emulator, and calls there.

## What is refused now, where 1.7 asked

- **On a phone,** the four things above. Their code is `POLICY_DENIED`.
- **What loses a phone's data,** where the server was started with `--allow-data-loss virtual`.
- **The download of an Android emulator or system image,** until you accept Google's terms on this Mac. Once is enough: in the Mac app, by [**New Emulator**](../reference/mirror.md#new-simulator-new-emulator), or by `appdyno tools accept-license`. Terms accepted in Android Studio count.
- **Building from a folder an app's data was copied into,** and trusting a certificate from there. An app on the device wrote what is in it.
- **The power controls under `--locked`,** on a simulator and an emulator too.
- **A library that a launch's `env` names,** by `DYLD_INSERT_LIBRARIES` or its like. 1.7 loaded it with no question, and on a simulator it runs on this Mac. `--allow-build` lets it.

[What goes ahead](../reference/approvals.md) has each act, and the flags that change it.

## At a terminal and from code

- In 1.7 a command asked at its terminal. Now it does at once what it says. With `APPDYNO_ASK=1` it asks again, and `--yes` answers.
- `--yes` and `--allow-build` may stay where they are. They count only where a question would come, and `--allow-build` over `--http` too.
- In 1.7 the library's [`connect`](../reference/library.md#what-it-may-do) refused what loses data, and a build or an expression without `allowBuild`. Now it does them. A program that must not runs with `APPDYNO_ASK=1` in its environment, and each is refused again.

## What stays the same

- The tools' names, their commands and their arguments.
- `.flow` files, and `appdyno test`, which asked nothing before either.
- `--allow-devices`, `--allow-apps`, `--allow-urls`, `--no-other-apps` and the folders a tool may write in.
- `ask_person`, by which an agent asks for your hands.
- The Mac app's question before it removes an app from a real phone, or the pool's devices.
