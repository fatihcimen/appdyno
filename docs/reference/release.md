# Releasing: the evidence from devices, the tag and the Mac app

[Türkçe](release.tr.md)

For whoever publishes a version of appdyno: the steps in order, then what each check asks and what a tag does.

The checks themselves, `scripts/ci.sh` and the device suites, are in [The checks](ci.md).

## The steps, in order

1. Raise the version and date its changelog heading, in both languages. Commit it, before the night whose soak the release is to take.
2. Run `scripts/ci.sh --quick`.
3. Push the branch and start GitHub's run of it: `gh workflow run ci.yml --ref <branch>`.
4. Run `scripts/ci.sh --release-evidence --all-on <serial>` on a simulator, then on an Android emulator. For a new minor version, as 1.7.0, run it on an iPhone and on an Android phone too.
5. Run what failed again, once each, with `--rerun <suite>`.
6. Commit the evidence, `docs/reference/evidence/<version>.json`, and wait for `main` to be green with it.
7. Push the tag, within 7 days of the oldest of the runs.

A patch release adds nothing to the tools and takes nothing from them, and a minor one takes nothing.

The check stops a tag nobody ran on devices, and one whose run was of other code. It does not stop a file written by hand: it is a gate against haste.

### Once it is out

`node scripts/try-clients.mjs --ios <udid> --android <serial>` connects each MCP client that needs no account to the release npm now has, on an empty home folder with every device shut out. An editor among them has to be installed on the Mac: it opens behind the other windows with settings of its own, and a test extension calls a tool. Then it times how long that install takes to read its first screen on the simulator and the emulator named.

Only if all of it does what the pages say does it write the versions, the times and the day into the README's table, the [clients guide](../guides/clients.md#what-this-was-tried-on) and `docs/reference/clients-tried.json`. A test holds the pages to that file.

The plugin for Claude, [fatihcimen/appdyno-claude-plugin](https://github.com/fatihcimen/appdyno-claude-plugin), names the version it runs in `.mcp.json`, `.claude-plugin/plugin.json` and both READMEs. Raise all four, install it into an empty home folder, and commit it as `appdyno <version>`. No job does it: 1.6.1 to 1.7.0 were left out.

## The evidence

`scripts/ci.sh --release-evidence --all-on <serial>` makes what a release is held to, one device a run.

It runs every step `--all-on` runs, puts the fixture on the device again and runs the soak on it for 30 minutes, then one MCP server on it for 20, in the one `soak` step, but on a phone, which has [suites of its own](ci.md#a-persons-own-phone) and no soak.

It goes with no `--smoke-android`, which runs none of the steps before the devices.

"Only the docs changed" on this page means changes in `docs/`, `site/`, the changelogs and the READMEs alone.

### What refuses to start

- It refuses to start on a tree with a change that is not committed, as a run of other code proves nothing of a commit, and on an emulator that draws in software (SwiftShader, or a software Vulkan), whose frames and starts are not a phone's: it is booted with `-gpu host`.
- One that draws by ANGLE over Vulkan (`-feature GuestAngle`) prints no `GLES:` line: it is taken where its EGL is ANGLE and its SurfaceFlinger composes by a Vulkan device that is a GPU, as the host's behind gfxstream, `Goldfish GFXStream (Apple M1 Pro)`, and refused on SwiftShader's or llvmpipe's. One that does not say how it draws, not reached by adb or with neither, is refused as well.
- It runs as `scripts/ci.sh` sets it: a caller's `APPDYNO_` variable other than `APPDYNO_IOS_UDID_2` is refused, as a soak cut short, a helper turned off or a measure repeated fewer times each read as a pass, but on an iPhone, which signs with the caller's team and installs the caller's fixture.
- On a simulator `APPDYNO_IOS_UDID_2` names a second simulator of this Mac, which `hub-switch` goes to, or the sweep is refused.
- Any run on an Android device ends before its first step where there is no adb in the SDK's `platform-tools` nor on the `PATH`.

### What it writes

Then it writes the run into `docs/reference/evidence/<version>.json`: the whole commit, the device's model and OS, the Xcode, macOS and Node, each step's exit, each suite's counts and failures, the soak's rate and length, and of its one MCP server's run (`mcp`) the same with how many of its budgets were judged and how many were over, the server's and the agent's memory in the first third and the last, and how many things it left behind; a failure of either is the `soak` step's.

It names no serial and no path of this Mac.

The device's model and OS are read before the first step, while it answers, and kept in the run's record, so a device that dies before the end is still named as it was, and a `--rerun` on it finds its sweep.

A run of another device joins it, on the same commit or on a later one of the same [product](#what-makes-the-devices-run-again). A run again of the same device takes its place, and a run on a commit of another product starts the file again. Each run names the commit it ran on, and the file the oldest of them.

`node packages/appdyno/scripts/release-evidence.mjs show` prints it as a page.

### The steps before the devices, once a commit

It runs the steps before the devices once a commit: where the last run in `.ci/runs` that ran them was on this commit or on an earlier one with only the docs changed since, on the tree as committed, with each of them passed, within 7 days, the sweep runs none of them and the evidence names that run, with its steps.

A run's record says its whole commit and whether its tree was as committed, so a plain `scripts/ci.sh` before the two sweeps serves both, and the first sweep's own steps serve the second where there was none.

Where one of its own steps before the devices fails, the sweep stops there, before its device suites, with exit 1: its run's record says so in `stopped`, and nothing is written into the evidence, where a run of a device takes the place of its earlier one.

A failed step before the devices is not run again by `--rerun`. After a plain `scripts/ci.sh` passed on the same commit, or on a later one with only the docs changed since, `node packages/appdyno/scripts/release-evidence.mjs regate` names that run in the evidence in place of each sweep's own steps.

### A suite that failed, again

A sweep that ran its suites is written even where the release's check would refuse it, for a `--rerun` to mend. One whose record names another commit, or a tree that changed on the way, is not written, and neither is such a rerun.

`--rerun <suite>` with it runs one suite alone, with what the sweep puts in place before its suites, and writes the result beside the sweep's own, with the commit it ran on. It takes:

- a suite that device's sweep failed
- a suite whose file changed since, or was written since
- `soak`, for its soak

It does so once a suite and a state of its file, on the sweep's commit or on a later one of the same product. Where the last run in `.ci/runs` of the steps before the devices is not of that commit, it runs them first, as a sweep does, and the evidence names them: what is built then may be another commit's.

### Lint, types and unit tests, once on GitHub

They took 16 minutes of a release on the Mac, on a commit GitHub runs them on too. So a sweep whose commit no run has passed the gates of asks GitHub first, by `node packages/appdyno/scripts/release-evidence.mjs hosted <commit>`, for its newest run of `ci.yml` on that very commit.

Where `check (26)`, `viewer-self-test` and `linux-unit` passed in it, or it still goes on and none of the three is red, the sweep leaves `lint`, `typecheck` and `unit` to it, and names the run.

Where there is no such run, where one of the three failed, was cancelled or was left out, or where GitHub does not answer, the sweep runs them itself. A run of a pull request, a fork or a trial branch is not asked, and an older green one is not taken behind a red one.

Two unit tests judge a time less strictly on GitHub's shared Macs: this Mac runs those itself, in the step `unit-mac`, as strictly as before. The other steps stay on this Mac: `install`, `format`, `lint-native`, `agent`, `build` and the runner's core.

As the sweep ends, the evidence takes the run's number and the jobs that passed, under `hosted`; one that had not passed all three by then is refused, until `node packages/appdyno/scripts/release-evidence.mjs hosted` finds that it has, or that a newer run of the commit did.

So push the release's branch and start that run before the sweep: `gh workflow run ci.yml --ref <branch>`. Run `scripts/ci.sh --quick` before both, as a sweep does not stop for a job that fails on GitHub meanwhile.

### The same content in another commit

A history replayed without its merges holds each file as it was, in commits of its own, and the devices need not run again for it. So each run, each rerun and each run of the gates names, beside its commit, `tree`: one hash over the path, the mode and the content of every file of that commit but those that may change after a run, `docs/`, `site/`, the changelogs and the READMEs.

A commit that is neither the tagged one nor before it stands for it where the two hashes are the same, for the check, the next sweep's gates, a rerun and the other device's run alike. Where that content stands further back in the tagged commit's own line, what changed since is read from there, as it is for a commit before the tagged one.

The hash is taken from git, and from the file only where git does not have the commit, as on GitHub, where one that was replaced was never pushed.

One byte of a source, a test, a script, a workflow or the lockfile makes another hash, and so does a file more, a file less or one renamed: then the devices run again.

Evidence with no `tree`, of before this, stands for its own line of commits alone.

## What makes the devices run again

A device's sweep and soak are of a product, and stand on every later commit of the same one.

These files are not part of the product:

- `docs/`, `site/`, the changelogs and the READMEs, and `.github/`
- the unit tests in `packages/*/test/`
- what judges the evidence, `packages/appdyno/scripts/release-evidence*.mjs`
- each device test by itself

Every other file is, so a change of one starts the evidence again. That includes `scripts/`, the lockfile and the configs, `docs/examples/`, `docs/images/social.png`, `soak.test.ts`, `soak-mcp.test.ts` and what the device tests share.

### A device test that changed

A device test that changed, or was written, after the sweep is run alone by `--rerun <suite>` on each device that takes it, and the check refuses the run until it passed: a fix of one test is one test, and not a sweep.

It has one such run for each state of its file, as a failed suite has one rerun; one the busy host postponed measured nothing, and is not counted.

Where the suite failed before its file was changed, its run alone may skip no more cases than the run that failed did, as a change of one word would clear a case nothing ran again.

### The steps before the devices, on a new commit

The steps before the devices are held to every change but the docs', as `lint`, `typecheck` and `unit` read all of those files: `scripts/ci.sh --release-evidence` with no device runs them on the new commit, those of GitHub's left to it as in a sweep, and `node packages/appdyno/scripts/release-evidence.mjs regate` names that run in the evidence.

## What the check asks

Before anything is published, `node packages/appdyno/scripts/release-evidence.mjs check` needs this version's evidence:

- a sweep of a simulator and one of an Android emulator, with every suite each takes and none failed
- of a new minor version, from 1.7.0 on, a sweep of an iPhone and one of an Android phone, each with the suites of its list, none failed, and the phone left as it was found; a patch goes out without them
- a soak of the simulator and of the emulator, its own or an earlier one's, of 30 minutes or more held to 99 % or more
- a run of one MCP server on each, of 20 minutes or more held to the same 99 %, with a budget judged, none over and nothing left behind
- the steps before the devices, each passed: `install`, `format`, `lint`, `lint-native`, `typecheck`, `unit`, `agent`, `build`

With `APPDYNO_SOAK_MCP_MINUTES` at 0 the `soak` step passes and leaves no run of the server, which the check then lacks.

### A case that did not judge or did not run

A case that ran and could not judge what it measured, as on a busy Mac, says so by `notJudged` in `device-tests/helpers.ts`, and its suite is refused as one that failed; vitest counts it skipped, as it does a case its gate kept from running, which is not refused.

A suite that ran nothing is refused, postponed on a busy host too, but those no release device opens: `flutter` and `fold`, on a simulator `clipboard.simulator`, and on Android `mirror.window.android`.

### Whose steps count

The steps before the devices are the sweep's own, or those of the run it names. That run is refused if one of these holds:

- it is of a commit that is neither the tagged one nor an earlier one whose changes since are only in `docs/`, `site/`, the changelogs and the READMEs
- its tree had a change not committed
- it is over 7 days old

`lint`, `typecheck` and `unit` may be [GitHub's](#lint-types-and-unit-tests-once-on-github) instead.

### A rerun

A suite that failed, or a soak, passes where its one rerun passed later, and a suite's rerun passed as many tests as its sweep passed and failed, as a case it skipped there is no pass: both results are in the file and on the page, and a second rerun of a suite is refused.

A suite whose file changed since its sweep passes by its run alone, of the file as it is.

### How old, and of which commit

All of it is run within the 7 days before the check itself runs, by the clock and not by the commit's date: the tag is pushed within 7 days of the older of the two runs, and a release job run again later than that is refused until the devices are run again.

Each run and each rerun is held so, by its own commit: on the tagged commit, or on an earlier one of the same product, so the two sweeps may be of two such commits, as when the first one's evidence is committed before the second runs.

Of `docs/`, what a device suite reads counts as code: `docs/examples/` and `docs/images/social.png`.

The release attaches it as `release-evidence.md`.

## What a tag does

A tag publishes, and nothing else does. `.github/workflows/release.yml` runs on `v1.2.3`, in this order:

1. The gate, `ci.yml` with the simulator smoke and the Android smoke in it. A tag whose commit failed either publishes nothing.
2. The tag is held to the version in `packages/appdyno/package.json`, and the [checks](#what-the-checks-job-holds) to the release before it.
3. The agent and the package are built, the simulator runner by `scripts/build-runner.mjs`, with its sha256 named in the package, the [sample app](#the-sample-app) by `scripts/build-samples.mjs`, and the window's viewer and the text scanner by `scripts/build-helpers.mjs`.
4. The desktop extension is built and run, and the Mac app is built. Apple's scan of the package's programs is waited for.
5. The release notes are written, before anything that cannot be taken back.
6. The disk image and the desktop extension get a build provenance.
7. `npm publish --provenance --access public`.
8. The GitHub release is made, then the cask goes to the [Homebrew tap](#the-homebrew-tap) and the version to the [MCP registry](#the-mcp-registry).

A run again after a later step failed finds the version on npm, and goes on to the release.

The release holds the disk image, the desktop extension, the simulator runner's zip, the sample app for Android and for a simulator, the cask, the appcast, `SHA256SUMS` and the two smokes' summaries, `device-summary.md` and `device-summary-android.md`. The simulator's summary is of the smoke's last attempt.

The disk image is attached twice, the second time as `Appdyno-arm64.dmg`, so that `releases/latest/download/Appdyno-arm64.dmg` is always the newest one's.

Run by hand from the Actions tab, `release.yml` is a rehearsal: the gate, the Mac app, signed and notarized, and the desktop extension, kept with the run for 3 days to open, with nothing published and nothing attested.

### Main's run stands for the gate

A tag is put on a commit `main` has run already, so the `passed` job asks GitHub first, by `node packages/appdyno/scripts/hosted-run.mjs main`, for main's newest run of that very commit. Where it ended in success, with each job of `ci.yml` passed by its name and the two smokes' artifacts still kept, the gate is left out, and the release attaches that run's summaries.

Where there is none, where it still runs, failed, was cancelled or had a job left out, and where GitHub does not answer, the gate runs, which took 51 minutes for 1.6.1: so push the tag once `main` is green.

A run of a pull request, a fork, a trial branch or another commit is not taken, whatever it passed, and neither is an older pass where the newest run is red.

`publish` runs only where the gate passed, or was left out for a run that was found.

### The Homebrew tap

Once the release is public, the `tap` job puts its cask in the Homebrew tap, [fatihcimen/homebrew-appdyno](https://github.com/fatihcimen/homebrew-appdyno), which `brew install --cask fatihcimen/appdyno/appdyno` installs from.

It takes `appdyno.rb` and `SHA256SUMS` from the release, and `scripts/homebrew-tap.sh` refuses a cask whose sha256 is not the one `SHA256SUMS` names. It writes the cask as `Casks/appdyno.rb`, commits it as `appdyno <version>` by the author of the tag's commit, and pushes it by the tap's deploy key, which only this job is given, and only on a tag.

A tap that holds that cask already is left as it is, so the job alone can be run again when its push failed.

A rehearsal takes the cask from its own run, holds it to its `SHA256SUMS` the same way, and prints what a tag would write, with nothing pushed.

### The MCP registry

Beside the tap, the `registry` job lists the version in the official MCP registry, by `scripts/mcp-registry.sh`: it waits until npm serves the package, which took 8 minutes for 1.6.1, and publishes `server.json` as the repository itself, by the identity GitHub gives the run and no token.

A version the registry lists already is left as it is, so the job alone can be run again. A rehearsal prints what a tag would publish. It was done by hand before, and 1.6.1 was left out.

### What the checks job holds

Beside the gate, the `checks` job holds the tag's commit to the release before it, on a Linux runner with the repository's history.

`node packages/appdyno/scripts/catalog-diff.mjs` compares the table of every tool in [Tools](tools.md#every-tool) with the one at the newest release tag below this version.

A patch release that adds a tool, an input or a value an input takes publishes nothing, and neither does a release other than a major one that takes one away or makes an input required.

A rehearsal says what it found and goes on.

The release notes are the changelog's section under `## <version> - YYYY-MM-DD`, written by `node packages/appdyno/scripts/release-notes.mjs`, and both languages' changelogs need that heading with its date. A tag of a version whose heading has none publishes nothing, and a rehearsal says so and goes on.

## What a release depends on

- The repository is public. npm generates no provenance from a private repository, even for a public package, and `appdyno update` refuses a release with none.
- `repository` in `packages/appdyno/package.json` matches it, case included. npm checks this when it publishes, and `update` holds every release to that address, so a release built elsewhere is refused.
- npm takes the publish from `release.yml` as the package's [trusted publisher](#set-up-once), and by nothing else: the workflow holds no token. It needs npm 11.5.1 or newer, which the publish job checks of its Node 26's npm.
- The tap has a [deploy key](#set-up-once) that can write, whose private half is the repository's secret `HOMEBREW_TAP_DEPLOY_KEY`.

### Set up once

**The trusted publisher.** Whoever holds the package on npmjs.com opens the Settings page of `appdyno` and chooses GitHub Actions under Trusted Publisher, with the user `fatihcimen`, the repository `appdyno`, the workflow file `release.yml` and no environment. npm checks none of these when they are saved, so a wrong letter shows only at the next publish. Releases go out this way since 1.3.0. The package's publishing access can also be set to require two-factor authentication and disallow tokens.

**The tap's key pair.** Its public half is a deploy key of `fatihcimen/homebrew-appdyno` with write access, under that repository's Settings, Deploy keys. It can write to the tap and to nothing else, and `release.yml` gives the private half only to the step that checks the tap out on a tag.

## Verify a release's files

`SHA256SUMS` names every other file of a release with its SHA-256, and GitHub keeps a build provenance for the disk image and the desktop extension, which says the workflow run that built each. With the files of a release in one folder, as many of them as you took:

```sh
shasum -a 256 --ignore-missing -c SHA256SUMS
gh attestation verify appdyno-<version>.mcpb --repo fatihcimen/appdyno
```

## The package's programs

`node scripts/build-helpers.mjs`, after `pnpm build` and before anything packs the package, builds the window's viewer and the text scanner for Apple silicon and Intel, each in one file, into `packages/appdyno/agents/mac`, and starts the viewer once on each. `prebuilt.json` beside them names the sources each is of: a package whose sources are others compiles its own on first use, as a checkout does. They add about 2 MB to the package. In a release they are signed and sent to Apple, and `--accepted` waits for the scan before anything is published.

Before a tag, from a node whose folder has no pnpm, `node scripts/check-package.mjs` installs the tarball on an empty home, and holds that the programs it carries are of the sources beside them. It stays out of the workflow, as it refuses to run where a JDK is on its path.

## The sample app

`node scripts/build-samples.mjs`, after `pnpm build` and before anything packs the package, builds [the shop](../examples/shop/README.md) for a simulator and for Android, which `appdyno demo` installs. It puts both into `packages/appdyno/agents/samples`, beside `samples.json`, which names each one's sha256. They add about 0.2 MB to the package.

The npm package and the desktop extension carry both. The Mac app carries the one for Android, and `demo` there fetches the simulator's from the release: Apple's scan asks a Developer ID signature of each program in an app, and a simulator's has none.

`node scripts/build-mcpb.mjs` makes the desktop extension, `.app-build/appdyno-<version>.mcpb`: the package as `npm pack` makes it, `packages/appdyno/mcpb/manifest.json` with the tools the packed server lists, and the Mac app's icon at 512 px, packed by `mcpb pack`, which validates the manifest. `node scripts/check-mcpb.mjs` unpacks it and runs its server over stdio by the manifest's own command, on an empty home, with the install form left empty and filled in, and holds what `tools/list` answers to the manifest's tools. The file is not signed: its build provenance says where it was built.

`scripts/check-update.mjs` runs `update` and its verification for real, on public packages in a temporary folder, with no change to this machine: a release with provenance, one without, one whose dependency alone has it, a tampered registry, and a failed install under npm and under pnpm. It needs the network and npm 11.12 or newer.

### The Mac app

`scripts/build-app.mjs` makes `Appdyno.app`, its disk image and a cask in `.app-build`, and prints what each part weighs. With no secrets it signs ad hoc, by `scripts/signing.mjs`, as `build-helpers.mjs` does. These turn on the rest, as secrets of the repository of the same name:

| secret                                                                      | what it does                                                                              |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `APPDYNO_CERTIFICATE`, `APPDYNO_CERTIFICATE_PASSWORD`                       | a Developer ID Application certificate, a base64 `.p12`, for the release's keychain       |
| `APPDYNO_SIGN_IDENTITY`                                                     | that identity's name, the only one `build-app.mjs` takes: signs with the hardened runtime |
| `APPDYNO_NOTARY_APPLE_ID`, `APPDYNO_NOTARY_PASSWORD`, `APPDYNO_NOTARY_TEAM` | notarize and staple the app and its disk image, so that a double click opens them         |
| `APPDYNO_UPDATE_KEY`                                                        | an Ed25519 private key, PEM: signs the appcast, and its public half goes in the app       |

`release.yml` runs it with `--release`, which refuses a build that is not signed and notarized: a disk image on a release opens with a double click. To notarize from a Mac, `xcrun notarytool store-credentials` keeps the password in the keychain and off the process list, and `APPDYNO_NOTARY_PROFILE` names what it stored.

#### The disk image's window

A double click on the disk image opens a window of its own: its background, drawn by `scripts/dmg-art.mjs`, the app and Applications where it puts them, and the app's icon on the volume.

Finder leaves `.app` off the app's name by itself; one set to show all filename extensions shows it, and no image overrides that. dmgbuild writes it, in the image's `.DS_Store`, with no Finder and no AppleScript, so a runner with no one at it builds the same.

`uvx` runs it from its wheel and those of the two packages it needs, each held to the digest PyPI publishes, and `build-dmg.mjs` checks what the image holds before it is signed. uv is in `.mise.toml`, and `release.yml` gets the same version by `setup-uv`, held to its digest.

#### The hardened runtime

Every binary is signed with it, and one holds an entitlement: Node has `com.apple.security.cs.allow-jit`, because V8 writes the code it runs. Nothing else needs one.

A build signed with the Developer ID and not notarized was run on macOS 27, on a simulator: Node's JIT, WebAssembly and a worker; the viewer loading CoreSimulator by path, which library validation allows because Apple signed it; `TextScan`; the server driving Settings over MCP with its helpers; and `adb` as a child.

Loading a library signed by anyone else would need `disable-library-validation`.

#### The update key

`openssl genpkey -algorithm ed25519` makes an update key. Keep it: an app can only ever verify releases signed by the key it was built with, so losing it means people reinstall by hand. An identity is only ever taken from these variables, never found on the machine.

#### Meeting the app as a stranger does

`scripts/check-app.mjs` meets the app as a stranger does: a clean home and a PATH with no Node and no developer tools, where each would-be tool is a decoy that tells if it was reached. It downloads adb, opens the hub, updates from a real disk image, refuses a tampered one, and moves the app. `--android <serial>` adds a window on that device, with frames recorded, and `--iphone <udid>` the same on an iPhone. `--keep` leaves the temporary folder it made, its clean home and what it installed there, and prints where. It needs the network, and windows stay behind.
