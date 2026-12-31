# Simulator ve emulator'lar: başlatmak, hafifletmek, indirmek ve paylaşmak

[English](virtual-devices.md)

`manage_simulator` bir cihazı nasıl başlatır ve oluşturur, hafif olanı neyi dışarıda bırakır ve iki ajan bir Mac'i nasıl paylaşır.

## Bir simulator ya da emulator başlatmak

| istediğiniz                     | komut                                                      |
| ------------------------------- | ---------------------------------------------------------- |
| bu Mac'te neler olduğunu görmek | `appdyno manage-simulator list`                            |
| birini başlatmak                | `appdyno manage-simulator boot --name "iPhone 17 Pro"`     |
| yeni bir simulator yapmak       | `appdyno manage-simulator create --name "iPhone 17 Pro"`   |
| yeni bir emulator yapmak        | `appdyno manage-simulator create --name android`           |
| birini kapatmak                 | `appdyno manage-simulator shutdown --name "iPhone 17 Pro"` |

`create` yaptığını ayrıca başlatır ve seçer. Adsız `shutdown` yalnızca appdyno'nun başlattıklarına dokunur. Hiçbir araç bir cihazı silmez.

İki değişken bir emulator'ın nasıl başladığını değiştirir: `APPDYNO_EMULATOR_ARGS` bayraklarının yerine geçer, `APPDYNO_EMULATOR_FIRST_PORT` ise boş port aramasının nereden başlayacağını söyler.

### Pano

Penceresi olan bir emulator, panosunu Mac ile paylaşabilir. Sizinkine dokunulmasın diye, burada pencereli bir emulator çalışırken bir emulator'ın panosu `UNSUPPORTED` ile reddedilir. Hafif bir emulator'ın penceresi yoktur ve panosu çalışır.

### Kapatmak

`shutdown` önce oturumun ayarladıklarını geri koyar ve bunu söyler. Cihazın diskinde tuttukları kalır; bu yüzden kimseye sorulmaz. Yeniden başlatma yoktur: `shutdown`, sonra `boot` çağırın.

`--allow-devices` ile `create` reddedilir: yeni cihazın kimliği listede olamazdı.

### Hiç emulator yokken

`name: android` ile `create`, bu Mac'te olanlardan bir Pixel 7 yapar. Burada emulator ya da image yoksa reddedilir, çünkü Google'ın lisansını kabul etmek size düşer. İlkini Mac uygulamasında [**Yeni Emulator**](mirror.tr.md#yeni-simulator-yeni-emulator) ile yapın ya da `create` size sorsun: sunucuyu `--ask` ile başlatın, evetiniz lisansı kabul eder. Apple silicon'lı bir Mac'te bu 2,3 GB indirir, diskte 7,8 GB tutar; SDK'nızdan ayrı, appdyno'nun kendi araç klasörüne gider. Başka bir hostta Android Studio'nun Device Manager'ında bir tane yapın.

### Hafif bir simulator

appdyno'nun yaptığı bir simulator hafiftir: sistemin bir testte kullanılmayan 79 hizmeti kapalıdır; bu yüzden yaklaşık yarı bellek kullanır. `list_devices` ona `lean iOS simulator` der.

|                                 | olağan           | hafif          |
| ------------------------------- | ---------------- | -------------- |
| bellek, iPhone 17 Pro, iOS 27.2 | 10,2 ile 10,7 GB | 5,4 ile 5,5 GB |
| süreç                           | 219 ile 228      | 139 ile 141    |

Kapalı olanlar: Siri ve konuşma, widget'lar ve Canlı Etkinlikler, Apple Intelligence, haberler ve medya, Sağlık, Ev, CarPlay, Haritalar'ın eşzamanlaması, Mail ve FaceTime, Bul ve Ekran Süresi, Cüzdan'ın siparişleri.

Değiştirmek için:

| istediğiniz                            | komut                                                                        |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| tam bir simulator                      | `appdyno manage-simulator create --name "iPhone 17 Pro" --full`              |
| Siri'si ve widget'ları açık bir tane   | `appdyno manage-simulator create --name "iPhone 17 Pro" --keep siri,widgets` |
| kendi simulator'ınızı hafifletmek      | `appdyno simulator lean <udid>`                                              |
| bütün hizmetleri geri almak            | `appdyno simulator lean <udid> --undo`                                       |
| yalnızca tam olanları yapan bir sunucu | ortamında `APPDYNO_FULL_SIMULATORS=1`                                        |

Bir değişiklik bir sonraki açılıştan itibaren geçerlidir. Hub'da tam bir simulator için Yeni Simulator'da Daha hafif seçeneğinin işaretini kaldırın. Şimdilik yalnızca iOS 27'nin bir listesi vardır; başka bir sürümün simulator'ı tam yapılır.

Widget'lar ve Canlı Etkinlikler hafif bir simulator'da görünmez, sizin uygulamanızınkiler de. Biri üzerinde çalışmak için yalnızca o özelliği açın ve simulator'ı yeniden başlatın:

```sh
appdyno simulator features <udid> --on widgets
```

Yine de macOS 26.7.3'te bir iOS 27 simulator'ı, sistemin bir hatası yüzünden gerekenin birkaç katı bellek kullanır. macOS 27.3 ya da bir iOS 26 simulator'ı bundan kaçınır; `appdyno doctor` sizinkinde olduğunda bunu söyler.

### Hafif bir emulator

appdyno'nun Android 16 ya da 17'den (API 36 ya da 37) yaptığı bir emulator hafiftir: kendi penceresi ve sesi yoktur, yapıldığı bellekle çalışır. Android'in kendisi değişmez. Onu appdyno'nun canlı penceresinde görürsünüz. `list_devices` onu `lean` olarak işaretler.

| Mac'in belleği | olağan         | hafif          |
| -------------- | -------------- | -------------- |
| API 36         | 3,1 GB         | 2,6 GB         |
| API 37         | 4,4 ile 4,7 GB | 3,7 ile 3,8 GB |

Uygulama geçişlerini ve warm launch'ları ölçmek için tam bir tane yapın: hafif bir API 36'da bir uygulama yaklaşık 190 ms'de, olağan olanda ise yaklaşık 100'de geri geldi.

| istediğiniz                    | komut                                                   |
| ------------------------------ | ------------------------------------------------------- |
| tam bir emulator               | `appdyno manage-simulator create --name android --full` |
| kendi AVD'nizi hafif başlatmak | `appdyno emulator lean <avd>`                           |
| önceki hâline döndürmek        | `appdyno emulator lean <avd> --undo`                    |

`APPDYNO_FULL_SIMULATORS=1` emulator'ları da tam yapar, `APPDYNO_EMULATOR_ARGS` ise hafif olanın bayraklarının yerine geçer. Android Studio'nun başlattığı bir AVD, Android Studio'nun başlattığı gibi çalışır.

### Özellikleri tek tek açmak ya da kapatmak

Hafif bir cihazda kapalı olan her şeyin bir adı vardır; onu açık tutabilir ya da sonradan açabilirsiniz.

| bir simulator'da | kapalıyken                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| `siri`           | Siri yanıt vermez, dikte ve Kestirmeler çalışmaz                                                 |
| `media`          | News, Hava Durumu, Kitaplar, Müzik, TV, Shazam ve Game Center'ın kayıtlı oyunları çalışmaz       |
| `health`         | HealthKit uygulamaya veri vermez, Sağlık uygulaması yüklenmeyi bitirmez                          |
| `widgets`        | widget'lar boş kalır, uygulamanızınkiler de; Canlı Etkinlikler ve duvar kâğıdı galerisi görünmez |
| `maps`           | Haritalar adım adım yol tarifi vermez ve eşzamanlama yapmaz                                      |
| `home`           | HomeKit ve CarPlay çalışmaz                                                                      |
| `intelligence`   | Apple Intelligence, Image Playground, çeviri ve fotoğraf çözümlemesi çalışmaz                    |
| `mail`           | Mail, Exchange hesapları ve FaceTime aramaları çalışmaz                                          |
| `family`         | Bul, Aile Paylaşımı, Acil SOS ve Ekran Süresi sınırları çalışmaz                                 |
| `finance`        | Cüzdan'ın siparişleri ve finans kayıtları çalışmaz                                               |

| bir emulator'da | kapalıyken                                                                           |
| --------------- | ------------------------------------------------------------------------------------ |
| `memory`        | bir uygulama arka plandan daha geç döner ve Android orada daha az uygulama tutar     |
| `sound`         | cihazın çaldığı hiçbir ses bu Mac'te duyulmaz                                        |
| `window`        | cihazı yalnızca appdyno'nun penceresi gösterir ve cihaz panosunu bu Mac'le paylaşmaz |

| istediğiniz                                              | komut                                                       |
| -------------------------------------------------------- | ----------------------------------------------------------- |
| bir cihazda her özelliğin durumu                         | `appdyno simulator features <udid>`                         |
| birini açmak, birini kapatmak                            | `appdyno simulator features <udid> --on widgets --off siri` |
| kendi simulator'ınızı bazıları açık kalarak hafifletmek  | `appdyno simulator lean <udid> --keep siri,widgets`         |
| aynısı bir emulator'da                                   | `appdyno emulator features <avd> --on sound`                |
| bir sunucunun yaptığı her cihazda bazılarını açık tutmak | ortamında `APPDYNO_KEEP_FEATURES=siri,sound`                |

- Hub'da bir cihaz yaparken Daha hafif'in altındaki **Açık Kalacakları Seç** bölümünü açın. Var olan bir cihaz için satırının menüsünden ya da Cihaz menüsünden **Daha Hafif…** seçin.
- Bir değişiklik bir sonraki başlatmadan itibaren geçerlidir. O zamana kadar çalışan bir cihazın özelliği bunu söyler: `on from its next boot`.
- Neyin açık olduğu cihazdan okunur, bu yüzden başka yerde yapılan bir değişiklik de görünür. Bir kopya, kaynağında ne varsa ona sahiptir.
- Cihaz verilmeden `features` yalnızca adları listeler; `--json` ikisini de JSON olarak verir. Bir program `deviceFeatures` ve `setDeviceFeatures` çağırır: bkz. [Kütüphane](library.tr.md#bir-cihazın-özellikleri).
- İkisi ölçüldü: `widgets` kapalıyken, Haritalar'ın bir servisiyle birlikte, yaklaşık 1,9 GB, `memory` kapalıyken 0,5-0,9 GB kazandırır. Diğerlerinin tek başına ne kazandırdığı ölçülmedi.
- `memory`, ölçüldüğü RAM miktarında kapanır. Bir AVD'ye sonradan başka bir miktar verirseniz `memory` açık olur ve `features` nedenini söyler; `sound` ve `window` kapalı kalır.

### Bir iOS runtime'ı ya da bir Android system image'ı edinmek

Yeni bir simulator bir iOS runtime'ı, yeni bir emulator ise bir Android system image'ı ister. `systems`, burada olanları ve indirilebilecekleri boyutlarıyla listeler:

```text
iOS, 79.5 GB free on this Mac:
  here (GB): iOS-18-2 8.7, iOS-26-5 8.5, iOS-27-2 8.3
  to download (GB): iOS 26.0 8.0, iOS 26.4 8.5, iOS 27.3 9.0
```

Sonra birini adıyla indirin ve ondan bir cihaz yapın:

```sh
appdyno manage-simulator systems --name android-36
appdyno manage-simulator download --name "iOS 26.4"
appdyno manage-simulator create --name iOS-26-4
```

Listede Xcode'unuzun sunduğu Apple sürümleri, Xcode 27.2 için iOS 26.0 ve sonrası, ve Android 9'dan (API 28) itibaren Google'ın kararlı image'ları vardır. Beta'lar ve önizlemeler yoktur.

Bir iOS runtime'ının kabul edilecek koşulu yoktur; bir ajanın `download`'ı onu hemen indirir. Bir Android image'ınınki Google'ındır: siz onları bu Mac'te bir kez kabul edene dek çağrı reddedilir; Mac uygulamasındaki [**Yeni Emulator**](mirror.tr.md#yeni-simulator-yeni-emulator) ile, `appdyno tools accept-license` ile ya da Android Studio'da kabul edin. `--ask` ile ya da terminalde `APPDYNO_ASK=1` ile her indirme önce boyutuyla size sorar ve evetiniz koşulları kabul eder. Diskte çok az yer kalacaksa ve `--locked` altında bir indirme reddedilir.

Büyük bir indirme, çağrı yanıtladıktan sonra da sürer. Ne kadar ilerlediğini görmek için aynı `download`'ı yeniden çağırın: `still downloading iOS 26.4 (23E244): 45% (3.81 GB of 8.46 GB)`.

appdyno hiçbir runtime'ı ya da image'ı kaldırmaz. Bir runtime'ı Xcode'un Settings › Components bölümünden, bir image'ı ise appdyno'nun araç klasöründeki `android-sdk/system-images` içinden kaldırın.

## Bir cihazı paylaşmak

Bir cihazı aynı anda tek bir süreç kullanır. İkincisi, onu tutan süreç ve son çağrısının zamanıyla `DEVICE_CLAIMED` ile reddedilir:

```text
held by pid 41022 (appdyno mcp) since 2026-11-14T09:30:00Z, its last call 4 days ago
```

O süreci durdurabilir, başka bir cihaz kullanabilir ya da bunu paylaşabilirsiniz: `share: true` ile `use_device`, bir komut satırında `--share` ya da `APPDYNO_SHARE=1`. Bitmiş bir süreç hiçbir şey tutmaz.

### Havuzdan bir cihaz

Havuz, appdyno'nun paralel çalıştırmalar için yaptığı simulator ve emulator'lardır. `pool:ios`, `pool:android` ya da `pool` ile `use_device`, kimsenin tutmadığı birini, gerekirse başlatarak verir. Hepsi tutuluyorsa çağrı en çok iki dakika sırasını bekler ve sıradaki yerini söyler. `--pool-max N` daha çok yapmasına izin verir. Bkz. [Havuz](flow-runs.tr.md#pool).

### Hangi cihaz

Tek bir cihaz varsa o alınır. Birkaç tane varsa birine ihtiyaç duyan bir çağrı adlarıyla reddedilir ve `use_device` seçer: seri numarası, UDID, ad ya da modelle.

## Bir Apple Watch simulator'ı

appdyno bir Apple Watch simulator'ını kullanır, gerçek bir saati değil. `create` ile, modeliyle bir tane yapın: `Apple Watch Series 11 (46mm)`.

| çalışan                                           | nasıl                                                                             |
| ------------------------------------------------- | --------------------------------------------------------------------------------- |
| `read_screen`, `answer_alert`                     | bir iPhone'daki gibi                                                              |
| `tap_screen`, `swipe_screen`                      | bir iPhone'daki gibi                                                              |
| `press_key`                                       | `crown` Digital Crown'a basar. `crown_up` ve `crown_down` onu `count` kez çevirir |
| `type_text`                                       | saatin kendi klavyesiyle, tuş tuş                                                 |
| `take_screenshot`, `record_session` `kind: video` | simulator'ın kendi görüntüsü                                                      |

Adıyla reddedilenler: `open_link`, web görünümleri, `orientation`, `read_screen` `views`, ağ ve kare probe'ları ve öteki bütün tuşlar.
