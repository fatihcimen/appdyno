# Drive a real Android phone from an AI agent with MCP

[Türkçe](android-phone.tr.md)

Let an AI agent read, tap and measure an app on a real Android phone, on a cable or over Wi-Fi. This page gets the phone ready.

## What you need

- A Mac with Node 22 or newer. Linux drives Android too, though a phone on USB was not tried there.
- `adb`, from Android Studio or Google's platform tools.
- A phone with Android 8.0 (API 26) or newer, and a cable that carries data.
- An MCP client: [Connecting a client](clients.md) has each one.

## Set it up

1. Add appdyno to your MCP client, and restart the client:

   ```sh
   npx -y appdyno install
   ```

2. On the phone, turn on developer options: Settings, About phone, tap **Build number** seven times. On a Xiaomi it is **OS version**.
3. In Settings, Developer options, turn on **USB debugging**. On a Xiaomi turn on **Install via USB** and **USB debugging (Security settings)** too.
4. Connect the cable. Unlock the phone, and answer **Allow** on the question it asks.
5. Check: `appdyno devices` lists the phone as `device`. `unauthorized` means the question was not answered: look at the phone. `debugging-off` means the Mac sees the phone on its USB and adb does not: step 3 is still to do. A phone that is not in the list at all usually means a charge-only cable.
6. Ask your agent:

   > Open my app, go through checkout, and tell me what breaks.

appdyno installs its own agent on the device the first time it is used.

## Over Wi-Fi

Pair once. On the phone open Wireless debugging, then Pair device with pairing code, and type what it shows:

```sh
appdyno pair <address> <code>
```

From adb 37 and Android 17 a paired phone joins by itself on a network it trusts. On older ones, `appdyno doctor` lists each paired phone that is near and not connected, with the `adb connect` that joins it.

## Questions the phone asks at an install

| phone                                            | what happens                                                                                                                                                |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Xiaomi, Redmi, POCO                              | it asks before each new install and says no by itself after 10 s. appdyno taps yes, only for an install it started; `--no-install-consent` leaves it to you |
| the same, with **Install via USB** off           | it refuses at once, `PERMISSION_REQUIRED`. Turn the switch on; HyperOS can ask for a Mi account first                                                       |
| Samsung                                          | it asks nothing of its own                                                                                                                                  |
| any, Play Protect asks to send the app to Google | appdyno answers no: a private build is not sent                                                                                                             |
| any, a Play Protect warning                      | appdyno leaves it to you and quotes it, unless the server runs with `--accept-install-warnings`                                                             |

## What differs on a phone

- **Push.** A debuggable build that includes Firebase Messaging takes a push as a real FCM message, with no Firebase project or key. Any other build takes `tapped` only, and the answer says what the rest need: [Push notifications](../reference/push-and-links.md#push-notifications).
- **Conditions.** A slow network holds for a phone's downloads, on Android 13 and later. A fingerprint, an incoming call, an SMS and the sensors are an emulator's alone.
- **App data.** `transfer_files` downloads and replaces the data of a debuggable build.
- **What is left to you.** Erasing the phone, powering it off or restarting it, an emergency call and placing a call are refused, with no question: [What a real phone refuses](../reference/approvals.md#what-a-real-phone-refuses).
- **What is refused.** Each is refused with the reason: [What each platform can do](../reference/tools.md#what-each-platform-can-do).

## Next

- [An Android emulator](android-emulator.md), for when no phone is at hand.
- [Measuring performance](performance.md), from a first number to a gate in CI.
- [Tools](../reference/tools.md), for every tool and its inputs.
