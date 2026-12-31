# Evidence, web views and design checks in detail: how each works

[Türkçe](evidence-details.tr.md)

For whoever changes a recording, a report, a web view's tools or a design check: how each works, and where its limits come from.

To use them, read [Evidence](../guides/evidence.md), [Compare a screen](../guides/compare-a-screen.md) or [Web views](web-views.md).

## Video

`record_session` with `kind` `video` and `action` `start` (`file`, `maxSeconds`, default 1,800) and `stop`, one recording per device. It
outlives the process that started it, so `appdyno record-session video start` and `appdyno record-session video stop` work as two commands. A session's
end stops a recording it left running. `appdyno test --video` records each file of a run: see [A run's report](flow-runs.md#what-a-run-leaves).

A `start` while a recording runs is refused `DEVICE_CLAIMED`, and its hint says how that one ends. One that has ended by itself, at its `maxSeconds` or as its recorder went, holds nothing: the next `start` keeps its file as `stop` would, and its answer says when it ended and where the file is. So does a timeline's or the flight recorder's start; theirs is refused while they run. `appdyno test --video` keeps such a one too, then films its goes; one that still runs it leaves alone, and films none.

`stop` reads the file, and a file that does not play is a refusal saying why (a recorder killed before it ended leaves no
index). The answer gives how long the file plays, its frames and size. A `file` given to `stop` is where the video goes, checked as at `start` before the recording ends.

|           | how                                                      | what to know                                                                                                                                                                                                  |
| --------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android   | `screenrecord` on the device, 3 minutes a run, 4 Mbps    | runs are joined into one video by copying their frames, with no dependency; a moment is lost at each join. Runs an encoder change makes unjoinable stay as `name-1.mp4`, `name-2.mp4`, and the answer says so |
| simulator | `simctl io recordVideo --codec=h264`, a QuickTime `.mov` | a frame is written only when the screen changes, so a still screen gives few frames; the time the answer gives is how long the file plays, past its last frame                                                |
| iPhone    | its own stream into a movie, with no second encode       | HEVC 4:4:4 at the phone's own size, from a key picture on; a build without the stream uses `devicectl device capture screen-record`, which not every phone offers                                             |

## Report

`record_session` `report` `start` (`dir`, a folder with no `index.html` in it yet) keeps every call from then on: its arguments, its answer and, after anything that is not a plain read,
the screen and an image of it (not while a timeline runs: its video holds every screen). `stop` writes `index.html` in that folder, with the video recorded meanwhile, the app's log, its
crashes and the measurements taken. So does the end of a session. `write` writes it at any moment, and with no `start` it is a report
of the screen as it is.

While a capture by the probe runs, each step lists the requests its actions began, by id, method, host and path, and how each ended, as the server that ran the step kept them.

The page loads nothing: it has no script, its content policy allows only pictures and video from files, and it names only those in its own folder. Listed secrets and what looks
like a credential are hidden in all text. Typed text, and any argument not known to name something, is shown by its length. An image is painted over where an
element holds a secret or is a password field, and left out if it cannot be painted over. Text drawn with no element behind it cannot be told, and a video is not painted over.

The page's head says what the folder holds, as a test run's does, so read it before you send the folder to anyone: a video first,
as it is not painted over, then the pictures and how many of them had something painted over, the screens, the log and the crash
reports as text, with their secrets hidden, and the size. The answer to `write` and `stop` has the same counts in `contents`.

A report written in a folder that holds `repro.flow`, as the Reproduce a bug goal makes one, is the reproduction's page: what happened in one line (the app's first crash since the folder began, or what the flight recorder kept), what the replay under `replay/` showed, the device and the build, the command that runs it again, the steps as its replay ran them, their secrets hidden as the replay hid them, a listed one or one the flow declares, and a step the replay never reached with its texts hidden, the flight recorder's pages, and the log and the crashes since the folder began. The `run.json` beside it is the replay's record with the whole folder counted, so `appdyno test share` and `appdyno test comment` take the folder as a run's. Each `write` writes it again. While a flight recorder runs, a `write` with no `dir` keeps a page of the last seconds, and a `write` that names a `dir` writes the report there. `record_session` `flight` `write` keeps a page of the recorder this session runs, in the `dir` it names, else where its `start` put them, and where none runs here it says so, and whether another process runs one, rather than writing a report.

## Timeline

`record_session` `timeline` `start`, then the journey, then `record_session` `timeline` `stop` writes `timeline.html` beside the report: the video, touches, frames, requests, the log and memory on one clock, in one file to send. `record_session` `flight` `start` keeps the last seconds of an app and saves them on a crash or a stall. From a terminal: `appdyno timeline` and `appdyno flight`, where `--dir` names the folder they write in. See [One timeline](perf.md#one-timeline) in the performance reference, which also says what the file holds before you send it.

## A problem report

`record_session` `kind: bug`, `action: write`, writes a Markdown file to read before you open an issue: appdyno's and Node's versions, the host, the device's model, and its system where a session has it open, the last 20 calls on the device by tool, each with how long it took and, where it failed, its error code and hint, the last 40 lines of what became of the devices, and the lines of `appdyno doctor`. It holds no call's arguments and no screen text: a hint's quoted words are left out, and a call's message, which can quote the screen, is never kept. Secrets are hidden as in a log, every device's serial and id reads `<device>`, a name a person gave a simulator reads `<name>`, and a path under a home folder starts `~`. What became of the devices is kept by the Mac app and by a device's window in `devices.log` in appdyno's state folder, 600 KB at most: when a device was listed, live, waiting for a person, trying again, stopped and why, and gone, and when this Mac slept and woke. In the report each device is a number. The report goes in `bug-reports` in that folder, or in `dir`, and the answer gives the file and a link that opens a new issue with its title filled in. Nothing is sent: no call opens the link or posts anything, and what goes into the issue is what you paste there. It is written with no device chosen too. From a terminal: `appdyno record-session bug write`. In the Mac app, Help, Report a Problem shows the same report with Copy and Open GitHub.

## Dashboard

```sh
appdyno perf survey --app A [--device S]               # every measure on that device in turn, then the page
appdyno perf dashboard [--app A] [--out dir] [--open]  # the page alone, from what is kept
```

One page of an app's performance on all your devices: what needs attention, what Google Play would count as a slow or frozen session (one session here, never a rate across users), each measure by device (its newest value, marked if it is an estimate or was taken under noise, or why that device cannot read it), and a trend of each with its baseline's band and budget.

It says that an emulator's or a simulator's numbers are relative to this Mac, and that real frame rates, frozen frames, hitches and energy need a phone. Where a number means something else on a device, it says what: a simulator's frames are main-thread pacing, and its energy is this Mac's. With no phone measured for an app, it gives the command for one.

The page is `<measurements dir>/dashboard/index.html`, rewritten after each kept run, and an open page reloads itself. There is no server: one file with no script, which loads nothing. `compare_performance` with `action: dashboard` writes it too, and **Open Dashboard** in the Mac app opens it. See [the dashboard](perf.md#the-dashboard) in the performance reference.

More to read, each in the [performance reference](perf.md):

- `measure_performance snapshot` `also: surface` reads the frames of a `SurfaceView` or a game, which `gfxinfo` never sees, against Google Play's slow sessions.
- `measure_performance launch` with `baselineProfile: true` says of an Android release build whether its Baseline Profile is in the APK, whether it is applied, and what it is worth in cold starts with it and without: [A Baseline Profile](perf.md#a-baseline-profile).
- `measure_performance snapshot` `also: battery` gives an Android app's battery signals: wake locks by tag, wakeups and jobs, with no power model.
- `measure_performance snapshot` `also: anonMemory` gives its memory as Google Play judges it: anon RSS and swap by process state, and bitmaps.
- `measure_performance snapshot` `also: startInfo` says why it last started, from Android 15.
- `measure_performance frames` says why slow frames and hangs were slow.
- `compare_performance` `action: functions` says which functions moved between two profiles.

## Network

`capture_network` `paths` says what each way sees on this device, and why not. `start` takes the best one for the app, or the one `via` names; `read` and `stop` give a bounded list.

| way       | where                                                                                                                                                                                                 | sees                                                                                                                                                                                                                                               | bodies                                                                                   |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `proxy`   | Android: `settings put global http_proxy`, through `adb reverse` for one on this Mac, put back at `stop` or the session's end. Simulator: follows the Mac's proxy, and this tool does not change that | every HTTP request of an app that keeps the system proxy; for HTTPS only the host unless your proxy decrypts it                                                                                                                                    | only in the proxy's export, only where it decrypted                                      |
| `probe`   | simulator: an `NSURLProtocol` injected into the app, which restarts. Android 14+, a debuggable build: a class loaded into the app as it restarts, which sends its requests to appdyno's proxy         | URLSession requests: method, URL, status, time, size. Not background sessions, `WKWebView` or `Network.framework`. Android: the requests of clients that ask the system's proxy, as `HttpURLConnection` and OkHttp                                 | with `bodies`: headers and text bodies, to 4 MB each                                     |
| `bytes`   | Android: `dumpsys netstats`                                                                                                                                                                           | an app's bytes and packets; not the loopback                                                                                                                                                                                                       | no                                                                                       |
| `packets` | Android 14+: Perfetto's `android.network_packets`                                                                                                                                                     | an app's packets by remote port and direction, read at `stop`                                                                                                                                                                                      | no                                                                                       |
| `trace`   | iPhone, an app signed for development (`get-task-allow`): Instruments' HTTP Traffic, the app launched again under the recording                                                                       | its URLSession requests: method, URL, status, time, size and the phases of its own connection; a failed request is said to fail, not why. Not a web view's, nor `Network.framework`'s. Read at `stop`, which takes about a minute and ends the app | with `bodies`: headers and text bodies, to 4 MB each, in the HAR `save` writes at `stop` |

With no `proxy` given, on an Android device that is on none, `start` runs appdyno's own proxy on this Mac and points the device at it, until `stop`: it reads every app's HTTP whole, and HTTPS whole where the app trusts the capture's own CA, else by its host from its second connection to it, where the app's refusal says so. Its `read`, `bodies`, `mock`, `throttle` and `check` are the probe's, the same rules taking the same requests, with the same seven `fail=` words. See [appdyno's network proxy](network-sources.md#appdynos-network-proxy) for what each does and what it does not see, and [SECURITY.md](../../SECURITY.md) for what it can read.

Otherwise the proxy is one you run. `read` lists what it saw from a file, `har`, its session exported as HAR, which any
proxy app writes. A list holds what went through the proxy from any client, since `start`. To see HTTPS
through a proxy, the device trusts its CA: `set_device` `certificate` puts one there
and takes it back ([A CA a device trusts](device-settings.md#a-ca-a-device-trusts)). An iPhone's proxy is in its Wi-Fi settings: it has `read` with `har`, and appdyno's own once a start has set it there, once the Mac app pairs it by a QR, or where the server was started with `--proxy-address` and `--proxy-client`, the iPhone's address, and a person points the iPhone there.

The probe does more than list. A `read` of all its requests is folded: the failed ones first, each host once, a path asked several times in one line, pictures counted; `contains`, `method` or `status` gives each request its own line, `after` what is new since an id, and `id` one request whole with what the session measured of it. A request that has started and not ended stands after the list as `in flight`. `save` writes the capture as HAR 1.2, cleaned as an answer is. `mock` sets rules that answer, fail, delay or send elsewhere the requests they take, or changes one by its id, and `throttle` slows the app's requests; both end with the capture. `check` waits for a request that fits, as a flow's `request` step does. On a simulator, while the probe is in, the app's own check of a server's certificate (pinning) is not asked, so a server the app would refuse is let through. On Android the app's own checks stay, and a pin of its own fails the request: [The probe in an Android app](network-sources.md#the-probe-in-an-android-app) says what it costs and what it does not see.

One capture runs on a device at a time: a `start` while one runs is refused `DEVICE_CLAIMED`, and `stop` ends it. A packet trace ends by itself after 10 minutes, and keeps what it saw for `stop`: a `start` after that reads it as `stop` would, says what it saw in its answer, and begins the new one.

## Web views

`inspect_app`: `web_pages`, `web_elements` (the DOM at tap coordinates, to read where the accessibility tree does not), `web_click` (a CSS
selector), `web_eval` (a script), `web_measure` (a CSS selector: what it names, up to 5). On Android it speaks the DevTools protocol to the `webview_devtools_remote_<pid>` socket of a debuggable
app, through `adb forward`. On a simulator it speaks to the socket Safari's Web Inspector uses, and from iOS 16.4 a page shows only if the app set
`isInspectable`. An iPhone is not reached this way. One connection to a simulator's inspector serves a call and the calls in the minute after it, as the inspector serves a new one only some 10 s after the last one closed; a new one is waited for as long as the inspector takes, up to 15 s and once more on a fresh connection, and a timeout names the inspector. On the command line each call is a process of its own, so a call within 10 s of the last can take up to those 10 s. On a simulator, `web_pages` marks the tab that shows as `(showing)`, by what each page's own document says, and `inspect_app` and `read_screen` read that one; on Android it lists each page once. With no page to inspect it says that a page still loading is listed once it has loaded, and to ask again.

`web_measure` answers, for each element the selector names, its margin, border, padding and content boxes in the page's CSS pixels, and in tap units where the web view shows on the screen, so a measure can be followed by a tap. It gives the element's `style` attribute as written, and one line of its computed style: `display`, `position`, `box-sizing`, `font-weight`, `line-height`, `background-color`, `opacity`, `z-index`, `overflow`, `transform`, and a flex or grid box's own properties, each only where it differs from its default; `width`, `height`, `font-family`, `font-size` and `color` always, as the engine gives them resolved; `margin`, `padding` and `border` where one side is not 0. An element not drawn, as one with `display: none`, has no box. Past 5 it says how many more the selector names. Any other property is one `web_eval` away, as the answer's last line says. It reads no element's value. A transformed element has the boxes of its drawing, with its `transform` said; an inline one across two lines has the box that holds them.

`read_screen` marks what a web view shows as `web`, and adds what the page holds and the accessibility tree does not, by coordinates and
selector, waiting at most 3 s for the page, and says when it left it unread. An app that is not debuggable still shows what its web view tells accessibility.

## Flutter

A Flutter app's semantics are in the accessibility tree, so `read_screen`, selectors and taps work on it, a release build's as well. A
debug build's own widgets come with `read_screen` `views`, from its Dart VM service, each with the file and line that made it and the
element that shows its words, on Android and on a simulator, with no Flutter tool running: see
[A Flutter app's widgets](screen.md#a-flutter-apps-widgets).

## React Native

For React Native, `inspect_app` talks to Metro on this Mac and needs no device: `rn_targets`, `rn_logs` (the JS console over the Hermes
runtime's DevTools protocol, for `ms`, secrets hidden), `rn_reload` (every app connected to that Metro, by its own route, or with `target` that one alone, by its runtime) and `rn_dev_menu`: the dev menu of a debug build. An Android device in use is sent the menu key and a simulator a shake, which reach it alone; an iPhone, or no device in use, is reached through Metro, as Metro's own d key does it, and the menu opens in every app connected to that Metro. With a device in use, the answer says whether the menu came up on its screen. Tested against a stand-in for Metro only, not a real app. Left out: the
component tree and JS profiles. On Android, a device reaches Metro through your own `adb reverse tcp:8081 tcp:8081`. `metro` is `localhost`, `127.0.0.1` or `[::1]` and a port, so this Mac calls no other host, and a runtime's socket that Metro names on another host or port is not opened.

## From a finding to the code

`check_screen` `accessibility` says of each finding what to search the source for and the API to change, so an agent goes from a finding to the line that fixes it with no other call. A finding's line ends with its key: `id/pay` an Android resource id, `tag/pay` a Compose test tag, `#pay` an iOS accessibility identifier, else the element's words in quotes. For each rule of the failed findings listed, a line `fix` names the API in the words of the toolkit that drew the element, as `fix name: React Native accessibilityLabel`; where that is not known, the platform's two toolkits, each named, as `fix name: SwiftUI .accessibilityLabel(_:), or UIKit accessibilityLabel`. It never says what a label should say: those words are a person's.

In the data each finding has `key`, `origin` and `fix`. `origin` is the toolkit, `framework`, and what said so, `by`:

- `semantics-id`: Compose's flag on its own node;
- `class`: an engine's or a web view's class on the element or above it; on Android, a node Compose did not flag, so a view's, where the app's package shows no engine or could not be read;
- `view-probe`: on a simulator with the view probe, the view under the element and the root it hangs from (a SwiftUI hosting view, the host of an app's representable, Flutter's one view, React Native's root);
- `app`: the engine the app's package or bundle ships, Flutter's or React Native's, which may share its screens with native ones;
- `screen`: for a finding with no element, what draws most of the screen;
- `none`: `unknown`. An iPhone, and a simulator app with no probe and no engine in its bundle, are `unknown`, as no accessibility tree tells SwiftUI from UIKit.

`fix` has `api`, its `framework`, `alt` (the other toolkit's, where the origin is unknown) and `grep`, the key as the source writes it. A web view's element has none. Where the device observed anything, and on each screen of a sweep, whose rules find more, the check reads once what tells the origin: the simulator's view probe, or the app's package on Android, once a session for each app.

| Toolkit       | The key, as `grep` writes it                 | Some of the APIs                                                                                                                                                    |
| ------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SwiftUI       | `.accessibilityIdentifier("pay")`            | `.accessibilityLabel(_:)`, `.accessibilityAddTraits(.isButton)`, `.frame(minWidth:minHeight:)`                                                                      |
| UIKit         | `accessibilityIdentifier = "pay"`            | `accessibilityLabel`, `accessibilityTraits`, `textColor`                                                                                                            |
| Compose       | `testTag("pay")`                             | `contentDescription`, `Modifier.semantics { role = Role.Button }`, `Modifier.minimumInteractiveComponentSize()`                                                     |
| Android views | `@+id/pay or R.id.pay`                       | `android:contentDescription`, `android:labelFor`, `android:minHeight`                                                                                               |
| React Native  | `testID="pay"`                               | `accessibilityLabel`, `accessibilityRole`, `accessibilityState`, `minWidth` and `minHeight` in the style, `allowFontScaling`, `accessible`                          |
| Flutter       | `Semantics(identifier: 'pay') or Key('pay')` | `Semantics(label:, button:)`, `MergeSemantics`, `ExcludeSemantics`, `InputDecoration(labelText:)`, `BoxConstraints(minWidth:, minHeight:)`, `MediaQuery.boldTextOf` |

A React Native `testID` reaches the device as the element's id: a resource id on Android, the accessibility identifier on iOS. `hitSlop` widens the touch alone, not the frame the check measures, so a target's fix is its `minWidth` and `minHeight`. A Flutter `Semantics(identifier:)` reaches the device the same way; a `Key` never does, so `Key('pay')` matches only where an app gives both one name. On Android an id with no `pkg:id/` comes from no layout file, and Compose's come flagged, so where the app's package was not read it is `unknown` between React Native and Flutter.

A round of the loop takes two calls after the first: a change to the source, `manage_app` `build_and_run`, and `check_screen` `accessibility` again, whose line `since the last scan of <app>` says which ids were fixed, are still failing, are new or are gone. An element taken out reads `gone`, never `fixed`.

## Visual comparison

`check_screen` `visual_baseline` saves the screen as `name` under `dir` (default `./appdyno-baselines`, to commit with your project). `visual` refuses
with `CHECK_FAILED` past `tolerance` (percent of pixels, default 0.1; a pixel counts if a channel differs by more than 16), and writes
`name.diff.png` (what differs in red, masks in blue) and `name.actual.png`. `masks` are `x,y,w,h` in tap units or `text`, `id`, `role`, refused `NOT_FOUND` where they name no element; the status bar is always left out.
A baseline holds for one size of screen, and the refusal says so.

## Against a design

`check_screen` `design` compares the screen with a design's frame given as a file in `design`: Figma's nodes JSON (`GET /v1/files/:key/nodes?ids=`), the XML of Figma's `get_metadata`, or appdyno's own frame JSON. Where the file holds several frames, `node` picks one by its id, as `1:2`. `design` may also be a Figma frame's link, as `https://www.figma.com/design/KEY/App?node-id=1-2`, once a token is saved.

`appdyno figma token` reads a personal access token from standard input, or asks for it unseen at a terminal, and keeps it in the login Keychain alone: make one in Figma › Settings › Security, with `file_content:read` and `file_metadata:read`, and `file_comments:write` for the Mac app's **Comment in Figma…**; tokens last at most 90 days. The server reads it only to call `https://api.figma.com`: first the file's meta, for its version, then, where nothing is kept for that file, frame and version, the frame's nodes, kept in the state folder. A frame read before is read again by the meta alone. Its picture is asked apart, by Figma's images call alone and never its nodes again, only where a check needs it and none is kept: where the frame gives no colours of its own, or `dir` keeps pictures. It is drawn at the device's scale, 4 at most, and kept beside the nodes. Figma refusing it is said in the answer in that refusal's words, a token refused, a rate limit and its wait, or Figma not reached, and the check goes on without it. The token is in no answer, log, report, recording or file, and a log hides anything shaped as one, `figd_…`.

A token Figma refuses is said as refused, with how to make a new one, and nothing is tried again. A rate limit is said with its wait in words, and on a seat that allows only a few file reads a month, that a file has no such limit, an export or an agent's own Figma tool; a wait under 10 s is waited once. With no token saved a link is refused, saying how to save one, and any other link is refused. `appdyno figma status` says whether a token is saved, Figma's last answer and the cache's size, and `appdyno figma forget --cache` empties the cache.

The frame is scaled to the screen's width and moved onto it by the median offset of the texts both show. Each element is paired with a node by its words, then by its layer name, then by where it stands, as a price whose digits changed. Each line says one difference, in pt on iOS and dp on Android:

```
Design "Login" 393×852 on iPhone 17 393×852 (×1, moved 0, +6 pt by 3 texts alike): 4 of 4 matched; 1 differ, 0 missing, 0 extra.
≠ "Sign in" button: 8 pt lower, 10 pt taller. Certain. node 1:4, ref e2
```

`≠` is a place, a size, or a colour read from the screenshot more than 3 apart by CIEDE2000, with the style's name where the design gives one; `−` a text of the design that is not on the screen; `+` an element with a name the design does not draw. Each is `Certain`, `Likely` (paired by place, or a colour read from pixels) or `Needs a person`. The status bar, the home indicator, the keyboard and what `masks` name are left out on both sides, and the answer says what it could not compare, as the type sizes the screen does not give. Where the frame gives no colours of its own, as the XML of `get_metadata` does not, they are read from its picture: Figma's, for a link, else a `.png` of the same name beside the file, as `login.png` beside `login.xml`.

`dir` keeps three files: `overlay.png`, the screen with each difference outlined in red where the screen has it and in blue where the design has it, numbered as `diff.json` lists them; `onion.png`, the frame's picture laid half over the screen where the comparison put it, scaled and moved; and `diff.json`, every difference with its boxes, in pt or dp. With no picture of the frame, `onion.png` is not written, and the answer says why.

In the Mac app, a device's Inspector › Screen › Design compares the same way, in the hub, and draws what differs over the device, the frame's picture over it or beside it, with a bar under the device to choose; **Comment in Figma…** posts a person's comment on a difference, pinned to its node, on their Post alone, where the token has `file_comments:write`. No tool posts one ([Design](inspector.md#design)).

### A design's accessibility

`check_screen` `accessibility` with `design` judges the frame in place of the screen, by the rules a screen's audit has, and audits no screen: each text's contrast over what lies under it, by the colours the frame declares, at its size and weight (large text is WCAG2ICT's 18 pt, or 14 pt bold: 24, or 18.662 bold, in the frame's pt or dp), and each layer named as a control (`Button`, `Icon button`, `Link`, `Tab`, `Switch`, `Checkbox`, `Radio`, `Chip`, `Slider`, but not what holds them, as a tab bar) by its size and its spacing. Sizes are in pt, or in dp where the device in use, or else the one selected, is an Android one. The first line names the frame, and each finding its node:

```
WCAG 2.2 AA, design frame "Sign up" 393×852 pt: 1 failed, 0 for a person; 2 of 55 criteria tested, 53 not. Not a conformance result.
F 1w4t 1.4.3 certain 2.6791:1 #9E9E9E on #FFFFFF node 1:3 "We never share your email"
also: platform 1 (under 44 pt: node 1:6)
not tested: 1.1.1 1.2.* 1.3.* 1.4.1-2,4-5,10-13 2.1.* 2.2.* 2.3.1 2.4.* 2.5.1-4,7 3.1.* 3.2.* 3.3.* 4.1.*
```

What a frame cannot tell is said as not tested, never as passed: the name a screen reader reads, a field's label, an icon's contrast, a text cut or grown. Target size is for a person where nothing failed, as what a person taps is told by a layer's name alone. A text over a gradient, a picture or a layer seen through is counted as not measured. `settings`, `baseline` and `dir` are a screen's, and are refused with `design`.

## An accessibility baseline

**Fixed** means the finding is in the file, its element is on the screen, its rule ran, and it is not found now. The file holds many screens, so a finding whose element is not on this one says nothing. A scan the device cut short calls nothing fixed. A finding with no element, anchored `none:` and its rule, belongs to no one screen, so no run calls it fixed: take it out by hand once it is gone. A run with `--update-baselines` takes the fixed ones out of the file, and the pull request shows the file shrink.

A finding is its id and what the id is made of: the platform, the app, the rule and the anchor. The anchor is the element's identifier as the app's code sets it (an Android resource id or Compose test tag, an iOS accessibility identifier), else its kind and place among its kind under the nearest element that has one. It never holds the element's words, what a field holds, where the element is, what was measured, the device or its serial: what a person typed lives in those, and none of them is written. An identifier is the app's own, so an app that builds one from what a person typed, as a row's id from a name, would put that in the file; review the diff. In an identifier the file hides more than an answer does, as git keeps it for ever: a secret the run hides (a flow's `secret`, one in `APPDYNO_SECRETS`), and an e-mail address or a JWT anywhere in it becomes `•••`, as `#session_•••`. A bearer token, an API key or a password in a link is hidden where it starts a word of the identifier, not where an `_` joins it to the word before. An identifier such as `#price_note` stays as it is.

The file is written sorted, two spaces deep, with no time and no tool version in it, so a write that found nothing new changes no byte, and one that did shows each finding added or gone as one block. A field the file does not know is refused, with its name, and so is a date that is not one: `expiry` for `expires` would otherwise waive for ever without a word.

A finding is matched in its own platform, app and standard, by its id, rule and anchor. The same element keeps its id after a change to its words, a rotation or another screen density. A rule that changes what it finds, in a later appdyno, shows as fixed and new: `--update-baselines` takes both in.

- **The file.** `.appdyno/a11y-baseline.json` at the project's root (the nearest folder above a flow that holds `.appdyno` or `.git`), or the path a flow's `audit baseline=` or `check_screen` `baseline` names. It is JSON: `version` 1, `findings` and `waivers`, sorted, two spaces, one field a line, so that a pull request's diff shows a finding added or gone as one block. It holds no time, no tool version, no device and no serial, so a write with nothing new changes no byte.
- **A known finding** is `id`, `platform`, `app`, `standard`, `rule`, `criteria`, `anchor` and `variant` where a setting found it, as `dark=on`: the value it was checked at, kept as written. The id is a hash, and the anchor is what the id is made of: the element's identifier as the app's code sets it, its kind and its place among its kind. Never its label, text, value, place on the screen, the message, what was measured or the words to search for: what a person typed lives in those, and none of them is written.
- **A waiver** is `id`, or `rule` with an optional `anchor` (`*` matches any run of characters), a required `reason`, an optional `expires` (`YYYY-MM-DD`, in UTC, counting through that day) and an optional `by`. A waiver that has run out counts for nothing, and the answer names it.
- **Unknown fields are refused**, with the field named, and so is a date that is not one. A file of a newer version is refused, not half read.
- **Matching** is like with like: the same platform, app and standard, then the id's first four characters, the rule, the anchor and the setting, as a re-scan compares with the last one. The setting is matched by its name alone (`dark`, `text`, `contrast`, `bold`, `landscape`), not its value: a light phone checks dark mode `on` and a dark one `off`, and text is checked at 2.0 on Android 14 and at 1.3 before it, so a file written on one reads as `known` on the other, and a write there keeps the value already in the file. A finding a live waiver matches is `waived`; else one in the file is `known`; else it is `new`. The outcome is not compared: a finding that went from for-a-person to failed at the same place is the same finding.
- **Fixed** is a finding in the file whose element is on this screen and whose rule ran, and which is not found now. One whose element is not here says nothing, as the file holds many screens. A scan the device cut short says nothing fixed.
- **The gate.** A flow's `audit` step with a baseline counts only `new` findings that pass its `gate=` against `max=`. Its failure names the new ones, and every audit with a baseline says, after the step's line, how many are new, known and waived, which are fixed, and which waivers ran out. The project's file is used where it exists; a `baseline=` a step names must exist.
- **Writing it.** Only on request: `appdyno test --update-baselines` (or `run-flow run --update-baselines`) writes from each audit step whose file is named or there, so a team that only refreshes visual baselines gets no file it did not ask for; `check_screen` `accessibility_baseline` with `baseline` writes from one screen. A write merges: in the scan's platform, app and standard it puts in what is new, takes out what is fixed or now waived, and keeps every other finding and every waiver's words. A file there that does not read as a baseline is refused, never written over. A gate run never writes.
- **MCP.** `check_screen` gains `baseline` (a path) and the value `accessibility_baseline` of `check`, and nothing else. The file is read and written only inside the folders the server writes in, as `dir` is.
- **Left out on purpose:** JUnit cases and `pr.md` lines for each new finding, a baseline in the library's `audit`, a waiver for one platform or app alone (an `id` already is), and rule versions in the file.
