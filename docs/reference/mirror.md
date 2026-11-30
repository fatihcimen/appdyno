# The window and the hub

[Türkçe](mirror.tr.md)

`appdyno mirror` opens one native window per device, driven by mouse, trackpad and keyboard, while an agent
may drive the same device. A window is a small Objective-C program, compiled by `clang` on first use as the
simulator helpers are: Command Line Tools are enough. Node is the control plane: it starts and stops streams,
carries input, names what is wrong, and reconnects. There is no server, no daemon and no listener of ours.
How a window works inside, and what was run to hold each claim, is in [How the window works](mirror-internals.md).

```sh
appdyno mirror                     # open this device's window and stay
appdyno mirror --all [--watch]     # every device, and new ones as they come; at most --max, default 8
appdyno mirror open --detach       # a window that outlives this command
appdyno mirror --device A --device B --pair   # two devices side by side, a touch going to both
appdyno mirror close | status | stats
  --quality auto|high|standard  --codec h264|hevc  --wifi  --max N  --no-input  --headless
  --seconds N  --takeover  --record file.mp4  --focus  --allow-devices RE
```

With `--detach` the window takes `--quality` and `--wifi`, and none of `--codec`, `--no-input`, `--headless`, `--seconds`, `--record` and `--focus`, which are for a window this command stays with. `--pair` takes exactly two `--device` and no `--detach`. `--headless` runs the viewer with no window, `--seconds N` closes every window after N seconds, and `--record file.mp4` keeps a movie of what the stream sends, from its first picture.

The `show_mirror` tool has `open`, `close`, `status` and `stats`. No frames pass over MCP: an agent has `take_screenshot`
and `record_session`. Over MCP `open` answers within 45 s of its call: a window still opening, as a first one builds its viewer, is refused
`TIMEOUT` saying so, and `open` made again waits for that window, opening no other. `ask_person` asks a person for what an agent cannot do.

## Where the picture comes from

| device    | how                                                                                         | what to know                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| simulator | CoreSimulator's own surface, no encode: the framebuffer itself, called back on each present | a still screen costs nothing. Private API, loaded at run time; what fails says so                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| phone     | the agent's stream on a connection of its own: nothing passes through Node                  | H.264 by default, HEVC at your word. Android 10 and up. A secure window is black, as in `screencap` (seen on Android 16)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| iPhone    | iOS 27's display service over a tunnel of this process's own, by USB, nothing on the phone  | undocumented, and may change. 4:4:4 at the phone's own size, up to its screen's rate. A still screen keeps sending, 20 to 60 pictures a second on an iPhone 13 Pro Max; the window decodes each, as the next is coded from it, and shows four a second while their coded sizes say nothing changed, so its window is not free as the others are: 2.4 to 3.7 % of a core where showing them all took 5.1 to 6.2, at load 14 to 19, and 2.1 to 2.4 % where it took 4.0 to 4.9, at load 7 to 9. A stopwatch running on it, a small part of its screen, had each of its 30 pictures a second shown. On its lock screen a streamed iPhone 13 Pro Max went dark after 7 to 11 s in eight runs, and lit again by itself 18 to 41 s later for 6 to 10 s; whether the stream lights it is not known. A held stream kept a phone lit for 30 minutes with nothing touching it |
| emulator  | the emulator's own gRPC port, its screen in a shared file, nothing in the guest             | the emulator's port, not ours. Where it has none, the guest encodes, which lags by seconds, and it says so                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## States of a window

`connecting`, `live`, `waiting {need}`, `reconnecting {attempt}`, `stopped {why}`. What a window waits for is said alike in its banner, by `show_mirror status` and in a refusal, each time with its words and its fix. A wait asks again each second and goes on by itself when it clears.

| what happens                   | what it does                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| device gone mid-stream         | last picture dimmed, banner, `waiting not-connected`; back: live again                                                   |
| emulator starting or shut down | `waiting emulator-off`; once it answers: live again                                                                      |
| simulator shut down            | `waiting simulator-off`; booted: live again                                                                              |
| screen off                     | `waiting asleep`, and on when a person wakes it                                                                          |
| encoder fails                  | restart 3 times, 500 ms apart; smaller; the other codec; software; then `stopped` with the reason                        |
| decoder fails                  | a keyframe is asked for and the picture held; three in a row, a new stream; then `stopped`                               |
| viewer dies                    | restarted at once, same zoom; twice in a minute, `stopped` with what it said                                             |
| parent dies                    | the viewer's stdin ends, so it ends; the agent sees that and releases the display and codec                              |
| agent stops                    | `reconnecting`, and the agent starts by the path every driver uses                                                       |
| Mac sleeps, wakes              | the stream ends, and comes back on wake                                                                                  |
| window covered                 | frames are read and not decoded or drawn; back with a keyframe                                                           |
| rotation, fold                 | a new size with no new session: the agent's encoder restarts, an emulator's picture is stood up, and so is a simulator's |
| second window on a device      | the first comes forward, and the refusal says who has it                                                                 |
| several devices                | one viewer each, `--max`; one failing leaves the others                                                                  |
| no compiler, no window server  | `stopped` by its need, before anything opens                                                                             |

## The window

The device is drawn on a coloured background under the system's toolbar. Nothing is laid over the picture and nothing tints it. One capsule there says everything a device is at: "Live · Picture 60 fps · USB", "Reconnecting", what holds it up, "Measuring launch 3 of 6" with a bar along its foot, or that an AI client is driving. A click on it shows the stream's numbers. A state is never a colour alone: each has a symbol and words. Its rate is the picture's as it reaches this Mac: the Performance pane's **App frame rate** is what the app drew, and the two need not agree, as a still app is drawn once and a stream sends what changed.

Its words are in Turkish or English, by the Mac's language. The device's frame is drawn in code, and **Show Device Frame** (⌥⌘F) takes it away, a setting that stays. Only what changes a state moves, and nothing moves on a window at rest. The window follows Reduce Transparency, Increase Contrast, Differentiate Without Color and Reduce Motion, and VoiceOver hears a device arriving or leaving and a regression found.

The buttons on the frame work: a click presses them, and holding the side button is Siri. A window keeps its size and place per device. It can be any size: the device takes the room there is, and zoom sets the window to fit it.

The window shows what is pressed most, and the rest is a click away in **More Controls** and in the menu bar. Both come from one table, so that no control is in one and missing from the other. The menu bar is a Mac app's: Appdyno with About, Check for Updates and Settings, File, Edit, View, Device, Window and Help. In the hub, File makes a simulator or an emulator (⌘N, ⌥⌘N), connects a phone and opens a run's report (⇧⌘O); Device starts or shuts down the device chosen, and its other items go to it, or say why they wait for one. What a device has not got, it does not show: Android has Back and Quick Settings, and no Siri.

| control                                                                          | shortcut        | on a device                                                                                                                                        |
| -------------------------------------------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home, Lock, Volume Up, Volume Down                                               | ⇧⌘H, ⌘L, ⌘↑, ⌘↓ | its own buttons                                                                                                                                    |
| Back                                                                             | ⌘[              | Android only                                                                                                                                       |
| App Switcher                                                                     | ⇧⌘A             | iOS: Home twice. Android: its own key                                                                                                              |
| Siri                                                                             | ⇧⌘K             | iOS: the side button held                                                                                                                          |
| Press Digital Crown, Turn Digital Crown Up, Turn Digital Crown Down              |                 | an Apple Watch simulator alone, on its bar: the crown pressed, as Home, and turned about a screen's worth                                          |
| Control Center (iOS) or Quick Settings (Android), Notifications, Spotlight (iOS) | ⌃⌘C, ⌃⌘N, ⌃⌘F   | a finger's drag                                                                                                                                    |
| Rotate Left, Rotate Right                                                        | ⌘←, ⌘→          | the device's own orientation: the first turn starts the agent, which a simulator may first have to build                                           |
| Save Screenshot, Copy Screen                                                     | ⌘S, ⇧⌘C         | the device's own lossless picture, to the Desktop and the pasteboard, or to the pasteboard. No agent needed where the device has a way without one |
| Record Screen                                                                    | ⌥⌘R             | to Movies: a stream's own frames, or the device's recorder where its picture is no stream                                                          |
| Record Flow                                                                      | ⌥⌘T             | what a person does, as a flow: see [Recording a flow](#recording-a-flow)                                                                           |
| Open Link…                                                                       | ⌘O              | the Links pane, below                                                                                                                              |
| Send Push…                                                                       | ⇧⌘P             | the Push pane, below                                                                                                                               |
| Zoom to Fit, Actual Size, Zoom In, Zoom Out                                      | ⌘9, ⌘0, ⌘=, ⌘-  | Actual Size is one device point to one Mac point                                                                                                   |
| Reconnect                                                                        | ⇧⌘R             | a new stream                                                                                                                                       |
| Show Inspector, Show Performance, Show Device Frame                              | ⌥⌘I, ⌥⌘P, ⌥⌘F   | the window only                                                                                                                                    |
| Shake                                                                            | ⌃⌘Z             | an Android emulator's accelerometer; a simulator has none to send, which the menu says                                                             |
| Paste                                                                            | ⌘V              | the Mac's text, typed into the device where it has the keyboard; in a field, into the field, as Cut, Copy, Undo and Select All are                 |
| Find in Requests                                                                 | ⌘F              | the Network pane's filter                                                                                                                          |

While an agent drives, a purple ring runs around the screen, the capsule says so, naming the client where it says who it is, and a dot fades where each tap landed. A request for a person turns the ring orange.

A movie of a stream's own frames ends where its stream does, as when a phone's screen goes dark or its cable is pulled: it keeps what it has, the window stops saying it records, and closing the window, quitting, or Ctrl-C in the terminal that started it ends it as **Record Screen** pressed again does.

What stands between a device and its picture is said in words with a next step. Asleep or locked, a card stands over the dimmed picture with what to do and **Try Again**, and a click beside its button still goes to the device. On a dark screen either lights it, as a person who asks wants it back. A device held up before its first picture has none to dim, so the room says it in the same words. A phone that is unplugged stays the one chosen under **Needs You**, as "Unplugged", and comes back by itself; it is not swapped for another device. A cable that only charges looks like no phone at all, as nothing reaches this Mac to tell them apart, so what a person reads names that too.

### The Inspector

The Inspector (⌥⌘I) is the system's own, 320 points wide and edge to edge, and gives way by itself under 1,100 points wide, and the sidebar under 860, each back when the window is wide again. While it is narrow, and only then, the bar has the sidebar button, the system's own: it brings the sidebar back, and the sidebar stays as the window moves. Its panes stand as symbols in a row of their own across its top, each named under the pointer and to a screen reader, and the chosen one's name stands on a line under them. It stands open in the hub, and closed in a window of its own, which grows to take it.

#### Performance

- It says in one sentence how the screen is, then shows the frame rate, CPU and memory with a minute of each, and the measures: see [Live numbers](#live-numbers).
- **Results** lists what was measured on this device before, for the app in front, each judged by the gate's method against the clean runs before it of the same kind of build: "Regression +553 ms" or "Could not judge: 3 of 5 samples".
- A measure from this pane holds the window's picture still while it runs, under "Paused while measuring", so no mirror stands behind its run and the gate judges it as any other. A run taken with a mirror running, as one from an earlier version's window, enters no reference, and one that reads worse says "Could not judge: measured with a mirror running".
- So does a measure another process keeps for the gate on this device: an agent's `measure_performance` with `scenario` or `baseline: true`, or `run_flow` with `iterations`. The picture stops for each go under the same words, and comes back once the go ends or that process has gone, so an agent's baseline taken beside the window is kept. A window that has not stopped within 3 s is measured beside, and the run says `mirrored`.
- It reads files only, so a phone is not touched for it.
- While a goal that measures a slowdown by a launch is open on the device, a launch measured here is kept under the goal's scenario, `launch`, as the goal's own measure keeps one, so that the goal reads it as its run: Measure the build after ticks on one taken after the new build, and a baseline kept of the scenario counts it among its runs.

#### Flows

- It records what a person does, as a flow: see [Recording a flow](#recording-a-flow).
- It says what is under the pointer, and what a click there would write.

#### Apps

- It lists, launches, quits and removes apps, and removes one only after a sheet that says what goes with it.
- On iOS the list holds the system's apps too, as a new simulator has no other; on Android, only what was installed.
- It installs a package dropped on the pane or on the device, or chosen by **Install…** or from **Recent Builds**, the builds found on this Mac, those the device takes first, each by its name, its kind and how old it is. The menu reads them again each time it opens. It takes what `manage_app install` takes, by the same op, through the hub: an `.apk`, an `.aab` or `.apks` by bundletool, an `.app`, an `.ipa`, a `.zip` of an app, an `.xcarchive` (see [Installing and building](tools.md#installing-and-building)). One install goes at a time, its progress under the buttons, then what came of it: a build for the other kind of device is refused before anything is sent, with what to build instead. **Fresh install** uninstalls the app first, with its data, and so asks in the window, as the bundletool download does the first time; keeping its data is the default.
- It installs a package as `manage_app install` does with `path`. An Android app's APK with its `.dm` or split APKs, which `files` takes, has no way in here, as Gradle and a CI hand those over as an `.aab` or an `.apks`, which the pane takes; and the builds in a folder a person names are not offered here, as the menu offers those this Mac's Xcode and the projects `build_and_run` built made, and a folder's are as near as Install….

#### Activity

- It tells what an agent did as runs of work, such as "Worked for 40 s · 23 calls", each opening to its calls, such as "Tapped Sign in".
- A link or a push a person sends from the window is no agent's, and is not listed.

#### Logs and Crashes

- **Logs** shows the log of the app in front as it comes: the lines `read_logs` reads, with the same redaction, so a token, a password or a key in a line is hidden.
- It follows the app in front, asking every 5 s, and starts over for another app. An app that is not a person's own, or not on the server's list of apps, is named and nothing is read.
- It has a level from Verbose to Errors, a search, Pause and Resume, which reads on from where it stopped, Copy, which takes the whole lines a selection touches, and Clear, which empties the view and never the device's log.
- **Crashes**, beside it, lists the app's last 5 reports as `read_logs` with `source: crashes` gives them, each opening to its first lines and the path of the whole report on this Mac.
- The log is read every 2 s only while the pane shows and is not paused, and nothing is left running. An iPhone's app log comes by the phone's log relay, from the session's first launch or read of the app, and the pane says from when; where the relay cannot be followed, the pane says so, with what can.

#### Network

- It shows the app's requests as `capture_network` gives them, from the capture that tool keeps for the device: a capture an agent started shows here, and one started here shows to an agent, redacted alike. Each request has its method, address, status, time and size, and the one chosen shows whole.
- It offers only the ways this device has, those that list requests first: on a simulator the probe, which restarts the app and so is refused while a recording or a measure runs, and lists its web views' requests too, through appdyno's proxy beside it, where this Mac sets no HTTP proxy, their HTTPS whole where the app turns App Transport Security off for web content or the simulator trusts the capture's CA; on Android the probe in a debug build from Android 14, which goes through the system's proxy and fails a request to a host the app pins a certificate for, then bytes, and packets from Android 14 where the build registers them, both counting with no addresses; on an iPhone a trace, for an app signed for development, whose requests are listed when the capture stops, and with it the line that names appdyno's own proxy and the card that pairs it; once paired, appdyno's own proxy first.
- A proxy is offered only where the device already goes through one, and its list is read where this tool can read the proxy's own export. No window sets a proxy, on any device.
- On an iPhone, **iPhone over Wi-Fi**, under the card that starts a capture, pairs the phone with appdyno's own proxy with no cable and no flag ([An iPhone over Wi-Fi](tools.md#an-iphone-over-wi-fi)). Off until a person turns it on, it then names this Mac's address, a pop-up where it has more than one, and the port the phone is set to, and shows a QR of a one-time code with the steps on the phone in its own Settings' words. Once the phone opens it, the card says "Paired" and its address, and that the phone has no network through this Mac while no capture runs, with **Unpair** and **New QR**, and the pane offers appdyno's proxy first, its headers and bodies kept, as a probe's. While a capture runs, the steps give their room to its list. The QR is made once for each code, off the main thread, and showing one holds the main thread under 2 ms.
- Where nothing lists requests, on an iPhone or an Android with no proxy, the pane says what a person needs.
- A probe's list is read every 3 s while the pane shows, and any other on Read Again. A capture started here stops as the window closes. With the probe, the pane also holds its rules, which answer, fail, delay or send elsewhere the requests they match, and its throttle, the same ones an agent sets; **Find in Requests** (⌘F) opens the pane at its filter.
- A capture by appdyno's own proxy, which an agent starts with `capture_network` `start` `via: proxy` on an Android device, shows as the probe's does: read every 3 s while the pane shows, with its rules, its speed, its headers and bodies and the More menu. A connection the proxy carries is listed by its host, and one whose host passes unread, as its app took no certificate of the capture, with a lock and "Host only", and its card says that trusting the capture's CA in the Device pane reads it whole. A rule that asks more of such a host than its name, a path or a body, stands greyed in Rules with "Host only" and why, as it takes none of its requests.
- A WebSocket or a stream of server-sent events stands open in the list, its messages counted each way. Its card has **Headers** and **Messages**: each message with when it came, whether it was sent or received, whether a text, bytes or an event, and its size, then its text, cleaned as an agent reads it, the latest 50 that `capture_network` `read` with its `id` gives. While a capture that keeps headers and bodies runs, they are read again as the row counts more, and follow their end while it is in sight. Words in **Search Messages** are asked of the op as an agent's `contains` is, over every message the capture kept.
- A request a rule holds stands with a pause mark, and its card edits it: the request's method, address, headers (one a line) and body, or the answer's status, headers and body, then **Let Go**, or **Fail** with a way to fail it, while the seconds before it goes on as it was count down. It is let go by the op an agent lets one go with, so it is the same request an agent sees held. The menu of a request has **Hold Requests Like This** and **Hold Answers Like This**, which add a rule for its host, path and method. A value the card hides is not sent: what a person leaves as it is goes as it was sent, an edit that would send a hidden value is refused and says so, and **Show Real Values** is how a person edits one. A held request's list is read every second, and the rest of the capture's every 3 s.
- A request's card has **Repeat**, which sends it again from this Mac as it was, and **Edit and Repeat**, which opens it in the card's editor, its method, address, headers and body, and sends what a person changed, by the op an agent sends one again with. A method other than GET, HEAD or OPTIONS asks first, in the window's own question. What came back is a row of its own, "Sent again from this Mac". A value the card hides goes as the capture kept it, and an edit that would send a hidden value is refused.
- A request's card shows how its time was spent as a small waterfall, a row for each phase the session measured, DNS, Connect, TLS, Wait and Receive: each bar where its phase began and as long as it took, on one scale, the wait in the accent. A handshake measured within its connection, as the session and a HAR count one, stands at the end of it, and a connection that was there already has only the wait and what came. An agent gets the same phases in a line, from `capture_network` `read` with the request's `id`.
- A JSON body, sent or received, has **Show as Tree** in the corner of its well: a row for each value, its key and what it holds, in the order it came, an object or a list opened and closed by its arrow, the first level open. **Search JSON** leaves the values whose key or text hold every word, with the rows above them and what they hold, open, and says how many match. A row's menu copies its value, a string as its own characters, or its path as an agent's `capture_network` `read` with `path` takes it, as `data.items[0].price`; `shape` gives an agent the keys and their types with no values. A body cut at the 64 kB a capture keeps is no whole JSON, and has its text alone. The choice holds from one request to the next.
- A picture a request sent or got stands in the well in place of a text, where the capture kept it whole: named by what its bytes are, its size in pixels and in bytes, as `PNG · 120 × 80 · 2.1 KB`. One over the 64 kB a capture keeps of a body says so in its place. An agent is told a picture's type and size, never its pixels ([Starting a capture](tools.md#starting-a-capture)).
- **Open HAR…** in the pane's More menu, on any device, reads a HAR file a person picks, a CI's or one a colleague saved, in the list and the card a capture's requests have: by host or by time, narrowed by words, each request whole with its headers, bodies, picture and phases as the file has them, cleaned as an agent reads them. It is read only: no rule, Copy as cURL or Mock This Answer, and nothing sent again from it. The capture goes on meanwhile, and the pane shows nothing of it, a request a rule holds included, until **Close** brings its list back; a window closed meanwhile still asks first where it ends what others set. The file is read where it is, and is opened again where it changed since. An agent reads the same file's requests with `capture_network` `read` with `har`, from a folder a tool reads ([Where a tool reads and writes](tools.md#where-a-tool-reads-and-writes)); a request's headers and bodies it reads in the file itself, which is JSON, so no tool repeats them.
- A request a rule's `set=` changed on its way reads "Changed by a rule", in its row and its card, and where part of the rule could not be made, what and why, as `capture_network` says it to an agent: "Not set: its body is not JSON".
- A rule added, changed, switched or removed here is changed alone, by its id, as `capture_network` `rule` changes one, under the lock every change to the rules takes: a rule an agent added a moment before stays. A change made elsewhere is said once, also when it is found as a person makes one here. A rule changed here that has gone meanwhile is not set again, and the pane says so.
- A rule says under its sentence who made it, where that was not a window: "by" and the name a client gave itself, a flow by its file, a command line as `cli`. The capture's row says in its tooltip who started it, and the mark of a slowed network who slowed it. Each is a label for a person, not a check.
- The Requests count, Failed and each host's heading count the whole capture where the list holds its latest 200. Words in the filter and Failed are asked of `capture_network` too, 0.3 s after the last key, as an agent's `contains`, `status` and `id` (`#12`) are, so a request from the start of a long run is found, and the note says how many match, "14 of 3,000 match". Failed is what failed on its way or got a 4xx or a 5xx, and no rule made, as the list marks it; an agent's `status: failed` is the first of these alone.
- Stop asks first where it ends rules or a slowed network, or a capture this window did not start: "Stops 2 rules and 3G. Save HAR first?", with **Save and Stop**, where the capture lists requests, by the probe or a proxy, which writes the HAR to the Desktop before the bodies go, **Stop** and **Cancel**. Closing the device's window asks the same where a capture it started holds a rule or a speed it did not set. A read or a stop that could not read the capture's log says why at the pane's foot, and the list read before stays: it is never shown as a list of none. A capture an agent stops shows here as ended at the next read, its list kept.
- **By Host**, the default, and **By Time** in the pane's More menu order the list wherever there is one, a capture that ended and one through a person's own proxy too: By Time is flat, oldest first, and follows its end while the end is in sight. Failed stands flat by time either way. The order is the window's, while it is open.

#### Accessibility

- It shows what `check_screen` with `check: accessibility` finds on the screen shown, by kind, each kind counted. It is the same audit that names the contrast of the element under the pointer: one audit, never two.
- The screen is read while the pane shows, and audited once it has stayed the same for a second, as an audit holds the device's queue for seconds. A new screen is audited again, and **Check Again** audits the one shown.
- No audit runs during a recording, as a click would then be named by the screen it made, and the pane says so.
- An issue chosen is marked on the device's picture, as the element under the pointer is.

#### Links

- It opens a link on the device by `open_link`, the tool an agent calls, under the same policy: a web link, a universal link or App Link, or an app's own scheme. **Open Link…** (⌘O), in the File menu and in More Controls, shows it with its field ready, and Return sends.
- A second field names the app to open it in, filled with the app in front where the device says it is a person's own, and checked against the server's list of apps. An iPhone opens a web link with none named in Safari, and any other link only in a named app; elsewhere an empty field leaves the choice to the system, which under `--allow-apps` must pick an allowed app, as `open_link` holds it.
- A call's link a person sends, `tel:` or `facetime:`, is theirs and asks nothing, where an agent's asks the person. A link a person sends is no agent's: the capsule does not say an AI client drives, and Activity does not list it. The first one opens a session on the device, as an agent's first call does.
- Its answer comes as it goes, and a refusal is shown whole, with what to do in a person's words where the hub has them, in English and Turkish. A hint the tool gives an agent, to change a call and make it again, is not shown.
- The links opened stay for that device, the last eight, newest first. Under them stand the links the app in the app field opens, as `open_link` `links` lists them, with each kind and a domain's state. One chosen stands in the field, a filter's `*` left for a person to fill.
- A simulator asks before an app's scheme first opens it, and the answer says so, as nothing has opened until a person answers it in the window.

#### Push

- It sends a push to an app by `send_push`, the tool an agent calls. **Send Push…** (⇧⌘P), in the File menu and in More Controls, shows it, and it asks the tool each time what this device takes.
- Each type the tool lists is offered; one the device does not take stands with why, and cannot be chosen. The fields follow the type, and **Payload** starts from the tool's own template for it, sent in place of the fields.
- The app is the one in front where the device says it is a person's own, or the one typed. Its types are asked again once a person is done typing one, as an Android app's build may take another route.
- Return in a field sends, and the answer comes as a link's does, a refusal whole.
- After `appdyno push setup` has stored APNs or FCM credentials, a route through them can take a token the app does not print: a field under the route, with the kinds of token the routes use, the chosen type's first. It is hidden as you type and kept for that app for this session only, as the pane says. Nothing shows it again, logs it or writes it down, and no tool an agent calls can reach it. A push of that kind then uses it.

#### Device

- It sets the device's conditions by `set_device`, the tool an agent calls: dark mode, text size, the language, reduce motion, increase contrast, reduce transparency, animations, the screen reader, a colour filter, show borders, a clean status bar, Liquid Glass's opacity, StandBy, the network's speed, Wi-Fi, mobile data, airplane mode, a proxy, the battery, on an emulator by a level or a word such as `unplugged` or `overheat`, Doze, Battery Saver and the display size, Default or Tablet, on Android, an emulator's sensors, as `light 250`, the thermal state and the fold; a location, as `set_device` `location` sets it, or with **Route…** a GPX route picked from anywhere on this Mac, played at its own times; and Face ID or a fingerprint, an incoming call, answered with **Answer** and ended with **End**, and a text message where the device takes them. A message with no words of its own says "Sent from the window", in the window's language.
- Each control shows what the device reads, asked again each time the pane shows. What this device cannot do stands disabled with a short reason in a person's words, such as "This device does not fold.", where an agent is told the driver's; a reason the window has no words for is shown as the driver gives it. A condition the device has none of has no row, as Liquid Glass on Android or Doze on iOS; one its platform has none of has none from the moment the pane shows, before the device is read.
- On a phone, Wi-Fi, airplane mode, mobile data and the proxy stand disabled as well, as each can cut the hub's link to it, over Wi-Fi or by adb over Wi-Fi.
- A change goes into the one record an agent's changes go into, and a dot marks what was changed here. **Put Back All** puts back what `set_device` `restore` puts back, and leaves what a running agent changed to that agent.
- **Presets** offers the presets saved on this Mac, an agent's among them: **Apply** sets the one chosen by `set_device` `preset`, so each of its conditions goes into that record and back with the rest, and the answer names what was skipped and why. **Save Current** saves what is changed now on the device, as it reads, under the name typed, for the window and an agent alike. On a phone a preset that holds Wi-Fi, airplane mode, mobile data or a proxy is refused whole, as those rows are.
- **Certificate**, under the proxy, puts a CA certificate on the device by `set_device` `certificate`, as an agent's call does. **Choose File…** takes a PEM or DER file from anywhere on this Mac, and **Capture's CA**, offered while appdyno's proxy captures on the device or runs beside a simulator's probe for its app's web views, that capture's own CA. A sheet shows whose it is, its days and its SHA-256 before anything is done, with **Cancel** first. **Trust** is the yes the tool asks for: only the certificate shown, by its SHA-256, goes on, read from a copy of the certificate alone that the window keeps in the state folder until the tool has read it. While one put on from here is trusted, the row wears a badge with whose it is and offers **Take Back**; Put Back All takes it back too. Where appdyno puts none on, on a phone or an emulator without root, the sheet gives the steps a person takes on the device, with **Show in Finder** to send the file to it, and trusts nothing; for the capture's CA the file is a copy of the certificate alone, as its key stands beside it.
- What the window changed goes back when its device leaves it, the window closed or another device chosen in the hub, and the hub ends only after that.

#### Views

- It shows the app's own views in 3D, as `read_screen` `views` reads them, the call an agent makes: on a simulator by the view probe, which **Start With the View Probe** puts in the app in front by starting it again, and on Android from the system's dump of the activity in front. An iPhone gives no views.
- Each view drawn is a plane at its frame, lifted over its parent and over every view drawn before it that it covers, and its edges are lines. The screen's own view, and each view that holds no other, is cut from a screenshot taken with the read; a view that holds others is its outline alone, as is one that holds nothing and covers nearly all of the screen, which is most often a clear layer over the rest, as the container of iOS 27's floating bars is. A drag turns the views, up to 85° about the vertical and 70° about the horizontal, and **Spread** sets how far apart the layers stand.
- The camera has no perspective, so a click on views faced straight chooses the view the read draws at that point, at any spread: the last drawn there. A click again at the same place chooses the view behind the one chosen, and so on through all that are drawn there, so a clear layer in front holds nothing back.
- A view chosen, by a click on its plane or on its row, is marked on the device's picture, as an Accessibility issue is, and stands whole under the list: its class, id, words, frame, alpha and controller, then the constraints that place it, the lines `read_screen` `views` with a `selector` gives an agent, such as `leading = superview.margins.leading + 16 @1000`. A view SwiftUI lays out says it has none. On Android the card is headed Layout parameters, and shows the layout parameters that read gives an agent there, such as `start = parent.start + 10dp`, or that the app is no debuggable build, which alone they are read from inside. Where the screen changed since the read, the pane says so and shows nothing of another view.
- On a SwiftUI screen it shows the hosting views and the UIKit views SwiftUI is built on, and on iOS 27.2 none of SwiftUI's own text and shapes, as `read_screen` `views` gives an agent: `read_screen` has their words.
- On Android, a Compose screen of any build shows Compose's nodes from the screen's elements, each under the view that holds it, by its role and at the element's place, as `read_screen` `views` gives an agent; where that view is not found they stand apart, with a note.
- **Copy Picture** puts the view chosen on the board, cut at its frame from the screenshot the views were read with: what `take_screenshot` `ref` gives an agent of an element of the screen.
- The views are read as the pane shows and on **Read Again**, and nothing is read while it is hidden or a measure runs. **Start With the View Probe** is refused while a recording or a measure runs, as a restart of the app would not be in it. To a screen reader the 3D is a picture, and the list says each view in words.

#### Data

- It shows the files, preferences and SQLite databases of the app in front, where it is a person's own, as `transfer_files` `list`, `prefs` and `sql` read them, the calls an agent makes: on a simulator, an emulator, a debuggable Android app on a phone and an iPhone app signed for development. The app it shows stays while it stops for a write, and what it opens, sets, pulls or pushes is that app's: it reads the app in front again as it shows and on **Read Again**, and a change it names for an app it no longer shows is refused.
- **Files** is the app's container as a tree, each folder with what its files come to, and a folder chosen opens under itself. A file chosen is shown: a picture as itself, a plist as XML, JSON and other text as they are, their first 64 KB, and a database by its tables; a file past 32 MB is not copied to be shown, and Pull to Desktop is what takes it. **Pull to Desktop** copies the file or folder chosen, or the whole data, to a new folder on the Desktop; **Push a File…** puts a file of this Mac in the folder chosen, asking first where it would take the place of one of the app's; **Reveal in Finder** shows a simulator's container, which is on this Mac.
- **Preferences** lists each file's keys with their types and values. A key chosen is set in its own type by **Set**, or removed by **Remove…**, which asks first; the app is stopped first, as an agent's write stops it, so neither is done while a recording or a measure runs. Under **Not read** it names what it does not read, as a DataStore file or encrypted preferences, and it says where the app has no preferences file. A person's edit is theirs and stays: it is not written down to be put back, as an agent's is. On an iPhone a preference is read and never written, and the pane says why.
- **Databases** lists each database's tables with their rows. A table chosen shows its first 50 rows, and a `SELECT` typed in its field runs on the database of the table chosen, or the only one: each read from a copy on this Mac and never written back.
- A value that looks like a token, a secret or a password is hidden as an agent is given it, and the pane says how many it hid. **Show Real Values** shows them in this window alone, until the pane hides or the window closes, as Copy as cURL with Real Values does.
- An agent has each of these but what is a person's on this Mac: Reveal in Finder, which opens Finder, and Pull and Push of one file, where an agent's `pull` and `push` move the whole data and `push` asks first. A key the app does not have yet is an agent's to add, by `prefs` with a new `key`: the pane edits the keys there are.

## Live numbers

**Show Performance** (⌥⌘P) opens a card for each measure beside the device: frame rate, jank, frozen frames, CPU, memory and network, each with its last minute as a line, and a state in words and a symbol as well as a colour. Nothing is read until it is open, nothing after it closes, and nothing while the window is hidden, minimized or covered. They are the app in front, named beneath them, and are marked as read with a stream running, as `perf_*` marks a mirrored device.

A device gives each second what its own measures read, by the same readers `perf_*` uses, and its memory every five seconds, as that is the heaviest of them. A reading only looks: a screen a person turned off stays off. What it cannot give is a dash with the reason, and never a 0. Where a device counts no frames, the frame rate is what the window itself shows, and a still screen says Still. A frame rate has no right value, as a screen draws what it has to: it is judged only by the share of its frames that came late, and where late frames are not counted it stands with no verdict.

| device           | frame rate    | jank, frozen               | CPU, memory, network |
| ---------------- | ------------- | -------------------------- | -------------------- |
| simulator        | the window's  | only under the frame probe | read                 |
| Android emulator | the device's  | read                       | read                 |
| Android phone    | the device's  | read                       | read                 |
| iPhone           | the display's | no                         | CPU and memory       |

An iPhone's frame rate is its display's, with a mirror alone keeping it near 20, and says so beside the number. Its runner can tell only of the app it was given, so a window asks it of each of a person's apps, and asks again every five seconds to follow them: one call while the same app stays in front.

A simulator needs no runner for any of this: it reads the app in front by its read helper, and the home screen is measured as any app is. A device that cannot say what is in front without its agent starts it when the cards open, and they say so until it is up.

**Performance**, in the Inspector, keeps the same readings for as long as ten minutes of being shown, and takes a real measure of the app in front. **Measure Launch** is `measure_performance launch` and **Measure Scroll** is `measure_performance scroll`, as an agent calls them, with their defaults: the app restarts, and the run is kept with every other. The window's picture holds still while it runs, under "Paused while measuring", and a touch goes nowhere; it comes back when the measure ends or fails, so no mirror stands behind the run. **Open Dashboard** writes the page of every kept run and opens it. Readings stop while a measure runs, as they would reset what it counts. A measure holds the device as an agent's session does, and is refused by name while something else holds it. What is the system's, such as a home screen, is not measured.

## Recording a flow

**Record Flow** (⌥⌘T) writes what a person does on the window as a flow, the file `run_flow run` replays. The **Flows** pane opens beside the device and lists each step as it is written. A second press stops it and saves it to the Desktop as `<device> <date>.flow`, and closing the window does the same, as it does for a movie.

It writes what a person meant, by the element and not the place. Each click is named by the selector a tool would use on the screen that click landed on, by the rule of `run_flow record`, so that a flow made on one device runs on another of the same app wherever the selector holds.

| on the window                                                                  | in the file                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a click                                                                        | `tap id=submit`                                                                                                                                                                                                                   |
| a double click                                                                 | `double_tap id=submit`                                                                                                                                                                                                            |
| a hold, a right click                                                          | `long_press id=submit`, with `durationMs` if it is not the usual 0.8 s                                                                                                                                                            |
| a drag, a wheel, two fingers                                                   | `swipe up`, with a target only where one from the middle of the screen would move something else. A wheel's notches are one swipe. Swipes that reached what is clicked next become `scroll_to`, which holds on any size of screen |
| typing, a paste                                                                | `type "Ada"`, with `replace` if the field was empty, as what was meant is that it says this, and `submit` if Return ended it. Delete takes back a letter                                                                          |
| typing into a password field                                                   | `type "${PASSWORD_INPUT}"` and `secret PASSWORD_INPUT`: the text reaches neither the file nor the recording on disk                                                                                                               |
| typing where no read shows a field                                             | `type "${TYPED}"`, and the window says so: such a field may be a password's                                                                                                                                                       |
| clicks on the device's own keyboard                                            | no taps: a `type` of what the field came to, read from the field, or for a password its name                                                                                                                                      |
| Home, Back, a button, a key                                                    | `press_key home`, and a key held down is `count`                                                                                                                                                                                  |
| Launch and Quit in the Apps pane                                               | `launch`, `stop`                                                                                                                                                                                                                  |
| a drag along no axis, or after a hold                                          | `drag id=card to="540,1700" holdMs=600 durationMs=400 screen=1080x2400 !coordinates`: where it was let go is a place, as what lies there may be what was carried                                                                  |
| Rotate Left, Rotate Right                                                      | `setting orientation landscape_left`, once the app turned with it                                                                                                                                                                 |
| a send in the Push pane, a link in the Links pane, a change in the Device pane | the step an agent's call of the same op writes: `push alert title="Order 42"`, `open_link`, `setting`, after what was being typed                                                                                                 |

A flow starts with `launch` when a person's own app is in front, which brings it forward and restarts nothing, so that another device has a way there. A recording starts where the app is: on a screen deep in it, a replay must start there too.

A recording drops nothing without saying so. What has no step (a pinch, a wheel along no axis, Quick Settings, Page Up and its kind, an app removed) is said in the window at that moment and written as `unrecorded`, which stops a replay there rather than go on without it. A place nothing names, or a finger coming on from the edge, is written as coordinates, marked `!coordinates` with the size of screen it holds for, and the window says so. Both stand in the pane's list with why. A measure restarts the app, so it is refused by name while a recording runs.

**Which screen a click means.** A click is named by the screen as it was just before the click. By the time the window hears of a click, the device has already begun to react. So while a recording runs or the pane is open, the screen is read all the time, beside touches: a touch has left for the device before anything here hears of it, no read starts with a finger down or for 100 ms after, and a read takes at most half of the time. A click takes the newest read since the last input, else the one under way. A hover asks the device nothing. Nothing is read with neither in use, nor while the stream is down or a measure runs. Such a read is a look: it wakes no dark screen and opens no lock, as `tree` does for a tool.

**Under the pointer.** With the Flows pane open, the pointer over the device shows the element under it, marked on the picture: its role, words, ref and id, what a click there would write, and what `check_screen` says of its contrast, read once per screen. An audit waits for the pointer to rest, may start a simulator's runner, and the pane says it is reading until it is done. No audit runs during a recording, as a read waiting behind one would come after the click it was to name, and the pane says so. What a click on the device does is chosen there: it **Touches** the device, **Copies** the element's selector, or **Asserts**, which adds a check to the recording and touches nothing: `assert id=result check=text equals="Sent: Ada"`, or `assert text="Bilgiler"` where its words are what names it.

**Naming a step.** A step clicked in the pane's list takes a name, as `checkout.submit`, in a field under the list: a measure keeps the step's numbers by that name wherever it moves (see [A journey, measured and gated](../guides/flows.md#a-journey-measured-and-gated)). While a recording runs, the name goes on the step recorded; once it is saved, on that step's line of the file, as `as=checkout.submit`, every other line kept as it was. A name is checked as a run checks it, in the whole flow, the files it runs and its setup and teardown counted: one that is no name, or one another step has, is refused, saying why, and nothing is written. An empty name takes the step's name off.

The recording is the one `run_flow` keeps, a file per device. So `run_flow record` from an agent or the command line takes a person's clicks too, and a window's recording takes an agent's calls, each in the order they came. A flow's `stop` and `save` work on either.

## The hub

`appdyno hub`, which takes `--focus` and `--allow-devices` as `mirror` does, is one window: every device this Mac can reach in a sidebar, phones first, then a section of simulators and one of emulators, each with what runs first and every one shut down beneath with its Start, and the one chosen live beside it, controlled right there. A section of more than eight folds at its header, and stays as you left it. Where Xcode or Android's tools cannot list a kind, as with no Xcode selected, its license not agreed to or no runtime installed, its section says why and what to do. Only what stands in the window streams, and a phone starts only when a person chooses it: a simulator or emulator already running may show at once, and no choice is kept from one launch to the next. A device chosen again shows the picture it last had at once, dimmed under Connecting, and takes no click until its stream sends a new one. The toolbar is the system's, with the same controls as a window of its own, and only what that device has. The Inspector is a click away, Performance first. Search takes what is folded too. The hub starts and stops what is virtual, and makes a new simulator or emulator from what this Mac has installed: its sheet asks what can be made as it opens, offers for each system only the models it runs, says in itself what went wrong, and starts the one made and chooses it. Where nothing can be shown, it says what to do next.

**AI Clients**, under the devices, lists every MCP client `appdyno install` knows, each as it truly stands. Connected is earned only by a real call: the server keeps each client's name, version, way in and last call, and nothing it sent. Add and Remove show the exact lines first and take a second click, and Undo takes back that one entry. Test runs what an entry runs, as far as its list of tools, and says what to do when it fails; it calls no tool. For a client in a browser it starts and stops `appdyno mcp --http`, in a process that ends with the hub, with the token hidden until asked. See [Connecting a client](../guides/clients.md).

**Help**, under AI Clients, or command-?, needs no network. It says what appdyno is, gives prompts by goal filled with the device and the app last in front, each saying what it does to the device, says what each panel and number means, and runs `doctor`. Its prompts to test a flow, find why the app got slower and compare two builds each offer Follow the Goal, which opens Goals. The app is the one the Performance pane last named, so a system app, or on a simulator an app opened after its stream began, leaves a prompt saying `my app`. Help, as AI Clients does, stands where a device would, so its stream ends, and the Inspector closes until a device is chosen. While it shows, the list of clients is read every 2 s, and nothing runs when it does not.

**Open in New Window**, in the More Controls menu, in a row's menu, or by shift-command-N, gives a device a window of its own, which is what `appdyno mirror` opens, by the same code: the hub shows that it is there, and can close it. A viewer that dies takes what stands in it, and the hub brings it back with the device it had. It comes back three times in a minute, and a fourth stops it.

### Connect a Phone

Where the hub has nothing to show, Connect a Phone stands in its place, and its sidebar row keeps it reachable later. It holds nothing up: every other part of the hub stays open while it shows.

It finds the phone in your hand by itself. The Mac's USB registry names who made what is plugged in, whatever the phone allows, and asks the phone nothing: an Android with USB debugging off is there before adb has heard of it. So adb is asked for only with an Android in hand, after showing Google's terms, and Xcode only with an iPhone. With nothing on USB it says so plainly, and that a cable that only charges shows nothing, so to try another.

The current step is one short sentence and a diagram, and it moves on as the phone's state changes:

| Phone   | Steps                                                             | How it ticks                                                                                                                                                                                       |
| ------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android | Get adb                                                           | `doctor` finds adb                                                                                                                                                                                 |
|         | Developer options, USB debugging                                  | adb hears of the phone. From a Mac these two are one state, so a person moves between them with Next                                                                                               |
|         | Allow USB debugging                                               | adb's state goes from `unauthorized` to `device`                                                                                                                                                   |
| Xiaomi  | USB debugging (Security settings), Install via USB                | `persist.security.adbinput` and `adbinstall` read `1`. Neither holds the phone up: a person moves on with Next where they do not                                                                   |
| iPhone  | Get Xcode, Trust, Developer Mode                                  | `devicectl`'s pairing and Developer Mode state                                                                                                                                                     |
|         | Sign the Runner                                                   | a runner signed for the phone on this Mac, by Build Runner or a session: where Xcode holds several teams, a person chooses one here first, and with none the step says to add an Apple ID in Xcode |
|         | Trust the Developer, only after the phone refused a runner for it | the runner answers                                                                                                                                                                                 |

Build number's place is named for Samsung, Xiaomi and Pixel, and any other maker is told where it may be. Developer Mode says before it that the phone restarts. A lock or a dark screen is said only when the phone can be read. On a phone that has not allowed this Mac nothing can be, so that step says to wake it. What a runner needs comes from `doctor`, with Build Runner beside it, and the team it is signed with: Use This Team keeps the one chosen, as `appdyno ios team` does.

A phone that gets ready while this place is on show, with no device on the stage, opens by itself. The stage makes room for one sentence on what to try, with AI Clients a click away, and the sentence goes by itself after 12 s. A phone that gets ready while a person is elsewhere gets its row and nothing moves, and of two phones the first opens and the second gets its row. A phone that was ready all along waits for its row or for Open, as any other does: a phone is touched only when a person works on it or chooses it. A phone under Needs You opens here, on its step. While this place shows, the phone is read every 3 s, and nothing is read when it does not.

### Goals

**Goals**, under Connect a Phone, is a goal a person follows from start to end on a device: Reproduce a bug, Did this change slow it down, and Turn this flow into a regression test, the three an agent asks for as MCP prompts (see [Connecting a client](../guides/clients.md)). A card opens its goal on the device chosen last, which runs in this window, with the app last in front. A slowdown is measured by a launch, a scroll of the list on the screen, or a flow file, and a regression test is made of a flow file a person picks. The device then stands with the goal's steps beside it.

A step ticks by what is on the device and in the goal's folder, as an agent's does, and never by a click: the app started again after the goal began, a flight recorder that runs, a recording open, a file that reads as a flow. The first step not done is the one to do now, with why, and whether a run of what it names on this kind of device is written down in [How the tools were tested](tools-tested.md), with its date, or it is only supported. A step the hub can do has a button that does it, with the calls an agent is given, through the device's window: Start It Again, Turn On the Flight Recorder, It Happened, Run It Again, Review and Share, Compare, Find Why and Run Twice. Record and Save the Steps are the Flows pane's own Record; Keep Them, Leave It So and Copy are a person's word, and Copy takes the command for CI, as it runs from the top of the repository, to the clipboard. Review and Share writes the folder's page, as `record_session` `write` does in a reproduction's folder, and opens it with its Share. A click on a step's button is no yes to what its calls would lose: a flow's `fresh clear` that Run It Again or Run Twice runs is asked in the window's own question, Allow Once or Deny, and a no, or no answer in 2 minutes, clears nothing, stops the step there and says so; a run that was refused so is no replay and no pass of the goal's. One step is done at a time on a device, the one under way says so, and a goal opened with no app takes the one in front, where it is the person's own. A step worked on in a pane of the Inspector also has a button that opens that pane, as Open Flows for Record what you do, and steps are done in any order. While a goal that reproduces a bug is open on the device and has no `repro.flow` yet, the Flows pane's Stop saves the recording there, and says so in the bar; any other recording it saves goes to the Desktop, and none is written over. A place chosen in the sidebar while a goal is open on the device leaves its stream running behind the place, so the goal's flight recorder and recording go on, and the device comes back as it was; another device chosen, or the window closed, ends them, and a recording the window's end stops is saved to the Desktop, never as `repro.flow`. What came of a step, as a replay that did not reproduce, stands under it. A device has one goal open at a time, whoever opened it, so a person sees an agent's steps tick and an agent sees a person's. A card asked for over another goal says which is open, and offers to close it and open this one. Close Goal closes it and turns off the flight recorder its step turned on in this window, and Show Folder opens its folder once a step has written there. While a goal's steps show, they are read every 2 s, and nothing is read when they do not.

### Tools in the hub

Tools runs what appdyno does at a terminal, each row the very command, run by the hub as a terminal would run it, with no second implementation. Nothing a window sends becomes a command by itself. A row ends in a person's sentence, with its device, how long it took and its page. The command and all it said stay behind Show Details, so that no device id or temporary path stands in the way. A row that lacks an app, a device or a folder stands dimmed, and what is missing is said once, at the top. Stop is Ctrl-C to all the command started, so a flight recorder saves what it holds, and a test run puts back what it changed on its devices. Only Ctrl-C reaches it, as a second signal would reach what puts the changes back, and it has 25 s to end its own way before it is ended; so has a command whose hub closed under it. The gate's row goes by what the gate printed and not by its exit code, which is 1 for a regression, for a change it could not judge and for too few samples alike: a regression is red, what it could not judge is orange, and only a clear answer is green. A baseline short of runs is saved and says so.

| In the hub                                            | Command                                                                                                                                        |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Save as Baseline, Compare with Baseline, Find Out Why | `perf baseline`, `perf compare`, `perf why`                                                                                                    |
| Measure Everything                                    | `perf survey`                                                                                                                                  |
| Run Flows                                             | `test`, with its artifacts in the folder chosen                                                                                                |
| Boot the Pool, Shut Down the Pool                     | `pool up --ios N --android M`, with `--from` for a kind the pool has none of, `pool down`                                                      |
| Remove the Pool, after its sheet's yes                | `pool remove --yes`                                                                                                                            |
| Run Flows in Lanes, as its sheet asks                 | `test --parallel`, with `--device pool:ios:N` or each device ticked, `--each-device`, `--shard`, `--measure`                                   |
| Timeline, Flight Recorder                             | `timeline`, `flight`                                                                                                                           |
| Measure Around, until Stop                            | `measure --until-stopped`, its folder in the state folder: your own tests run wherever you run them                                            |
| Dashboard                                             | `perf dashboard`, and it opens                                                                                                                 |
| Get Trace Tools, outside the app, Get adb             | `tools install`, `tools install adb --accept-license`                                                                                          |
| Pair for Wi-Fi, Forget Pairing, in Connect a Phone    | `pair`, `pair --forget`                                                                                                                        |
| Add to All AI Clients                                 | `install --dry-run` first, then `install --yes`                                                                                                |
| Add to PATH, Take off PATH                            | `path`, `path --remove`, from the app only                                                                                                     |
| Check for Updates, Update                             | `update --check`, `update`                                                                                                                     |
| Use This Team, in Connect a Phone                     | `ios team <id>`                                                                                                                                |
| Build Runner, in Connect a Phone                      | `ios build`                                                                                                                                    |
| Run Again, Share…, on a run's page                    | the command the page shows for the file chosen, into `appdyno-again`; `test share --zip` with what is ticked, into this Mac's temporary folder |
| Report a Problem…, in Help                            | `record-session bug write`                                                                                                                     |

Measure Around puts nothing on the device and opens its page at Stop, with what the app did meanwhile, its crashes and what its own log marked. On Android, showing Tools ends the chosen device's live view, and appdyno's agent on it, left up and idle, lets go of the device's one UI automation about 3 s later (2.8 and 2.9 s on an emulator), which UI tests need for themselves: start them after that, and show the device again only after Stop. Or measure from a terminal with `appdyno measure -- <command>`, which also reads the cases the runner prints.

Tools' Pool is appdyno's own simulators and emulators for lanes (see [The pool](../guides/flows.md#the-pool)), as `pool status` says them: each device, running or shut down, free or held and by whom, who waits in line, and this Mac's free memory, load and cores. It says that Xcode and `xcrun simctl list` show the pool's simulators, as `appdyno-pool-N`. While Tools shows, the pool is read every 2 s, and nothing is read when it does not. Boot brings each kind to the count beside it, which until a person sets it is one more than runs of a kind the pool has, none of a kind it has not, and one simulator for a pool of none; for a kind the pool has none of it copies the simulator or emulator chosen in the menu beside it, one shut down, the device chosen last where it is one. Past this Mac's room the row says the numbers, and Boot Anyway adds `--force`. Remove asks first, in a sheet that says how many devices go with what their apps hold, and only that sheet's Remove runs `pool remove --yes`; nothing else in the hub or over MCP removes the pool. Run Flows in Lanes asks in a sheet: the folder, lanes on the pool's simulators or emulators, as many as it has or fewer, or on devices that run, ticked, every file on each where asked, a shard, and the files tagged `perf` measured after the lanes. While it runs, each lane's newest line stands under its device, a lane of the pool under its number until it has leased one; at the end come each lane's boot time and the host's lowest free memory, and the run's page opens on the run page, passed or failed.

Elsewhere in the hub: Doctor is in Help, the sidebar has `devices`, making a new simulator or emulator as `manage_simulator` `create` makes one, by New Simulator…, New Emulator… and Create an Android Emulator, which asks first and fetches Google's emulator and an image where there is none, and starting and shutting one down, and AI Clients has `mcp --http` and each client's `install`.

New Simulator and New Emulator list what `manage_simulator` `systems` lists: under the name and model, the runtimes or images on this Mac, each with the disk it takes, under the disk free; and in the menu of systems, those that can be downloaded too, each marked with its size, before those here, the newest of which is chosen. Chosen, one to download says how large it is and where it comes from, from Apple as Xcode's Settings › Components downloads it, or from Google with the terms the press accepts, and Create becomes Download and Create, which downloads it with a bar that fills as it comes, then makes the device and starts it. Cancel stops the download, which leaves nothing of it. A download the disk has no room for is refused there, in the sheet. The sheet downloads as it makes one, where `manage_simulator` `download` downloads alone: a runtime or an image downloaded in the hub is one more to choose next time.

Left out on purpose, as they are for CI or scripts, or belong to a session:

| Left out                                                                                                                        | Why                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `bench`                                                                                                                         | Times a driver against others on a quiet machine: for this project's own numbers                                                 |
| `perf comment`                                                                                                                  | Writes Markdown for a CI to post                                                                                                 |
| `perf budget`                                                                                                                   | Budgets are a file kept with the code, read by `perf compare`                                                                    |
| `perf reference`                                                                                                                | Needs the baseline's build put back on the device: a step of a script                                                            |
| `perf functions`                                                                                                                | Takes two kept profile ids, which a person has no list of here                                                                   |
| `perf prune`                                                                                                                    | Kept traces are pruned by themselves                                                                                             |
| `record-session report`                                                                                                         | Written from a session's own steps, so it belongs to an agent. Timeline, Flight Recorder and Dashboard each write their own page |
| `mcp` over stdio                                                                                                                | What a client starts for itself                                                                                                  |
| `version`                                                                                                                       | `update --check` says it                                                                                                         |
| Flags such as `--junit`, `--format`, `--retries`, `--tag`, `--env-file`, `--param`, `--share`, `--measurements` and `--allow-*` | For a pipeline, and each has one sensible default here                                                                           |
| Single operations such as `tap-screen` or `read-screen`                                                                         | The device's window does these by hand, and a client by its tools                                                                |

## Two devices

A device an agent holds is marked on its row of the hub's sidebar, by the name its client gave it with `use_device` `as`: **Held as android**, and **Held as ios, the default** for the one its calls act on where it holds more than one; a device another command holds says which, as **Held by appdyno test**. **Window**, **Side by Side** opens each running device held beside the hub, by an agent or another command, in a window of its own, up to 4, and lays them out in a row across the screen; a window already open on one opens again in its place. It mirrors no touch: each window is driven by itself.

**Show Beside This One**, on a row of the hub's sidebar, splits its window between two devices: an iPhone and an Android phone, or one build on each of two devices. `appdyno mirror --device A --device B --pair` opens the same as two windows side by side from one process. Closing one leaves the other on its own. A window already open on either closes first.

A touch on either window goes to both. It waits for both screens to be read, so that what it means is read as it was before it landed, and then goes to both at once. That wait is what **To both** costs: a read took 30 to 60 ms on a simulator and an Android emulator, and on two phones the wait comes to 150 to 250 ms. On the other device it goes to the same thing, by id or by words, and to the same one among those called alike, as two devices rarely have a thing in the same place. A finger on nothing with a name goes to the same place, and a drag keeps its length from where it landed. Keys, text and the window's device controls go to both.

Each device says where a touch goes, and what became of it. The subtitle says **To both** with an edge of the accent's colour around the device, or **Here only** once the link control is off, and a ring shows where a touch landed on each screen. Where it failed the device's edge goes red and the subtitle says why, until a touch lands: "No Send here" where that device has no such thing, and nothing else is touched, "iPhone 17 Pro is not live", "That did not land". A drag that begins on such a thing goes on from the same place, as it means no one thing. In the hub's window, whose bar speaks of one side, each picture says under it whose it is and where a touch goes, or what failed, in red, and the sidebar chooses the device whose bar is up.

**Measure Journey…** in Performance measures a flow as `run_flow` `run` with `iterations` does, a first run left out and five kept, in the same store: `compare_performance` gates it, and the dashboard has it beside every other device. A flow that names no app takes your app in front, so builds under two ids can run one file. On two windows it runs on one device and then the other, as two at once would load each other, and touches stay on their own window meanwhile. Each window then says how it stands: "97 % slower, 1641 ms there", and the step that moved most, by the rank test and the floor the gate uses for two conditions measured in turns, or "No clear difference". Every step's numbers are in the row's tooltip. A window where the journey failed says so in red, and the other has nothing to compare.

On one window the journey's row says what the gate made of it, in one of three colours: **No regression** in green, **Regression found** in red, or **Could not judge** in orange with why: measured under load or with a mirror running, runs that overlap too much to call it, too few samples, the flow's steps changed since its baseline, a baseline that does not apply, or none yet. The window's own picture holds still while it measures, so the gate calls a change seen there as it calls one from `appdyno test --measure` or an agent's `run_flow`. It is measured once. Where more samples would decide it, **Measure Again** measures it once more and judges both goes together, as `run_flow` `remeasure` does within one call; it is offered for one go, and not where no sample would decide it, a mirror running among them.

## Pointer and trackpad

| on the window             | on the device                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------ |
| click, drag, double click | a tap, a swipe, a double tap                                                                           |
| hold                      | a long press, for as long as it is held                                                                |
| right click               | a long press of 0.8 s, as an agent's is; on the frame or beside it, the Device menu                    |
| scroll wheel, two fingers | a one-finger drag: the device scrolls as it does for a finger, and the coasting is the device's own    |
| pinch on a trackpad       | two fingers either side of the pointer                                                                 |
| a drag from the bezel     | starts at the screen's edge, as a finger coming on from outside does: the edge gestures of each system |

A dot shows where the pointer touches, and two for a pinch. With no frame, a drag from the outermost pixel of the picture does the same as one from the bezel.

## The keyboard

A window never takes the keyboard by itself: not when it opens, reconnects or restarts, and not when an agent opens it.
A person's click gives it, or `--focus` at the first opening. A key that reaches a window without the keyboard goes
nowhere. A window an agent opened also holds all input until a person's click, and that click goes no further. What
is typed reaches the device and nothing else: no log, the Activity pane or `record_session` holds it. On an iPhone the runner turns off what XCTest would keep of each key, so that holds there too.

Typing goes through the system's own text input, so a dead key, an accent held down and an input method all work. ⌘V sends the Mac's text the same way, 4,096 characters at most, and the window says when it cut one short, as a long text goes one key at a time. A simulator types what a US keyboard has as keys and anything else by its pasteboard and command V, so an app may ask Allow Paste.

On an iPhone, typed text is sent by the runner as a string, so the phone's keyboard layout does not change it. The first letters start the runner, which takes about 3 s. Letters typed after a tap on a text field go once that field has the focus; if no field takes them within 6 s they are dropped, and the window says so.

A window takes its menu bar and Dock icon at a person's first click, not before: an agent's window changes nothing on a Mac until someone uses it.

## Sharing a device

A window does not claim the device, so it opens while an agent holds it. Its capsule says who is driving.
`--no-input` makes it a window to look at only, and `--allow-devices` applies.

The hub and any client on this Mac meet on one agent, whichever came first, and a client that asks for the window of a
device standing in the hub is told it is open. That holds across builds too: a hub left open through an update keeps the
agent it started, and what starts later uses that one until the hub has closed.

A person's input always goes through, on a connection of its own, and it does not queue behind what an agent
does. `show_mirror status` tells an agent when a person last touched the window. While calls come, the window says an agent is driving. Its Activity pane lists each call: time, tool, how long, its result, with
typed text by its length and secrets hidden, by the code `record_session` uses. It reads
`activity/<serial>.jsonl` in the state directory: no socket, across processes.

A prompt that only a person can answer (Face ID, Touch ID, a fingerprint, a passcode, an Apple Account or a Google Account
sign-in, Allow Paste, a VPN, a profile, a purchase) is said in the answer that read the screen: `needs a person: Face ID`.
Some are known by the ids of the system's own views, in any language: Android's biometric prompt and credential screens,
Google's sign-in, which adds an account to the device, and the Apple Account sign-in in iOS Settings. The rest are known by
the words of the system's alert: Face ID and Touch ID by their names, and a passcode, Allow Paste, a VPN, a profile and a purchase by English and Turkish words only, so in another language those say nothing. A prompt an app draws itself, as Safari's before a profile downloads, is not among them. A device locked behind its
passcode is refused `DEVICE_LOCKED`, and the person is told that it waits for a passcode. The person is told too, unasked, once a prompt: a window on the device shows "Waits for Face ID" with a sound for 15 s after the prompt was last seen, and with no window a notification names the device. The same prompt seen again within a minute of its last sight says nothing. `--quiet` on the server, or the hub's Notify When a Device Waits for You in its appdyno menu, turns these off; the answer is the same either way. `ask_person {reason, timeoutS}` puts a banner on the window with a sound, a Dock bounce and "I'm Done", with no sound or bounce on a server run with `--silent`. With no
window, a sound and a best-effort notification of the reason, neither on such a server, and it waits for the screen to change. It answers who ended the
wait, or that no one did. It waits 300 s by default, and at most 3,600. Over MCP a call answers within 45 s of its start, as a client ends a
request at 60 s: still waiting, it is refused `TIMEOUT`, saying the request stands for the rest of that time, and `ask_person` with the same
reason goes on waiting for it, with nothing asked or sounded again, and takes what the person did meanwhile.

`perf_*` on a mirrored device gets the noise mark `mirrored`, which holds a run out of a gate as high load does:
a stream runs an encoder on the device.

## Privacy: a window shows the whole screen

A mirror shows what the screen shows: `record_session` paints over secrets, and a window does not. Neither do **Save Screenshot** and **Record Screen**: what they save is the screen as it was, passwords in plain fields included. The agent's token goes to a viewer by its stdin, never by its arguments.

## The size of a phone's picture

`--quality auto`, the default, takes the largest size that keeps up with a person, judged by how long the encoder takes on each run of motion. A phone whose encoder keeps up stays at its display's size; one that falls behind goes to a smaller size, and the next stream starts there. It stops at the smallest size a person can read, 1.12 pixels of picture for each dp of the screen, and says the device cannot keep up. A size can go back up: after 30 s, three runs fast enough for the next size up take it there. `--quality high` and `standard` keep the display's size, and a size asked for is that size.

## Stated limits

- An iPhone is experimental: it rests on undocumented services, which may change.
- An iPhone's lock screen: a swipe sent to it does not open it. Home does, from the window's controls.
- The window does not yet show a secure Android window's content, as no shell can have it from Android 12: it is black, with the status bar still there. Not run on Android 12 and 13, or on 10, for which no image is here.
- On Android, Compose's nodes in the views come from the accessibility tree: layout-only composables and merged children are not there, and a release build names no composable.
- The frame's Action button and Camera Control are drawn and do nothing: no input is known that presses them.
- `auto` on a phone starts at its display's size and changes it, once, on the first motion that shows the encoder falling behind, so a person may see the picture restart on their first touches. `--quality high` and `standard` keep the display's size.

Recording a flow:

- A swipe keeps its direction and not its length: a replay's goes 40 % of the screen. What it reached is kept, as `scroll_to`, where a click or an assertion came next.
- A step is written when input leaves for the device, so what a device then refuses, such as a paste into an iPhone's secure field, is in the file as though it landed. The window says the refusal.
- A flow goes to the Desktop under the device's name: rename it there. Steps cannot be taken back in the pane: a flow is a text file, so edit it.

## Wi-Fi

A cable stays the default. The network is a person's choice, made once for each phone.

| device  | pairing                                                                                      | a window                                                     |
| ------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Android | Wireless debugging, Pair device with pairing code: `appdyno pair <address> <code>`, as shown | a device like any other: `appdyno mirror --device <ip:port>` |
| iPhone  | on its cable: `appdyno pair --device <udid>`, with nothing asked on the phone                | `appdyno mirror --device <udid> --wifi`                      |

The window's title says it is on Wi-Fi, and a note says what that costs. An iPhone takes the lower mode unless
`--quality high` asks for the other.

An iPhone's pairing goes over its pairing service on lockdown, `com.apple.dt.remotepairingdeviced.lockdown`, which the
pair record opens: the trust a person gave the cable carries it, and no Trust question appears. Run again, a phone that
proves it still knows this Mac is left as it is, and one that forgot this Mac, or a pairing here that cannot be read, is
paired anew the same way. Shown on an iPhone Duo and an iPhone 13 Pro Max, both on iOS 27.2.1, with their cables in: no
Trust question in the phone's own log, a second `appdyno pair` saying the two are already paired, and a tunnel by the
phone's Wi-Fi address that read the phone's model and version.

A phone that does not offer that service is paired inside a tunnel of ours, and asks a person. There "Tap Trust on the
phone." is said once the phone says it has asked, and not before. iOS shows that question only on an unlocked screen
that is awake, and it goes when `appdyno pair` stops waiting, after two minutes; the refusal then says the question is
gone and to pair again with the phone unlocked in hand. A phone that asks no one within 8 s is said as that, with what
to try.

All of it is in the hub too. Connect a Phone has a card, Without a Cable, for a phone on a cable: Pair for Wi-Fi runs the
same `appdyno pair`, for an iPhone at a click and for an Android phone with the address and code it shows. Forget Pairing
runs `appdyno pair --forget`, which takes this Mac's half of an iPhone's pairing. appdyno knows no request that asks
the phone to drop its half. A person clears it on the phone, under Settings, Developer, Clear Trusted Computers, which
takes this Mac's trust of the cable too; that it takes this half as well has not been tried. An Android phone's pairing
is forgotten under Wireless debugging on the phone.

One phone is one row, as it has one encoder. On a cable it goes by the cable, and a name adb found on the network is left
out while that phone has its cable. Without one the same phone stands in the list by Wi-Fi, and the bar over it says so:
"Live · Picture 60 fps · Wi-Fi". An address says nothing of whose it is, so a phone reached by `adb connect` keeps a row of its
own. An iPhone paired for Wi-Fi stands in the list with no cable, from what is on this Mac and with no look at the
network, and its window says if the phone is not there. It goes by the network with no `--wifi`, as it has nothing else.

A network that goes leaves no end to read, so silence is what tells: past it the last picture dims and the window
says `waiting not-connected`, as for a pulled cable. Measured on an emulator reached by address through a relay that
goes silent: said within 7 s of 20 s of silence, live within 1 s of the return, by itself.

Wi-Fi costs time: on an Android phone a touch takes about twice as long to show as by cable, and an iPhone's picture is less steady. [Wi-Fi, as run](mirror-internals.md#wi-fi-as-run) has the measures.

A window on Wi-Fi does not do these:

- An iPhone's pairing cannot be made there: on the network a phone refuses to start one, so it takes a cable, once.
- A phone must share this Mac's network: an iPhone is found by what it advertises there, and an Android phone needs Wireless debugging left on, which its Wi-Fi going turns off.
- An iPhone by Wi-Fi takes the lower mode unless asked.

## Left out, for now

Audio.
