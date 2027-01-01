# Debugging a failure: from a crash or a stall to its cause

[Türkçe](debugging.tr.md)

The app crashed, froze or showed the wrong thing. Find out why from the log, the crash report and a recording of the moment.

## The app crashed

The answer to the action that killed it says so, with the app's last log lines. This one is from [the shop example](../examples/shop/README.md):

```text
APP_NOT_RUNNING: tapped @7rwa "Place order"; the app died: EXC_BREAKPOINT SIGTRAP Trace/BPT trap: 5 (/Users/you/Library/Logs/DiagnosticReports/Shop-2027-01-01-221640.ips)
its last log lines:
2027-01-01 22:16:38.316 Df Shop[76753:66ee185] (libswiftCore.dylib) Swift/ContiguousArrayBuffer.swift:695: Fatal error: Index out of range
hint: launch_app starts it again; why it died is above, with its last log lines, and read_logs with source crashes has the whole report
```

Then read the crash report, which names the function:

```sh
appdyno read-logs --source crashes
```

For a release build, give it the symbols. On iOS that is the `.dSYM` or the folder that holds it, on Android the folder of libraries that keep theirs:

```sh
appdyno read-logs --source crashes --symbols build/Release-iphoneos
```

An app the system ended for memory leaves no crash report. On an iPhone the answer then says `killed for memory`, where iOS wrote down why.

To see the values it crashed with, put the debugger on the app and make it crash again. It stops at the line, before the app is gone:

```sh
appdyno debug break throw --app com.example.app
```

See [Stop where it goes wrong](../reference/debugger.md#stop-where-it-goes-wrong).

## The app hangs

Ask while it hangs. The first line of the answer names the line of your code the main thread is in:

```sh
appdyno debug stacks --app com.example.app
```

```text
com.example.app: the main thread is in knownCost() StallScreen.swift:10, which called clock_gettime; it was there all of the 1 s looked at: it is held
```

## Something is wrong, and nothing crashed

Read what the app logged since the last action:

```sh
appdyno read-logs --level warn
```

| you want                            | add                      |
| ----------------------------------- | ------------------------ |
| lines with a word                   | `--contains checkout`    |
| a longer time                       | `--since 5m`             |
| more lines                          | `--limit 200`            |
| notifications an Android app posted | `--source notifications` |

A failed request often stands behind a wrong screen: [Network debugging](network.md) finds it.

For a wrong value, [stop the app at a line](../reference/debugger.md#stop-where-it-goes-wrong) and read its variables.

## It happens now and then

Turn on the flight recorder. It keeps the last seconds of the app and saves them when the app crashes or stalls:

```sh
appdyno flight --app com.example.app --seconds 30
```

It runs until Ctrl-C. An agent calls `record_session` with `kind: flight` and `action: start`. The page it saves holds the video, touches, frames, requests, the log and memory on one clock.

It costs the device something: on one Android phone the CPU stood 9.5 points higher. Use it to look for a fault, and leave it off while you measure.

## Reproduce it, step by step

Ask your agent for the `reproduce_bug` goal, or print it:

```sh
appdyno goal reproduce_bug --app com.example.app
```

It ends with a flow that brings the bug back, and a page with the evidence. Keep that flow: once the bug is fixed, it is the test that it stays fixed. See [Goals](goals.md) and [Flows](flows.md).

## Leave something to look at

| what                                             | how                                                 |
| ------------------------------------------------ | --------------------------------------------------- |
| a video                                          | `appdyno record-session video start`, then `stop`   |
| every call with its screen, as a page            | `record_session` `kind: report`, `start` and `stop` |
| video, touches, frames and requests on one clock | `appdyno timeline --app com.example.app`            |

Read a report before you send it: passwords are painted over in its pictures, and a video is not. [Evidence](evidence.md) has the details of each.

## From an accessibility finding to the code

`check_screen` with `kind: accessibility` gives each finding a key to search your source for, and the API to change:

```text
fix name: React Native accessibilityLabel
```

[From a finding to the code](../reference/accessibility.md#from-a-finding-to-the-code) lists the keys for each toolkit.
