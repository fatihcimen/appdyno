# Documentation: every guide and reference page of appdyno

[Türkçe](README.tr.md)

appdyno lets a coding agent drive, test and measure iOS and Android apps from your Mac. The [README](../README.md) shows it at work.

New here? The [quick start](quick-start.md) takes five minutes: your agent taps through an app in an iOS simulator. Then `npx -y appdyno demo` installs [the shop example](examples/shop/README.md), for your agent to find its crash.

An error on your screen? [Troubleshooting](guides/troubleshooting.md) goes by its words.

## Set up

| page                                              | read it to                                                             |
| ------------------------------------------------- | ---------------------------------------------------------------------- |
| [Quick start](quick-start.md)                     | get from nothing to a first tap, in five minutes                       |
| [Connecting a client](guides/clients.md)          | add appdyno to the app you talk to your agent in                       |
| [Use it in a team](guides/team.md)                | put one version, the tests and the limits into your repository         |
| [The Mac app](guides/mac-app.md)                  | add clients with a click and see devices in a window, with no terminal |
| [An iOS simulator](guides/ios-simulator.md)       | get a simulator ready                                                  |
| [An Android emulator](guides/android-emulator.md) | get an emulator ready                                                  |
| [A real iPhone](guides/iphone.md)                 | get an iPhone ready, signing included                                  |
| [A real Android phone](guides/android-phone.md)   | get a phone ready, on a cable or over Wi-Fi                            |
| [Linux](guides/linux.md)                          | drive an Android emulator from Linux                                   |
| [Phones in the cloud](guides/cloud-phones.md)     | run on the real phones of BrowserStack or TestMu                       |
| [Updating](guides/updating.md)                    | move to the latest release                                             |

## Do a task

| page                                                       | read it to                                                  |
| ---------------------------------------------------------- | ----------------------------------------------------------- |
| [Troubleshooting](guides/troubleshooting.md)               | find the way out of an error message                        |
| [Debugging a failure](guides/debugging.md)                 | find out why the app crashed, froze or went wrong           |
| [Network debugging](guides/network.md)                     | catch a failed request, compare two, mock an answer         |
| [Breaking the network](guides/network-faults.md)           | see what the app does with a server error or no connection  |
| [Recording by hand](guides/record-a-flow.md)               | click through your app and keep it as a test                |
| [Flows](guides/flows.md)                                   | record what an agent did, and replay it as a test           |
| [Move from Maestro](guides/move-from-maestro.md)           | import your YAML tests as flows                             |
| [Tests in GitHub Actions](guides/flows-ci.md)              | run flows on every pull request                             |
| [Measuring performance](guides/performance.md)             | find out whether the app got slower                         |
| [A performance gate in CI](guides/performance-ci.md)       | fail a pull request that makes the app slower               |
| [Measuring your own tests](guides/measure-your-tests.md)   | see what the app did while Espresso or XCUITest ran         |
| [Accessibility baseline](guides/accessibility-baseline.md) | fail CI only on new accessibility findings                  |
| [Evidence](guides/evidence.md)                             | leave a video, a report or a timeline behind                |
| [Comparing a screen](guides/compare-a-screen.md)           | see what changed on it, or where it differs from its design |
| [Goals](guides/goals.md)                                   | let appdyno plan the calls of a whole task                  |
| [React Native apps](guides/react-native.md)                | use testIDs, the JS console and reload                      |
| [Flutter apps](guides/flutter.md)                          | use semantics, and see the widget behind an element         |

## Look it up

| page                                                          | what it holds                                                        |
| ------------------------------------------------------------- | -------------------------------------------------------------------- |
| [Tools](reference/tools.md)                                   | the 29 tools on one screen, then each with an example and its answer |
| [Answers and targets](reference/answers.md)                   | what an action answers, how an element is found, refusal codes       |
| [Reading the screen](reference/screen.md)                     | elements, refs, native views and screenshots                         |
| [The accessibility audit](reference/accessibility.md)         | what is measured against WCAG                                        |
| [Apps](reference/apps.md)                                     | launch, install, data, permissions and photos                        |
| [Push, links and alerts](reference/push-and-links.md)         | what a push reaches, and which app opens a link                      |
| [Device settings](reference/device-settings.md)               | dark mode, language, network, battery and the rest                   |
| [Network capture](reference/network.md)                       | reading, mocking, holding and resending requests                     |
| [Where a capture sees requests](reference/network-sources.md) | the probe, the proxy and the trace                                   |
| [Web views](reference/web-views.md)                           | read, tap, measure and script a page inside an app                   |
| [Logs and crashes](reference/logs.md)                         | what is read from which device                                       |
| [The debugger](reference/debugger.md)                         | why a running app crashed, hangs or shows a wrong value              |
| [Simulators and emulators](reference/virtual-devices.md)      | start, slim down, download and share                                 |
| [What goes ahead](reference/approvals.md)                     | what a phone refuses, and `--ask`, which asks you first              |
| [Security in detail](reference/security-details.md)           | what each limit holds, what a capture can see, what is fetched       |
| [Command line](reference/cli.md)                              | every command, and the server's flags and variables                  |
| [Flow files](reference/flow-files.md)                         | every step, option and check of a `.flow`                            |
| [A flow's network](reference/flow-network.md)                 | mock rules, recordings, scenarios and faults                         |
| [appdyno test](reference/flow-runs.md)                        | reports, exit codes, retries, shards, lanes and the pool             |
| [TypeScript library](reference/library.md)                    | the tools, flows and test runs from code                             |
| [appdyno/device](reference/library-device.md)                 | a screen read and touched from code, with no tool between            |
| [The window and the hub](reference/mirror.md)                 | start it, shortcuts, two devices, Wi-Fi                              |
| [The Inspector](reference/inspector.md)                       | performance, logs, data, accessibility and settings beside a device  |
| [The Network window](reference/network-window.md)             | requests one by one: find, compare, repeat, mock                     |
| [Performance](reference/perf.md)                              | what each measure reads, how the gate decides, appdyno's own speed   |

## Examples

| example                                   | try it to                                                                  |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| [Shop](examples/shop/README.md)           | have an agent find the crash in a checkout, then keep it fixed with a flow |
| [`perf-gate.yml`](examples/perf-gate.yml) | fail a pull request that makes the app slower                              |
| [Vitest](examples/vitest/README.md)       | test an app in Vitest, flows included                                      |

## Upgrade

| page                                     | read it to                                                         |
| ---------------------------------------- | ------------------------------------------------------------------ |
| [From 1.7 to 1.8](guides/upgrade-1.8.md) | have the questions back, or keep a phone's data without them       |
| [From 1.4 to 1.5](guides/upgrade-1.5.md) | move a flow's `audit` step, and code that reads a finding's `rule` |
| [From 1.3 to 1.4](guides/upgrade-1.4.md) | move a CI step to the gate's exit code 3                           |
| [From 1.2 to 1.3](guides/upgrade-1.3.md) | move to the tool names of 1.3                                      |

## For maintainers

Only for someone who changes appdyno itself. Start with [CONTRIBUTING](../CONTRIBUTING.md); [SECURITY](../SECURITY.md) says what appdyno can reach and how to report a problem.

| page                                                          | what it holds                                               |
| ------------------------------------------------------------- | ----------------------------------------------------------- |
| [Architecture](architecture.md)                               | how the parts fit, and why                                  |
| [Working on appdyno](reference/development.md)                | the linters, the device suites, the sizes and the variables |
| [The checks](reference/ci.md)                                 | which check to run when, and the device suites              |
| [Releasing](reference/release.md)                             | the steps of a release, its evidence and what a tag does    |
| [Tools internals](reference/tools-internals.md)               | how the tools wait, read and measure inside                 |
| [Evidence in detail](reference/evidence-details.md)           | how recordings, reports, web views and design checks work   |
| [How the tools were tested](reference/tools-tested.md)        | what each tool was run on, and what the runs showed         |
| [How performance is measured](reference/perf-details.md)      | each source, rule and constant of the measures and the gate |
| [How the measures were validated](reference/perf-evidence.md) | each measure against a known cost                           |
| [The Mac app in detail](reference/mirror-details.md)          | what each control of the window and the hub does, and why   |
| [How the window works](reference/mirror-internals.md)         | how the picture and the input travel                        |
| [Protocol](reference/protocol.md)                             | the bytes between the host and a device's agent             |
| [The strict lint](reference/lint.md)                          | how the code meets the type-checked rules                   |
