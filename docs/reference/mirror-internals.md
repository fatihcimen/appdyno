# How the window works: the picture, the input and the wire inside

[Türkçe](mirror-internals.tr.md)

For whoever changes the window: how a device's picture and your input travel, and what was measured.

[The window and the hub](mirror.md) and [The Mac app in detail](mirror-details.md) leave out what is here: how the picture and the input travel, the wire between a window and its parent process, and what was run, on which device and at what load, to hold each claim. A load is the Mac's 1-minute load average. The phones named here are a Samsung Galaxy A52 (SM-A525F, Android 14), a Xiaomi (25078RA3EY, Android 16) and an iPhone 13 Pro Max (iOS 27.2).

## Where the picture comes from

The emulator's frame is RGBA in a file of exactly its size, top row first (the proto's comment says bottom up, and
a frame compared with `screencap` says not). Asked with no size or into a larger file, it answers every frame and writes
nothing. A guest that rotates draws sideways in a frame of the same shape, so the picture is stood up in the
viewer, with no new session. A simulator does the same in its surface, with no callback: its read helper says how the app in front is drawn, four times a second, so an app that does not turn stays upright on a turned device, and a touch is turned back on its way down. An emulator booted by `manage_simulator` gets `-grpc <free port> -grpc-use-token` beside `APPDYNO_EMULATOR_ARGS` (unless
those name `-grpc`). The port is the emulator's own, as adb's is adb's. The picture's file is `0600` in the state
directory and goes with the session.

Every picture goes to the window's display layer on the thread its source hands it over on, as a video's does, so that a main thread at work holds back none of its frames: a phone's, an Android phone's or an iPhone's, from its decoder's thread, and a simulator's or an emulator's surface from its source's own queue, wrapped as it is, with no copy. Only a picture of a new size or turn waits on the main thread, behind its layout, and it never covers one that came after it and went to the layer first: a screen that stops after a turn stands on its latest picture. A turn is laid out as it is told, as an iPhone's is read by a poll of its own and a still screen may send no picture after it. A new size is laid out with its first picture, and until that comes the window stands as it was, on its last picture: an Android phone's stream tells of a new size before its encoder has a frame of it, and on a Xiaomi turned by `set_device` the window had stood in the new shape on the old picture, letterboxed, for 156 to 359 ms of each turn, and 16 to 19 of 120 pictures of the window taken every 80 ms through three turns each way showed it so. Laid out with its first picture, none of 120 did, and the turn's first frame came 5.5 to 8.1 ms after its layout, as the probe counts them, on 2026-11-23 at load 3. A simulator draws again into the surface it gave, and each present gives the layer that surface again. On a Xiaomi scrolled while a picture of its window was written every 150 ms, which held the main thread past 50 ms 53 or 54 times in 8 s, every frame that came went to its layer, 38 to 43 a second as the probe counts them, where by the main thread 21 to 24 a second did and the rest were each replaced by the next before a tick, six runs each at load 2 to 6. The self test reads a stream's picture and an emulator's surface in the window's own image with the main thread held, and sees the layer take a simulator's present then, through the simulator's own source.

## States, and what tests each

What a window waits for is one table, `NEEDS` in `packages/core/src/mirror/need.ts`, which the window's banner, `show_mirror status` and a refusal use.

| what happens                  | tested by                                                 |
| ----------------------------- | --------------------------------------------------------- |
| device gone mid-stream        | an emulator killed under its stream; hand-run for a cable |
| simulator shut down           | a simulator shut down under its window                    |
| screen off                    | emulators and the Xiaomi                                  |
| encoder fails                 | agent unit; `failFirst` on emulators and the Xiaomi       |
| decoder fails                 | viewer self test; session unit                            |
| viewer dies                   | SIGKILL on each kind; session unit                        |
| parent dies                   | SIGKILL of `appdyno mirror`, then `dumpsys`               |
| agent stops                   | `shutdown` on emulators and the Xiaomi                    |
| Mac sleeps, wakes             | session unit; hand-run                                    |
| window covered                | viewer self test                                          |
| rotation, fold                | emulators; a simulator's by a suite, touches included     |
| second window on a device     | parent unit; two runs on the Xiaomi                       |
| several devices               | parent unit; three devices with one killed                |
| no compiler, no window server | session unit                                              |

## An iPhone

Everything that speaks to a phone's services is in `packages/driver-apple/src/phone-stream/`, with one way in: delete
that folder and the rest builds and passes its tests, an iPhone keeps its runner, and its mirror is refused as
`no-phone-stream`. A test holds that nothing else reaches into it.

It makes its own tunnel: `usbmuxd`, lockdown with this Mac's pair record, `CoreDeviceProxy`, then IPv6, TCP and UDP in a
thread of this process. It never connects to the discovery port of Apple's own tunnel, which takes one client and
would throw `remoted` off it; a test holds that too. The pair record is read and never written, and lockdown's TLS
takes from the phone only the certificate the record keeps for it; by cable pairing is never asked for, and any refusal
stops with what a person must do. No socket opens on this Mac for any of it, so appdyno
still opens no listener.

With `--wifi` the same tunnel runs over TCP and TLS on the network. What gets there is `wifi.ts`, the one file here
that opens a socket, and only to a phone: `dns-sd` finds what it advertises, and the phone proves itself with the key
it gave at pairing, before a key for the tunnel is made. The name a phone advertises changes, and beside it is a tag,
SipHash of that name under a key the phone gives at pairing, which this Mac keeps with the pairing: so the phone is
picked by its tag, and nothing else on the network is spoken to. A pairing made before that key was kept has no tag to
go by, and tries what is there until one proves itself, the phone's own name first. It listens for nothing.

That pairing is `appdyno pair`'s, an identity of its own in `~/Library/Application Support/appdyno/wifi-pairing/`,
`0600`, apart from the caches a cleaner empties, or with the state where `APPDYNO_STATE_DIR` moves it; one an older
appdyno left in the state directory is moved there the first time it is read. It is made once, on the cable: on the
network a phone says `allowsPairSetup: false` and names no udid. On the cable it goes to
`com.apple.dt.remotepairingdeviced.lockdown`, a lockdown service the pair record opens in TLS, which speaks what the
network does and allows a pairing with no PIN and no person, as that session already carries a person's trust of the
cable. A phone without that service is paired inside the cable's tunnel, where it asks a person. Neither comes near the
discovery port. The pair record opens both, as it does every tunnel, and plays no part in a window by the network,
which a test holds too.

The stream asks for the remote desktop profile first, 20 to 60 Mbit/s as configured, in 4:4:4, and takes the lower one,
in 4:2:0, if a phone refuses it or `--quality standard` asks. Pictures go to the viewer by a named pipe, `0600`, off the
disk as soon as both ends hold it. A gap in the packets holds the picture until a key picture comes: a freeze, never
garbage. Three pictures wait at most, and past them one is dropped, which also holds the picture until a key.
`show_mirror stats` has `lostPackets`, `latePackets`, `heldPictures` and `droppedPictures`, since the stream began.
Its numbers are at most 10 s old: a window writes its file at once for a change of state, and every 10 s for numbers alone.

A stream's offer asks the phone to end it after 30 s with no report from us, in place of its default hour: a process killed
outright left the phone's stream for 28 to 30 s, one run, and its indicator with it. Streams we started are remembered,
so a start stops one that was left over; any other client's reads as `taken-over`, and is never stopped.

A phone turned dark by its side button keeps its stream at a picture a second, and the mirror says `waiting asleep`
while it stays: a new stream would light the screen and undo what a person did. It comes back with the pictures. A
press of `home` on a dark phone lights its lock screen, and a second opens a phone with no passcode. A click on the window, or its Try Again, is the one thing that presses it, on a dark phone only. Input is opened anew after a dark screen, as a finger sent on a connection from before it goes nowhere; a swipe sent to
a phone does not open a lock screen.

A phone that turns keeps sending a picture of the same shape with the app on its side. SpringBoard says how the app in front is drawn, four times a second, over a lockdown service of its own, so the window stands the picture up and a touch is turned back on its way down.

## The window's look

The device stands on a ground painted from the hub's palette, under the system's toolbar. The system's glass has no colour of its own, so a window is as rich as what stands behind it, and colour lives around the picture, never on it.

The window is usually behind the one a person types in, so what it says is built to hold its strength there. AppKit fades the system's colours and every image in the bar of a window that is not key: its own title to 2:1. So the name in the bar is a label of ours, colours are resolved to plain ones, and symbols are drawn by a view of ours. Read off the pixels of the real window, dark and light, on a simulator, in each place of the hub, drawn as in use and as behind others: of 854 words and symbols each way, every word is at 4.5:1 or more and every symbol at 3:1, as they are with Reduce Transparency, Increase Contrast and Differentiate Without Color, and at both ends of the Liquid Glass setting. A window kept behind cannot be made key, so in use is how it is drawn, and no real key window was read.

Its words are in Turkish or English by the Mac's language, from one table, `mac/Viewer/WordsTable.m`. The app's `Info.plist` and its window's name both languages (`scripts/info-plist.mjs`), which is how macOS writes its own words there in the same one; a process with no window (`--headless`) keeps to English, as an agent reads what it says. English is the key, so what the parent sends for a command line needs no second name: a label looks up the window's own words, and what the table has not got, such as a tool's own error, stands in English. What an app or a device names, such as an element's label, an app's or a device's name, an address, a log line or what an agent did to it, is never looked up, as `Settings` or `Small` there is a name: it stands as it came, inside one of the window's sentences too, which is said around it.

The frame is drawn in code from a small table by model: its corners, its island or notch, its buttons. Nothing of it is artwork, and it is drawn once per size, so a still window costs nothing for having it. A simulator's picture holds its own island, so the frame adds one only where a picture has none. View › **Show Device Frame**, or Settings › Window, takes it away, and the setting stays. The ground is a small picture mixed from the palette and stretched by the layer, with no blur pass, and its colours move round with the place on show. A device's colours reach it as hue only, each on its own side when two stand together, read at most every 2 s and once more as a screen stops. Below macOS 26 a sidebar and an Inspector are the system's older material, and the ground does not show through them. Reduce Transparency gives a plain ground and solid cards, Increase Contrast stronger lines and words, and Differentiate Without Color a shape for each state.

Only what changes a state moves, and it comes to rest within 300 ms: a place's ground crosses over, a step passes with one ring, a run lands with its mark, a result arrives in its list, and the capsule crosses over for a state. What a person repeats, a row, a tab or a button, happens at once, and a reading changes without a fade. Two things take longer because they explain, the rings on the step to do and the beats in its picture, three times each, and then they stop. A spinner runs only while a run does. Nothing moves on a window at rest, and with Reduce Motion a move is a cut.

Motion is for what changes: a device coming or going in the sidebar, 200 ms; the first frame fading into a bezel that stands at once, 200 ms; the ring, 240 ms; a dot, 300 ms; a step of a measure's bar, 150 ms; one small spring for a regression. Nothing moves at rest, and with Reduce Motion set each is a plain cut. VoiceOver hears a device arriving or leaving and a regression found.

## The panes, as run

**Logs, Crashes, Network and Accessibility.** Run from the hub kept behind on an iPhone 17 Pro simulator with iOS 27.2 and an API 34 emulator, at loads of 4 to 10, in each look and language: the fixture's log came in, its crash stood among its reports, a fetch it made stood with its token hidden on the simulator and as bytes on the emulator, and its accessibility screen's issues stood by kind, one marked on the picture.

**Network rules shared with an agent.** Run from the hub kept behind on an iPhone 17 simulator with iOS 26.5, at loads of 35 to 125, by `device-tests/netpane-shared.test.ts`: the pane changed one rule by its fields while an agent, an MCP server in a process of its own, added another at the same moment and then took it out by its id. Three runs of 50 rounds lost no change of either. The 1.3.0 pane, run the same way, lost the agent's rule in 1 round of 50.

**The whole of a capture, past what the pane lists.** Run the same way on an iPhone 17 simulator with iOS 26.5, at loads of 110 to 160: the fixture made 250 requests to a server on this Mac that refused one in ten. The pane was told the whole counted, 250 and 25 failed, beside the latest 200 it lists; `#12` typed in its filter found request 12 by the op, and Failed found the 25; the agent's rule was named by the name its client gave itself, and the agent's stop said first that the rule ended with it. 1,000 requests, as the plan has it, were not run: past 200 the op's reads are the same.

**Links.** Run from a window kept behind on an iPhone 17 Pro simulator with iOS 27.2 and an API 34 emulator, at loads of 7 to 57: `appdyno-fixture://open/form` opened the fixture at its form, and `javascript:alert(1)` was refused, with nothing opened. The same on an iPhone 13 Pro Max with iOS 27.2, the fixture named in the app field, and on a Samsung Galaxy A52 with Android 14 over USB, at loads of 6 to 11.

**Push.** Run from a window kept behind on an iPhone 17 Pro simulator with iOS 27.2 at loads of 5 to 12, with made-up APNs credentials and the push sent to the test in Apple's place: the field stood with them and was gone without, and a rich push went by the token typed. Run from a window kept behind at loads of 40 to 52: on an iPhone 17 Pro simulator with iOS 27.2, just erased, an alert with a title and one data key reached the fixture's code once a person had allowed its notifications in the window; on an API 34 emulator and on the Samsung a tapped push opened the fixture with its two data keys as extras, which it showed. On the iPhone the pane listed each type with the iPhone's own reason, and so offered none to send.

**Device.** Run from a window kept behind on an API 34 emulator at loads of 5 to 10: dark mode and a text size of 1.3 set by the pane read so on the emulator, a location, a call and its end and a text message reached it, and in dark and light, English and Turkish, the hub ended 2.4 to 2.9 s after its window closed, with both read as before. On an iPhone 17 Pro simulator with iOS 27.2 at loads of 7 to 33, the same two were set and read so, the radios, the network's speed, the battery, the thermal state, the fold, animations, a call and a text message stood disabled with the simulator's own reasons, a location was set and cleared, and the hub ended 0.5 to 1 s after its window closed, with both read as before.

## A click, timed

A click to the first picture it changed, 15 clicks each way, each from a still screen, through a window kept behind. On a simulator the click is on a list's first Add, and on Android on the fixture's frames button, as the bench's is, which draws each frame for 2 s. A window with no recording holds no UI automation on Android, and these start without it. On an iPhone a flick along the list stands in for the click, as a small change is lost in what its stream keeps sending.

| device               | no recording, p50, ms | recording, p50, ms | Mac's load |
| -------------------- | --------------------- | ------------------ | ---------- |
| simulator, iOS 27.2  | 102.3                 | 109.8              | 4          |
| emulator, Android 14 | 33.2                  | 35.1               | 3          |
| Xiaomi, Android 16   | 68.2                  | 67.1               | 3          |
| iPhone 13 Pro Max    | 110.7                 | 109.0              | 10         |

## The hub, timed

Choosing another took 0.4 to 0.8 s between a simulator and an Android emulator, at a load of about 250. A viewer killed under the hub came back with the device it had in 0.6 s, on an Android emulator and a simulator.

A client's name comes from `packages/cli/src/clients.ts` by the parent, never from the viewer.

Connect a Phone's steps are each driver's own (`guide` on its provider), and `doctor` and `NEEDS` hold the facts; its diagram is drawn in the viewer. The commands the hub's Tests run come from one table, `HUB_RUNS` in `packages/appdyno/src/hub-run.ts`.

## Two devices, timed

A real click's release to the first changed picture in the window, on a Samsung SM-A525F and a Xiaomi 25078RA3EY side by side at 720x1600, load 5, 15 clicks each way, every one landing. This is a person's own measure and not the bench's, which stops as a frame arrives:

| Clicked on | Here only, both streams up, p50, ms | To both, on the clicked device, p50, ms | To both, on the other, p50, ms |
| ---------- | ----------------------------------- | --------------------------------------- | ------------------------------ |
| Xiaomi     | 97                                  | 243                                     | 265                            |
| Samsung    | 113                                 | 368, from 180 to 623                    | 363                            |

Here only is what each phone reads alone, so a second stream costs nothing measurable, and what To both adds is that wait. The reads were not timed apart from it.

## The window's own speed

Timed by the test build's probe ([Measuring a mirror](#measuring-a-mirror)), on an M1 Pro with its 120 Hz display, in a window kept behind, at load 4: on an iPhone 17 Pro simulator with iOS 27.2 Settings scrolled into the window at 100 frames a second, and 72 a second reached the glass, as the simulator presents some two inside one tick. A frame waited 0.1 ms for the main thread and 7.5 ms for a tick, p95, a click was on the glass in 66 ms, p50, and no pass of the main thread reached 50 ms. Held for 30 minutes, the window's memory went from 123 MB to 119 and its descriptors stayed at 45. On an API 34 emulator at 1080x2400, at load 8, the fixture's frames screen came at the guest's 60 frames a second and 59 reached the glass, none replaced by the next; a frame waited 0.4 ms for the main thread and 7.9 ms for a tick, p95, and a click was on the glass in 49 ms, p50.

What a person does to the hub, timed by the viewer's self test from the act to the window drawn and committed, at loads of 4 to 10:

| act                                     | before, ms | now, ms    |
| --------------------------------------- | ---------- | ---------- |
| the Inspector opened                    | 247 to 339 | 53 to 63   |
| Tools, the first time, before Tests     | 158 to 192 | 101 to 115 |
| Help, the first time                    | 91 to 107  | 65 to 76   |
| a pane of the Inspector, the first time | 5 to 12    | 9 to 136   |
| thirty devices, a step of a scroll, p95 | 6.6 to 8.1 | 6.7 to 8.6 |

The Inspector laid out all ten of its panes as it first opened, and now lays out each the first time it is shown. A page not yet given its width broke a constraint, and AppKit's log of each break held the main thread: 344 in one pass over the hub and an Inspector, now 29.

The hub's open was one pass of the main thread, 172 to 182 ms at -O2: the window, the room, the sidebar with its list, the bar and every page, laid out once as the window took its content and again as it took its size. It now comes a pass at a time, none over 62 ms at loads of 1 to 4, and the window stays off screen until its first frame is whole: first the window alone, most of it the cost of the process's first window; then the room, the sidebar with its list and the bar, made off the window at the window's size, so that they are laid out once; then they go in and the window comes in, laid out and drawn as that pass ends, as the window brought in a pass of its own after them took no less; then each page in a pass of its own, as none shows before a person goes to it. What reaches the hub meanwhile waits for the open and is done then, in the order it came: the parent's lines, a menu item meant for the hub, a device by ⌘ and its number or asked for by another window of the app, a click on the Dock tile and a look for an update. The parent's first list comes in a pass of its own. From launch to the window drawn, kept behind, the viewer as it ships took 247 to 265 ms before and 180 to 218 now.

A device's room, the first time the hub opens one, and each pane of its Inspector the first time, timed by the probe in a real hub a pass of the main thread at a time, the parent's answers included, at loads of 3 to 12:

| act                                                     | before, ms    | now, ms           |
| ------------------------------------------------------- | ------------- | ----------------- |
| the first device's room, its longest pass, simulator    | 177, then 124 | 37 to 44          |
| the same, API 34 emulator                               | 202, then 70  | 43                |
| the Device pane, the first time, simulator              | 166           | 26 to 39          |
| the same, API 36 emulator                               | not measured  | 27 to 74          |
| the Network pane, the first time, simulator             | 122           | 53, then 75 to 91 |
| the Network pane, the first time, API 34 emulator       | under 17      | 37                |
| one device of thirty changed in the sidebar (self test) | 41 to 45      | 3 to 6            |

The real hub's rows of this table were timed by a probe that saw no pass begun where a run hands the app an event; as it reads them now, see below.

A room made all ten panes and the numbers beside the device as it opened, and asked CoreSimulator for its simulator on the main thread. Each pane is now made the first time it is shown or told something, the first a pass after its room, the numbers the first time they show, and CoreSimulator is asked on a queue of its own. A button that draws itself is made without the system sizing it first, which on macOS 26 is a layout of SwiftUI's at about half a millisecond a button. A sidebar told the same thirty devices again drew all thirty; it now moves the row that moved and draws again only what differs. What the Network pane's first show still costs is AppKit's: each of its pop-ups and checkboxes sizes itself by that layout of SwiftUI's.

Tools, the page Tests took the place of, the Network pane and the Device pane the first time, each with the passes it leaves after its own, by the self test at loads of 2 to 11: Tools from 143 to 166 ms to 42 to 46, the Network pane from 116 to 142 to 23 to 26, and the Device pane from 101 to 122 to 39 to 48. A row's chip that says what it lacks laid out a subtree of its own each time the window asked its width; it now sums its parts. Tools shows its head and what it runs on, and the Device pane its head alone, in the pass that shows them; then Tools a section a pass, while it fades in, and the Device pane a heading with the row under it and then a row a pass, the Presets too, each section and each row made as it comes, and each step asked for as the run loop goes to sleep, so that no two run in one pass: a timer due at once ran 22 of them in one pass of 524 ms on a loaded Mac, and a row's switch or pop-up takes SwiftUI 5 to 14 ms of the main thread in a real hub. A device chosen away from as its rows come keeps the rest until it is chosen again, and its Inspector a pane it had not placed yet: they ran in the passes of the next device's choice, and in the self test a choice after another's panes now holds no pass over 30 ms. General grew with each platform's own rows, and shown whole it held the pane's first show past 50 ms, and with the rows that came after, the Presets, Sensors and Answer among them, the rows made with the pane held it there again. The Apps pane shows its filter and its list in the pass that shows it, then its app's buttons, Install… with Recent Builds, and Fresh install with the answer, a part a pass: all in the first, its pull-down's and checkbox's first layouts SwiftUI's, held it 46 to 51 ms of the main thread in a real hub, and now 31 to 32. The Network pane makes its rules when they first show, and a pop-up or box of it stands in the pane once it first shows: hidden, each was laid out with the pane all the same, a layout of SwiftUI's. Each switch of the Device pane, and each of its pop-ups of a set width, asks the system for its size once. A real hub times each act from the run's wake or its end where the app is handed an event, so a pass begun there is seen, and gives a pass that ends past the next act to that one. On an API 36 emulator at loads of 8 to 16 it read the Network pane at 90 to 136 ms before and 26 to 37 now, the Device pane at 122 to 139 and 70 to 82, and Tools at 133 to 238 and 100 to 118.

`device-tests/mac-speed.test.ts` judges these in a release's sweep, on the Mac it is made on, with `APPDYNO_SPEED_BUDGETS` set: the hub opens in 1 s, no pass of it over 75 ms, the parent's first list in one of them, a place or a pane comes in 150 ms the first time and 100 ms after, one changed row of thirty in 8 ms, and a step of a scroll takes a 60 Hz frame. Every key a person presses passes the monitor that keeps Command and an arrow for a field, list or tree with the keyboard, and it takes under a microsecond of a key; the hub's every menu is read as it opens, and a device chosen by ⌘ and its number, each in a pass under 100 ms. In a press by a key or by VoiceOver the app's own work is held to 16 ms; AppKit's wait as it shows the press, up to a tenth of a second for the next event, is the system's: frames keep drawing through it, a key arriving ends it, and the parent's lines run in it. The self test holds Tests and each page behind it, the Network pane and the Device pane the first time to 50 ms, each act with the passes it leaves after its own, and a first run's empty room with its welcome standing to 30 ms: what was measured, 19.5 to 24.2 ms in twenty runs, and a fifth more. In a real hub, the first device's room, Tests and the Network and Device panes hold no pass of the main thread over 50 ms, and any other pane none over 100; Tests is chosen as the hub's own place is, and found standing in the room. Where a first time misses its 50 ms it is held where it was measured, a tenth over, and may only come down: in a real hub on an API 36 emulator the room at 133 ms, Tests at the 130 Tools was held to and the Device pane at 90, each with the parent's first answers in its passes, and in the self test, which times a room in one pass with what the process does for the first time, the room at 81 ms. A hub run behind, as these are, is an app that can never be brought forward, which macOS runs at the default priority, 31, where a person's runs at an app's, 46. Beside a simulator its passes wait for a core: the Device pane's, 3 to 27 ms of the main thread each, read up to 177 ms at loads of 3 to 6, where the same hub run as an app with no Dock tile read none over 25, three runs of each in turn. Beside an emulator they read what they take, 37 ms at most. So a real hub's pass is judged by the main thread's CPU time in it, which the test build's probe writes with each, and its length is said beside it: a pass that takes its budget in CPU time still misses. With two devices named in `APPDYNO_PAIR`, the hub is held to 170 MB of its own memory with every pane of each shown, Data among them, and a request's card open in each Network pane, a JSON answer as a tree and a picture, as a person opens one from a HAR file, as Activity Monitor counts it: the resident size counts the system's shared pages too, and the same steps read it at 216 MB in one run and 311 in the next. A device's stream is held to 50 frames a second on the glass, 20 ms from the Mac to the tick and 4 ms for the main thread, p95, under 1 % of the frames the window had time for left off the glass, a click on the glass in 120 ms on a simulator and 150 ms on an emulator, p50, no pass over 100 ms, and the viewer under 2 % of a core on a still screen. The hub kept at rest, on a place and on its device with its Performance pane shown, takes at most 10 % of a core with every helper it starts, each one's own CPU time counted. A first pane comes near its time on a busy Mac, so the hub's acts pass on one clean run of 3. A phone's stream is said and judged nowhere, as its encoder sets what a click takes. Above load 60 it says the numbers and judges none, and so does the self test anywhere else.

How smoothly the hub moves is judged by the self test in a process of its own (`APPDYNO_SPEED_BUDGETS=smooth`, the guard's last case), as each run warms the other's first times. It times each pass of the main thread from its wake to the end of its commit, as a display's frame waits on it, and judges it by the main thread's CPU time in it, its length said beside it, as a real hub kept behind is judged: the sidebar scrolled a step at a time with ten devices and with thirty, p95 within a 60 Hz frame and none over 50 ms; a search typed a letter at a time into the real field, most letters within a frame and what the list animates after them too; the window made smaller and larger a step at a time with a device in its room, p95 within a frame and none over 50 ms; the Inspector opening and closing, and the New Simulator sheet and the numbers' popover coming and going, p95 within a frame and none over 50 ms, the sheet made, laid out, given its window and brought in a pass each, where all in one held a pass 42 to 51 ms; and a place's first coming, none over 50 ms, Help and Tests adding what their pages hold past the first screen a part a pass after, where Help's whole page in one pass held it 66 ms of the main thread. Where these miss it, each is held where it was measured, a tenth over, and may only come down: the longest letter at 22 ms, as the letters that narrow the list most take most of its rows away, which the table fades out (the list keeps each row's cell, which brought the median letter from 7.6 to 12.2 ms to 5.9 to 10.2 in one set of runs; reloaded whole, the list took longer).

A hub at rest with no device asked `simctl list` 2.6 times a second, from its several lists, and with what it started took 31 % of a core. One answer now serves every ask while no simulator's file has changed, and it takes 5.5 %.

## The keyboard

On an iPhone this takes a runner set up for it. By default XCTest writes a line for each key, a secure field's too, and each field value it reads, into the result bundle `xcodebuild` keeps, and its own typing writes the text into `xcodebuild`'s output. The runner turns those lines off, types by XCTest's event synthesizer, and `xcodebuild` keeps one folder for each device, `ios-<udid>.kept` in the state folder, replaced at each start and gone at a stop. A device test searches it.

Being the key window is not enough. The app in front hands activation to what it starts, so a terminal a person is typing in could give a new window their keys. A viewer therefore cannot be activated until it has launched, and one kept behind cannot be at all: the system calls it a background process. And a device hears no key, typed text, paste or device shortcut until a person's mouse has come down in that window, which holds until the window loses the keyboard. Coming back by ⌘Tab needs a click before keys reach the device; a menu chosen with the mouse needs none.

On an iPhone, typed text is sent by the runner as a string, so the phone's keyboard layout does not change it. Sent as key positions instead, a Turkish layout turned `quick` into `quıck` and `-` into `*`, and said nothing. The first letters start the runner, which takes about 3 s. The first letters after a tap ask what is under it. On a text field they name that field, and go once it has the focus, in 2.3 s for a first tap in a new window and 70 to 200 ms for a tap from one field to the next; in 6 s they are dropped and the window says so, with what is typed after them until the next tap, because a keyboard stays up across that tap and letters that came early reached the field before it, a password among them. A tap on no field leaves the caret where it was, and they go there. A letter takes 285 ms by the runner, and at 8 letters a second a person sees them about 475 ms on, the worst 678, as those typed while one is on its way go together. Only what has text goes this way: a key with none, such as an arrow, goes as a key, after the letters before it.

On a simulator, an app reads a key by the language the simulator's keyboard had as the app last saw it come with a keyboard type new to the app. A language given with the type it had, as Simulator gives it each time, is not read, so a simulator switched to Turkish and started again kept reading the window's Shift-2 as '. The input helper gives the language through CoreSimulator, waits 600 ms, then connects the keyboard again with one of two types the Mac takes for ANSI, neither of them Simulator's, a Shift after each: the app builds its layout anew. A layout built at once went by the language before in four tries of four, and none of twelve built 300 ms or more after did. The language is the first of the Mac's current input source, as Simulator reads it, and `en` for a text typed as keys and for an agent's keys that type a character; it is given at the first key of a run, and only where it changed. A window's helper and an agent's are two processes, so the input helpers of a Mac keep one record of the language each simulator was last given, with that boot's time: a record of an earlier boot is not read. A different language given from another process 1.5 s before was lost in 19 of 42 tries, and in none of 12 given 4 s or more after it, so a give waits out 4 s after another process's; Simulator gives the Mac's language too, so the two agree.

In an app the runner was not told of, it cannot say what is under a tap, so the letters wait for one look by the phone's accessibility service, 3 s after it, and go only if that names a field, and another than the last unless the tap was on it. It is one look because looks in a row kept a field from the focus for 8.9 s. With no runner to be had the same look decides, the letters go by key position, and the window says that the phone's layout decides them.

An Android phone needs none of this. A Samsung and a Xiaomi took all 95 printable ASCII characters and `ç ğ ı İ ö ş ü` as given, through a window and through `type_text`, and letters typed 100 to 900 ms after a tap on a secure field landed there in 72 rounds of 72.

## How the size was chosen

`--quality auto`, the default, takes the largest size that keeps up with a person: a picture that holds its rate can still run late, and a touch waits for exactly that. The agent reads what the encoder took on each run of motion, five frames or more, past the key frame, as a clock's tick or a ripple says nothing of it. Over 40 ms on two runs in a row, it goes straight to the size its pixels say will fit, and the next stream starts there. No model is named anywhere, and a phone whose encoder keeps up stays at its display's size. `--quality high` and `standard` keep the display's size, and a size asked for is that size.

It stops at the smallest size a person can read, and says the device cannot keep up: 1.12 pixels of picture for each dp of the screen, which is 1024 lines on a screen of 914 dp. Frame rate plays no part. This is what a real window showed of three Settings screens, as read by the Mac's Vision, in words of those it reads on the device's own picture:

| picture  | text at 14 sp | at 11 sp, Material's smallest | at 9 sp    |
| -------- | ------------- | ----------------------------- | ---------- |
| 576x1280 | 79 of 79      | 95 of 95                      | 104 of 104 |
| 456x1024 | 78 of 79      | 95 of 95                      | 102 of 104 |
| 360x800  | 79 of 79      | 93 of 95                      | 74 of 104  |

An eye agrees: at 360x800 a line of 9 sp text cannot be made out, and at 456x1024 it can. Body text alone says nothing here, which is why the floor is taken from the smallest. An encoder that refuses a size is another matter, and may still go below it: a picture of any size is better than none.

A size can go back up. Three runs in a row fast enough for the next size up, by the same rule of pixels, after 30 s at this one, and it goes up a size; a size that proved too slow is left for 5 minutes, twice as long each time a growth has to come back, up to an hour, until a new stream. A still screen reads nothing, so a picture grows as a person moves it. Under a load in the guest, on an emulator, a picture stayed at 456x1024 and said so; `device-tests/mirror.android.test.ts` holds that a stream grows on a real restart, with the reading asked for, as under a busy Mac a run read 968 ms at that size and no calm came by itself. On a Samsung A52 with Android 14, at load 8 to 25, with the reading asked for (`roomMs` 1500, so every quiet run reads as room, and what is real is the coming back and the wait), a stream went from 1600 lines to 1920 at 0.51 min and came back 2 s later; the next try came 10.0 min after that, twice the 5 minutes, and came back in 19 s.

| Samsung SM-A525F, 90 Hz | frames/s | capture to arrival p50, p95, ms | touch p50, ms |
| ----------------------- | -------- | ------------------------------- | ------------- |
| 1080x2400               | 89       | 69.3, 73.4                      | 217           |
| 720x1600                | 65       | 36.6, 64.5                      | 107           |
| 576x1280                | 69       | 26.4, 29.3                      | 94.8          |
| 456x1024                | 81       | 23.6, 26.5                      | 93.8          |

That phone's first stream settles on 576x1280, and the next starts there. A first run that is small can under-read, so a size may take two steps to settle, each a restart of the picture on a person's first touches.

What an encoder publishes of itself could not decide this: scaled as Android scales them, its `measured-frame-rate` figures say the Samsung's 2400 lines are faster than a Xiaomi's 1600, where a touch is more than twice as quick.

## Measuring a mirror

`packages/appdyno/scripts/mirror-bench.mjs <device>` runs the fixture's frames screen on Android and a list on
iOS, reads the screen before it touches, and says each target's verdict with the host's load beside it. All figures are the time a frame reaches this Mac,
not the time it shows on the phone's glass. A miss above load 60 says "run it later". The numbers are in [Mirror](perf-evidence.md#mirror), on the page of how the measures were validated.

What the window does with a frame on this Mac is timed by a test build of the viewer. `APPDYNO_VIEWER_PROBE` names a file, and each frame goes in it with when its source handed it over, when it was given to the layer, by its source's thread or, one of a new size, by the main thread, and the tick of the display that took it, beside the main thread's passes of 17 ms or more, each touch, key or button the window sent, and each poke from its start to the tick after the window was drawn again. A build a person runs has none of it: each call compiles to nothing there, and a test holds that the name is not in it. With `--probe <file>` the bench runs that build in a window kept behind, clicks through the window as a person does, and reads the file back; with `--busy` it writes a picture of the window every 150 ms while the screen moves, as a test's look at a window does. The tick is the display's, so what it says ends where the glass begins.

## Looking at a window

A viewer kept behind, or with no window at all, copies to a board of its own, `dev.appdyno.behind`, as this Mac's pasteboard is a person's. `packages/core/test/viewer-behind.test.ts` reads the Mac's own count around a copy, and the viewer's self test around all it does.

The self test's real clicks are posted to its own process, which macOS lets a process do only where the app it runs under has Accessibility. Where it has none, as for a job launchd starts under a tool, the viewer posts no click, so no alert asks a person for it, and the self test skips each check whose group could not click, saying why. A check that throws fails in words, and the checks after it still run. A test's click on a window is answered with `refused` and why, and a device suite's next wait stops there at once, saying that macOS refuses this process's clicks, where it ran out its time in silence.

`packages/appdyno/scripts/mirror-shots.mjs <simulator> <folder>` writes each state of a window, light and dark, with nothing brought forward. `--behind` keeps a real window off every screen, where the window server still composites it, glass and picture included, and `{"op":"snapshot","file":...}` writes it out: the picture is taken on the window's main thread, as the window stands then, and its PNG is written off it, so the self test's window held that thread 13 ms where it held it 88; `snapped` says so once the file is there. With no file nothing is taken: `snapped` gives the words the window shows, a text view's by their head, for a run that must capture nothing of the screen. No permission is asked, as a process may read its own window. Hover, animation, sheets and the menu bar cannot be seen this way: those take a hand run.

## The wire

A viewer and its parent speak one JSON object a line, on the viewer's stdin and stdout, each with an `op`. Either side passes over a name it does not know, so `VIEWER_OPS` in `packages/core/src/mirror/viewer-wire.ts` lists them all, the compiler holds the parent to that list, and a test holds it to the viewer's sources and to these tables. `ViewerMessage` and `ViewerOrder` beside it give each name its fields, which the parent's handlers read by name, and the same test holds them to what the viewer writes and reads.

What it takes:

| Name         | What it asks                                                                                                          |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `activity`   | Calls for Events and the timeline, as a person reads each; the first holds those the device kept before.              |
| `agent`      | Who drives the device now, by what tool, and where the client's app is on this Mac.                                   |
| `answer`     | What came of a link, a push, a capture or a check with settings asked for in a pane.                                  |
| `approval`   | The app's question for a client that cannot ask, or its end.                                                          |
| `apps`       | What the Apps pane lists.                                                                                             |
| `attach`     | Show this source.                                                                                                     |
| `audit`      | What an audit found on the screen shown, as the rules judge it under the standard chosen, or where it stands.         |
| `banner`     | Say what a device waits for, or with `needsDone` ask for the agent `client` until `until`; with no `id`, stop.        |
| `clients`    | What the AI Clients pane shows.                                                                                       |
| `copied`     | Put this image on the pasteboard.                                                                                     |
| `copyText`   | Put this text on the pasteboard.                                                                                      |
| `crashes`    | The app's crash reports, for the Logs pane.                                                                           |
| `detach`     | Let the source go; the window stays.                                                                                  |
| `element`    | What is under the pointer.                                                                                            |
| `flow`       | The steps of the recording.                                                                                           |
| `hub`        | The hub's list and what the chosen device shows; to Settings, how Figma's token and notices stand.                    |
| `logs`       | New lines of the app's log, or a new start.                                                                           |
| `mark`       | Time from now to the next changed frame.                                                                              |
| `measured`   | The result of a measure.                                                                                              |
| `measuring`  | A line on a measure under way.                                                                                        |
| `network`    | The capture, what it saw and the ways the device has.                                                                 |
| `note`       | How the device stands, for a few seconds in its capsule.                                                              |
| `notes`      | The words a person left for the agent, each with who read it where one has.                                           |
| `pair`       | The other device of a pair.                                                                                           |
| `path`       | Where a device's goal stands, or which goal is open there.                                                            |
| `perf`       | Live numbers.                                                                                                         |
| `poke`       | What a test does to the window, as a person would.                                                                    |
| `quit`       | Close and exit.                                                                                                       |
| `raise`      | Come to the front, at a person's word.                                                                                |
| `record`     | Record the picture to this file.                                                                                      |
| `recording`  | Show that a recording runs.                                                                                           |
| `recordStop` | End the recording.                                                                                                    |
| `results`    | What was measured on this device before.                                                                              |
| `snapshot`   | Write the window to this file; with none, say its words only.                                                         |
| `status`     | The state to show.                                                                                                    |
| `taken`      | Whether a person took the device over in this window.                                                                 |
| `timeline`   | What a person did in this window, for its timeline, an act that goes on again by its number; or an app's crash.       |
| `tick`       | A new frame in the shared file.                                                                                       |
| `toast`      | What a press came to, or what the hub did by itself, at the foot of the picture, with the file where one was written. |
| `touchAt`    | Show where a touch landed.                                                                                            |
| `turns`      | Quarter turns that stand the picture up.                                                                              |
| `watch`      | Read the motion of the next frames.                                                                                   |

What it says:

| Name        | What it means                                                                             |
| ----------- | ----------------------------------------------------------------------------------------- |
| `app`       | An action from the Apps pane.                                                             |
| `board`     | The answer to a test's read of its own pasteboard.                                        |
| `button`    | A device button was pressed.                                                              |
| `clicked`   | The answer to a test's click.                                                             |
| `closed`    | The window closed.                                                                        |
| `control`   | A control that is no input.                                                               |
| `done`      | A person did what was asked, or said why not in `cannot`, or answered the app's question. |
| `fired`     | The answer to a test's menu item.                                                         |
| `first`     | The first picture of a source.                                                            |
| `hover`     | The pointer rests here.                                                                   |
| `hub`       | A hub action, as `action` names it, Settings' too.                                        |
| `inspect`   | The element inspector went on or off.                                                     |
| `key`       | A key went down or up.                                                                    |
| `lost`      | The stream was lost, and if it can come back.                                             |
| `marked`    | The answer to `mark`.                                                                     |
| `needKey`   | The decoder wants a keyframe.                                                             |
| `paneWatch` | A pane that reads the device shows, or no longer.                                         |
| `perfWatch` | The numbers are wanted, or no longer.                                                     |
| `pick`      | A click on an element, in the inspector.                                                  |
| `picked`    | The answer to a test's choice in the Send panel's Push.                                   |
| `pushState` | The answer to a test's read of the Send panel's Push.                                     |
| `ready`     | The process is up.                                                                        |
| `recorded`  | The answer to `recordStop`.                                                               |
| `refused`   | It cannot open, and what it needs.                                                        |
| `sight`     | A person can see the window, or no longer.                                                |
| `sleep`     | The Mac goes to sleep.                                                                    |
| `snapped`   | The answer to `snapshot`.                                                                 |
| `stats`     | The stream's numbers, once a second.                                                      |
| `text`      | Typed text.                                                                               |
| `touch`     | A finger went down, moved or lifted.                                                      |
| `wake`      | The Mac woke.                                                                             |
| `watched`   | The answer to `watch`.                                                                    |
| `zoom`      | The window's scale changed.                                                               |

What the hub's window asks with `clients` and `apps` is answered by the hub itself, from the device named: `own` and `listed` as the Apps pane tells them apart, `front` where the app in front is a person's own, `of` the device asked, `more` while the rest is still read, `unread` where the device did not answer. So is `builds`, for the files chosen as the `old` and the `new` build of an app: each is read and told as its `app`, `name`, `version` and when it was `made`, or `why` this device takes none of it and the `fix`, beside the build the device has `now`, which is left out where the app is not there. Of what the hub's window asks its parent's services with `clients`, `results` is answered from files alone, with no device asked. It gives the page of tests three things. `rows` are the five newest results: a `run` of flows, a `bug` a person caught, or a `measure`, each with when it was (`at`), its device and what it came to. `flows` says how many flows the `folder` asked about holds. `compared` says how far a comparison of two builds is, by the measure asked about (`by`) or by the goal open on the device: the old one measured, or what the new one makes of it, with both in `builds`, each with its version, when its file was made and how many of its runs were judged. The runs are those this Mac noted as it made them, in `runs.json` of the state folder, each read only while its folder still holds what was noted; a measure is judged as `compared` is where a build was kept to compare with, and else by the runs before it, as a device's own Results judges it. What is older than the fifth is neither read nor judged.

A `path` message has the goal's `view`: its steps, each with whether it is done, and where they stand now. `doing` is the step under way, and `run` which of its runs it is at, `at` of `of`, where it measures more than once. `app` and `measure` are what a comparison is of. `failed` is the one that would not be done, with why (`said`) and what to do about it (`fix`), until another step is asked for. `recording` is there while what a person does is recorded, `since` when, and with how many of the `last` seconds the flight recorder keeps. The window asks for a goal with `do`: `open` opens it, `begin` opens it and does the steps its button in Tests promises, one after the other, and `close` ends it. With `step`, `begin` goes on from that step of the goal open there: Measure the New Build and Measure Again send `measure-after`, which the comparison follows. With `builds`, as Compare sends them, a comparison's two builds are each installed from its file and measured: `new`, and `old`, or the one on the device where there is none. The `view` then has both as `builds`, each by its `file`, `version` and when that was `made`. `stop` ends what is under way: until it has, `stopping` is there, and then `failed` says where it ended, with `stopped`.

## Limits, and what has not been run

- A hub closed as an iPhone connects: the window goes at once, and the process about 5 s after its runner's start began, as that start runs to its end and a runner outlives its host. A hub opened meanwhile comes up and is live.
- An iPhone on the heaviest picture, 167 Mbit/s, under load: 0.25 % of its packets lost over 30 minutes that began at load 361, each loss freezing the picture until a key. At load 8 over 15 minutes it lost 0.01 %, once, as the picture went heavy, for a freeze of 1.1 s.
- **Open Dashboard** in the Performance pane writes its page and opens it with `open`: that the page then shows in a browser needs a hand run, as a test must not bring anything forward.
- On a window a person has not clicked, keys go nowhere: typing into a window needs a hand run, as a test's window never holds the keyboard.
- An iPhone that folds: its stream follows the display devicectl lists as active, in the form a Duo simulator gives it. On a real iPhone Duo (iPhone19,4, iOS 27.3) held open, the picture stands as the phone does and a tap, a flick and typed text land on the inner display. That a stream follows the phone as it is folded while it runs has been tested without a phone.
- Live numbers have been run on a simulator, an Android emulator, a Samsung, a Xiaomi and an iPhone. A window following a person from one app to another on an iPhone has been tested without a phone.
- A window's measures have been run on a simulator and an Android emulator. On an iPhone a launch has been run; a scroll runs its rounds and then the trace tool fails on its own trace, which the window says.
- What the readings cost a device has been measured on one Android 14 emulator, at rest on a screen changing ten times a second: 6.0 % of its whole CPU with a window open and the numbers shut, 10.8 % with them shown, over eight spells of 30 s. No phone has been measured.
- A device's colour: the frame takes one, and nothing yet reads it from a device, so every frame is the table's own graphite or carbon.
- With no runner, text an iPhone's keyboard has no key for goes by its pasteboard: the phone asks a person to allow the paste, and what it held comes back after, if that was text. In a secure field it does not go at all, and the window says so. The one look that decides there has unit tests only, in rounds on no phone.
- Why a first tap in a new window takes 2.3 s to give a field the focus is not known. It stays near that from round to round, with no read of the accessibility service in the way.
- Letters dropped because no field took them still reach a recording, which notes them as they leave the window: a replay types them.
- The More Controls menu, the frame's hover, a window's remembered size and place, and a trackpad's pinch or a dead key on a real keyboard have not been run by hand; their maths are checked by the self test.
- A phone's touch has a floor below which no size goes: 94 ms on a Samsung SM-A525F at 1024 lines, and 95 to 107 at 1280 across runs, over the target of 80. A Xiaomi's reads 92 at its own size, a miss too.
- Two devices have been run on a simulator and an Android emulator, and on a Samsung and a Xiaomi, with the fixture on each. Two windows standing side by side on a screen are checked by the self test's maths and not by eye, as a test's windows are kept off every screen, and a rotated device has not been run in a pair. Two builds under two ids have not been run.
- Input by `key`: Android presses the agent's keys, and Esc is Back there, which is what a recording writes, so that a replay does what was done. On a simulator a keyboard's characters go as US keys; any other text by its pasteboard and command V.
- A simulator's keyboard takes the Mac's language once a window types into it, and an agent's keys there go by that language: `type_text` reads back what it typed and types it again by the runner where it differs, a `key` with a character does not. The window's language has been run with an English source on this Mac and a simulator left in Turkish only; another source on the Mac, and Simulator's setting turned off, have unit tests only.

Recording a flow:

- On an iPhone a recording and the pane read by its runner, which the first use starts: `inspect_app` `ax_list` gives words and ids with no places, so with no runner a click has no element to be named by, and the window says why.
- A flow made on an iPhone or a Xiaomi has been replayed there, on a simulator and on an emulator. One made on a simulator or an emulator has been replayed on the other, and on no phone.
- Clicks on a device's own keyboard have been recorded on a stand-in device only. A real pointer's hover, a wheel and a trackpad have not been run by hand: a test's window is given posted clicks, drags and hovers.
- Clicks on the device's own keyboard are told from the field afterwards, so its Return key is not seen: the Mac's keyboard records it, and the window says so.
- `run_flow record` from another process reaches a window within a quarter of a second, and clicks in that time are not recorded. Two processes writing to one recording in the same instant can lose a step.
- A hover and an assertion go by what was last read, so a screen that changed in the last read's time shows what it was, and a pointer resting on what came since says nothing until it moves.

## Wi-Fi, as run

A phone's own Wi-Fi going is another matter on Android. On a Samsung SM-A525F by its Wi-Fi serial with its cable in, its Wi-Fi off for 20 s by `svc wifi`, one run at load 5: said at 7.1 s, and it did not come back by itself, as Android turned Wireless debugging off with the Wi-Fi and 30 s after the Wi-Fi returned it was still off. Turned on again, by `adb_wifi_enabled` over that cable, the window was live 1.6 s later. A phone with no cable takes a hand under Wireless debugging. adb then listed the phone twice, by its name and by the same with `(2)`, both reaching the one port the phone listened on, and still so after Wireless debugging was turned off and on: the hub keeps one row for it.

What Wi-Fi costs, measured on a Samsung SM-A525F against itself by cable (the table is in [Mirror](perf-evidence.md#mirror)): a touch takes about twice as long to show, 168 to 208 ms for 103 to 110, and a window opens 100 to 150 ms later, and once 1.4 s later. Most pictures arrive about as soon as by cable, and the slowest one in twenty about 50 ms later, which a person sees as an uneven picture on a phone that is moving. The network's round trip is the likely cause, though it was not measured apart: a ping to that phone took from 6 to 170 ms.

What it costs on an iPhone 13 Pro Max against itself by cable, in the same place: a window opens in 1.5 to 2.5 s for 0.5, a picture takes 44 to 59 frames a second for 60 and freezes 13 to 18 times a run for 0 to 4, each time for under a second, and a flick shows in 121 to 470 ms for 93 to 98. By Wi-Fi, three of five runs showed only 2 to 5 of their 10 flicks, and no cause has been found.

Run on that Samsung by its Wi-Fi serial with its cable in, by the window suite kept behind, 12 of 12 at load 4: a picture, a tap, typing, a long press, a drag, Home, Recents, Back, turning it, a screenshot, the Inspector, its agent killed and back, a close and a new open. One phone has one agent whichever way it is reached.

Run on that iPhone with its cable in. A pairing: a question appears on the phone, a person accepts, and `appdyno pair` then says the two are paired. By the window suite kept behind, 16 of 16 by Wi-Fi with its letters still going by the cable: a flick, a tap, text, a secret off the pasteboard, dark and back, turning it, screenshots, a viewer killed. With the driver told there is no cable, so that picture, touches and letters all go through tunnels on the network, at load 4 to 7: the letters suite, 6 of 6, with each character a layout turns into another, a secret into a secure field tapped 100 and 900 ms before, a field without the focus, and no word left in what `xcodebuild` keeps; and the window suite with its real window kept behind, 17 of 17. `xcodebuild` started the runner by the cable in all of these.

A runner keeps to its phone's loopback, and on a phone paired for Wi-Fi it takes a tunnel too, with the same token. No listener could be kept to a tunnel alone, so on a paired phone its port stands open on Wi-Fi as well, and what comes that way is closed with nothing read. Tried on that iPhone: its token by the phone's Wi-Fi address was cut off within 15 ms, and through a tunnel it was answered. With no pairing on this Mac, that port refused on Wi-Fi.

With no runner to be had, as an `xcodebuild` that fails at once stood in for, one run each: text with no key, typed after a tap on a plain field, went by the pasteboard, the window said so and that letters now go by key position, and it waited on the phone's question about a paste; typed after a tap on a secure field, it did not go, and the window said that no field took it. The phone's own picture after both showed every field empty.

With the driver told there are no cables, a real hub lists a Samsung and an iPhone by Wi-Fi, each on one row, also with adb listing the Samsung twice, and each window's bar says so with live numbers beside it. With the cables seen, each is on one row by its cable.

Not run with a cable out, so no claim is made: anything of an iPhone with no cable, and first whether `xcodebuild` can start its runner at all; a cable pulled from a phone in use, a window going on by Wi-Fi, and a row in a real hub changing with it. Not run on a phone: a network that goes on an iPhone, and the hub's card pairing a real phone, which its self test and unit tests hold.
