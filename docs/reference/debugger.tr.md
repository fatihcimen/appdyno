# Hata ayıklayıcı: çalışan bir uygulama neden çöktü, dondu ya da yanlış değer gösteriyor

[English](debugger.md)

`debug_app` çalışan bir uygulamadan ne söyler, onu bir satırda nasıl durdurur ve nasıl bırakır. Arkasında Xcode'un LLDB'si çalışır: Xcode penceresi gerekmez.

Bir ajan `debug_app` çağırır. Komut satırında bu `appdyno debug` olur.

## Şimdi nerede

```sh
appdyno debug stacks --app com.example.app
```

```text
com.example.app: the main thread is in knownCost() StallScreen.swift:10, which called clock_gettime; it was there all of the 1 s looked at: it is held
main
#0 mach_absolute_time (libsystem_kernel.dylib)
   … 3 of libsystem_kernel.dylib, libsystem_c.dylib
#4 <deduplicated_symbol> (Foundation)
#5 knownCost() StallScreen.swift:10
#6 closure #3 in closure #1 in StallScreen.body.getter StallScreen.swift:30
   … 50 of SwiftUI, SwiftUICore, UIKitCore, Gestures, UIKit, UpdateCycle, CoreFoundation, GraphicsServices
```

Bir donmanın yanıtı ilk satırdadır: ana thread hangi satırınızda, o satır neyi çağırdı ve orada kaldı mı. Ardından her thread'in çağrı yığını gelir, önce ana thread'inki. Sistemin çağrıları listelenmez, sayılır.

Bir simulator'da uygulama bunun için durdurulmaz.

## Yanlış gittiği yerde durdurmak

Bir breakpoint koyun, sonra uygulamayı her zamanki gibi, herhangi bir araçla ya da elle kullanın. Breakpoint'e varan çağrı duruşla yanıt verir:

```sh
appdyno debug break StallScreen.swift:9 --app com.example.app
appdyno tap-screen --selector '{"text":"Light"}'
```

```text
com.example.app is stopped at breakpoint StallScreen.swift:9
#0 knownCost() StallScreen.swift:9
#1 closure #3 in closure #1 in StallScreen.body.getter StallScreen.swift:30
   … 50 of SwiftUI, SwiftUICore, UIKitCore, Gestures, UIKit, UpdateCycle, CoreFoundation, GraphicsServices
in #0:
  ms: Double = 7
  end: Date = 2026-12-26 13:42:59 UTC
```

| bir breakpoint                       | uygulamayı ne durdurur                                                   |
| ------------------------------------ | ------------------------------------------------------------------------ |
| `break Cart.swift:31`                | o satır, yalnızca dosyanın adıyla                                        |
| `break Cart.total`                   | bir fonksiyon, adıyla                                                    |
| `break throw`                        | kodunuzda fırlatılan bir Swift hatası, Objective-C ya da C++ exception'ı |
| `break Cart.swift:31 --hits 3`       | oraya üçüncü varış ve sonraki her varış                                  |
| `break Cart.swift:31 --when 'n > 2'` | yalnızca koşul tuttuğunda                                                |

Bir crash breakpoint istemez: uygulamada bir hata ayıklayıcı varken uygulama, yok olmadan önce, çöktüğü satırda durur.

## Bakmak ve adım atmak

| komut                    | ne yanıtlar                                                               |
| ------------------------ | ------------------------------------------------------------------------- |
| `variables --frame 2`    | yığındaki bir çağrının, numarasıyla, argümanları ve değişkenleri          |
| `evaluate 'items.count'` | bir ifadenin değeri                                                       |
| `over`, `into`, `out`    | sonraki satır, çağrının içi ya da fonksiyonun dışı: yeni yer ve değerleri |
| `wait --seconds 30`      | uygulamayı bir komuttan başka bir şey kullanıyorsa sonraki duruş          |
| `clear`                  | verildiği sözcüklerle bir breakpoint'i ya da hepsini kaldırır             |
| `continue`               | uygulama çalışmayı sürdürür, breakpoint'leri kalır                        |
| `detach`                 | hata ayıklayıcı gider, uygulama çalışmayı sürdürür                        |

`evaluate` ve `--when` uygulamanızın içinde kod çalıştırır; bu kod içinde duranı değiştirebilir ya da gönderebilir. Bir simulator'ın uygulaması bu Mac'te çalışır, bu yüzden kod orada bu Mac'in dosyalarını da sizin gibi okuyabilir ve değiştirebilir.

Önce kimseye sorulmaz ve yanıt, kodun uygulamanın kendi kodu gibi çalıştığını söyler. `--locked` ikisini de reddeder, `--allow-data-loss virtual` ise bir iPhone'da. `--ask` ile her hata ayıklayıcı için bir kez bir kişiye sorulur: bir simulator'da `--allow-build`, bir iPhone'da `--allow-data-loss all` önceden izin verir. Bkz. [Hemen yapılanlar](approvals.tr.md) ve [Ayrıntılarıyla güvenlik](security-details.tr.md#hata-ayıklayıcı).

## Uygulama dururken

Duran bir uygulama hiçbir şeye yanıt vermez. Bir dokunuş ya da bir okuma hemen `APP_STOPPED` ile reddedilir; yanıt breakpoint'i ve nasıl devam edileceğini söyler:

```text
APP_STOPPED: com.example.app is stopped at breakpoint StallScreen.swift:9: it answers nothing until it runs on
  debug_app continue lets it run on, detach ends the debugging; over, into, out, variables and evaluate look on from here
```

Uygulama hiçbir zaman durmuş bırakılmaz. Şunlardan biri olur olmaz, içinde breakpoint kalmadan çalışmayı sürdürür:

- `continue` ya da `detach` dersiniz
- oturum biter ya da sunucu durdurulur ya da öldürülür
- 10 dakika boyunca duruşu kimse sormaz
- komut satırında, 30 dakika boyunca hiçbir komut hata ayıklayıcıyı kullanmaz

Uygulamayı sonlandıran her şey önce onu bırakır: `manage_app` `stop`, `install`, `uninstall` ve `clear`. Bir crash'te `continue`, crash'in gerçekleşmesine izin verir.

`run_steps` ve bir flow, uygulamanın durduğu yerde biter ve onu bakmanız için orada bırakır.

## Nerede çalışır

| cihaz         | çağrı yığınları                                                                                         | breakpoint'ler, değerler, adımlar |
| ------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------- |
| iOS simulator | evet, uygulama çalışırken                                                                               | evet                              |
| iPhone        | geliştirme için imzalı bir uygulama, saniyelerce durdurulur                                             | aynı uygulama                     |
| Android       | hata ayıklanabilir bir uygulama: Kotlin ve Java, native kod yok (şimdilik bir emulator'de çalıştırıldı) | hayır. Android Studio kullanın    |

- Adlar ve satırlar bir debug build'den gelir. Bu Mac'teki bir release build için dSYM'i yeter. Hiçbiri yoksa yanıt hangi kütüphane için olduğunu söyler.
- İlk breakpoint 4 ile 6 saniye, meşgul bir Mac'te 17 saniyeye kadar sürer, çünkü LLDB uygulamanın sembollerini okur. Sonrakiler 3 saniyeden az sürer.
- Breakpoint'ler zaten çalışan bir uygulamayı durdurur, açılırken ilk satırlarını değil.
- Etkin Xcode simulator'ın iOS'undan eskiyse yeterince yeni bir kurulu Xcode'un hata ayıklayıcısı kullanılır.
- Aynı anda tek hata ayıklayıcı: uygulamayı Xcode ya da Android Studio tutuyorsa yanıt bunu söyler.
