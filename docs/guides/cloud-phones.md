# Real phones in the cloud: BrowserStack and TestMu

[Türkçe](cloud-phones.tr.md)

Run your recorded flows, or let your agent work, on the real Android phones and iPhones of BrowserStack and TestMu.

You need an account at BrowserStack App Automate or at TestMu AI, which was LambdaTest until January 2026, with app automation in its plan. It works from a Mac and from Linux, for Android and for iOS. Every minute of a session is billed or counted by the service, so read [what it costs](#what-it-costs-and-what-ends-it) first.

## Set the keys

Give appdyno your user name and access key in the environment, by the names each service uses:

| service      | variables                                          | where to find them                                                        |
| ------------ | -------------------------------------------------- | ------------------------------------------------------------------------- |
| BrowserStack | `BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY` | [your account's settings](https://www.browserstack.com/accounts/settings) |
| TestMu       | `LT_USERNAME`, `LT_ACCESS_KEY`                     | [your account's security page](https://accounts.lambdatest.com/security)  |

They are read from there alone. appdyno writes them to no file, and shows `•••` in their place in an answer, a log or a report.

## Find a phone

```sh
appdyno devices --cloud "pixel 16"
```

```text
browserstack:Google Pixel 9-16.0 (android)
testmu:Pixel 9-16 (android)
```

Each of the words has to be in the service, the model, the version or the platform. `--device` takes a name as it is listed: the service, the model and the system's version, in quotes as it has spaces. Listing costs nothing.

## Run the flows there

```sh
appdyno test flows/ --device 'browserstack:Google Pixel 9-16.0' --device 'testmu:iPhone 17-26' \
  --install app-debug.apk --install App.ipa --artifacts report
```

`--install` puts the build on each phone before its files, one build for each platform. A phone there is wiped before you get it and has no app of yours, so a run without `--install` fails and starts nothing.

- For Android give one APK that holds every split, as `gradlew assembleDebug` makes it. For iOS give a signed `.ipa` for a device: a `.app` is for a simulator.
- The build is sent to that company, and the run says so before it goes. The same file is sent once: next time the upload there is used again.
- The report, `junit.xml`, `pr.md` and the exit code are those of [any run](flows-ci.md#the-command-a-job-runs). Beside each phone is the link to its session's own page, with the video and the logs. TestMu documents no address for one session, so there the link leads to the list of them.
- With `--parallel` the files run on the phones at the same time, each in a session of its own: [Running in lanes](../reference/flow-runs.md#running-in-lanes). If your plan has no room for one more, it is refused at once.

## In GitHub Actions

Save the two keys as [secrets of the repository](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets), then copy this workflow with your own build step, APK and phones:

```yaml
name: cloud-flows
on: [pull_request]
permissions:
  contents: read
jobs:
  flows:
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version: 22
      - run: ./gradlew assembleDebug
      - run: >-
          npx -y appdyno test flows/
          --device 'browserstack:Google Pixel 9-16.0'
          --device 'browserstack:Samsung Galaxy S25 Ultra-15.0'
          --install app/build/outputs/apk/debug/app-debug.apk
          --artifacts report
        env:
          BROWSERSTACK_USERNAME: ${{ secrets.BROWSERSTACK_USERNAME }}
          BROWSERSTACK_ACCESS_KEY: ${{ secrets.BROWSERSTACK_ACCESS_KEY }}
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        if: ${{ !cancelled() }}
        with:
          name: flows
          path: report
```

A pull request from a fork gets no secrets, so there the run fails before it reaches a phone. An `.ipa` can be tested from this Linux runner too, but only a Mac can build one.

## With your agent

An agent takes such a phone only if you allow it where you add the server:

```sh
npx -y appdyno mcp --allow-cloud
```

The server needs the keys in its environment too. Then ask for the phone by its name. `list_devices` with `cloud` finds it, `use_device` selects it, and `manage_app` `install` with your build starts the session. From there the agent reads, taps, types and takes pictures with the tools it has. `--locked` refuses `--allow-cloud`.

## What it costs, and what ends it

Choosing a phone is free. **A session begins when the build is installed**, and its answer says that it is billed. It ends:

- when `appdyno test` is done with that phone's files, also after a failure or Ctrl-C;
- when the agent calls `manage_simulator` `shutdown` with that phone, or its server ends;
- after 4 minutes without a call;
- by the service itself, 5 minutes after the last call, if appdyno was killed or lost its connection.

A session that ended is never started again by itself: the next call is refused with `DEVICE_GONE`, and installing the build starts a new one. A single command such as `appdyno tap-screen` takes no such phone, as its session would end with it.

## What does not work there

These services let a program touch the screen, read it and take pictures. They give no way to the device itself, so the rest is refused with `UNSUPPORTED`, never made up:

| not there                                               | instead                                                                   |
| ------------------------------------------------------- | ------------------------------------------------------------------------- |
| capturing, mocking or breaking the network              | a simulator, an emulator or a phone joined to your machine                |
| measuring performance, `--measure` included             | the same                                                                  |
| device settings but the location and turning the screen | the same                                                                  |
| pushes, calls, Face ID and fingerprints                 | the same                                                                  |
| the app's files, its views and its log                  | the log is on the session's page                                          |
| the live window, and a video of appdyno's own           | the video is on the session's page                                        |
| `fresh clear` and permissions given ahead on an iPhone  | each install begins on a clean phone; answer the app's own prompt         |
| a server on your machine or in a private network        | a test server the internet can reach: appdyno opens none of their tunnels |

Both services sign an iOS build again with a certificate of theirs, so a feature that needs your own, such as push, may not work there.

## What they keep

The build you send stays at the service: 30 days at BrowserStack, and at TestMu until it has not been used for 30 days. The video shows all that was on the screen. appdyno asks both to mask what it types in the session's text log. That covers neither the video nor, [by BrowserStack's own word](https://www.browserstack.com/docs/app-automate/appium/hide-sensitive-data), its Appium log. TestMu's Appium log [records every command](https://www.testmuai.com/support/docs/debugging-logs/), and its documentation does not say that the mask covers it. So take what is typed there as readable on the session's page: sign in with a test account, and send only a build you may share with them.

## What was tried

The driver was written after both services' documentation of December 2026, tested against a copy of the answers printed there, and its session tried on Appium 3.9.0, the version it asks both for. It has not yet run on a real account. If something is refused there, [tell us](https://github.com/fatihcimen/appdyno/issues) with the message: it holds no key.

## Next

- [Flows](flows.md): record one on a simulator or an emulator first, where a minute costs nothing.
- [Mobile regression tests in GitHub Actions](flows-ci.md): the same run on an emulator of the runner.
- [Troubleshooting](troubleshooting.md): find the way out of an error message.
