# Accessibility in CI: fail only on new findings, with a baseline

[Türkçe](accessibility-baseline.tr.md)

Keep the accessibility findings your team knows about in a file, so that CI fails only on a new one.

An app you already ship has accessibility findings. A gate that fails on every one of them is turned off within a week. This guide keeps the findings your team accepts as known in a file the repository commits, `.appdyno/a11y-baseline.json`, so that a flow's `audit` step, and CI with it, fails only on a finding that is new. Waivers in the same file let a finding through on purpose, each with its reason and, if you like, a day it ends.

The file is plain JSON on your disk, reviewed in a pull request like any other change. It works offline, needs no account, and holds iOS and Android findings side by side.

## Start one

A flow's `audit` step compares with the project's file once it is there. The project is the nearest folder above the flow that holds `.appdyno` or `.git`. To write the file the first time, name it on a step, or make it with nothing in it:

```sh
mkdir -p .appdyno && echo '{"version": 1}' > .appdyno/a11y-baseline.json
appdyno test flows --update-baselines                        # each audit step writes what it found into it
git add .appdyno/a11y-baseline.json && git commit -m "Accept today's accessibility findings"
```

`--update-baselines` is the flag that saves visual baselines too. Without it no run writes the file: a gate run only reads it. A run on an iPhone and one on an Android phone each write their own platform's findings and keep the other's, so run it once on each.

From an agent, or for one screen, `check_screen` with `check` `accessibility_baseline` and `baseline` writes what that screen holds:

```sh
appdyno check-screen accessibility_baseline --baseline .appdyno/a11y-baseline.json
```

## In CI

Nothing changes in the flows. A step such as

```
audit
audit gate=likely max=0
audit baseline=.appdyno/checkout-a11y.json
```

now counts only the findings that are new against the file, and of those only the ones its `gate=` counts (`all`, every finding, unless given), against its `max=` (0 unless given). `baseline=` names another file, from the project's root; a file it names must exist, or the flow is refused before its first step.

A step that passes says what the file said, after its line:

```
3. audit: 1840 ms; against .appdyno/a11y-baseline.json: new 0; known 5; waived 2; fixed k3m9, in it and gone now: --update-baselines takes them out
```

A step that fails names the new findings first, by id, criteria and value, then the same counts:

```
flows/checkout.flow:7: step 3 failed: audit
1 new findings, and this step allows 0: p2x4 1.1.1,4.1.2 image control, no name; against .appdyno/a11y-baseline.json: new 1; known 5; waived 2
```

`check_screen` with `baseline` lists only the new findings, each a line, and counts the rest on one line. Each finding of its structured answer has `baseline`: `new`, `known` or `waived`, the new ones first. The first line still counts every finding of the screen, and `dir` keeps every finding in `scan.json`: a baseline or a waiver hides nothing from the record.

**Fixed** means the finding is in the file, its element is on the screen, its rule ran, and it is not found now. The file holds many screens, so a finding whose element is not on this one says nothing. A scan the device cut short calls nothing fixed. A finding with no element, anchored `none:` and its rule, belongs to no one screen, so no run calls it fixed: take it out by hand once it is gone. A run with `--update-baselines` takes the fixed ones out of the file, and the pull request shows the file shrink.

## What the file holds

```json
{
  "version": 1,
  "findings": [
    {
      "id": "k3m9",
      "platform": "android",
      "app": "com.example.shop",
      "standard": "wcag22-aa",
      "rule": "text-contrast",
      "criteria": ["1.4.3"],
      "anchor": "#price_note"
    },
    {
      "id": "w7ta",
      "platform": "ios",
      "app": "com.example.shop",
      "standard": "wcag22-aa",
      "rule": "target-size",
      "criteria": [],
      "anchor": "#checkout/Button[2]"
    }
  ],
  "waivers": [
    {
      "rule": "text-contrast",
      "anchor": "#promo_*",
      "reason": "brand colours; the design team's ticket DS-114",
      "expires": "2027-03-31",
      "by": "design"
    }
  ]
}
```

A finding is its id and what the id is made of: the platform, the app, the rule and the anchor. The anchor is the element's identifier as the app's code sets it (an Android resource id or Compose test tag, an iOS accessibility identifier), else its kind and place among its kind under the nearest element that has one. It never holds the element's words, what a field holds, where the element is, what was measured, the device or its serial: what a person typed lives in those, and none of them is written. An identifier is the app's own, so an app that builds one from what a person typed, as a row's id from a name, would put that in the file; review the diff. In an identifier the file hides more than an answer does, as git keeps it for ever: a secret the run hides (a flow's `secret`, one in `APPDYNO_SECRETS`), and an e-mail address or a JWT anywhere in it becomes `•••`, as `#session_•••`. A bearer token, an API key or a password in a link is hidden where it starts a word of the identifier, not where an `_` joins it to the word before. An identifier such as `#price_note` stays as it is.

The file is written sorted, two spaces deep, with no time and no tool version in it, so a write that found nothing new changes no byte, and one that did shows each finding added or gone as one block. A field the file does not know is refused, with its name, and so is a date that is not one: `expiry` for `expires` would otherwise waive for ever without a word.

A finding is matched in its own platform, app and standard, by its id, rule and anchor. The same element keeps its id after a change to its words, a rotation or another screen density. A rule that changes what it finds, in a later appdyno, shows as fixed and new: `--update-baselines` takes both in.

## Waivers and expiry

A waiver lets a finding through on purpose, where the file's findings are the ones you mean to fix. Each has:

- `id`, one finding, as an answer names it; or `rule`, with an optional `anchor`, where `*` stands for any run of characters: `"rule": "text-*", "anchor": "#promo_*"`. A rule and an anchor match on both platforms and in every app;
- `reason`, which it must have;
- `expires`, if you like: a day as `YYYY-MM-DD`, counted in UTC, through that day;
- `by`, if you like: who agreed to it.

A finding a waiver lets through is `waived`, counted on the step's line, and is not written into `findings`. Once its day has passed the waiver counts for nothing, and the answer says so: `waivers run out: text-contrast #promo_* (2027-03-31)`. The findings it let through are then new, and fail the gate until someone fixes them, moves the day, or accepts them with `--update-baselines`. No run writes or removes a waiver: edit them by hand, and take one out once it has run out.

## How it is built, and why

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
