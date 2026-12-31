# Security in detail: what each limit holds, and what it does not

[Türkçe](security-details.tr.md)

The exact rules behind the Security page: downloads, sockets, limits, files, secrets, questions, and what a network capture can see.

[Security](../../SECURITY.md) has the short version, and how to report a vulnerability.

## Downloads

Each file goes into appdyno's own tools folder, and one whose hash differs is never unpacked.

| file                                 | how it is checked                                                                                                          |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| adb                                  | the sha256 the package pins                                                                                                |
| the emulator and image appdyno names | the sha256 the package pins, and the sha1 Google's repository lists                                                        |
| an image chosen from Google's list   | the sha1 that list gives, read over HTTPS at the time. Its name must be plain folder names                                 |
| bundletool 1.18.3                    | the sha256 the package pins. `APPDYNO_BUNDLETOOL` names your own instead                                                   |
| Perfetto v60.0                       | the sha256 the package pins. `APPDYNO_TRACE_PROCESSOR` names your own instead                                              |
| the helper for an iOS simulator      | the sha256 the package carries. One that differs is not used, and the helper is built here from the sources in the package |
| the sample app for an iOS simulator  | the sha256 the package carries. One that differs is not installed                                                          |
| a new release of appdyno             | [What is verified](../guides/updating.md#what-is-verified)                                                                 |

`appdyno tools install` fetches bundletool, Perfetto or adb ahead of time.

The request for the simulator's helper or sample app is a download of a public file. GitHub sees the address it comes from, and by the file's name the release and the version of the helper.

## What listens, and for whom

| part                           | where it listens                                         | who gets in                                                                  |
| ------------------------------ | -------------------------------------------------------- | ---------------------------------------------------------------------------- |
| the MCP server                 | nowhere: it speaks over stdio                            | the client that started it                                                   |
| `--http`                       | this Mac's loopback                                      | a request with the token, compared in constant time, and no foreign `Origin` |
| the Android agent              | an abstract unix socket on the device, reached by adb    | a connection with its launch token                                           |
| the runner on a simulator      | `127.0.0.1` on this Mac                                  | a connection with its launch token                                           |
| the runner on an iPhone        | the phone's loopback, reached over USB                   | a connection with its launch token. For a paired phone see [Wi-Fi](#wi-fi)   |
| an emulator's picture          | that emulator's own gRPC port                            | whoever has its token, kept in a file only your user can read                |
| a network capture's proxy      | this Mac's loopback, while the capture runs              | see [the network proxy](#appdynos-network-proxy)                             |
| the debugger of a command line | a socket in a temporary folder, while an app is debugged | your user alone                                                              |
| an iPhone you connect          | one address of this Mac's, until you turn it off         | see [An iPhone over Wi-Fi](#an-iphone-over-wi-fi)                            |
| an iPhone your agent connects  | one address of this Mac's, while the capture runs        | see [An iPhone over Wi-Fi](#an-iphone-over-wi-fi)                            |

The Android agent runs as the shell user. The window's viewer gets its token by its standard input, so the token is not in a list of processes.

Measurements stay on this Mac's disk, in the state folder or in the `--measurements` folder.

`--http` knows a client by the name it gives. That keeps two clients apart from each other. It keeps nobody out.

## The clipboard

This Mac's clipboard is yours. The server never reads or writes it by way of a device.

- **A simulator** may share its clipboard with the Mac: while Simulator.app syncs pasteboards, which it does by default, while Device Hub runs, or while `devicectl device pasteboard sync-with-host` does.
- **An emulator** with a window may share it too. Typed text never goes by an emulator's clipboard.
- While a device may be sharing, reading or writing its clipboard is refused `UNSUPPORTED`, and so is a key that copies or pastes. The answer says how to stop the sharing.
- **An Android phone** gets text by its clipboard only where a field did not take it any other way. It is never a password field's text nor a listed secret. It is marked sensitive, so the phone neither shows nor syncs it, and what the clipboard held is put back after. The agent's log says `restored: yes` or `restored: no`, and never what it held.

## Devices, apps and links

### `--allow-devices`

It matches a device's serial or UDID. `manage_simulator` `boot` and `shutdown` match a name too, and a stopped emulator by the serial it last ran as.

With it, `manage_simulator create` and the hub's New Simulator are off: a new simulator could not be on your list. `list_devices` names the devices on your list, and only counts the others.

### `--allow-apps`

- Every input has to land in an allowed app's window, or in one a person uses over it: its keyboard, a permission or system alert, the share sheet. One that would land on the home screen, in a browser or in Settings is refused, and the answer says how to allow that app.
- Settings is an app like any other. Allow it by its id: `com.apple.Preferences` or `com.android.settings`.
- `manage_app install` takes only an app on the list, by the id in the file, read before anything reaches the device. `build_and_run` is refused.
- `open_link` opens a link only in an allowed app. Android holds it to one app by `-p`, a simulator opens only what the selected app says it opens, and an iPhone opens it in the app it is sent to.
- It does not narrow what [the network proxy](#appdynos-network-proxy) sees.

### `--allow-urls`

With it, a link that does not match is refused. Without it:

| the link                                                                                        | what happens                                                                                   |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `http:`, `https:`, a link to Settings, and a deep link of any app, `sms:` and `mailto:` too     | opens                                                                                          |
| `itms-services:`, which installs an app, and `shortcuts:` and `workflow:`, which run a shortcut | opens. With `--ask` it asks first, but where it is the selected app's own scheme               |
| `tel:`, `telprompt:`, `facetime:`, `facetime-audio:`, which place a call                        | is refused on a phone, unless `--allow-power all` allows it. On a simulator or emulator, opens |
| `file:`, `content:`, `intent:`, `javascript:`, `data:`, `android-app:`, `jar:`                  | is never opened                                                                                |

### `--no-other-apps`

An AI may use every app on the device and its home screen until you say otherwise. This turns that off: a touch or typing has to land in the app the AI selected, or with none selected the one it opened last, or in what a person uses over it, as under `--allow-apps`.

- `use_device` still selects another app by its name, and `launch_app` opens one: with none selected, that is the app touches are held to from then on. What it stops is a touch that lands in an app nobody named, as after a link or an advert.
- Every screen can still be read, the home screen's too.
- The Mac app has the same switch, **Settings › General › Use other apps**. It holds every server an AI client starts on this Mac, one that already runs too. Your own window, `appdyno test` and a program are not held by it.
- With `--allow-apps`, that list holds instead, whether the switch is on or off.

### `--no-home`

It blocks every key that leaves the app, and Settings by any tool: `open_link` `settings`, a link to it, `launch_app`, and a `measure_performance` measure, which may start its app.

A swipe or a tap by x,y that goes home is held only by `--allow-apps`.

### `--takeover`

Another tool may be driving an Android device already. Without this flag the server names that tool and does nothing. With it, that tool's automation is stopped.

## Reading and writing files

A tool call reads and writes only in these folders:

- the folder the server runs in
- in the state folder, the ones for what tools make: `appdyno-perf`, `appdyno-repro`, `appdyno-test`, `bug-reports`, `exports`, `measurements`, `measures`, `reports`, `video`
- each folder given with `--allow-write`, or in `APPDYNO_ALLOW_WRITE`, listed as in `PATH`

A path anywhere else is refused `POLICY_DENIED`. A path is judged by where it really is, with links followed, before a byte is read or written.

- **A server started in your home folder** or at the root of the disk, as some clients start one, has no project folder. Only the other two kinds are left.
- **A refusal tells nothing.** A file elsewhere is refused whether it is there or not.
- **What a file names is held too:** the flows a flow runs, its setup and teardown, `.appdyno/test.json`, a mock's `body=@file`, a HAR, a GPX route, a CA, a folder to push.
- **Two more places to read from.** A package to install may come from `~/Downloads` and `~/Library/Developer/Xcode`, and symbols from the second.
- **Tools that write a file are not marked read-only,** so a client that runs read-only tools unasked asks before these.

This holds a client's tool calls, over stdio and `--http`, and a program's `connect`, as either may pass on a path that a screen showed. It does not hold what a person names: a path on a command line, a file picked in the Mac app, and a program's own `runTests` and `replay`.

## Secrets

`APPDYNO_SECRETS=a,b` lists values to hide. For one that holds a comma, `APPDYNO_SECRETS_FILE` names a file with one to a line. If that file cannot be read, the server does not start. `connect` reads both, and takes `secrets`.

- They are hidden in every answer and refusal, in logs and in crash reports, also where the call itself gave one as a selector or a filter.
- A long label is cleaned before it is cut short, so that no start of a secret is left at the cut.
- `run_flow` `export` refuses a flow that holds one. It names the step and `SECRET_1`, never the value, and writes nothing.
- **Pictures are not cleaned.** `take_screenshot` with its `watchMs` strip and a `record_session` video show the screen as it was. In a report's own step pictures, an element that holds a secret is painted over.

## What a capture hides

`capture_network` answers, the HAR it saves and the Mac app's network views hide credentials with nothing listed: [What is hidden](network.md#what-is-hidden).

- **A look is a guess.** A person's name, a street address and a phone number are not hidden. List them in `APPDYNO_SECRETS`, or their field in `.appdyno/redact`.
- **`.appdyno/redact` can only hide more,** so one that cannot be read changes nothing. It is read as the server starts.
- **Card numbers and e-mail addresses are hidden in a capture alone.** In a log, on a screen and in an app's data they stay, as an agent must read back an address it typed.
- **Real values** are shown and copied only in the Mac app, by a person. `send` sends a request again with the credentials the capture kept, without showing them.
- **A timeline** keeps a request's method, host and path. `--full-urls` (`APPDYNO_FULL_URLS=1`) keeps its query too, where a token can ride. Only the person who starts the server can give it.

## The device's own controls

No tool restarts, resets or erases a device, and none deletes a simulator or an emulator: [`device-reset.test.ts`](../../packages/appdyno/test/device-reset.test.ts) fails if any source gains a way to.

But the device's own buttons can. In testing, an agent restarted a phone by tapping the power button in quick settings, then Restart, then the confirmation. So on a real phone every input passes one guard first, [`power.ts`](../../packages/ops/src/power.ts), from any tool, `run_steps` or a flow. It reads the screen, and reads it again after any input that may have changed it. An input on one of [these controls](approvals.md#the-devices-own-controls) is refused, with no question.

- **How it knows them:** by the system app that shows them, by their ids in any language, and by their words in English and Turkish. How the touch is aimed makes no difference: by ref, selector or x,y.
- **Another language weakens it,** as the resets in an iPhone's Settings are then known by no word. appdyno sets such a language all the same, and says so in the answer on a phone.
- **All of Control Center is refused,** as its power button has no mark of its own. `set_device` changes what it would.
- **A phone app is refused:** a dialer, a call screen, FaceTime, and on Android the device's default dialer, whoever made it. In contacts and messages only a button that calls is, by its words in English and Turkish, and in contacts a row that is a number. So is a system alert's button whose text is a phone number, or says Call or Ara.
- **`inspect_app` `ax_press` is judged by its words,** as it has no place on the screen: one that names such a control is refused.
- **Where the guard cannot tell, the input is not sent.**
- Reading such a screen is never refused, nor are back and home, which leave it.

`--allow-power all` turns the guard off. On a simulator and an emulator it is off by itself, as the harm ends on this Mac. With `--ask` it is on there too, and asks in place of refusing: also for any touch in contacts and messages, for every `ax_press`, and for another language. Over `--http` and with `--locked` it refuses the same.

`--allow-data-loss` does not cover these: a run that may clear an app's data must not also be able to restart the device. In the Mac app's window the input is the person's own, and passes no guard.

`manage_simulator shutdown` asks no one. Nothing on the device's disk is lost, only the session and what its apps held in memory.

## A yes in the Mac app

Where the server was started with `--ask` and a client on this Mac cannot ask, the Mac app shows a sheet with Allow Once and Deny.

- The click is written into the state folder's `handoff/`, under the question's one-time id. No tool can write there, by any name or link, so a model cannot write the answer.
- A yes counts for the call that asked. If that call went back unanswered after 45 s, it counts once for the next call that asks the same on the same device, within 2 minutes of the asking.
- What clicks in the sheet is a person, or a program you let control this Mac in Privacy & Security, Accessibility. The second is past what appdyno can hold back.
- An answer says that the question got no yes, never that the person declined, as a client may answer no by itself.

## A project's own commands

`manage_app build_and_run` runs a project's Gradle or Xcode scripts on this Mac, as your user.

- It builds at once, and the answer says that a build runs the project's own scripts here. With `--ask` it asks each time and names the project, whatever the device.
- It builds only a project inside [the folders a tool writes in](#reading-and-writing-files), and not at all under `--allow-apps` or `--locked`.
- `--allow-build` (`APPDYNO_ALLOW_BUILD=1`), or `allowBuild: true` for `connect`, lets it build unasked beside `--ask`, and lets it build over `--http`, where it is refused without.
- `--allow-data-loss` and `--allow-power` do not stand for it. They say what may happen to a device, not what may run on this Mac.
- `--allow-build` also allows an expression in a simulator's app ahead: see [The debugger](#the-debugger).
- `--allow-build` is also what lets a launch's `env` hold a name that starts with `DYLD_` or `__XPC_DYLD_`. Such a name loads a library into the app, and a simulator's app is a process of this Mac. Without the flag `launch_app`, `build_and_run` and a flow's `launch` refuse it, `POLICY_DENIED`, on every device. appdyno's own probes are not held by it.

A flow's `prepare` commands are the same: `run_flow` runs them and says so, and asks with `--ask`. So is `fresh clear`, which empties an app's data. `appdyno test` runs these and the project's `cleanup` with nothing asked either way, and says what it does.

## The debugger

`debug_app` puts Xcode's own debugger, LLDB, on an app built for debugging. `--allow-apps` holds it as it holds any other call.

- **What it reads.** The values of the variables where the app stopped, whatever they are. A value listed in `APPDYNO_SECRETS` is hidden, and so is one that looks like a credential. Any other password, token or name in a variable is shown as it is.
- **What it runs.** `evaluate`, and `break` with `when`, run your agent's code in the app. LLDB's own commands are not taken there, as one of them opens a shell on this Mac.
- **On a simulator that code runs on this Mac.** A simulator's app is a process of this Mac, and nothing keeps it to its container: in a test, an expression read and wrote a file outside it. So the limits on [reading and writing files](#reading-and-writing-files) do not hold it.
- **Who allows it.** Nobody is asked, and the answer says that the code runs as the app's own. With `--ask` a person is, once for each debugger: the yes ends with it, and counts for no other app or device. Ahead of that question, it is `--allow-build` on a simulator, as for a project's build, and `--allow-data-loss all` on an iPhone.
- **What refuses it.** `--locked` everywhere, and `--allow-data-loss virtual` on an iPhone.
- **What it leaves on the disk.** Which app is debugged, by which process, and the breakpoint it stands at, in the state folder's `debug/`. No value, and no words of the app.
- **On a command line** a process of its own holds the debugger between commands. It listens on a socket in a temporary folder that only your user can open.
- **A server that is killed leaves no app stopped.** A small process beside the debugger sees the server go, ends the debugger and lets the app run on.

## Wi-Fi

`appdyno pair` makes an identity this Mac shares with one phone, once.

- **Where it is paired.** On the cable, by a service this Mac's pair record opens, with nothing asked on the phone. A phone without that service asks a person on it. Over the network a phone allows no pairing.
- **The key** is in `~/Library/Application Support/appdyno/wifi-pairing/`, readable by your user alone and by no tool, whatever folders the server was given. It is not the pair record, which is read and never written.
- **Who answers.** At each start the phone proves itself with the key it gave at pairing. Anything else on the network that answers as it is turned away.

**The runner's port.** A paired phone's runner takes a tunnel too, with the same token. No listener can be kept to a tunnel alone, so its port stands open on the phone's network while it runs. It reads a connection only when it came by the loopback, or from the Mac's end of a tunnel to the phone's: `::2` and `::1` of one private /64, in every tunnel seen. Any other is closed unread. One exception is left: a VPN on the phone, set up with addresses of that same form, could reach the runner's token.

## appdyno's network proxy

`capture_network` `start` `via: proxy` runs an HTTP proxy in the server's process while the capture runs, and points an Android device at it through `adb reverse`.

- **Where it listens.** On `127.0.0.1`, at a free port. On another address only where the person who starts the server gives `--proxy-address`, and then only for the one device in `--proxy-client`, without which the first is refused. It asks for no password.
- **What it sees.** Every request of every app that keeps the system's proxy. Plain HTTP whole. HTTPS by its host, time and size, and whole only where the app trusts the capture's CA.
- **The capture's CA.** Made for one capture with `/usr/bin/openssl`, named `appdyno session <8 hex>`, or on a phone `appdyno – <Mac name>`, valid for 7 days. Its key stays in the capture's folder, readable by your user alone, and is deleted with it. appdyno installs it on no device by itself: see [A CA on a device](#a-ca-on-a-device).
- **What it keeps.** Each request's line. With `bodies` also its headers, its text bodies and a socket's messages: a body to 4 MB, a message to 64 kB, and at most 140 MB a capture. All is deleted at `stop` and at the session's end.
- **Where it sends.** Only to the host a request names, or to the one a rule names. A rule that an agent, a flow or a scenario file sets names a host on this Mac or its network, or one `--allow-urls` allows. A rule a person saves in the Network window names any host, as their **Save** is the permission; no tool can set one that way. Every server's certificate is checked. A server sees this Mac's address.
- **The loopback.** A phone's request for its own loopback is refused, as on the Mac it would reach this Mac's own services. An emulator reaches them by itself at `10.0.2.2`, so its request goes there.
- **When it ends.** At `stop`, at the session's end, or when the capture's folder is gone. If the server dies, the device has no network until a session starts on it and puts its proxy back.

### A CA kept for a phone

For an iPhone, and for a device you point at the proxy yourself, one CA is kept, so that you trust it once: `appdyno – <Mac name>`, valid for 90 days, in the state folder's `network-ca/`. One an earlier version made, `appdyno device <8 hex>`, keeps its name and its year.

Whoever reads its key can read that phone's HTTPS while the phone trusts it and goes through the proxy. Delete the folder to end it here, and use Remove Profile to end it on the phone.

The proxy gives the certificate at `/appdyno-ca.crt`, to that device and to this Mac alone, and never the key.

### An iPhone over Wi-Fi

Connect iPhone in the Mac app listens on one address and one port, only until a person turns it off. No tool call can turn it on.

An agent can connect an iPhone by itself, for one capture, and with `--ask` only after your yes for that phone and that capture. Its server then listens on this Mac's address on the phone's network, to that phone's address alone, until the capture stops. Where it cannot set the phone up in Settings, it listens as the Mac app does, with a code of its own.

- It takes one iPhone: the first that brings the code in the QR, 128 random bits, good once and for 10 minutes.
- Without the code the CA is not given, and every connection but the paired phone's is ended unanswered.
- **Whoever reads your screen while the code is good can pair a device of theirs in the phone's place.** The Mac app says whom it paired.
- The pairing is held in memory, and ends as it is turned off. The phone is passed on only to a capture whose server still runs.

## The network probe in an Android app

`capture_network` `start` `via: probe` loads a class of appdyno's into a debuggable build of the app, by its debugger's connection as it starts, and sends that process's requests to [the proxy](#appdynos-network-proxy).

- **What it changes.** In that process alone, while the capture runs: its default proxy, and its default trust, which takes the capture's CA too.
- **What still holds.** A host that the app's network security config pins or configures keeps its own trust. A pin in the app's code still refuses the capture. A certificate of another issuer is still refused, as the device suite proves on API 34 and on Android 16.
- **What it leaves.** A file in the app's code cache and an `adb reverse` port, both taken away at `stop`, at the session's end, or at the next session's start after a server died.
- **Where it goes.** Only into a build that sets `android:debuggable`, which a debugger reaches anyway, and only the app the call names, which `--allow-apps` holds to.

## An iPhone app's trace

`capture_network` `start` `via: trace` records one app with Instruments. iOS allows that only for an app signed for development.

- **What it sees.** That app's URLSession requests, decrypted, credentials included. Never another app's.
- **What it keeps.** The trace, in the capture's folder, until `stop` reads and deletes it. With `bodies`, headers and text bodies, to 4 MB each. An answer and a HAR are cleaned of credentials.
- **When it ends.** At `stop`, or at the session's end. If the server dies, the recording ends by itself after 11 minutes, and the next session's start on the phone deletes its folder.

## A phone in the cloud

BrowserStack and TestMu lend their own phones, over HTTPS at their addresses, to whoever has an account's keys: [the guide](../guides/cloud-phones.md).

- **The keys.** A user name and an access key for each, read from the environment by the names each service gives them, sent to that service alone and written nowhere. An answer, a log, a report and an error show `•••` in their place. Whoever has them can use the account, so give them to a job as secrets.
- **Who may use one.** A server that a model drives, only where the person who starts it gives `--allow-cloud`; `--locked` refuses it. `appdyno test` and a program take one by its name, which a person wrote. `--allow-devices` and `--allow-apps` hold there as anywhere, the build's id read before it is sent.
- **What is sent.** The one file `manage_app install` or `appdyno test --install` names, said before it goes in a run and with its size after. It stays at the service for 30 days or more.
- **What is seen.** The service films the session and keeps the film on its page. appdyno asks it to mask typed text in the session's text log. The film and the Appium log may still show it, so type nothing there that its page may not hold.
- **When it ends.** As the work does, at a stop by a signal, after 4 minutes without a call, and by the service itself 5 minutes after a process that was killed.

## A CA on a device

`set_device` `certificate` puts a CA on a device. Whoever holds that CA's key can read and change what the apps that trust it send.

- **Said in the answer.** It names the certificate and its SHA-256. `--locked` refuses it, and so does `--http`. With `--ask` it is asked each time, by its name, its issuer, its SHA-256 and the days it is valid, and no flag allows it ahead. On an iPhone your agent connects, the question for the capture covers its certificate too.
- **What goes on.** One CA certificate: from [the folders a tool reads in](#reading-and-writing-files), from `certificates/` in the state folder, where the Mac app keeps a copy of one you picked, or the running capture's own. A file with a key, with several certificates, or with none that is a CA's, is refused. The device gets the certificate that was read, written out again, not the file the call named.
- **How it is taken back.** By its SHA-256 alone: at `restore`, at `none`, at the session's end, or at the next session's start after a server died. On a phone, the capture's own goes at the capture's `stop` too. A CA the device trusted before is never touched.
- **Where it goes.** A simulator, and an emulator whose image has root, as a `google_apis` one has. appdyno uses that root for this alone. A phone gets it in its own Settings, which appdyno drives as your hands would. It types no passcode, asks for none and keeps none. It looks at the screen before each touch, and stops where an alert it did not cause stands there. An emulator with no root gets none: the answer says what a person does there.
