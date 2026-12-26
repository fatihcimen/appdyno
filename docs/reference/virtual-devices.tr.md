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

`name: android` ile `create` bir Pixel 7 yapar. Apple silicon'lı bir Mac'te eksik olanı da getirebilir: önce size boyutuyla sorar, indirme 2,3 GB, diskte 7,8 GB'tır; evetiniz Google'ın lisansını kabul eder. Hepsi SDK'nızdan ayrı, appdyno'nun kendi araç klasörüne gider. Başka bir hostta Android Studio'nun Device Manager'ında bir tane yapın.

### Hafif bir simulator

appdyno'nun yaptığı bir simulator hafiftir: sistemin bir testte kullanılmayan 79 hizmeti kapalıdır; bu yüzden yaklaşık yarı bellek kullanır. `list_devices` ona `lean iOS simulator` der.

|                                 | olağan           | hafif          |
| ------------------------------- | ---------------- | -------------- |
| bellek, iPhone 17 Pro, iOS 27.2 | 10,2 ile 10,7 GB | 5,4 ile 5,5 GB |
| süreç                           | 219 ile 228      | 139 ile 141    |

Kapalı olanlar: Siri ve konuşma, widget'lar ve Canlı Etkinlikler, Apple Intelligence, haberler ve medya, Sağlık, Ev, CarPlay, Haritalar'ın eşzamanlaması, Mail ve FaceTime, Bul ve Ekran Süresi, Cüzdan'ın siparişleri.

Değiştirmek için:

| istediğiniz                            | komut                                                           |
| -------------------------------------- | --------------------------------------------------------------- |
| tam bir simulator                      | `appdyno manage-simulator create --name "iPhone 17 Pro" --full` |
| kendi simulator'ınızı hafifletmek      | `appdyno simulator lean <udid>`                                 |
| bütün hizmetleri geri almak            | `appdyno simulator lean <udid> --undo`                          |
| yalnızca tam olanları yapan bir sunucu | ortamında `APPDYNO_FULL_SIMULATORS=1`                           |

Bir değişiklik bir sonraki açılıştan itibaren geçerlidir. Hub'da tam bir simulator için Yeni Simulator'da Daha hafif seçeneğinin işaretini kaldırın. Şimdilik yalnızca iOS 27'nin bir listesi vardır; başka bir sürümün simulator'ı tam yapılır.

Widget'lar ve Canlı Etkinlikler hafif bir simulator'da görünmez, sizin uygulamanızınkiler de. Biri üzerinde çalışmak için simulator'ı tam yapın ya da yalnızca o hizmeti açın:

```sh
xcrun simctl spawn <udid> launchctl enable system/com.apple.chronod
```

Bu, widget'lar içindir; Canlı Etkinlikler için `com.apple.liveactivitiesd` kullanın.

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

Bir indirme önce boyutu ve boş diskle size sorar. Diskte çok az yer kalacaksa, istemci soramıyorsa ve `--locked` altında reddedilir.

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
