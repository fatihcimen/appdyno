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
APP_NOT_RUNNING: tapped @7rwa "Place order"; the app died: its process is gone, and no crash report says why yet
its last log lines:
2026-12-18 11:21:59.937 Df Shop[38800:9cb750] (libswiftCore.dylib) Swift/ContiguousArrayBuffer.swift:695: Fatal error: Index out of range
hint: launch_app starts it again, and read_logs with source crashes says why it died once the system has written its report, which can take a minute
```

`source: crashes` ile `read_logs` fonksiyonun adını verir: `total(of:)` içinden çağrılan `discount(forQuantity:)`.

## Düzeltin ve düzeltilmiş kalsın

[`flows/checkout.flow`](flows/checkout.flow) aynı ödemedir, bir flow olarak. Hata düzeltilene kadar siparişte başarısız olur, sonra geçer:

```sh
npx -y appdyno test flows/checkout.flow --device <simulator id>
```

`Shop/ShopApp.swift`'teki düzeltme: `discounts[min(quantity, discounts.count - 1)]`. CI'da çalışan flow, hatayı geri getiren bir pull request'i başarısız sayar.
