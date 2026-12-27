# Shop: a sample iOS app with a crash to find

[Türkçe](README.tr.md)

Try appdyno on a small iOS app: a catalog, a cart and a checkout, with one bug left in on purpose.

A line of three or more of one product reads past the end of the discount table, and the app dies at **Place order**.

## Build it

On a Mac with Xcode, and a simulator booted:

```sh
cd docs/examples/shop
xcodebuild -project Shop.xcodeproj -scheme Shop -sdk iphonesimulator -derivedDataPath build build
xcrun simctl install booted build/Build/Products/Debug-iphonesimulator/Shop.app
```

## Find the bug

Ask your agent:

> Open dev.appdyno.shop, buy three bags of coffee beans, and tell me what breaks.

The tap on **Place order** answers that the app died, with its last log lines:

```text
APP_NOT_RUNNING: the app died: EXC_BREAKPOINT SIGTRAP Trace/BPT trap: 5 (/Users/you/Library/Logs/DiagnosticReports/Shop-2026-12-27-173500.ips)
its last log lines:
2026-12-27 17:34:57.274 Df Shop[53691:3d91505] (libswiftCore.dylib) Swift/ContiguousArrayBuffer.swift:695: Fatal error: Index out of range
hint: launch_app starts it again; why it died is above, with its last log lines, and read_logs with source crashes has the whole report
```

`read_logs` with `source: crashes` names the function: `discount(forQuantity:)`, called from `total(of:)`.

## Fix it, and keep it fixed

[`flows/checkout.flow`](flows/checkout.flow) is the same checkout, as a flow. It fails at the order until the bug is fixed, and passes after:

```sh
npx -y appdyno test flows/checkout.flow --device <simulator id>
```

The fix, in `Shop/ShopApp.swift`: `discounts[min(quantity, discounts.count - 1)]`. Run in CI, the flow fails a pull request that brings the bug back.
