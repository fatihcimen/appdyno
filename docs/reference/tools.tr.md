# Araçlar: bir yapay zekâ ajanı iOS ve Android cihazda neler yapabilir

[English](tools.md)

Bir MCP istemcisinin çağırabildiği 29 araç: bir uygulamayı okumak, kullanmak, test etmek ve ölçmek için, her biri bir örnek ve yanıtıyla.

Her biri aynı zamanda [bir komut](cli.tr.md) ve [kütüphanede](library.tr.md) bir çağrıdır. Her birinin neyin üzerinde çalıştırıldığı [Araçlar nasıl test edildi](tools-tested.tr.md) sayfasındadır.

## Bir bakışta

| grup                                | araç                  | ne için                                                                                         |
| ----------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------- |
| [Cihazlar](#cihazlar)               | `list_devices`        | neyin bağlı olduğunu ve hangi cihazın kullanıldığını görmek                                     |
|                                     | `use_device`          | kullanılacak cihazı ve test edilen uygulamayı seçmek                                            |
|                                     | `set_device`          | bir koşulu okumak ya da değiştirmek: karanlık mod, konum, ağ, katlanma                          |
|                                     | `manage_simulator`    | simulator ya da emulator listelemek, başlatmak, oluşturmak, kapatmak, sistemini indirmek        |
| [Pencere](#pencere)                 | `show_mirror`         | bir kişinin izleyip dokunabildiği canlı bir pencere açmak                                       |
|                                     | `ask_person`          | Face ID'de olduğu gibi işi bir kişiye bırakmak ve beklemek                                      |
| [Okuma](#okuma)                     | `read_screen`         | ekranı öğeler ya da native view'lar olarak okumak                                               |
|                                     | `check_element`       | bir öğeyi denetlemek ya da denetim tutana kadar beklemek                                        |
|                                     | `take_screenshot`     | bir resim almak ya da neyin hareket ettiğini görmek                                             |
| [İşlem](#i̇şlem)                     | `tap_screen`          | dokunmak, çift dokunmak ya da uzun basmak                                                       |
|                                     | `swipe_screen`        | kaydırmak, bir öğeye kadar kaydırmak, sürüklemek ya da pinch yapmak                             |
|                                     | `type_text`           | bir alana yazmak                                                                                |
|                                     | `press_key`           | bir tuşa ya da düğmeye basmak, klavyeyi kapatmak                                                |
|                                     | `run_steps`           | tek çağrıda birkaç araç çalıştırmak                                                             |
|                                     | `answer_alert`        | bir sistem uyarısını okumak ya da yanıtlamak                                                    |
| [Uygulamalar](#uygulamalar)         | `open_link`           | bir deep link ya da bir Ayarlar sayfası açmak, bir uygulamanın bağlantılarını listelemek        |
|                                     | `launch_app`          | uygulamayı başlatmak ya da baştan başlatmak                                                     |
|                                     | `manage_app`          | kurmak, durdurmak, temizlemek, izin vermek, derleyip çalıştırmak                                |
|                                     | `transfer_files`      | bir uygulamanın verisini almak ya da koymak, dosyaları, tercihleri, veritabanları, fotoğraflar  |
|                                     | `send_push`           | uygulamaya bir push bildirimi göndermek                                                         |
| [Denetim](#denetim)                 | `check_screen`        | erişilebilirliği denetlemek ya da kayıtlı bir görüntüyle karşılaştırmak                         |
|                                     | `read_logs`           | uygulamanın logunu, crash'lerini ya da bildirimlerini okumak                                    |
| [Kanıt](#kanıt)                     | `record_session`      | bir video, bir rapor, bir zaman çizelgesi ya da bir uygulamanın son saniyelerini saklamak       |
|                                     | `capture_network`     | HTTP trafiğini incelemek, mock'lamak, yavaşlatmak ve denetlemek                                 |
| [Uygulamanın içi](#uygulamanın-içi) | `inspect_app`         | bir web view'a, bir React Native uygulamasına ya da imzasız bir iPhone ekranına ulaşmak         |
|                                     | `debug_app`           | her thread'in ne yaptığını görmek, bir satırda ya da bir crash'te durmak, değişkenlerini okumak |
| [Ölçüm](#ölçüm)                     | `measure_performance` | açılışı, kaydırmayı, kareleri, CPU'yu, heap'i ya da o anki durumu ölçmek                        |
|                                     | `compare_performance` | çalıştırmaları bir baseline'a karşı denetlemek                                                  |
| [Yeniden oynatma](#yeniden-oynatma) | `run_flow`            | bir flow kaydetmek, modelsiz yeniden oynatmak, dışa aktarmak                                    |

Eski bir sürümden geliyorsanız: [1.2'den](../guides/upgrade-1.3.tr.md), [1.3'ten](../guides/upgrade-1.4.tr.md), [1.4'ten](../guides/upgrade-1.5.tr.md), [1.7'den](../guides/upgrade-1.8.tr.md).

## Bir çağrı nasıl çalışır

- Bu sayfada _pencere_, bir cihazın `show_mirror`'ın, hub'ın ya da Mac uygulamasının açtığı canlı penceresidir.
- _Runner_, appdyno'nun bir iPhone'daki ya da simulator'daki yardımcı uygulaması, _ajan_ ise Android'deki yardımcısıdır. _Fixture_, appdyno'nun kendi test uygulaması `dev.appdyno.fixture`'dır.
- _Koşul_, appdyno'nun değiştirdiği ve geri koyduğu bir cihaz ayarıdır.
- _İzin listesi_, `--allow-devices`, `--allow-apps` ve `--allow-urls` seçeneklerinin bu sunucunun dokunmasına izin verdiği şeylerdir.

Hangi cihaz: `list_devices` ve `use_device` dışındaki her araç `device` alır; bir seri numarası ya da `use_device`'ın `as` ile verdiği ad. Hiçbirini vermeyen bir çağrı seçili cihazda çalışır. Seçili bir cihaz yoksa sunucunun `--device`'ını ya da bağlı tek cihazı alır. Tek bir çağrıda başka bir cihaz vermek seçili olanı değiştirmez.

Hangi uygulama: uygulama vermeyen bir çağrı, `use_device` `app`'in ya da sunucunun `--app`'inin seçtiği uygulama içindir. Seçilen yoksa, `launch_app`'in ya da `manage_app` `build_and_run`'ın son açtığı uygulama içindir; henüz biri açılmadıysa `manage_app` `install`'ın cihaza kurduğu uygulama içindir. Bunu değiştiren yanıt `later calls mean it` der. Geri alınamayan işler, yani `clear`, `uninstall` ve `transfer_files` `push`, yalnızca adını verdiğiniz ya da seçtiğiniz uygulamada yapılır. Böyle bir uygulama yoksa çağrı reddedilir ve ret, öndeki uygulamanın adını verir.

Birkaç cihaz: bir oturum en çok 4 tane tutar. `as` ile `use_device`, seçili olanın yanında, sizin verdiğiniz kısa bir adla bir tane daha tutar ve `list_devices` onu `← held` diye işaretler.

Hangi sırayla: işlem yapan çağrılar geldikleri sırayla, birer birer çalışır. Birlikte gönderilen iki dokunuştan ikincisi, ilkinin bıraktığı ekranla karşılaşır; bu yüzden artık olmayan bir ref `STALE` ile reddedilir. Yalnızca okuyan çağrılar beklemez.

Sunucu, MCP'nin 2024-10-07 ile 2025-11-25 arasındaki sürümlerini ve 2026-07-28'i, stdio ve `--http` üzerinden konuşur. Araçlar hepsinde aynıdır.

## Her araç

Her kaydın biçimi aynıdır: aracın ne zaman kullanılacağı, girdileri, bir çağrının argümanları ve bir çalıştırmanın verdiği yanıt, bir de neyin reddedildiği.

- Kalın bir girdi zorunludur. İki noktadan sonra değerleri ya da varsayılanı gelir.
- `read`, bir işlemden sonra ekranın ne kadarının döneceğini söyler: değişen (`diff`), tamamı (`full`) ya da hiçbiri (`none`).
- Hedef bir `ref`, `x` ile `y` ya da bir `selector`'dır: [Hedefler](answers.tr.md#hedefler).
- Bir işlemin almadığı bir girdi `INVALID_ARGUMENT` ile reddedilir ve hiçbir şey yapılmaz. Aldıklarını ipucu sayar.
- Komut satırında `appdyno tap-screen --json '{…}'` aynı argümanları alır.

[Ret kodları](answers.tr.md#ret-kodları) her kodu ve sonrasında ne yapılacağını içerir.

### Cihazlar

#### `list_devices`

Önce bunu çağırın; bir cihaz yanıt vermediğinde de. Hiçbir şeye dokunmaz.

| araç           | ne yapar                                                                                                                                                                                                                                                                                                                                                                                                          | girdiler            |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| `list_devices` | Bağlı telefonlar, simulator'lar ve emulator'lar: bu sunucunun hangilerini yönetebileceği, her birini kimin tuttuğu ve neyin engellediği; `selected` ile kullanılan cihaz: modeli, işletim sistemi sürümü, ekranı, ajan sürümü ve öndeki uygulama, bir iPhone'un hazırlığı da; bir telefonun sözcükleri olan `cloud` ile, bunların yerine [BrowserStack'in ve TestMu'nun](../guides/cloud-phones.tr.md) sundukları | `selected`; `cloud` |

```json
{}
```

```text
emulator-5554 device sdk_gphone64_arm64 (emulator)
```

Reddedilir:

- `DEVICE_GONE`: hiçbir cihaz bağlı değil ve her liste okundu. adb ya da Xcode yanıt vermediyse bunu söyler

`--allow-devices` altında ötekiler sayılır, adları verilmez: `2 more, not allowed on this server`.

Ayrıntısı: [Sorun giderme](../guides/troubleshooting.tr.md), [Bir cihazı paylaşmak](virtual-devices.tr.md#bir-cihazı-paylaşmak).

#### `use_device`

Birden çok cihaz bağlıyken ve sonraki çağrılar adını vermesin diye test edilen uygulamayı söylemek için kullanın. `device` bir seri numarası, bir UDID, bir ad, bir model ya da [bir havuz adı](virtual-devices.tr.md#havuzdan-bir-cihaz) alır.

| araç         | ne yapar                                           | girdiler                           |
| ------------ | -------------------------------------------------- | ---------------------------------- |
| `use_device` | Yönetilecek cihazı ve test edilen uygulamayı seçer | **`device`**; `as`; `app`; `share` |

```json
{ "device": "emulator-5554", "app": "org.wikipedia" }
```

```text
selected emulator-5554: Google sdk_gphone64_arm64, Android 17, screen 1080x2400 (agent started); app org.wikipedia
```

Reddedilir:

- `DEVICE_CLAIMED`: onu başka bir süreç tutuyor. O süreci durdurun ya da `share: true` verin
- `POLICY_DENIED`: cihaz ya da uygulama `--allow-devices` ya da `--allow-apps` dışında
- `INVALID_ARGUMENT`: beşinci cihaz. Bir oturum en çok 4 tane tutar

Ayrıntısı: [Bir çağrı nasıl çalışır](#bir-çağrı-nasıl-çalışır), [Bir cihazı paylaşmak](virtual-devices.tr.md#bir-cihazı-paylaşmak).

#### `set_device`

Uygulamanızı karanlıkta, başka bir dilde, yavaş bir ağda ya da başka bir yerde görmek için kullanın. `value` verilmezse okur. Ayarladığı, oturum sonunda ya da `restore` ile geri konur.

| araç         | ne yapar                                                                                                                                | girdiler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `set_device` | Bir koşulu okur ya da ayarlar: karanlık mod, ekran yönü, sahte GPS konumu, pano, metin boyutu ya da yavaş ağ gibi; `value` olmadan okur | **`name`**: `orientation`, `location`, `clipboard`, `dark_mode`, `text_size`, `reduce_motion`, `increase_contrast`, `bold_text`, `reduce_transparency`, `animations`, `locale`, `network`, `proxy`, `battery`, `airplane`, `wifi`, `mobile_data`, `fold`, `thermal`, `voiceover`, `color_filter`, `status_bar`, `liquid_glass`, `show_borders`, `standby`, `doze`, `battery_saver`, `standby_bucket`, `background`, `compat`, `display`, `sensor`, `web_inspector`, `auto_lock`, `assistive_touch`, `certificate`, `restore`, `preset`, `passcode`, `biometric`, `call`, `sms`, `keychain`, `memory_warning`, `shake`, `unlock`; `value`; `title`; `app`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "name": "dark_mode", "value": "on", "read": "none" }
```

```text
dark_mode: on; put back when this session ends, or by restore; it cannot be kept past the session
```

Reddedilir:

- `UNSUPPORTED`: bu cihazda böyle bir ayar yok. Bkz. [Her platform neyi yapabilir](#her-platform-neyi-yapabilir)
- `PERMISSION_REQUIRED`: [`--ask`](approvals.tr.md) ile `keychain`, `certificate` ya da bütün cihazın dili için kimse evet demedi

Ayrıntısı: [Cihaz ayarları](device-settings.tr.md) her ayarı ve değerlerini içerir.

#### `manage_simulator`

Hiçbir cihaz çalışmıyorken ya da kullanıcınızınki gibi bir tane yapmak için kullanın. `boot` sonrasında cihazı `use_device` ile seçin; `create` kendisi başlatır ve seçer.

| araç               | ne yapar                                                                                                                     | girdiler                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `manage_simulator` | Simulator'ları ve emulator'ları listeler, başlatır, oluşturur ve kapatır; iOS runtime'larını ve Android image'larını indirir | **`action`**: `list`, `boot`, `create`, `shutdown`, `systems`, `download`; `name`; `device` |

```json
{ "action": "systems", "name": "iOS 27" }
```

```text
iOS, 79.0 GB free on this Mac:
  to download (GB): iOS 27.0 8.1, iOS 27.1 7.9, iOS 27.3 9.0
```

Reddedilir:

- `NOT_FOUND`: bu adda bir simulator ya da emulator yok. `list` onları verir
- `PERMISSION_REQUIRED`: koşullarını bir kişinin Mac uygulamasında kabul ettiği bir Android indirmesi, `--ask` ile de kimsenin evet demediği her indirme
- `POLICY_DENIED`: `--allow-devices` altında `create`

Ayrıntısı: [Simulator ve emulator'lar](virtual-devices.tr.md).

### Pencere

#### `show_mirror`

Bir kişi izlemek istediğinde ya da cihaza dokunması gerektiğinde kullanın. Ajan pencerede hiçbir şey görmez; `read_screen` ile okur. Pencere `close`'a ya da kişi onu kapatana kadar kalır. `close`, hub'ın penceresini açık bırakır, çünkü orada başka cihazlar da vardır.

| araç          | ne yapar                                                   | girdiler                                                                                                                                     |
| ------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `show_mirror` | Cihazın, bir kişinin izleyip dokunabildiği canlı penceresi | **`action`**: `open`, `close`, `status`, `stats`; `quality`: `auto` (varsayılan), `high`, `standard`; `wifi`: `false` (varsayılan); `device` |

```json
{ "action": "status" }
```

```text
no mirror is open
```

Reddedilir:

- `TIMEOUT`: ilk pencere hâlâ hazırlanıyor. `open`'ı yeniden çağırın: aynısını bekler
- `UNSUPPORTED`: bu host bir Mac değil

Ayrıntısı: [Pencere ve hub](mirror.tr.md), [Mac uygulaması](../guides/mac-app.tr.md).

#### `ask_person`

Hiçbir aracın yapamadığı için kullanın: bir iPhone'da Face ID ya da başka bir telefona gelen kod gibi. Kişi `reason`'ı canlı pencerede ya da bir bildirimde görür ve bittiğini ya da yapamadığını ve nedenini söyler. "a person said they cannot" yanıtından sonra başka bir yoldan devam edin. Pencere yoksa değişmiş ve 3 s boyunca hareketsiz kalmış bir ekran beklemeyi bitirir: bitip bitmediğini görmek için ekranı okuyun.

| araç         | ne yapar                                                                                      | girdiler                                               |
| ------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `ask_person` | Kişiden bir aracın yapamadığını, örneğin Face ID'yi, yapmasını ister ve bitirene kadar bekler | **`reason`**; `timeoutS`: `300` (varsayılan); `device` |

```json
{ "reason": "Face ID", "timeoutS": 1 }
```

```text
no answer in 1 s: Face ID
```

Reddedilir:

- `TIMEOUT`: önce istemcinin kendi süresi doldu. Yeniden çağırın: beklemeyi sürdürür

Ayrıntısı: [Mac uygulaması](../guides/mac-app.tr.md).

### Okuma

#### `read_screen`

Bir dokunuştan önce ve orada ne olduğunu bilmeniz gerektiğinde kullanın. Bir resimden hızlı ve küçüktür; her öğenin üzerinde işlem yapılacak bir ref'i vardır. `views` bunun yerine native view'ları verir, `raw` hiçbir şeyi dışarıda bırakmaz.

| araç          | ne yapar                                                                                        | girdiler                             |
| ------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------ |
| `read_screen` | Ekranın öğeleri, her biri bir ref ile; `selector` ile eşleşen öğeler, durumları ve sınırlarıyla | `selector`; `raw`; `views`; `device` |

```json
{ "selector": { "text": "Community" } }
```

```text
@etu5 tappable "Community" 148,354 254x126
@dou1 text "Community" 148,345 190x53
```

Reddedilir:

- `DEVICE_LOCKED`: telefon kilitli ve kayıtlı hiçbir parola onu açmadı
- `UNSUPPORTED`: bir iPhone'da `views`

Ayrıntısı: [Ekranı okumak](screen.tr.md).

#### `check_element`

Bir sonucu kanıtlamak ve yüklenen bir ekranı beklemek için kullanın: `timeoutMs` en çok 15.000 ms bekler. Hiçbir şeye dokunmaz.

| araç            | ne yapar                                                                                                    | girdiler                                                                                                                                                                                                                                                 |
| --------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check_element` | Bir öğeyi denetler, geçti ya da kaldı; `timeoutMs` ile denetim tutana kadar bekler: tutmazsa `CHECK_FAILED` | `ref`; `selector`; `check`: `exists` (varsayılan), `absent`, `text`, `enabled`, `checked`, `selected`, `focused`, `moves`; `equals`; `expect`: `true` (varsayılan); `timeoutMs`: `0` (varsayılan); `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "selector": { "text": "Subscribe" }, "timeoutMs": 15000, "read": "none" }
```

```text
found: @56h7 "Subscribe"
```

Reddedilir:

- `CHECK_FAILED`: denetim tutmuyor. Yanıtta bulduğu ve en yakın öğeler vardır
- `AMBIGUOUS`: birden çok öğe eşleşiyor

Ayrıntısı: [Beklemeler](answers.tr.md#beklemeler).

#### `take_screenshot`

Sözcüğü olmayan şeyler için kullanın: bir grafik, bir renk, bir yerleşim. `width` onu küçültür, `ref` tek bir öğeyi keser, `watchMs` neyin hareket ettiğini söyler. Geri kalan her şey için `read_screen` daha az tutar.

| araç              | ne yapar                                                               | girdiler                                                                                       |
| ----------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `take_screenshot` | Ekranın bir görüntüsü ya da `watchMs` ile ekranda neyin hareket ettiği | `points`; `width`; `watchMs`; `strip`; `file`; `overwrite`; `inline`; `ref`; `marks`; `device` |

```json
{ "width": 540 }
```

```text
image 540x1200 px; its pixel x,y is tapped at x × 2.000, y × 2.000
```

Reddedilir:

- `POLICY_DENIED`: `file`, bu sunucunun yazdığı klasörlerin dışında
- `INVALID_ARGUMENT`: `file` zaten var. `overwrite: true` verin

Ayrıntısı: [Ekran görüntüleri](screen.tr.md#ekran-görüntüleri).

### İşlem

#### `tap_screen`

Yerinde kalan her dokunuş için kullanın. `count: 2` çift dokunuş, `holdMs` uzun basıştır.

| araç         | ne yapar                                                            | girdiler                                                                                              |
| ------------ | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `tap_screen` | Bir hedefe dokunur; `count: 2` çift dokunuş, `holdMs` uzun basıştır | `ref`; `x`; `y`; `selector`; `count`; `holdMs`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "selector": { "text": "Save" }, "read": "none" }
```

```text
tapped @0mqo "Save"
```

Reddedilir:

- `AMBIGUOUS`: birden çok öğe eşleşiyor. Yanıt ref'lerini listeler: birini kullanın
- `NOT_FOUND`: hiçbir şey eşleşmiyor. Yanıtta en yakın etiketler vardır
- `STALE`: ref okunduktan sonra ekran değişti. Yeniden okuyun

Ayrıntısı: [Hedefler](answers.tr.md#hedefler).

#### `swipe_screen`

Beşinden birini verin: kaydırmak için `direction`, bir öğeye kadar kaydırmak için `until`, sürüklemek için `to`, pinch için `scale`, serbest yollar için `pointers`. Ekranın dışındaki bir satıra `until` ile ulaşılır.

| araç           | ne yapar                                                                                                                            | girdiler                                                                                                                                                                                                                     |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `swipe_screen` | Parmağı hareket ettirir: kaydırma, bir öğe ekrana gelene kadar kaydırma, sürükleme, pinch ya da birden çok parmağın serbest yolları | `direction`: `up`, `down`, `left`, `right`; `ref`; `x`; `y`; `selector`; `until`; `maxSwipes`; `distance`; `exact`; `to`; `durationMs`; `holdMs`; `scale`; `pointers`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "direction": "up", "until": { "text": "Political borders" }, "maxSwipes": 25, "read": "none" }
```

```text
found @gcu1 text "According to Kevork Bardakjian, in Armenian literature, Ara…" 517,2139 after 23 swipes (only a part of its words: nothing here reads "Political borders" alone)
```

Reddedilir:

- `NOT_FOUND`: liste bitti ya da `maxSwipes` doldu. Yanıt hangisi olduğunu söyler
- `INVALID_ARGUMENT`: beşinden ikisi birden

Ayrıntısı: [Bir işlem ne yanıtlar](answers.tr.md#bir-işlem-ne-yanıtlar).

#### `type_text`

Bir alanı doldurmak için kullanın. Alanı hedef olarak verirseniz önce ona dokunur. `replace` `true` değilse metin orada olana eklenir. `submit` sonrasında enter'a basar.

| araç        | ne yapar                                                  | girdiler                                                                                                            |
| ----------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `type_text` | Odaktaki alana ya da bir hedefe en çok 500 karakter yazar | **`text`**; `ref`; `x`; `y`; `selector`; `replace`; `submit`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "text": "Ağrı Dağı", "selector": { "text": "Search Wikipedia" }, "read": "none" }
```

```text
typed (9 characters)
```

Reddedilir:

- `NO_FOCUS`: hiçbir alan odakta değil ve bir alan verilmedi

Ayrıntısı: [Ekran klavyesi](screen.tr.md#ekran-klavyesi).

#### `press_key`

`back`, `home`, `enter`, ses ya da `command+a` gibi bir kısayol için kullanın. `hide_keyboard` klavyeyi kapatır. iOS'ta `back`, gezinme çubuğunun geri düğmesine dokunur.

| araç        | ne yapar                                                               | girdiler                                                                  |
| ----------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `press_key` | Bir tuşa ya da düğmeye basar; `hide_keyboard` ekran klavyesini kapatır | **`key`**; `count`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "key": "back", "read": "none" }
```

```text
pressed back
```

Reddedilir:

- `UNSUPPORTED`: cihazda böyle bir tuş ya da bu ekranda geri düğmesi yok
- `POLICY_DENIED`: `--no-home` ile başlatılan bir sunucuda `home` ve `app_switch`

Ayrıntısı: [Her platform neyi yapabilir](#her-platform-neyi-yapabilir).

#### `run_steps`

Sonraki birkaç işlemi biliyorsanız kullanın: her biri için bir gidiş dönüş kazandırır. `run_steps` en çok 30 adım çalıştırır; her adım başka bir aracın çağrısıdır. Hepsi ilki işlem yapmadan önce denetlenir.

| araç        | ne yapar                   | girdiler                                                           |
| ----------- | -------------------------- | ------------------------------------------------------------------ |
| `run_steps` | Tek çağrıda en çok 30 araç | **`steps`**; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{
  "steps": [
    { "tool": "tap_screen", "selector": { "text": "Contents" } },
    { "tool": "swipe_screen", "direction": "up", "until": { "text": "Cuisine" } },
    { "tool": "tap_screen", "selector": { "text": "Cuisine" } }
  ]
}
```

```text
1. tapped @cl6z "Contents"
2. found @47uw tappable "Cuisine" 686,2214 after 2 swipes
3. tapped @47uw "Cuisine"
```

Reddedilir:

- başarısız olan ilk adım, kendi koduyla. Önceki adımlar yapılmıştır, sonrakiler çalıştırılmaz
- `INVALID_ARGUMENT`: bir adım yanlış. Hiçbir şey yapılmadı

Ayrıntısı: [Tek çağrıda adımlar](answers.tr.md#tek-çağrıda-adımlar).

#### `answer_alert`

Sistem uygulamanızın üzerinde bir izin gibi bir şey sorduğunda kullanın. `answer` verilmezse uyarıyı okur. `answer` bir düğmenin sözcüklerini ya da cihazın dili ne olursa olsun `allow` ve `deny` alır.

| araç           | ne yapar                                  | girdiler                                                        |
| -------------- | ----------------------------------------- | --------------------------------------------------------------- |
| `answer_alert` | Açık sistem uyarısını okur ya da yanıtlar | `answer`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "answer": "Don’t allow" }
```

```text
answered the system alert: "Don’t allow"
```

Reddedilir:

- `NOT_FOUND`: açık bir sistem uyarısı ya da öyle bir düğme yok. Uygulamanın kendi uyarısı `tap_screen`'indir

Ayrıntısı: [Sistem uyarıları](push-and-links.tr.md#sistem-uyarıları).

### Uygulamalar

#### `open_link`

Bir ekrana dokunmadan ulaşmak için kullanın. `settings` bir Ayarlar sayfasını açar; `links` hiçbir şey açmadan bir uygulamanın neleri açtığını listeler.

| araç        | ne yapar                                                                                           | girdiler                                                                                               |
| ----------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `open_link` | Bir bağlantıyı ya da bir Ayarlar sayfasını açar ya da bir uygulamanın açtığı bağlantıları listeler | `url`; `settings`; `links`; `verify`; `restart`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "url": "https://en.wikipedia.org/wiki/Mount_Ararat", "read": "none" }
```

```text
opened https://en.wikipedia.org/wiki/Mount_Ararat
```

Reddedilir:

- `NOT_FOUND`: bağlantıyı açan bir uygulama yok
- `POLICY_DENIED`: telefonda arama yapan bir bağlantı
- `PERMISSION_REQUIRED`: `--ask` ile, [kendisi iş yapan](approvals.tr.md#soran-bağlantılar) bir bağlantı için kimse evet demedi

Ayrıntısı: [Bağlantılar](push-and-links.tr.md#bağlantılar).

#### `launch_app`

Uygulamayı öne getirmek ya da `restart: true` ile ilk ekranından başlatmak için kullanın. Kaydettiği veri kalır: hiç veri olmadan başlamak için `manage_app` `clear`.

| araç         | ne yapar                                                             | girdiler                                                                                                    |
| ------------ | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `launch_app` | Uygulamayı başlatır ya da öne getirir; `restart` onu baştan başlatır | `app`; `restart`; `args`; `env`; `language`; `probe`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "restart": true, "read": "none" }
```

```text
restarted org.wikipedia, which was running
```

Reddedilir:

- `NOT_FOUND`: uygulama kurulu değil
- `APP_NOT_RUNNING`: başlarken öldü. Yanıtta son log satırları vardır
- `POLICY_DENIED`: uygulama `--allow-apps` dışında

Ayrıntısı: [Bir uygulamayı başlatmak](apps.tr.md#bir-uygulamayı-başlatmak).

#### `manage_app`

Bir build kurmak, uygulamayı durdurmak, verisini boşaltmak, bir izni ayarlamak ya da projenizi derleyip çalıştırmak için kullanın.

| araç         | ne yapar                                                                                         | girdiler                                                                                                                                                                                                                                                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `manage_app` | Uygulamaları ve izinlerini kurar, listeler, durdurur ve yönetir; bir projeyi derleyip çalıştırır | **`action`**: `list`, `state`, `install`, `uninstall`, `clear`, `grant`, `revoke`, `reset_permission`, `run_job`, `build_and_run`, `stop`, `suspend`, `resume`, `signal`, `await_exit`; `app`; `path`; `files`; `fresh`; `service`; `scheme`; `configuration`; `args`; `env`; `all`: `false` (varsayılan); `read`: `diff` (varsayılan), `full`, `none`; `background`; `device` |

```json
{ "action": "state" }
```

```text
org.wikipedia: foreground
```

Reddedilir:

- `POLICY_DENIED`: telefonda, `--allow-data-loss virtual` altında [veri kaybettirenler](#önce-kişiye-sorulanlar)
- `PERMISSION_REQUIRED`: `--ask` ile, veri kaybettiren bir işlem ya da `build_and_run` için kimse evet demedi
- `BUILD_FAILED`: proje derlenmedi. Yanıt nedenini alıntılar
- `UNSUPPORTED`: Android'de `suspend` gibi, başka bir platformun işlemi
- `NOT_FOUND`: uygulama kurulu değil. Çalışmayan bir uygulama için `stop` reddedilmez: yanıt çalışmadığını söyler

Ayrıntısı: [Kurmak ve derlemek](apps.tr.md#kurmak-ve-derlemek).

#### `transfer_files`

Uygulamanızın ne kaydettiğini görmek, onu hazırlanmış veriyle başlatmak ya da galeriye bir fotoğraf koymak için kullanın. `list`, `prefs` ve `sql` okur; `pull` ve `push` verinin tamamını taşır.

| araç             | ne yapar                                                                                                                                                                                 | girdiler                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `transfer_files` | Bu Mac ile cihaz arasında dosya taşır: bir uygulamanın verisini dışarı ya da içeri, fotoğraf ve videoları galeriye; dosyalarını, tercihlerini ve veritabanlarını okur, bir tercihi yazar | **`action`**: `pull`, `push`, `media`, `list`, `prefs`, `sql`; `path`; `app`; `key`; `value`; `device` |

```json
{ "action": "list" }
```

```text
dev.app: 7 B in 1 file
Documents/ 7 B
  notes.json 7 B
```

Reddedilir:

- `UNSUPPORTED`: Android'de bir release build ya da bir iPhone'da geliştirme için imzalanmamış bir uygulama
- `NOT_FOUND`: uygulamanın böyle bir veritabanı yok. Olanları ipucu sayar
- `PERMISSION_REQUIRED`: `--ask` ile, `push` ya da bir tercihi silmek için kimse evet demedi
- `POLICY_DENIED`: `path`, bu sunucunun okuyup yazdığı klasörlerin dışında ya da telefonun verisini `--allow-data-loss virtual` koruyor

Ayrıntısı: [Bir uygulamanın dosyaları, tercihleri ve veritabanları](apps.tr.md#bir-uygulamanın-dosyaları-tercihleri-ve-veritabanları).

#### `send_push`

Uygulamanın bir push'u nasıl karşıladığını sunucu olmadan görmek için kullanın. `type` ve içerik verilmezse hiçbir şey göndermez, bu cihazın hangi türleri aldığını söyler.

| araç        | ne yapar                                                                                    | girdiler                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `send_push` | Uygulamaya bir push bildirimi gönderir; `type` verilmezse bu cihazın neleri aldığını söyler | `app`; `type`; `title`; `body`; `image`; `data`; `payload`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "title": "Order 42 shipped", "read": "none" }
```

```text
pushed to dev.app (as alert: no type was given)
```

Reddedilir:

- `UNSUPPORTED`: bu cihaz ya da build o türde bir push almıyor. İpucu işe yarayanları söyler
- `INVALID_ARGUMENT`: `title`, `body`, `image` ya da `data` yanında `payload`

Ayrıntısı: [Push bildirimleri](push-and-links.tr.md#push-bildirimleri).

### Denetim

#### `check_screen`

Bir ekran bittiğinde erişilebilirliği için ya da onu kayıtlı bir resimle veya tasarımıyla karşılaştırmak için kullanın. Uygulamada hiçbir şeye dokunmaz. Bir denetimin ilk satırları `WCAG 2.2 AA, this screen: 3 failed, 1 for a person; 8 of 55 criteria tested, 47 not` gibi okunur, sonra her bulgu gelir.

| araç           | ne yapar                                                                                                                                                                         | girdiler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check_screen` | Ekranın tümünü denetler: WCAG'e göre erişilebilirlik bulguları, ekranın kaydedilmiş bir görüntüyle ya da bir Figma frame'iyle karşılaştırması, ya da o frame'in erişilebilirliği | **`check`**: `accessibility`, `visual`, `visual_baseline`, `accessibility_baseline`, `design`; `name`; `dir`; `tolerance`: `0.1` (varsayılan); `masks`; `types`: `contrast`, `elementDetection`, `hitRegion`, `sufficientElementDescription`, `dynamicType`, `textClipped`, `trait`, `imageContrast`, `duplicateLabel`; `maxIssues`: `50` (varsayılan); `standard`: `wcag22-aa`, `wcag21-aa`, `wcag20-aa`, `wcag22-aaa`; `settings`: `text`, `dark`, `contrast`, `bold`, `landscape`; `baseline`; `design`; `node`; `device` |

```json
{ "check": "accessibility" }
```

```text
WCAG 2.2 AA, this screen: 0 failed, 0 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.
```

Reddedilir:

- `CHECK_FAILED`: `visual`, `tolerance`'tan çok fark ediyor
- `NOT_FOUND`: bu adda kayıtlı bir resim yok. `visual_baseline` ile yapın

Ayrıntısı: [Erişilebilirlik denetimi](accessibility.tr.md), [Bir tasarımla](../guides/compare-a-screen.tr.md#bir-tasarımla).

#### `read_logs`

Bir crash'ten, bir donmadan ya da başarısız bir adımdan sonra kullanın. Son işlemden beri uygulamanın kendi satırlarını verir. `source: crashes` uygulamanın neden öldüğünü verir.

| araç        | ne yapar                                                                                                                                                             | girdiler                                                                                                                                                                              |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read_logs` | Uygulamanın logu, gizli değerler saklanmış olarak; `source: crashes` ile crash, ANR ve çıkış raporları; `source: notifications` ile gönderdiği bildirimler (Android) | `source`: `app` (varsayılan), `crashes`, `notifications`; `app`; `since`; `level`: `verbose`, `debug`, `info` (varsayılan), `warn`, `error`; `contains`; `limit`; `symbols`; `device` |

```json
{ "level": "warn", "limit": 25, "since": "3m" }
```

```text
25 lines of org.wikipedia from logcat --pid=22648 since 2026-12-26T10:04:31.105Z (262 older lines left out)
every line: 12-26, pid 22648, left out below
13:07:10.646 23026 W libc    : Access denied finding property "vendor.mesa.virtgpu.kumquat"
13:07:10.646 23026 E MESA    : Failed to open rendernode: No such file or directory
```

Reddedilir:

- `UNSUPPORTED`: iOS'ta `source: notifications`

Ayrıntısı: [Loglar ve crash'ler](logs.tr.md), [Bir hatayı ayıklamak](../guides/debugging.tr.md).

### Kanıt

#### `record_session`

Olanı başka birinin görmesi gerektiğinde kullanın. `video` ve `report` bir testi, `flight` bir uygulamanın crash'ten önceki son saniyelerini, `timeline` ise ekranı, logu ve kareleri tek bir saatte saklar. `start` çağırın, adımları yapın, sonra `stop`; `bug` yalnızca `write` alır.

| araç             | ne yapar                                                                                                                                                                                                                                                                                                               | girdiler                                                                                                                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `record_session` | Kanıt saklar: ekranın videosu, tek bir HTML dosyasında bir test raporu, bir zaman çizelgesi bir uygulamanın bir crash'te ya da takılmada saklanan son saniyeleri, ya da testler başka yerde çalışırken cihazında hiçbir şey olmadan bir uygulamanın ne yaptığı; ya da bir issue açmadan önce okunacak bir sorun raporu | **`kind`**: `video`, `report`, `timeline`, `flight`, `measure`, `bug`; **`action`**: `start`, `stop`, `write`; `file`; `overwrite`; `maxSeconds`: `1800` (varsayılan); `dir`; `app`; `scenario`; `device` |

```json
{ "kind": "video", "action": "stop" }
```

```text
checkout.mp4: 7.4 s, 2 frames, 1080x2400, avc1
```

Reddedilir:

- `NOT_FOUND`: hiçbiri başlatılmamışken `stop`
- `DEVICE_CLAIMED`: bu cihazın bir kaydı zaten sürüyor
- `UNSUPPORTED`: runner'ı olmayan bir iPhone'da `flight` ve `timeline`

Ayrıntısı: [Kanıt](../guides/evidence.tr.md).

#### `capture_network`

Ekran bir hata gösterdiğinde hangi isteğin başarısız olduğunu ve ne döndüğünü görmek, istekleri bilerek düşürmek için kullanın. `har` kaydedilmiş bir dosyayı cihaz olmadan okur.

| araç              | ne yapar                 | girdiler                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `capture_network` | Uygulamanın HTTP trafiği | **`action`**: `paths`, `start`, `read`, `stop`, `mock`, `throttle`, `check`, `release`, `send`; `via`: `proxy`, `probe`, `packets`, `bytes`, `trace`, `dart`; `proxy`; `app`; `bodies`; `har`; `id`; `ids`; `path`; `shape`; `diff`; `after`; `contains`; `method`; `status`; `limit`; `save`; `overwrite`; `rules`; `add`; `rule`; `has`; `edit`; `timeoutMs`; `absent`; `count`; `from`; `unmatched`: `pass`, `fail`; `strict`; `throttle`; `device` |

```json
{ "action": "read", "har": "shop.har", "contains": "checkout" }
```

```text
3 of 3 that match, of 16 from shop.har; last id 9
bodies: 3 of 3 in the file; read with har and id gives one request whole
7 POST https://api.shop.test/v1/checkout 401 96 ms 55 B
8 POST https://api.shop.test/v1/checkout 500 2367 ms 75 B
9 POST https://api.shop.test/v1/checkout 201 96 ms 34 B
```

Reddedilir:

- `UNSUPPORTED`: o yol bu uygulamaya ulaşmıyor, probe'un bir release build'e ulaşmadığı gibi. İpucu ulaşanı söyler
- `CHECK_FAILED`: `check` öyle bir istek bulamadı
- `PERMISSION_REQUIRED`: [`--ask`](approvals.tr.md) ile, GET, HEAD ve OPTIONS dışında `send` ya da bir iPhone'da `via: proxy` ile `start` için kimse evet demedi

Ayrıntısı: [Ağ hatalarını ayıklamak](../guides/network.tr.md), [her işlem](network.tr.md), [Hangi yolu seçmeli](network-sources.tr.md#hangi-yolu-seçmeli).

### Uygulamanın içi

#### `inspect_app`

`read_screen`'in göremediği yerde kullanın: bir web view'ın sayfası (`web_`), bir React Native uygulamasının konsolu (`rn_`), hiçbir şey kurulu olmayan bir iPhone (`ax_`).

| araç          | ne yapar                                                                                                                                                                                                        | girdiler                                                                                                                                                                                                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inspect_app` | Bir uygulamanın içi: hata ayıklanabilir bir uygulamanın web görünümü, Metro üzerinden debug bir React Native uygulaması ya da imzalama olmadan, telefonun kendi erişilebilirlik servisiyle bir iPhone'un ekranı | **`action`**: `web_pages`, `web_elements`, `web_click`, `web_eval`, `web_measure`, `rn_targets`, `rn_logs`, `rn_reload`, `rn_dev_menu`, `ax_list`, `ax_press`; `app`; `page`; `selector`; `js`; `metro`: `localhost:8081` (varsayılan); `target`; `ms`: `3000` (varsayılan); `name`; `device` |

```json
{ "action": "web_click", "selector": "#pay" }
```

```text
clicked button "Pay"
```

Reddedilir:

- `NOT_FOUND`: sayfada eşleşen bir şey yok, `metro`'da yanıt veren bir Metro yok ya da uygulamada, bir release build'de olduğu gibi, incelenebilen bir web view yok
- `POLICY_DENIED`: `--locked` ile başlatılan bir sunucuda `web_eval`

Ayrıntısı: [Web görünümleri](web-views.tr.md), [Bir React Native uygulamasını test etmek](../guides/react-native.tr.md).

#### `debug_app`

Uygulama çöktüğünde, donduğunda ya da yanlış bir değer gösterdiğinde ve log nedenini söylemediğinde kullanın. `stacks` her thread'in şimdi ne yaptığını söyler. `break` bir breakpoint koyar: öteki araçlarla devam edin; ona varan çağrı çağrı yığınını ve değişkenleri döndürür. Duran bir uygulama `continue` ya da `detach` gelene kadar girdi almaz.

| araç        | ne yapar                                                                                                                                                                                                                | girdiler                                                                                                                                                                                        |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `debug_app` | Çalışan uygulamada bir hata ayıklayıcı: her thread'in çağrı yığını, bir satırda, bir fonksiyonda, bir throw'da ya da bir crash'te duruş, oradaki değişkenler, bir ifade ve adımlar. Android'de yalnızca çağrı yığınları | **`action`**: `stacks`, `break`, `clear`, `wait`, `variables`, `evaluate`, `over`, `into`, `out`, `continue`, `detach`; `at`; `when`; `hits`; `expression`; `frame`; `seconds`; `app`; `device` |

```json
{ "action": "variables" }
```

```text
in #0:
  ms: Double = 7
  end: Date = 2026-12-26 13:42:59 UTC
```

Reddedilir:

- `APP_STOPPED`: uygulama dururken ona dokunacak ya da onu okuyacak başka her araç
- `NOT_FOUND`: uygulamanın o satırda ya da o adda bir kodu yok
- `PERMISSION_REQUIRED`: `--ask` ile, `evaluate` ya da `when` ile `break` için kimse evet demedi: ikisi de uygulamanın içinde kod çalıştırır
- `UNSUPPORTED`: hata ayıklama için derlenmemiş bir uygulama, başka bir hata ayıklayıcının tuttuğu bir uygulama ya da Android'de `break`

Ayrıntısı: [Hata ayıklayıcı](debugger.tr.md), [Bir hatayı ayıklamak](../guides/debugging.tr.md).

### Ölçüm

#### `measure_performance`

Bir sayı için kullanın: `launch`, `scroll`, `frames`, `cpu`, `heap` ya da şu anın bir `snapshot`'ı. Çalıştırma saklanır; böylece `compare_performance` sonrakini yargılayabilir.

| araç                  | ne yapar                                                                                                                                                                                                         | girdiler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `measure_performance` | `metric` ile ölçer: açılış süresi, kayarken bir listenin kareleri, karelerin neden yavaş olduğu ve bir iPhone'un takılmaları, CPU zamanının nereye gittiği, bir heap dökümü ya da şu anki CPU, bellek ve kareler | **`metric`**: `snapshot`, `launch`, `scroll`, `frames`, `cpu`, `heap`; `app`; `cpuWindowMs`: `2000` (varsayılan); `also`: `threads`, `network`, `energy`, `anonMemory`, `startInfo`, `surface`, `battery`, `exits`, `size`; `batteryWindowMs`: `30000` (varsayılan); `scenario`; `remeasure`; `mode`: `cold` (varsayılan), `warm`, `hot`; `repeats`; `compile`: `speed`, `speed-profile`, `verify`; `trace`; `baselineProfile`; `probe`; `baseline`; `direction`: `up`, `down`; `swipes`; `x`; `y`; `selector`; `seconds`; `what`: `frames` (varsayılan), `hangs`, `xct_hitches`, `xct_launch`; `dsym`; `profile`: `java_hprof`, `heapprofd`; `device` |

```json
{ "metric": "launch", "repeats": 5 }
```

```text
measurement pm-efb30c97 (virtual device: relative, compare only with the same kind of device)
cold launch: 986 ms (COLD), 658 ms (COLD), 693 ms (COLD), 724 ms (COLD), 810 ms (COLD)
median: 724 ms, longest 986 ms
noise: this Mac was loaded
```

Reddedilir:

- `UNSUPPORTED`: runner'ı olmayan bir iPhone ya da öteki platformun bir ölçüsü
- `APP_NOT_RUNNING`: çalışan bir uygulamanın ölçümünde uygulama önde değil
- `TIMEOUT`: `baseline` ile, bu Mac'in yükü bir baseline'ın kaldırdığının üstünde kaldı. Hiçbir şey ölçülmedi

Ayrıntısı: [Performansı ölçmek](../guides/performance.tr.md), [Performans](perf.tr.md).

#### `compare_performance`

Bir değişiklikten sonra uygulamanın yavaşlayıp yavaşlamadığını bilmek için kullanın. İlk satırı `PASS`, `REGRESSION` ya da `INCONCLUSIVE` olur. Üç çalıştırmalık bir baseline ya da bir bütçe ister.

| araç                  | ne yapar                                                                 | girdiler                                                                                                                                                                                                                                  |
| --------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compare_performance` | Performans kapısı: saklanan çalıştırmalar, baseline'a ve bütçelere karşı | `action`: `compare` (varsayılan), `why`, `reference`, `budget`, `baseline`; `app`; `scenario`; `deviceClass`; `last`: `1` (varsayılan); `replace`; `kind`; `max`; `min`; `format`: `text` (varsayılan), `json`, `junit`; `dsym`; `device` |

```json
{ "action": "compare" }
```

```text
INCONCLUSIVE: dev.app idle: no baseline and no budget, so nothing judged it: keep one with compare_performance baseline
```

Bir kişinin yaptığı işler komut olarak kalır ve bir ajanın okuduğu listede yoktur: `appdyno perf dashboard`, `appdyno perf functions`, `appdyno perf prune` ve `appdyno compare-performance query`. `action` olarak bunlardan birini veren eski bir çağrı yine yanıtlanır.

Reddedilir:

- `NOT_FOUND`: henüz hiçbir çalıştırma saklanmadı. Önce ölçün

Ayrıntısı: [Kapı nasıl karar verir](../guides/performance.tr.md#kapı-nasıl-karar-verir).

### Yeniden oynatma

#### `run_flow`

Az önce yaptığınızı bir test olarak saklamak için kullanın. `record`, adımları öteki araçlarla yapın, sonra `file` ile `stop`. `run` tek bir dosyayı yeniden oynatır; `test` bir dosyayı ya da klasörü tek bir karara, [bir raporla](flow-runs.tr.md#bir-çalıştırma-ne-bırakır) çalıştırır. `devices` aynı anda 2 ile 4 arası cihaz alır.

| araç       | ne yapar                                                                                                                                                                             | girdiler                                                                                                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run_flow` | İşlemleri tekrarlanabilir bir test olarak kaydeder, onu modelsiz yeniden oynatır, bir klasör dolusunu tek bir karara çalıştırır, Maestro YAML olarak dışa aktarır ve onu içe aktarır | **`action`**: `record`, `stop`, `save`, `run`, `test`, `export`, `import`; `file`; `to`; `from`; `params`; `envFile`; `overwrite`; `iterations`; `remeasure`; `retries`; `tags`; `scenario`; `devices`; `device` |

```json
{ "action": "stop", "file": "flows/article.flow", "overwrite": true }
```

```text
stopped, and saved 4 steps to …/flows/article.flow

app org.wikipedia

stop
launch
tap text="Search"
type "Ağrı Dağı" id=search_text_view

to run it: run_flow run with file: "…/flows/article.flow"
```

Reddedilir:

- bir `run`'ın başarısız olan ilk adımı, kendi koduyla ve adımın numarasıyla. Teardown yine çalışır
- `PERMISSION_REQUIRED`: `--ask` ile, bir flow'un bu Mac'te komut çalıştıran `prepare` adımı için kimse evet demedi
- `NOT_FOUND`: `devices`'taki bir cihaz ne tutuluyor ne bağlı. Hiçbir şey çalışmadı
- `INVALID_ARGUMENT`: `overwrite` olmadan, yerinde duran bir dosyanın üstüne `import`. Hiçbir şey yazılmadı

Ayrıntısı: [Flow'lar](../guides/flows.tr.md), [Maestro'dan geçmek](../guides/move-from-maestro.tr.md), [Flow dosyaları](flow-files.tr.md), [Flow çalıştırmak](flow-runs.tr.md).

## Yalnızca bazı araçları listelemek

Bir istemci her oturumda bütün araç listesini okur. `--toolsets` ya da ortamındaki `APPDYNO_TOOLSETS`, bir sunucunun yalnızca adını verdiği grupları listelemesini sağlar:

```sh
appdyno mcp --toolsets core,network,perf
```

Boyutlar bir istemciye gönderilen listenin karakter sayısıdır; listenin tümü 36.324 karakterdir.

| grup       | araçlar                                                                                                                                                                                         | boyut  |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `core`     | `list_devices`, `use_device`, `read_screen`, `take_screenshot`, `check_element`, `tap_screen`, `swipe_screen`, `type_text`, `press_key`, `run_steps`, `answer_alert`, `launch_app`, `open_link` | 12.582 |
| `device`   | `manage_simulator`, `set_device`, `ask_person`, `show_mirror`                                                                                                                                   | 3.804  |
| `apps`     | `manage_app`, `transfer_files`, `send_push`, `inspect_app`                                                                                                                                      | 5.169  |
| `evidence` | `read_logs`, `check_screen`, `record_session`, `run_flow`, `debug_app`                                                                                                                          | 7.231  |
| `network`  | `capture_network`                                                                                                                                                                               | 3.291  |
| `perf`     | `measure_performance`, `compare_performance`                                                                                                                                                    | 4.302  |

Listenin tümü, açık `o200k_base` tokenizer'ıyla sayıldığında yaklaşık 8.700 token'dır. Bunun yaklaşık 8.200'ü modele verilir: başlıklar ve ipuçları istemci ve kişi içindir. Bazı istemciler daha azını yükler: önce araçların adlarını ve sunucunun yönergelerini, bir aracın sözlerini ise onu ararken okurlar.

Liste, her argümanın adının söylemediğini birkaç sözcükle söyler. Gerisi sorulduğu yerdedir:

- `appdyno <command> --help` her argümanı tam olarak anlatır.
- Yanlış biçimde verilen bir argüman, tam açıklamasıyla reddedilir.
- Bir koşulun değeri ya da bir tuş gibi yanlış bir sözcük, kabul edilenler sayılarak reddedilir.

Gruplar sunucu çalışırken değil, başlarken seçilir. MCP'nin 2026-07-28 sürümü her bağlantıda aynı araçları ister ve değişen bir listeyi her istemci okumaz.

Bir grup daha kısa bir listedir, bir izin değil: izinler sunucunun `--allow-` bayraklarıdır. Komut satırı, kütüphane ve `run_steps`, listede ne olursa olsun her araca ulaşır.

Bir [hedefin prompt'u](../guides/goals.tr.md) yalnızca çağırdığı her araç listelendiğinde sunulur. Her birinin istediği gruplar:

- `reproduce_bug`: `core`, `device`, `evidence` ve `network`
- `check_slowdown`: `device`, `evidence` ve `perf`
- `make_regression_test`: `core`, `device` ve `evidence`

## Ayrıntıların olduğu sayfalar

| sayfa                                                        | neyi yanıtlar                                                         |
| ------------------------------------------------------------ | --------------------------------------------------------------------- |
| [Yanıtlar ve hedefler](answers.tr.md)                        | ne döner, bir öğe nasıl bulunur, her ret kodu                         |
| [Ekranı okumak](screen.tr.md)                                | öğeler, ref'ler, native view'lar, resimler                            |
| [Erişilebilirlik denetimi](accessibility.tr.md)              | WCAG'ye göre neyin ölçüldüğü                                          |
| [Uygulamalar](apps.tr.md)                                    | başlatmak, kurmak, veri, izinler, fotoğraflar                         |
| [Push, bağlantılar ve uyarılar](push-and-links.tr.md)        | bir push neye ulaşır, bir bağlantıyı hangi uygulama açar              |
| [Cihaz ayarları](device-settings.tr.md)                      | her ayar ve nasıl geri konduğu                                        |
| [Ağ yakalama](network.tr.md)                                 | kurallarıyla her işlem                                                |
| [Bir yakalama istekleri nerede görür](network-sources.tr.md) | probe, proxy, trace                                                   |
| [Loglar ve crash'ler](logs.tr.md)                            | hangi cihazda ne okunduğu                                             |
| [Hata ayıklayıcı](debugger.tr.md)                            | çalışan bir uygulamanın çağrı yığınları, breakpoint'leri ve değerleri |
| [Simulator ve emulator'lar](virtual-devices.tr.md)           | başlatmak, hafifletmek, indirmek, paylaşmak                           |
| [Hemen yapılanlar](approvals.tr.md)                          | telefonun reddettikleri ve önce size soran `--ask`                    |

### Erişilebilirlik standartları

Bir denetim WCAG 2.2 AA'yı ya da adını verdiğiniz standardı ölçer: [Standartlar](accessibility.tr.md#standartlar).

### Kaydedilmiş cihaz parolası

Kaydettiğiniz bir parola kilitli bir telefonu açar ve onu hiçbir şey geri okumaz: [Kaydedilmiş cihaz parolası](device-settings.tr.md#kaydedilmiş-cihaz-parolası).

## Önce kişiye sorulanlar

Bunlar bir kişinin isteyebileceği bir şeyi hemen kaybettirir ve `--ask`'ın sorduğu şeylerdir. `--ask` yokken kimseye sorulmaz ve yanıt neyin geri alınamayacağını söyler. Telefonda `--allow-data-loss virtual` bunları reddeder. `--ask` ile güç kontrolleri, aramalar ve bazı bağlantılar da sorar: [Hemen yapılanlar](approvals.tr.md).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/approval.tr.dark.svg">
  <img src="../images/approval.tr.svg" alt="--ask ile: bir yapay zekâ ajanı bir uygulamanın verisini silmek ister. appdyno durur, çünkü bu veri kaybettirir, ve kişiye istemcinin kendi penceresinde sorar: uygulamayı, cihazı ve neyin kaybolacağını söyler. Kişi evet der; appdyno ancak o zaman veriyi siler ve ajana yanıt verir. Hayır derse ya da yanıt gelmezse hiçbir şey yapılmaz">
</picture>

Resim, `--ask` ile başlatılmış bir sunucuyu gösterir. Liste:

- `manage_app uninstall`: uygulama ve cihazda tuttuğu her şey
- `manage_app clear`: uygulamanın tuttuğu her şey; bu yüzden `run_flow` altında bir flow'un `fresh clear` satırı ve `clear` adımı da
- `transfer_files push`: uygulamanın şu an tuttuğu her şey; yerini klasördeki veri alır
- `manage_app revoke`: uygulamaya verilmiş bir izin, ve `reset_permission`: oturumun sonunda geri konan bir izin
- `manage_app grant`: yalnızca bir iPhone'da; orada `grant` izni "sor" durumuna sıfırlar ve kişinin daha önce verdiği yanıt kaybolur. Bir simulator'ınki ve Android'inki hiçbir şey kaybettirmez ve hiçbir şey sormaz
- `set_device keychain`: uygulamaların anahtar zincirinde tuttuğu her öğe
- `transfer_files prefs`: `value: null` ile bir anahtarı silmek; bir agent'ın sildiği, oturum sonunda geri konur
- `debug_app evaluate` ve `when` ile `break`: çağıranın uygulamanın içinde çalışan kodu; `--ask` ile her hata ayıklayıcı için bir kez sorulur

## Her platform neyi yapabilir

Bir platformun yapamadığı, `UNSUPPORTED` ve nedeniyle reddedilir. Bir cihaz bağlamak için: [bir Android telefon](../guides/android-phone.tr.md), [bir Android emulator](../guides/android-emulator.tr.md), [bir iPhone](../guides/iphone.tr.md), [bir iOS simulator](../guides/ios-simulator.tr.md).

| özellik                                               | Android                                                                         | simulator                                                                                              | iPhone                                                                     | iPhone, hiçbir şey kurulmadan                                          |
| ----------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| ses düğmeleri                                         | evet                                                                            | evet (geri okumanın yolu yok)                                                                          | runner                                                                     | giriş hizmetleri                                                       |
| bir uygulamanın verisini silmek                       | `pm clear`                                                                      | container'ını boşaltır                                                                                 | geliştirme imzalı uygulamalar                                              | geliştirme imzalı uygulamalar                                          |
| imzalamadan okuma                                     | gerek yok                                                                       | gerek yok                                                                                              | `inspect_app` `ax_list`: sözcükler ve id'ler                               | her okuma: resmin sözcükleri, dolaşımın id'leri                        |
| çalışan bir uygulamanın logu                          | logcat                                                                          | `log show`                                                                                             | log relay'i, ilk başlatma ya da okumadan beri                              | log relay'i, runner'la olduğu gibi                                     |
| her thread'in şimdi ne yaptığı (`debug_app` `stacks`) | hata ayıklanabilir build'ler: Kotlin ve Java (henüz bir cihazda çalıştırılmadı) | evet, uygulama çalışırken                                                                              | geliştirme imzalı uygulamalar (henüz bir telefonda çalıştırılmadı)         | geliştirme imzalı uygulamalar (henüz bir telefonda çalıştırılmadı)     |
| breakpoint'ler, değerler, adımlar (`debug_app`)       | hayır                                                                           | evet                                                                                                   | geliştirme imzalı uygulamalar (henüz bir telefonda çalıştırılmadı)         | geliştirme imzalı uygulamalar (henüz bir telefonda çalıştırılmadı)     |
| yerel görünümler (`read_screen` `views`)              | sistemin dökümü, probe yok                                                      | görünüm probe'u: `launch_app` `probe`                                                                  | hayır                                                                      | hayır                                                                  |
| uygulama verisini indirmek, değiştirmek               | hata ayıklanabilir build'ler                                                    | evet                                                                                                   | geliştirme imzalı uygulamalar                                              | geliştirme imzalı uygulamalar                                          |
| bir izni vermek, geri almak                           | `pm grant`, `pm revoke`                                                         | `simctl privacy`                                                                                       | sorulacak hale sıfırlar, sonra `answer_alert`                              | hayır: runner sıfırlar                                                 |
| bir izni hiç sorulmamışa döndürmek                    | geri alınır, iki bayrağı temizlenir, geri konur                                 | hayır                                                                                                  | hayır                                                                      |
| başlatma ortamı                                       | hayır: argümanlar intent extra'larıdır                                          | evet                                                                                                   | evet                                                                       | evet                                                                   |
| karanlık mod, metin, hareket, kontrast                | evet                                                                            | evet                                                                                                   | `devicectl`                                                                | `devicectl`                                                            |
| saydamlığı azaltma                                    | hayır: bulanıklıkları bir geliştirici seçeneğidir                               | evet                                                                                                   | `devicectl`                                                                | `devicectl`                                                            |
| animasyonlar                                          | evet                                                                            | hayır: `reduce_motion` kullanın                                                                        | hayır                                                                      | hayır                                                                  |
| dil                                                   | uygulama başına, API 33+; `app ""` ya da altında: bütün cihaz                   | uygulama başına; `app ""`: bütün simulator                                                             | uygulama başına, aracın başlattıkları; `app ""`: bütün telefon, Ayarlar'da | uygulama başına, aracın başlattıkları; `app ""`: hayır, runner ayarlar |
| Web Denetçisi, Otomatik Kilit, AssistiveTouch         | hayır                                                                           | hayır: Ayarlar'ında yok                                                                                | Ayarlar'da, runner ile                                                     | hayır, runner ayarlar                                                  |
| yavaş ağ                                              | emulator; bir telefonun indirmeleri, 13+                                        | hayır                                                                                                  | Xcode'un koşulları                                                         | Xcode'un koşulları                                                     |
| ısıl durum                                            | hayır                                                                           | hayır                                                                                                  | Xcode'un koşulları                                                         | Xcode'un koşulları                                                     |
| biyometri                                             | bir emulator'ın parmak izi                                                      | evet                                                                                                   | hayır: `devicectl` hiçbirini taklit etmez                                  | hayır                                                                  |
| uçak modu, Wi-Fi, mobil veri                          | evet, geri okunur                                                               | hayır: Mac'in ağını kullanır                                                                           | hayır                                                                      | hayır                                                                  |
| anahtar zinciri                                       | hayır: Android'de yok                                                           | boşaltılır, sayılır                                                                                    | hayır                                                                      | hayır                                                                  |
| katlanma duruşu                                       | katlanabilir bir cihaz, API 31+: listelediği her duruş, geri alınır             | iki ekranlı bir simulator (iPhone Duo, Xcode 27.1+): closed, half, open, geri alınır; diğerleri: hayır | hayır                                                                      | hayır                                                                  |
| gelen arama, SMS                                      | yalnızca emulator                                                               | hayır: telefon hizmeti yok                                                                             | hayır                                                                      | hayır                                                                  |
| pil seviyesi                                          | evet                                                                            | hayır: yalnızca bir tane çizer                                                                         | hayır                                                                      | hayır                                                                  |
| pil şarjı ve sağlığı, sensörler                       | yalnızca emulator                                                               | hayır                                                                                                  | hayır                                                                      | hayır                                                                  |
| bir aramayı yanıtlamak                                | yalnızca emulator                                                               | hayır                                                                                                  | hayır                                                                      | hayır                                                                  |
| proxy                                                 | evet, geri alınır                                                               | Mac'inkini izler                                                                                       | hayır: Wi-Fi ayarlarında                                                   | hayır: Wi-Fi ayarlarında                                               |
| bellek uyarısı                                        | uygulamanınkinin üstünde bir trim düzeyi                                        | oradaki her uygulama, çağrı başına bir                                                                 | `devicectl` (henüz bir telefonda çalıştırılmadı)                           | `devicectl` (henüz bir telefonda çalıştırılmadı)                       |
| sallamak                                              | bir emulator'ın ivmeölçeri                                                      | evet                                                                                                   | hayır: yalnızca elle                                                       | hayır: yalnızca elle                                                   |
| kitaplığa fotoğraf ve video                           | gönderilir, taranır, `restore`'da çıkarılır                                     | `simctl addmedia`, silme yok                                                                           | hayır                                                                      | hayır                                                                  |
| arka planda sonlandırma                               | `am kill`                                                                       | sürecinin SIGKILL'i                                                                                    | `devicectl` (henüz bir telefonda çalıştırılmadı)                           | `devicectl` (henüz bir telefonda çalıştırılmadı)                       |
| Doze, Pil Tasarrufu, standby kovası, arka plan        | evet, pille, geri konur                                                         | hayır                                                                                                  | hayır                                                                      |
| bir uygulamanın işlerini şimdi çalıştırmak            | `cmd jobscheduler run -f`                                                       | hayır                                                                                                  | hayır                                                                      |
| App Link'leri yeniden doğrulamak                      | API 31+, durumlar ve seçim geri konur                                           | hayır                                                                                                  | hayır                                                                      |
| bir uygulamanın hedef davranışları (`am compat`)      | debuggable bir uygulama, ya da bir userdebug build'de herhangi biri; geri konur | hayır                                                                                                  | hayır                                                                      |
| ekran boyutu ve yoğunluğu                             | evet, geri konur; ağı üzerinden değil                                           | hayır                                                                                                  | hayır                                                                      |
| sabit bir durum çubuğu                                | SystemUI'nin demo kipi, geri konur                                              | `simctl status_bar`, geri konur                                                                        | hayır                                                                      |

Kabloyla bağlı bir iPad, bir iPhone gibi kullanılır.

### Hiçbir şey kurulu olmayan bir iPhone

iOS 27 ve sonrasında bir iPhone, üzerinde runner olmadan çalışır. Ekranı resminden okunur ve ona telefonun kendi girdi hizmetleriyle dokunulur. Bunun değiştirdikleri:

- Bir okuma, runner'ın 0,1 s aldığı yerde yaklaşık 1,5 s sürer.
- `measure_performance`, `record_session` `flight` ile `timeline` ve ölçülen bir `run_flow` reddedilir.
- Yazma, telefonun bildirdiği klavye düzenine göre yapılır. Alanda sonra başka bir metin durursa yanıt bunu ve telefonda hangi düzene geçileceğini söyler.
- Okumadan sonra değişen bir ekrana dokunuş `STALE` ile reddedilmez.

`appdyno ios build`, [runner'ı](../guides/iphone.tr.md#runner) kurar. Hangi yolun kullanıldığını `list_devices` söyler: `drive: bare` ya da `drive: runner`.

### API 37'yi hedefleyen bir Android uygulaması

Böyle bir uygulama bu Mac'e ya da yerel ağa yalnızca `ACCESS_LOCAL_NETWORK` izniyle ulaşır. O olmadan istekleri askıda kalır; `measure_performance` `snapshot` ve `capture_network` 0 bayt sayar.

### Linux host'ta

Linux'ta appdyno yalnızca Android'i kullanır. Yalnızca bir Mac'in yaptığı, hostu adlandıran bir cümleyle `UNSUPPORTED` olarak reddedilir. Kılavuzu: [Linux'ta appdyno](../guides/linux.tr.md).

| istenen                                                                                                                                                                                                                                                                         | yanıt                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| bir iOS cihazı: bir simulator'ın ya da bir iPhone'un kimliğiyle `use_device`, `manage_simulator` `create`, havuz için iOS cihazları, bir Xcode projesinin `manage_app` `build_and_run` işi, `inspect_app` `ax_list` ve `ax_press`, `appdyno ios build`, `appdyno pair --device` | `iOS devices need a Mac; this host is Linux`                                                   |
| `show_mirror`, her eylemiyle, ve `appdyno mirror`                                                                                                                                                                                                                               | `the live window needs a Mac; this host is Linux`                                              |
| `appdyno hub`                                                                                                                                                                                                                                                                   | `the hub needs a Mac; this host is Linux`                                                      |
| ağacında hiç sözcük olmayan bir ekranın, resminden okunan sözcükleri                                                                                                                                                                                                            | okuma neden hiç olmadığını söyler: `reading a picture's words needs a Mac; this host is Linux` |

appdyno'nun ağ proxy'si ve `set_device` `certificate`, PATH'te `openssl` ister. `appdyno test share --zip` ise `zip` ister.
