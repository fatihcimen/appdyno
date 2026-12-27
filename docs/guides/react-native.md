# Testing a React Native app: testID, the JS console and flows

[Türkçe](react-native.tr.md)

Drive a React Native app on iOS and Android by its testIDs, read its JavaScript console, reload it, and keep what you did as a test.

You need a device ([an iOS simulator](ios-simulator.md) or [an Android emulator](android-emulator.md) is the quickest) and your app installed on it. Reading the screen, tapping and flows work on any build. The console, reload and the dev menu need a debug build and Metro running on this Mac.

## Find elements by testID

A `testID` reaches the device as the element's id: a resource id on Android, the accessibility identifier on iOS. So one selector works on both:

```jsx
<Pressable testID="add" accessibilityRole="button" accessibilityLabel="Add one" onPress={add} />
```

```sh
appdyno tap-screen --selector '{"id":"add"}'
```

An element with no `testID` is found by its words, `{"text":"Add one"}`. One with neither, such as a bare icon, is listed with no name: give it an `accessibilityLabel`, which a screen reader needs too.

## Read the JavaScript console

With Metro running, list the apps connected to it, then listen:

```sh
appdyno inspect-app rn_targets
appdyno inspect-app rn_logs --ms 5000
```

`rn_logs` prints what the app logged, also before you began to listen. Secrets are hidden. With more than one app, `--target` takes an id from `rn_targets`.

Metro is at `localhost:8081` unless `--metro` says otherwise, and always on this Mac. An Android device reaches it through a port you open:

```sh
adb reverse tcp:8081 tcp:8081
```

## Reload, and open the dev menu

```sh
appdyno inspect-app rn_reload
appdyno inspect-app rn_dev_menu
```

Without `--target`, `rn_reload` reloads every app connected to that Metro. `rn_dev_menu` reaches the selected Android device by its menu key and a simulator by a shake. On an iPhone it goes through Metro and opens in every connected app. The answer says whether the menu came up.

## See its requests

On a simulator, `fetch` goes by URLSession, so a capture with `via: probe` lists it. React Native's WebSocket is not seen there. On Android 14 or later, use a debuggable build. Both are in [Network debugging](network.md).

## Keep it as a test

Ask your agent to record what it does and save it. A flow uses the same ids on both platforms:

```text
app com.example.app
launch
tap id=add
assert id=taps check=text equals="Taps: 1"
type "Ada" id=name submit
assert id=greeting check=text equals="Hello, Ada"
```

A launch waits for the first content of the app, so the flow needs no pause while the bundle loads. [Flows](flows.md) has every step, and [Mobile tests in GitHub Actions](flows-ci.md) runs them on a pull request.

## Limits

- The Metro tools (`rn_targets`, `rn_logs`, `rn_reload`, `rn_dev_menu`) were run against a debug build of React Native 0.89.1 on an Android emulator and an iOS simulator, not on a phone.
- The component tree and JavaScript profiles are not built. `read_screen` with `views` gives the native views.
- `hitSlop` widens the touch and not the frame, so an accessibility check still measures the smaller box. Set `minWidth` and `minHeight`.
