# Drive a real Android phone from an AI agent with MCP

[Türkçe](android-phone.tr.md)

appdyno is an MCP server that lets an AI agent drive a real Android phone, on a cable or over Wi-Fi: it reads the screen as elements, taps, types and swipes, and measures the app on the phone itself. This page gets a phone ready.

## What you need

- A Mac with Node 22 or newer. Linux drives Android too, though a phone on USB was not tried there.
- `adb`, from Android Studio or Google's platform tools.
- A phone with Android 8.0 (API 26) or newer, and a cable that carries data.
- An MCP client, such as Claude Code or Cursor: [Connecting a client](clients.md) has each one.

## Set it up

1. Add appdyno to your MCP client, and restart the client:

   ```sh
   npx -y appdyno install
   ```

2. On the phone, turn on developer options: Settings, About phone, tap **Build number** seven times. On a Xiaomi it is **OS version**.
3. In Settings, Developer options, turn on **USB debugging**. On a Xiaomi turn on **Install via USB** and **USB debugging (Security settings)** too.
4. Connect the cable. Unlock the phone, and answer **Allow** on the question it asks.
5. Check: `appdyno devices` lists the phone as `device`. `unauthorized` means the question was not answered: look at the phone. An empty list usually means a charge-only cable.
6. Ask your agent:

   > Open my app, go through checkout, and tell me what breaks.

appdyno installs its own agent on the device the first time it is used. A Xiaomi asks on its screen before each new install, and appdyno answers that one question for an install it started: [Reaching a phone](../reference/tools.md#reaching-a-phone).

## Over Wi-Fi

Pair once, on the phone under Wireless debugging, Pair device with pairing code:

```sh
appdyno pair <address> <code>
```

## What differs on a phone

- **Push.** A debuggable build that includes Firebase Messaging takes a push as a real FCM message, with no Firebase project or key. Any other build takes `tapped` only, and the answer says what the rest need: [Push notifications](../reference/tools.md#push-notifications).
- **Conditions.** A slow network holds for a phone's downloads, on Android 13 and later. A fingerprint, an incoming call, an SMS and the sensors are an emulator's alone.
- **App data.** `transfer_files` downloads and replaces the data of a debuggable build.
- **What is refused.** Each is refused with the reason: [What each platform can do](../reference/tools.md#what-each-platform-can-do).

## Next

- [An Android emulator](android-emulator.md), for when no phone is at hand.
- [Measuring performance](performance.md), from a first number to a gate in CI.
- [Tools](../reference/tools.md), for every tool and its inputs.
