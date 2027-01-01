# The Inspector: performance, logs, data and settings beside a device

[Türkçe](inspector.tr.md)

Seven tabs beside a device's screen show what the app does and change the device, by the same calls an agent makes.

Open it with ⌥⌘I, in the hub or in a device's own window:

| keys | tab                         | what it answers                                                                                 |
| ---- | --------------------------- | ----------------------------------------------------------------------------------------------- |
| ⌥⌘1  | Events                      | what happened on the device: [Events](#events) and [Flow Recording](../guides/record-a-flow.md) |
| ⌥⌘2  | Network                     | which requests it made. See [its own page](network-window.md)                                   |
| ⌥⌘3  | [Logs](#logs)               | what the app logged, and its last crashes                                                       |
| ⌥⌘4  | [Data](#data)               | its files, preferences and databases                                                            |
| ⌥⌘5  | Screen                      | [Accessibility](#accessibility), [Views](#views) and [Design](#design)                          |
| ⌥⌘6  | Device                      | [Settings](#settings) and [Apps](#apps)                                                         |
| ⌥⌘7  | [Performance](#performance) | how fast the app is now, and whether it got slower                                              |

Each tab has its name under its symbol. Where the Inspector is too narrow for seven names, only the chosen tab has one; the others say theirs under the pointer. ⌘F searches the pane shown. ⌘R reads Accessibility, Data, Design, Device and Apps again; the others follow the app by themselves. ⌘C copies the rows you chose in Events, Apps, Accessibility, Data and Views.

Drag its edge to make it narrower or wider, from 320 to 560 points. In a narrow window it closes by itself, and comes back when there is room.

Nothing is read while a pane is hidden. A measure and a recording each hold back what would disturb them, such as an audit or a restart of the app, and the pane says so.

## Events

Everything that happened on this device in one list, the newest first: an agent's steps, what you did in the window, each request while a capture runs, and the log's warnings, errors and crashes.

Choose a row to see the screen as it was then. The [timeline](mirror-details.md#the-timeline) under the device goes to the same moment, and a mark clicked there chooses its row here. Esc brings the device back live. **Open Request** shows the request you chose in Network; a double-click does the same.

The menu beside the search narrows the list to **Problems**, **AI Client**, **You**, **Network** or **Logs**. The "2 problems" on the timeline opens the list with only those.

**AI Client** lists an agent's work as runs. A run names the client, its time and how many calls it made and how many failed; open it to read the calls. Typed text is shown by its length, and secrets are hidden. **Copy Run** copies a run as text.

**Record Flow**, at the foot of the pane, keeps what happens next as a flow: see [Keep what your agent does](../guides/record-a-flow.md#keep-what-your-agent-does). What is listed already cannot become a flow.

## Performance

The pane shows the CPU, memory and frame rate of the app in front, with the last minute of each. A reading the device does not give is a dash with the reason, never 0. A simulator counts an app's frames only once a measure has started it so: until then **Measure Scroll** stands in the frame rate's row.

To measure, press **Measure Now** beside **Launch Time** or **Scrolling**, or choose **Measure a Flow…**, which takes a flow file. The app restarts, and the window's picture holds still until the measure ends, so that mirroring adds no load. **Stop** ends it early, and nothing is kept.

**Results** lists what was measured on this device for this app. Each is judged against the clean runs before it: "Regression +553 ms", "Improvement -40 ms" or "Could not judge: 3 of 5 samples". **Open Dashboard** opens the page of every kept run. [The gate](perf.md#the-gate) says how the verdict is reached.

A journey ends in **No regression**, **Regression found** or **Could not judge**, with why. Where more samples would settle it, **Measure Again** measures once more and judges both goes together.

### Live numbers

**Show Performance** (⌥⌘P) puts a card for each measure beside the device: frame rate, jank, frozen frames, CPU, memory and network. What each device gives:

| device           | frame rate    | jank, frozen                    | CPU, memory, network |
| ---------------- | ------------- | ------------------------------- | -------------------- |
| simulator        | the window's  | only under in-app frame capture | read                 |
| Android emulator | the device's  | read                            | read                 |
| Android phone    | the device's  | read                            | read                 |
| iPhone           | the display's | no                              | CPU and memory       |

A frame rate has no right value, as a still screen draws nothing. It is judged only by the share of its frames that came late. An iPhone's number is its display's, which a mirror alone keeps near 20.

## Logs

The log of the app in front, as it comes, with tokens and passwords hidden. Choose a level from **Everything** to **Errors only**, search, or pause it. Clear View empties the view and never the device's log.

**Crashes**, beside it, lists the app's last 5 reports. Each opens to its first lines and the path of the whole report on your Mac.

An app of the system's is named and not read. On an iPhone the log begins at the session's first launch or read of the app, and the pane says from when.

## Data

What the app in front has stored: files, preferences and SQLite databases. It works on a simulator, an emulator, a debuggable Android app and an iPhone app signed for development. A release build on an Android phone cannot be read, and the pane says so.

- **Files:** choose a file to see a picture, a plist, JSON, text or a database's tables. **Save All to Desktop** copies the whole container. **Add File…** puts a file of yours in the folder chosen. **Reveal in Finder**, in **…** at the foot, works for a simulator.
- **Preferences:** choose a key, then **Set** or **Remove**, each with **Undo**. The app is stopped first. On an iPhone preferences can only be read. A DataStore file and encrypted preferences are listed under **Not read**.
- **Databases:** a table shows its first 50 rows. A `SELECT` typed in the field runs on a copy, so nothing is written back. **Copy as CSV** takes the rows shown.

Values that look like a token, a secret or a password are hidden. **Show Real Values**, in **…** at the foot, shows them in this window until the pane closes; an agent never gets them this way.

On a simulator, the groups of an app in an App Group are offered beside its own data.

## Accessibility

The pane checks the screen shown a second after it stops changing, as `check_screen` does. The menu chooses the standard: WCAG 2.2 AA at first, or 2.1 AA, 2.0 AA or 2.2 AAA.

Failures stand first, each marked Certain, Likely or Needs a person. Choose one to see it marked on the device. Good practice and the criteria no check tests are folded at the end. "No failure found" is not a conformance result, and the pane says how many criteria were not tested.

- **Check With Settings** checks again under the largest text, the other appearance, Increase Contrast, Bold Text and landscape, and restores each after.
- **Baseline…** takes a baseline file, so that only what is new since it stands out. **Update Baseline** writes it, and says how many went in and out, with **Undo**. See [An accessibility baseline](../guides/accessibility-baseline.md).
- **Export** writes `scan.json`, the picture and a crop of each finding to a folder on the Desktop.

After a fix, each finding says New, Still failing or Fixed.

## Views

The app's own views in 3D, in layers, with their outline under the picture. Drag to turn them, **Spread** to pull the layers apart, **Face Front** to turn them back.

Click a view to choose it, and click again for the one behind it. It is marked on the device, and its class, id, words, frame and the constraints that place it stand under the list. **Copy Picture** copies it as an image.

- **Simulator:** choose **Restart With In-App Capture** first. The app starts again.
- **Android:** any app. Layout parameters come from a debuggable build only. A Compose screen shows Compose's nodes.
- **SwiftUI:** the pane shows the UIKit views SwiftUI is built on, and none of its own text and shapes on iOS 27.2.
- **iPhone:** it gives no views.

## Design

Compare the screen with a Figma frame: paste the frame's link, or drop its file on the pane, and choose **Compare**. This pane works in the hub.

What differs, what is missing and what is extra are listed with how far apart they stand, such as "12 pt lower" or "fill #1E88E5, design #0D47A1". Choose one to see it on the device.

The bar under the device draws the comparison there: **Overlay** outlines each difference, **Onion Skin** lays the frame's picture over the screen, and **Side by Side** puts it beside.

A link needs a Figma token, saved in [Settings](mirror.md#settings) › Figma. A file needs none. **Comment in Figma…** posts a comment you write, and stands only where the token may comment. No agent can post one. See [With a design](../guides/compare-a-screen.md#with-a-design).

## Settings

Set the device's conditions, as `set_device` does: dark mode, text size, language, network speed, battery, location, a proxy and more. Each row shows what the device reads now, and a dot marks what you changed here.

**Restore All** puts back what was changed, and names each before you press it. Closing the window or choosing another device does the same. What a running agent changed stays with the agent.

- **Filter** finds a row by its title.
- **Presets** sets a saved group of conditions at once, and **Save Current…** keeps the present ones under a name.
- **Certificate** puts a CA on the device for a proxy. It is trusted at once, and the row says whose it is, with **Take Back**. On a phone, which takes none this way, it gives the steps to follow there.
- What this device has not got is folded in one line, "Not on this simulator (7)".
- On a phone, Wi-Fi, mobile data, airplane mode and the proxy cannot be set here, as each could cut its link to the hub.
- A simulator's app shows a new language after it starts again.

[Device settings](device-settings.md) has every condition and which device takes it.

## Apps

Launch, quit, remove and install apps. A double click launches one. On a phone Remove asks first, and says what goes with the app; on a simulator or an emulator it removes at once.

To install, drop a package on the pane or on the device, choose **Install…**, or take one from **Recent Builds**. It takes an `.apk`, `.aab`, `.apks`, `.app`, `.ipa`, a `.zip` of an app or an `.xcarchive`. The app's data is kept unless you choose **Fresh install**. See [Installing and building](apps.md#installing-and-building).

On iOS the system's apps are listed too, under your own. On Android only what was installed is.
