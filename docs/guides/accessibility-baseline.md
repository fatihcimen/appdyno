# Accessibility in CI: fail only on new findings, with a baseline

[Türkçe](accessibility-baseline.tr.md)

Keep the accessibility findings your team knows about in a file, so that CI fails only on a new one.

An app you already ship has findings, and a check that fails on every one of them is soon turned off. A baseline is a JSON file in your repository, `.appdyno/a11y-baseline.json`, with the ones you accept for now. A flow's `audit` step then fails only on what is not in it. It holds iOS and Android findings side by side, and needs no account.

## Start one

Make an empty file, let a run fill it, and commit it:

```sh
mkdir -p .appdyno && echo '{"version": 1}' > .appdyno/a11y-baseline.json
appdyno test flows --update-baselines                        # each audit step writes what it found into it
git add .appdyno/a11y-baseline.json && git commit -m "Accept today's accessibility findings"
```

Run the second line once on an iPhone or a simulator and once on Android: each run writes its own platform's findings and keeps the other's.

`--update-baselines` saves visual baselines too. Without it no run writes the file.

For one screen, or from an agent, use `check_screen`:

```sh
appdyno check-screen accessibility_baseline --baseline .appdyno/a11y-baseline.json
```

## In CI

The flows stay as they are. An `audit` step uses the file by itself, if there is one in the project: the nearest folder above the flow that holds `.appdyno` or `.git`.

```
audit
audit gate=likely max=0
audit baseline=.appdyno/checkout-a11y.json
```

| option      | what it does                                                                                       |
| ----------- | -------------------------------------------------------------------------------------------------- |
| `gate=`     | which new findings count: `all` with none given                                                    |
| `max=`      | how many of them the step allows: 0 with none given                                                |
| `baseline=` | another file, from the project's root. If it is missing, the flow is refused before its first step |

A step that passes says how it compares:

```
3. audit: 1840 ms; against .appdyno/a11y-baseline.json: new 0; known 5; waived 2; fixed k3m9, in it and gone now: --update-baselines takes them out
```

A step that fails names the new findings first:

```
flows/checkout.flow:7: step 3 failed: audit
1 new findings, and this step allows 0: p2x4 1.1.1,4.1.2 image control, no name; against .appdyno/a11y-baseline.json: new 1; known 5; waived 2
```

| word     | what it means                                                      |
| -------- | ------------------------------------------------------------------ |
| `new`    | not in the file. The step fails on it                              |
| `known`  | in the file                                                        |
| `waived` | let through by [a waiver](#let-one-through-on-purpose)             |
| `fixed`  | in the file, and not found now though its element is on the screen |

`check_screen` with `baseline` lists the new findings and counts the others on one line. A baseline hides nothing from the record: the first line still counts every finding, and `dir` keeps them all in `scan.json`.

## After you fix one

Run `appdyno test flows --update-baselines` again. It takes the fixed findings out of the file, and the pull request shows it shrink.

- A finding whose element is not on the screen is not called fixed, as the file holds many screens.
- One with no element has an `anchor` that starts with `none:`. No run calls it fixed, so take it out by hand.
- A later version of appdyno may change what a rule finds. It then shows as fixed and new, and `--update-baselines` takes both in.

## Let one through on purpose

The findings in the file are the ones you mean to fix. For one you do not, write a waiver by hand:

```json
{
  "version": 1,
  "findings": [],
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

| field            | what it says                                                               |
| ---------------- | -------------------------------------------------------------------------- |
| `id`             | the one finding it is for, as an answer names it                           |
| `rule`, `anchor` | or every finding of a rule, at anchors where `*` stands for any characters |
| `reason`         | why. It is required                                                        |
| `expires`        | the last day it holds, as `YYYY-MM-DD` in UTC. Optional                    |
| `by`             | who agreed to it. Optional                                                 |

A `rule` and an `anchor` match on both platforms and in every app.

After its day a waiver no longer counts, and the answer says so: `waivers run out: text-contrast #promo_* (2027-03-31)`. What it let through is then new, and fails the step until someone fixes it, moves the day, or accepts it with `--update-baselines`. No run writes or removes a waiver.

## What the file holds

```json
{
  "id": "k3m9",
  "platform": "android",
  "app": "com.example.shop",
  "standard": "wcag22-aa",
  "rule": "text-contrast",
  "criteria": ["1.4.3"],
  "anchor": "#price_note"
}
```

The `anchor` is the identifier your code gives the element. Without one, it is the element's kind and place under the nearest element that has one, such as `#checkout/Button[2]`. So a finding stays the same one when its words change, or the device is turned.

The file has no words of the screen, no typed text, no device and no time. A run that finds nothing new changes no byte of it, and a new finding is one block in the diff.

Look at the diff if your app builds identifiers from what a person typed: such an identifier would be in the file. A secret the run hides, an e-mail address and a JWT are written as `•••`, but a bearer token or a password joined to other words by `_` is not hidden.

A field the file does not know is refused by name, so a waiver with `expiry` in place of `expires` cannot hold for ever unseen.

[How the baseline is built](../reference/evidence-details.md#an-accessibility-baseline) has the rules for matching and writing.
