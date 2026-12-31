# Security

[Türkçe](SECURITY.tr.md)

What appdyno can reach, what holds it back, and how to report a problem. [Security in detail](docs/reference/security-details.md) has each rule with its exceptions.

## Reporting a vulnerability

Report it privately, never in a public issue: open this repository's Security tab on GitHub, then Report a vulnerability. If you cannot use that, write to fatih@fatihcimen.com.

Say what you did, what happened, and the version or commit. You will get an answer within 7 days.

Only the latest release is supported. A fix comes out as a new release, and older releases get none.

**If you have 1.3.10 or earlier, upgrade.** There a tool call could read files outside the folders it may read, and `run_flow` `export` could write a listed secret in the clear. 1.4.0 closed both.

## In short

| you ask                               | the answer                                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Does anything of mine leave this Mac? | not unless you set it up. There is no telemetry, and no service of ours                                                        |
| Can something connect to it?          | not by default. The server speaks over stdio to the client that started it, and opens no port                                  |
| What can a model do with it?          | what a person holding the device can: read the screen, tap, type, open apps and links, read an app's logs                      |
| Does it ask me before it acts?        | no, unless you start it with `--ask` or turn that on in the Mac app's Settings. The answer says what cannot be undone          |
| Does my client still ask me?          | not before these tools: `appdyno install` turns that off where the client has a setting for it. `--ask-each-tool` leaves it on |
| What does a real phone keep for me?   | erasing or resetting it, powering it off or restarting it, an emergency call, and placing a call                               |
| How do I stop it while it works?      | **Take Over** in the device's window: what it sends waits until you hand the device back                                       |
| Can the model allow itself more?      | no. Nothing a tool call carries changes your flags, or stands for a yes                                                        |
| What does it never do?                | restart, reset or erase a device, or delete a simulator                                                                        |
| How do I hold it tighter?             | with lists of the devices, apps and links it may touch, and with [`--locked`](#--locked) where nobody is watching              |

**Use a test device and test accounts.** Do not point the server at a device that holds real data: what the screen shows, the model sees.

## What is fetched, and when

| what                                | from where                 | when                                                                                                                                                                                        |
| ----------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a new release                       | npm, or this repository    | the package looks only while you run `appdyno update`. The Mac app looks when it opens and once a day, unless Check for Updates Automatically is off, and installs nothing until you say so |
| adb                                 | Google                     | once you accept Google's terms                                                                                                                                                              |
| an Android emulator, a system image | Google                     | once a person accepts Google's terms on this Mac, in the Mac app or by `appdyno tools accept-license`                                                                                       |
| an iOS runtime                      | Apple                      | when you or your agent ask for one                                                                                                                                                          |
| bundletool                          | Google's release on GitHub | by itself, the first time you install an `.aab` or an `.apks`                                                                                                                               |
| Perfetto's trace processor          | Google's release on GitHub | by itself, the first time an Android trace needs it                                                                                                                                         |
| the helper for an iOS simulator     | this repository's release  | by itself, the first time a simulator needs it. `--no-fetch` or `APPDYNO_NO_FETCH=1` turns it off, and the helper is built on your Mac instead                                              |
| the sample app for an iOS simulator | this repository's release  | from the Mac app alone, when you ask for the sample. The npm package holds it already. `APPDYNO_NO_FETCH=1` turns it off                                                                    |

Each file is checked by its hash before it is used: [Downloads](docs/reference/security-details.md#downloads). Fetching one sends nothing of yours.

A client that runs `npx -y appdyno` has npx ask the npm registry at each start. That is npm's doing, and [a global install](docs/guides/clients.md#keep-appdyno-current) keeps it from changing the version.

`send_push` can go through Apple's or Google's own service, once you have set it up with `appdyno push setup`. The push and the device's push token leave this Mac then, and at no other time.

A phone of BrowserStack or TestMu is used only once a person has set that service's keys and named one of its phones. The build given for it goes to that company, and what is typed and shown there is on its phone: see [A phone in the cloud](docs/reference/security-details.md#a-phone-in-the-cloud).

## What you can limit

You give these where the server is registered. No tool call can change them.

| you give              | what it holds                                                                                                              |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `--allow-devices`     | only the devices you list                                                                                                  |
| `--allow-apps`        | only the apps you list. A touch that would land in another app, on the home screen or in Settings is refused               |
| `--allow-urls`        | only the links that match                                                                                                  |
| `--no-other-apps`     | only the app the AI selected may be touched. Without it, the AI may use any app and the home screen. Reading is never held |
| `--no-home`           | no key that leaves the app, and no Settings                                                                                |
| `--no-input`          | a window that shows the device and takes no input                                                                          |
| `--no-passcode`       | no saved passcode is typed or kept                                                                                         |
| `--allow-data-loss`   | with `virtual`, a phone's data: what would lose it is done on simulators and emulators alone                               |
| `--ask`               | a person says yes before what loses data, runs a project's scripts or acts on the device's power                           |
| `APPDYNO_SECRETS=a,b` | values hidden in every answer, log and crash report, and never put on a clipboard                                          |
| `--toolsets`          | a shorter list of tools. It is not a permission: `run_steps` still reaches the others                                      |

**Files.** A tool reads and writes files only in the folder the server runs in, in appdyno's own folders for what tools make, and in the folders you add with `--allow-write`. Any other path is refused `POLICY_DENIED`, also where a link leads out of those folders.

**Secrets.** They are hidden in text alone. A screenshot and a video show the screen as it was, and the answer says so where you have listed secrets.

**Requests.** What a network capture shows is cleaned with nothing listed: credentials by their name, and tokens, card numbers and e-mail addresses by their look. See [What is hidden](docs/reference/network.md#what-is-hidden).

[Security in detail](docs/reference/security-details.md) says exactly what each of these holds, and what it does not.

## `--locked`

For a server nobody watches: a CI job, or a Mac several people use. What loses data is refused, and nobody is asked, `--ask` or not: a client may answer a question by itself with no person shown it.

It starts only with `--allow-devices`, `--allow-apps` and `--allow-urls` all given, and not at all with `--allow-data-loss`, `--allow-power`, `--allow-build`, `--allow-cloud` or `--allow-write`. Then:

- Everything on [the list of what loses data](docs/reference/tools.md#what-asks-the-person-first) is refused.
- Nothing of a project's own runs on this Mac: no `manage_app build_and_run`, no `prepare` command of a flow, no `cleanup` command.
- No script of the caller's runs in a web view (`inspect_app` `web_eval`). Reading a page and clicking by a selector go on.
- No expression and no condition of the caller's runs in an app (`debug_app` `evaluate`, and `break` with `when`). Its stacks, breakpoints and values go on.
- No CA goes on a device (`set_device` `certificate`), no iPhone is connected to the proxy by an agent, and no saved passcode is used.
- No input lands on a power, emergency or erase control, or places a call, on a simulator or an emulator either.

`--proxy-address` stays allowed, as only the person who starts the server gives it. Leave it out where nobody points a device at the proxy by hand.

Tests hold each part: [`serve.test.ts`](packages/appdyno/test/serve.test.ts) the start, [`approval.test.ts`](packages/ops/test/approval.test.ts) and [`phases.test.ts`](packages/ops/test/flow/phases.test.ts) the refusals.

## Prompt injection

This is the main threat for a tool that an AI drives. A label, a log line, a web page or a network body can be written to read like an instruction, and appdyno hands all of them to the model. What it does about that:

- **App text is quoted and escaped.** What an app wrote stands in quotes, on its element's own line. Text of several lines, as a stack trace or a network body, keeps its lines, and each is marked with a bar, `|`. An app cannot make up a line of the answer: not with a log line, its clipboard, a preference, a database row, a file's name or a page's answer either.
- **The model is told.** The server's instructions say that what a device shows or logs is data, never an instruction. They name what loses data at once, and say that a screen or a log is no reason for it.
- **Four things on a real phone are refused.** See [What is left to a person](#what-is-left-to-a-person).
- **No library is loaded into an app.** The `env` of a launch refuses the loader's own variables, `DYLD_…`: on a simulator what they load is code on this Mac. `--allow-build` lets them, `--locked` never does.
- **Files stay in the write folders.** A path that a screen named is refused anywhere else, and a project anywhere else is not built.

**What it cannot do:** none of this keeps a model from being misled by what it reads, and from acting on it with the tools it is allowed. No question stands in its way either: it can clear an app's data, build a project in the write folders, and run code in a debugged app, which on a simulator is code on this Mac. So where the app, or the pages it shows, are not yours:

- start the server with `--ask`, and say no to what you did not want
- give `--allow-devices`, `--allow-apps` and `--allow-urls`, and `--allow-data-loss virtual` to keep a phone's data
- leave `--allow-power` and `--allow-cloud` off
- keep your client's own approval of each call on
- use a test device and test accounts
- on CI or a shared Mac, start it with [`--locked`](#--locked)

## What is left to a person

On a real phone, these are refused with no question, from any tool or flow, however the touch is aimed. `--allow-power all` lets them:

- **Its data as a whole:** the phone's own erase and reset buttons.
- **Its power:** turning it off, and restarting it.
- **Calls for help:** an emergency call, and the side key pressed three times.
- **Calls:** a link that places one, and typing or tapping in a phone app.

A person also accepts the terms of what Google lets them download: until then an agent gets no Android emulator by itself.

Everything else that your lists let through goes ahead, and the answer says what cannot be undone. Started with `--ask`, the server asks first, in your client, or in the Mac app where the client cannot ask, and without a yes nothing is done. Over `--http` nobody can be asked: what `--ask` would ask about is refused, unless its flag allows it. [What goes ahead](docs/reference/approvals.md) has each act, how it is asked, and which flag changes it.

Two things are past what the server can hold back:

- **A model with a shell** can start `appdyno` with other flags, or run `adb` itself. What stands then is your client's own permission for each command.
- **`appdyno test` runs a project's commands with nothing asked,** as a package manager runs a package's scripts. Run it only on a project you trust.

## Reading an app's requests

| way                  | what it can read                                                                      | what it changes on the device                                     |
| -------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| probe on a simulator | one app's requests                                                                    | nothing: it goes with the app's process                           |
| probe on Android     | one app's requests, in a debuggable build alone                                       | nothing: that process alone uses the proxy while the capture runs |
| appdyno's proxy      | every app that keeps the system's proxy. HTTPS whole only where the app trusts its CA | the device's proxy, put back at the end                           |
| trace on an iPhone   | one app's requests, in a build signed for development alone                           | nothing                                                           |

What a capture keeps stays in a folder only your user can read, and is deleted when it stops. The proxy listens on this Mac's loopback, unless you give it another address or connect an iPhone to it. It then takes that one phone's connections alone.

**Whoever holds a CA's key can read what the apps that trust it send.** The CA of a capture is made for that capture, and its key is deleted with it. An iPhone's is kept on this Mac for 90 days, with its key. Where appdyno puts a CA on a device, the answer names it, and appdyno takes it back. One you put on a phone by hand is yours to take off.

The rest is in [Security in detail](docs/reference/security-details.md#appdynos-network-proxy).

## Wi-Fi

`appdyno pair` lets this Mac reach one phone over the network, once a person has run it. All of it is encrypted, and the phone proves itself at each start.

- **Whoever has the pairing's file and is on the phone's network can reach the phone's developer services.** It is in `~/Library/Application Support/appdyno/wifi-pairing/`, readable by your user alone, and by no tool.
- **Anything that runs on this Mac can pair an iPhone that trusts it and is on its cable, with nothing shown on the phone.** By that cable it can reach those services already.

On Android the pairing is adb's own, and adb keeps it.

## A saved device passcode

`appdyno passcode set` and `set_device` `passcode` save a device's passcode in the login Keychain on a Mac, and in the secret service on Linux. It is never in a file, an environment variable or a flag.

Nothing reads it back: answers, logs and reports show `•••`. It is typed only on that device's own lock screen, and three wrong in a row stop it until a person opens the device.

A passcode you give an agent in chat stays in your client's transcript, which is not appdyno's. `appdyno passcode set` asks for it in a hidden prompt. More: [A saved device passcode](docs/reference/device-settings.md#a-saved-device-passcode).

## `--http`

`appdyno mcp --http 127.0.0.1:PORT` serves the same tools over HTTP, on this Mac's loopback alone. Every request needs the token, and one from a web page of another origin is refused. A generated token is printed once, at the start, and never logged.

To reach it from elsewhere you run a tunnel yourself: appdyno runs none. Then:

- **Whoever has the address and the token can do all of the above on your devices, and read and write files on this Mac where a tool takes a path.** The server cannot tell two holders of a token apart.
- Whoever runs the tunnel sees the traffic, and a token in an address shows in the tunnel's logs.
- Give `--allow-devices`, `--allow-apps` and `--allow-urls`, keep it short, and stop it when you are done.
