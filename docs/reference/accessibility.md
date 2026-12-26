# The accessibility audit: what is measured against WCAG

[Türkçe](accessibility.tr.md)

How `check_screen` judges a screen by WCAG, how to read its findings, and which criteria a person still has to test.

## Read an audit

Call `check_screen` with `check` `accessibility`, or run `appdyno check-screen accessibility`. The first line counts the findings, and a line for each follows:

```text
WCAG 2.2 AA, this screen: 3 failed, 1 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.
F k3m9 1.4.3 likely 1.6671:1 #C8C8C8 on #FFFFFF id/a11y_faint "Faint text"
fix name: React Native accessibilityLabel
```

A finding's line has, in order:

1. `F` for failed, or `?` for a person to decide.
2. Its id, which stays the same on the next scan, and the WCAG criterion.
3. How sure it is: `certain`, `likely` or `needs-human`.
4. What was measured, and what to search your source for.

A line `fix` names the API to change in the toolkit that drew the element. [From a finding to the code](#from-a-finding-to-the-code) goes on from there. A line `also:` counts Apple's and Android's own advice, which is never a WCAG failure. The next scan of the same screen says which ids were fixed, still fail, or are new.

No answer claims conformance. The last line lists the criteria no rule tested, which a person has to.

## Check it under other settings

`settings` checks the screen again under each one, puts it back, and says so in the line `settings:`.

| `settings`         | what changes                   |
| ------------------ | ------------------------------ |
| `text`             | the text size nearest 200 %    |
| `dark`             | dark mode, the other way round |
| `contrast`, `bold` | increased contrast, bold text  |
| `landscape`        | the device turned              |

If one cannot be put back, the sweep ends there, and the answer tells you to call `set_device restore`.

## Keep the findings you know

`baseline` names a file in your repository with the findings your team accepted. The answer then lists only the new ones. `accessibility_baseline` writes that file: [Accessibility in CI](../guides/accessibility-baseline.md). `dir` keeps `scan.json`, `screen.png` and a crop of each finding. With `design` it judges a design's frame instead: [A design's accessibility](../guides/compare-a-screen.md#a-designs-accessibility).

## From a finding to the code

A finding's line ends with the key to search your source for: `id/pay` is an Android resource id, `tag/pay` a Compose test tag, and `#pay` an iOS accessibility identifier. An element with none of them is named by its words in quotes.

The line `fix` names the API to change. No answer says what a label should say: those words are yours.

| Toolkit       | The key in the source                        | Some of the APIs                                                                                                                                                    |
| ------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SwiftUI       | `.accessibilityIdentifier("pay")`            | `.accessibilityLabel(_:)`, `.accessibilityAddTraits(.isButton)`, `.frame(minWidth:minHeight:)`                                                                      |
| UIKit         | `accessibilityIdentifier = "pay"`            | `accessibilityLabel`, `accessibilityTraits`, `textColor`                                                                                                            |
| Compose       | `testTag("pay")`                             | `contentDescription`, `Modifier.semantics { role = Role.Button }`, `Modifier.minimumInteractiveComponentSize()`                                                     |
| Android views | `@+id/pay or R.id.pay`                       | `android:contentDescription`, `android:labelFor`, `android:minHeight`                                                                                               |
| React Native  | `testID="pay"`                               | `accessibilityLabel`, `accessibilityRole`, `accessibilityState`, `minWidth` and `minHeight` in the style, `allowFontScaling`, `accessible`                          |
| Flutter       | `Semantics(identifier: 'pay') or Key('pay')` | `Semantics(label:, button:)`, `MergeSemantics`, `ExcludeSemantics`, `InputDecoration(labelText:)`, `BoxConstraints(minWidth:, minHeight:)`, `MediaQuery.boldTextOf` |

Where the toolkit is not known, the line names the platform's two, as `fix name: SwiftUI .accessibilityLabel(_:), or UIKit accessibilityLabel`. That is always so on an iPhone.

A Flutter `Key` does not reach the device, so `Key('pay')` leads to the element only where the app gives both the same name.

Then change the source, call `manage_app` `build_and_run`, and audit again. The line `since the last scan of <app>` says which ids were fixed, still fail, are new or are gone. An element you took out reads `gone`, not `fixed`.

In `scan.json` each finding has `key`, `origin` and `fix`. [A finding's origin](evidence-details.md#from-a-finding-to-the-code) lists what `origin` can say.

## Standards

| `standard`               | criteria | levels        |
| ------------------------ | -------- | ------------- |
| `wcag22-aa`, the default | 55       | A and AA      |
| `wcag21-aa`              | 50       | A and AA      |
| `wcag20-aa`              | 38       | A and AA      |
| `wcag22-aaa`             | 86       | A, AA and AAA |

Under an AA standard, a missed AAA criterion is named `advisory` and not counted. EN 301 549, Section 508 and the ADA cannot be given as a standard, but `scan.json` names each criterion's clause in them. A CSS pixel is read as a point on iOS and a dp on Android, as WCAG2ICT does.

## Rules

| Rule                                                           | Criteria              | What it judges                                                                                                                                                                                                                               |
| -------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                                                         | 1.1.1, 4.1.2          | a control with no name; an image control fails 1.1.1 too                                                                                                                                                                                     |
| `field-label`                                                  | 3.3.2, 4.1.2          | a text field with no label or hint                                                                                                                                                                                                           |
| `text-contrast`                                                | 1.4.3; 1.4.6 advisory | the text's colours against its background, from the screenshot's pixels or the colours the app declares, with the large-text sizes of WCAG2ICT, 18 pt and 14 pt bold; between 3:1 and 4.5:1 with the text's size not known, a person decides |
| `nontext-contrast`                                             | 1.4.11                | an icon a person taps, under 3:1                                                                                                                                                                                                             |
| `duplicate-name`                                               | 2.4.6                 | two controls read alike, for a person to decide                                                                                                                                                                                              |
| `target-size`                                                  | 2.5.8; 2.5.5 advisory | under 24 a failure only where a 24 circle round its middle meets another target; under 44 pt on iOS or 48 dp on Android once rounded to a whole dp, the platform's own guidance                                                              |
| `text-clipped`                                                 | best practice         | characters the platform places nowhere at the default size                                                                                                                                                                                   |
| `clipped-at-200`                                               | 1.4.4                 | with `settings` `text`: a text cut at the larger size and not at the default; certain where the characters were counted                                                                                                                      |
| `text-not-resized`                                             | 1.4.4                 | with `text`: a text whose frame grew by under 5 %, for a person, as its type size is not read                                                                                                                                                |
| `lost-at-200`                                                  | 1.4.4                 | with `text`: a control or text gone; likely where it has an id of its own and nothing on the screen scrolls, else for a person                                                                                                               |
| `overlap-at-200`                                               | 1.4.4                 | with `text`: two that meet only at the larger size; likely for two texts, for a person where one is a control, whose frame may be larger than what it draws                                                                                  |
| `orientation-locked`                                           | 1.3.4                 | with `landscape`: the app laid out for portrait with the device turned, for a person                                                                                                                                                         |
| `contrast-pref-ignored`, `bold-pref-ignored`, `dark-unchanged` | best practice         | with `contrast`, `bold` or `dark`: under 0.1 % of the app window's pixels changed, the system's bars left out, for a person                                                                                                                  |
| `layout-not-mirrored`, `clipped-long-text`                     | best practice         | a flow's `audit settings=rtl` or `long`: elements that kept their side right to left; a text cut in long pseudo-text                                                                                                                         |

A finding's `rule` is its rule's id, as this table has it; a finding of iOS's own audit has `apple:` and the check's type, as `apple:hitRegion`.

On iOS the system's own audit runs as well, and its findings join the list. In `scan.json`, a criterion that a rule tested and found nothing against says that further testing is needed: a pass is never claimed.

## How sure a contrast finding is

| What was read                                                                                                                                                                                                                                                                                                                                                                                | Outcome                                | Confidence    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------- |
| colours the app declares on its own opaque background, which the pixels agree with, under the ratio its declared size needs, or under 3:1                                                                                                                                                                                                                                                    | `failed`                               | `certain`     |
| pixels of a profile read, under the ratio its size needs, or under 4.5:1 with a frame under 18.662, too small for large text, declared colours too from 3:1                                                                                                                                                                                                                                  | `failed`                               | `likely`      |
| a background of more than one colour, its best ratio still under the need; a declared size from 18 to under 18.662, between 3:1 and 4.5:1                                                                                                                                                                                                                                                    | `failed`                               | `likely`      |
| the need between the worst and the best background; a stroke too thin to reach its colour; between 3:1 and 4.5:1 with the size not known; a second colour beside the text under the need, its main ink not; declared colours the pixels disagree with, or are across 3:1 or 4.5:1 from; a field's hint; Apple's contrast finding on a text appdyno could not measure, or measured as passing | `cantTell`                             | `needs-human` |
| a disabled text                                                                                                                                                                                                                                                                                                                                                                              | not applicable, counted                |               |
| cut, covered, off the screen, a secure window's, colours altered by a filter, colours unknown (a profile or a filter not read), too small, nothing read apart from the background                                                                                                                                                                                                            | not measured, counted in `notMeasured` |               |
