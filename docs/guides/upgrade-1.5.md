# Upgrading from 1.4 to 1.5: how accessibility findings are counted

[Türkçe](upgrade-1.5.tr.md)

Version 1.5 renames nothing. This page is what a 1.4 setup may meet, most of it in how accessibility is judged.

The 28 tools keep their names, commands and arguments, and whatever is new may be left out. Three things differ:

- A flow's `audit` step counts findings judged by WCAG. 1.5.1 counted only the certain failures, and from 1.5.2 every finding counts.
- An accessibility issue's `rule` has a new id.
- A capture through a proxy app you run is read from its export.

## In short

| what you have                                                  | what to do                                                                |
| -------------------------------------------------------------- | ------------------------------------------------------------------------- |
| a flow whose `audit` step has no `gate=`                       | [it counts every finding, as in 1.4](#a-flows-audit-counts-every-finding) |
| a flow whose `audit` step passed on 1.5.1 and fails on 1.5.2   | [keep a baseline, or give it a gate](#a-flows-audit-counts-every-finding) |
| a recording made with 1.5.1 that kept an `audit` step's `max=` | [add `gate=certain`](#a-flows-audit-counts-every-finding)                 |
| code or a filter that reads an issue's `rule`                  | [match the new ids](#an-issues-rule-is-appdynos-own)                      |
| a capture through a proxy app you run                          | [export it as HAR](#a-capture-through-a-proxy-app-you-run)                |
| the tools' names, a flow with no `audit`, the devices          | [nothing](#what-stays-the-same)                                           |

## A flow's audit counts every finding

In 1.4 a flow's `audit` step counted every issue the device's audit gave, and failed where there were more than `max=` allows. In 1.5 the findings are judged by WCAG, each with how sure it is, and `gate=` says which of them a step counts. A step with no `gate=` counts every finding, as 1.4 did.

1.5.1 counted only the failed WCAG findings that are `certain` there, and 1.5.2 counts every finding again. On 1.5.1 a step that failed in 1.4 could pass with no word of it: on Android a contrast read from pixels and a target are `likely`, and on iOS the system's audit gives nothing `certain`, so on an iOS simulator a control with no description and a text at 1.41:1 failed no step that had no `gate=`. So a step with no `gate=` that passed on 1.5.1 can fail on 1.5.2.

```
# 1.4 and 1.5.2: every finding counts
audit max=2

# what 1.5.1 counted
audit gate=certain max=2
```

- `gate=all`, the gate of a step that names none, counts every finding, those for a person and the platform's own guidance among them.
- `gate=likely` counts the failed WCAG findings that are certain or likely.
- `gate=certain` counts the failed WCAG findings that are certain.

A recording writes the gate it counted by, as `audit gate=all max=2`, so that its `max=` stays that gate's count. A recording made with 1.5.1 wrote no gate and kept as `max=` what the `certain` gate counted: add `gate=certain` to its `audit` steps, or set `max=` again. A `max=` that a 1.4 recording kept was a count of every issue, and is a count of every finding again.

A team that would fail CI only on a new finding keeps a baseline in place of a `max=`: the findings it accepted go into `.appdyno/a11y-baseline.json` with `--update-baselines`, and the step fails on a new one alone. [Accessibility baseline](accessibility-baseline.md) has the steps. [Flows](../reference/flow-files.md#steps-that-look-and-wait) has every option of the step.

## An issue's rule is appdyno's own

An accessibility issue's `rule`, in `check_screen`'s data and the library's `audit`, is appdyno's rule id, where it was the engine's. Code or a filter that reads `rule` matches the new ids. `type` still names the device's check, as `hitRegion` or `contrast`, and is what it was.

| `rule` in 1.4                                      | `rule` in 1.5                                    |
| -------------------------------------------------- | ------------------------------------------------ |
| `android.touchTarget`                              | `target-size`                                    |
| `android.clickableNoLabel`, `android.missingLabel` | `name`, and `field-label` for a text field       |
| `android.textContrast`                             | `text-contrast`                                  |
| `android.imageContrast`                            | `nontext-contrast`                               |
| `android.duplicateLabel`                           | `duplicate-name`                                 |
| `android.textClipped`                              | `text-clipped`                                   |
| `XCUIAccessibilityAuditType.hitRegion`, on iOS     | `apple:hitRegion`: `apple:` and the check's type |

On iOS a text whose contrast appdyno's own measure fails is a `text-contrast` finding, with no second one from the system's audit. [Accessibility standards](../reference/accessibility.md#standards) lists each rule, its criteria and what it judges, the rules that run only under a setting among them.

Each finding also has an `id`, which stays the same after the element's own fix: a filter that follows one finding from scan to scan reads `id`, not `rule`.

## A capture through a proxy app you run

appdyno no longer asks a proxy app's command-line tool for the session of a capture through it. Export the session as HAR and give it to `capture_network` `read` as `har`, or open it with the Mac app's File › **Open…**; a read of such a capture says so. A capture by appdyno's own proxy or probe is as it was: [Network](../reference/network-sources.md#which-way-to-take).

## What stays the same

- The tools' names, their commands and every argument 1.4 had.
- `.flow` files: a flow recorded with 1.4 replays in 1.5, and only its `audit` steps count otherwise.
- `check_screen` `accessibility` with no new argument: it judges against `wcag22-aa`, and its answer says more of each finding.
- `appdyno test`, its flags and its report; a run that audits also writes `a11y.json`.
- The library: `audit` only gained `standard` and each finding's new fields.
- The devices, the Mac app and the state folder: nothing to set up again.
