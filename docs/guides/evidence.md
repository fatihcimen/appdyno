# Evidence: keep a video, a report or a timeline of what happened

[Türkçe](evidence.tr.md)

Leave something a person can look at: a video, a report of every step, a timeline, or a problem report.

| you want to show                         | take                                                                |
| ---------------------------------------- | ------------------------------------------------------------------- |
| the screen, as it moved                  | [a video](#video)                                                   |
| every step of a session, with its screen | [a report](#report)                                                 |
| what was slow, or what was asked when    | [a timeline](#timeline)                                             |
| the seconds before a crash               | [the flight recorder](#timeline)                                    |
| a problem in appdyno itself              | [a problem report](#a-problem-report)                               |
| what a flow's run did                    | [the run's own report](../reference/flow-runs.md#what-a-run-leaves) |
| what changed on a screen                 | [a comparison](compare-a-screen.md)                                 |

An agent takes each with `record_session`, by its `kind` and `action`.

## Video

```sh
appdyno record-session video start --file checkout.mp4
appdyno record-session video stop
```

```text
checkout.mp4: 7.4 s, 2 frames, 1080x2400, avc1
```

The two commands can be minutes apart: the recording goes on after the first has ended. It stops by itself after 1,800 s, or after the `maxSeconds` you give. A session that ends stops the recording it left running.

A device records one video at a time. A second `start` is refused with `DEVICE_CLAIMED`, and the hint says how the running one ends. If the last one stopped by itself, the next `start` keeps its file and says where it is.

`stop` reads the file before it answers. A video that does not play is refused, with the reason.

| device    | what to know                                                                                |
| --------- | ------------------------------------------------------------------------------------------- |
| Android   | recorded 3 minutes at a time and joined into one file; a moment is lost at each join        |
| simulator | a `.mov`, with a new frame only when the screen changes, so a still screen gives few frames |
| iPhone    | recorded at the phone's own size, in HEVC                                                   |

While the Mac app shows an iPhone, its window makes the video: it shows that it records, and **Stop Recording** there ends it.

Where the parts of an Android video cannot be joined, they stay as `name-1.mp4` and `name-2.mp4`, and the answer says so.

A video is not painted over: a password typed into a plain field can be seen in it.

## Report

A report is one page with every call of a session: its arguments, its answer, and a picture of the screen after each action.

```json
{ "kind": "report", "action": "start", "dir": "checkout-report" }
```

Do the steps, then call `stop`. It writes `index.html` in that folder, with the video recorded meanwhile, the app's log, its crashes and the measurements taken. The end of the session writes it too. `write` writes it at any moment. With no `start` before it, the page shows the screen as it is.

While a [network capture](network.md) by the probe runs, each step lists the requests it began and how each ended.

### Before you send it

The page's head says what the folder holds, and the answer to `stop` has the same counts in `contents`. Read them first:

- Text: listed secrets are hidden, and whatever looks like a credential. Typed text is shown by its length.
- Pictures: painted over where an element holds a secret or is a password field. Text drawn with no element behind it cannot be told, and stays.
- Videos: not painted over.

The page has no script and loads nothing from outside its folder.

### The page of a reproduced bug

The `reproduce_bug` [goal](goals.md) leaves a folder with a `repro.flow` in it. A report written there becomes the page of that bug: what happened in one line, what the replay showed, the device and the build, and the command that runs it again. `appdyno test share` and `appdyno test comment` take the folder as they take a run's.

## Timeline

The video, touches, frames, requests, log and memory on one clock, in one file:

```sh
appdyno timeline --app com.example.app --seconds 30
```

An agent calls `record_session` with `kind: timeline`, `start` and `stop`. [One timeline](../reference/perf.md#one-timeline) says what each device gives, and what to look for before you send it.

The flight recorder keeps the last seconds of an app the same way, and saves them when it crashes or stalls:

```sh
appdyno flight --app com.example.app
```

[Debugging a failure](debugging.md) shows it at work.

## A problem report

For an issue about appdyno itself:

```sh
appdyno record-session bug write
```

It writes a Markdown file to `bug-reports` in appdyno's state folder, or to `dir`. Read it, then paste it into the issue that the link in the answer opens. Nothing is sent for you.

| in the file                                                     | not in the file                           |
| --------------------------------------------------------------- | ----------------------------------------- |
| the versions of appdyno and Node, and the host                  | the arguments of any call                 |
| the device's model and system                                   | a serial or an id, which reads `<device>` |
| the last 20 calls by tool, with their time, error code and hint | any text of the screen                    |
| what became of each device, when and why, 40 lines at most      |                                           |
| what `appdyno doctor` says                                      | your home folder's name, which reads `~`  |

In the Mac app, Help, Report a Problem shows the same report.
