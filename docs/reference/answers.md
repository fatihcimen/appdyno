# What a tool answers, how it finds an element, and refusal codes

[Türkçe](answers.tr.md)

How an action reports what changed, how a target is matched to an element, and what each refusal code asks you to do.

## What an action answers

An action answers once the screen has settled, with what changed on it. You rarely need a read before the next call.

- `settled` means the screen held still.
- `changed` means the screen differs from before the action, in layout or text. It does not say that the action caused it.

A web page that is still loading is waited for, up to 10 s. If it has not come by then, the answer says `the web page was still loading` and is not settled. A read after an action with `read: none` waits for it up to 3 s and says the same, and a check that something is absent does not pass before the page is there. A touch that loads another page in a web view is answered with the whole screen, as a navigation is.

A launch waits up to 3 s for its screen to hold still for 200 ms, and a link up to 5 s. On iOS a spinner on the screen holds that wait. Where one never stops, the first line of the answer names it, as `(a spinner kept turning)`.

A part that moves by itself, such as a carousel, does not hold the wait for long. The answer is `settled`, and its first line names the part, as `(moving: promo_slide at y 162-182)`.

A launch whose screen lists nothing yet, as a React Native app's while its code loads, is watched for 3 s more. If nothing has come by then, the answer says `the screen lists nothing after 3 s`, and asks for another read or a screenshot, as a game or a canvas draws everything itself.

A launch that stands on the app's logo, with nothing on it to touch, waits up to 5 s for the page after it. If none has come by then, the answer says `nothing here takes a touch yet, 5 s on: the app may still be opening`. An app that stays on such a screen is not waited for again in that session, and one that ran already is not waited for at all.

If nothing changed, the answer says "no change seen in N ms" and tells you to use `check_element` with `timeoutMs` where you expect a slow reaction.

While a capture by the probe runs, an answer also names the requests the action began, by their ids, with those that failed and one it made more than once: [The requests an action began](network.md#the-requests-an-action-began).

### The structured answer

Every answer's `structuredContent` holds its whole text as `text`, beside the summary, as a client may show either part alone; what was done (`done`) is the text's first words, and is left out of `structuredContent` where the text holds it.

A failed call is an `isError` answer whose text starts with its `code` and ends with its `hint`, both in `structuredContent` too, and a failed action says whether its touch went out (`dispatched`).

A plain `capture_network` `read` tells of every request in a few lines. Its `entries` hold the latest of them whole, as many as `limit` asks: 50 where it is not given, 200 at most.

An action reads a screen nobody has seen before it touches it, and on a locked phone it is refused with `DEVICE_LOCKED`. Cancelling a request reaches the device, and long operations report progress.

### When another app is in front

An answer warns when the app left the front by itself, and names the app that is there now. It does not warn after a key, a Settings page, another app's launch or a stop, as those leave it on purpose. With `read: none` a touch by words or by a ref warns so too. On Android one by its place is refused with `STALE`, and not sent, where another window came in front since the last read. An action that brought another app up, as a link that opened in Safari, says which one.

### An app's own text

What an app wrote never reads as a line of the answer. Text with a line break in it, as a label, a preference or the clipboard, is shown on one line, in quotes, its break as `\n`. A log message, a crash's stack and a network body keep their lines, and each line after a message's first, and each of a stack or a body, starts with a bar, `|`.

### Whether a failed action touched anything

A failed action ends with one of three sentences, and a client reads the same in `dispatched`:

| the answer ends                | `dispatched` | what to do                          |
| ------------------------------ | ------------ | ----------------------------------- |
| "no touch was sent"            | `false`      | fix the target and call again       |
| "the touch was sent"           | `true`       | read the screen before you go on    |
| "the touch may have been sent" | `unknown`    | read the screen before trying again |

In `run_steps` it is the whole call that is told: where a step before the one that failed acted, `dispatched` is `true`, and the answer says which steps stand, as `step 3 sent nothing; steps 1 and 2 did, and stand`. It begins with the step that failed, `step 3 of 5, tap_screen (2 after it not run)`, and lists what those before it did after that. Send only what is left.

A target that is not there is refused before any touch. A scroll that ran out of list has swiped, and a typing that found no field may have tapped for the focus.

### A touch looks at the screen first

An action reads the screen first, unless it was read since the last action and under 20 s ago. A phone locks itself about a minute after the last touch, and a blind swipe can open Spotlight from a lock screen.

### A locked phone

Reads and touches on a locked phone are both refused with `DEVICE_LOCKED`. On Android a keyguard with no lock is dismissed first, and an iPhone with no passcode is opened by a launch.

To get past it, unlock the phone by hand, or save its passcode once: [A saved device passcode](device-settings.md#a-saved-device-passcode). What was run is in [How the tools were tested](tools-tested.md#a-locked-phone).

### Refusal codes

A refused call's `code` is one of these, and its `hint` says what to do next.

`TIMEOUT`, `DEVICE_GONE` and `AGENT_UNAVAILABLE` are worth one more try, as the device may answer the next time; the others fail the same way until something changes.

The library exports them as `ErrorCode`, and [Protocol](protocol.md#errors) has each one's number on the wire.

| code                     | what it means                                                                                                                               | what to do                                                                                                                                                                                                                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TIMEOUT`                | the device did not answer in time, or the call waited 5 minutes for its turn on it                                                          | read the screen, as the touch may have gone, then try once more                                                                                                                                                                                                                                                         |
| `CANCELLED`              | the client cancelled the call                                                                                                               | read the screen: the touch may have gone                                                                                                                                                                                                                                                                                |
| `DEVICE_GONE`            | the device was disconnected, or stopped answering                                                                                           | try once more; `list_devices` says whether it is still there                                                                                                                                                                                                                                                            |
| `AGENT_UNAVAILABLE`      | appdyno's helper on the device, the agent or the runner, could not be reached                                                               | try once more                                                                                                                                                                                                                                                                                                           |
| `AGENT_CONFLICT`         | another UI automation tool holds an Android device, or another process uses its agent                                                       | the answer names it and how to stop it; a server started with `--takeover` stops it itself                                                                                                                                                                                                                              |
| `AGENT_VERSION_MISMATCH` | the helper on the device, or the one built here, is of another version than this appdyno                                                    | the hint says which: build it again, or update or close the process that uses it                                                                                                                                                                                                                                        |
| `UNSUPPORTED`            | this device or platform cannot do it                                                                                                        | the hint says what to use instead, where there is something                                                                                                                                                                                                                                                             |
| `PERMISSION_REQUIRED`    | it needs a person: the terms of an Android download, a prompt on the device, or a call that nobody said yes to, by `--ask` or over `--http` | a person answers, or allows it ahead of time: [What asks the person first](tools.md#what-asks-the-person-first)                                                                                                                                                                                                         |
| `NOT_FOUND`              | nothing matches the target, or no app or file has that name                                                                                 | a touch's answer shows the screen as it is now; `manage_app` `list` names the apps                                                                                                                                                                                                                                      |
| `NO_FOCUS`               | there is text to type and no field has the focus                                                                                            | tap the field first, or give it as the target                                                                                                                                                                                                                                                                           |
| `APP_NOT_RUNNING`        | the app is not running, or died under the action                                                                                            | the answer says why it died, with its last log lines; `launch_app` starts it again                                                                                                                                                                                                                                      |
| `POLICY_DENIED`          | it is outside what the server allows: its devices, apps, links and folders, or `--no-home`                                                  | a path can be one inside the allowed folders; the rest only the person who starts the server changes, by its flags                                                                                                                                                                                                      |
| `INVALID_ARGUMENT`       | the arguments are wrong                                                                                                                     | the hint says which one, and what it takes                                                                                                                                                                                                                                                                              |
| `STALE`                  | the target was read on a screen that has since been replaced                                                                                | read the screen again, then act                                                                                                                                                                                                                                                                                         |
| `SCREEN_OFF`             | the screen is dark, so a touch would reach no window                                                                                        | on Android the host wakes the phone and touches again by itself; where it still comes, wake the phone and try again                                                                                                                                                                                                     |
| `INTERNAL`               | appdyno failed in a way it did not expect; the message says what the error said, with long paths cut short                                  | read the screen; if it comes again, report it with its message                                                                                                                                                                                                                                                          |
| `AMBIGUOUS`              | more than one element matches the selector                                                                                                  | narrow the selector, or use a ref: [No match, or several](#no-match-or-several)                                                                                                                                                                                                                                         |
| `CHECK_FAILED`           | a check does not hold, or a wait for one ran out                                                                                            | the answer says what it found                                                                                                                                                                                                                                                                                           |
| `BUILD_FAILED`           | the project's own build failed                                                                                                              | the answer quotes what the build said                                                                                                                                                                                                                                                                                   |
| `DEVICE_CLAIMED`         | another live process holds the device, or a recording or capture of it still runs                                                           | stop it, or share the device: [Sharing a device](virtual-devices.md#sharing-a-device); the hint says how it ends                                                                                                                                                                                                        |
| `DEVICE_LOCKED`          | the phone is locked, and no saved passcode opened it                                                                                        | if `list_devices` says a passcode is saved, `set_device unlock` opens it; if none is, ask the person to unlock it, or to give its passcode, and save that with `set_device passcode`. Never guess a passcode, and never repeat one a person gave: [A saved device passcode](device-settings.md#a-saved-device-passcode) |
| `OFFLINE`                | the package registry, or a pinned tool's release, cannot be reached                                                                         | try again when online                                                                                                                                                                                                                                                                                                   |
| `APP_STOPPED`            | the app stands still in a debugger, at a breakpoint, a throw or a crash                                                                     | `debug_app` `continue` or `detach` lets it run on: see [The debugger](debugger.md)                                                                                                                                                                                                                                      |

An Android device takes one UI automation client at a time, and appdyno's agent holds it while a server or a command is connected to it: `adb shell uiautomator dump` then ends `Killed` and writes nothing. `read_screen` reads the same tree.

## Targets

A target is a `ref`, a point `x` and `y`, or a `selector` `{ text, id, role, index }`. It is looked up on a fresh read just before the action.

If another window comes in front in between, a selector is looked for once more there. A ref or a point is refused `STALE`, as what it named was on the screen before.

### How text matches

Text matches without case or accents, so "istanbul" finds "İstanbul". It is held against an element's whole words, also where the list cut a long label short. An exact match beats a partial one, and an answer says when it found the text only as part of a paragraph.

A text that a row of a list names means the row, not the list around it.

### Where the touch lands

A touch lands in the middle of its element. Where a smaller control sits there, as Pause does in a mini player, it goes to a clear point of the element, and the answer says where. A switch row is touched on its switch.

A `swipe_screen` with `until` stops once its element is far enough on the screen to be touched. If several match, it stops and lists each, as `found 3 that match text="Names" after 1 swipes: …`, so that a touch can name one by its ref or `index`.

### No match, or several

Several matches are refused with `AMBIGUOUS`, and listed with their refs. Narrow the selector, add an `index`, or use a ref.

No match waits a moment, then refuses with `NOT_FOUND` and the nearest labels. If something else is in front, the refusal says so first: another app, or a system alert, which `answer_alert` answers.

A sheet or a dialog hides the app under it from a read, which says so in a line: `a bottom sheet is open over the app: "Choose a plan"; what is under it is not listed until it closes`. A refusal then says so first, and how to close it: `a bottom sheet is open over the app: "Choose a plan"; close it (back, or a tap outside) or act in it`.

An element that another view covers is left out of a read, as the results behind a video player are. Naming it is refused, with what covers it: `text="Result 9" names @a1b2 "Result 9", which is covered by @c3d4 "Now playing Pause", drawn over it: a touch there lands on that`.

A read takes at most 5,000 elements, those on the screen first. Past that it says what it left out: `the read stopped at its limit, after 5000 elements: at least 1234 more were left out, so one not listed here may still be there`.

Content scrolled under a navigation bar or a tab bar still counts as shown.

A touch refused as `NOT_FOUND` or `STALE` also shows the screen as it is now, so the next try needs no read. How much it shows follows `read`: what differs, all of it with `full`, nothing with `none`.

### A system window over a target

A touch is held while a system window that comes and goes lies over its element: a heads-up banner, the notification shade, Control Center. It waits up to 8 s for the window to go, then refuses with `STALE`, naming the window. A system alert refuses at once.

A touch at `x` and `y` is sent as given. On an iPhone and a simulator a notification banner is not read, so it does not hold a touch.

### A target under the keyboard

A target under the on-screen keyboard is reached by closing the keyboard and looking once more. A flow's step does the same. If the app keeps its keyboard open, the touch is refused as `UNSUPPORTED`, so that no letter is typed by mistake.

With the keyboard up, a `swipe_screen` moves only the part of the list above it.

## Steps in one call

`run_steps` runs up to 30 steps in the order written, across screens. A ref or a selector need exist only when its step runs.

- It stops at the first failure, and says which step failed and why. The steps before it have been done.
- A step is written `{ tool, ...arguments }`, with its arguments beside `tool`. A step that is no tool refuses the whole call before anything is done.
- A step may name its own `device`. Each line then starts with its device's name, and each device's screen is shown once, after its last step.
- `{ tool: 'wait', ms: 5000 }` lets that much time pass, from 1 to 15,000 ms.

When a target was there at an earlier step and has gone, the refusal says what came between: `id="begin_button" was shown at step 2, and the screen changed to "Details" before step 4`.

## When the app dies under an action

If the app dies under an action, the action is refused with `APP_NOT_RUNNING`. The answer says what the action did, the crash report's reason, and the app's last log lines from the first one that says why. In `run_steps` this ends the call, naming the step.

If appdyno could not check, a line says so: `not checked for a crash: could not read whether it still runs: …`.

## Waits

`check_element` waits at most 15000 ms a call. Call it again to wait longer.

- `check` `moves` watches the element, or the whole screen, for `timeoutMs`, 2000 ms unless given.
- `equals` is the text that a `text` check wants, and is refused with any other check.
- `expect: false` asks the opposite of any check.

A wait for an element passes once the element has stayed for 200 ms, so a frame of a screen on its way in or out does not pass it. One that saw its element go says so: `it was shown, then the screen changed to "Details"`.

A selector goes in `selector` in every tool and step that takes one, `read_screen` and `check_element` among them, as `{"tool":"tap_screen","selector":{"text":"OK"}}`: its words given at the top are refused, with the call in that shape in the hint.
