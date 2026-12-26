# Contributing

[Türkçe](CONTRIBUTING.tr.md)

Thank you for helping with appdyno. Everyone here follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Sending a change

For a bug, open an issue with the Bug report form, and for something appdyno does not do yet, with the Feature request form. For anything larger than a fix, open an issue first and say what you want to change: it saves you work that may not fit. Report a security problem privately, as [SECURITY](SECURITY.md) says, never in an issue.

A pull request holds one change. Before you open it, `pnpm run ci` passes, and each commit is written as [Commits](#commits) says, with its line in `CHANGELOG.md` where a user would notice the change. If it touches a device, say which device you ran it on.

What you contribute is under the [MIT License](LICENSE), as the rest is.

## Setup

You need macOS, Node 26 and pnpm 12. Node 22 is the oldest appdyno runs on, and CI tests on it too. [mise](https://mise.jdx.dev) installs the versions `.mise.toml` pins; Node and pnpm installed any other way work as well.

```sh
mise install        # optional: Node 26, pnpm 12, and for the native parts JDK 25 and the linters
pnpm install
pnpm run ci         # lint, types, tests, build
```

`pnpm run ci` runs on a clean clone and needs no device, no Xcode project and no JDK.

To work on a device you need more: Xcode for iOS, 16.3 or newer as the window's Swift needs, and for Android the Android SDK with `adb` and a JDK 25 for the agent and the network probe. Build them once, and again when you change one. Users of the published package need no JDK.

```sh
(cd android && ./gradlew :agent:assembleDebug :netprobe:assembleRelease)
pnpm build          # puts them in the package; `pnpm pack` fails without them
```

## Building from a checkout

`scripts/install.sh` builds your checkout and installs the `appdyno` command from it, in npm's global prefix, or in the folder `APPDYNO_PREFIX` names. Run it again after a change.

```sh
sh scripts/install.sh      # builds the agent and the packages, packs appdyno and installs it
appdyno doctor             # what this Mac and a device still lack
```

It builds the Android agent even if you only use iOS, so it needs a JDK 25, found on your PATH, by `JAVA_HOME` or through mise, and the Android SDK with platform 37.2 and build-tools 37.0.0, which Gradle finds by `ANDROID_HOME` or by `sdk.dir` in `android/local.properties`. It installs the packed file with `npm install -g`, not from the registry, into npm's global prefix, or into the folder `APPDYNO_PREFIX` names. The iOS runners build on first use, or now with `appdyno ios build`.

To build the Mac app, see [The Mac app](docs/reference/release.md#the-mac-app).

## Checks

```sh
pnpm run ci
scripts/lint-native.sh                        # all that is not TypeScript; needs Xcode and a JDK
(cd android && ./gradlew --console=plain :agent:testDebugUnitTest)
(cd ios/RunnerCore && swift test)             # the iOS runner's core
```

`pnpm lint` runs oxlint and `prettier --check`; `pnpm format` fixes formatting. The same checks run in `.github/workflows/ci.yml`. oxlint holds all the TypeScript and JavaScript to typescript-eslint's `strictTypeChecked` and `stylisticTypeChecked`, with the compiler's types, by `.oxlintrc.json`, which names each rule. The types are those of the nearest `tsconfig.json` above a file that takes it in; a new folder of code joins one's `include`, and `script-types.test.ts` names each file none has.

`scripts/lint-native.sh` runs the linters `.mise.toml` pins, and fails on any warning: shellcheck and shfmt for the shell scripts (`ci.sh` is zsh, which shellcheck does not read, so `zsh -n` parses it), actionlint and zizmor for the workflows, SwiftLint by `.swiftlint.yml` with `--strict`, ktlint by `android/.editorconfig` and Android Lint by each module's `lint.xml` with warnings as errors, `brew style` for the cask in CI (it installs gems into Homebrew, so on a Mac of your own `ruby -c` stands in), and for the Objective-C clang-format by `.clang-format`, Xcode's recommended warnings as errors, and the clang static analyzer. The window's Swift is checked for warnings too, by the rules Swift 6 has of what may be reached from which thread. `clang-format -i <file>` fixes a format, now and then in a second pass. A parameter an API's block or callback gives and the code leaves unread is marked `__unused`. The warnings are the lint's alone: the flags a Mac compiles the viewer and helpers with on first use stay as they are, as a newer clang's new warning must not leave a person with no viewer.

`pnpm typecheck` holds every `.mjs` and the configs at the root to the packages' types too, by the root `tsconfig.json`: a script is run by hand and no test reaches it. That config holds a script as strictly as a package: a parameter, and an empty array that fills later, have a JSDoc type, as `/** @param {string} serial */`.

Perfetto's trace processor, which reads Android's traces, is pinned in `packages/driver-android/src/tools.ts` by its version and the sha256 its release publishes for each zip, and the app's build takes the same pin. A newer release is pinned once each query the Android driver sends reads the same columns from it and the startup numbers agree, with the `perf`, `measures-android` and `frame-cause` suites passing on an API 34 emulator.

## Tests

`pnpm test` runs the unit tests, the files in each package's `test` folder, with no device; `npx vitest run <file>` runs one file. A test file stays under 800 lines. The fakes the tests share, of a device, an agent, a clock and more, are in `packages/testing`, a package that ships in nothing. A test takes one by its file, as `@appdyno/testing/fake-device.js`, and a package whose tests take one lists `@appdyno/testing` in its `package.json`, except a package that `packages/testing` itself depends on, as pnpm refuses that cycle: the root `package.json` lists it for those. Each test file runs on a state folder of its own, which `packages/appdyno/test/no-real-state.setup.ts` makes; a file whose tests each want an empty one stubs `APPDYNO_STATE_DIR` in its `beforeEach`.

### Device suites

The suites in `device-tests` run on a real emulator, simulator or phone, and you name it. There is never a default device, because other devices may be attached. Build the agent, the fixture apps and the iOS runner, install the Android fixtures, then run the suites:

```sh
(cd android && ./gradlew :agent:assembleDebug :netprobe:assembleRelease :fixture:assembleDebug :fixture:assembleRelease :fixture:bundleDebug :fixture:assembleDebugAndroidTest :push-fixture:assembleDebug)
adb -s <serial> install -r -g android/fixture/build/outputs/apk/debug/fixture-debug.apk
adb -s <serial> install -r -g android/push-fixture/build/outputs/apk/debug/push-fixture-debug.apk
(cd ios && xcodebuild build-for-testing -project Appdyno.xcodeproj -scheme Runner \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath .derived)
APPDYNO_ANDROID_SERIAL=<serial> APPDYNO_IOS_UDID=<udid> pnpm test:device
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

`packages/ops` is what a client calls, `packages/hub` the hub's and a window's controller on top of it. What the hub takes from `ops` is what `ops` lets out in its `index.ts`, and the rule above keeps `ops` from importing the hub.

## A new platform

A platform is one driver package: a `DeviceProvider` for each kind of device it lists by a tool of its own (Apple's simulators and iPhones are two), a `Device`, a `PlatformScreen` and a `MeasureSource`, each of which the compiler holds to the whole port, with `cannot` for what it has no way of measuring. Outside the package it takes `PLATFORMS` in `packages/protocol/src/messages.ts`, the tables keyed by it in `packages/core/src/device.ts` and `packages/perf/src/dashboard/format.ts`, its providers in `packages/appdyno/src/providers.ts` and its rule in `boundaries.test.ts`. `packages/appdyno/test/platforms.test.ts` holds the list.

## Words used here

Some names here carry a meaning of their own:

- A **place** is what stands in the hub's window where a device would: AI Clients and Help. `HubServices` is what they ask of this Mac.
- **Words** are text for a person, in `WordsTable.m` and `wordsOf`, and a **need** is what stands between a person and a device, with its fix.
- **said** and **heard** are what a process wrote and what the other side took from it, on the viewer's wire or a command's output.
- To **keep** a run is to save its records for the gate, and a **source** is what a window shows from, or what measured a number.

## Commits

One change per commit. Its subject is one line of at most 72 characters, as `type(scope): what changed`, with `type` one of `feat`, `fix`, `perf`, `refactor`, `test`, `docs`, `build`, `ci` or `chore`, and the scope optional, as in `fix(ios): ...`. Why, and what a reader needs beyond that, goes in the body after a blank line. A change a user would notice adds one line in English at the top of its section under Unreleased in `CHANGELOG.md`; a refactor, a test, CI or an internal doc adds none. `CHANGELOG.tr.md` has an Unreleased of its own with the same lines in Turkish: write yours there too if you can, and the maintainer writes any that are missing before a release. When a release is cut, the maintainer dates Unreleased as that version's section in both files. Older subjects in `git log` run longer: write new ones to this.

## Comments

Write a comment only for the why that the code cannot show. Do not restate what the code does. Fixtures and tests use neutral English names.

## Types and the strict lint

The code meets typescript-eslint's type-checked rules by itself: a rule is turned off for one line only, with `-- why`, where it is wrong there, and `.oxlintrc.json` says why for each it tunes. A fix never changes what the code does. How it meets a rule that leaves a choice is in [the lint reference](docs/reference/lint.md).

## Docs

[The docs](docs/README.md) hold guides, which take a reader through a task, and a reference to look things up in. A new page goes in one of those and in the index. A number in the docs is one you measured yourself: say on which device, and under what load.

Every doc is in English and in Turkish, `X.md` and `X.tr.md`, and a change to one is made in both: `docs.test.ts` holds the two to the same lines, code, numbers and links, each in its own language. The changelog is so in each released section; its Unreleased may run ahead in English until the release, as [Commits](#commits) says, and is held to its pair once dated.

In Turkish, the pages and the Mac app's words keep these terms in English: cold launch, warm launch, crash, flow, simulator, emulator, runner, deep link, push, setup, teardown and host, as in `Flow'u Kayda Al`, `Flow'lar` and `Crash'ler`. Common words are Turkish: rapor, ajan, dokunuş, kaydırma. `docs.test.ts` and `words.test.ts` refuse the Turkish words these terms replaced.

Diagrams are hand-written SVG in `docs/images`, with no generator. Each has its own ground, so it reads on any page, and comes as two files, `X.svg` light and `X.dark.svg` dark, which a page shows in a `<picture>` whose `<source media="(prefers-color-scheme: dark)">` picks by GitHub's theme: a media query inside an SVG follows the system's theme, not GitHub's. A Turkish page shows `X.tr.svg` and `X.tr.dark.svg`. To draw one, copy the style block of another and keep to its shapes: blue is your Mac, teal or violet the device, pink whoever is asking. Look at it in both themes.

`packages/appdyno/test/docs.test.ts` holds the diagrams to the code, and every link in the docs to a real target.

## Releases

A tag publishes, as [Releasing](docs/reference/release.md#what-a-tag-does) says, and npm takes the publish from the workflow with no token. That rests on one setting, made once on npmjs.com by whoever holds the package there: on the Settings page of the `appdyno` package, under Trusted Publisher, choose GitHub Actions and give the user `fatihcimen`, the repository `appdyno` and the workflow file `release.yml`, with no environment. npm checks none of these when they are saved, so a wrong letter shows only at the next publish. Releases go out this way since 1.3.0, and the repository keeps no npm token. The package's publishing access can also be set to require two-factor authentication and disallow tokens.

The Homebrew tap rests on a key pair, made once: its public half is a deploy key of `fatihcimen/homebrew-appdyno` with write access, under that repository's Settings, Deploy keys, and its private half is this repository's secret `HOMEBREW_TAP_DEPLOY_KEY`. It can write to the tap and to nothing else, and `release.yml` gives it only to the step that checks the tap out on a tag.

A release goes in this order, as the workflow checks each step: the version raised in every package and the changelog's heading dated as `## 1.4.0 - 2026-11-20`, in both languages, and committed; `scripts/ci.sh --release-evidence --all-on <id>` on a simulator, then on an Android emulator, on that commit or a later one that changes only the docs; `docs/reference/evidence/<version>.json`, which those runs wrote, committed; `main` green with it, as the tag takes that run for its own; then the tag. A patch release adds nothing to the tools and takes nothing from them, and a minor one takes nothing. [Release](docs/reference/release.md) says what each check holds.

Once it is out, `node scripts/try-clients.mjs --ios <udid> --android <serial>` connects each MCP client that needs no account to the release npm now has, on an empty home folder with every device shut out, then times how long that install takes to read its first screen on the simulator and the emulator named. Only if all of it does what the pages say does it write the versions, the times and the day into the README's table, the [clients guide](docs/guides/clients.md#what-this-was-tried-on) and `docs/reference/clients-tried.json`. A test holds the pages to that file.

## The site

[appdyno.dev](https://appdyno.dev) is built from `site/`, a workspace package with Astro and Starlight. Its docs are the files of `docs/`, read as they stand at each build: `X.md` is the page at `/docs/X/` and `X.tr.md` the one at `/tr/docs/X/`, so a change to a doc needs nothing in `site/`. The landing page is `site/src/components/landing`, and every word of it is in `site/src/i18n/en.ts` and `site/src/i18n/tr.ts`, key for key. The dragon that roams the page is `site/src/components/mascot`: the page finds its model's bones and clips by the names in `names.ts`, which `models` keeps in the file and `check` holds the committed file to.

```sh
pnpm --filter @appdyno/site dev          # the site on localhost, a saved doc or component shown again
pnpm --filter @appdyno/site check        # its types and its own tests
pnpm --filter @appdyno/site build        # the whole site, into site/dist
pnpm --filter @appdyno/site check:dist   # every link, image and anchor of the build, and each page's head
pnpm --filter @appdyno/site models DIR   # compresses DIR's dyno.glb into site/public/models
```

`pnpm run ci` leaves the site's build out. `.github/workflows/site.yml` runs these on a pull request that touches `site/` or `docs/`, and publishes to GitHub Pages on a push to `main`. Of the model, only the compressed one is committed.
