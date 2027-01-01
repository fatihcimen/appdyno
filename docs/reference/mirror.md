# The device window and the hub: use a phone or simulator from your Mac

[Türkçe](mirror.tr.md)

See a device's live screen on your Mac and use it with mouse and keyboard, on your own or beside an agent.

The Mac app opens the hub: every device in a sidebar, and the one you choose live beside it. A device can also have a window of its own, from the hub or from a terminal:

```sh
appdyno hub                                   # every device in one window
appdyno mirror                                # this device's own window
appdyno mirror --all --watch                  # a window for each device, and for new ones as they come
appdyno mirror open --detach                  # a window that outlives this command
appdyno mirror --device A --device B --pair   # two devices side by side
appdyno mirror status
appdyno mirror close
```

[Every option](#options-of-appdyno-mirror) is at the end of this page. The panes beside a device are on pages of their own: [The Inspector](inspector.md) and [The Network window](network-window.md).

## The window

One capsule in the toolbar says how the device is: "Live · Mirror 60 fps · USB", what it waits for, or a measure under way. A click on it shows the stream's numbers.

That rate is how fast the picture reaches your Mac. What your app drew is **App frame rate** in the Performance pane, and the two differ: a still app is drawn once.

- The buttons on the frame work. Hold the side button for Siri.
- Drop an app's package on the device to install it.
- A purple ring means an agent is driving, and a dot fades where each of its taps landed. An orange ring means something waits for you, and a blue one that you took the device over.
- Every control is in **More Controls** and in the menu bar. One that can do nothing now is dimmed, and one the device does not have is not shown.
- View › **Customize Toolbar…** puts any of them on the bar. View › **Show Device Frame** shows or hides the frame in every window.
- Each window keeps its size and place for its device.

The app speaks English or Turkish, as your Mac does. To choose for this app alone, use System Settings › General › Language & Region › Applications. It follows Reduce Motion, Increase Contrast, Reduce Transparency and Differentiate Without Color, and every state has words and a symbol besides its colour.

## The timeline

The line under the device shows what happened on it, in the order it happened: each step of an agent, each thing you did yourself, each request while a [network capture](network-window.md) runs, and each crash. It stands in the margin the device leaves anyway, so the device is no smaller for it.

| mark          | what it is                                |
| ------------- | ----------------------------------------- |
| purple dot    | an agent's step                           |
| ring          | your own tap, swipe, key or text          |
| blue bar      | a request, as long as it took             |
| diamond       | a warning or an error of the app's log    |
| tall red mark | what failed: a step, a request or the app |

- **Click a mark, or drag along the line**, and the device shows its screen as it was then, with a ring where the touch landed. The capsule says **Past Screen** meanwhile. **Back to Live**, a click on the picture or any key has the device back, and that click or key does not reach the device.
- **The arrows beside the count** go from one problem to the next: ⌥⌘← and ⌥⌘→ from anywhere in the window.
- **Open it** with the arrow at its left end or with ⇧⌘Y: steps, network, logs, CPU and memory each have a lane on one clock. Drag its upper edge for more room. Pinch to see less time or more, and swipe sideways to go back. **Open Request** shows a chosen request whole.
- **With the keyboard on it**, ← and → go from one mark to the next, with ⇧ from one problem to the next, Return opens a request, and Esc goes back to live.

The past screens are kept in this Mac's memory while the window is open. They are never written to a file and no agent gets them.

## When there is no picture

The window says what it waits for, and goes on by itself once that clears.

| you see                                | what to do                                                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| a moon: the screen is off              | click the device, or **Try Again**, to light it                                                                                      |
| a lock                                 | unlock the device. An iPhone's lock screen does not open by a swipe from here: press Home                                            |
| "The device went away"                 | plug the cable in again. A cable that only charges shows no phone at all, so try another                                             |
| the simulator or emulator is shut down | press **Start**. An emulator in a window of its own starts from the app's list. The window goes on once it runs                      |
| "Reconnecting"                         | wait: appdyno starts its helper on the device again                                                                                  |
| **Connecting** for more than 8 s       | **Try Again** asks for a new stream                                                                                                  |
| it stopped, with a reason              | do what it says, then **Try Again**. Another tool holding the device is one such reason. The app's window also tries again by itself |
| a black picture on Android             | the app marks that window as secure, and no tool may read it. The status bar is still drawn                                          |

`appdyno mirror status` and an agent's `show_mirror status` say the same in one word: `connecting`, `live`, `waiting`, `reconnecting` or `stopped`, with what is missing and its fix.

## Pointer and trackpad

| on the window             | on the device                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------- |
| click, drag, double click | a tap, a swipe, a double tap                                                                |
| hold                      | a long press, for as long as it is held                                                     |
| right click               | a long press of 0.8 s. On the frame or beside it, the Device menu                           |
| scroll wheel, two fingers | a drag with one finger                                                                      |
| pinch on a trackpad       | two fingers either side of the pointer                                                      |
| a drag from the bezel     | a finger coming on from the screen's edge. With no frame, start on the picture's last pixel |

## The keyboard

Click the screen, then type. A window never takes the keyboard by itself, also when an agent opens it. A window an agent opened says "Click to control" until your first click, which only gives you control and presses nothing.

Accents and input methods work as in any Mac app. ⌘V types the Mac's text into the device, 4,096 characters at most.

What you type goes to the device alone: no log, session record or list of calls holds it.

- **Simulator:** it takes your Mac's keyboard language as you begin to type. Characters that no US key has go by its pasteboard, so an app may ask to allow the paste.
- **iPhone:** the first letters start appdyno's helper app, which takes about 3 s. Letters typed after a tap on a field wait up to 6 s for it to take the focus. If it does not, they are dropped and the window says so.

## Shortcuts

| control                                                             | shortcut        | what to know                                                       |
| ------------------------------------------------------------------- | --------------- | ------------------------------------------------------------------ |
| Home, Lock, Volume Up, Volume Down                                  | ⇧⌘H, ⌘L, ⌘↑, ⌘↓ | the device's own buttons                                           |
| Back                                                                | ⌘[              | Android                                                            |
| App Switcher                                                        | ⌃⇧⌘H            |                                                                    |
| Siri                                                                | ⇧⌘K             | iOS                                                                |
| Control Center (iOS) or Quick Settings (Android)                    | ⌃⌘C             |                                                                    |
| Notifications                                                       | ⌃⌘N             |                                                                    |
| Spotlight (iOS)                                                     |                 | in the menu alone, as ⌃⌘F is the Mac's full screen                 |
| Press Digital Crown, Turn Digital Crown Up, Turn Digital Crown Down |                 | an Apple Watch simulator                                           |
| Rotate Left, Rotate Right                                           | ⌘←, ⌘→          | turns the device itself                                            |
| Shake                                                               | ⌃⌘Z             | an Android emulator                                                |
| Take Over, Hand Back                                                | ⌃⌘T             | see [Take over and hand back](#take-over-and-hand-back)            |
| Leave the Agent a Note…                                             | ⌃⌘M             | see [Leave the agent a note](#leave-the-agent-a-note)              |
| Paste                                                               | ⌘V              | types the Mac's text                                               |
| Save Screenshot, Copy Screen                                        | ⌘S, ⇧⌘C         | to the Desktop, or the folder chosen in Settings; to the clipboard |
| Record Screen                                                       | ⌥⌘R             | to Movies; the same keys stop it                                   |
| Record Flow                                                         | ⌥⇧⌘R            | see [Record a flow by hand](../guides/record-a-flow.md)            |
| Select Element                                                      | ⇧⌘I             | the next click copies the selector of the element under it         |
| Open Link…, Send Push…                                              | ⇧⌘O, ⇧⌘P        | see [Send a link or a push](#send-a-link-or-a-push)                |
| Zoom to Fit, Actual Size, Zoom In, Zoom Out                         | ⌘9, ⌘0, ⌘=, ⌘-  | Actual Size is one device point to one Mac point                   |
| Reconnect                                                           | ⇧⌘R             | asks for a new stream                                              |
| Show Inspector, Show Performance                                    | ⌥⌘I, ⌥⌘P        |                                                                    |
| Show Timeline                                                       | ⇧⌘Y             | see [The timeline](#the-timeline)                                  |
| Previous Problem, Next Problem                                      | ⌥⌘←, ⌥⌘→        | on the timeline                                                    |
| Performance, Network, Logs, Data, Screen, Device, Flow              | ⌥⌘1 to ⌥⌘7      | the Inspector's tabs                                               |
| Network, Tests, AI Clients, Help in the sidebar                     | ⌃⌘1 to ⌃⌘4      | the hub                                                            |
| Refresh Pane                                                        | ⌘R              | reads the pane shown again                                         |
| Find                                                                | ⌘F              | the pane's search, or the sidebar's where the pane has none        |
| Hide Toolbar, Enter Full Screen                                     | ⌥⌘T, ⌃⌘F        |                                                                    |
| the first eight devices of the sidebar                              | ⌘1 to ⌘8        | the hub                                                            |
| Search Devices                                                      | ⌥⌘F             | the hub; Return chooses the first one found                        |
| New Simulator, New Emulator                                         | ⌘N, ⌥⌘N         | the hub                                                            |
| Open in New Window                                                  | ⇧⌘N             | the hub: a window of its own for the device                        |
| Open…                                                               | ⌘O              | a run's report, a HAR file, a flow or a Maestro test               |
| Settings…                                                           | ⌘,              |                                                                    |
| leave the device's screen                                           | ⌃⇥, ⌃⇧⇥         | to the window's next or previous part; ⇥ alone goes to the device  |

⌘ with an arrow turns the device only while the device has the keyboard. In a field, a list or a tree it does what it does in any Mac app. The Network window has [keys of its own](network-window.md#shortcuts).

## Send a link or a push

**Open Link…** (⇧⌘O) and **Send Push…** (⇧⌘P) open the **Send** panel beside the device. They use the tools an agent does, `open_link` and `send_push`, under the same limits.

For a link, type it and press Return. A second field names the app to open it in, and starts with the app in front. The panel lists the last eight links and the ones the app itself opens. A simulator asks before an app's own scheme opens for the first time: answer it on the device.

For a push, choose the app and a type, fill the fields and choose **Send**. ⌘Return sends from any field. A type this device cannot take is dimmed, with why and what to do. **Payload** sends JSON of your own in place of the fields.

- On a simulator an app that has not allowed notifications takes a push only while it is in front, and no notification shows. Open the app and allow them when it asks.
- After `appdyno push setup`, a push can go through Apple's or Google's servers. A field then takes the app's token, which is hidden as you type and forgotten when the session ends.

[Push and links](push-and-links.md) has each type and what it needs.

## The hub

`appdyno hub` opens it from a terminal, and takes `--focus` and `--allow-devices`.

The sidebar lists what needs you first, then phones, simulators and emulators. What runs stands on top, and the rest has **Start** beside it. The **+** over the list connects a phone or makes a simulator or an emulator.

- A phone's screen opens only when you choose the phone.
- A device you leave for another stays connected. For a while its picture goes on too, so coming back is instant: up to six simulators for 30 minutes, three emulators for 10 and two phones for 2. After that only the picture stops, and it starts again as you come back.
- Under a device's name stands who is on it: **Acme Agent needs you** with an amber hand where an agent asks for you, **You have it · Acme Agent waits** where you took the device over, and else the name of the client whose agent drives it, with a purple sparkle. A client that gave no name is **In use by an agent**. Window › **Side by Side** opens up to 4 such devices in windows beside the hub.
- The app's icon in the menu bar lists the devices with the same states, those that need you first, with what is asked of you. **Hand Back** is there while you have a device. The icon shows a hand while an agent asks for you.
- Network, Tests, AI Clients and Help stand under the devices, in sight however long the list is.

The first time, with nothing running, the hub shows a welcome of three steps, each done on that page and ticked as you do it: run a device, add appdyno to your AI client, copy a request. Help → Welcome shows it again.

### Connect a Phone

Plug the phone in and follow the step on the page. It moves on by itself as the phone's state changes.

| phone   | steps                                                                                                                 |
| ------- | --------------------------------------------------------------------------------------------------------------------- |
| Android | get adb, turn on Developer options and USB debugging, allow this Mac on the phone                                     |
| Xiaomi  | also USB debugging (Security settings) and Install via USB                                                            |
| iPhone  | get Xcode, tap Trust, turn on Developer Mode, which restarts the phone, and let appdyno build and sign its helper app |

Where Xcode has several teams, choose the one to sign with first. With none, add an Apple ID in Xcode. [An Android phone](../guides/android-phone.md) and [An iPhone](../guides/iphone.md) have the same steps for a terminal.

### New Simulator, New Emulator

The sheet asks for a system, a model and a name, and shows the disk each takes. A system that is not on this Mac is listed with its size: **Download and Create** gets it from Apple or Google first. The new device has its row at once, with the download's progress and **Stop**, which leaves nothing behind.

**Lighter** turns off what a test does not use, so the device takes less memory. Open **Choose What Stays On** under it to keep single features, as widgets or sound. For a device you have, **Lighter…** in its row's menu and in the Device menu shows the same list as the device has it: [Single features on or off](virtual-devices.md#single-features-on-or-off).

### Tests

Tests is where you record, measure and replay on one device and one app, both chosen at its top. The app's list is the device's own: the app in front first, then yours, then the rest, by name.

- **Catch a Bug** is for a bug you can make happen again. **Start Recording** starts the app again and records your steps, the log and the last 30 seconds, all into one folder. Make the bug happen and press **It Happened**: the steps are saved and run once, to see if they bring it back. **Stop** saves them and runs nothing.
- **Record a Test** brings the device up and records in its Flow pane. What you do becomes a flow that runs again, saved in the folder Run My Tests runs. With no folder chosen that is `Appdyno Tests` on the Desktop. **Run It**, beside what was saved, opens Run My Tests with it.
- **Run My Tests** runs a folder of flows on this device, or on several at once. There a flow is made a regression test too.
- **Did the App Get Slower?** compares two builds by launch time, scrolling or a flow. Choose the **New build**'s file. The **Old build** is the one on the device now, or a file you choose. Press **Compare**: both are installed and measured in turn, and the page shows each run. It says the difference with both numbers, or why it could not tell. To install each build by yourself, open **Install the builds yourself** under it. **Other measurements** has every other measure.
- **Recent Results** has the newest five runs, bugs and measures. A row opens its page, and **Show All** has every measure.

A bug caught, two builds compared and a regression test made are goals: tasks with their steps laid out beside the device. The first step not done is the one to do now. A step ticks when what it names is really there, such as a flow recording that is open or a file that reads as a flow. Most have a button that does them. An agent can work on the same goal, and each sees the other's steps tick. [Goals](../guides/goals.md) has the rest.

### Commands in the hub

The hub runs the same commands a terminal does. Each row ends in a sentence with its page, and Show Details has the command and all it printed.

| in the hub                                            | command                                        |
| ----------------------------------------------------- | ---------------------------------------------- |
| Save as Baseline, Compare with Baseline, Find Out Why | `perf baseline`, `perf compare`, `perf why`    |
| Measure Everything                                    | `perf survey`                                  |
| Dashboard                                             | `perf dashboard`                               |
| Run, Run…, in Run My Tests                            | `test`, `test --parallel`                      |
| Boot the Pool, Shut Down the Pool, Remove the Pool    | `pool up`, `pool down`, `pool remove --yes`    |
| Timeline, Flight Recorder                             | `timeline`, `flight`                           |
| Measure While I Test, until Stop                      | `measure --until-stopped`                      |
| Run Again, Share…, on a run's page                    | the command the page shows, `test share --zip` |
| Get adb, in Connect a Phone                           | `tools install adb --accept-license`           |
| Pair for Wi-Fi, Forget Pairing, in Connect a Phone    | `pair`, `pair --forget`                        |
| Use This Team, Build Helper App, in Connect a Phone   | `ios team`, `ios build`                        |
| Add to All, in AI Clients                             | `install --yes`                                |
| Add to PATH, Take off PATH, in Settings of the app    | `path`, `path --remove`                        |
| Get Trace Tools, Update, in Settings of a copy by npm | `tools install`, `update`                      |
| Report a Problem…, in Help                            | `record-session bug write`                     |

Measure While I Test closes the live view of the device first, so that your own UI tests can drive it. On Android wait about 3 s before you start them. A comparison is red for a regression, orange when it could not judge and green only for a clear answer.

**The pool** is a set of simulators and emulators appdyno keeps to run flows side by side. Tests › Run My Tests › **Several Devices** has it in a fold, which says how many are ready. Opened, it shows who uses each, boots as many as you set, and says when this Mac has no room for more. [Running flows](flow-runs.md#the-pool) has the pool in full.

Commands for a CI or a script, such as `perf comment` and `perf budget`, are left to the terminal.

### Settings

| pane     | what it holds                                                                                                                                  |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| General  | check for updates by itself, notify you when a device waits, what an agent may do unasked, and where a device chosen in the menu bar opens     |
| Window   | the device's frame, the text size of the Logs, Network and Data panes, the folder for screenshots, and whether each also goes to the clipboard |
| Figma    | a personal access token, kept in the login Keychain, for [comparing a screen with a design](inspector.md#design)                               |
| This Mac | the `appdyno` command on the `PATH` of every terminal                                                                                          |

## Two devices

**Show Beside This One**, in the menu of a row of the sidebar, puts two devices side by side: an iPhone and an Android phone, or one build on two sizes of screen. A touch, a key or typed text then goes to both.

A touch goes to the same thing on the other device, found by its id or its words, not to the same place. Where the other device has no such thing, nothing is touched there and its window says so: "No Send here". Turn **Touches Go to Both** off to use one alone.

Both screens are read before each touch. That took 30 to 60 ms on a simulator and an emulator, and 150 to 250 ms on two phones.

**Measure a Flow…** in the Performance pane runs a flow on one device and then on the other, and says which was slower and at which step.

## With an agent

A window does not take the device from anyone: it opens while an agent works, and your touches go through at any time. `show_mirror status` tells the agent when you last touched the window. [AI Client's Steps](inspector.md#ai-clients-steps) lists what the agent did.

An agent opens and closes windows with `show_mirror`. No picture passes to it that way; it looks with `take_screenshot`. A first window can take longer than 45 s to open, and the call then answers `TIMEOUT`: the same call again waits for that window.

A strip under the device names the agent and says what it did last, or what it could not do and why. Click it for the whole list. It goes 10 minutes after the agent's last call.

### Take over and hand back

**Take Over** (⌃⌘T) has the agents wait while you use the device: to sign in, to look at something, or to set the app right. What an agent is doing at that moment ends first. The ring around the screen turns blue, and the window says **You have the device**. **Hand Back** lets the agents go on, and so does closing the window. **Hand Back** is in the menu of the device's row in the hub too.

- An agent still reads the screen meanwhile. Its next touch waits, and is refused as `STALE` once you hand the device back, with nothing done: the agent looks at the screen you left before it goes on.
- A call waits 45 s at most and then answers `TIMEOUT`. The same call again waits on.
- A command at a terminal, `appdyno test` and a program wait too, and then go on with the step they were at.
- An agent cannot close the window while you have the device.

### Leave the agent a note

**Leave Note…** (⌃⌘M) leaves a note for the agent on the device, such as "Use the other account". The agent reads it with the answer to its next call there, and the strip then says who read it. Until then the × beside the note deletes it. A note holds up to 1,000 characters and waits for 24 hours.

Both are in the Device menu too, where no agent has been on the device yet.

### When an agent needs you

Some things only a person can do: Face ID, a fingerprint, a passcode, an account sign-in, a purchase. The agent is told `needs a person: Face ID`, and you are told by the window with a sound, or by a notification when there is no window.

An agent can also ask you with `ask_person`. The strip under the device says who needs you and for what, and covers nothing of the screen. Press **I'm Done**, or **I Can't…** and say why if you like: the agent reads it and goes on another way. It waits 300 s unless told otherwise, and 3,600 at most.

- A passcode, Allow Paste, a VPN, a profile and a purchase are recognised by the words of the system's alert in English and Turkish only. A device in another language is not announced for those.
- A prompt the app draws itself is not recognised.
- `--quiet` on the server, or Notify when a device waits for you in Settings, turns the notices off. `--silent` turns off the sound of `ask_person`.

## Screenshots, movies and secrets

A window shows the whole screen as it is, and so do **Save Screenshot** and **Record Screen**: a password in a plain field is in them. `record_session` paints over secrets, so use it for what you share.

A movie ends where the picture does, for example when a phone's screen goes dark, and keeps what it has.

## The size of a phone's picture

`--quality auto` starts at the phone's own size. If the phone cannot keep up, the picture goes to a smaller size on the first movement, and you may see it restart once. It can grow again after 30 s. `--quality high` and `standard` stay at the display's size.

## Wi-Fi

A cable is the default. To do without one, pair each phone once:

| device  | pair                                                                               | open                                    |
| ------- | ---------------------------------------------------------------------------------- | --------------------------------------- |
| Android | Wireless debugging, Pair device with pairing code: `appdyno pair <address> <code>` | `appdyno mirror --device <ip:port>`     |
| iPhone  | with its cable in: `appdyno pair --device <udid>`                                  | `appdyno mirror --device <udid> --wifi` |

In the hub, Connect a Phone › Without a Cable does the same. Forget Pairing removes this Mac's half. On the phone, clear it under Settings, Developer, Clear Trusted Computers, or on Android under Wireless debugging.

- The phone must be on this Mac's network. An Android phone needs Wireless debugging left on.
- A phone on its cable goes by the cable, and stands in the list once.
- A touch on an Android phone takes about twice as long to show as by cable. An iPhone's picture is less steady, and starts in the lower mode unless `--quality high` asks otherwise.
- When the network goes, the last picture dims and the window comes back by itself.

## Options of `appdyno mirror`

| option                           | what it does                                                                            |
| -------------------------------- | --------------------------------------------------------------------------------------- |
| `--all`, `--watch`, `--max N`    | every device, new ones as they come, and at most N windows: 8 by default                |
| `--detach`                       | the window outlives the command. Of the options below it takes `--quality` and `--wifi` |
| `--pair`                         | exactly two `--device`, side by side, a touch going to both                             |
| `--quality auto\|high\|standard` | see [The size of a phone's picture](#the-size-of-a-phones-picture)                      |
| `--codec h264\|hevc`             | how a phone encodes its picture. `h264` by default                                      |
| `--wifi`                         | an iPhone paired for Wi-Fi, without its cable                                           |
| `--no-input`                     | a window to look at only                                                                |
| `--focus`                        | gives the window the keyboard as it first opens                                         |
| `--record file.mp4`              | keeps a movie from the first picture on                                                 |
| `--seconds N`                    | closes every window after N seconds                                                     |
| `--headless`                     | streams with no window                                                                  |
| `--takeover`                     | on Android, stops another tool that holds the device's UI automation                    |
| `--allow-devices RE`             | only devices whose id matches                                                           |

## Limits

- An iPhone's picture is experimental: it needs iOS 27 and rests on services of Apple's that are not documented.
- An Android phone needs Android 10 or later.
- The frame's Action button and Camera Control are drawn and do nothing.
- There is no sound.

[The Mac app in detail](mirror-details.md) says how each control behaves and why, and [How the window works](mirror-internals.md) how the picture travels and what was measured.
