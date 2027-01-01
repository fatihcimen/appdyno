<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo.dark.svg">
    <img src="docs/images/logo.svg" width="320" alt="appdyno">
  </picture>
</h1>

<p align="center">
  <b>Let an AI agent drive, test and measure your iOS and Android app.</b><br>
  Reproduce a mobile bug, find its cause with measurements, and turn the same flow into a test that runs again.<br>
  An open-source MCP server, command line, TypeScript library and Mac app, on simulators, emulators and real phones.
</p>

<div align="center">

**English** · [Türkçe](README.tr.md)

[![npm](https://img.shields.io/npm/v/appdyno)](https://www.npmjs.com/package/appdyno)
[![CI](https://github.com/fatihcimen/appdyno/actions/workflows/ci.yml/badge.svg)](https://github.com/fatihcimen/appdyno/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![fatihcimen/appdyno MCP server](https://glama.ai/mcp/servers/fatihcimen/appdyno/badges/score.svg)](https://glama.ai/mcp/servers/fatihcimen/appdyno)

</div>

```sh
npx -y appdyno install     # adds appdyno to the MCP clients on this Mac, asking which
```

Documentation: **[appdyno.dev](https://appdyno.dev/)**. Start with the [quick start](https://appdyno.dev/docs/quick-start/), or take the [Mac app](https://appdyno.dev/docs/guides/mac-app/), which needs no terminal.

![A real run: an MCP client goes through the checkout of the shop example on an iPhone simulator in the appdyno hub, three bags of coffee beans into the cart and on to Place order, which takes the app down. Each step stands on the hub's timeline as it is made. A strip under the hub, drawn from the calls, lists each with the time it took, and the answer says the app died, with its last log line: Fatal error: Index out of range](docs/images/checkout.webp)

<p align="center"><sub>A real run: an MCP client makes the calls while the hub shows the phone. The strip is drawn from those calls, each with the time it took.</sub></p>

appdyno is an open-source tool for testing mobile apps with an AI agent. The agent reads the screen as elements, taps, types and swipes, and each answer shows the screen that came of it. It runs on your Mac, with no cloud of its own and no telemetry.

## Quick start

You need a Mac with Node 22 or newer, and Xcode for iOS or `adb` for Android. Android also runs [from Linux](https://appdyno.dev/docs/guides/linux/).

1. Run the command above, and restart your client. The command also has the client run appdyno's tools without asking you before each one, where it has a setting for that; `--ask-each-tool` leaves its prompt on.
2. Start a simulator or an emulator, or connect a phone.
3. Ask your agent:

   > Open my app, go through checkout, and tell me what breaks.

No app at hand? `npx -y appdyno demo` puts a small shop with a bug left in on your simulator or emulator, and prints what to ask.

When a tap takes the app down, the answer to that tap says so. This one is from the [shop example](https://appdyno.dev/docs/examples/shop/):

```text
APP_NOT_RUNNING: tapped @7rwa "Place order"; the app died: EXC_BREAKPOINT SIGTRAP Trace/BPT trap: 5 (/Users/you/Library/Logs/DiagnosticReports/Shop-2027-01-01-221640.ips)
its last log lines:
2027-01-01 22:16:38.316 Df Shop[76753:66ee185] (libswiftCore.dylib) Swift/ContiguousArrayBuffer.swift:695: Fatal error: Index out of range
hint: launch_app starts it again; why it died is above, with its last log lines, and read_logs with source crashes has the whole report
```

Something in the way? `npx -y appdyno doctor` says what this Mac is missing, and [Troubleshooting](https://appdyno.dev/docs/guides/troubleshooting/) goes by the error on your screen.

## What you can do with it

| you want to                                         | read                                                                                                               |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| find out why the app crashed, froze or went wrong   | [Debugging a failure](https://appdyno.dev/docs/guides/debugging/)                                                  |
| stop the app at a line and read its variables       | [The debugger](https://appdyno.dev/docs/reference/debugger/)                                                       |
| catch a failed request, compare two, mock an answer | [Network debugging](https://appdyno.dev/docs/guides/network/)                                                      |
| see what the app does when its server fails         | [Breaking the network on purpose](https://appdyno.dev/docs/guides/network-faults/)                                 |
| replay what the agent did as a test                 | [Flows](https://appdyno.dev/docs/guides/flows/)                                                                    |
| run those tests on every pull request               | [Tests in GitHub Actions](https://appdyno.dev/docs/guides/flows-ci/)                                               |
| know whether the app got slower                     | [Measuring performance](https://appdyno.dev/docs/guides/performance/)                                              |
| check accessibility against WCAG                    | [Accessibility in CI](https://appdyno.dev/docs/guides/accessibility-baseline/)                                     |
| test a React Native or a Flutter app                | [React Native](https://appdyno.dev/docs/guides/react-native/), [Flutter](https://appdyno.dev/docs/guides/flutter/) |

It also sends push notifications, opens deep links, and sets dark mode, text size, language or a slow network, putting each back afterwards.

All 29 tools are in the [tools reference](https://appdyno.dev/docs/reference/tools/). Each is also a [command](https://appdyno.dev/docs/reference/cli/) and a call in the [TypeScript library](https://appdyno.dev/docs/reference/library/).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/one-call.dark.svg">
  <img src="docs/images/one-call.svg" alt="An AI agent asks to tap Dark. appdyno finds the element on a fresh read and taps it on the device, waits until the screen is still for 200 ms, at most 3 s, and answers with the settled screen and what changed">
</picture>

<img src="docs/images/hub.webp" width="100%" alt="The hub in its dark look: the shop example's checkout on an iPhone 17 Pro simulator, as its screen was when an AI client tapped Place order. A strip under it names the client and that step, and the timeline has the client's steps, the crash, CPU and memory one under the other. Events, on the right, begins with Shop crashed, Fatal error: Index out of range">

`appdyno hub` opens every device in one window. What you and your agent do stands on a timeline under the device: click a mark, and the screen goes back to that moment. You can take the device from the agent at any time: [The window and the hub](https://appdyno.dev/docs/reference/mirror/).

## On each device

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/devices.dark.svg">
  <img src="docs/images/devices.svg" alt="What works on each device: an iOS simulator, an iPhone, an Android emulator and an Android phone, row by row, from reading the screen to biometrics and the network">
</picture>

| device                                                                | what it needs                                                                                        |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [iOS simulator](https://appdyno.dev/docs/guides/ios-simulator/)       | Xcode. No account and no signing                                                                     |
| [iPhone](https://appdyno.dev/docs/guides/iphone/)                     | Xcode and Developer Mode. To measure, and on iOS 26 and earlier, also a development signing identity |
| [Android emulator](https://appdyno.dev/docs/guides/android-emulator/) | `adb`                                                                                                |
| [Android phone](https://appdyno.dev/docs/guides/android-phone/)       | `adb` and USB debugging. Wi-Fi once paired                                                           |
| [A phone in the cloud](https://appdyno.dev/docs/guides/cloud-phones/) | an account at BrowserStack or TestMu. To read, touch and run flows: no measuring and no network      |

An iPhone's live picture is experimental: it rests on undocumented Apple services that may change.

## MCP clients

Works with any MCP client that starts a local server. How each one stands:

|                               | clients                                                                      | what was done                                                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tested**                    | Claude Code, Gemini CLI, opencode, Codex, Cursor, VS Code                    | connected to appdyno 1.8.0 on 2027-01-01, no model called: Claude Code 2.1.358, Gemini CLI 0.74.1, opencode 1.19.6, Codex CLI 0.180.0, Cursor CLI 2026.12.29-c9d2c23, VS Code 1.139.1 |
| **Set up, not yet connected** | Cline, GitHub Copilot                                                        | Cline CLI 3.0.77 and GitHub Copilot CLI 1.0.129 read their files and listed appdyno; they connect only after a sign-in                                                                |
| **Should work**               | Claude Desktop, ChatGPT, Devin Desktop (formerly Windsurf), Antigravity, Zed | not tried: each needs an account, a licence or a window                                                                                                                               |

[Connecting a client](https://appdyno.dev/docs/guides/clients/) has the steps for each, and what was run.

## Install

| you want                   | do this                                                                                                                                              |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| appdyno in your MCP client | `npx -y appdyno install`                                                                                                                             |
| the `appdyno` command      | `npm install -g appdyno`                                                                                                                             |
| the Mac app                | `brew install --cask fatihcimen/appdyno/appdyno`, or the disk image from the [latest release](https://github.com/fatihcimen/appdyno/releases/latest) |
| the TypeScript library     | `npm install appdyno`                                                                                                                                |

[Updating](https://appdyno.dev/docs/guides/updating/) says how each stays current, and the [changelog](CHANGELOG.md) what is new.

## On real apps

Wikipedia's app on an Android emulator: the agent searches, opens an article, follows a link and measures it. Each call shows the time it took. The article and its picture are Wikipedia's, under their own licenses.

![A real run: an MCP client drives Wikipedia's app on an Android emulator in the appdyno hub, searching for Istanbul, opening the article, tapping the Constantinople link, reading its article and measuring the app, while the timeline under the device shows each step, the log's warnings, CPU and memory](docs/images/wikipedia.webp)

Seven builds of five open-source apps, debug builds on an Android emulator (API 34) and an iOS simulator (iOS 27.2), on an M5 Pro, on 2026-11-13:

| app                | built with                                        | cold start | memory | scroll                               |
| ------------------ | ------------------------------------------------- | ---------- | ------ | ------------------------------------ |
| Wikipedia, Android | Kotlin, views, articles in a web view             | 2,098 ms   | 197 MB | 4.4% janky, p95 30 ms                |
| Now in Android     | Kotlin, Jetpack Compose                           | 1,912 ms   | 179 MB | 3.3% janky, p95 32 ms                |
| AntennaPod         | Java, views                                       | 1,451 ms   | 107 MB | 1% janky, p95 31 ms                  |
| Wonderous, Android | Flutter                                           | 1,345 ms   | 188 MB | its own surface: 60 fps, p95 16.7 ms |
| Wikipedia, iOS     | Swift, Objective-C, UIKit, articles in a web view | 3,191 ms   | 230 MB | 6.4% janky, p95 32 ms                |
| NetNewsWire        | Swift, UIKit                                      | 2,492 ms   | 57 MB  | 2.1% janky, p95 16.7 ms              |
| Wonderous, iOS     | Flutter                                           | 3,519 ms   | 298 MB | 2.1% janky, p95 16.7 ms              |

These numbers are that Mac's. They compare one run with the next, and do not say how fast a phone is. [How they were read](https://appdyno.dev/docs/reference/perf-evidence/#real-apps).

## Speed

Medians of 5 runs through MCP, on 1.6.0, on an M1 Pro, on 2026-12-19. The iPhone is a 13 Pro Max, the Android phone a Xiaomi 25078RA3EY with Android 16:

| call              | iOS simulator | Android emulator | iPhone   | Android phone |
| ----------------- | ------------- | ---------------- | -------- | ------------- |
| read the screen   | 26 ms         | 20 ms            | 205 ms   | 79 ms         |
| tap by coordinate | 1,026 ms      | 501 ms           | 1,067 ms | 856 ms        |
| tap by selector   | 1,043 ms      | 680 ms           | 1,215 ms | 883 ms        |
| type into a field | 1,513 ms      | 709 ms           | 2,358 ms | 1,196 ms      |
| screenshot        | 136 ms        | 38 ms            | 198 ms   | 315 ms        |

A tap waits until the screen has been still for 200 ms, so most of its time is the app's own. [Every call](https://appdyno.dev/docs/reference/perf/#speed), and where its time goes.

## Security

Local only: no network listener by default, and no telemetry. appdyno does what your agent asks without stopping to ask you, and leaves erasing, restarting and calling on a real phone to you. You choose which devices, apps and links it may touch, and `--ask` has it ask you first. Use a test device and test accounts. [SECURITY.md](SECURITY.md) has the limits.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

MIT. See [LICENSE](LICENSE).
