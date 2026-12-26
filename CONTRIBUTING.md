# Contributing

[Türkçe](CONTRIBUTING.tr.md)

Thank you for helping with appdyno. Everyone here follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Send a change

1. **Open an issue first** for anything larger than a fix, and say what you want to change. It saves you work that may not fit. There is a form for a bug and one for a feature.
2. **Keep to one change** in a pull request.
3. **Run `pnpm run ci`.** It has to pass.
4. **Name the device** you ran it on, if the change touches one.

Report a security problem privately, as [SECURITY](SECURITY.md) says, never in an issue.

What you contribute is under the [MIT License](LICENSE), as the rest is.

## Set up

You need macOS, Node 26 and pnpm 12. [mise](https://mise.jdx.dev) installs the versions that `.mise.toml` pins, and any other way of installing them works too.

```sh
mise install        # optional: Node 26, pnpm 12, and for the native parts JDK 25 and the linters
pnpm install
pnpm run ci         # lint, types, tests, build
```

This runs on a clean clone, with no device, no Xcode project and no JDK. Node 22 is the oldest that appdyno runs on, and CI tests on it too.

### For a device

| to work on | you also need                                                 |
| ---------- | ------------------------------------------------------------- |
| iOS        | Xcode 16.3 or newer, which the Mac window's Swift needs       |
| Android    | the Android SDK with `adb`, and a JDK 25 to build for devices |

Build the Android agent and the network probe once, and again when you change one:

```sh
(cd android && ./gradlew :agent:assembleDebug :netprobe:assembleRelease)
pnpm build          # puts them in the package; `pnpm pack` fails without them
```

### Install your checkout

```sh
sh scripts/install.sh      # builds the agent and the packages, packs appdyno and installs it
appdyno doctor             # what this Mac and a device still lack
```

This puts the `appdyno` command of your checkout in npm's global prefix, or in the folder that `APPDYNO_PREFIX` names. Run it again after a change.

It builds the Android agent even if you only use iOS, so it needs the JDK and the SDK with platform 37.2 and build-tools 37.0.0. The iOS runners build on first use, or now with `appdyno ios build`.

To build the Mac app, see [The Mac app](docs/reference/release.md#the-mac-app).

## Check your change

| command                                                              | what it checks                           | needs           |
| -------------------------------------------------------------------- | ---------------------------------------- | --------------- |
| `pnpm run ci`                                                        | lint, types, unit tests and the build    |                 |
| `npx vitest run <file>`                                              | one test file                            |                 |
| `pnpm format`                                                        | nothing: it fixes the formatting         |                 |
| `scripts/lint-native.sh`                                             | everything that is not TypeScript        | Xcode and a JDK |
| `(cd android && ./gradlew --console=plain :agent:testDebugUnitTest)` | the Android agent's own tests            | a JDK           |
| `(cd ios/RunnerCore && swift test)`                                  | the core of the iOS runner               | Xcode           |
| `pnpm test:device <file>`                                            | a suite on a real device, which you name | a device        |

[Working on appdyno](docs/reference/development.md) has the rest: how to run the device suites, what each linter holds, and how to measure what a task costs an agent. [The checks](docs/reference/ci.md) says what CI runs.

## Write the code

- **Comments** say why, where the code cannot show it. They do not restate what it does.
- **Names** in fixtures and tests are neutral and English.
- **Packages** import only what `packages/appdyno/test/boundaries.test.ts` allows. If the architecture needs more, change the rule there, not around it.
- **A lint rule** is turned off for one line only, where it is wrong there, with `-- why`.

Tests hold the sources to these sizes, with the exceptions named and explained in the test:

| what                                                       | at most                  |
| ---------------------------------------------------------- | ------------------------ |
| a source file, in TypeScript, Kotlin, Swift or Objective-C | 450 lines                |
| a test file                                                | 800 lines                |
| a TypeScript function, closures inside it too              | 200 lines                |
| the same lines in two places                               | 7: a run of 8 is refused |

## Commits

One change per commit. The subject is one line of at most 72 characters:

```text
type(scope): what changed
```

Once `ios/` changes, `node packages/appdyno/dist/main.js ios build` builds the checkout's runners again, the simulator's and the iPhone's, and a session that takes one built before says so in its answer with the line that builds it. A server takes a new build when it next starts its runner.

Set only the variable of the device you have: `APPDYNO_ANDROID_SERIAL` for an emulator or an Android phone, `APPDYNO_IOS_UDID` for a simulator, and `APPDYNO_IPHONE_UDID` for an iPhone, which also needs the signing variables in [Tools](docs/guides/android-phone.md#set-it-up). `APPDYNO_WATCH_UDID` names an Apple Watch simulator to `apple-watch.test.ts`, which builds the fixture's watch app from `ios/FixtureWatch` itself. A suite whose device is not named skips. `pnpm test:device device-tests/android.test.ts` runs one file. The iOS build makes the runner and the fixture app, which each simulator suite installs. The fixture's own test cases, which `measure-wrap.test.ts` runs as a runner that is not appdyno, are its test APK on Android and `ios/FixtureTests` on iOS, which that suite builds. See `vitest.device.config.ts` and [the CI reference](docs/reference/ci.md), which also says which suites run where; `scripts/ci.sh` runs every check locally and records the results.

Close the hub, the window of `appdyno hub` and of the Mac app, before a suite uses a device. A suite keeps its state in its own folder (`APPDYNO_STATE_DIR`) and the hub in the default one, so neither can read the other's token, and a device runs one agent at a time: whichever comes second stops with `AGENT_CONFLICT`. An open hub also takes any running emulator or simulator by itself, and can take a suite's device between two of its connections.

### What a task costs an agent

Two scripts measure what an agent pays to get a task done, in calls and in what it has to read. Run them before and after a change to an answer, a hint, a tool's description or the server's instructions.

`node scripts/efficiency.mjs` needs no device. A client in this process does eleven tasks on the screens recorded among the test fixtures, as a reader that follows the server's own words would: it reads the screen where the instructions say to or where an answer has not shown it, sends the known actions in one call only if the instructions say so, and asks for a crash's report or log where a hint sends it there. It prints each task's calls and the characters of their answers, text and structured content, and the size of the catalog, of the instructions and of a few single answers; `--answers` adds every answer whole. The same tasks are a unit test, `packages/ops/test/efficiency`, which holds each to its number of calls, so a change that costs a task one more call fails `pnpm test`.

`pnpm build && node scripts/bench.mjs <simulator id>` does five tasks with a real model, one run each, through an MCP client's command line in print mode (`claude -p`, signed in), on a simulator with the fixture installed: fill in and send a form, put three products in a basket, find a setting in the simulator's Settings app and change it, crash the app and say why with its log line, and record a flow and replay it. The client is given this checkout's server and nothing else, and what each task left is asked of the device after, not taken from the model's word. It prints, for each task, whether it was done, the calls, the characters of the answers the model was handed, the tokens in and out, the turns and the time. `--android <serial>` adds two tasks on that emulator and the simulator, the fixture on both, by a server that may drive both: what differs between the two screens, asked as a person would, and the same asked one device at a time by `use_device`. `--tasks login,crash` runs some of them, `--model` names the model, `--out` writes the rows as JSON and `--keep <dir>` each run's stream. It spends model usage, at most `--budget` dollars a task (2 unless given), and one run of a task is one observation: a model does not take the same steps twice.

## Internal variables

What a person may set is in [the CLI reference](docs/reference/cli.md#server-options) and the pages it leads to. The variables below are internal: one appdyno process hands them to another, or a test sets them. Nothing else should set one, and any of them may change. `packages/appdyno/test/environment.test.ts` holds every `APPDYNO_` name in the TypeScript sources to the docs or to this table.

| variable                     | set by                                   | for                                                                                                              |
| ---------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `APPDYNO_HELPERS`            | the Mac app's `appdyno` command          | where the app's viewer and helpers are, built already: nothing is compiled on first use                          |
| `APPDYNO_DEFAULTS`           | `scripts/check-app.mjs` and the tests    | a preferences domain of the run's own, for the app and its windows: a person's stay as they are                  |
| `APPDYNO_VERSION`            | every `appdyno` command, for its windows | the version a window's About says, where a viewer run from the npm package has no bundle to read it from         |
| `APPDYNO_NATIVE_DIR`         | the tests and `build-helpers.mjs`        | where the viewer and the helpers are compiled, in place of `~/Library/Caches/appdyno/native`                     |
| `APPDYNO_RUNNER_URL`         | the tests                                | where the simulator runner's zip is asked for, in place of the release's page: its sha256 is still the package's |
| `APPDYNO_HELD_BY_HUB`        | the hub, for a command it runs           | the command ends with the hub                                                                                    |
| `APPDYNO_FORM_ALLOW_DEVICES` | the desktop extension's manifest         | its install form's field for `--allow-devices`: left empty, it is no list                                        |
| `APPDYNO_FORM_ALLOW_APPS`    | the desktop extension's manifest         | the same, for `--allow-apps`                                                                                     |
| `APPDYNO_FORM_ALLOW_URLS`    | the desktop extension's manifest         | the same, for `--allow-urls`                                                                                     |
| `APPDYNO_FORM_ALLOW_WRITE`   | the desktop extension's manifest         | the same, for `--allow-write`: folders with a colon between them, `~` for the home folder                        |
| `APPDYNO_FORM_TOOLSETS`      | the desktop extension's manifest         | the same, for `--toolsets`: groups of tools with a comma between them                                            |
| `APPDYNO_PROBE_OUT`          | the frame probe's launch, for the app    | the file the probe in the app writes its frames to                                                               |
| `APPDYNO_VIEW_SOCKET`        | the view probe's launch, for the app     | the socket the probe in the app answers on                                                                       |
| `APPDYNO_RECORD_SEGMENT_S`   | `device-tests/evidence.test.ts`          | an Android recording's segment, 180 s otherwise, so that a test of a long one is short                           |
| `APPDYNO_VIEWER_NO_CLICKS`   | `viewer-self-test.test.ts`               | a Mac that lets the viewer post no click, in the self test's build alone: the checks that click say why, skipped |

## Modules

Each package under `packages/` may import only the packages its rule allows. For example `core` may import `protocol` and nothing else, and `driver-android`, `driver-apple` and `driver-cloud` never import each other. The rules and the test that enforces them are in `packages/appdyno/test/boundaries.test.ts`. A package's tests follow the same rule, except the few that test lists by name. Change the rule there if the architecture needs it, not around it.

`packages/appdyno/test/structure.test.ts` holds each file in `packages/*/src`, and every `.kt`, `.java`, `.swift`, `.m` and `.h` we wrote, to 450 lines, and each test file, in a package's `test` or in `device-tests`, to 800 lines, except the ones it names with a reason. It also refuses a run of 8 lines that appears twice in the sources. What both drivers do belongs in `core`; what the iOS runner decides without a device belongs in `ios/RunnerCore`, and the Android agent's in a class of its own with no framework in it, where a unit test reaches it.

`packages/appdyno/test/function-size.test.ts` does the same for a TypeScript function, at 200 lines, and counts a closure inside it by itself too: a file's limit never sees one closure that holds a class's worth of state. The ones over it are named, each with what is long about it.

## The changelog

A change that a user would notice adds one line at the top of its section under Unreleased in `CHANGELOG.md`. A refactor, a test, CI or an internal doc adds none.

`CHANGELOG.tr.md` has the same lines in Turkish. Write yours there too if you can: the maintainer writes any that are missing before a release.

## Docs

[The docs](docs/README.md) hold guides, which take a reader through a task, and a reference to look things up in. A new page goes in one of the two and in the index.

- **Every page is in English and in Turkish**, `X.md` and `X.tr.md`, and a change is made in both. `docs.test.ts` holds the two to the same lines, code, numbers and links.
- **A number is one you measured yourself.** Say on which device, and under what load.
- **Some terms stay English in Turkish:** cold launch, warm launch, crash, flow, simulator, emulator, runner, deep link, push, setup, teardown and host, as in `Flow'u Kayda Al`, `Flow'lar` and `Crash'ler`. Common words are Turkish: rapor, ajan, dokunuş, kaydırma.

[Diagrams](docs/reference/development.md#diagrams) and [the site](docs/reference/development.md#the-site) have a few rules of their own.

## Releases

A maintainer publishes, by [Releasing](docs/reference/release.md).
