# Working on appdyno: linters, device suites, sizes and variables

[Türkçe](development.tr.md)

For whoever changes appdyno: what each linter holds, how the device suites run, and the parts a change may have to touch.

Start with [CONTRIBUTING](../../CONTRIBUTING.md): the set-up, the checks and how a commit is written. [The checks](ci.md) says what CI runs, and [Architecture](../architecture.md) how the parts fit.

## The linters

### TypeScript and JavaScript

`pnpm lint` runs oxlint and `prettier --check`. oxlint holds the code to typescript-eslint's `strictTypeChecked` and `stylisticTypeChecked`, with the compiler's types. `.oxlintrc.json` names each rule, and says why for each it tunes. A fix never changes what the code does. [The strict lint](lint.md) says how the code meets a rule that leaves a choice.

- **A new folder of code** joins the `include` of a `tsconfig.json`: the types are those of the nearest one above a file that takes it in. `script-types.test.ts` names each file that none has.
- **A script** is held as strictly as a package, by the root `tsconfig.json`, as it is run by hand and no test reaches it. A parameter, and an empty array that fills later, have a JSDoc type: `/** @param {string} serial */`.

### Everything else

`scripts/lint-native.sh` runs the linters `.mise.toml` pins, and fails on any warning.

| what          | held by                                                                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------------------------- |
| shell scripts | shellcheck and shfmt. `ci.sh` is zsh, which shellcheck does not read, so `zsh -n` parses it                                |
| workflows     | actionlint and zizmor                                                                                                      |
| Swift         | SwiftLint by `.swiftlint.yml` with `--strict`, and Swift 6's rules of what may be reached from which thread for the window |
| Kotlin        | ktlint by `android/.editorconfig`, and Android Lint by each module's `lint.xml`                                            |
| Objective-C   | clang-format by `.clang-format`, Xcode's recommended warnings, and the clang static analyzer                               |
| the cask      | `brew style` in CI. It installs gems into Homebrew, so on a Mac of your own `ruby -c` stands in                            |

- `clang-format -i <file>` fixes a format, now and then in a second pass.
- A parameter that an API's block gives and the code leaves unread is marked `__unused`.
- These warnings are the lint's alone. The flags a Mac compiles the viewer with on first use stay as they are: a newer clang's new warning must not leave a person with no viewer.

## The unit tests

`pnpm test` runs each package's `test` folder, with no device.

- **Shared fakes**, of a device, an agent, a clock and more, are in `packages/testing`, which ships in nothing. A test takes one by its file, as `@appdyno/testing/fake-device.js`.
- **A package whose tests take one** lists `@appdyno/testing` in its `package.json`. One that `packages/testing` itself depends on cannot, as pnpm refuses the cycle: the root `package.json` lists it for those.
- **State.** Each test file runs on a state folder of its own, by `packages/appdyno/test/no-real-state.setup.ts`. A file whose tests each want an empty one stubs `APPDYNO_STATE_DIR` in its `beforeEach`.

## The device suites

The suites in `device-tests` run on a real emulator, simulator or phone, and you name it. There is never a default device, because other devices may be attached.

Build the agent, the fixture apps and the iOS runner, install the Android fixtures, then run the suites:

```sh
(cd android && ./gradlew :agent:assembleDebug :netprobe:assembleRelease :fixture:assembleDebug :fixture:assembleRelease :fixture:bundleDebug :fixture:assembleDebugAndroidTest :push-fixture:assembleDebug)
adb -s <serial> install -r -g android/fixture/build/outputs/apk/debug/fixture-debug.apk
adb -s <serial> install -r -g android/push-fixture/build/outputs/apk/debug/push-fixture-debug.apk
(cd ios && xcodebuild build-for-testing -project Appdyno.xcodeproj -scheme Runner \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath .derived)
APPDYNO_ANDROID_SERIAL=<serial> APPDYNO_IOS_UDID=<udid> pnpm test:device
```

`demo.test.ts` installs the sample app, which `node scripts/build-samples.mjs` builds after `pnpm build`.

`pnpm test:device device-tests/android.test.ts` runs one file. Set only the variable of the device you have: a suite whose device is not named skips.

| variable                 | the device                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `APPDYNO_ANDROID_SERIAL` | an emulator or an Android phone                                                                                |
| `APPDYNO_IOS_UDID`       | a simulator                                                                                                    |
| `APPDYNO_IPHONE_UDID`    | an iPhone, which also needs a [signed runner](../guides/iphone.md#signing-by-a-team)                           |
| `APPDYNO_WATCH_UDID`     | an Apple Watch simulator, for `apple-watch.test.ts`, which builds the watch app from `ios/FixtureWatch` itself |

- **Close the hub first**, the window of `appdyno hub` and of the Mac app. A device runs one agent at a time, and whichever comes second stops with `AGENT_CONFLICT`. An open hub takes a running emulator or simulator by itself, even between two connections of a suite.
- **After a change in `ios/`**, `node packages/appdyno/dist/main.js ios build` builds the checkout's runners again, the simulator's and the iPhone's. A session that takes an older one says so in its answer, with the line that builds it. A server takes the new build when it next starts its runner.
- **The fixture's own test cases** are its test APK on Android and `ios/FixtureTests` on iOS. `measure-wrap.test.ts` runs them as a runner that is not appdyno.

`scripts/ci.sh` runs every check on this Mac and records the results. [Which suites run where](ci.md#which-suites-run-where) lists them.

## What a task costs an agent

Two scripts measure what an agent pays to get a task done, in calls and in what it has to read. Run them before and after a change to an answer, a hint, a tool's description or the server's instructions.

### With no device and no model

`node scripts/efficiency.mjs` does eleven tasks on screens recorded among the test fixtures, as a reader that follows the server's own words would. It prints each task's calls and the characters of their answers, and the size of the catalog, of the instructions and of a few single answers. `--answers` adds every answer whole.

The same tasks are a unit test, `packages/ops/test/efficiency`, which holds each to its number of calls: a change that costs a task one more call fails `pnpm test`.

### With a real model

```sh
pnpm build && node scripts/bench.mjs <simulator id>
```

It does five tasks, one run each, through an MCP client's command line in print mode (`claude -p`, signed in), on a simulator with the fixture installed:

- fill in and send a form
- put three products in a basket
- find a setting in the simulator's Settings app and change it
- crash the app and say why, with its log line
- record a flow and replay it

The client is given this checkout's server and nothing else. What each task left is asked of the device after, not taken from the model's word. It prints whether each task was done, its calls, the characters the model was handed, the tokens in and out, the turns and the time.

| option                | what it does                                                                                                                                             |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--android <serial>`  | adds two tasks on that emulator and the simulator, by one server: what differs between the two screens, and the same asked one at a time by `use_device` |
| `--tasks login,crash` | runs some of them                                                                                                                                        |
| `--model`             | names the model                                                                                                                                          |
| `--out`               | writes the rows as JSON                                                                                                                                  |
| `--keep <dir>`        | keeps each run's stream                                                                                                                                  |
| `--budget`            | the most dollars a task may spend, 2 unless given                                                                                                        |

It spends model usage, and one run of a task is one observation: a model does not take the same steps twice.

## Where code belongs

- **`packages/core`** holds what both drivers do. It may import `protocol` and nothing else, and `driver-android`, `driver-apple` and `driver-cloud` never import each other. `boundaries.test.ts` has each package's rule. A package's tests follow the same one, except the few that test lists by name.
- **`packages/ops`** is what a client calls, and `packages/hub` the hub's and a window's controller on top of it. What the hub takes from `ops` is what `ops` lets out in its `index.ts`.
- **`ios/RunnerCore`** holds what the iOS runner decides without a device. The Android agent's is a class of its own with no framework in it, where a unit test reaches it.

`structure.test.ts` and `function-size.test.ts` hold the sizes that [CONTRIBUTING](../../CONTRIBUTING.md#write-the-code) lists. A closure is counted by itself too: a file's limit never sees one closure that holds a class's worth of state.

## A new platform

A platform is one driver package. The compiler holds each of these to the whole port, with `cannot` for what it has no way of measuring:

- a `DeviceProvider` for each kind of device it lists by a tool of its own: Apple's simulators and iPhones are two
- a `Device`, a `PlatformScreen` and a `MeasureSource`

Outside the package it takes these, and `platforms.test.ts` holds the list:

- `PLATFORMS` in `packages/protocol/src/messages.ts`
- the tables keyed by it in `packages/core/src/device.ts` and `packages/perf/src/dashboard/format.ts`
- its providers in `packages/appdyno/src/providers.ts`
- its rule in `boundaries.test.ts`

## A newer Perfetto

Perfetto's trace processor, which reads Android's traces, is pinned in `packages/driver-android/src/tools.ts` by its version and the sha256 its release publishes for each zip. The app's build takes the same pin.

Pin a newer release once each query the Android driver sends reads the same columns from it and the startup numbers agree, with the `perf`, `measures-android` and `frame-cause` suites passing on an API 34 emulator.

## Words with a meaning of their own

| word                | what it means here                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **place**           | what stands in the hub's window where a device would: AI Clients and Help. `HubServices` is what they ask of this Mac |
| **words**           | text for a person, in `WordsTable.m` and `wordsOf`                                                                    |
| **need**            | what stands between a person and a device, with its fix                                                               |
| **said**, **heard** | what a process wrote, and what the other side took from it, on the viewer's wire or a command's output                |
| **keep** a run      | save its records for the gate                                                                                         |
| **source**          | what a window shows from, or what measured a number                                                                   |

## Internal variables

What a person may set is in [the CLI reference](cli.md#server-options) and the pages it leads to. The variables below are internal: one appdyno process hands them to another, or a test sets them. Nothing else should set one, and any of them may change.

`environment.test.ts` holds every `APPDYNO_` name in the TypeScript sources to the docs or to this table.

| variable                     | set by                                   | for                                                                                                              |
| ---------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `APPDYNO_HELPERS`            | the Mac app's `appdyno` command          | where the app's viewer and helpers are, built already: nothing is compiled on first use                          |
| `APPDYNO_DEFAULTS`           | `scripts/check-app.mjs` and the tests    | a preferences domain of the run's own, for the app and its windows: a person's stay as they are                  |
| `APPDYNO_VERSION`            | every `appdyno` command, for its windows | the version a window's About says, where a viewer run from the npm package has no bundle to read it from         |
| `APPDYNO_NATIVE_DIR`         | the tests and `build-helpers.mjs`        | where the viewer and the helpers are compiled, in place of `~/Library/Caches/appdyno/native`                     |
| `APPDYNO_RELEASE_URL`        | the tests                                | where a release's files are asked for, in place of its page: each sha256 is still the package's                  |
| `APPDYNO_HELD_BY_HUB`        | the hub, for a command it runs           | the command ends with the hub                                                                                    |
| `APPDYNO_BY_PERSON`          | a command the hub runs                   | the lanes it starts: their calls are a person's, not an agent's                                                  |
| `APPDYNO_FORM_ALLOW_DEVICES` | the desktop extension's manifest         | its install form's field for `--allow-devices`: left empty, it is no list                                        |
| `APPDYNO_FORM_ALLOW_APPS`    | the desktop extension's manifest         | the same, for `--allow-apps`                                                                                     |
| `APPDYNO_FORM_ALLOW_URLS`    | the desktop extension's manifest         | the same, for `--allow-urls`                                                                                     |
| `APPDYNO_FORM_ALLOW_WRITE`   | the desktop extension's manifest         | the same, for `--allow-write`: folders with a colon between them, `~` for the home folder                        |
| `APPDYNO_FORM_TOOLSETS`      | the desktop extension's manifest         | the same, for `--toolsets`: groups of tools with a comma between them                                            |
| `APPDYNO_PROBE_OUT`          | the frame probe's launch, for the app    | the file the probe in the app writes its frames to                                                               |
| `APPDYNO_VIEW_SOCKET`        | the view probe's launch, for the app     | the socket the probe in the app answers on                                                                       |
| `APPDYNO_RECORD_SEGMENT_S`   | `device-tests/evidence.test.ts`          | an Android recording's segment, 180 s otherwise, so that a test of a long one is short                           |
| `APPDYNO_VIEWER_NO_CLICKS`   | `viewer-self-test.test.ts`               | a Mac that lets the viewer post no click, in the self test's build alone: the checks that click say why, skipped |

## Diagrams

Diagrams are hand-written SVG in `docs/images`, with no generator. To draw one, copy the style block of another and keep to its shapes: blue is your Mac, teal or violet the device, pink whoever is asking.

- **Two files, and two more in Turkish:** `X.svg` light and `X.dark.svg` dark, `X.tr.svg` and `X.tr.dark.svg`. Look at it in both themes.
- **A page shows them in a `<picture>`** with a `<source media="(prefers-color-scheme: dark)">`, which follows GitHub's theme. A media query inside an SVG follows the system's.
- **Each has its own ground**, so it reads on any page. `docs.test.ts` holds what they say to the code.

## The site

[appdyno.dev](https://appdyno.dev) is built from `site/`, a workspace package with Astro and Starlight.

- **Its docs are the files of `docs/`**, read as they stand at each build: `X.md` is the page at `/docs/X/` and `X.tr.md` the one at `/tr/docs/X/`. A change to a doc needs nothing in `site/`.
- **The home page** is `site/src/components/home`, and the phone and timeline it opens with are `site/src/components/clock`. Each other page has a folder of its own beside them.
- **Every word** is in `site/src/i18n`: a page's own in its folder there, and those all pages share in `en.ts` and `tr.ts`, key for key in both languages.
- **The dragon** that roams the page is `site/src/components/mascot`. The page finds its model's bones and clips by the names in `names.ts`, which `models` keeps in the file and `check` holds the committed file to. Only the compressed model is committed.

```sh
pnpm --filter @appdyno/site dev          # the site on localhost, a saved doc or component shown again
pnpm --filter @appdyno/site check        # its types and its own tests
pnpm --filter @appdyno/site build        # the whole site, into site/dist
pnpm --filter @appdyno/site check:dist   # every link, image and anchor of the build, and each page's head
pnpm --filter @appdyno/site models DIR   # compresses DIR's dyno.glb into site/public/models
```

`pnpm run ci` leaves the site's build out. `.github/workflows/site.yml` runs these on a pull request that touches `site/` or `docs/`, and publishes to GitHub Pages on a push to `main`.
