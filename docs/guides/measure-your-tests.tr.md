# Elinizdeki arayüz testlerini ölçün: Espresso, XCUITest ve ötekiler

[English](measure-your-tests.md)

Testlerinizi her zamanki gibi çalıştırın; her testin karelerini, CPU'sunu, belleğini, logunu ve crash'lerini tek sayfada görün.

appdyno cihaza da uygulamaya da hiçbir şey koymaz, cihaz yalnızca testlerinizindir. Android'de ve iOS simulator'ında çalışır. iPhone reddedilir.

## Komutunuzu sarın

Önüne `appdyno measure`, araya `--` koyun:

```sh
appdyno measure --app A --device emulator-5554 -- adb shell am instrument -r -w com.example.test/androidx.test.runner.AndroidJUnitRunner
appdyno measure --app A --device <udid> -- xcodebuild test -scheme App -destination id=<udid>
```

Komutunuzun çıktısı olduğu gibi geçer, çıkış kodu korunur. Son satır appdyno'nundur:

```text
tests exit 0; 14 spans; app active 2m10s of 9m02s (24 %); 0 crashes; slowest: checkout.pay 4.1 s active
```

Sayfa, `measure.json` ve `verdict.txt`, `appdyno-measure/<time>/` içinde ya da `--dir`'dedir. Komut cihazı, uygulamayı ve o klasörü `APPDYNO_DEVICE`, `APPDYNO_APP` ve `APPDYNO_MEASURE_DIR` olarak alır.

## Sayfaya test adlarını verin

Span, çalıştırmanın adı olan bir bölümüdür. Runner testlerini yazdırıyorsa her test bir span'dir: `xcodebuild test` ve `adb shell am instrument -r` yazdırır. `./gradlew connectedAndroidTest` hiçbirini yazdırmaz, o zaman bütün çalıştırma tek span olur.

Bir bölümü kendiniz işaretlemek için uygulamanın loguna ya da komutunuzun çıktısına iki satır yazın:

```text
APPDYNO_MARK checkout.pay begin
APPDYNO_MARK checkout.pay end
```

Uygulamada `Log.i`, `os_log` ya da `NSLog` kullanın. Ad, noktayla birleştirilmiş küçük harfli sözcüklerdir.

## Sayıları okuyun

- `active_ms`, uygulamanın kare çizdiği ya da CPU kullandığı süredir. Gerisi `waiting_ms`'dir; çoğu zaman bekleyen runner'dır. Arka planda yoklama yapan bir uygulama etkin görünür.
- `response_ms`, bir girdiden yol açtığı son kareye kadar geçen süredir. Yalnızca Android'de vardır.
- Simulator'da kareler, kim çizerse çizsin ekranın değişimleridir.
- Her crash, geldiği span'e, öncesindeki 50 log satırıyla konur.

Her sayının nereden okunduğu [başvuru sayfasındadır](../reference/perf.tr.md#başka-bir-runnerın-testleri).

## Bir test yavaşladığında başarısız kılın

`--scenario checkout` her span'in sayılarını saklar, `--gate` onları bir baseline'a ya da bütçeye göre değerlendirir:

```sh
appdyno measure --app A --device <udid> --scenario checkout --gate -- xcodebuild test -scheme App -destination id=<udid>
```

Test takımının tek bir çalışması her span'den bir örnek verir. Bütçe bunu hemen değerlendirebilir. Baseline 3 çalıştırma ve her yanda beş örnek ister: `appdyno perf compare --last 5` beş çalıştırmayı birlikte değerlendirir.

Testleriniz geçtiğinde gerileme 1, karar veremeyen kapı 3 ile çıkar. Kaldıklarında kendi çıkış kodları geçerlidir ve hiçbir şey saklanmaz.

## Başka yerden başlattığınız testler

Xcode'dan ya da Android Studio'dan çalıştırmak için Ctrl-C'ye kadar izletin:

```sh
appdyno measure --app A --until-stopped
```

Mac uygulamasında bu, Testler › Uygulama Yavaşladı mı? › Diğer ölçümler › Ben Test Ederken Ölç'tür. Ajanınız `kind: measure` ile `record_session` çağırır; testlerden önce `start`, sonra `stop`. Test adları bu yolla görülmez, bölümleri uygulamanın logunda işaretleyin.
