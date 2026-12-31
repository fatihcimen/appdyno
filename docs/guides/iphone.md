# Drive a real iPhone from an AI agent with MCP

[Türkçe](iphone.tr.md)

Let an AI agent read, tap and measure an app on a real iPhone, on a cable. This page gets the phone ready, signing included.

## What you need

- A Mac with Node 22 or newer, and Xcode.
- An iPhone with iOS 17 or newer, and its cable.
- An MCP client: [Connecting a client](clients.md) has each one.

## Set it up

1. Add appdyno to your MCP client, and restart the client:

   ```sh
   npx -y appdyno install
   ```

2. Connect the phone by cable, unlock it, and answer **Trust** on the question it asks.
3. On the phone: Settings, Privacy & Security, **Developer Mode**, on. The phone restarts and asks you to confirm. The switch appears after the phone has been connected to Xcode once.

4. Ask your agent to read the screen.

On iOS 27 and later that is all, with nothing installed on the phone. appdyno reads the screen from its picture and touches it through the phone's own input services. A read takes about 1.5 s this way, and measuring is refused: for both, add [the runner](#the-runner).

## The runner

The runner is appdyno's own small app on the phone. With it a read takes about 0.1 s, and measuring works. iOS 26 and earlier always need it. A phone only runs code signed for that phone:

1. In Xcode: Settings, Accounts, +, and sign in with your Apple ID. Xcode keeps its password; appdyno never sees it.
2. `appdyno ios build`. It builds the runner, signs it for each iPhone on a cable with the team Xcode holds, and says which. With more than one team it asks you to [choose](#signing-by-a-team).
3. Ask your client to read the screen. The first time, keep the phone unlocked. If it says the developer is not trusted: on the phone, Settings, General, VPN & Device Management, the developer, Trust.
4. Check: `appdyno doctor` lists the phone with no warning.

### What signing means

appdyno puts a small test app on the phone, the runner. iOS runs it only with two things, both from Apple:

- an identity: your development certificate, with its private key in the login keychain
- a provisioning profile: a file that names the identity, this phone, and the app id

appdyno finds a profile that is installed, or one Xcode made for it before. Where none fits, it asks Xcode to make one, as Xcode does when you build an app for the phone. An identity that is revoked or expired is passed over, as is an expired profile, and the answer names each one it passed over.

`appdyno doctor` only reads: it says what the first session would make, and makes nothing.

### Signing by a team

With one team in Xcode's accounts, appdyno uses it, says so once, and keeps it. With several it never guesses: the answer lists their ids, and you choose:

```sh
appdyno ios team             # the kept team, and the teams Xcode holds, by their ids
appdyno ios team ABCDE12345  # sign with this one from now on
appdyno ios team --forget
```

A team can also come from `APPDYNO_IOS_TEAM`, or from a program (`signing: { team }`), which goes first. A client does not see your shell's variables, so put the variable in its entry's `env`.

Xcode makes the profile and registers the phone with the team. A free Personal Team's profile lasts 7 days, a paid team's a year. When a session opens the phone with less than a day left, appdyno asks Xcode for a new one and signs the runner again. If Xcode gives none, it goes on with the one that still signs, and says why.

- "The developer is not trusted": the first run of a free team's runner. On the phone: Settings, General, VPN & Device Management, the developer, Trust.
- Xcode's own limits, such as a free team's 10 new app ids in 7 days, are quoted in the answer, with what each one means.

Signing with a paid team, and its renewal, was run on an iPhone on iOS 27.2. A free Apple ID has not been tried yet, nor a profile really near its end.

### With a paid Apple Developer account, a wildcard profile

The way that needs no account in Xcode.

1. Xcode, Settings, Accounts, your team, Manage Certificates, +, **Apple Development**.
2. At [developer.apple.com](https://developer.apple.com/account/resources/devices/list), under Devices, add the phone's id.
3. Under Identifiers, add an App ID, type **Wildcard**, `*`.
4. Under Profiles, add **iOS App Development**, choose the wildcard id, your certificate and the phone. Download it and double-click it.
5. Check: `appdyno doctor`.

If profiles of more than one team fit the phone, none is taken until you name its team with `appdyno ios team`.

### Naming a profile yourself

For a build machine, or a Mac with several:

```sh
export APPDYNO_IOS_PROFILE=/path/to/runner.mobileprovision
export APPDYNO_IOS_KEYCHAIN=/path/to/build.keychain-db
export APPDYNO_IOS_KEYCHAIN_PASSWORD=...
```

A profile named this way is used as it is and never made again: with less than an hour left it signs nothing, and the answer says so.

## What differs on a phone

- **"Automation Running".** iOS shows these words on the screen while the runner drives the phone. They are Apple's own, no app can turn them off, and they go when the session ends. Holding both volume buttons, as they say, stops the runner.
- **Push.** Until APNs is set up, a real iPhone takes no push, and the answer says so. A person sets it up with `appdyno push setup apns`: [Push notifications](../reference/push-and-links.md#push-notifications).
- **Settings.** The runner sets Web Inspector, Auto-Lock, AssistiveTouch and the phone's language in the Settings app as a person does, and puts each back.
- **A locked phone.** A saved passcode opens a locked device. It is saved write-only and typed on the device's own lock screen, and nothing reads it back.
- **What is left to you.** Erasing the phone, powering it off or restarting it, an emergency call and placing a call are refused, with no question: [What a real phone refuses](../reference/approvals.md#what-a-real-phone-refuses).
- **What is refused.** Native views, biometrics, airplane mode and the keychain are refused with the reason: [What each platform can do](../reference/tools.md#what-each-platform-can-do).
- **The live picture.** An iPhone's live picture is experimental, and rests on undocumented Apple services that may change.

## Next

- [An iOS simulator](ios-simulator.md), which needs no account and no signing.
- [Measuring performance](performance.md), from a first number to a gate in CI.
- [Tools](../reference/tools.md), for every tool and its inputs.
