# Drive a real iPhone from an AI agent with MCP

[Türkçe](iphone.tr.md)

appdyno is an MCP server that lets an AI agent drive a real iPhone on a cable: it reads the screen, taps, types and swipes, and measures the app on the phone itself. This page gets a phone ready.

## What you need

- A Mac with Node 22 or newer, and Xcode.
- An iPhone with iOS 17 or newer, and its cable.
- An MCP client, such as Claude Code or Cursor: [Connecting a client](clients.md) has each one.

## Set it up

1. Add appdyno to your MCP client, and restart the client:

   ```sh
   npx -y appdyno install
   ```

2. Connect the phone by cable, unlock it, and answer **Trust** on the question it asks.
3. On the phone: Settings, Privacy & Security, **Developer Mode**, on. The phone restarts and asks you to confirm. The switch appears after the phone has been connected to Xcode once.

On iOS 27 and later that is all. With no runner signed for it, the phone is driven with nothing installed on it: its screen is read from its picture and touched by its own input services, and the first answer says so. A read takes about 1.5 s where the runner takes 0.1 s, and measuring needs the runner.

## The runner

For the runner, and on iOS 26 and earlier, a phone only runs code signed for that phone:

1. In Xcode: Settings, Accounts, +, and sign in with your Apple ID. Xcode keeps its password; appdyno never sees it.
2. `appdyno ios build`. It builds the runner and signs it for each iPhone on a cable, with the team Xcode holds, and says which.
3. Ask your client to read the screen. The first time, keep the phone unlocked. If it says the developer is not trusted: on the phone, Settings, General, VPN & Device Management, the developer, **Trust**.
4. Check: `appdyno doctor` lists the phone with no warning.

[An iPhone or a simulator](clients.md#an-iphone-or-a-simulator) takes signing step by step, a team and a profile included.

## What differs on a phone

- **Push.** Until APNs is set up, a real iPhone takes no push, and the answer says so. A person sets it up with `appdyno push setup apns`: [Push notifications](../reference/tools.md#push-notifications).
- **Settings.** The runner sets Web Inspector, Auto-Lock, AssistiveTouch and the phone's language in the Settings app as a person does, and puts each back.
- **A locked phone.** A saved passcode opens a locked device. It is saved write-only and typed on the device's own lock screen, and nothing reads it back.
- **What is refused.** Native views, biometrics, airplane mode and the keychain are refused with the reason: [What each platform can do](../reference/tools.md#what-each-platform-can-do).
- **The live picture.** An iPhone's live picture is experimental, and rests on undocumented Apple services that may change.

## Next

- [An iOS simulator](ios-simulator.md), which needs no account and no signing.
- [Measuring performance](performance.md), from a first number to a gate in CI.
- [Tools](../reference/tools.md), for every tool and its inputs.
