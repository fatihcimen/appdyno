# Compare a screen with a saved picture or with its design

[Türkçe](compare-a-screen.tr.md)

Fail a check when a screen has changed since you saved it, or see where it differs from a Figma frame.

## With a saved picture

Bring the screen up, and save it once:

```sh
appdyno check-screen visual_baseline --name login
```

The picture goes to `appdyno-baselines/login.png`. Commit it with your project. From then on, compare:

```sh
appdyno check-screen visual --name login
```

It fails with `CHECK_FAILED` when more than 0.1 percent of the pixels differ. `--tolerance` sets another percent. A pixel counts when one of its colour channels differs by more than 16.

On a failure two files stand beside the saved picture: `login.diff.png`, with what differs in red, and `login.actual.png`, the screen as it was. If the change is meant, save the picture again.

The status bar is always left out. Leave out what changes by itself, such as a clock or an ad, with `masks`: a box, or an element by its text, id or role.

```json
{ "check": "visual", "name": "login", "masks": [{ "id": "clock" }] }
```

A saved picture holds for one size of screen. On another device, or with the device turned, the check fails and says so.

In a flow, the step is [`visual`](../reference/flow-files.md#pictures).

## With a design

Save the frame from Figma as a file, and give it:

```sh
appdyno check-screen design --design login.json
```

The file is the JSON of Figma's nodes API, or the XML of its `get_metadata` tool. Where it holds several frames, `--node` picks one by its id, such as `1:2`.

Each line of the answer is one difference:

```text
Design "Login" 393×852 on iPhone 17 393×852 (×1, moved 0, +6 pt by 3 texts alike): 4 of 4 matched; 1 differ, 0 missing, 0 extra.
≠ "Sign in" button: 8 pt lower, 10 pt taller. Certain. node 1:4, ref e2
```

| sign | what it says                                               |
| ---- | ---------------------------------------------------------- |
| `≠`  | the place, the size or the colour differs                  |
| `−`  | a text of the design is not on the screen                  |
| `+`  | an element with a name is on the screen, not in the design |

`Certain` is measured. `Likely` was paired by its place, or its colour was read from pixels. `Needs a person` is yours to judge. The answer ends with what it could not compare, such as type sizes, which the screen does not give.

The frame is scaled to the screen's width first, so a design for one phone can be held against another. The status bar, the home indicator, the keyboard and what `masks` name are left out.

With `--dir` it keeps three files:

- `overlay.png`: the screen, with each difference outlined where the screen has it and where the design has it
- `onion.png`: the frame's picture laid half over the screen
- `diff.json`: every difference with its boxes

### By a link to the frame

Save a Figma token once, and `--design` takes the frame's link:

```sh
appdyno figma token
```

It asks for the token without showing it, and keeps it in the login Keychain alone. Make one in Figma › Settings › Security with `file_content:read` and `file_metadata:read`. Add `file_comments:write` if you want to comment from the Mac app. A token lasts at most 90 days.

`appdyno figma status` says whether a token is saved and what Figma last answered. A frame is kept once it has been read, and `appdyno figma forget --cache` deletes what is kept.

| Figma says      | what to do                                                                |
| --------------- | ------------------------------------------------------------------------- |
| a token refused | make a new one, and save it                                               |
| a rate limit    | wait as long as the answer says, or give a file: a file has no such limit |

The token goes to Figma alone, and is in no answer, log, report or file.

### In the Mac app

A device's Inspector › Screen › Design compares in the same way, and draws what differs over the device. **Comment in Figma…** posts a comment that you write. No tool can post one. See [Design](../reference/inspector.md#design).

## A design's accessibility

Judge the frame before anyone builds it:

```json
{ "check": "accessibility", "design": "signup.json" }
```

```text
WCAG 2.2 AA, design frame "Sign up" 393×852 pt: 1 failed, 0 for a person; 2 of 55 criteria tested, 53 not. Not a conformance result.
F 1w4t 1.4.3 certain 2.6791:1 #9E9E9E on #FFFFFF node 1:3 "We never share your email"
also: platform 1 (under 44 pt: node 1:6)
not tested: 1.1.1 1.2.* 1.3.* 1.4.1-2,4-5,10-13 2.1.* 2.2.* 2.3.1 2.4.* 2.5.1-4,7 3.1.* 3.2.* 3.3.* 4.1.*
```

It judges the contrast of each text, and the size and spacing of each layer whose name says it is a control: `Button`, `Icon button`, `Link`, `Tab`, `Switch`, `Checkbox`, `Radio`, `Chip` or `Slider`.

What a frame cannot tell is listed as not tested, never as passed: the name a screen reader reads, a field's label, an icon's contrast, a text cut short. A text over a gradient or a picture is counted as not measured.

`settings`, `baseline` and `dir` belong to a screen, and are refused with `design`. [The accessibility audit](../reference/accessibility.md) explains a finding's line.
