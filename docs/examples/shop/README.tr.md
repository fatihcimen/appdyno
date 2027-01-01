# Shop: içinde bulunacak bir crash olan örnek uygulama

[English](README.md)

appdyno'yu iOS ve Android için küçük bir uygulamada deneyin: bir katalog, bir sepet ve bir ödeme; içinde bilerek bırakılmış bir hatayla.

Bir üründen üç ya da daha fazlası olan bir satır, indirim tablosunun sonunu aşar ve uygulama **Place order**'da ölür.

## Bir cihaza kurun

Bir simulator ya da emulator açıkken:

```sh
npx -y appdyno demo
```

Mağazayı oraya kurar, açar ve ajanınıza ne soracağınızı yazar. `--device`, birden çok cihazdan birini ya da bir Android telefonu seçer. iPhone yalnızca kendi ekibinizin imzaladığı uygulamaları çalıştırır; onun için uygulamayı [kendiniz derleyin](#kendiniz-derleyin).

## Hatayı bulun

Ajanınıza sorun:

> dev.appdyno.shop'u aç, üç paket kahve çekirdeği al ve neyin bozulduğunu söyle.

**Place order**'a dokunuş, uygulamanın öldüğünü son log satırlarıyla birlikte söyler. Bir simulator'da:

```text
APP_NOT_RUNNING: tapped @7rwa "Place order"; the app died: EXC_BREAKPOINT SIGTRAP Trace/BPT trap: 5 (/Users/you/Library/Logs/DiagnosticReports/Shop-2027-01-01-221640.ips)
its last log lines:
2027-01-01 22:16:38.316 Df Shop[76753:66ee185] (libswiftCore.dylib) Swift/ContiguousArrayBuffer.swift:695: Fatal error: Index out of range
hint: launch_app starts it again; why it died is above, with its last log lines, and read_logs with source crashes has the whole report
```

`source: crashes` ile `read_logs` fonksiyonun adını verir: `total(of:)` içinden çağrılan `discount(forQuantity:)`.

Android'de aynı yanıt, fonksiyonu ve satırını gösteren izi de içerir:

```text
java.lang.ArrayIndexOutOfBoundsException: length=3; index=3
	at dev.appdyno.shop.ShopKt.discount(Shop.kt:51)
	at dev.appdyno.shop.ShopKt.total(Shop.kt:55)
```

## Kendiniz derleyin

Uygulamayı değiştirmek ya da bir iPhone'a kurmak için depoyu alın:

```sh
git clone https://github.com/fatihcimen/appdyno
cd appdyno/docs/examples/shop
```

Xcode'lu bir Mac'te, açık bir simulator için:

```sh
xcodebuild -project Shop.xcodeproj -scheme Shop -sdk iphonesimulator -derivedDataPath build build
xcrun simctl install booted build/Build/Products/Debug-iphonesimulator/Shop.app
```

Bir iPhone için `Shop.xcodeproj`'u Xcode'da açın. Signing & Capabilities altında ekibinizi ve size ait bir bundle identifier seçin, uygulamayı telefonda çalıştırın ve ajanınıza uygulamayı bu kimlikle söyleyin.

Android için, SDK'sı ve bir JDK ile; uygulama [`android/shop`](../../../android/shop) içindedir:

```sh
(cd ../../../android && ./gradlew :shop:assembleDebug)
adb install -r ../../../android/shop/build/outputs/apk/debug/shop-debug.apk
```

## Düzeltin ve düzeltilmiş kalsın

[`flows/checkout.flow`](flows/checkout.flow) aynı ödemedir, bir flow olarak, iki uygulama için de. Hata düzeltilene kadar siparişte başarısız olur, sonra geçer:

```sh
npx -y appdyno test flows/checkout.flow --device <device id>
```

`Shop/ShopApp.swift`'teki düzeltme: `discounts[min(quantity, discounts.count - 1)]`. `Shop.kt`'de `discounts[minOf(quantity, discounts.size - 1)]`. CI'da çalışan flow, hatayı geri getiren bir pull request'i başarısız sayar.
