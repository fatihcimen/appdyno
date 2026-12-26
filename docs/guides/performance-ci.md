# A performance gate in CI: fail a pull request that makes the app slower

[Türkçe](performance-ci.tr.md)

Copy one GitHub Actions job that measures a flow on the base and on the change, and fails when a step got slower.

Before you start, you need a flow that passes on your Mac: see [Flows](flows.md).

## Set it up

1. Copy [`perf-gate.yml`](../examples/perf-gate.yml) to `.github/workflows/perf-gate.yml`.
2. Set the values under its `env`: the app, the flow, the simulator and how the app builds.
3. Open a pull request.

If your flow opens a link, a new simulator asks once whether the link may open the app, and the flow stops there. Answer it before the first measured run, or reach the screen by its buttons.

## What the job does

It measures both builds in one job, because a baseline from another machine does not compare.

1. It builds the base, measures the flow until the baseline holds three runs, and keeps a [reference](../reference/perf.md#why-it-got-worse).
2. It builds the pull request and measures the flow.
3. `appdyno perf why` judges, and looks for the cause of a regression.
4. `appdyno perf comment` writes the answer to a file, and the job posts it on the pull request with the repository's own token.
5. The job fails with exit code 1 on a regression, and with 3 when it could not decide. The comment says which.

A pull request from a fork gets a token that cannot comment. The comment is then in the job's artifacts.

appdyno itself has no service and no token, and posts nothing.

## What to expect of a runner

- The numbers are relative to that runner. They show a change between two builds, and say nothing of a phone.
- A hosted Mac runner is a virtual machine, and appdyno does not read its load. The numbers say `host-load-unread`, and the gate judges the noise from the samples.
- On a Mac of your own, a change seen under load is `noisy` and exits 3: run the job again. The job waits for the load to fall before it measures, as a new simulator is busy for about 3 minutes.
- For Android, use a Linux runner with an x86-64 emulator. GitHub's arm64 Mac runners cannot run one. See [An Android emulator on GitHub's Linux runner](../reference/ci.md#an-android-emulator-on-githubs-linux-runner).

## What has run

The job has run on GitHub's `macos-latest`, with Xcode 26.6 and an iPhone 17 simulator on iOS 26.5. A pull request that changed no code passed, and one that slowed a step failed, naming the step.

Since then the last steps changed: they keep the gate's exit code and check that the flow passed. Those ran on a Mac, and the two steps that read the code have not run yet. If the job fails on yours, please report it.

## Other ways

- For a pipeline that knows only pass and fail, `--inconclusive fail` turns 3 into 1, and `--inconclusive pass` into 0.
- For a release, `--min-samples 5` asks a pass for enough samples on a quiet machine.
