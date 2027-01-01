# App logs, crashes and notifications

[Türkçe](logs.tr.md)

What `read_logs` returns on each device, how to filter it, and how to put names on a release build's crash.

```sh
appdyno read-logs
appdyno read-logs --contains "checkout" --since 5m --level warn
appdyno read-logs --source crashes
```

With no `since` it reads from when the last action began, so what a tap set off is in it. Secrets are hidden.

## Logs and crashes

### Which log is read

| device    | what it reads                                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Android   | logcat of the app's process, and of the one that died last                                                                     |
| simulator | the simulator's log. Below `debug`, the app's own lines, and only the errors of Apple's frameworks                             |
| iPhone    | the app's lines, from the session's first `launch_app` or `read_logs` on. A text the app did not mark public reads `<private>` |

On an iPhone nothing from before the log was followed can be read. To have an app's first lines, launch it with `launch_app`.

Its info and debug lines are not followed there at first, as an app that is followed for them runs several times slower. Read with `--level debug` to have them, from then on: the app is slow until a flow runs or two minutes after the last such read, and the answer says so. Lines of the default level, `NSLog`'s, errors and faults are always there.

### How lines are shown

What every line repeats, as the day and the process, is said once under the first line. A line the log repeats, with the same tag, level and words, is said once, where it came first, with its count and when it came last. A stack trace is never folded.

```
12:31:10.703 4250 E MESA: Failed to open rendernode: No such file or directory ×84, last 12:33:38.542
```

`limit` counts the lines shown, so these 84 are one, and keeps those that came last. A message of several lines is kept whole, so `limit` never cuts one.

Where not every line fits, the app's own stay and those of the system's libraries go first, such as an iPhone's network library or an Android phone's graphics. The first line counts both: `3 older lines and 11 lines of the system's libraries left out`. `contains` and a higher `limit` bring them back.

### Filtering: `contains` and `since`

`contains` keeps the lines with its words, whatever their case. `since` is a time, or how long ago: `30s`, `5m`, `2h`.

### Crashes

`source: crashes` lists the app's crashes: the newest with the head of its stack and the path of its whole report, and each older one in a line, with its file. A report's file holds that crash alone. For an Android crash appdyno makes it once, and keeps an app's 20 newest from each device.

| device    | what it reads                                                                                              |
| --------- | ---------------------------------------------------------------------------------------------------------- |
| Android   | crashes, ANRs and every exit with its reason, as `SIGNALED status 9`. An app that was killed did not crash |
| simulator | this Mac's DiagnosticReports for that simulator                                                            |
| iPhone    | the phone's crash reports for that app, and whether it was ended for memory                                |

macOS keeps about 25 reports a day of one crash of one app and then writes no more. A simulator app's crash past that still has its time and its reason here, which appdyno reads from this Mac's log. It has no file and no stack.

An iPhone app ended for memory leaves no crash report. Where iOS wrote one of its own, the answer says so: `killed for memory: per-process-limit, 3072 MB, in front`. iOS does not write one every time.

### Symbols for a release build

A release build's stack has addresses in place of names. `symbols` puts the names back:

| platform | give `symbols`                                                                               |
| -------- | -------------------------------------------------------------------------------------------- |
| iOS      | the `.dSYM`, or a folder that holds it                                                       |
| Android  | the folder of libraries with their symbols, as `merged_native_libs/.../out/lib` of the build |

It has to be the same build. If it is not, the answer says which build id it wanted and which it found.

Android keeps few reports of a loop of crashes. The answer says when a crash left none.

### Notifications

`source: notifications` lists what the app has posted and still shows, on Android: the time, the channel, the importance, the title and the text. `contains` and `limit` narrow it. Only the app under test's are read.

```
1 notification of dev.appdyno.fixture from the notification manager's dump
dismissed ones are not kept: Android keeps them only with notification history on, a setting of the person
shown 2026-11-21T16:55:42.402Z fixture_orders importance 3: "Order shipped" Box #42 arrives tomorrow
```

A simulator and an iPhone have no such list to read. In a flow, the step `notification contains=` waits for one: [Flow files](flow-files.md#steps-that-look-and-wait).
