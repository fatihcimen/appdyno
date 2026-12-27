# appdyno/device: read a screen and touch it from TypeScript

[Türkçe](library-device.tr.md)

Read the screen as elements, find one by a selector, and touch a point, for a program that wants the device and not a tool's answer.

```ts
import { aim, nameOf, openDevice } from 'appdyno/device';

/** Reads the screen, taps the control its words name at a point of its own, and gives the words of the screen after. */
export async function tapByWords(serial: string, text: string, log: (line: string) => void) {
  const device = await openDevice(serial);
  try {
    const target = aim(await device.screen(), { text });
    const { settled } = await device.tap(target.point, { before: target.on });
    log(`tapped ${nameOf(target.element)} at ${target.point.x},${target.point.y}`);
    if (!settled) log('the screen still moves');
    return (await device.screen()).elements.map((e) => e.label);
  } finally {
    await device.close();
  }
}
```

`appdyno/device` is a second entry of [the library](library.md). It exports `openDevice`, `select`, `aim` and `nameOf`, with the types of what they take and give.

It does less than the tools do. It asks no person before a touch, reads no words from a picture, and puts nothing back at `close`. For those, use [`connect`](library.md#connect).

## openDevice

`openDevice(serial, options)` takes a serial or a pool name, and holds the device for this process until `close`.

| option         | what it does                                                                       |
| -------------- | ---------------------------------------------------------------------------------- |
| `app`          | the app the screen is read for, and the one `logs` reads                           |
| `allowDevices` | the devices it may drive, a regular expression. Another is refused `POLICY_DENIED` |
| `waitMs`       | how long to wait for a device that another process holds                           |
| `share`        | `true` drives a device another process holds, and holds it from no one             |
| `policy`       | the limits below                                                                   |
| `signing`      | [what signs an iPhone's runner](library.md#signing-an-iphones-runner)              |

A device that another process holds is refused `DEVICE_CLAIMED`. If your program opens one device twice, or calls `runTests` on a device it opened, the device stays held until the last `close`.

| `policy`  | what it limits                                                                                |
| --------- | --------------------------------------------------------------------------------------------- |
| `secrets` | hidden in an element's `label`, `whole` and `id`, in log lines and in an audit's words        |
| `apps`    | the only apps `launch`, `terminate`, `clearData` and `logs` take, and that a link may open in |
| `urls`    | the only links `openLink` opens                                                               |
| `write`   | more folders `screenshot` may write in, beside the program's own and appdyno's state folder   |

A call outside them is refused `POLICY_DENIED`. `APPDYNO_SECRETS`, `APPDYNO_SECRETS_FILE` and `APPDYNO_ALLOW_WRITE` add to them.

## What a device has

`serial`, `platform` and `virtual`, and for an iPhone `drive`: `runner`, or `bare` for one driven with nothing installed on it. [What each platform can do](tools.md#what-each-platform-can-do) says what `bare` leaves out.

| call                        | what it does                                                                             |
| --------------------------- | ---------------------------------------------------------------------------------------- |
| `screen`                    | [reads the screen](#read-the-screen)                                                     |
| `aim`                       | [finds an element and the point to touch](#find-an-element-and-its-point)                |
| `tap`, `longPress`, `swipe` | touches a point, or goes from one to another. The last two take a `durationMs`           |
| `key`                       | presses a key, such as `back`, `home` or `enter`                                         |
| `typeText`                  | types into the focused field, or into the one `at` a point. Takes `replace` and `submit` |
| `launch`, `terminate`       | starts an app and waits for its first screen, or ends it                                 |
| `foreground`                | the app in front                                                                         |
| `openLink`                  | opens a link, in `app` if you give one                                                   |
| `screenshot`                | a picture, as `data` or in the file `path`                                               |
| `logs`                      | the app's log lines, the oldest first                                                    |
| `crashes`                   | the app's crash reports, the newest first                                                |
| `windows`                   | the windows on the screen, and where the keyboard is while it is open                    |
| `setOrientation`            | `portrait`, `landscape_left`, `upside_down` or `landscape_right`                         |
| `audit`                     | [the accessibility findings](#audit)                                                     |
| `clearData`                 | clears an app's data, on an emulator or a simulator alone                                |
| `setClipboard`, `clipboard` | writes the clipboard, or reads it with secrets hidden                                    |
| `agentRunning`, `stopAgent` | [the agent on the device](#leave-the-device-to-another-driver)                           |
| `close`                     | lets the device go, and leaves its agent running for the next to open it                 |

A point is in the units the screen is read in: points on iOS, pixels on Android.

## Wait for the screen to rest

Every action waits for the screen to come to rest. It answers `settled`, whether it did, and `ms`, how long that took. `typeText` adds `verified` and `submitted`.

| option    | what it sets                                      | with none given | at most |
| --------- | ------------------------------------------------- | --------------- | ------- |
| `quietMs` | how long the layout must hold to count as at rest | 200             | 5000    |
| `maxMs`   | the longest the call waits for that               | 3000            | 15000   |

A larger value is refused `INVALID_ARGUMENT`, with nothing sent. On a screen that never stops, such as one with a turning banner, `quietMs: 120` with `maxMs: 1500` ends the wait sooner.

With `tree: true` the answer also has `tree`, the screen the action left. The device usually gives it from the read it has just made, so the action and the screen after it are one call.

## Read the screen

`screen` reads whatever window is in front, anew each time. It gives `elements`, the read's `hash`, the app in `foreground` and the size of the `window`.

| field of an element                     | what it holds                                                      |
| --------------------------------------- | ------------------------------------------------------------------ |
| `ref`                                   | its name on this read and on the next                              |
| `role`, `id`                            | what it is, and its identifier                                     |
| `label`                                 | its words. Where they are cut short, `whole` has all of them       |
| `rect`, `x`, `y`                        | its frame, and its middle                                          |
| `flags`                                 | `clickable`, `checked`, `selected`, `focused` or `web`             |
| `parent`                                | the place in `elements` of its nearest ancestor that is listed too |
| `pkg`                                   | the app of its window                                              |
| `order`                                 | its place, from 0, in the order the tree gives a screen reader     |
| `notImportant`, `screenReaderFocusable` | what Android marks for a screen reader                             |

VoiceOver may still go another way, as it goes by place on the screen.

An element under something drawn over it, such as a list under an open player, is not in `elements`. `covered` lists it, with what covers it as `by`.

`select(screen, selector)` gives every element that a selector names by `text`, `id`, `role` and `index`.

## Find an element and its point

`aim(screen, target)` takes a selector or a `ref`, and gives the one `element` it names with the `point` a touch on it goes to. The tools go by the same rule. The point is the element's middle, but for these, which `why` names:

| `why`     | where the point is                                                                                                                                                                                                                     |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `own`     | on the row's own switch                                                                                                                                                                                                                |
| `clear`   | clear of another control at the middle, given as `other`: a mini player's Pause, or a button of a bar a web page keeps over its rows. On an iPhone also above the tab bar that stands over the middle, with its nearest tab as `other` |
| `covered` | still at the middle, though `other` is drawn over it there, or no point is clear. `other` may take the touch                                                                                                                           |

| refused     | when                                                           |
| ----------- | -------------------------------------------------------------- |
| `NOT_FOUND` | nothing matches, or something covers the match                 |
| `AMBIGUOUS` | several match, and stand apart                                 |
| `STALE`     | the `ref` is not on this read, or something covers its element |

The device's own `device.aim(target)` reads the screen itself, and waits 1500 ms for an element that is not there yet, or `waitMs`.

### Not to touch another screen

`aim` also gives `on`, the `hash` of the read it used. Give it to `tap`, `longPress` or `swipe` as `before`. If something else has come in front since, the touch is refused `STALE` and nothing is sent. Read again, and aim on that read: on a dialog, the touch then goes to the dialog.

What is compared:

- Android compares on the device as it sends the touch, by the app windows of the two reads.
- iOS compares on this Mac, by one more read just before the touch. It sees another app in front, a system alert that came or went, and an alert or a sheet of the app's.
- Only the last 8 reads are compared. An older one is let through.

On iOS it misses what comes in front between that read and the touch, and a cover the app draws that is no alert or sheet. Another app in front was checked on a simulator, the others by tests alone, and none yet on an iPhone.

`key` and `typeText` go to whatever is in front, and are never refused so. For `launch` and `openLink`, `before` names the screen the call began on, so that a slow app's old screen is not taken for its new one.

## Name an element in a message

`nameOf(element)` gives its ref and its words, as `@a1 "Close"`. Given the words it had on an earlier read, it says both where they differ: `@a1 "Close" (shown as "Play")`. A third argument takes `clean`, a function the words pass through, such as one that hides secrets, and `shownAs`, which writes the part in brackets in another language.

## Pictures, logs and links

- `screenshot` takes `format` (`png`, or `jpeg`), `quality` and `maxPx`. A `path` outside the folders it may write in is refused before the device is asked for anything.
- `logs` takes `app`, `since`, `level` and `maxLines`: 200 with none given, 1000 at most. Each line has its `text`, and `at` and `level` where the platform tells them. `note` says what it could not give, as on an iPhone.
- `crashes` takes `app`, `since` and `limit`: 5 with none given, 20 at most. Each report has `at` and `reason`, and `detail` and `file` where there are any.
- `openLink` refuses a scheme that reaches files or code, and a link that places a call unless `policy.urls` names it. It asks nobody about a scheme it does not know, where a tool would.
- `setClipboard` refuses a text that holds a secret, with `POLICY_DENIED`.
- `clearData` is refused `UNSUPPORTED` on a phone.
- `windows` gives each window's `type`, `pkg`, `rect`, `layer`, `active` and `focused`, and `keyboard`.

## Audit

`audit` takes `types`, `maxIssues` and `standard`, `wcag22-aa` with none given, and judges the screen by the rules `check_screen` uses: [The accessibility audit](accessibility.md).

| field                            | what it holds                                           |
| -------------------------------- | ------------------------------------------------------- |
| `issues`                         | the findings                                            |
| `truncated`                      | whether there were more, or the time ran out            |
| `standard`, `tested`, `untested` | the standard, its criteria a rule ran for, and the rest |
| `elements`                       | the read the checks ran on                              |
| `order`                          | the refs as a screen reader goes through them           |

On Android `order` also follows the elements that ask to be read before or after another, which `screen` does not.

| field of a finding                         | what it holds                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------- |
| `type`, `rule`, `message`, `label`, `rect` | what was found, and where                                                 |
| `id`                                       | the same on the next audit                                                |
| `outcome`, `confidence`                    | `failed` or `cantTell`, and how sure it is                                |
| `class`                                    | `wcag`, `platform` or `bestPractice`                                      |
| `criteria`, `advisory`, `guidance`         | the WCAG criteria, the AAA ones it also misses, and the platform's advice |
| `measured`                                 | what was measured, not rounded                                            |
| `key`, `origin`, `fix`                     | [the way to the code](accessibility.md#from-a-finding-to-the-code)        |

## Leave the device to another driver

`stopAgent` ends the agent on the device, the iOS runner or the Android agent, and lets the device go, so that another driver can take it. While another process on this Mac uses that agent, it is refused `AGENT_CONFLICT`, unless you give `force: true`.

`agentRunning` says whether this object's link to the agent was up at the last call. It asks the device nothing. It is `false` before the first call that needs the agent, and after `stopAgent`.
