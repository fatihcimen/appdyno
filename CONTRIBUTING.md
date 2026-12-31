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

- `type` is `feat`, `fix`, `perf`, `refactor`, `test`, `docs`, `build`, `ci` or `chore`. The scope is optional, as in `fix(ios): ...`.
- Why, and what a reader needs beyond that, goes in the body after a blank line.
- Older subjects in `git log` run longer. Write new ones to this.

## The changelog

A change that a user would notice adds one line at the top of its section under Unreleased in `CHANGELOG.md`. A refactor, a test, CI or an internal doc adds none.

`CHANGELOG.tr.md` has the same lines in Turkish. Write yours there too if you can: the maintainer writes any that are missing before a release.

## Docs

[The docs](docs/README.md) hold guides, which take a reader through a task, and a reference to look things up in. A new page goes in one of the two and in the index.

- **Every page is in English and in Turkish**, `X.md` and `X.tr.md`, and a change is made in both. `docs.test.ts` holds the two to the same lines, code, numbers and links.
- **A number is one you measured yourself.** Say on which device, and under what load.
- **Some terms stay English in Turkish:** cold launch, warm launch, crash, flow, simulator, emulator, runner, deep link, push, setup, teardown and host, as in `Flow'u Kayda Al`, `Flow'lar` and `Crash'ler`. An app that crashed is `Uygulama çöktü`: the verb is Turkish. Common words are Turkish: rapor, ajan, dokunuş, kaydırma.

[Diagrams](docs/reference/development.md#diagrams) and [the site](docs/reference/development.md#the-site) have a few rules of their own.

## Releases

A maintainer publishes, by [Releasing](docs/reference/release.md).
