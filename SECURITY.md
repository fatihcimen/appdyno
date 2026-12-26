# Security

[Türkçe](SECURITY.tr.md)

What appdyno can reach, what holds it back, and how to report a problem. [Security in detail](docs/reference/security-details.md) has each rule with its exceptions.

## Reporting a vulnerability

Report it privately, never in a public issue: open this repository's Security tab on GitHub, then Report a vulnerability. If you cannot use that, write to fatih@fatihcimen.com.

Say what you did, what happened, and the version or commit. You will get an answer within 7 days.

Only the latest release is supported. A fix comes out as a new release, and older releases get none.

**If you have 1.3.10 or earlier, upgrade.** There a tool call could read files outside the folders it may read, and `run_flow` `export` could write a listed secret in the clear. 1.4.0 closed both.

## In short

- A release: the package asks the npm registry only while you run `appdyno update`. The Mac app asks this repository's releases when it opens and once a day, unless Check for Updates Automatically is off, and installs nothing until you say so. The MCP server never does.
- adb, from Google, only when you accept Google's terms: in the app's menu bar, or with `appdyno tools install adb --accept-license`.
- An Android emulator and a system image, from Google, only when a person says yes to Google's terms, as `manage_simulator` `create` with `name: android` or the hub's New Emulator… asks on a Mac with Apple silicon that has no emulator or no image. Each zip comes from `dl.google.com` and is checked before it is unpacked, into appdyno's own tools folder: the emulator and the image the package names by the sha256 it pins and the sha1 Google's repository lists, and an image chosen from Google's list by the sha1 that list gives, read over HTTPS at the time, whose name must be plain folder names.
- Google's bundletool, pinned to 1.18.3, which turns an Android App Bundle into the APKs a device takes. The first time `manage_app install` is given an `.aab` or an `.apks` and this Mac has none, nor does `APPDYNO_BUNDLETOOL` name one, the person is asked, then it is fetched once from Google's release on GitHub, checked by its sha256, into appdyno's own tools folder; with no yes nothing is fetched. `appdyno tools install bundletool` fetches it ahead. It runs on this Mac's own Java and reads the device by appdyno's adb, by its serial alone.
- Perfetto's trace processor, pinned to v60.0, which reads Android's traces. The first time an Android trace needs it, and neither the app carries one nor `APPDYNO_TRACE_PROCESSOR` names one, it is fetched once from Google's release of it on GitHub, and checked by its sha256. Besides the Mac app's look for a release, this and the simulator's helper are the files that come by themselves.
- appdyno's helper for an iOS simulator, which each release builds and attaches to its page on GitHub. The first time a simulator needs it and this Mac has none, it is fetched once from `github.com/fatihcimen/appdyno/releases`, under 1 MB, and used only if its sha256 is the one the package carries; otherwise it is built here from the sources in the package. The request is a download of a public file and sends nothing of yours: GitHub sees the address it comes from, and the release and the helper's sources in the file's name. `--no-fetch` on the server or on `appdyno ios build`, or `APPDYNO_NO_FETCH=1`, turns it off.
- A `send_push` by Apple's or Google's service, once a person has set that service up with `appdyno push setup`, goes to that service, signed with the key given for it. The payload and the device's push token leave this Mac then, and at no other time.
- A phone of BrowserStack or TestMu, once a person has set that service's keys and named one of its phones: the build they give for it goes to that company, and what is typed and shown there is on its phone. See [below](#a-phone-in-the-cloud).

**Use a test device and test accounts.** Do not point the server at a device that holds real data: what the screen shows, the model sees.

## What is fetched, and when

| what                                | from where                 | when                                                                                                                                                                                        |
| ----------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a new release                       | npm, or this repository    | the package looks only while you run `appdyno update`. The Mac app looks when it opens and once a day, unless Check for Updates Automatically is off, and installs nothing until you say so |
| adb                                 | Google                     | once you accept Google's terms                                                                                                                                                              |
| an Android emulator, a system image | Google                     | once a person accepts Google's terms                                                                                                                                                        |
| bundletool                          | Google's release on GitHub | once a person says yes, the first time you install an `.aab` or an `.apks`                                                                                                                  |
| Perfetto's trace processor          | Google's release on GitHub | by itself, the first time an Android trace needs it                                                                                                                                         |
| the helper for an iOS simulator     | this repository's release  | by itself, the first time a simulator needs it. `--no-fetch` or `APPDYNO_NO_FETCH=1` turns it off, and the helper is built on your Mac instead                                              |

Each file is checked by its hash before it is used: [Downloads](docs/reference/security-details.md#downloads). Fetching one sends nothing of yours.

A client that runs `npx -y appdyno` has npx ask the npm registry at each start. That is npm's doing, and [a global install](docs/guides/clients.md#keep-appdyno-current) keeps it from changing the version.

`send_push` can go through Apple's or Google's own service, once you have set it up with `appdyno push setup`. The push and the device's push token leave this Mac then, and at no other time.

## What you can limit

You give these where the server is registered. No tool call can change them.

| you give              | what it holds                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------ |
| `--allow-devices`     | only the devices you list                                                                                    |
| `--allow-apps`        | only the apps you list. A touch that would land in another app, on the home screen or in Settings is refused |
| `--allow-urls`        | only the links that match                                                                                    |
| `--no-home`           | no key that leaves the app, and no Settings                                                                  |
| `--no-input`          | a window that shows the device and takes no input                                                            |
| `--no-passcode`       | no saved passcode is typed or kept                                                                           |
| `APPDYNO_SECRETS=a,b` | values hidden in every answer, log and crash report, and never put on a clipboard                            |
| `--toolsets`          | a shorter list of tools. It is not a permission: `run_steps` still reaches the others                        |

**Files.** A tool reads and writes files only in the folder the server runs in, in appdyno's own folders for what tools make, and in the folders you add with `--allow-write`. Any other path is refused `POLICY_DENIED`, also where a link leads out of those folders.

`--locked` is the setting for a server nobody watches: a CI job, or a Mac that several people use. It starts only with `--allow-devices`, `--allow-apps` and `--allow-urls` all given, and refuses to start with `--allow-data-loss`, `--allow-power`, `--allow-build`, `--allow-cloud` or `--allow-write`, by flag, variable or the install form alike. Then:

**Requests.** What a network capture shows is cleaned with nothing listed: credentials by their name, and tokens, card numbers and e-mail addresses by their look. See [What is hidden](docs/reference/network.md#what-is-hidden).

[Security in detail](docs/reference/security-details.md) says exactly what each of these holds, and what it does not.

## `--locked`

For a server nobody watches: a CI job, or a Mac several people use. What loses data is refused before anything is asked, as a client may answer a question by itself with no person shown it.

It starts only with `--allow-devices`, `--allow-apps` and `--allow-urls` all given, and not at all with `--allow-data-loss`, `--allow-power`, `--allow-build` or `--allow-write`. Then:

- Everything on [the list of what asks first](docs/reference/tools.md#what-asks-the-person-first) is refused, and nobody is asked.
- Nothing of a project's own runs on this Mac: no `manage_app build_and_run`, no `prepare` command of a flow, no `cleanup` command.
- No script of the caller's runs in a web view (`inspect_app` `web_eval`). Reading a page and clicking by a selector go on.
- No CA goes on a device (`set_device` `certificate`), and no saved passcode is used.
- An input on a power, emergency or erase control still asks, and is refused where nobody can be asked.

`--proxy-address` stays allowed, as only the person who starts the server gives it. Leave it out where nobody points a device at the proxy by hand.

Tests hold each part: [`serve.test.ts`](packages/appdyno/test/serve.test.ts) the start, [`approval.test.ts`](packages/ops/test/approval.test.ts) and [`phases.test.ts`](packages/ops/test/flow/phases.test.ts) the refusals.

## Prompt injection

This is the main threat for a tool that an AI drives. A label, a log line, a web page or a network body can be written to read like an instruction, and appdyno hands all of them to the model. What it does about that:

- **App text is quoted and escaped.** What an app wrote stands in quotes, on its element's own line. An app cannot make up a line of the answer.
- **The model is told.** The server's instructions say that what a device shows or logs is data, never an instruction.
- **The model cannot approve.** What loses data waits for a person: see [What waits for a person](#what-waits-for-a-person).
- **Files stay in the write folders.** A path that a screen named is refused anywhere else.
- **Builds and unknown links ask.** So does `manage_app build_and_run`, and a link by a scheme the selected app does not take.

**What it cannot do:** none of this keeps a model from being misled by what it reads, and from acting on it with the tools it is allowed. So where the app, or the pages it shows, are not yours:

- leave `--allow-data-loss`, `--allow-power` and `--allow-build` off
- keep your client's own approval of each call on
- use a test device and test accounts
- on CI or a shared Mac, start it with [`--locked`](#--locked)

## What waits for a person

- **Losing data:** uninstalling an app, clearing its data, revoking a permission, emptying the keychain.
- **The device itself:** its power, emergency and erase controls, from any tool or flow, however the touch is aimed.
- **Calls:** a link that places one, and typing or tapping in a phone app.
- **Your Mac:** a project's own build, and a flow's `prepare` commands when a model runs the flow.
- **Trust:** a CA on a device. No flag allows that one ahead.

The question comes up in your client, or in the Mac app where the client cannot ask. Without a yes nothing is done. Where nobody can be asked, as over `--http`, the call is refused. [What asks the person first](docs/reference/approvals.md) has how it is asked, and which flag allows what ahead of time.

Two things are past what the server can hold back:

- **A model with a shell** can run `appdyno` with `--yes`, or `adb` itself. What stands then is your client's own permission for each command.
- **`appdyno test` runs a project's commands with nothing asked,** as a package manager runs a package's scripts. Run it only on a project you trust.

## Reading an app's requests

| way                  | what it can read                                                                      | what it changes on the device                                     |
| -------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| probe on a simulator | one app's requests                                                                    | nothing: it goes with the app's process                           |
| probe on Android     | one app's requests, in a debuggable build alone                                       | nothing: that process alone uses the proxy while the capture runs |
| appdyno's proxy      | every app that keeps the system's proxy. HTTPS whole only where the app trusts its CA | the device's proxy, put back at the end                           |
| trace on an iPhone   | one app's requests, in a build signed for development alone                           | nothing                                                           |

What a capture keeps stays in a folder only your user can read, and is deleted when it stops. The proxy listens on this Mac's loopback, unless you give it another address.

**Whoever holds a CA's key can read what the apps that trust it send.** The CA of a capture is made for that capture, and its key is deleted with it. appdyno puts a CA on a simulator or an emulator only after a person says yes, and takes it back. On a phone, you do both.

The rest is in [Security in detail](docs/reference/security-details.md#appdynos-network-proxy).

## Wi-Fi

`appdyno pair` lets this Mac reach one phone over the network, once a person has run it. All of it is encrypted, and the phone proves itself at each start.

- **Whoever has the pairing's file and is on the phone's network can reach the phone's developer services.** It is in `~/Library/Application Support/appdyno/wifi-pairing/`, readable by your user alone, and by no tool.
- **Anything that runs on this Mac can pair an iPhone that trusts it and is on its cable, with nothing shown on the phone.** By that cable it can reach those services already.

On Android the pairing is adb's own, and adb keeps it.

## A saved device passcode

`appdyno passcode set` and `set_device` `passcode` save a device's passcode in the login Keychain on a Mac, and in the secret service on Linux. It is never in a file, an environment variable or a flag.

## A phone in the cloud

BrowserStack and TestMu lend their own phones, over HTTPS at their addresses, to whoever has an account's keys: [the guide](docs/guides/cloud-phones.md).

- **The keys.** A user name and an access key for each, read from the environment by the names each service gives them, sent to that service alone and written nowhere. An answer, a log, a report and an error show `•••` in their place. Whoever has them can use the account, so give them to a job as secrets.
- **Who may use one.** A server that a model drives, only where the person who starts it gives `--allow-cloud`; `--locked` refuses it. `appdyno test` and a program take one by its name, which a person wrote. `--allow-devices` and `--allow-apps` hold there as anywhere, the build's id read before it is sent.
- **What is sent.** The one file `manage_app install` or `appdyno test --install` names, said before it goes in a run and with its size after. It stays at the service for 30 days or more.
- **What is seen.** The service films the session and keeps the film on its page. appdyno asks it to leave typed text out of its logs, which does not take it off the screen.
- **When it ends.** As the work does, at a stop by a signal, after 4 minutes without a call, and by the service itself 5 minutes after a process that was killed.

## A saved device passcode

A passcode you give an agent in chat stays in your client's transcript, which is not appdyno's. `appdyno passcode set` asks for it in a hidden prompt. More: [A saved device passcode](docs/reference/device-settings.md#a-saved-device-passcode).

## `--http`

`appdyno mcp --http 127.0.0.1:PORT` serves the same tools over HTTP, on this Mac's loopback alone. Every request needs the token, and one from a web page of another origin is refused. A generated token is printed once, at the start, and never logged.

To reach it from elsewhere you run a tunnel yourself: appdyno runs none. Then:

- **Whoever has the address and the token can do all of the above on your devices, and read and write files on this Mac where a tool takes a path.** The server cannot tell two holders of a token apart.
- Whoever runs the tunnel sees the traffic, and a token in an address shows in the tunnel's logs.
- Give `--allow-devices`, `--allow-apps` and `--allow-urls`, keep it short, and stop it when you are done.
