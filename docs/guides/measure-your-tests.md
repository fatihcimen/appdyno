# Measure the UI tests you already have: Espresso, XCUITest and others

[Türkçe](measure-your-tests.tr.md)

Run your tests as you always do, and get each test's frames, CPU, memory, log and crashes on one page.

appdyno puts nothing on the device and nothing into the app, so your tests have the device to themselves. It works on Android and on an iOS simulator. An iPhone is refused.

## Wrap your command

Put `appdyno measure` before it, with `--` between:

```sh
appdyno measure --app A --device emulator-5554 -- adb shell am instrument -r -w com.example.test/androidx.test.runner.AndroidJUnitRunner
appdyno measure --app A --device <udid> -- xcodebuild test -scheme App -destination id=<udid>
```

Your command's output passes through, and its exit code is kept. The last line is appdyno's:

```text
tests exit 0; 14 spans; app active 2m10s of 9m02s (24 %); 0 crashes; slowest: checkout.pay 4.1 s active
```

The page, `measure.json` and `verdict.txt` are in `appdyno-measure/<time>/`, or in `--dir`. The command gets the device, the app and that folder as `APPDYNO_DEVICE`, `APPDYNO_APP` and `APPDYNO_MEASURE_DIR`.

## Give the page your test names

A span is a named part of the run. Each test case is one, where the runner prints its cases: `xcodebuild test` and `adb shell am instrument -r` do. `./gradlew connectedAndroidTest` prints none, so the whole run is one span.

To mark a part yourself, write two lines to the app's log or to your command's output:

```text
APPDYNO_MARK checkout.pay begin
APPDYNO_MARK checkout.pay end
```

In the app, use `Log.i`, `os_log` or `NSLog`. A name is lowercase words joined by dots.

## Read the numbers

- `active_ms` is the time the app drew frames or used the CPU. The rest is `waiting_ms`, most often the runner waiting. An app that polls in the background reads as active.
- `response_ms` is from an input to the last frame it caused. Only Android has it.
- On a simulator the frames are changes of the screen, whoever drew them.
- Each crash is put in the span it came in, with the 50 log lines before it.

[The reference](../reference/perf.md#another-runners-tests) says where each number is read.

## Fail when a test got slower

`--scenario checkout` keeps each span's numbers, and `--gate` judges them against a baseline or a budget:

```sh
appdyno measure --app A --device <udid> --scenario checkout --gate -- xcodebuild test -scheme App -destination id=<udid>
```

One run of a suite gives one sample of each span. A budget can judge that at once. A baseline needs 3 runs and five samples on each side: `appdyno perf compare --last 5` judges five runs together.

When your tests pass, a regression exits 1 and an undecided gate exits 3. When they fail, their own exit code stands, and nothing is kept.

## Tests you start elsewhere

To run them from Xcode or Android Studio, watch until Ctrl-C:

```sh
appdyno measure --app A --until-stopped
```

In the Mac app that is Tests › Did the App Get Slower? › Other measurements › Measure While I Test. Your agent calls `record_session` with `kind: measure`, `start` before the tests and `stop` after. Test names are not seen this way, so mark the parts in the app's log.
