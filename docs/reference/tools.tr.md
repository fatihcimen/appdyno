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
|                                     | `compare_performance` | çalıştırmaları bir baseline'a karşı denetlemek ya da saklanan bir trace'i sorgulamak            |
| [Yeniden oynatma](#yeniden-oynatma) | `run_flow`            | bir flow kaydetmek, modelsiz yeniden oynatmak, dışa aktarmak                                    |

Eski bir sürümden geliyorsanız: [1.2'den](../guides/upgrade-1.3.tr.md), [1.3'ten](../guides/upgrade-1.4.tr.md), [1.4'ten](../guides/upgrade-1.5.tr.md).

## Bir çağrı nasıl çalışır

- Bu sayfada _pencere_, bir cihazın `show_mirror`'ın, hub'ın ya da Mac uygulamasının açtığı canlı penceresidir.
- _Runner_, appdyno'nun bir iPhone'daki ya da simulator'daki yardımcı uygulaması, _ajan_ ise Android'deki yardımcısıdır. _Fixture_, appdyno'nun kendi test uygulaması `dev.appdyno.fixture`'dır.
- _Koşul_, appdyno'nun değiştirdiği ve geri koyduğu bir cihaz ayarıdır.
- _İzin listesi_, `--allow-devices`, `--allow-apps` ve `--allow-urls` seçeneklerinin bu sunucunun dokunmasına izin verdiği şeylerdir.

Hangi cihaz: `list_devices` ve `use_device` dışındaki her araç `device` alır; bir seri numarası ya da `use_device`'ın `as` ile verdiği ad. Hiçbirini vermeyen bir çağrı seçili cihazda çalışır. Seçili bir cihaz yoksa sunucunun `--device`'ını ya da bağlı tek cihazı alır. Tek bir çağrıda başka bir cihaz vermek seçili olanı değiştirmez.

Birkaç cihaz: bir oturum en çok 4 tane tutar. `as` ile `use_device`, seçili olanın yanında, sizin verdiğiniz kısa bir adla bir tane daha tutar ve `list_devices` onu `← held` diye işaretler.

Hangi sırayla: işlem yapan çağrılar geldikleri sırayla, birer birer çalışır. Birlikte gönderilen iki dokunuştan ikincisi, ilkinin bıraktığı ekranla karşılaşır; bu yüzden artık olmayan bir ref `STALE` ile reddedilir. Yalnızca okuyan çağrılar beklemez.

Sunucu, MCP'nin 2024-10-07 ile 2025-11-25 arasındaki sürümlerini ve 2026-07-28'i, stdio ve `--http` üzerinden konuşur. Araçlar hepsinde aynıdır.

## Her araç

Aşağıdaki girdiler her aracın şemasından okunur. Kalın bir girdi zorunludur. İki noktadan sonra girdinin aldığı değerler ya da varsayılanı gelir; varsayılan işaretlenir. İşlem yapan bir araçta `read`, yanıtın ekranın ne kadarını tutacağını seçer: değişeni (`diff`), tamamını (`full`) ya da hiçbirini (`none`). Bütün ekrandan fazlasını söyleyecek bir diff, bütün ekran olarak gönderilir: bir sayfanın paragrafları, değişen satırlarının söyleyeceğini daha az sözle söyler. Bir hedef, [Hedefler](#hedefler) bölümünün dediği gibi, bir `ref`, `x` ve `y` ya da bir `selector`'dır. Onu almayan bir eyleme verilen girdi, adı ve neyle geçtiği söylenerek `INVALID_ARGUMENT` ile reddedilir ve hiçbir şey yapılmaz: `watchMs` olmadan `strip`, onunla birlikte `file`, bir `transfer_files` `pull`'unda `key`, `read_logs` `notifications`'da `since`, bir `frames` ölçümünde `swipes`. `check_element` bir beklemeden sonra ekranla, `read: full` ile de her denetimden sonra ekranla yanıtlar.

### Cihazlar

| araç               | ne yapar                                                                                                                                                                                                                                                                     | girdiler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_devices`     | Bağlı telefonlar, simulator'lar ve emulator'lar: bu sunucunun hangilerini yönetebileceği, her birini kimin tuttuğu ve neyin engellediği; `selected` ile kullanılan cihaz: modeli, işletim sistemi sürümü, ekranı, ajan sürümü ve öndeki uygulama, bir iPhone'un hazırlığı da | `selected`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `use_device`       | Yönetilecek cihazı ve test edilen uygulamayı seçer                                                                                                                                                                                                                           | **`device`**; `as`; `app`; `share`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `set_device`       | Bir koşulu okur ya da ayarlar: karanlık mod, ekran yönü, sahte GPS konumu, pano, metin boyutu ya da yavaş ağ gibi; `value` olmadan okur                                                                                                                                      | **`name`**: `orientation`, `location`, `clipboard`, `dark_mode`, `text_size`, `reduce_motion`, `increase_contrast`, `bold_text`, `reduce_transparency`, `animations`, `locale`, `network`, `proxy`, `battery`, `airplane`, `wifi`, `mobile_data`, `fold`, `thermal`, `voiceover`, `color_filter`, `status_bar`, `liquid_glass`, `show_borders`, `standby`, `doze`, `battery_saver`, `standby_bucket`, `background`, `compat`, `display`, `sensor`, `web_inspector`, `auto_lock`, `assistive_touch`, `certificate`, `restore`, `preset`, `passcode`, `biometric`, `call`, `sms`, `keychain`, `memory_warning`, `shake`, `unlock`; `value`; `title`; `app`; `read`: `diff` (varsayılan), `full`, `none`; `device` |
| `manage_simulator` | Simulator'ları ve emulator'ları listeler, başlatır, oluşturur ve kapatır; iOS runtime'larını ve Android image'larını indirir                                                                                                                                                 | **`action`**: `list`, `boot`, `create`, `shutdown`, `systems`, `download`; `name`; `device`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

Ayrıntılar: [Bir cihazı paylaşmak](#bir-cihazı-paylaşmak), [Bir simulator ya da emulator başlatmak](#bir-simulator-ya-da-emulator-başlatmak), [Bir telefona ulaşmak](#bir-telefona-ulaşmak), [Bir cihazı eski haline getirmek](#bir-cihazı-eski-haline-getirmek), [Kablosuz bağlantılar, biyometri ve anahtar zinciri](#kablosuz-bağlantılar-biyometri-ve-anahtar-zinciri), [Yavaş bir ağ](#yavaş-bir-ağ), [Katlanma](#katlanma), [Diller](#diller), [Bir iPhone'un kendi koşulları, verisi ve izinleri](#bir-iphoneun-kendi-koşulları-verisi-ve-izinleri).

### Pencere

| araç          | ne yapar                                                                                      | girdiler                                                                                                                                     |
| ------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `show_mirror` | Cihazın, bir kişinin izleyip dokunabildiği canlı penceresi                                    | **`action`**: `open`, `close`, `status`, `stats`; `quality`: `auto` (varsayılan), `high`, `standard`; `wifi`: `false` (varsayılan); `device` |
| `ask_person`  | Kişiden bir aracın yapamadığını, örneğin Face ID'yi, yapmasını ister ve bitirene kadar bekler | **`reason`**; `timeoutS`: `300` (varsayılan); `device`                                                                                       |

Ayrıntılar: [Pencere ve hub](mirror.tr.md).

### Okuma

| araç              | ne yapar                                                                                                    | girdiler                                                                                                                                                                                                                                                 |
| ----------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read_screen`     | Ekranın öğeleri, her biri bir ref ile; `selector` ile eşleşen öğeler, durumları ve sınırlarıyla             | `selector`; `raw`; `views`; `device`                                                                                                                                                                                                                     |
| `check_element`   | Bir öğeyi denetler, geçti ya da kaldı; `timeoutMs` ile denetim tutana kadar bekler: tutmazsa `CHECK_FAILED` | `ref`; `selector`; `check`: `exists` (varsayılan), `absent`, `text`, `enabled`, `checked`, `selected`, `focused`, `moves`; `equals`; `expect`: `true` (varsayılan); `timeoutMs`: `0` (varsayılan); `read`: `diff` (varsayılan), `full`, `none`; `device` |
| `take_screenshot` | Ekranın bir görüntüsü ya da `watchMs` ile ekranda neyin hareket ettiği                                      | `points`; `width`; `watchMs`; `strip`; `file`; `overwrite`; `inline`; `ref`; `marks`; `device`                                                                                                                                                           |

Ayrıntılar: [Ekranı okumak](#ekranı-okumak), [Hedefler](#hedefler), [Ekran görüntüleri](#ekran-görüntüleri).

### İşlem

| araç           | ne yapar                                                                                                                            | girdiler                                                                                                                                                                                                                     |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tap_screen`   | Bir hedefe dokunur; `count: 2` çift dokunuş, `holdMs` uzun basıştır                                                                 | `ref`; `x`; `y`; `selector`; `count`; `holdMs`; `read`: `diff` (varsayılan), `full`, `none`; `device`                                                                                                                        |
| `swipe_screen` | Parmağı hareket ettirir: kaydırma, bir öğe ekrana gelene kadar kaydırma, sürükleme, pinch ya da birden çok parmağın serbest yolları | `direction`: `up`, `down`, `left`, `right`; `ref`; `x`; `y`; `selector`; `until`; `maxSwipes`; `distance`; `exact`; `to`; `durationMs`; `holdMs`; `scale`; `pointers`; `read`: `diff` (varsayılan), `full`, `none`; `device` |
| `type_text`    | Odaktaki alana ya da bir hedefe en çok 500 karakter yazar                                                                           | **`text`**; `ref`; `x`; `y`; `selector`; `replace`; `submit`; `read`: `diff` (varsayılan), `full`, `none`; `device`                                                                                                          |
| `press_key`    | Bir tuşa ya da düğmeye basar; `hide_keyboard` ekran klavyesini kapatır                                                              | **`key`**; `count`; `read`: `diff` (varsayılan), `full`, `none`; `device`                                                                                                                                                    |
| `run_steps`    | Tek çağrıda en çok 30 araç                                                                                                          | **`steps`**; `read`: `diff` (varsayılan), `full`, `none`; `device`                                                                                                                                                           |
| `answer_alert` | Açık sistem uyarısını okur ya da yanıtlar                                                                                           | `answer`; `read`: `diff` (varsayılan), `full`, `none`; `device`                                                                                                                                                              |

Ayrıntılar: [Bir işlem ne yanıtlar](#bir-işlem-ne-yanıtlar), [Adımlar, hareketler, uygulamalar ve ayarlar](#adımlar-hareketler-uygulamalar-ve-ayarlar), [Sistem uyarıları](#sistem-uyarıları).

### Uygulamalar

| araç             | ne yapar                                                                                                                                                                                 | girdiler                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `open_link`      | Bir bağlantıyı ya da bir Ayarlar sayfasını açar ya da bir uygulamanın açtığı bağlantıları listeler                                                                                       | `url`; `settings`; `links`; `verify`; `restart`; `read`: `diff` (varsayılan), `full`, `none`; `device`                                                                                                                                                                                                                                                                         |
| `launch_app`     | Uygulamayı başlatır ya da öne getirir; `restart` onu baştan başlatır                                                                                                                     | `app`; `restart`; `args`; `env`; `language`; `probe`; `read`: `diff` (varsayılan), `full`, `none`; `device`                                                                                                                                                                                                                                                                    |
| `manage_app`     | Uygulamaları ve izinlerini kurar, listeler, durdurur ve yönetir; bir projeyi derleyip çalıştırır                                                                                         | **`action`**: `list`, `state`, `install`, `uninstall`, `clear`, `grant`, `revoke`, `reset_permission`, `run_job`, `build_and_run`, `stop`, `suspend`, `resume`, `signal`, `await_exit`; `app`; `path`; `files`; `fresh`; `service`; `scheme`; `configuration`; `args`; `env`; `all`: `false` (varsayılan); `read`: `diff` (varsayılan), `full`, `none`; `background`; `device` |
| `transfer_files` | Bu Mac ile cihaz arasında dosya taşır: bir uygulamanın verisini dışarı ya da içeri, fotoğraf ve videoları galeriye; dosyalarını, tercihlerini ve veritabanlarını okur, bir tercihi yazar | **`action`**: `pull`, `push`, `media`, `list`, `prefs`, `sql`; `path`; `app`; `key`; `value`; `device`                                                                                                                                                                                                                                                                         |
| `send_push`      | Uygulamaya bir push bildirimi gönderir; `type` verilmezse bu cihazın neleri aldığını söyler                                                                                              | `app`; `type`; `title`; `body`; `image`; `data`; `payload`; `read`: `diff` (varsayılan), `full`, `none`; `device`                                                                                                                                                                                                                                                              |

Ayrıntılar: [Önce kişiye sorulanlar](#önce-kişiye-sorulanlar), [Push bildirimleri](#push-bildirimleri), [Bağlantılar](#bağlantılar), [Bellek uyarıları, sallamalar, fotoğraflar ve arka planda sonlandırılan bir uygulama](#bellek-uyarıları-sallamalar-fotoğraflar-ve-arka-planda-sonlandırılan-bir-uygulama).

### Denetim

| araç           | ne yapar                                                                                                                                                                         | girdiler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check_screen` | Ekranın tümünü denetler: WCAG'e göre erişilebilirlik bulguları, ekranın kaydedilmiş bir görüntüyle ya da bir Figma frame'iyle karşılaştırması, ya da o frame'in erişilebilirliği | **`check`**: `accessibility`, `visual`, `visual_baseline`, `accessibility_baseline`, `design`; `name`; `dir`; `tolerance`: `0.1` (varsayılan); `masks`; `types`: `contrast`, `elementDetection`, `hitRegion`, `sufficientElementDescription`, `dynamicType`, `textClipped`, `trait`, `imageContrast`, `duplicateLabel`; `maxIssues`: `50` (varsayılan); `standard`: `wcag22-aa`, `wcag21-aa`, `wcag20-aa`, `wcag22-aaa`; `settings`: `text`, `dark`, `contrast`, `bold`, `landscape`; `baseline`; `design`; `node`; `device` |
| `read_logs`    | Uygulamanın logu, gizli değerler saklanmış olarak; `source: crashes` ile crash, ANR ve çıkış raporları; `source: notifications` ile gönderdiği bildirimler (Android)             | `source`: `app` (varsayılan), `crashes`, `notifications`; `app`; `since`; `level`: `verbose`, `debug`, `info` (varsayılan), `warn`, `error`; `contains`; `limit`; `symbols`; `device`                                                                                                                                                                                                                                                                                                                                        |

`check_screen` `accessibility`, cihazın denetimlerinin gözlediklerini appdyno'nun kurallarıyla bir WCAG standardına göre değerlendirir: `standard` başkasını adlandırmadıkça `wcag22-aa`. İlk satırı ekranın WCAG bulgularını, başarısız olanları ve bir kişiye kalanları, ve standardın ölçütlerinden kaçı için bir kuralın çalıştığını sayar: `WCAG 2.2 AA, this screen: 3 failed, 1 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.` gibi. Ardından her bulgu için bir satır: başarısız için `F` ya da bir kişinin karar vereceği için `?`, kimliği, ölçütleri, ne kadar emin olduğu (`certain`, `likely`, `needs-human`), ölçülen değer ve kaynakta neyin aranacağı: `F k3m9 1.4.3 likely 1.6671:1 #C8C8C8 on #FFFFFF id/a11y_faint "Faint text"` gibi. Değerler başarısızlık yönüne kesilir, hiçbir zaman geçme yönüne yuvarlanmaz. Bir kuralın üçten fazla bulgusu, öğeleriyle tek satırdır; aynı yer bir kez, kaç kez olduğuyla yazılır, `at 540,500 ×12` gibi. Aynı yerde aynı şeyi söyleyen iki ya da üç bulgu, ilkinin kimliği ve kaç kez olduğuyla tek satırdır, `×2` gibi. Hiçbir öğe adlandırmayan ve yer vermeyen bir bulgu `no element` der. `also:` satırı Apple'ın ya da Android'in kendi yönergelerini ve iyi uygulamaları toplar; bunlar hiçbir zaman WCAG başarısızlığı değildir: `platform 1 (under 48 dp: id/a11y_small)` gibi. Listelenen başarısız bulguların her kuralı için bir `fix` satırı, değiştirilecek API'yi öğeyi çizen araç takımında adlandırır, `fix name: React Native accessibilityLabel` gibi, sözcükleri hiçbir zaman; her bulgunun `key`, `origin` ve `fix` alanları veridedir, [Bir bulgudan koda](../guides/evidence.tr.md#bir-bulgudan-koda) bunları anlatır. Son satır hiçbir kuralın denemediği ölçütleri listeler; onları bir kişinin denetlemesi gerekir. Kimlik, öğenin kendi düzeltmesinden sonra da aynı kalır: bir uygulamanın bir cihazdaki son taraması saklanır ve sonrakinin `since the last scan` satırı, ikisi aynı ekranın, standardın ve kural sürümünün olduğunda, hangi kimliklerin düzeldiğini, hâlâ başarısız olduğunu, yeni olduğunu ya da gittiğini söyler. `dir`, her ölçütün EN 301 549, Section 508 ve ADA karşılığıyla `scan.json`'u, `screen.png`'yi ve her bulgunun çerçevelenmiş bir kesitini saklar. `settings` ekranı her birinin altında, birer birer yeniden denetler: `text` 200 %'e en yakın boyutta (iOS'un AX3'ü, `accessibility-extra-large`; Android'in Android 14'ten başlayarak 2.0'ı, öncesinde 1.3), `dark` öteki yöne, `contrast` ve `bold` açık, `landscape` döndürülmüş. Her biri değişmeden önce, `set_device`'ın yazdığı gibi yazılır, denetiminden sonra ne olursa olsun geri konur ve geri okunur; daha önceki bir `set_device`'ın tuttuğu bir ayar, tuttuğu değere döner ve tutulmaya devam eder. Cihazın istendiği gibi okuduğu bir ayar değiştirilmez ve başka bir ayarın getirdiği bir ekran denetlenmez. Geri konamayan bir ayar taramayı orada bitirir ve yanıt `set_device restore` der. Yalnızca bir ayarın gösterdiği bir bulgu onu `issues[].variant`'ta adlandırır. `text` altında, büyük boyutta kesilen ama varsayılanda kesilmeyen bir metin, kaybolan bir denetim ya da metin ve yalnızca orada üst üste gelen iki öğe 1.4.4'e sayılır; çerçevesi büyümeyen bir metin de bir kişiye kalarak sayılır. `landscape` altında, cihaz döndürülmüşken dikey yerleşimde kalan bir uygulama, zorunlu olabileceği için bir kişiye kalır (1.3.4). `contrast`, `bold` ve `dark` altında, uygulama penceresinin piksellerinin 0,1 %'inden azını değiştiren bir ayar, bir kişiye kalan bir iyi uygulamadır. `increase_contrast` açıkken kaybolan bir kontrast bulgusu bunu söyler ve yine varsayılan ayarda değerlendirilir. `settings:` satırı her birinin nasıl bittiğini ve neyin geri konduğunu söyler; `sweep` de aynısını tutar. Bir tarama, kendinden önce gönderilen işlemleri bir işlem gibi bekler; değiştirdiği hiçbir şey değişmiş kalmadığından istemcisinin önce sorması gerekmez. iOS'ta sistemin denetimi çalışırken metin boyutunu değiştirebilir: bıraktığı değer her denetimden sonra geri ayarlanır ve söylenir. `baseline`, bir ekibin kabul ettiği bulguları ve muafiyetlerini tutan, deponun sakladığı bir dosyayı adlandırır: yanıt o zaman yalnızca ona göre yeni olan bulguları listeler; `against` satırı onları, bildikleri ve muafiyetlerinin geçirdikleriyle birlikte sayar, içindekilerden düzelenleri ve günü geçen muafiyetleri adlandırır; her bulgunun `baseline`'ı `new`, `known` ya da `waived` der. `baseline` ile `accessibility_baseline`, ekranın tuttuğunu sunucunun yazdığı klasörlerin içindeki o dosyaya yazar; orada olup baseline olmayan bir dosya reddedilir, üzerine yazılmaz. Dosyanın ne tuttuğunu [Erişilebilirlik baseline'ı](../guides/accessibility-baseline.tr.md) anlatır. `settings` ile yalnızca bir ayarın gösterdiği bir bulgu, o ayarla yalnızca adıyla eşleştirilir; böylece bir dosya açık ve karanlık temalı telefonda aynı okunur. Denetim, ekranı öncesinde ve sonrasında okur. Denetim sürerken ekran değiştiyse, örneğin uygulamanın bir sheet'i üstüne geldiyse, 3 s'den kısa süren bir denetim şimdiki ekranda bir kez daha çalışır; daha uzun sürmüş birinin yanıtı ekranın değiştiğini ve bulgularının, adlandırdıkları öğelere göre, iki ekrandan hangisine ait olduğunu söyler. [Erişilebilirlik standartları](#erişilebilirlik-standartları) neyin ölçüldüğünü ve neyin bir kişiye kaldığını söyler. `design` ile ekran yerine o tasarımın frame'ini aynı kurallarla değerlendirir ve hiçbir ekranı denetlemez: [Bir tasarımın erişilebilirliği](../guides/evidence.tr.md#bir-tasarımın-erişilebilirliği). `check_screen` `design` ekranı bir tasarımın frame'iyle karşılaştırır ve `dir` farkların resimlerini saklar: [Bir tasarıma karşı](../guides/evidence.tr.md#bir-tasarıma-karşı).

Ayrıntılar: [Loglar ve crash'ler](#loglar-ve-crashler), ve `check_screen` için [Kanıt](../guides/evidence.tr.md) rehberi.

### Kanıt

| araç              | ne yapar                                                                                                                                                                                                                                                                                                               | girdiler                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `record_session`  | Kanıt saklar: ekranın videosu, tek bir HTML dosyasında bir test raporu, bir zaman çizelgesi bir uygulamanın bir crash'te ya da takılmada saklanan son saniyeleri, ya da testler başka yerde çalışırken cihazında hiçbir şey olmadan bir uygulamanın ne yaptığı; ya da bir issue açmadan önce okunacak bir sorun raporu | **`kind`**: `video`, `report`, `timeline`, `flight`, `measure`, `bug`; **`action`**: `start`, `stop`, `write`; `file`; `overwrite`; `maxSeconds`: `1800` (varsayılan); `dir`; `app`; `scenario`; `device`                                                                                                                                                                                                                                              |
| `capture_network` | Uygulamanın HTTP trafiği                                                                                                                                                                                                                                                                                               | **`action`**: `paths`, `start`, `read`, `stop`, `mock`, `throttle`, `check`, `release`, `send`; `via`: `proxy`, `probe`, `packets`, `bytes`, `trace`, `dart`; `proxy`; `app`; `bodies`; `har`; `id`; `ids`; `path`; `shape`; `diff`; `after`; `contains`; `method`; `status`; `limit`; `save`; `overwrite`; `rules`; `add`; `rule`; `has`; `edit`; `timeoutMs`; `absent`; `count`; `from`; `unmatched`: `pass`, `fail`; `strict`; `throttle`; `device` |

Ayrıntılar: [Simulator'da ağ](#simulatorda-ağ), [appdyno'nun ağ proxy'si](#appdynonun-ağ-proxysi), [Bir Android uygulamasında probe](#bir-android-uygulamasında-probe) ve `record_session` ile `inspect_app` için [Kanıt](../guides/evidence.tr.md) rehberi: bir `video` yalnızca `start` ve `stop` alır.

### Uygulamanın içi

| araç          | ne yapar                                                                                                                                                                                                        | girdiler                                                                                                                                                                                                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inspect_app` | Bir uygulamanın içi: hata ayıklanabilir bir uygulamanın web görünümü, Metro üzerinden debug bir React Native uygulaması ya da imzalama olmadan, telefonun kendi erişilebilirlik servisiyle bir iPhone'un ekranı | **`action`**: `web_pages`, `web_elements`, `web_click`, `web_eval`, `web_measure`, `rn_targets`, `rn_logs`, `rn_reload`, `rn_dev_menu`, `ax_list`, `ax_press`; `app`; `page`; `selector`; `js`; `metro`: `localhost:8081` (varsayılan); `target`; `ms`: `3000` (varsayılan); `name`; `device` |

### Ölçüm

| araç                  | ne yapar                                                                                                                                                                                                         | girdiler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `measure_performance` | `metric` ile ölçer: açılış süresi, kayarken bir listenin kareleri, karelerin neden yavaş olduğu ve bir iPhone'un takılmaları, CPU zamanının nereye gittiği, bir heap dökümü ya da şu anki CPU, bellek ve kareler | **`metric`**: `snapshot`, `launch`, `scroll`, `frames`, `cpu`, `heap`; `app`; `cpuWindowMs`: `2000` (varsayılan); `also`: `threads`, `network`, `energy`, `anonMemory`, `startInfo`, `surface`, `battery`, `exits`, `size`; `batteryWindowMs`: `30000` (varsayılan); `scenario`; `remeasure`; `mode`: `cold` (varsayılan), `warm`, `hot`; `repeats`; `compile`: `speed`, `speed-profile`, `verify`; `trace`; `baselineProfile`; `probe`; `baseline`; `direction`: `up`, `down`; `swipes`; `x`; `y`; `selector`; `seconds`; `what`: `frames` (varsayılan), `hangs`, `xct_hitches`, `xct_launch`; `dsym`; `profile`: `java_hprof`, `heapprofd`; `device` |
| `compare_performance` | Performans kapısı: saklanan çalıştırmalar, baseline'a ve bütçelere karşı; `query` ile saklanan bir trace'ten, SQL ya da adıyla bir tablo                                                                         | `action`: `compare` (varsayılan), `why`, `reference`, `budget`, `baseline`, `dashboard`, `functions`, `prune`, `query`; `limitGb`; `dryRun`; `from`; `to`; `app`; `scenario`; `deviceClass`; `last`: `1` (varsayılan); `replace`; `kind`; `max`; `min`; `format`: `text` (varsayılan), `json`, `junit`; `dsym`; `trace`; `sql`; `table`; `limit`: `50` (varsayılan); `device`                                                                                                                                                                                                                                                                          |

Ayrıntılar: [Performans ölçümü](perf.tr.md) ve [Performansı ölçmek](../guides/performance.tr.md) rehberi.

### Yeniden oynatma

| araç       | ne yapar                                                                                                                                                            | girdiler                                                                                                                                                                                               |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `run_flow` | İşlemleri tekrarlanabilir bir test olarak kaydeder, onu modelsiz yeniden oynatır, bir klasör dolusunu tek bir karara çalıştırır ve Maestro YAML olarak dışa aktarır | **`action`**: `record`, `stop`, `save`, `run`, `test`, `export`; `file`; `to`; `from`; `params`; `envFile`; `overwrite`; `iterations`; `remeasure`; `retries`; `tags`; `scenario`; `devices`; `device` |

`run_flow` `test`, bir `.flow` dosyasını ya da onlardan oluşan bir klasörü, `appdyno test` gibi, seçili cihazda çalıştırır ve [çalıştırmanın raporunu](../guides/flows.tr.md#bir-çalıştırmanın-raporu) `to` ile adlandırılan klasöre yazar; verilmezse `appdyno-artifacts` klasörüne. `verdict.txt` satırlarıyla yanıt verir; verisinde `verdict`, `record` ve `page` yolları ile `failed` olan dosyalar, `notRun` içinde de açılmayan bir cihazın çalışmasını engellediği dosyalar bulunur. Başarısız olan bir çalıştırma bir yanıttır, reddedilmiş bir çağrı değildir. `tags`, içlerinden birini taşıyan dosyaları seçer; `retries` başarısız bir dosyayı yeniden çalıştırır.

`run_flow` `test` ve `run`, `devices` alır: seri numaralarıyla ya da `use_device`'ın verdiği adlarla ikiden 4'e kadar cihaz; henüz tutulmayan bağlı bir cihaz, bir aracın `device`'ının tuttuğu gibi tutulur. Dosya ya da klasör her birinde aynı anda, sunucunun her biri için kendi oturumunda çalışır; seçili cihaz seçili kalır. `test`, çalıştırmanın kararıyla, ardından cihaz başına bir satırla, örneğin `android (emulator-5554): FAIL: 0 passed, 0 flaky, 1 failed`, sonra `verdict.txt` satırlarıyla yanıt verir; çalıştırmanın raporu tektir, `to` ile adlandırılan klasördedir, her cihazın bıraktığı da onun adını taşıyan bir klasördedir. `run`, `passed on 2 devices` ve cihaz başına bir satırla yanıt verir; herhangi birinde başarısız olduysa her cihazın satırı ve neyde başarısız olduğuyla reddedilir. Ne tutulan ne de bağlı olan bir cihaz, tutulanlar sayılarak `NOT_FOUND` ile, iki kez verilen bir cihaz da `INVALID_ARGUMENT` ile, hiçbir şey çalışmadan reddedilir. Ölçülen bir çalıştırma, `iterations`, `remeasure` ya da `scenario` ile, `devices` ile birlikte reddedilir: aynı anda iki ölçüm birbirinin sayılarını bozar; `--update-baselines` ile başlatılmış bir sunucudaki çalıştırma da reddedilir, çünkü iki cihaz tek bir baseline yazar. Kendi sürecinde bir çalıştırma komut satırının işidir: `appdyno test --device`, lane'leri için de `--parallel`.

`run_flow` `run`, bir flow'un setup'ını adımlarından önce, teardown'unu adımlarından sonra çalıştırır; başarısız olan bir teardown, adımların geçtiği söylendikten sonra `CHECK_FAILED` ile reddedilir. Bir `prepare` adımı bir projenin kendi komutunu bu Mac'te çalıştırır; bu yüzden her seferinde önce kişiye sorar, `--allow-build` ile başlatılmış bir sunucu ise sormadan çalıştırır. Bir kayıt, adımı olan her işlem için bir adım yazar: bunların arasında `to` ile bir `swipe_screen` için `drag`, bir `send_push` için `push`, bir `set_device` `orientation` ve `clipboard` için `setting orientation` ve `clipboard`, bir `inspect_app` `web_click` için `web_click`, bir `check_screen` `accessibility` için de `audit` vardır. `scale` ya da `pointers` ile bir `swipe_screen` ve bir `inspect_app` `web_eval` için ise yeniden oynatmanın durduğu `unrecorded` yazar. Biçim ve kaydedilen her işlemin neye dönüştüğü [Flow'lar](../guides/flows.tr.md) sayfasındadır.

## Yalnızca bazı araçları listelemek

Bir istemci her oturumda araç listesinin tümünü okur. `--toolsets` ile ya da ortamında `APPDYNO_TOOLSETS` ile başlatılan bir sunucu, yalnızca adı verilen grupları listeler; gruplar virgülle ayrılır: `appdyno mcp --toolsets core,network,perf`. Verilmezse her aracı listeler. Hiçbir grubun adı olmayan bir sözcük reddedilir ve sunucu başlamaz. Boyutlar, istemciye gönderilen listenin karakter sayısıdır; listenin tümü 46.690 karakterdir.

| grup       | araçlar                                                                                                                                                                                         | boyut  |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `core`     | `list_devices`, `use_device`, `read_screen`, `take_screenshot`, `check_element`, `tap_screen`, `swipe_screen`, `type_text`, `press_key`, `run_steps`, `answer_alert`, `launch_app`, `open_link` | 16.297 |
| `device`   | `manage_simulator`, `set_device`, `ask_person`, `show_mirror`                                                                                                                                   | 5.522  |
| `apps`     | `manage_app`, `transfer_files`, `send_push`, `inspect_app`                                                                                                                                      | 6.636  |
| `evidence` | `read_logs`, `check_screen`, `record_session`, `run_flow`                                                                                                                                       | 7.738  |
| `network`  | `capture_network`                                                                                                                                                                               | 4.296  |
| `perf`     | `measure_performance`, `compare_performance`                                                                                                                                                    | 6.256  |

Bir grup daha kısa bir listedir, bir izin değildir. Bir sunucunun ne yapabileceğini `--allow-` seçenekleri söyler. [Komut satırı](cli.tr.md) ve [kütüphane](library.tr.md), ne listelenmiş olursa olsun her araca ulaşır; `run_steps` ise `run_steps` ve `run_flow` dışında her araca. Sunucunun yönergeleri yalnızca sunduğu araçların ve prompt'ların adını anar; bu yüzden daha kısa bir liste onları da kısaltır.

Bir [hedefin prompt'u](../guides/clients.tr.md#hedefler) yalnızca adımlarının çağırdığı her araç listelendiğinde sunulur; bu yüzden daha kısa bir liste bunlardan daha azını sunar. Her biri şu grupları ister:

- `reproduce_bug`: `core`, `device`, `evidence` ve `network`
- `check_slowdown`: `device`, `evidence` ve `perf`
- `make_regression_test`: `core`, `device` ve `evidence`

## Bir işlem ne yanıtlar

Bir işlem durulmuş ekranla yanıt verir. `settled`, ekranın bekleme süresi boyunca durgun kaldığı anlamına gelir. `changed`, ekranın işlemden öncekinden düzende ya da metinde farklı olduğu anlamına gelir; farka işlemin yol açtığını söylemez. iOS'ta bir popover menüsünün bir öğesine dokunuş, popover gidince yanıtlanır: önce çevresi gider, popover bir süre daha çizilir ve öğenin açtığı şey ondan sonra gelir. Ekranın yarısını ya da daha fazlasını kaplayan ve en fazla iki şey adlandıran bir web view, sayfasından önceki bir yer tutucu ya da ağaca henüz girmemiş bir sayfa gibi, onu getiren dokunuştan, bağlantıdan ya da launch'tan sonraki 10 sn'ye kadar sayfası için izlenir; önceden böyle bir web view gösterilmediyse ya da öncekinin bir sayfası varsa, bir makaledeki bağlantıyla sonrakine geçildiğinde olduğu gibi. Yanıt o sayfadır; sayfa o zamana kadar gelmediyse yanıt `the web page was still loading` der ve settled değildir. Android'de bir bağlantı ve bir açılış, sayfalarına bir web view'un sınıfını veren Android'in kendi web view'u, Chrome'unki ve GeckoView'unki için böyle bekler: GeckoView sayfasını ağaca çubuğundan bir an sonra koyar, onu kullanan bir tarayıcının API 37 emulator'ında yaptığı gibi: bir oturumun 130 ile 133 arası okumaları paragraflarını listeledi. Orada agent'ın cihazda durulttuğu bir dokunuş durulduğu gibi yanıtlanır ve sayfası gelmediyse `the web page was still loading` der. Bir paragrafı olan sayfa, bir podcast bölümünün notları gibi başka hiçbir şey adlandırmasa da gelmiştir. Bir web view'da öncekinin yerine başka bir sayfa yükleyen bir dokunuş, sitesindeki bir bağlantının yaptığı gibi, değişen satırlarıyla değil, bir gezinmenin yanıtlandığı gibi bütün ekranla, paragrafları okunmuş olarak yanıtlanır: web view sayfasını başlığıyla adlandırdığında, Android'inki gibi; hiçbirini adlandırmayan Safari'ninkinde değil.

Bir açılış ya da bir bağlantı da aynı biçimde, okumalarla, ekranının 200 ms durgun kalmasını bekler: en çok 3 s, bir bağlantı 5 s. iOS'ta ekrandaki bir spinner, bir işleminkini tuttuğu gibi bu beklemeyi de tutar; böylece yüklenen bir ekran, yüklediğiyle yanıtlanır. Hiç durmayan bir spinner'ı yanıtın ilk satırı, ekranın hâlâ değişiyor olabileceğini söylemek yerine adlandırır, `(a spinner kept turning)` gibi; spinner'ın bir id'si ya da etiketi varsa onunla. Kendi kendine kıpırdayan, ekranın yarısından küçük bir bölüm, bir uygulamanın ilk ekranındaki bir carousel gibi, okumalar geri kalan durgunken yalnızca o bölümün 1 s boyunca kıpırdadığını görünce bu beklemeyi artık tutmaz: yanıt `settled` olur ve ilk satırı bölümü adlandırır, `(moving: promo_slide at y 162-182)` gibi. Kıpırdayan iki bölüm ya da ekranın yarısından büyük bir bölüm eskisi gibi beklenir ve bir açılışın bir bölüm hakkında öğrendiği sonraki işleme kalmaz. Android'in okumaları böyle bir bölümü zaten dışarıda bırakır.

Ekranı durgunlaştığında hiçbir şey listelemeyen bir açılış, bir React Native uygulamasının kodu yüklenirken olduğu gibi, ilk içeriği için 3 s daha izlenir ve onunla yanıtlanır. Hiçbiri gelmediyse, gösterdiği her şeyi kendisi çizen bir oyun ya da bir canvas gibi, yanıt `the screen lists nothing after 3 s: its content may be still to come, or the app draws it itself, as a game or a canvas does; read_screen again, or take_screenshot` der; beklediği yalnızca bu izlemedir.

Hiçbir şey değişmediyse yanıt "no change seen in N ms; if a slow reaction is expected, use check_element with timeoutMs" der; listelediği ekran işlemden önce değişmişse "no change seen in N ms after the action: the screen changed before it" der. Kendi sürüklemeleri arasında neyi kaydırdığını okuyan bir işlem, `distance` ve `exact` ile bir `swipe_screen` gibi, ekranı onlarla değiştirmiştir ve ikisini de söylemez.

Probe ile bir yakalama çalışırken bir yanıt, eylemin başlattığı istekleri de id'leriyle, başarısız olanları ve birden çok kez yaptığı bir isteği de adlandırır: [Bir eylemin başlattığı istekler](#bir-eylemin-başlattığı-istekler).

### Yapılandırılmış yanıt

Her yanıtın `structuredContent`'i, özetin yanında metninin tamamını `text` olarak taşır, çünkü bir istemci iki kısımdan yalnızca birini gösterebilir; yapılan iş (`done`) metnin ilk sözleridir ve metin onu tuttuğunda `structuredContent`'e konmaz. Başarısız bir çağrı, metni `code` ile başlayıp `hint` ile biten bir `isError` yanıtıdır, ikisi `structuredContent`'te de vardır; başarısız bir işlem de dokunuşunun gidip gitmediğini söyler (`dispatched`).

Bir işlem, kimsenin görmediği bir ekrana dokunmadan önce onu okur ve kilitli bir telefonda `DEVICE_LOCKED` ile reddedilir. Bir isteğin iptali cihaza ulaşır ve uzun işlemler ilerleme bildirir.

### Önde başka bir uygulama varsa

Bir yanıt, uygulama önden kendiliğinden çıktığında önde olmadığını söyleyerek uyarır ve öndeki uygulamayla beklenen uygulamayı adlandırır; onu bilerek bırakan bir tuştan, bir Ayarlar sayfasından, başka bir uygulamanın başlatılmasından ya da bir durdurmadan sonra uyarmaz. `read: none` ile, sözcüklerle ya da bir ref ile yapılan bir dokunuş da hedefini bulan okumaya bakarak böyle uyarır. Uygulama öndeyken başlayıp başka bir uygulamayı öne getiren bir işlem, Safari'de açtığı bir bağlantı gibi, hangi uygulamanın öne geldiğini söyler.

**Başarısız bir işlem bir şeye dokunup dokunmadığını söyler.** Yanıtı "no touch was sent", "the touch was sent" ya da yanıt vermeyi bırakan bir cihaz için "the touch may have been sent: read the screen before trying again" ile biter ve bir istemcide `dispatched` vardır: `true`, `false` ya da `unknown`. Orada olmayan bir hedef ve cihazın bir reddi her dokunuştan önce gelir; listesi biten bir kaydırma ise önce kaydırma hareketini yapmıştır, ve bir hedefe yapılan, orada bir alan bulamayan yazma da odak için önce ona dokunmuştur, bu yüzden dokunuşu gönderilmiş olabilir. Bir işlemden sonraki okuma da, karanlık bir ekranda ya da donmuş bir uygulamada, başarısız olabilir: işlem gitmiştir, bu yüzden o yanıt, başka ne derse desin, dokunuşun gönderilmiş olabileceğini söyler.

**Bir dokunuş önce bakar.** Son işlemden bu yana ve 20 s'den kısa süre önce bir okuma yapılmadıysa her işlem ekranı okur, çünkü bir telefon son dokunuştan yaklaşık bir dakika sonra kendini kilitler ve kör bir kaydırma bir kilit ekranından Spotlight'ı açabilir. Yalnızca okuma olmayan yerde bir okumaya mal olur. Reddedilen bir okuma dayanacak bir şey bırakmaz, bu yüzden bir sonraki dokunuş yeniden okur. Bu 20 s içinde açıkken kilitlenen bir ekrana yine dokunulur; kararan birini ajan reddeder; Android'de ekran sonra uyandırılır ve dokunuş yeniden gönderilir, kilit kalırsa `DEVICE_LOCKED` ile reddedilir.

**Kilitli bir telefon `DEVICE_LOCKED` ile reddedilir**; okumalar da dokunuşlar da. Android'de bu, bir uyandırma ve bir kapatmadan sonra yerinde kalan bir keyguard'dır. Parolası olmayan bir iPhone, üç kereye kadar denenen bir başlatmayla açılır ve uygulama geri gelir; [parolası olmayan bir telefon](#kaydedilmiş-cihaz-parolası) bunu anlatır. Parolası olan ve hiçbiri [kayıtlı](#kaydedilmiş-cihaz-parolası) olmayan bir iPhone okumayı `devicectl device info lockState` ile reddeder; hiçbir şey kurulmadan sürülen bir iPhone bunu, telefonun önde `com.apple.AccessibilityUIServer` gösterdiği aydınlık kilit ekranında da karanlık ekranında olduğu gibi yapar. Neyin çalıştırıldığı [Araçlar nasıl test edildi](tools-tested.tr.md#kilitli-bir-telefon) sayfasındadır.

### Ret kodları

Reddedilen bir çağrının `code` değeri bunlardan biridir ve `hint` sonra ne yapılacağını söyler. `TIMEOUT`, `DEVICE_GONE` ve `AGENT_UNAVAILABLE` bir kez daha denemeye değer, çünkü cihaz bir sonraki sefer yanıt verebilir; ötekiler bir şey değişene kadar aynı biçimde başarısız olur. Kütüphane bunları `ErrorCode` olarak dışa verir; her birinin hattaki numarası [Protokol](protocol.tr.md#hatalar) sayfasındadır.

| kod                      | anlamı                                                                                                                                                        | ne yapılır                                                                                                                                                                                                                                                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TIMEOUT`                | cihaz zamanında yanıt vermedi ya da çağrı cihazdaki sırasını 5 dakika bekledi                                                                                 | dokunuş gitmiş olabileceği için ekranı okuyun, sonra bir kez daha deneyin                                                                                                                                                                                                                                                                      |
| `CANCELLED`              | istemci çağrıyı iptal etti                                                                                                                                    | ekranı okuyun: dokunuş gitmiş olabilir                                                                                                                                                                                                                                                                                                         |
| `DEVICE_GONE`            | cihazın bağlantısı kesildi ya da cihaz yanıt vermeyi bıraktı                                                                                                  | bir kez daha deneyin; hâlâ orada olup olmadığını `list_devices` söyler                                                                                                                                                                                                                                                                         |
| `AGENT_UNAVAILABLE`      | appdyno'nun cihazdaki yardımcısına, ajana ya da runner'a ulaşılamadı                                                                                          | bir kez daha deneyin                                                                                                                                                                                                                                                                                                                           |
| `AGENT_CONFLICT`         | bir Android cihazı başka bir UI otomasyon aracı tutuyor ya da onun ajanını başka bir süreç kullanıyor                                                         | yanıt onu ve nasıl durdurulacağını söyler; `--takeover` ile başlatılan bir sunucu onu kendisi durdurur                                                                                                                                                                                                                                         |
| `AGENT_VERSION_MISMATCH` | cihazdaki yardımcı ya da burada derlenmiş olan, bu appdyno'dan başka bir sürümdür                                                                             | hangisi olduğunu ipucu söyler: onu yeniden derleyin ya da onu kullanan süreci güncelleyin veya kapatın                                                                                                                                                                                                                                         |
| `UNSUPPORTED`            | bu cihaz ya da platform bunu yapamaz                                                                                                                          | yerine kullanılabilecek bir şey varsa ipucu onu söyler                                                                                                                                                                                                                                                                                         |
| `PERMISSION_REQUIRED`    | bir kişiyi bekler: veri kaybettiren bir işlem, güç kontrolleri, bir derleme, soran bir bağlantı ya da cihazda yalnızca bir kişinin yanıtlayabileceği bir soru | bir kişi yanıtlar ya da önceden izin verir: [Önce kişiye sorulanlar](#önce-kişiye-sorulanlar)                                                                                                                                                                                                                                                  |
| `NOT_FOUND`              | hedefle hiçbir şey eşleşmiyor ya da o adda bir uygulama ya da dosya yok                                                                                       | bir dokunuşun yanıtı ekranı şimdiki haliyle gösterir; uygulamaları `manage_app` `list` adlandırır                                                                                                                                                                                                                                              |
| `NO_FOCUS`               | yazılacak bir metin var ama hiçbir alan odakta değil                                                                                                          | önce alana dokunun ya da onu hedef olarak verin                                                                                                                                                                                                                                                                                                |
| `APP_NOT_RUNNING`        | uygulama çalışmıyor ya da işlemin altında öldü                                                                                                                | yanıt neden öldüğünü son log satırlarıyla söyler; `launch_app` onu yeniden başlatır                                                                                                                                                                                                                                                            |
| `POLICY_DENIED`          | sunucunun izin verdiklerinin dışında: cihazları, uygulamaları, bağlantıları ve klasörleri ya da `--no-home`                                                   | bir yol izin verilen klasörlerin içinden seçilebilir; gerisini yalnızca sunucuyu başlatan kişi, seçenekleriyle değiştirir                                                                                                                                                                                                                      |
| `INVALID_ARGUMENT`       | argümanlar yanlış                                                                                                                                             | hangisi olduğunu ve ne aldığını ipucu söyler                                                                                                                                                                                                                                                                                                   |
| `STALE`                  | hedef, o zamandan beri yerine başkası gelmiş bir ekranda okundu                                                                                               | ekranı yeniden okuyun, sonra işlemi yapın                                                                                                                                                                                                                                                                                                      |
| `SCREEN_OFF`             | ekran karanlık, bu yüzden bir dokunuş hiçbir pencereye ulaşmaz                                                                                                | Android'de host telefonu kendisi uyandırıp yeniden dokunur; yine de gelirse telefonu uyandırın ve yeniden deneyin                                                                                                                                                                                                                              |
| `INTERNAL`               | appdyno beklemediği bir biçimde başarısız oldu                                                                                                                | ekranı okuyun; yeniden olursa mesajıyla birlikte bildirin                                                                                                                                                                                                                                                                                      |
| `AMBIGUOUS`              | seçiciyle birden çok öğe eşleşiyor                                                                                                                            | seçiciyi daraltın ya da bir ref kullanın: [Eşleşme yoksa ya da birden çoksa](#eşleşme-yoksa-ya-da-birden-çoksa)                                                                                                                                                                                                                                |
| `CHECK_FAILED`           | bir kontrol tutmuyor ya da onu bekleme süresi doldu                                                                                                           | yanıt ne bulduğunu söyler                                                                                                                                                                                                                                                                                                                      |
| `BUILD_FAILED`           | projenin kendi derlemesi başarısız oldu                                                                                                                       | yanıt derlemenin ne dediğini aktarır                                                                                                                                                                                                                                                                                                           |
| `DEVICE_CLAIMED`         | cihazı çalışan başka bir süreç tutuyor ya da cihazda bir kayıt ya da yakalama hâlâ sürüyor                                                                    | onu durdurun ya da cihazı paylaşın: [Bir cihazı paylaşmak](#bir-cihazı-paylaşmak); nasıl biteceğini ipucu söyler                                                                                                                                                                                                                               |
| `DEVICE_LOCKED`          | telefon kilitli ve kaydedilmiş hiçbir parola onu açmadı                                                                                                       | `list_devices` bir parolanın kayıtlı olduğunu söylüyorsa `set_device unlock` onu açar; kayıtlı değilse kişiden kilidi açmasını ya da parolasını vermesini isteyin ve onu `set_device passcode` ile kaydedin. Asla parola tahmin etmeyin ve bir kişinin verdiğini asla tekrarlamayın: [Kaydedilmiş cihaz parolası](#kaydedilmiş-cihaz-parolası) |
| `OFFLINE`                | paket registry'sine ya da sabitlenmiş bir aracın sürümüne ulaşılamıyor                                                                                        | çevrimiçi olunca yeniden deneyin                                                                                                                                                                                                                                                                                                               |

Bir Android cihazı aynı anda tek bir UI otomasyon istemcisi alır ve appdyno'nun ajanı, ona bir sunucu ya da bir komut bağlıyken onu tutar: `adb shell uiautomator dump` o sırada `Killed` ile biter ve hiçbir şey yazmaz. `read_screen` aynı ağacı okur.

## Hedefler

Bir hedef bir `ref`, `x` ve `y` ya da bir `selector` `{ text, id, role, index }`'tir ve işlemden hemen önce yeni bir okumada çözülür. Cihazın, o okumayla dokunuş arasında öne başka bir pencere geldiği için reddettiği bir selector, uygulamanın yeniden açtığı bir diyalog gibi, öndeki ekranda bir kez daha aranır ve orada eşleşiyorsa ona dokunulur; bir ref ya da bir nokta `STALE` ile reddedilir, çünkü gösterdiği şey önceki ekrandaydı.

### Metin nasıl eşleşir

Metin, `selector` ile `read_screen`'deki gibi büyük-küçük harfe ve aksanlara bakmadan eşleşir ("İstanbul", "istanbul"); bir öğenin bütün sözleriyle, listenin uzun bir etiketi kestiği yerin ötesinde de, bir flow'un tutmuş olabileceği kesik etiketle de eşleşir; tam eşleşme kısmi eşleşmeden üstündür. Metni yalnızca bir paragrafın parçası olarak bulan bir dokunuş ya da `until` ile `swipe_screen` bunu söyler, çünkü ekranda onu tek başına okuyan bir şey yoktu. Bir listenin bir satırının adlandırdığı, listenin çerçevesinin de dokunuş alıp etiketi bütün satırlarının sözlerinden oluştuğunda adlandırdığı bir metin, bir aramanın sonuçlarında olduğu gibi, satırı adlandırır: bir çerçeveye satırlarından biri için hiçbir zaman ortasından dokunulmaz, metnin adlandırdığı iki satırı ise birden fazla eşleşmedir.

### Dokunuş nereye düşer

Öğesini, kaydırmalarının yeni şeyleri getirdiği kenarın, benzer komşularının gösterdiğinin yarısından azına kestiği halde bulan `until` ile bir `swipe_screen` bir kez daha kaydırır, çünkü bu kadar azına dokunulamaz. Listenin altında duran bir snackbar'ın üstünde başlayan gibi, hiçbir şeyi oynatmayan bir kaydırmadan sonraki, listenin sonuna gelindiği söylenmeden önce listenin ortasından başlar. Seçicisi ekranda birkaç öğeyle eşleşen biri aradığını bulmuştur, bir web sayfasının bir başlığı aynı satırda bir metin, bir düğme ve bir metin olarak vermesi gibi: durur ve her birini sayar, `found 3 that match text="Names" after 1 swipes: …`; bir dokunuş birini ref'iyle ya da `index` ile adlandırır. Ortası, başka sözcükleri olan daha küçük bir denetimin olduğu bir denetime dokunuş, bir mini oynatıcının Pause'u gibi, onun o denetimden uzak bir noktasına gider ve nereye gittiğini söyler, uzak bir nokta yoksa ortanın kimin olduğunu söyler: kendisinin ya da kapsayıcısının bir denetimi; ağacın başka bir kısmından kutusuna düşen bir denetim, yüzen bir sekme çubuğunun altına kaydırılıp bir sekmenin içine düşen bir satırınki gibi, sekmenin çubuğunun altındadır ve orada dokunuş almaz; ortasını üstünde çizilen bir başkasının tuttuğu bir denetime, altına kaydırılmış bir satırın üstündeki bir sekme çubuğu gibi, yine ortasından dokunulur ve cevap dokunuşu o başkasının alabileceğini söyler, ama bütün ekranı tutan biri için, ağacının diyalogdan sonra verdiği bir Flutter diyaloğunun bariyeri gibi, bunu söylemez; kendi anahtarını tutan bir anahtar satırına, SwiftUI'ın Toggle'ı gibi, o anahtardan dokunulur. Uygulamanın kapalı tuttuğu bir denetime dokunuş yine gönderilir ve cevap `which is not enabled` der.

- Kalın bir girdi zorunludur. İki noktadan sonra değerleri ya da varsayılanı gelir.
- `read`, bir işlemden sonra ekranın ne kadarının döneceğini söyler: değişen (`diff`), tamamı (`full`) ya da hiçbiri (`none`).
- Hedef bir `ref`, `x` ile `y` ya da bir `selector`'dır: [Hedefler](answers.tr.md#hedefler).
- Bir işlemin almadığı bir girdi `INVALID_ARGUMENT` ile reddedilir ve hiçbir şey yapılmaz.
- Komut satırında `appdyno tap-screen --json '{…}'` aynı argümanları alır.

Uygulamanın kendi bir view'i penceresinin geri kalanının üstüne çizildiğinde, arama sonuçlarının üstünde açık tutulan bir video player gibi, bir okuma onun örttüğünü de listelemez; Android neyin neyin üstüne çizildiğini söylediğinde: ekrandaki kısmı, kendinden sonra çizilen, bir dokunuşu alan ve orada kendinden bir şeyi, sözcüklerini ya da tuttuğu o kadar büyük bir view'i olan bir view'in ya da bir drawer'ınki gibi, herhangi bir yerinde sözcük olan bir liste satırının tamamen içinde kalan bir element. Üstünde yalnızca ekran kadar geniş bir view varsa, bir drawer'ın üstünde tutulan bir ekran ya da satırları daha aşağıda başlayan bir liste gibi, bunu resim söyler: her element için yerinde bir kez küçük bir screenshot alınır, ilki bir boşluk gösterdiğinde de ikinci bir tane. Kutusu ikisinde de yalnızca tek bir renk, çevresinin rengini gösteren bir element de listelenmez. Örtülen bir elementi adlandıran bir selector ya da ref, onu neyin örttüğü söylenerek reddedilir: `text="Result 9" names @a1b2 "Result 9" is covered by @c3d4 "Now playing Pause", drawn over it: a touch there lands on that`. Bir satırın üstünde hiçbir şey çizmeyen bir view, bir popup'ın dışındaki dokunuşu alan gibi, içinden görüneni gizlemez; tree'nin sıra söylemediği yerde de hiçbir şey örtülmüş sayılmaz: Android'de bir web view'de. iOS'un tree'si de çizim sırasını söylemez ve bir SwiftUI panelinin arka planı onun bir öğesi değildir, ama bir panelin sözcükleri üstünde durdukları listeden sonra gelir. Tree'nin bir kısmından sonra verilen sözcükler onun içinde kalıp onun tuttuğu sözcüklerle kesiştiğinde, arama sonuçlarının üstündeki bir player'ın başlığı gibi, o kısmın bu sözcüklerden aşağısında tuttuğu yukarıdaki gibi resme sorulur ve hiçbir şey göstermeyen listelenmez; helper'ın okumasında da runner'ınkinde de. Panelin kendi sözcükleri bu bakışın dışında tutulur; bu yüzden onların altındaki bir satır da, başka hiçbir yeri görünmüyorsa dışarıda kalır. Sözcüklerinin kutusunu ağacın verdiği bir satır, bir UIKit hücresinin metni gibi, sözcükleri panelin üstünde göründüğü sürece, satırın ne kadar azı olursa olsun kalır; sözcüklerinin kendi kutusu olmayan bir SwiftUI satırı bütün kutusu üzerinden değerlendirilir ve panelin üstünde yalnızca sözcüklerinin üst kısmının görünmesi onu tutmaz. Bir navigation bar'ın, tab bar'ın ya da toolbar'ın tuttuğu için resim istenmez: bir bar'ın altına kaydırılan içerik onun içinden görünür. Safari'nin kendi bar'ı sayfanın altında tutulur ve onun altındaki satırlar her konumda bir kez sorulur.

`NOT_FOUND` ya da `STALE` ile reddedilen bir dokunuş, bir yanıtın yaptığı gibi ekranı şimdiki haliyle içerir: son gösterilen ekrandan farkını, `read` `full` ise ya da önde başka bir uygulama varsa tamamını, `read` `none` ise hiçbirini. Bir sonraki denemeden önce ekranı okumak gerekmez. Önünde bir sistem uyarısı varsa ipucu, süresi biten bir beklemeninki gibi, onu `answer_alert` ile yanıtlamaktır.

### Bir hedefin üstündeki bir sistem penceresi

`tap_screen`, `type_text` ya da bir flow adımıyla bir öğeye yöneltilen dokunuş, öğenin noktasının üstünde gelip giden bir sistem penceresi durdukça gönderilmez: Android'de bir heads-up bildirimi, bildirim paneli ya da hızlı ayarlar ve odağı alan bir System UI paneli, örneğin güç menüsü ya da bir parmak izi istemi; iOS'ta runner'ın uygulamanın üstünde okuduğu Denetim Merkezi ya da kapatma kaydırıcısı. Bir izin istemi gibi bir sistem uyarısı, yukarıdaki gibi dokunuşu hemen reddeder. Pencerenin kalkmasını 8 sn'ye kadar bekler, çünkü bir bildirim kendiliğinden kalkar (Messages'ın bir bildirimi bir Android 37 emülatöründe yaklaşık 5,6 sn kaldı), ve kalkınca dokunur; hâlâ oradaysa dokunuş hiçbir şey gönderilmeden `STALE` ile reddedilir, pencere ve yeri söylenerek. Durum çubuğu, gezinme çubuğu, klavye ve bir üreticinin ekran kenarındaki tutamacı hep oradadır ve hiçbir dokunuşu tutmaz: altlarına çizilen bir uygulamaya beklemeden dokunulur. `x` ve `y` ile verilen bir dokunuş verildiği gibi gönderilir. iOS runner'ı bildirim okumaz, bu yüzden bir iPhone'da ya da bir simülatörde öğenin üstündeki bir bildirim dokunuşu tutmaz.

### Klavyenin altındaki bir hedef

Bir hedef ekran klavyesinin altındaysa, yani dokunuş bir harf yazacaksa, ya da klavye pencereyi küçülttüğü için bir seçici hiçbir şey bulamıyorsa, klavye kapatılır ve hedef, onu bekleme başlamadan bir kez daha aranır; yeniden oynatılan bir flow'un adımı da bunu kendi beklemesinden önce yapar. Yatay tutulan bir telefon, uygulamanın tamamının üstünde tam ekran bir klavye gösterir. iOS'ta ekran genişliğindeki bir klavye, üstünden ekranın altına kadar uzanır; iOS 27 dünya ve dikte tuşlarını tuşların altına, klavyenin kendi öğesinin dışına koyar: bunların arkasındaki bir tab bar düğmesi klavyenin altındadır. iOS'ta bir web formunun üstündeki klavye, hangi dilde olursa olsun üstündeki çubuğun Done'ı ile kapatılır. Uygulamanın yine de açık tuttuğu bir klavyeye yazılmaz: dokunuş `UNSUPPORTED` ile reddedilir ve öğenin klavyenin altında olduğunu söyler. Klavye açıkken `until` ya da `distance` ile bir `swipe_screen`in sürüklemeleri listenin klavyenin üstünde kalan kısmında kalır; tuşların üzerindeki bir sürükleme hiçbir listeyi kaydırmaz ve yazı yazabilir; öğesini klavyenin altında bulan bir `until` de liste kaydıkça, öğe klavyenin üstüne çıkana kadar kaydırmayı sürdürür; liste daha ileri gitmiyorsa öğenin hâlâ klavyenin altında olduğunu söyler.

## Ekranı okumak

### Ekran klavyesi

Ekran klavyesi, Android'de olduğu gibi iOS'ta da tek bir öğedir, `@keyboard keyboard`; tuşlarının, çubuklarının ve önerilerinin hiçbiri listelenmez: `type_text` yazar, `press_key` `enter` onun return tuşuna basar, `press_key` `hide_keyboard` onu kapatır ve ona bir dokunuş reddedilir. Onu açan bir alan dokunuşu bunu farkın tek bir satırında söyler. Sözcüğü olmadan yalnızca odağı için listelenen bir öğe odağın olduğu yerdir; listelenenleri tutan bir görünüm, klavyesi açıkken bir Flutter uygulamasının görünümü gibi, bunun için listelenmez.

Geniş durmak üzere döndürülmüş bir uygulamanın altında iOS, klavyenin penceresini dik duruyormuş gibi verir; simulator'da da runner üzerinden de: 1180'e 820'lik bir uygulamanın altında bir iPad Air'in tuşları x 3 ile 367, y 0 ile 1180 arasında. Klavye, dik penceresinin durduğu kenara bakılarak ekranın gösterdiği yerde, altta kabul edilir; bu yüzden onun üstündeki bir dokunuş altında kaldığı için reddedilmez ve `hide_keyboard` klavyenin kendi gizleme tuşuna dokunur. Hangi yönde durduğunu hiçbir şey söylemiyorsa, hiçbir dokunuş onun altında kaldığı için reddedilmez. Bir iPad'in sayı tuş takımı uygulamanın üzerinde bir açılır pencere olarak gelebilir; okuma onun ötesini göremez: okuma tuşlarını listeler, uygulamanın bir hedefi bulunmaz ve ret `a number pad is open over the app; the app under it is not read: closing the keyboard closes it, as a tap beside it does` der. `hide_keyboard` onu, hangi yönde durursa dursun ondan uzakta, yanına bir dokunuşla kapatır; ekranın göstermediği bir seçici de, bir klavyede olduğu gibi, önce onu kapatır.

iOS'ta hedefsiz bir `type_text`, hiçbir alan odakta değilken ve klavye açık değilken, bir tuş gönderilmeden `NO_FOCUS` ile reddedilir: iOS odakta hiçbir şey yokken de tuş alır ve ilk tuş, kalanların içine düştüğü bir alanı odaklayabilir. iOS runner'ı `press_key` `delete` ve `tab`'ı da böyle reddeder; XCTest'in kendi yazması orada onu sonlandırıyordu. Tuşlar hiçbir alan klavye odağını bildirmeden giderse, bir kod girişinin gizli alanına ya da iOS 27.2.1'li bir iPhone'da, telefon yeniden başlayana dek, Ayarlar'ın arama alanına gittikleri gibi, runner uygulamanın alanlarını önce ve sonra okur ve `data`'da `noFocus: true` olur: metni tutan bir alan fazlası `verified: true` olur ve yanıt `typed` der; hiçbiri tutmuyorsa yanıt `sent the keys of … characters, but no field reported the keyboard focus and none read back holds them: read the screen for where they went` der.

Android'de hedefli bir `type_text`, dokunuşun odakladığı alana yazar; hiçbiri odağı almazsa, bir text-input layout'un alanını tuttuğu gibi, dokunuşun içinde olduğu küçük öğenin tek alanına yazar. Başka bir kontrole ya da tek alanı başka bir yerde olan bir ekrana veya sayfaya düşen bir dokunuş, o alana yazılmadan `NO_FOCUS` ile reddedilir. Dokunuştan önce odakta olan alana da, dokunuş onun üzerinde değilse, yazılmaz; Chrome yeni bir alanın odağını geç bildirir: yazma odağın geçmesini bekler, sonra odağı dokunuştaki alandan ister, hiçbiri almazsa metin reddedilir ve daha önce yazılan alana yazılmaz.

Uygulamanın çizdiği bir düzenleyici, bir Flutter notunun zengin metin sayfası gibi, bir alan değildir: klavye açıkken odağı yarım saniye tutmuşsa ve bir dokunuş varsa onu, orada bir alan olmadan, içeriyorsa, `type_text` ona düz ASCII metni tuş olarak yazar ve geri okumaz. Başka harfler ve `replace`, nedeni söylenerek hemen `UNSUPPORTED` ile reddedilir.

Bir iOS simulator'ında, yardımcılarıyla ya da onlarsız, odaktaki alana basılan bir klavye tuşu alanın metninden ve seçiminden runner tarafından geri okunur; bir iPhone'un tuşları önceden olduğu gibi, geri okunmadan gider. Alanın 1,5 s sonra hiçbir izini göstermediği bir tuşa yeniden basılır, çünkü barındırılan bir Mac'te XCTest ara sıra hiçbir uygulamaya ulaşmayan bir tuş gönderdi; alan 1,5 s daha okunur ve geç gelen ilk tuş geri alınır, böylece tuş bir kez girer. Az önce başlamış bir uygulamaya XCTest'in değiştiricili ilk tuşunun yapabileceği gibi düz tuşu olarak giren bir tuş geri alınır ve ona yeniden basılır. Alanın hâlâ göstermediği bir tuş yanıtta söylenir: "but the field read back does not show it". Düz bir harf ya da rakam alana yazılmış metin olarak gider: `type_text`'ten sonra klavyenin shift'i bir süre açık kalır ve o sırada basılan bir tuş büyük harf olarak geliyordu. Ne yaptığı okunamayan bir tuşa bir kez basılır: `enter`, `tab`, `escape`, `arrow_up`, `arrow_down`, `option` ya da `command` ile bir ok, başka bir kısayol ya da güvenli bir alana basılan bir tuş. Klavye odağı hiçbir alandayken basılan bir tuş ekrana gider ve yanıt bunu söyler: "no field had the keyboard focus: … went to the screen, and nothing was read back"; ne yaptıkları uygulamanın olan `enter`, `escape` ve `tab` bunu söylemez.

iOS'un klavyesi bir metni yazıldıktan sonra değiştirebilir: alan odağı bırakırken otomatik düzeltme ("Grace Hopper", iOS 27.2'de "Good" oldu), iki boşluk için bir nokta, kıvrık tırnaklar ve iki tire için bir uzun tire. Bir simulator'da bir oturumun ilk `type_text` çağrısı bunları kapatır; her koşul gibi geri alınır. Bir iPhone'da hiçbiri ayarlanamaz; adımdan sonraki bir `assert` bunu yakalar.

### Bir okumanın dışarıda bıraktıkları

iOS'ta ekranın üstündeki bir gezinme çubuğunun yukarısında, durum çubuğunun altında kalan ve o çubuğun kendi ekranından çubuğun altına kaymış olan, ekranın kenarının ötesindeki gibi dışarıda bırakılır, çünkü iki çubuktan birine bir dokunuş bir listeyi başına kaydırır; çubuğun kendi düğmeleri kalır, o ekranın üstündeki bir sayfa da.

Biri ötekini tutmayan, tek bir noktadaki dört ya da daha çok öğe, bir listenin henüz yerleştirmediği, başladığı yere yığılmış satırlardır: onlar da dışarıda bırakılır.

Tamamen ekranın dışındaki bir öğenin tuttuğu, ağaç onu nereye koyarsa koysun onunla birlikte dışarıda bırakılır: iOS 27.2, bir tablonun ekranın altındaki satırlarına ekranın tepesinde, görünür denen metinler verir; sözcükleriyle yapılan bir dokunuş orada gerçekte duranın üstüne düşerdi. Bir web sayfasında bunu yalnızca web view yapar: sayfanın bir öğesi, bir ekran boyundaki gövdenin uzun bir makaleyi tutması gibi, kutusunun dışına çizileni tutabilir.

Unicode'un özel kullanım alanlarından bir karakter, bir React Native uygulamasınınki gibi bir ikon fontunun bir ikon çizdiği yer, bir okuyucuya hiçbir şey söylemez ve bir etiketin ya da metnin sözcüğü değildir: yalnızca böyle karakterlerden oluşan bir metin dışarıda bırakılır, yalnızca biriyle adlandırılmış bir kontrol ise, ikonunun bir ekran okuyucusu için olduğu gibi, adsızdır.

Adlı bir kontrolün kutusunun tam aynısını alan adsız bir kontrol, ağaçta nerede durursa dursun dışarıda bırakılır; bir React Native uygulamasının bir dokunulabiliri, bir ekran okuyucusunun adlandırdığı düğmenin yanına çizmesi gibi: adlı olana bir dokunuş ona bir dokunuştur.

Yalnızca türüyle adlanan bir şeyin kendi sözü yoktur: iOS'ta türünün adlandırdığı bir çubuk, `Tab Bar` ya da `Toolbar`, ve bir web sayfasının çizgisi, `separator`, listelenmez; başka türlü adlanan listelenir. Hiçbir şey tutmayan, 24 dokunma birimi ya da daha alçak adsız bir satır da, bir listenin satırları arasında bıraktığı boşluk, listelenmez.

Bir sayfanın, kendi sözcükleri olmayan bir görsel gibi dosyasıyla adlandırdığı bir resim, klasörü ve sorgusu olmadan dosyanın kendi adıyla adlandırılır, `120px-Harbour_map.svg.png` gibi. Tuttuğu sözcüklerle adlandırılan bir kontrol, aralarındaki bir alanı içine yazılanla değil alanın adıyla söyler; böylece bir arama çubuğu aranan şeyle adlandırılmaz. `check_screen` `accessibility` ve Mac uygulamasının Accessibility paneli bir öğeyi bir okumanın adlandırdığı gibi adlandırır: dolu bir alanı tuttuğuyla değil etiketi ya da ipucuyla.

### Ref'ler

Bir ref bir öğeyi ne olduğuyla adlandırır, bu yüzden kaydırmalarda ve yeniden çizimlerde kalır; kendi kimliği olmayan bir alan çevresindeki sözcüklerle adlandırılır, bu yüzden yer tutucusu gelirken ve içine yazılırken ref'i kalır. Çevresindeki başka bir alanı da tutuyorsa, her alanın satırında tek başına durduğu bir form gibi, kendi yer tutucusuyla, o yoksa etiketiyle adlandırılır: iki alan `@k3f9` ve `@k3f9-2` gibi tek bir ref'i ve ardındaki bir sayıyı almaz, bir form değişmeden önce okunan bir ref de adlandırdığı alanı ya da hiçbirini adlandırır. Kendi adı, yalnızca bir yer tutucusu ya da Compose'un text field'ı gibi içinde çizdiği bir etiketi olan bir alan, adından sonra içinde ne olduğuyla listelenir, `textField "Search" ="shoes"` ya da `textField "URL" ="https://example.com/feed.xml"` gibi; bir seçicinin `text`'i alan dolu olsun olmasın adla eşleşir; bir parolanınki yazılmaz. İçine yazılan her şey, uygulama ona ne derse desin, bir `textField`'dır; içine yazılabildiğini söylemeyen bir iOS text view'u ise, Ayarlar'daki bir dipnot gibi, bir `text`'tir.

Öndeki sekme ya da seçilmiş bir satır gibi seçili bir kontrolün bayrakları arasında `selected` vardır, `tappable "Library" 270,1860 selected` gibi: yalnızca en dıştaki, çünkü Android seçili bir view'un tuttuklarını da seçer. Android'in alt gezinme çubuğundaki gibi seçiliyken dokunuş almayan bir sekme bir metin değil, satırındaki ya da sütunundaki kardeşlerinin olduğu kontroldür. `read_screen` `selector` ile bir eşleşme için, `check_element` da `check` `selected` ile ağacın söylediğini söyler ve denetler; bu yüzden seçili bir sekmenin kendi metni de orada seçilidir. Bir kontrolü ve içindeki kendi metnini adlandıran bir seçici, bir dokunuşun yaptığı gibi kontrolü adlandırır.

### Bütün bir ekranda katlananlar

Bir yanıttaki bütün bir ekran, tekrar edeni katlar.

- Etiketi kendisini, büyük ya da küçük harfle, zaten içeren bir satırın içindeki düz bir metin ya da görsel ayrı bir satır almaz, "Home" sekmesindeki "home" adlı bir simge gibi; bir web bağlantısının kendi metni ve bir dipnotun işaretleri de almaz. Satırla aynı adı taşıyan ve satırın tam yerinde duran bir kontrol, uygulamanın bir yerde iki kez verdiği bir öğe ve içindeki düz bir metnin sözleriyle adlanan düz bir öğe de almaz; bir uyarının başlığıyla adlanması gibi, bunlar başlığın yerinde söylenir. İlk satır katlananları sayar.
- Safari'nin ya da Chrome'un gösterdiği bir web sayfası, okunduğu gibi söylenir. Sayfanın bir bloğunun yan yana tuttuğu metinler ve bağlantılar tek satırdır, onun paragrafı: `p` ve yeri, metinleri bütün olarak tırnak içinde, her bağlantı da sayfadaki yerinde ref'i ve sözleriyle, `p 200,516 "Istanbul," @c7e3 "[b]" "historically known as" @zkr4 "Constantinople" "," @exfo "[c]" "is the" …` gibi. Bir dokunuş o ref'i alır; bir seçici de bir bağlantıyı ya da bir metni kendi sözleriyle eskisi gibi bulur. Sayfanın satırları sayfadaki sırasıyla gelir, bir başlık başlığı olduğu paragraftan önce; ağacın önce-genişlik sırası ise bir başlığı üstündeki paragraflardan önceye koyardı. Bir başlık kendi satırıdır, `heading` (Chrome onu işaretler, Safari de düzeyini verir); bir kontrol, bir alan, bir görsel ve tek başına bir bağlantı da öyledir; bir liste madde madde söylenir, bir maddenin işaretine satır verilmez. Sayfanın listelenenleri tutan bir bölgesi, `banner` ya da `Names, region` gibi, ve bir başlığın kendi metni satır almaz.
- Kendi anahtarını içeren bir toggle, SwiftUI'ninki gibi, tek satırdır: içindeki anahtar, içindeki kendi sözlerinden bir kontrol ve onu çevreleyen, sözleri ve durumuyla adlanan hücre ("Bold Text 0") satır almaz; kendi sözlerinden bir toggle'ı çevreleyen ya da bir SwiftUI Form'unun bir satırı verdiği gibi onun kutusunun tam aynısını alan bir hücre de almaz.
- iOS 27'nin Ayarlar'ındaki bir hücre, ortasının üstünde kendi sözlerinden bir düğme tutar: hücrenin satırı ikisini birden söyler, metinlerini bir boşluk fazlasıyla birleştirse de (düğmenin "Capacity, 494,38 GB"si için "Capacity, 494, 38 GB"). Sözleri, tamamının üstündeki bir düğmenin sözleriyle başlayan bir hücre de öyledir; düğmesi, düğmenin simgesi ve metniyle "Send Feedback Paper Plane Send Feedback" diye adlanan, üstünde "Send Feedback" düğmesi duran bir SwiftUI List satırı gibi. Bir satırın sonundaki işaret, sistemin kapattığı bir `button "chevron"`, hiç listelenmez: bir dokunuş satıra ulaşır.
- Adı verilmiş bir düğmenin içinde, onun tam kutusundaki bir düğme, sözcükleri ne olursa olsun, adı verilmiş olanla söylenir; SwiftUI'ın bir Label tutan Button'ı böyle verir: dıştakine uygulama ad verir, "Repost" gibi, içtekine de çizdiği sembol ve metin, "Arrow Loop 12" gibi. İçtekinin sözcüklerinin sonundaki bir sayı, dıştakinin değeridir: `button "Repost" ="12"`. Ağaçta onun yanında, aynı kutudaki bir düğme kalır, çünkü başka bir şey yapıyor olabilir.
- İçindeki sözlerle adlanan bir satır, aynısının hemen ardından gelen bir adı bir kez söyler; harfsiz ya da tek karakterli bir değer, 3'e 3 biten bir skor gibi, kaç kez varsa o kadar kalır.
- Bir uygulamanın sözleri yüklenirken çizdiği yer tutucular, SwiftUI'nin her sözcüğü 16. düzlemin özel kullanım alanındaki tek bir SF Symbols glifinin dizisi olarak çizmesi gibi, tek satırdır, `12 placeholders (loading): their words are not drawn yet; read again`; glifleri hiçbir şeyi adlandırmaz. Tek başına böyle bir glif ve bir simge yazı tipinin glifleri, bir puanın beş yıldızı gibi, yer tutucu sayılmaz: özel kullanım alanlarının her karakteri gibi sözcüklerin dışında bırakılır.
- Art arda gelen, birbirine benzeyen üç ya da daha fazla satır tek bir başlığı paylaşır (`cell x=201 clickable: ref "label" y`).
- Yalnızca bağlamlarının ayırdığı satırlar da bir başlığı paylaşır; her biri bağlamını yerinden sonra taşır (`button x=339 clickable: ref "label" y — context`, ardından `@d62s "Add" 137 — Product 35`). Bir kontrolün bağlamı yalnızca kendi satırının sözcükleridir: bunlar gizliyse, uygulamanın arkasına çizdiği bir durum çubuğunun altındaki ilk satırınkiler gibi, bağlamı olmaz, sonraki satırınki de hiçbir zaman olmaz.
- Bir öğenin iki kez verdiği etiket bir kez gösterilir; benzer iki öğeyi ayıran bilgi, örneğin yerleri, yalnızca başka bir satır aynı adı taşıdığında gösterilir. Çevrelerinde onları ayıracak bir şey olmayan aynı adlı öğeler, uygulamanın onlara verdiği id'leri söyler (`button "Aa" 606,1978 clickable — id=button_theme_dark`); listede ve birkaç eşleşmeyi sayan bir rette.

Yalnızca metin katlanır: `selector` ile `read_screen`, seçiciler, ref'ler, diff'ler, flow'lar ve `record_session` yine her öğeye ulaşır. `selector` ile `read_screen`, en çok 3 eşleşme bulduğunda her eşleşmenin bütün sözcüklerini verir; ekranın bir okuması bunları bir satırın uzunluğunun ötesinde keser, bu yüzden native bir uygulamanın gösterdiği bir paragraf, bir makale ya da bir yorum gibi, orada bütün okunur. `raw: true`, yapılandırılmış yanıtta ağacın her öğesini de dikdörtgeni ve üst öğesinin index'iyle verir, [kütüphane](library.tr.md) bunu anlatır; verdiği bir ref `tap_screen`'in aldığı bir ref'tir.

### Android'de native view'lar

Android'de `views` ile `read_screen`, öndeki aktiviteyi sistemin ondan aldığı kendi dökümünden okur; her derlemede, hata ayıklanabilir olsun olmasın, probe olmadan: her görünümün sınıfı, dokunma birimlerinde yeri, kaynak kimliği ve bayrakları (`clickable`, `disabled`, `focused`, `selected`, `gone`, `invisible`), başlarında ekranın çoğunu çizen çatının adıyla. Sözcük vermez: onları `read_screen` okur. Kendi biçimindeki birinden sonra gelen iki ya da daha çok görünüm, tuttukları her şeyde aynı sınıflar, kimlikler ve bayraklarla, bir listenin satırları gibi, bütün olarak söylenen ilkinden sonra her birinin yeriyle tek satırdır: `ConstraintLayout ×7 more as the one above, at 0,440 0,680 …`; `selector` ile her birine önceki gibi ulaşılır.

Yanıt, görünümlerin dışarıda bıraktıklarıyla biter: gösterdiğinden fazlasını tutan bir kaydırma görünümünün ya da görünüm sayfalayıcının altında yerler onun yerleşiminin yerleridir, çünkü kaydırması görünümlerini değil çizdiğini taşır; aktivitenin üstündeki bir diyalog ya da menü kendi penceresidir ve orada yoktur; küçültülmüş bir derlemenin küçültücüsünün adlandırdığı görünümler ekranı tutuyorsa, R8'in Flutter'ınkini `V4.v`, Compose'unkini `p3` diye adlandırdığı gibi, framework'ü uygulamanın paketinde taşıdığı söyler: Flutter'ın ya da React Native'in motoru (`libflutter.so`, `libreactnative*.so`, `libhermes*.so`), ya da ajanın uygulamanın hiçbir düğümünü Compose'un diye işaretlemediği bir ekranda, yeniden adlandırılmış bir görünümün Compose'unki gibi odak alıp çizdiği yerde Compose. Not, etiketin neye dayandığını söyler; paket bir şey söylemiyorsa etiket Android views olarak kalır ve not, orada neyin çizdiğini hiçbir adın söylemediğini belirtir.

Compose'un kendi içeriği, önce okunan ekranın öğelerinden gelir: ajan, Compose'un yaptığı her düğümü listelediği `androidx.compose.ui.semantics.id` anahtarıyla işaretler; bu, düğümün zaten tuttuğu bir alandır, bu yüzden bir küçültücünün adları hiçbir şeyi değiştirmez. İşaretli her düğüm, onu tutan görünümün altında bir görünümdür: kökeni Compose, sınıfı `read_screen`'in adlandırdığı rolü (`button`, `text`, `image`, `textField`, `node`), yeri öğeninki; bir parola alanının metni orada yoktur. Tutan görünüm, dökümde tutan öğenin kaynak kimliğine sahip görünümdür, yoksa üstündeki hiçbir görünümün kaydırmadığı yerde, onun yerinde bir piksel içinde duran görünüm; ikisi de tek bir görünüm vermiyorsa, penceresi dökümde olmayan bir diyalogdaki gibi, düğümler aktivitenin görünümlerinden sonra ayrı listelenir, `Compose content whose holding view this read did not find` notuyla, ve hiçbir şey yakınlıkla eşleştirilmez. Compose'un çizmek için kullandığı görünümler sayılır ve listelenmez; uygulamanın bir `AndroidView` içindeki görünümü Android views olarak tutucusunun altında kalır, onu tutan composable'ın bir release derlemesinde bilinmediğini söyleyen bir notla. Etiket o zaman Compose'un düğümlerine dayanır ve paket okunmaz. Bir not, öğelerin veremediğini bir kez söyler: yalnızca yerleşim yapan composable'lar (semantiği olmayan `Row`, `Column`, `Box`) ve birleştirilmiş çocuklar listelenmez, bir release derlemesi hiçbir composable'ı adlandırmaz.

Önce ekran, `read_screen`'in okuduğu gibi okunur: hiçbir şey sormayan bir kilit açılır; PIN, desen ya da parola arkasındaki bir kilit `DEVICE_LOCKED` ile reddedilir.

Android'de asistanın sayfası öndeyken bir okuma pencere bulamaz: `read_screen` ve `launch_app` bunu söyleyerek `NOT_FOUND` yanıtını verir; asistan dinlemeyi bitirince, yaklaşık 10 s sonra, `press_key` `home` sayfayı kapatır: dinlerken hiçbir tuşu almayabilir. Görevinde başka bir uygulamanın penceresinin arkasında sonlanan bir uygulamayı (`background` ile `manage_app stop`'tan sonraki izin istemi gibi) bir başlatma başlatmaz, yalnızca o pencereyi öne getirir: `launch_app`, öndeki uygulamayı adıyla söyleyerek `APP_NOT_RUNNING` yanıtını verir.

Ana iş parçacığı sisteme 5 s içinde yanıt vermeyen bir uygulama `TIMEOUT` ile reddedilir. Android'de `probe` ile `launch_app` istendiği gibi başlatır ve probe gerekmediğini söyler.

### Bir simulator'da native view'lar

Bir simulator'da `views` ile `read_screen`, uygulamanın görünümlerini, `probe` ile `launch_app`'in uygulamaya koyduğu ve bu aracın uygulamayı sonraki başlatışlarının oturum bitene dek taşıdığı görünüm probe'uyla okur; bir okuma yalnızca probe'a sorar ve uygulamayı asla yeniden başlatmaz.

Okumaların aldığı uygulamaya, probe'un tutulduğu her uygulamaya ve öndeki uygulamaya aynı anda sorar ve ekrandakinin görünümlerini verir: her görünümün sınıfı, çözülmüş bir Swift adıyla ve dosyasına özel bir tür kendi adıyla, dosyanın hash'i olmadan, dokunma birimlerinde yeri, erişilebilirlik kimliği ve etiketi, metni (bir etiketin, bir alanın, bir düğmenin başlığı; asla bir güvenli alanınki ya da onun içindeki herhangi bir şeyinki değil), ne kadar saydam olduğu ve değiştiği yerde görünüm denetleyicisi, başlarında ekranın çoğunu çizen çatının adıyla, SwiftUI UIKit'ten ayrılarak. SwiftUI kendi metnini ve şekillerini kendisi çizer, bu yüzden bir SwiftUI ekranının az görünümü ve daha az sözcüğü olur: barındıran görünümleri, üzerine kurulduğu UIKit görünümleri, bir alan, bir liste ya da bir gezinme çubuğu gibi, ve uygulamanın UIKit olarak verdikleri. iOS 27.2'de view'lar SwiftUI'nin kendi sözcüklerinin hiçbirini tutmaz: iOS 27.2'li bir simulator'da fixture'ın SwiftUI ekranlarında, `read_screen`'in ana ekranda bulduğu 7 sözcüğün ve erişilebilirlik ekranındaki 9 sözcüğün hiçbiri view'larda yoktu; formdaki 9 sözcükten yalnızca UIKit alanlarının tuttuğu 3'ü vardı. `views` olmadan `read_screen` bu sözcükleri ve yerlerini verir.

Cihazın söylediği yerde yanıt, uygulamanın her görünümü kimin API'siyle değiştirdiğini söyler; bir simulator'da da Android'de de. Çatının ardından `origins: 212 SwiftUI, 31 UIKit, 9 system` gibi bir satır gelir ve kökeni üstündeki satırınkinden farklı olan bir satır bir etiket taşır: `[SwiftUI]`, `[UIKit]`, `[Compose]` ya da `[Android views]`. SwiftUI'ın yaptığı art arda görünümlerin ilki `(made by SwiftUI)` der, bir host `host` der ve bir representable kendi türüyle adlandırılır: `MapView (UIViewRepresentable)`. SwiftUI'ın değiştiricileri ve sarmalayıcıları, çıplak çizim katmanları ve Compose'un çizimde kullandığı görünümler satırların dışında bırakılır ve kendi satırlarında sayılır; `raw` onları, her görünümün `origin`, `part`, `from`, `clip`, `quad`, `order`, `paints` ve `modifiers` alanlarıyla birlikte tutar. Bir `selector` ile bir SwiftUI görünümü değiştiricileriyle ve `placed by SwiftUI: no constraints` ile, bir Compose düğümü `placed by Compose: no layout parameters` ile yanıtlanır. İçinde hiçbir köken olmayan bir okuma önceki gibi yanıtlanır.

Probe'u olmayan bir uygulamanın okunması `UNSUPPORTED` ile reddedilir; uygulamanın paketinin ne tuttuğunu söyler (Flutter, `Flutter.framework` ile; React Native, Hermes ya da `main.jsbundle` ile) ve ipucunda `launch_app restart:true probe:true` vardır, kendi widget'ları yine de gelen bir Flutter debug build'i dışında, aşağıdaki gibi; ana iş parçacığı 2 s içinde yanıt vermemiş bir uygulama `TIMEOUT` ile, iOS'un askıya aldığı, başka birinin arkasındaki bir uygulama da `APP_NOT_RUNNING` ile reddedilir.

Bir iPhone 17 simulator'ında, iOS 26.5, bir okuma fixture'ın ekranlarında 2 ile 26 ms, 273 görünüme kadar olan uygulamalarda 2 ile 17 ms sürdü.

Bir `selector` de verilirse yanıt, onun adını verdiği tek görünüm ve onu yerleştiren constraint'lerdir; her biri bir satır, önce görünümün kendi özelliği: `leading = superview.margins.leading + 16 @1000`. Uygulamanın koymadığı bir constraint onu neyin koyduğunu söyler, bir stack view'ın `(UISV-spacing)`'i gibi; içeriğin verdiği bir boyut da ne kadar sıkı tuttuğunu söyler: `(content size, hugs @250, resists @750)`. Selector bir görünümü, bir öğeyi adlandırdığı gibi adlandırır: `id` erişilebilirlik kimliğiyle, `text` etiketiyle ya da metniyle, `role` sınıfıyla, tam adıyla ya da yalnızca kendi adıyla (`UILabel`); `index` de birkaçından birini seçer. Birkaçı eşleşirse her biri, onu adlandıran index ile listelenir ve hiçbirinin constraint'i okunmaz. Constraint'i olmayan bir görünüm onu neyin yerleştirdiğini söyler: SwiftUI'nin yerleştirdikleri için `placed by SwiftUI`, onların constraint'i yoktur; öbürleri için `placed by its frame`. Probe bunları yalnızca o görünüm için, ikinci bir taramada okur; bu yüzden tüm ekranın okuması hiçbirini taşımaz. İki tarama arasında ekranın yerini değiştirdiği bir görünüm bir kez daha bulunur; durmadan değişen bir ekran `STALE` ile reddedilir. Bir iPhone 17 Pro simulator'ında, iOS 27.2, fixture'ın 131 görünümlü UIKit ekranı stack view'ının dördünü, rozetinin ve noktasının constraint'lerini `UIKitScreen.swift`'in koyduğu gibi, ekranın önceki okumasıyla birlikte 42 ile 150 ms'de verdi. Android'de satırlar layout parametreleridir.

Android'de satırlar görünümün layout parametreleridir; debuggable bir build'in, `android:debuggable` diyen birinin içinden okunur. Önce ebeveyn gelir, yalnızca bir layout türünü genişletiyorsa o türle birlikte: `in LinearLayout, horizontal, gravity center_vertical, weightSum 3` ya da `in ScrollView, a FrameLayout` gibi; sonra `width` ve `height`, `match_parent`, `wrap_content` ya da şu kadar dp olarak (ConstraintLayout'ta `0dp (match_constraint)`); sonra o türün bir görünümü neyle yerleştirdiği. Bir ConstraintLayout'un anchor'ları margin'leriyle gelir, `start = parent.start + 16dp` ve `top = @id/title.bottom + 8dp` gibi; ardından bias'ı, görünümün içinde olduğu chain ve chain'in stili, görünümün oradaki weight'i ve oranı. Bir RelativeLayout'un kuralları da aynı biçimde yazılır; bir LinearLayout'un `weight` ve `layout_gravity`'si ile bir FrameLayout'un `layout_gravity`'si de adlandırıldıkları gibi. Hiçbir anchor'ın almadığı margin'ler yazıldıkları gibi gelir (`marginStart = 4dp`, `margin = 10dp`), sonra padding. Bir değer yazıldığı dp ile, bir id de kaynak adıyla verilir. Kendi kuralları okunmayan bir layout türü, bir CoordinatorLayout'unki gibi, bunu son satırında söyler. Bunlar bir debugger'ın değişkenler panelinin okuduğu gibi, uygulamanın sürecine bir debugger bağlantısı üzerinden, `capture_network` `via: probe`'un girdiği yoldan okunur: alan alan, uygulamanın hiçbir metodu çağrılmadan ve hiçbir thread tutulmadan; bağlantı sonra bırakılır, uygulama da olduğu gibi sürer. Bir Compose layout'unun çizildiği görünümün içindeki bir görünüm `placed by Compose: no layout parameters` der; o görünümün kendisi de kendi satırlarından sonra, tuttuğunu Compose'un yerleştirdiğini, onun modifier'larına bu okumanın ulaşmadığını söyler. Debuggable bir build olmayan bir uygulama `no layout parameters: they are read from inside a debuggable build, which this app is not` der. Ekranın okumasındaki gibi olmayan bir görünüm `STALE` ile, başka bir debugger'ın tuttuğu bir uygulama, Android Studio'nun tuttuğu gibi, `UNSUPPORTED` ile reddedilir. API 36'lık bir emulator'da fixture'ın layouts ekranı, bir ConstraintLayout'ta, bir LinearLayout'ta, bir RelativeLayout'ta ve bir FrameLayout'ta, her görünümünü `res/layout/layouts.xml`'in yazdığı gibi verdi; her yanıt, önündeki ekran okumasıyla birlikte 220 ile 360 ms sürdü.

Çalışmayan ya da probe'u yanıt verirken iOS'un askıya aldığı bir uygulama (`home`'dan bir saniye sonra sorulan gibi) `APP_NOT_RUNNING` ile reddedilir: başlatmaları bir probe tutuyorsa bu aracın onu bir sonraki başlatması probe'u koyar, tutmuyorsa `probe` ile `launch_app`.

Komut satırından tutulan bir probe, `set_device restore`'a ya da o simulator'da probe tutan bir sunucu bitene dek kalır; sunucunun sonu hepsini bırakır. `restore` ve oturumun sonu, hâlâ süren bir yakalamanın ağ probe'unu tutulu bırakır ve bunu söyler: onu `capture_network` `stop` bırakır.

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
- `PERMISSION_REQUIRED`: `keychain`, `certificate` ve bütün cihazın dili [kişiye sorar](approvals.tr.md)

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
- `PERMISSION_REQUIRED`: gigabaytlarca olan bir indirme kişiye sorar
- `POLICY_DENIED`: `--allow-devices` altında `create`

Ayrıntısı: [Simulator ve emulator'lar](virtual-devices.tr.md).

### Pencere

#### `show_mirror`

Bir kişi izlemek istediğinde ya da cihaza dokunması gerektiğinde kullanın. Ajan pencerede hiçbir şey görmez; `read_screen` ile okur. Pencere `close`'a ya da kişi onu kapatana kadar kalır.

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

Hiçbir aracın yapamadığı için kullanın: bir iPhone'da Face ID ya da başka bir telefona gelen kod gibi. Kişi `reason`'ı canlı pencerede ya da bir bildirimde görür ve bitti der. Pencere yoksa ekranın değişmesi beklemeyi bitirir.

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
- `PERMISSION_REQUIRED`: seçili uygulamanın almadığı bir şema ya da bir numarayı arayan bir bağlantı [kişiye sorar](approvals.tr.md#soran-bağlantılar)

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

- `PERMISSION_REQUIRED`: veri kaybettirenler ve `build_and_run` [kişiye sorar](#önce-kişiye-sorulanlar)
- `BUILD_FAILED`: proje derlenmedi. Yanıt nedenini alıntılar
- `UNSUPPORTED`: Android'de `suspend` gibi, başka bir platformun işlemi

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
- `PERMISSION_REQUIRED`: `push` ve bir tercihi silmek
- `POLICY_DENIED`: `path`, bu sunucunun okuyup yazdığı klasörlerin dışında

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
- `PERMISSION_REQUIRED`: GET, HEAD ve OPTIONS dışında `send`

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
- `PERMISSION_REQUIRED`: `evaluate` ya da `when` ile `break`, kimse evet demediyse: ikisi de uygulamanın içinde kod çalıştırır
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

Ayrıntısı: [Performansı ölçmek](../guides/performance.tr.md), [Performans](perf.tr.md).

#### `compare_performance`

Bir değişiklikten sonra uygulamanın yavaşlayıp yavaşlamadığını bilmek için kullanın. İlk satırı `PASS`, `REGRESSION` ya da `INCONCLUSIVE` olur. Üç çalıştırmalık bir baseline ya da bir bütçe ister.

| araç                  | ne yapar                                                                                                                                 | girdiler                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compare_performance` | Performans kapısı: saklanan çalıştırmalar, baseline'a ve bütçelere karşı; `query` ile saklanan bir trace'ten, SQL ya da adıyla bir tablo | `action`: `compare` (varsayılan), `why`, `reference`, `budget`, `baseline`, `dashboard`, `functions`, `prune`, `query`; `limitGb`; `dryRun`; `from`; `to`; `app`; `scenario`; `deviceClass`; `last`: `1` (varsayılan); `replace`; `kind`; `max`; `min`; `format`: `text` (varsayılan), `json`, `junit`; `dsym`; `trace`; `sql`; `table`; `limit`: `50` (varsayılan); `device` |

```json
{ "action": "compare" }
```

```text
INCONCLUSIVE: dev.app idle: no baseline and no budget, so nothing judged it: keep one with compare_performance baseline, or appdyno perf baseline
```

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
```

Reddedilir:

- bir `run`'ın başarısız olan ilk adımı, kendi koduyla ve adımın numarasıyla. Teardown yine çalışır
- `PERMISSION_REQUIRED`: bir flow'un bu Mac'te komut çalıştıran `prepare` adımı
- `NOT_FOUND`: `devices`'taki bir cihaz ne tutuluyor ne bağlı. Hiçbir şey çalışmadı
- `INVALID_ARGUMENT`: `overwrite` olmadan, yerinde duran bir dosyanın üstüne `import`. Hiçbir şey yazılmadı

Ayrıntısı: [Flow'lar](../guides/flows.tr.md), [Maestro'dan geçmek](../guides/move-from-maestro.tr.md), [Flow dosyaları](flow-files.tr.md), [Flow çalıştırmak](flow-runs.tr.md).

## Yalnızca bazı araçları listelemek

Bir istemci her oturumda bütün araç listesini okur. `--toolsets` ya da ortamındaki `APPDYNO_TOOLSETS`, bir sunucunun yalnızca adını verdiği grupları listelemesini sağlar:

```sh
appdyno mcp --toolsets core,network,perf
```

Boyutlar bir istemciye gönderilen listenin karakter sayısıdır; listenin tümü 48.056 karakterdir.

| grup       | araçlar                                                                                                                                                                                         | boyut  |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `core`     | `list_devices`, `use_device`, `read_screen`, `take_screenshot`, `check_element`, `tap_screen`, `swipe_screen`, `type_text`, `press_key`, `run_steps`, `answer_alert`, `launch_app`, `open_link` | 16.392 |
| `device`   | `manage_simulator`, `set_device`, `ask_person`, `show_mirror`                                                                                                                                   | 5.522  |
| `apps`     | `manage_app`, `transfer_files`, `send_push`, `inspect_app`                                                                                                                                      | 6.636  |
| `evidence` | `read_logs`, `check_screen`, `record_session`, `run_flow`, `debug_app`                                                                                                                          | 9.009  |
| `network`  | `capture_network`                                                                                                                                                                               | 4.296  |
| `perf`     | `measure_performance`, `compare_performance`                                                                                                                                                    | 6.256  |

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
| [Kişiye sorulanlar](approvals.tr.md)                         | nasıl sorulduğu ve nasıl önceden izin verileceği                      |

### Erişilebilirlik standartları

Bir denetim WCAG 2.2 AA'yı ya da adını verdiğiniz standardı ölçer: [Standartlar](accessibility.tr.md#standartlar).

### Kaydedilmiş cihaz parolası

Kaydettiğiniz bir parola kilitli bir telefonu açar ve onu hiçbir şey geri okumaz: [Kaydedilmiş cihaz parolası](device-settings.tr.md#kaydedilmiş-cihaz-parolası).

## Önce kişiye sorulanlar

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/approval.tr.dark.svg">
  <img src="../images/approval.tr.svg" alt="Bir yapay zekâ ajanı bir uygulamanın verisini silmek ister. appdyno durur, çünkü bu veri kaybettirir, ve kişiye istemcinin kendi penceresinde sorar: uygulamayı, cihazı ve neyin kaybolacağını söyler. Kişi evet der; appdyno ancak o zaman veriyi siler ve ajana yanıt verir. Hayır derse ya da yanıt gelmezse hiçbir şey yapılmaz">
</picture>

Bunlar bir kişinin isteyebileceği bir şeyi kaybettirir; bu yüzden her biri kişinin evetini bekler. Güç kontrolleri, aramalar ve bazı bağlantılar da sorar: [Önce kişiye sorulanlar](approvals.tr.md).

- `manage_app uninstall`: uygulama ve cihazda tuttuğu her şey
- `manage_app clear`: uygulamanın tuttuğu her şey; bu yüzden `run_flow` altında bir flow'un `fresh clear` satırı ve `clear` adımı da
- `transfer_files push`: uygulamanın şu an tuttuğu her şey; yerini klasördeki veri alır
- `manage_app revoke`: uygulamaya verilmiş bir izin, ve `reset_permission`: oturumun sonunda geri konan bir izin
- `manage_app grant`: yalnızca bir iPhone'da; orada `grant` izni "sor" durumuna sıfırlar ve kişinin daha önce verdiği yanıt kaybolur. Bir simulator'ınki ve Android'inki hiçbir şey kaybettirmez ve hiçbir şey sormaz
- `set_device keychain`: uygulamaların anahtar zincirinde tuttuğu her öğe
- `transfer_files prefs`: `value: null` ile bir anahtarı silmek; bir agent'ın sildiği, oturum sonunda geri konur
- `debug_app evaluate` ve `when` ile `break`: çağıranın uygulamanın içinde çalışan kodu, her hata ayıklayıcı için bir kez sorulur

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
