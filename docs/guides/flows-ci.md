# Mobile regression tests in GitHub Actions: record, replay, report

[Türkçe](flows-ci.tr.md)

Run the flows your agent recorded on every pull request, on an Android emulator or an iOS simulator, and read what failed in one report.

You need a flow that passes on your own machine first: [Flows](flows.md) says how to record one. Keep it in the app's repository, for example in `flows/`.

## The command a job runs

```sh
npx -y appdyno test flows/ --device emulator-5554 --artifacts report
```

It runs each file in turn, goes on after a failure, and leaves one report in `report/`:

| file          | what it is for                                                             |
| ------------- | -------------------------------------------------------------------------- |
| `verdict.txt` | the verdict, what failed, and the command that runs each failed file alone |
| `index.html`  | the whole run on one page, with pictures                                   |
| `junit.xml`   | your CI's own test view                                                    |
| `pr.md`       | a text to post on the pull request                                         |

The job's result is the exit code:

| exit | meaning                                                                     |
| ---- | --------------------------------------------------------------------------- |
| 0    | every file passed                                                           |
| 1    | a file failed, or there was nothing to run                                  |
| 2    | the command or its files could not be read                                  |
| 3    | with `--measure`: nothing failed, and the performance gate could not decide |

In a GitHub Actions job each failed step is also printed as an annotation, at its line of the flow file.

## Android

Android emulators run on GitHub's Linux runner on x86-64. Copy this workflow, and put in your build step, your APK's path and your flows' folder:

```yaml
name: android-flows
on: [pull_request]
permissions:
  contents: read
jobs:
  flows:
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    env:
      IMAGE: system-images;android-34;default;x86_64
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version: 22
      # KVM for the emulator, and PulseAudio's library, which its QEMU will not start without
      - run: |
          echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules
          sudo udevadm control --reload-rules
          sudo udevadm trigger --name-match=kvm
          sudo apt-get update -qq && sudo apt-get install -y -qq libpulse0
      # one AVD folder for avdmanager and the emulator, which look in different places by default
      - run: |
          for d in cmdline-tools/latest/bin platform-tools emulator; do echo "$ANDROID_HOME/$d" >>"$GITHUB_PATH"; done
          echo "ANDROID_AVD_HOME=$RUNNER_TEMP/avd" >>"$GITHUB_ENV"
          mkdir -p "$RUNNER_TEMP/avd"
      - run: |
          yes | sdkmanager --install emulator "$IMAGE" >/dev/null
          echo no | avdmanager create avd --name ci --package "$IMAGE" --device pixel_6
          nohup emulator -avd ci -port 5554 -no-window -no-audio -no-boot-anim -no-snapshot \
            -gpu swiftshader_indirect >"$RUNNER_TEMP/emulator.log" 2>&1 &
          until [ "$(timeout 10 adb -s emulator-5554 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do
            sleep 5
          done
      - run: adb -s emulator-5554 install -r -g app/build/outputs/apk/debug/app-debug.apk
      - run: npx -y appdyno test flows/ --device emulator-5554 --artifacts report
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        if: ${{ !cancelled() }}
        with:
          name: flows
          path: report
```

- These are the steps this repository's own Android job takes, with your app in place of its own. It was tried on Ubuntu 24.04 and 26.04 with an API 34 emulator, and on no other runner.
- `macos-latest` is arm64 and cannot run an Android emulator.
- The image has none of Google's apps. If a flow needs one, use `google_apis` in place of `default`: its search app has crashed in the background on a runner.
- If the emulator does not start, `appdyno doctor --serial emulator-5554` says what the machine lacks.
- Each action is pinned by its commit, so that a moved tag cannot change what runs.

## iOS

iOS simulators need a macOS runner. [`perf-gate.yml`](../examples/perf-gate.yml) is a whole job: it makes a simulator, builds the pull request's base and head, runs the flow on both and fails when a step got slower.

It ran on `macos-latest` with Xcode 26.6 and an iPhone 17 simulator on iOS 26.5. An unchanged pull request passed and a slower one failed. The two steps that read the gate's exit code were added later and have not run on a runner yet.

To run on real phones, from the Linux runner too, read [Real phones in the cloud](cloud-phones.md#in-github-actions).

## Keep the report

Upload the folder whether the run passed or not:

```yaml
- uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
  if: ${{ !cancelled() }}
  with:
    name: flows
    path: report
```

appdyno posts and uploads nothing itself. Post `report/pr.md` with a step of your own. A pull request from a fork gets a token that cannot comment, so there the text is only in the artifact.

For GitHub's code scanning, add `--sarif appdyno.sarif` and [upload that file](../reference/flow-runs.md#code-scanning).

## Make it steady

| problem                                  | answer                                                                                                                                             |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| a test depends on what the last one left | `fresh stop` or `fresh clear` in the flow: [Setup and teardown](../reference/flow-files.md#setup-and-teardown)                                     |
| a server that is not there in CI         | `--record-network` once, then `--replay-network` in the job: [recorded network](../reference/flow-network.md#a-runs-network-recorded-and-replayed) |
| a screen that must survive a bad network | `--scenarios offline,slow` runs each file once in each: [Scenarios](../reference/flow-network.md#scenarios)                                        |
| a failure now and then                   | `--retries 1` marks it flaky, and `--fail-on-flaky` fails on it: [Retries](../reference/flow-runs.md#retries)                                      |
| a failure you cannot explain             | `--video on-failure` keeps a video of it                                                                                                           |

## Make it faster

Split the files over several jobs, then merge their folders into one verdict:

```sh
appdyno test flows/ --shard 2/4 --artifacts part-2             # in each of the four jobs, with its own number
appdyno test merge part-1 part-2 part-3 part-4 --out report    # in a last job, with the four folders downloaded
```

The last job fails when a part failed or is missing. It leaves `report/timings.json`: give it to the next run's jobs with `--timings timings.json`, and the parts take about as long as each other. [Splitting a run](../reference/flow-runs.md#splitting-a-run-across-ci-jobs) has the rules.

On a machine with several devices, `--parallel` runs the files at the same time: [Running in lanes](../reference/flow-runs.md#running-in-lanes).

## Next

- [Measuring performance](performance.md): fail a pull request that made the app slower.
- [An accessibility baseline](accessibility-baseline.md): fail one that added an accessibility problem.
- [Breaking an app's network on purpose](network-faults.md): run each flow with a failed request.
