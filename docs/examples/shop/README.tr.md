# Shop: içinde bulunacak bir crash olan örnek iOS uygulaması

[English](README.md)

appdyno'yu küçük bir iOS uygulamasında deneyin: bir katalog, bir sepet ve bir ödeme; içinde bilerek bırakılmış bir hatayla.

Bir üründen üç ya da daha fazlası olan bir satır, indirim tablosunun sonunu aşar ve uygulama **Place order**'da ölür.

## Derleyin

Xcode'lu bir Mac'te, bir simulator açıkken:

```sh
cd docs/examples/shop
xcodebuild -project Shop.xcodeproj -scheme Shop -sdk iphonesimulator -derivedDataPath build build
xcrun simctl install booted build/Build/Products/Debug-iphonesimulator/Shop.app
```

## Hatayı bulun

Ajanınıza sorun:

> dev.appdyno.shop'u aç, üç paket kahve çekirdeği al ve neyin bozulduğunu söyle.

**Place order**'a dokunuş, uygulamanın öldüğünü son log satırlarıyla birlikte söyler:

```text
APP_NOT_RUNNING: the app died: EXC_BREAKPOINT SIGTRAP Trace/BPT trap: 5 (/Users/you/Library/Logs/DiagnosticReports/Shop-2026-12-27-173500.ips)
its last log lines:
2026-12-27 17:34:57.274 Df Shop[53691:3d91505] (libswiftCore.dylib) Swift/ContiguousArrayBuffer.swift:695: Fatal error: Index out of range
hint: launch_app starts it again; why it died is above, with its last log lines, and read_logs with source crashes has the whole report
```

`source: crashes` ile `read_logs` fonksiyonun adını verir: `total(of:)` içinden çağrılan `discount(forQuantity:)`.

## Düzeltin ve düzeltilmiş kalsın

[`flows/checkout.flow`](flows/checkout.flow) aynı ödemedir, bir flow olarak. Hata düzeltilene kadar siparişte başarısız olur, sonra geçer:

```sh
npx -y appdyno test flows/checkout.flow --device <simulator id>
```

`Shop/ShopApp.swift`'teki düzeltme: `discounts[min(quantity, discounts.count - 1)]`. CI'da çalışan flow, hatayı geri getiren bir pull request'i başarısız sayar.
