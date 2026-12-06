# Drive an Android emulator from an AI agent with MCP

[Türkçe](android-emulator.tr.md)

appdyno is an MCP server that lets an AI agent drive an Android emulator: it reads the screen as elements, taps, types and swipes, and measures the app. This page sets it up from nothing.

## What you need

- A Mac or Linux, with Node 22 or newer.
- `adb`, from Android Studio or Google's platform tools, and an emulator of Android 8.0 (API 26) or newer.
- An MCP client, such as Claude Code or Cursor: [Connecting a client](clients.md) has each one.

## Set it up

1. Add appdyno to your MCP client, and restart the client:

   ```sh
   npx -y appdyno install
   ```

2. Create a virtual device in Android Studio's Device Manager and start it. `appdyno devices` lists it as `emulator-5554`.
3. Ask your agent:

   > Open my app, go through checkout, and tell me what breaks.

With no `adb` on the machine, `appdyno tools install adb --accept-license` fetches Google's platform-tools, and says you accept Google's terms. On a Mac with Apple silicon and no Android SDK, ask your agent to create an emulator: appdyno asks you first, then downloads Google's emulator and an Android 16 image, 2.3 GB, checked by their sha256, with no Java and no Android Studio. [Starting a simulator or emulator](../reference/tools.md#starting-a-simulator-or-emulator) has the rest.

appdyno installs its own agent on the device the first time it is used.

## Check it

```sh
appdyno doctor       # what is here, what is missing, and how to fix it
appdyno devices      # what is connected
appdyno read-screen  # what is on the screen
```

## What an agent can do on an emulator

- **See and act.** `read_screen` reads the screen as elements, and `tap_screen`, `type_text` and `swipe_screen` act on one by text, id or ref. Every action answers with the screen once it has settled.
- **Native views.** `read_screen` `views` gives the view tree from the system's dump, headed by the framework that draws it.
- **Push and links.** `send_push` always goes to the app itself: a debuggable build that includes Firebase Messaging takes a push as a real FCM message, with no Firebase project or key. `open_link` opens a deep link or an App Link.
- **Conditions.** `set_device` sets dark mode, text size, language, airplane mode and a slow network, and puts each back when the session ends. An emulator also takes a fingerprint, an incoming call, an SMS and a battery level.
- **Network.** `capture_network` lists the app's requests, and mocks, holds or fails one.
- **Performance.** `measure_performance` reads launch time, frames, memory and CPU. An emulator's numbers are this Mac's: they compare one run with the next, and do not say how fast a phone is.
- **Flows.** `run_flow` saves what the agent did and runs it again with no model: [Flows](flows.md).

## On Linux

The MCP server, the command line and the library drive Android from Linux. An emulator there needs KVM: [On Linux](../../README.md#on-linux) has each step.

## Next

- [A real Android phone](android-phone.md), for what only a phone shows.
- [Measuring performance](performance.md), from a first number to a gate in CI.
- [Tools](../reference/tools.md), for every tool and its inputs.
