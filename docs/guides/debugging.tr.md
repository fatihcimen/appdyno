# Bir hatanın nedenini bulmak: crash'ten ya da takılmadan kaynağına

[English](debugging.md)

Uygulama kapandı, dondu ya da yanlış bir şey gösterdi. Nedenini logdan, crash raporundan ve o anın kaydından bulun.

## Uygulama kapandı

Onu kapatan işlemin yanıtı bunu uygulamanın son log satırlarıyla söyler. Bu yanıt [alışveriş örneğinden](../examples/shop/README.tr.md):

```text
APP_NOT_RUNNING: tapped @7rwa "Place order"; the app died: EXC_BREAKPOINT SIGTRAP Trace/BPT trap: 5 (/Users/you/Library/Logs/DiagnosticReports/Shop-2027-01-01-221640.ips)
its last log lines:
2027-01-01 22:16:38.316 Df Shop[76753:66ee185] (libswiftCore.dylib) Swift/ContiguousArrayBuffer.swift:695: Fatal error: Index out of range
hint: launch_app starts it again; why it died is above, with its last log lines, and read_logs with source crashes has the whole report
```

Sonra fonksiyonun adını veren crash raporunu okuyun:

```sh
appdyno read-logs --source crashes
```

Bir release build için sembollerini verin. iOS'ta bu `.dSYM` ya da onu tutan klasördür, Android'de sembollerini taşıyan kütüphanelerin klasörü:

```sh
appdyno read-logs --source crashes --symbols build/Release-iphoneos
```

Sistemin bellek yüzünden sonlandırdığı bir uygulama crash raporu bırakmaz. Bir iPhone'da, iOS nedenini yazdıysa yanıt `killed for memory` der.

Hangi değerlerle çöktüğünü görmek için uygulamaya hata ayıklayıcıyı takın ve onu yeniden çökertin. Uygulama yok olmadan önce o satırda durur:

```sh
appdyno debug break throw --app com.example.app
```

Bkz. [Yanlış gittiği yerde durdurmak](../reference/debugger.tr.md#yanlış-gittiği-yerde-durdurmak).

## Uygulama donuyor

Donmuşken sorun. Yanıtın ilk satırı, ana thread'in kodunuzun hangi satırında olduğunu söyler:

```sh
appdyno debug stacks --app com.example.app
```

```text
com.example.app: the main thread is in knownCost() StallScreen.swift:10, which called clock_gettime; it was there all of the 1 s looked at: it is held
```

## Bir şey yanlış ama uygulama kapanmadı

Uygulamanın son işlemden beri yazdığı logu okuyun:

```sh
appdyno read-logs --level warn
```

| istediğiniz                                      | ekleyin                  |
| ------------------------------------------------ | ------------------------ |
| bir sözcüğü taşıyan satırlar                     | `--contains checkout`    |
| daha uzun bir süre                               | `--since 5m`             |
| daha çok satır                                   | `--limit 200`            |
| bir Android uygulamasının gösterdiği bildirimler | `--source notifications` |

Yanlış bir ekranın arkasında çoğu zaman başarısız bir istek vardır: onu [Ağ hatalarını ayıklamak](network.tr.md) bulur.

Yanlış bir değer için [uygulamayı bir satırda durdurun](../reference/debugger.tr.md#yanlış-gittiği-yerde-durdurmak) ve değişkenlerini okuyun.

## Ara sıra oluyor

Flight recorder'ı açın. Uygulamanın son saniyelerini tutar ve uygulama kapanınca ya da takılınca kaydeder:

```sh
appdyno flight --app com.example.app --seconds 30
```

Ctrl-C'ye kadar çalışır. Bir ajan `record_session` aracını `kind: flight` ve `action: start` ile çağırır. Kaydettiği sayfa videoyu, dokunuşları, kareleri, istekleri, logu ve belleği tek bir saatte gösterir.

Cihaza bir maliyeti var: bir Android telefonda CPU 9,5 puan yüksek kaldı. Onu bir hatayı ararken kullanın, ölçüm yaparken kapalı tutun.

## Adım adım yeniden üretin

Ajanınızdan `reproduce_bug` hedefini isteyin ya da yazdırın:

```sh
appdyno goal reproduce_bug --app com.example.app
```

Hatayı geri getiren bir flow ve kanıtlarıyla bir sayfa ile biter. O flow'u saklayın: hata düzeldikten sonra, düzelmiş kaldığını o sınar. Bkz. [Hedefler](goals.tr.md) ve [Flow'lar](flows.tr.md).

## Bakılacak bir şey bırakın

| ne                                                    | nasıl                                              |
| ----------------------------------------------------- | -------------------------------------------------- |
| bir video                                             | `appdyno record-session video start`, sonra `stop` |
| her çağrı, ekranıyla, bir sayfada                     | `record_session` `kind: report`, `start` ve `stop` |
| video, dokunuşlar, kareler ve istekler tek bir saatte | `appdyno timeline --app com.example.app`           |

Bir raporu göndermeden önce okuyun: resimlerinde parolalar boyanır, videoda boyanmaz. Her birinin ayrıntısı [Kanıt](evidence.tr.md) sayfasında.

## Bir erişilebilirlik bulgusundan koda

`check_screen`, `kind: accessibility` ile her bulguya kaynağınızda arayacağınız bir anahtar ve değiştirilecek API'yi verir:

```text
fix name: React Native accessibilityLabel
```

Her araç takımının anahtarlarını [Bir bulgudan koda](../reference/accessibility.tr.md#bir-bulgudan-koda) listeler.
