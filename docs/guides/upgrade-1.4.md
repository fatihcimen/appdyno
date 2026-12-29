# Upgrading from 1.3 to 1.4: the gate's exit code and new questions

[Türkçe](upgrade-1.4.tr.md)

Version 1.4.0 renames nothing. This page is what a 1.3 setup may meet, in the order you meet it.

The 28 tools keep their names, commands and arguments, and whatever is new may be left out. What differs is the gate's exit code 3, a few calls refused or answered otherwise, a few more questions, and a bigger catalog.

## In short

| what you have                                         | what to do                                                           |
| ----------------------------------------------------- | -------------------------------------------------------------------- |
| a CI step that tests the gate's exit code for `1`     | [read `3` too](#the-gate-exits-3)                                    |
| `appdyno test --measure` in CI                        | [expect the gate's exit code](#the-gate-exits-3)                     |
| a flow that finds a web page's heading by `role=text` | [find it by its text, or `role=heading`](#flows-that-find-otherwise) |
| a flow that finds a field by what was typed in it     | [check what it holds](#flows-that-find-otherwise)                    |
| a flow that taps what a panel covers, Android or iOS  | [close the panel, or act in it](#flows-that-find-otherwise)          |
| a session that opens more than 4 devices              | [hold 4 at most](#refused-now)                                       |
| iPhone profiles of more than one team                 | [name the team](#refused-now)                                        |
| a server started below its project's root             | [start it at the root](#refused-now)                                 |
| a flow that holds a listed secret, exported           | [write it as `${SECRET_1}`](#refused-now)                            |
| a server where nobody answers a question              | [see what asks now](#new-questions)                                  |
| a client that counts its tokens                       | [the catalog is bigger](#the-catalog)                                |
| `.flow` files, the library, the tools' names          | [nothing](#what-stays-the-same)                                      |

## The gate exits 3

The performance gate has a third outcome. A change it could not decide (`noisy`, `few-samples`, `refused`, `steps-changed`, or neither a baseline nor a budget) exits 3, where `appdyno perf compare` and `perf why` exited 1. A regression or a broken budget still exits 1, and no regression 0; a regression anywhere wins.

- `appdyno test --measure` exits by the gate, where it exited 0 whatever the gate said: 1 for a file it calls slower, 3 for one it could not decide. A first measured run, before its baseline, exits 3. `appdyno test merge` exits the same way.
- A measured file a busy host kept from being measured is not run, and exits 3.
- `perf budget` exits 3 for a flow whose unnamed steps moved since its baseline, and `appdyno measure --gate` exits as the gate does.
- JUnit writes an undecided file as `<skipped message="inconclusive: …">`, and a measured file the gate did not pass has a case of its own, `<file> (measure)`.

A check of `!= 0` keeps working. A check of `== 1` misses an undecided change: test for `3` as well, or give the gate `--inconclusive fail`, which exits 1 where it would exit 3, or `--inconclusive pass`, which exits 0. The flag changes the exit code alone, never the gate's text. [How the gate decides](performance.md#how-the-gate-decides) says what each outcome means and what would decide it.

## Flows that find otherwise

- A web page's heading in Safari or Chrome is `heading`, where it was `text`: a flow that found one by `role=text` no longer finds it. Find it by its text alone, or `role=heading`.
- A field named only by its placeholder keeps that name once filled, so a selector's `text` finds it by that name and no longer by what was typed in it: `check_element` `check: text` with `equals` reads what it holds.
- On Android, an element wholly under a view of the app drawn over it, as a player kept open over search results, is no longer read or found: a flow's tap on it went to that view, and is refused now, saying what covers it. Close the view, or act in it. The agent on the device is replaced at the first call, as one of an older protocol is.
- From 1.4.1, on iOS, a row of the app under a panel kept over it whose picture shows nothing of the row is no longer read or found either, and a flow's tap on it is refused alike. A row under the panel's own words is still read.

## Refused now

- A session holds at most 4 devices: a fifth `use_device` is refused `INVALID_ARGUMENT`, naming those held, where 1.3 opened any number.
- Where Xcode holds profiles of more than one team, the iPhone runner is no longer signed by one picked among them: name the team, by `signing: { team }`, `APPDYNO_IOS_TEAM`, or `appdyno ios team <id>`, which keeps it. [Signing by a team](iphone.md#signing-by-a-team) has the steps.
- A `budgets.json` that does not parse fails a measured flow.
- `run_flow` `export` refuses a flow that holds a listed secret as it is, naming its step and `SECRET_1`: write it as `${SECRET_1}` with `secret SECRET_1`.
- `transfer_files` `push`, `manage_app` `install`, `read_logs` `symbols` and a `dsym` read only where a tool reads, or from `~/Library/Developer/Xcode`, and a package from `~/Downloads` too: a package in another folder is refused `POLICY_DENIED`; move it into the project, or give its folder with `--allow-write`. `compare_performance` refuses an `app`, `scenario` or `deviceClass` that is a path.
- A tool call's `run_flow` reads a flow, and every file it brings in, only in the folders a tool reads: the folder the server runs in, the state folder's for what tools make and the `--allow-write` folders, by real path. A server started in a subfolder of a project whose `.git` or `.appdyno` is above it refuses its flows, `POLICY_DENIED`, where the project's `.appdyno/test.json` or a `_setup.flow` lies above that subfolder: start it in the project's root, or give the root with `--allow-write`. A command line, `runTests`, `replay` and the Mac app's Measure Journey read where they name, as before.
- The gate checks a flow's measured steps against its baseline's. A step named with `as=` whose action changed, or that is gone, is refused by name. Unnamed steps that moved are said once for the flow, `steps-changed`, which exits 3. `perf baseline` adds no run whose steps it would not continue. A baseline kept before 1.4.0 is not checked.
- Under a system alert, a touch under it, typing and any key but the device's own buttons are refused `NOT_FOUND` with nothing sent, naming the alert's words and buttons, where on iOS XCTest tapped its cancel or default button first. Answer the alert first, by `answer_alert` or a touch on the alert itself; a flow answers it by `alert allow` or `alert deny`. The iOS runner is replaced at the first call, as one of an older protocol is.

## Answered otherwise now

- A web page in Safari or Chrome is read as paragraphs: the texts and links of one block are one line, each link by its ref.
- `capture_network` `stop` says what ended, how many requests the capture saw and where its list went, with those still in flight, where it answered with the whole list its reads had given. A trace and a packet trace, read at their stop alone, still list them there.
- A device that will not open leaves its files not run, not failed: the line reads `NOT RUN`, the counts end `, 2 not run`, and the verdict is FAIL `because: 2 not run`.
- An Android phone keeps nothing of appdyno after a session: its agent is stopped and `/data/local/tmp/appdyno` removed, where no other host uses it. The next session's first call takes about 6 s more on HyperOS. `APPDYNO_KEEP_AGENT=1` keeps it; emulators keep it anyway.
- `set_device` `network` `slow` on an emulator from Android 13 is Android's own download cap, 30 kB/s, as on a phone, with no delay and uploads at full speed: from emulator 36.5 the console's speed reached its mobile network alone, never its Wi-Fi.
- A value of `--param` or `--env-file` that holds `{lane}` or `{serial}` has them replaced in every run, `{lane}` by 1 outside a parallel run.
- A file a tool call may not read is refused `POLICY_DENIED` whether it is there or not, where one that was not there was `NOT_FOUND`.
- A listed secret that a call itself gave, as a selector's text or a link, is `•••` in its answer and its refusal.

## New questions

These ask the person first, as the window, the client or the Mac app asks, and are refused where nobody can be asked. A server started with `--locked` refuses each with no question.

- `set_device` `certificate`, each time.
- `manage_app` `reset_permission`, and `manage_app install` with `fresh: true`, as `manage_app uninstall` asks.
- `transfer_files` `prefs` removing a key, with `value: null`.
- `capture_network` `send` with a method other than GET, HEAD or OPTIONS, unless `--allow-urls` holds its address.
- `manage_simulator` `download`, and `create` with `name: android` where it downloads first, naming what comes from Google, its size and Google's Android SDK License Agreement.
- The first `manage_app install` of an `.aab` or an `.apks`, before it fetches bundletool.
- A flow's `fresh clear` over MCP.

A client started on this Mac over stdio that declares no elicitation is no longer refused at once: the device's live window shows the question, and the call answers within 45 s. [What asks the person first](../reference/tools.md#what-asks-the-person-first) has each, and [Server options](../reference/cli.md#server-options) has `--locked`, which [On CI or a shared Mac](clients.md#on-ci-or-a-shared-mac) recommends there.

## The catalog

The catalog a client reads in every session is 36,855 characters, from 26,838 in 1.3.10: 1.4 added no tool. The parameters and actions above take the room, and since 1.4.2 each tool says what its shared arguments are, and since 1.6.2 what every argument is. It was 46,690 before 1.7.0, which says the same in fewer words and adds `debug_app`. A client that counts its tokens can list only the groups it uses, as `appdyno mcp --toolsets core,network,perf`: [Listing only some tools](../reference/tools.md#listing-only-some-tools) gives each group's size.

## What stays the same

- The tools' names, their commands and every argument 1.3 had.
- `.flow` files: a flow recorded with 1.3 replays in 1.4, but for a web heading found by `role=text` and a field found by what was typed in it.
- `appdyno test`, its flags and its report; only a measured run's exit code follows the gate.
- The library: `appdyno/device` and `connect` only gained calls, options and types.
- The devices, the Mac app and the state folder: nothing to set up again.
