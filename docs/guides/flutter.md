# Testing a Flutter app: semantics, widgets and flows

[Türkçe](flutter.tr.md)

Drive a Flutter app on iOS and Android with no change to it, see which widget and source line drew an element, and keep what you did as a test.

Any build can be read, tapped and tested: a Flutter app's semantics are in the platform's accessibility tree. A debug build also gives its widgets.

## Find elements

Words work at once: `appdyno tap-screen --selector '{"text":"Send"}'`. For a steady id, name the widget in the semantics:

```dart
Semantics(identifier: 'pay', child: ElevatedButton(onPressed: pay, child: Text('Pay')))
```

```sh
appdyno tap-screen --selector '{"id":"pay"}'
```

A `Key` never reaches the device, so `Key('pay')` finds nothing.

An element your app draws with no semantics, as a `CustomPaint`, is not in the list. Wrap it in `Semantics(label: …)`, which a screen reader needs too.

## From an element to its source line

On a debug build, `views` adds the app's own widgets, each with its file and line, and the ref of the element that shows its words:

```sh
appdyno read-screen --views
```

```text
Flutter widgets the app made, as built, a covered page's too (type file:line, :line in the file before it, "text" @ref of the element that shows it):
FixtureApp main.dart:13 > MaterialApp :20 > HomePage :20 > Scaffold :57
 Column main.dart:59
  Wrap main.dart:68
   ElevatedButton main.dart:71 > Text :73 "Send" @xzbf
```

It reads the app's Dart VM service, with no Flutter tool running. Build with `flutter run`, or `flutter build apk --debug`: `flutter build ios --debug` leaves the file and line out, and the answer says so.

## See its requests

On a debug or profile build, `via: dart` lists the requests of `dart:io` with no proxy and no restart. Ask your agent, or call `capture_network`:

```json
{ "action": "start", "via": "dart", "app": "com.example.app", "bodies": true }
```

This way takes no mocks and no throttle. [Network debugging](network.md) has the other ways.

## Keep it as a test

```text
app com.example.app
launch
tap id=pay
assert text="Thank you" timeoutMs=10000
```

[Flows](flows.md) has every step, and [Mobile tests in GitHub Actions](flows-ci.md) runs them on a pull request.

## Measure it

Launch time, memory and CPU are read as for any app. On Android a Flutter app may draw on a surface of its own, outside the frames the system counts: ask for that surface with `also: surface`. See [Measuring performance](performance.md).

## Limits

- Widgets need a debug build. A release build has no VM service, and a profile build has no widget inspector.
- With pages stacked, the widgets of the page on top are kept, and the answer says how many it left out.
- A request made in another isolate, as `compute` does, is not listed. `cupertino_http` and `cronet_http` were not tried.
- Widgets were read in appdyno's own fixture, built with Flutter 3.50.1, and in Wonderous, an open-source app, on an Android emulator and an iOS simulator.
