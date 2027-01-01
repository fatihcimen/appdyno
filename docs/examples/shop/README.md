# Shop: a sample app with a crash to find

[Türkçe](README.tr.md)

Try appdyno on a small app for iOS and Android: a catalog, a cart and a checkout, with one bug left in on purpose.

A line of three or more of one product reads past the end of the discount table, and the app dies at **Place order**.

## Put it on a device

With a simulator or an emulator running:

```sh
npx -y appdyno demo
```

It installs the shop there, opens it, and prints what to ask your agent. `--device` names one of several, or an Android phone. An iPhone runs only apps signed by your own team, so for one you [build it yourself](#build-it-yourself).

## Find the bug

Ask your agent:

> Open dev.appdyno.shop, buy three bags of coffee beans, and tell me what breaks.

The tap on **Place order** answers that the app died, with its last log lines. On a simulator:

```text
APP_NOT_RUNNING: tapped @7rwa "Place order"; the app died: EXC_BREAKPOINT SIGTRAP Trace/BPT trap: 5 (/Users/you/Library/Logs/DiagnosticReports/Shop-2027-01-01-221640.ips)
its last log lines:
2027-01-01 22:16:38.316 Df Shop[76753:66ee185] (libswiftCore.dylib) Swift/ContiguousArrayBuffer.swift:695: Fatal error: Index out of range
hint: launch_app starts it again; why it died is above, with its last log lines, and read_logs with source crashes has the whole report
```

`read_logs` with `source: crashes` names the function: `discount(forQuantity:)`, called from `total(of:)`.

On Android the same answer holds the trace, with the function and its line:

```text
java.lang.ArrayIndexOutOfBoundsException: length=3; index=3
	at dev.appdyno.shop.ShopKt.discount(Shop.kt:51)
	at dev.appdyno.shop.ShopKt.total(Shop.kt:55)
```

## Build it yourself

To change the app, or to have it on an iPhone, take the repository:

```sh
git clone https://github.com/fatihcimen/appdyno
cd appdyno/docs/examples/shop
```

For a simulator that is booted, on a Mac with Xcode:

```sh
xcodebuild -project Shop.xcodeproj -scheme Shop -sdk iphonesimulator -derivedDataPath build build
xcrun simctl install booted build/Build/Products/Debug-iphonesimulator/Shop.app
```

For an iPhone, open `Shop.xcodeproj` in Xcode. Under Signing & Capabilities choose your team and a bundle identifier of your own, run it on the phone, and ask for the app by that identifier.

For Android, with its SDK and a JDK, the app is in [`android/shop`](../../../android/shop):

```sh
(cd ../../../android && ./gradlew :shop:assembleDebug)
adb install -r ../../../android/shop/build/outputs/apk/debug/shop-debug.apk
```

## Fix it, and keep it fixed

[`flows/checkout.flow`](flows/checkout.flow) is the same checkout, as a flow, for either app. It fails at the order until the bug is fixed, and passes after:

```sh
npx -y appdyno test flows/checkout.flow --device <device id>
```

The fix, in `Shop/ShopApp.swift`: `discounts[min(quantity, discounts.count - 1)]`. In `Shop.kt` it is `discounts[minOf(quantity, discounts.size - 1)]`. Run in CI, the flow fails a pull request that brings the bug back.
