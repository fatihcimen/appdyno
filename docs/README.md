# Documentation

[Türkçe](README.tr.md)

appdyno lets a coding agent drive, test and measure iOS and Android apps from your Mac. The [README](../README.md) shows it at work.

New here? The [quick start](quick-start.md) takes five minutes: your agent taps through an app in an iOS simulator. Then find the crash in [the shop example](examples/shop/README.md).

An error on your screen? [Troubleshooting](guides/troubleshooting.md) goes by its words.

## Set up

| page                                              | read it to                                                             |
| ------------------------------------------------- | ---------------------------------------------------------------------- |
| [Quick start](quick-start.md)                     | get from nothing to a first tap, in five minutes                       |
| [Connecting a client](guides/clients.md)          | add appdyno to the app you talk to your agent in                       |
| [The Mac app](guides/mac-app.md)                  | add clients with a click and see devices in a window, with no terminal |
| [An iOS simulator](guides/ios-simulator.md)       | get a simulator ready                                                  |
| [An Android emulator](guides/android-emulator.md) | get an emulator ready                                                  |
| [A real iPhone](guides/iphone.md)                 | get an iPhone ready, signing included                                  |
| [A real Android phone](guides/android-phone.md)   | get a phone ready, on a cable or over Wi-Fi                            |
| [Linux](guides/linux.md)                          | drive an Android emulator from Linux                                   |
| [Updating](guides/updating.md)                    | move to the latest release                                             |

## Do a task

| page                                                       | read it to                                                 |
| ---------------------------------------------------------- | ---------------------------------------------------------- |
| [Troubleshooting](guides/troubleshooting.md)               | find the way out of an error message                       |
| [Debugging a failure](guides/debugging.md)                 | find out why the app crashed, froze or went wrong          |
| [Network debugging](guides/network.md)                     | catch a failed request, compare two, mock an answer        |
| [Breaking the network](guides/network-faults.md)           | see what the app does with a server error or no connection |
| [Flows](guides/flows.md)                                   | record what an agent did, and replay it as a test          |
| [Tests in GitHub Actions](guides/flows-ci.md)              | run flows on every pull request                            |
| [Measuring performance](guides/performance.md)             | find out whether the app got slower                        |
| [Accessibility baseline](guides/accessibility-baseline.md) | fail CI only on new accessibility findings                 |
| [Evidence](guides/evidence.md)                             | leave a video, a report or a visual diff behind            |
| [Goals](guides/goals.md)                                   | let appdyno plan the calls of a whole task                 |
| [React Native apps](guides/react-native.md)                | use testIDs, the JS console and reload                     |
| [Flutter apps](guides/flutter.md)                          | use semantics, and see the widget behind an element        |

## Look it up

| page                                          | what it holds                                            |
| --------------------------------------------- | -------------------------------------------------------- |
| [Tools](reference/tools.md)                   | every tool, its inputs, and what each platform can do    |
| [Command line](reference/cli.md)              | every command, and the server's flags and variables      |
| [Flow files](reference/flow-files.md)         | every step, option and check of a `.flow`                |
| [A flow's network](reference/flow-network.md) | mock rules, recordings, scenarios and faults             |
| [appdyno test](reference/flow-runs.md)        | reports, exit codes, retries, shards, lanes and the pool |
| [Library](reference/library.md)               | driving a device from TypeScript                         |
| [The window and the hub](reference/mirror.md) | every control and pane of the live window                |
| [Performance](reference/perf.md)              | what each measure reads, and how the gate decides        |

## Examples

| example                                   | try it to                                                    |
| ----------------------------------------- | ------------------------------------------------------------ |
| [Shop](examples/shop/README.md)           | find the crash in a checkout, then keep it fixed with a flow |
| [`perf-gate.yml`](examples/perf-gate.yml) | fail a pull request that makes the app slower                |
| [Vitest](examples/vitest/README.md)       | test an app in Vitest, flows included                        |

## Upgrade

| page                                     | read it to                                                         |
| ---------------------------------------- | ------------------------------------------------------------------ |
| [From 1.4 to 1.5](guides/upgrade-1.5.md) | move a flow's `audit` step, and code that reads a finding's `rule` |
| [From 1.3 to 1.4](guides/upgrade-1.4.md) | move a CI step to the gate's exit code 3                           |
| [From 1.2 to 1.3](guides/upgrade-1.3.md) | move to the tool names of 1.3                                      |

## For maintainers

Only for someone who changes appdyno itself. Start with [CONTRIBUTING](../CONTRIBUTING.md); [SECURITY](../SECURITY.md) says what appdyno can reach and how to report a problem.

| page                                                          | what it holds                                        |
| ------------------------------------------------------------- | ---------------------------------------------------- |
| [Architecture](architecture.md)                               | how the parts fit, and why                           |
| [CI and releases](reference/ci.md)                            | the checks, the device suites, how a release is made |
| [How the tools were tested](reference/tools-tested.md)        | what each tool was run on, and what the runs showed  |
| [How the measures were validated](reference/perf-evidence.md) | each measure against a known cost                    |
| [How the window works](reference/mirror-internals.md)         | how the picture and the input travel                 |
| [Protocol](reference/protocol.md)                             | the bytes between the host and a device's agent      |
| [The strict lint](reference/lint.md)                          | how the code meets the type-checked rules            |
