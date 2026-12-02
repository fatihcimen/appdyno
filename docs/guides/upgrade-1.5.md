# Upgrading from 1.4 to 1.5

[Türkçe](upgrade-1.5.tr.md)

1.5.0 renames nothing. The 28 tools keep their names, their commands and their arguments, and each parameter or action it adds may be left out. What a 1.4 setup may meet is in how accessibility is judged: a flow's `audit` step counts fewer findings unless it is told otherwise, and an accessibility issue's `rule` has a new id. One more is a capture through a proxy app you run, which is read from its export. This page is each of them.

## In short

| what you have                                         | what to do                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------ |
| a flow whose `audit` step must count every issue      | [add `gate=all`](#a-flows-audit-counts-certain-failures)     |
| a flow whose `audit` step passes where it failed      | [see what it counts](#a-flows-audit-counts-certain-failures) |
| a recording that kept an `audit` step's `max=` in 1.4 | [give it a gate](#a-flows-audit-counts-certain-failures)     |
| code or a filter that reads an issue's `rule`         | [match the new ids](#an-issues-rule-is-appdynos-own)         |
| a capture through a proxy app you run                 | [export it as HAR](#a-capture-through-a-proxy-app-you-run)   |
| the tools' names, a flow with no `audit`, the devices | [nothing](#what-stays-the-same)                              |

## A flow's audit counts certain failures

In 1.4 a flow's `audit` step counted every issue the device's audit gave, and failed where there were more than `max=` allows. In 1.5 the findings are judged by WCAG, each with how sure it is, and the step counts only the failed WCAG findings that are `certain`, unless `gate=` says otherwise.

So a step that failed in 1.4 can pass in 1.5. On Android a contrast read from pixels and a target are `likely`, and on iOS the system's audit gives nothing `certain`: none of them is counted by a step with no `gate=`.

```
# 1.4: every issue counts
audit max=2

# 1.5: every finding counts
audit gate=all max=2
```

- `gate=certain`, the gate of a step that names none, counts the failed WCAG findings that are certain.
- `gate=likely` counts those that are likely too.
- `gate=all` counts every finding, those for a person and the platform's own guidance among them.

A `max=` that a 1.4 recording kept was a count of every issue: `gate=all` keeps it a count of every finding. A recording made with 1.5 keeps as `max=` what the `certain` gate counted.

A team that would fail CI only on a new finding keeps a baseline in place of a `max=`: [Accessibility baseline](accessibility-baseline.md) has the steps. [Flows](flows.md#counts-the-clipboard-a-notification-and-an-audit) has every option of the step.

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

On iOS a text whose contrast appdyno's own measure fails is a `text-contrast` finding, with no second one from the system's audit. [Accessibility standards](../reference/tools.md#accessibility-standards) lists each rule, its criteria and what it judges, the rules that run only under a setting among them.

Each finding also has an `id`, which stays the same after the element's own fix: a filter that follows one finding from scan to scan reads `id`, not `rule`.

## A capture through a proxy app you run

appdyno no longer asks a proxy app's command-line tool for the session of a capture through it. Export the session as HAR and give it to `capture_network` `read` as `har`, or open it with the Mac app's **Open HAR…**; a read of such a capture says so. A capture by appdyno's own proxy or probe is as it was: [Network](evidence.md#network).

## What stays the same

- The tools' names, their commands and every argument 1.4 had.
- `.flow` files: a flow recorded with 1.4 replays in 1.5, and only its `audit` steps count otherwise.
- `check_screen` `accessibility` with no new argument: it judges against `wcag22-aa`, and its answer says more of each finding.
- `appdyno test`, its flags and its report; a run that audits also writes `a11y.json`.
- The library: `audit` only gained `standard` and each finding's new fields.
- The devices, the Mac app and the state folder: nothing to set up again.
