<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo.dark.svg">
    <img src="docs/images/logo.svg" width="320" alt="appdyno">
  </picture>
</h1>

<p align="center">
  <b>Bir yapay zekâ ajanı iOS ve Android uygulamanızı kullansın, test etsin ve ölçsün.</b><br>
  Bir mobil hatayı yeniden üretin, nedenini ölçümlerle bulun ve aynı flow'u yeniden çalışan bir teste dönüştürün.<br>
  Açık kaynak bir MCP sunucusu, komut satırı aracı, TypeScript kütüphanesi ve Mac uygulaması: simulator'da, emulator'da ve gerçek telefonda.
</p>

<div align="center">

[English](README.md) · **Türkçe**

[![npm](https://img.shields.io/npm/v/appdyno)](https://www.npmjs.com/package/appdyno)
[![CI](https://github.com/fatihcimen/appdyno/actions/workflows/ci.yml/badge.svg)](https://github.com/fatihcimen/appdyno/actions/workflows/ci.yml)
[![Lisans: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![fatihcimen/appdyno MCP server](https://glama.ai/mcp/servers/fatihcimen/appdyno/badges/score.svg)](https://glama.ai/mcp/servers/fatihcimen/appdyno)

</div>

```sh
npx -y appdyno install     # appdyno'yu bu Mac'teki MCP istemcilerine ekler, hangilerine olduğunu sorar
```

Node 22 ya da daha yenisi kurulu bir Mac'te. İlk çalıştırma [Hızlı başlangıç](#hızlı-başlangıç) bölümünde; [Mac uygulaması](#kurulum) terminal gerektirmez.

![Gerçek bir çalıştırma: bir MCP istemcisi, appdyno hub'ındaki bir iPhone simulator'ında alışveriş örneğinin ödemesinden geçiyor; sepete üç paket kahve çekirdeği koyup Place order'a geliyor, bu da uygulamayı çökertiyor. Hub'ın altında çağrılardan çizilen bir şerit her çağrıyı sürdüğü süreyle sıralıyor ve yanıt uygulamanın öldüğünü son log satırıyla söylüyor: Fatal error: Index out of range](docs/images/checkout.webp)

<p align="center"><sub>Kurgu değil, gerçek bir çalıştırma: çağrıları bir MCP istemcisi yapıyor, hub ise telefonu gösteriyor ve okuyor. Altındaki şerit o çağrılardan çiziliyor; her biri gerçekte sürdüğü süreyle.</sub></p>

Ajan ekranı öğeler halinde okur; dokunur, yazar, kaydırır. Push bildirimi gönderir, deep link açar, uygulamanın nasıl açıldığını, nasıl kaydığını ve ne kadar bellek tuttuğunu ölçer. Her işlem, ekran durulduktan sonraki haliyle yanıt verir: ajan yaptığı işin sonucunu aynı çağrıda görür. Siz de aynı cihazı canlı bir pencerede izleyip elle kullanabilirsiniz. Hepsi Mac'inizde çalışır; bulut yok, telemetri yok.

## Hızlı başlangıç

Node 22 ya da daha yenisi kurulu bir Mac'te:

```sh
npx -y appdyno install     # appdyno'yu bu Mac'teki MCP istemcilerine ekler, hangilerine olduğunu sorar
```

İstemciyi yeniden başlatın, bir simulator ya da emulator açın veya bir telefon bağlayın ve ajanınıza sorun:

> Uygulamamı aç, ödeme adımlarından geç ve neyin bozulduğunu söyle.

Her adım, cihazın gösterdiğiyle yanıt verir. Bir dokunuş uygulamayı çökertirse aynı yanıt bunu uygulamanın son log satırlarıyla birlikte söyler; sistem crash raporunu o ana dek yazdıysa crash'i de. Bu deponun [alışveriş örneğinden](docs/examples/shop/README.tr.md), bir iPhone simulator'ında alınmış gerçek bir yanıt; bir üründen üç tane alınınca sipariş verirken uygulama çöküyor:

```text
APP_NOT_RUNNING: tapped @7rwa "Place order"; the app died: its process is gone, and no crash report says why yet
its last log lines:
2026-12-18 11:21:59.937 Df Shop[38800:9cb750] (libswiftCore.dylib) Swift/ContiguousArrayBuffer.swift:695: Fatal error: Index out of range
hint: launch_app starts it again, and read_logs with source crashes says why it died once the system has written its report, which can take a minute
```

Ardından `source: crashes` ile `read_logs` fonksiyonun adını verir, `discount(forQuantity:)`; aynı ödeme bir flow olarak kaydedildiğinde de hata düzeltilene kadar CI'da başarısız olur.

Ajandan uygulamanıza bir push göndermesini, uygulamanızın açtığı her bağlantıyı açmasını ya da cold launch'ını ölçüp baseline olarak saklamasını da isteyebilirsiniz. `npx -y appdyno doctor` bu Mac'te neyin eksik olduğunu söyler; [Kurulum](#kurulum) telefonu, Mac uygulamasını ve diğer istemcileri anlatır.

## HAR dosyasındaki HTTP trafiğini inceleyin

Ödeme neden üçüncü denemede tamamlandı? [Örnek HAR dosyasını](packages/testing/src/fixtures/shop.har) [Mac uygulamasının Ağ penceresinde](docs/reference/mirror.tr.md#ağ) **⌘O** ile açın, `checkout` sözcüğünü filtreleyin ve istekleri karşılaştırın. Sunucu sırasıyla **401**, **500** ve **201** döndürdü.

Aynı dosyayı cihaz bağlamadan MCP üzerinden denetlemek için appdyno’yu depo kökünde başlatın ve `capture_network` aracını aşağıdaki parametrelerle çağırın. Denetim dosyayı yerel olarak okur ve istek sayısı değişirse başarısız olur. Ağa istek göndermez.

```json
{
  "action": "check",
  "har": "packages/testing/src/fixtures/shop.har",
  "contains": "checkout",
  "count": 3
}
```

## 1.5'te yeni

- **WCAG'e göre değerlendirilen erişilebilirlik.** Her bulgu hangi ölçütü karşılamadığını, ne kadar emin olduğunu, neyin ölçüldüğünü, öğeyi çizen araç takımını ve orada değiştirilecek API'yi söyler. Bir metnin kontrastı bir kişinin gördüğü gibi okunur ve hiçbir yanıt uygunluk iddia etmez: [Erişilebilirlik standartları](docs/reference/tools.tr.md#erişilebilirlik-standartları).
- **Her ayarın altında yeniden denetlenen bir ekran.** Daha büyük metin, karanlık mod, daha fazla kontrast, kalın metin ve yatay yön tek tek ayarlanır, denetlenir ve geri konur; bir flow da sağdan sola ve uzun bir sahte dilde yeniden çalışır: [Flow'lar](docs/guides/flows.tr.md#sayılar-pano-bir-bildirim-ve-bir-denetim).
- **Deponun tuttuğu bir erişilebilirlik baseline'ı.** CI, bir ekibin kabul ettiği bulgularda değil, yeni bir bulguda başarısız olur: [Erişilebilirlik baseline'ı](docs/guides/accessibility-baseline.tr.md).
- **Görünümler kimin.** `read_screen` `views`, her görünümü SwiftUI'ın mı, UIKit'in mi, Compose'un mu, yoksa Android'in kendi görünümlerinin mi yaptığını söyler; bir release build'in Compose düğümleri de aralarındadır: [Yerel görünümler](docs/reference/tools.tr.md#bir-simulatorda-native-viewlar).
- **Bir iPhone'un ayarları, kendi Ayarlar uygulamasında.** Runner; Web Denetçisi'ni, Otomatik Kilit'i, AssistiveTouch'ı ve telefonun dilini bir kişinin yaptığı gibi ayarlar ve her birini geri koyar: [Yalnızca Ayarlar uygulamasının tuttukları](docs/reference/tools.tr.md#bütün-iphoneun-dili-ve-yalnızca-ayarlar-uygulamasının-tuttukları).
- **Kaydedilmiş bir cihaz parolası.** Yalnızca yazılarak kaydedilir ve kimsenin izlemediği çalıştırmalar için cihazın kendi kilit ekranına yazılır. Hiçbir şey onu geri okumaz: [Kaydedilmiş cihaz parolası](docs/reference/tools.tr.md#kaydedilmiş-cihaz-parolası).
- **Bir web görünümünün ve bir React Native uygulamasının içi.** `inspect_app` `web_measure` bir öğenin kutularını ve hesaplanmış stilini verir, `rn_dev_menu` de geliştirici menüsünü bir simulator'da, bir Android cihazda ve bir iPhone'da açar: [Web görünümleri](docs/guides/evidence.tr.md#web-görünümleri).
- **Anında geçiş yapan ve boyutunu koruyan bir Mac uygulaması.** Hub'da bir simulator'a geri dönüş ilk karesini 112 ms'de gösterir, önceden 506 ms sürüyordu; bir simulator'dan bir emulator'a geçiş de 154 ms'de, önceden 284 ms sürüyordu. İki cihaz arasında gidip gelirken belleği bir çalıştırmada 2 MB içinde, çalıştırmalar boyunca 202 ile 221 MB arasında kalır; önceden 15 turda 403 MB'tan 802 MB'a büyüyordu. Başka bir pencerenin arkasında Cihaz paneli ana iş parçacığını en çok 25 ms tutar, önceden 116 ile 165 ms tutuyordu: [Pencere ve hub](docs/reference/mirror.tr.md).

İki değişiklik 1.4 ile kurulmuş bir düzeni bozabilir; ikisi de bir flow'un `audit` adımında ve bir erişilebilirlik sorununun `rule` alanındadır: [1.4'ten 1.5'e geçiş](docs/guides/upgrade-1.5.tr.md) ikisini de anlatır. Her değişiklik [değişiklik günlüğünde](CHANGELOG.tr.md). 1.3'ten geçerken kapı, karar veremediği bir değişiklikte 3 ile çıkar: [1.3'ten 1.4'e geçiş](docs/guides/upgrade-1.4.tr.md). 1.2'den geçerken 1.3 araçların adlarını değiştirdi: [1.2'den 1.3'e geçiş](docs/guides/upgrade-1.3.tr.md).

## Tek çağrı, tek yanıt

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/one-call.tr.dark.svg">
  <img src="docs/images/one-call.tr.svg" alt="Bir yapay zekâ ajanı Dark seçeneğine dokunmak ister. appdyno öğeyi yeni bir okumayla bulur, cihazda ona dokunur, ekran 200 ms boyunca, en çok 3 saniye içinde durgunlaşana kadar bekler ve durulmuş ekranla neyin değiştiğini döndürür">
</picture>

Ne olduğuna bakmak için ikinci bir çağrı gerekmez, sabit bir bekleme de yoktur. Ekran durulduysa yanıtta `settled`, öncekinden farklıysa `changed` yazar. Reddedilen bir çağrı bir kod ve sonraki adım için bir ipucu taşır.

## Bir ajan neler yapabilir

| bir ajan neler yapabilir                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | araçları                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Görmek ve dokunmak.** Ekranı öğeler halinde okur, bir öğeyi metniyle, id'siyle ya da ref'iyle bulur: dokunur, yazar, kaydırır, öğeyi bulana kadar kaydırır, uzun basar, sürükler, pinch yapar, tuşa basar. Tek çağrıda 30 adıma kadar; tek oturumda da, her biri bir adla, 4 cihaza kadar.                                                                                                                                                                                                             | `use_device` `read_screen` `tap_screen` `type_text` `swipe_screen` `press_key` `run_steps` `check_element` |
| **Yerel görünümler.** Görünüm ağacını, başında onu çizen çatının adıyla verir: SwiftUI, UIKit, Compose, Flutter, React Native ya da bir web görünümü; simulator'da ve Android'de, her görünümün kimin API'siyle değiştirildiği ve tek bir görünümü neyin yerleştirdiğiyle birlikte.                                                                                                                                                                                                                      | `read_screen` `views`                                                                                      |
| **Uygulamanın içi.** Bir web görünümünün sayfaları ve öğeleri, bir öğenin kutuları ve hesaplanmış stiliyle. Bir React Native uygulamasının geliştirici menüsü ve yeniden yüklenmesi. Bir uygulamanın dosyaları, tercihleri ve veritabanları.                                                                                                                                                                                                                                                             | `inspect_app` `transfer_files`                                                                             |
| **Push bildirimleri.** Cihazın kabul ettiği her türde push gönderir; bir başlık ve metinden ya da platformun kendi JSON'undan.                                                                                                                                                                                                                                                                                                                                                                           | `send_push`                                                                                                |
| **Bağlantılar.** Deep link, universal link ya da App Link açar. Kurulu bir uygulamanın açtığı bağlantıları listeler.                                                                                                                                                                                                                                                                                                                                                                                     | `open_link`                                                                                                |
| **Cihaz koşulları.** Karanlık mod, yazı boyutu, kalın metin, dil, yavaş ağ, uçak modu ve biyometri; her biri oturum bitince eski haline döner. Konum ya da bir GPX rotası, ekranın yönü, VoiceOver ya da TalkBack ve bir renk filtresi de. Bir iPhone'da yalnızca Ayarlar uygulamasının tuttuğu ayarlar; kaydedilmiş bir parola da kilitli bir cihazı açar. Bir bellek uyarısı, bir sallama, kitaplığa fotoğraflar ve uygulamayı, sistemin belleği boşaltmak için yaptığı gibi, arka planda sonlandırma. | `set_device` `transfer_files` `manage_app`                                                                 |
| **Ölçüm.** Açılış süresi, kareler, bellek, CPU, ağ verisi ve enerji; platformun kendi araçlarından okunur, ham çıktısıyla saklanır. Performans kapısı, uygulamayı yavaşlatan bir değişikliği başarısız kılar; `appdyno measure` da kendi testleriniz çalışırken uygulamayı izler.                                                                                                                                                                                                                        | `measure_performance` `compare_performance`                                                                |
| **Kanıt.** Video, her adımın raporu, loglar, crash kayıtları, bir simulator'da, Android'de ve bir iPhone'da ağ trafiği, sahte yanıtlanan, tutulan, yeniden gönderilen ya da başarısız kılınan isteklerle; WCAG'e göre değerlendirilen erişilebilirlik, görsel karşılaştırma ve issue açmadan önce okunacak bir sorun raporu.                                                                                                                                                                             | `record_session` `read_logs` `capture_network` `check_screen`                                              |
| **Flow'lar.** Ajanın bir kez yaptığı iş, model olmadan, başka bir cihazda, aynı anda birkaç cihazda ve CI'da yeniden çalışır; orada `appdyno test --parallel` dosyaları bir cihaz pool'unda lane'ler halinde çalıştırır.                                                                                                                                                                                                                                                                                 | `run_flow`                                                                                                 |
| **İnsan da işin içinde.** Ajan cihazı kullanırken sizin de dokunabildiğiniz canlı bir pencere. Face ID gibi yalnızca bir insanın geçebileceği bir yerde ajan size sorar ve "tamam" diyene kadar bekler.                                                                                                                                                                                                                                                                                                  | `show_mirror` `ask_person`                                                                                 |

28 aracın hepsi [Araçlar](docs/reference/tools.tr.md) sayfasında; [1.3.0'dan önceki adlar](docs/guides/upgrade-1.3.tr.md#130dan-önceki-adlar) da orada. Her biri aynı zamanda [bir komut](docs/reference/cli.tr.md) ve [kütüphanede](docs/reference/library.tr.md) bir çağrıdır.

### Push bildirimleri ve bağlantılar

![Gerçek bir çalıştırma: bir MCP istemcisi, hub'daki bir iPhone simulator'ında bir test uygulamasının açtığı bağlantıları listeliyor, deep link'ini açıyor, uygulamanın kendi kodunun gösterdiği bir push gönderiyor, ardından ana ekrana bir tane daha; altta her çağrının gerçek süresi ve yanıtının ilk satırı](docs/images/push-and-link.webp)

<p align="center"><sub>Bir simulator'da, MCP üzerinden gerçek bir çalıştırma; süreler, yükü yüksek bir Mac'te ölçüldüğü gibi.</sub></p>

`send_push`, bildirimi türüne göre gönderir ve sonraki ekranla yanıt verir. Tür verilmezse bu cihazın hangi türleri kabul ettiğini, her birinin hangi yoldan gittiğini ve göndereceği payload'u söyler.

- **Simulator'da** alert `simctl` ile gider ve doğrudan uygulamanın koduna ulaşır: alanlardan ya da badge, ses ve kategori içeren APNs payload'unun kendisinden.
- **Android'de** push her zaman uygulamanın kendisine gider. Firebase Messaging içeren debuggable bir build alert, rich, background ve Live Activity push'larını gerçek FCM mesajları olarak, doğrudan Firebase SDK'sına teslim edilmiş halde alır; Firebase projesi ya da anahtar gerekmez. `tapped`, uygulamayı dokunulmuş bir bildirimin açtığı gibi, push'un verisi onu başlatan intent'te olacak şekilde açar. Başka bir build yalnızca `tapped` alır; yanıt, diğerleri için neyin gerektiğini söyler.
- **APNs kurulduğunda**, yani bir kişi `appdyno push setup apns` ile kurduğunda, simulator APNs'in sandbox'ı üzerinden rich, background, Live Activity, VoIP ve widget push'larını da alır; kabloyla bağlı gerçek bir iPhone da bunları ve alert'i alır. Kurallar sıkıdır: varsayılan olarak sandbox; token yalnızca uygulamanın kendi logundan ya da bir kişinin pencerenin Bildirim panelinde yazdığından; en çok 4 KB (VoIP için 5); dakikada 10 push; hiçbir yanıtta ya da logda anahtar ya da token yok.
- **FCM kurulduğunda**, `appdyno push setup fcm` ile, Android cihaz alert, rich, background ve Live Activity push'larını FCM üzerinden alır; kurallar aynı türdendir.

APNs kurulana kadar gerçek bir iPhone push almaz, yanıt da bunu söyler. FCM'in kendi mesajı API 34 bir emulator'da, veri push'ları ayrıca bir Samsung telefonda da denendi. Apple'a ve Google'a giden istekler kaydedilmiş isteklerle, Apple'a gönderim de yerel bir test sunucusuyla sınanır: denemelerde henüz Apple'ın ya da Google'ın kendi sunucularından geçen bir push gönderilmedi.

`open_link` bir deep link, universal link ya da App Link açar ve vardığı ekranla yanıt verir. Bir uygulamanın kimliği verilirse o uygulamanın açtığı bağlantıları listeler: simulator'da URL şemalarını ve imzasında adı geçen alan adlarını, Android'de her filtreyi `scheme://host/path` biçiminde ve her App Link alan adını Android'in doğrulama durumuyla.

Her türün her cihazdaki durumu ve neyin nerede denendiği: [Push bildirimleri](docs/reference/tools.tr.md#push-bildirimleri).

### Canlı pencere ve hub

<img src="docs/images/hub.tr.webp" width="100%" alt="Karanlık görünümüyle hub: bir yapay zekâ istemcisi kaydırırken alışveriş örneğinin listesinde canlı bir iPhone 17 Pro simulator'ı, araç çubuğunda Yapay zekâ yönetiyor; Performans paneli görüntüyü saniyede 46 kare, CPU'yu %39, belleği 56 MB olarak okuyor">

`appdyno hub`, bu Mac'teki bütün cihazları tek pencerede açar. Ajan bir cihazı kullanırken siz de fare ve klavyeyle kullanabilirsiniz. Performans paneli kareleri, CPU'yu ve belleği anında okur. Yapay Zekâ İstemcileri, bu Mac'teki her MCP istemcisini gerçek durumuyla gösterir ve appdyno'yu ona ekler. Telefon kabloyla bağlanır; `appdyno pair` ile bir kez eşleştirildikten sonra Wi-Fi ile de. Ayrıntılar: [Pencere ve hub](docs/reference/mirror.tr.md).

<p>
  <img src="docs/images/window.tr.webp" width="40.8%" alt="Bir iPhone simulator'ının kendi penceresi, açık görünümüyle; az önce gönderdiği push ana ekranda: Order 42 shipped, Arriving today">
  <img src="docs/images/window-push.tr.webp" width="58.2%" alt="Bir iPhone simulator'ının kendi penceresi, koyu görünümüyle, içinde bir test uygulaması; yanında Gönder paneli Bildirim'de: uygulama, Uyarı türü ve ne olduğu, simulator'ın yalnızca Apple'ın sunucularından aldığı türler, doldurulmuş başlık, metin ve veri">
</p>

<p align="center"><sub>Bir cihazın kendi penceresi, açık ve koyu görünümüyle. Gönder paneli, bir ajanın yaptığı gibi <code>send_push</code> ile push gönderir; bu cihazın kabul ettiği türlerle.</sub></p>

### Veri kaybettiren işi kişi onaylar

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/approval.tr.dark.svg">
  <img src="docs/images/approval.tr.svg" alt="Bir yapay zekâ ajanı bir uygulamanın verisini silmek ister. appdyno durur, çünkü bu veri kaybettirir, ve kişiye istemcinin kendi penceresinde sorar: uygulamayı, cihazı ve neyin kaybolacağını söyler. Kişi evet der; appdyno ancak o zaman veriyi siler ve ajana yanıt verir. Hayır derse ya da yanıt gelmezse hiçbir şey yapılmaz">
</picture>

Ajanın gönderdiği hiçbir şey evet sayılmaz; hiçbir araç bir cihazı silmez ya da sıfırlamaz. Hangi işlemlerin önce kişiye sorulduğu ve kişinin bunlara nasıl önceden izin verdiği: [Önce kişiye sorulanlar](docs/reference/tools.tr.md#önce-kişiye-sorulanlar).

## Hangi cihazda ne çalışır

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/devices.tr.dark.svg">
  <img src="docs/images/devices.tr.svg" alt="Her cihazda ne çalışır: iOS simulator'ı, iPhone, Android emulator'ı ve Android telefon, ekranı okumaktan biyometriye ve ağa kadar satır satır">
</picture>

| cihaz              | gerekenler                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| iOS simulator'ı    | Xcode. Hesap da imzalama da gerekmez                                                                                                                                     |
| iPhone             | Xcode ve Geliştirici Modu. iOS 27 ve sonrasında bu kadar, hiçbir şey kurulmadan sürülür; ölçmek için ve iOS 26 ile öncesinde bir geliştirme imzası ve ona ait bir profil |
| Android emulator'ı | Android Studio'dan ya da Google'ın platform-tools paketinden gelen adb                                                                                                   |
| Android telefon    | adb ve USB hata ayıklama. Bir kez eşleştirildikten sonra Wi-Fi                                                                                                           |

Her ölçümün her cihazdaki durumu ve nasıl kanıtlandığı: [Ne nerede çalışır](docs/reference/perf.tr.md#ne-nerede-çalışır). iPhone'un canlı görüntüsü deneyseldir; Apple'ın belgelenmemiş, değişebilecek servislerine dayanır.

## MCP istemcileri

Yerel bir sunucu başlatabilen her MCP istemcisiyle çalışır. Her birinin durumu:

|                               | istemciler                                                                                       | ne yapıldı                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Test edildi**               | Claude Code, Gemini CLI, opencode, Codex                                                         | her biri 2026-12-07'de, hiçbir model çağrılmadan appdyno 1.5.1'e bağlandı: Claude Code 2.1.333 stdio ve HTTP üzerinden, Gemini CLI 0.72.0 ve opencode 1.19.6 kendi `mcp list` komutlarıyla, Codex CLI 0.174.0 da hesap olmadan 28 aracı listeleyen uygulama sunucusu üzerinden; bir Codex oturumu giriş ister ve denenmedi. Claude Code 2.1.319, 2026-11-08 ve 2026-11-09'da bir iPhone 17 Pro simulator'ına (iOS 27.2) ve bir API 34 emulator'ına karşı çalıştırıldı |
| **Kuruldu, henüz bağlanmadı** | Cline                                                                                            | `appdyno install` dosyasını yazdı; Cline CLI 3.0.76 2026-12-07'de dosyayı okudu ve appdyno'yu listeledi, ama giriş yapılmadan oturum başlatmadığı için bağlanmadı                                                                                                                                                                                                                                                                                                     |
| **Çalışması beklenir**        | Claude Desktop, ChatGPT, Cursor, VS Code, Devin Desktop (eski adıyla Windsurf), Antigravity, Zed | denenmedi: her biri bir hesap, bir lisans ya da bir pencere ister. `appdyno install` her birinin dosyasını kendi belgelerinin dediği gibi yazar                                                                                                                                                                                                                                                                                                                       |

Her çalıştırma [Neyle denendi](docs/guides/clients.tr.md#neyle-denendi) bölümündedir.

## Kurulum

appdyno'yu nasıl kullanacağınıza göre en kısa yol:

| istediğiniz                         | yapmanız gereken                                                                                                                                                                                                                                     |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MCP istemcinizde appdyno            | `npx -y appdyno install`, ardından istemciyi yeniden başlatın. Hangi istemcilere ekleneceğini sorar; `--dry-run` değişikliği önce gösterir                                                                                                           |
| terminalsiz, masaüstü eklentisi     | `appdyno-<version>.mcpb` dosyasını [son sürümden](https://github.com/fatihcimen/appdyno/releases/latest) indirin ve Claude Desktop'ta açın. Dosyadan çıkan sunucuyu `scripts/check-mcpb.mjs` çalıştırır; dosyayı uygulamada açmak burada denenmedi   |
| Homebrew ile, Mac uygulaması        | `brew install --cask fatihcimen/appdyno/appdyno`, ardından menü çubuğundan Tüm Yapay Zekâ İstemcilerine Ekle'yi seçin ve istemciyi yeniden başlatın                                                                                                  |
| terminalsiz, Mac uygulaması         | `Appdyno-<version>-arm64.dmg` dosyasını [sürümler](https://github.com/fatihcimen/appdyno/releases) sayfasından indirin, Applications'a sürükleyin ve menü çubuğundan Tüm Yapay Zekâ İstemcilerine Ekle'yi seçin, ardından istemciyi yeniden başlatın |
| bir TypeScript projesinde kütüphane | `npm install appdyno`, ardından `import { connect } from 'appdyno'`: bkz. [Kütüphane](docs/reference/library.tr.md)                                                                                                                                  |

Her biri bir Mac ve kullanılacak bir cihaz ister: [4. adım](#4-cihazı-hazırlayın) bir cihazı hazırlar. Android için istemcinin sunucusu ve kütüphane Linux'ta da çalışır: bkz. [Linux'ta](#linuxta). `npx -y appdyno` çalıştıran bir istemci her açılışta npm'e son sürümü sorar; appdyno, 2. adımın kurduğu gibi global olarak kuruluysa sormaz: npx o zaman o kurulumu çalıştırır, onu da yalnızca `appdyno update` değiştirir; böylece 3. adımın yazdığı giriş tek bir sürümde kalır. Aşağıdaki adımlar aynı yolların ayrıntılı halidir.

### 1. Gerekenler

| ne için                          | gereken                                                                                                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| appdyno                          | iOS için bir Mac; Android için bir Mac ya da Linux; ve Node 22 ya da üstü. Mac uygulaması kendi Node'unu taşır; npm'den kurulunca hub'ın penceresi Xcode'u ya da Command Line Tools'u ister |
| iOS simulator'ı ya da iPhone     | Xcode ve iOS 17 ya da üstü                                                                                                                                                                  |
| Android emulator'ı ya da telefon | Android Studio'dan ya da Google'ın platform-tools paketinden gelen `adb` ve Android 8.0 (API 26) ya da üstü                                                                                 |

### 2. appdyno'yu edinin

```sh
npm install -g appdyno     # appdyno komutunu kurar
```

Ya da kendi Node'unu taşıyan Mac uygulamasını alın:

```sh
brew install --cask fatihcimen/appdyno/appdyno
```

Terminal olmadan, bunun yerine `Appdyno-<version>-arm64.dmg` dosyasını [sürümler](https://github.com/fatihcimen/appdyno/releases) sayfasından indirip Applications'a sürükleyin. Apple silicon işlemcili, macOS 13.5 ya da üstü bir Mac'te çalışır. Menü çubuğundaki Tüm Yapay Zekâ İstemcilerine Ekle 3. adımı yapar, aynı yerdeki PATH'e Ekle de 5. adımın çalıştırdığı `appdyno` komutunu terminalinize verir. Bkz. [Mac uygulaması](docs/guides/clients.tr.md#mac-uygulaması). appdyno'yu bunun yerine kaynak koddan derlemek için bkz. [CONTRIBUTING.tr.md](CONTRIBUTING.tr.md).

### 3. MCP istemcinize ekleyin

```sh
appdyno install --dry-run  # bulduğu her istemci için değişikliği gösterir, hiçbir şey yazmaz
appdyno install            # hangi istemcilere ekleneceğini sorar; --yes hepsini seçer
```

Yalnızca appdyno'nun girdisini değiştirir, dosyanın yanına bir yedek bırakır; `appdyno install --remove` girdiyi kaldırır. Ardından istemciyi yeniden başlatın. Başka bir istemci için şunu sunucu listesine ekleyin:

```json
{
  "mcpServers": {
    "appdyno": { "command": "npx", "args": ["-y", "appdyno", "mcp"] }
  }
}
```

Dock'tan açılan bir istemci `npx`'i bulamayabilir: `spawn npx ENOENT` derse [Uygulama npx'i veya adb'yi bulamıyor](docs/guides/clients.tr.md#uygulama-npxi-veya-adbyi-bulamıyor) bölümüne bakın.

Claude Desktop, appdyno'yu terminal olmadan tek bir dosyadan kurar: `appdyno-<version>.mcpb` dosyasını [son sürümden](https://github.com/fatihcimen/appdyno/releases/latest) indirip açın. Bkz. [Claude Desktop](docs/guides/clients.tr.md#claude-desktop).

### 4. Cihazı hazırlayın

- **iOS simulator'ı**: başka bir şey gerekmez. Xcode'un Simulator uygulamasından açın ya da ajanınızdan açmasını isteyin. appdyno'nun yardımcısını gerektiren ilk işlem, sürümün derlediği yardımcıyı (1 MB'tan küçük) sürümün GitHub'daki sayfasından indirir ve yalnızca sha256'sı paketin taşıdığıyla aynıysa kullanır; kullanamazsa bir tane derler, bu birkaç dakika sürer. `--no-fetch` ya da `APPDYNO_NO_FETCH=1` indirmeyi kapatır. `appdyno ios build` bunu simulator ve iPhone için önceden yapar; iPhone'un yardımcısı her zaman derlenir. Eski sürümlerin build'lerini de siler; çalışan bir sürecin hâlâ kullandığı build'e dokunmaz.
- **Android emulator'ı**: Android Studio'nun Device Manager'ında bir sanal cihaz oluşturup başlatın. Android SDK'sı olmayan Apple silicon'lu bir Mac'te ajanınızdan bir tane oluşturmasını isteyin ya da hub'da Bir Android Emulator'ı Oluştur'a basın: appdyno önce size sorar, sonra Google'ın emulator'ını ve bir Android 16 image'ını, 2,3 GB, sha256'larıyla doğrulayarak indirir; Java ve Android Studio gerekmez. Bkz. [Bir simulator ya da emulator başlatmak](docs/reference/tools.tr.md#bir-simulator-ya-da-emulator-başlatmak).
- **Android telefon**: geliştirici seçeneklerini açın (Ayarlar, Telefon hakkında, Derleme numarasına yedi kez dokunun), ardından orada USB hata ayıklamayı açın. Kabloyu takın ve telefonun sorusuna İzin ver deyin. Wi-Fi için Kablosuz hata ayıklama altında, eşleme koduyla cihaz eşleştirmeyi seçerek bir kez eşleştirin: `appdyno pair <address> <code>`.
- **iPhone**: kabloyu takın ve Güven deyin, Geliştirici Modu'nu açın. iOS 27 ve sonrasında bu kadar: kendisi için imzalanmış bir runner yoksa üzerine hiçbir şey kurulmadan sürülür; bir okuma runner'ın 0,1 saniyesi yerine yaklaşık 1,5 saniye sürer ve ölçüm reddedilir. Runner için ve iOS 26 ile öncesinde ona bir geliştirme imzası ve ona ait bir profil verin: [iPhone veya simulator](docs/guides/clients.tr.md#iphone-veya-simulator) adım adım anlatır. Kabloluyken bir kez eşleştirilince (`appdyno pair --device <udid>`) canlı pencerede Wi-Fi üzerinden görünür; sürmek için kablo gerekir.

### 5. Kontrol edin

```sh
appdyno doctor             # neyin kurulu, neyin eksik olduğunu ve nasıl düzeltileceğini söyler
appdyno devices            # neler bağlı
appdyno read-screen        # ekranda ne var
appdyno hub                # bütün cihazlar, dokunabileceğiniz tek pencerede
appdyno perf survey --app com.example.app   # bu cihazdaki her ölçüm, ardından hepsini gösteren bir sayfa
```

Birden fazla cihaz bağlıyken bir komut sürdüğü cihazı adlandırır, `appdyno read-screen --device <serial>`, ve aynı klasörde çalışan sonraki komutlar onu korur. `use_device` diyen bir ret bunu bir ajana söyler: komut satırında karşılığı `--device`'tır.

[İstemci bağlamak](docs/guides/clients.tr.md) her istemciyi adım adım anlatır; hiçbir şey kurulu değilken bir telefonu, imzalama dahil, baştan nasıl hazırlayacağınızı gösterir.

### Linux'ta

appdyno, Android cihazlarını Linux'tan da sürer: MCP sunucusu, komut satırı ve kütüphane. iOS cihazları, canlı pencere, hub ve Mac uygulaması bir Mac ister; her biri tek satırla reddedilir, örneğin `iOS devices need a Mac; this host is Linux`. Kişi komut satırını ve bir test çalıştırmasının rapor sayfasını okur. GitHub'ın `ubuntu-latest` imajında, Ubuntu 24.04 ve 26.04 olarak, x86-64 üzerinde, her birinde KVM altında bir API 34 emulator'ı ile denendi; başka bir dağıtımda ya da işlemcide denenmedi, orada USB'ye bağlı bir telefon da denenmedi.

1. Node 22 ya da üstü, ardından `npm install -g appdyno`.
2. Android SDK ve onu gösteren `ANDROID_HOME`; o yoksa Android Studio'nun `~/Android/Sdk` klasörüne bakılır. Yalnızca `adb` için `appdyno tools install adb --accept-license`, Google'ın Linux için platform-tools paketini, yalnızca x86-64 için, sha256'sıyla doğrulayarak indirir.
3. Bir emulator için ayrıca:
   - KVM: `/dev/kvm` sizin okuyup yazabileceğiniz bir dosya olmalı. Firmware'de sanallaştırmayı açın, kendinizi `/dev/kvm` dosyasının sahibi olan gruba, çoğunlukla `kvm`, ekleyin ve yeniden oturum açın.
   - PulseAudio'nun kütüphanesi: emulator'ın QEMU'su `libpulse.so.0` olmadan, `-no-audio` ile bile, hemen kapanır. Ubuntu'da: `sudo apt-get install libpulse0`.
   - Tek bir AVD klasörü: `avdmanager`, bir AVD'yi emulator'ın bakmadığı bir yerde yapabilir. İkisi için de `ANDROID_AVD_HOME` ayarlayın, AVD'yi yapın ve `emulator -list-avds` onu listeliyor mu bakın.
4. `appdyno doctor` bunların her birini denetler ve `avdmanager` aracının, emulator'ın görmediği bir AVD'yi tuttuğu klasörü söyler.

Durum `$XDG_STATE_HOME/appdyno` altında, o yoksa `~/.local/state/appdyno` altında; indirilenler `$XDG_CACHE_HOME/appdyno` altında, o yoksa `~/.cache/appdyno` altında tutulur. `unzip`, bir APK'nın kimliğini kurulurken okur ve indirileni açar; paylaşılacak bir test çalıştırmasının kopyasını da `zip` paketler. `--open` bir sayfayı varsa `xdg-open` ile açar; yolu her durumda yazdırılır. `ask_person` aracının sorduğu, terminalde bir satırdır.

## Gerçek uygulamalarda

Wikipedia'nın kendi deposundan derlenmiş debug build'i, hub'da bir Android emulator'ında: bir MCP istemcisi Istanbul'u arar, makaleyi açar, iki satıra bölünen bir bağlantıya dokunur, o makaleyi okur ve ölçer. Her çağrı gerçektir ve yanında aldığı süre yazar:

![Gerçek bir çalıştırma: bir MCP istemcisi, appdyno hub'ında bir Android emulator'ında Wikipedia'nın debug build'ini kullanıyor; Istanbul'u arıyor, makaleyi açıyor, Hagia Sophia bağlantısına dokunup makalesini okuyor, Performance paneli de kareleri, CPU'yu ve belleği okuyor](docs/images/wikipedia.webp)

Makale ve resmi Wikipedia'nındır, kendi lisanslarıyla.

Beş açık kaynak uygulamanın yedi build'i, her biri deposunun derlediği gibi; bir Android emulator'ında (API 34) ve bir iOS simulator'ında (iOS 27.2) debug build'ler, bir M5 Pro'da, 2026-11-13'te:

| uygulama           | ne ile yazılmış                                      | cold launch | bellek | kaydırma                          |
| ------------------ | ---------------------------------------------------- | ----------- | ------ | --------------------------------- |
| Wikipedia, Android | Kotlin, view'lar, makaleler bir web view'da          | 2.098 ms    | 197 MB | %4,4 takılan, p95 30 ms           |
| Now in Android     | Kotlin, Jetpack Compose                              | 1.912 ms    | 179 MB | %3,3 takılan, p95 32 ms           |
| AntennaPod         | Java, view'lar                                       | 1.451 ms    | 107 MB | %1 takılan, p95 31 ms             |
| Wonderous, Android | Flutter                                              | 1.345 ms    | 188 MB | kendi yüzeyi: 60 fps, p95 16,7 ms |
| Wikipedia, iOS     | Swift, Objective-C, UIKit, makaleler bir web view'da | 3.191 ms    | 230 MB | %6,4 takılan, p95 32 ms           |
| NetNewsWire        | Swift, UIKit                                         | 2.492 ms    | 57 MB  | %2,1 takılan, p95 16,7 ms         |
| Wonderous, iOS     | Flutter                                              | 3.519 ms    | 298 MB | %2,1 takılan, p95 16,7 ms         |

Cold launch, bir ısınmanın ardından 5 açılışın medyanıdır: Android'de sistemin bildirdiği ilk kareye kadar geçen süre, simulator'da kare probunun gördüğü ilk kareye kadar geçen süre. Bellek, kaydırmadan sonra Android'in PSS'i ve iOS'un fiziksel ayak izidir. Kaydırma, 5 kaydırmalık 3 turun medyanıdır; Android'deki Wonderous kendine ait bir yüzeye, sistemin saydığı karelerin dışında çizer, bu yüzden onun yerine o yüzeyin kareleri okunur. Bir simulator'ın ve bir emulator'ın sayıları bu Mac'indir ve bir debug build, bir release build'den yavaştır: bir çalıştırmayı bir sonrakiyle karşılaştırmaya yarar, bir telefonun ne kadar hızlı olduğunu söylemez.

Onları denemek appdyno'da neyin düzeltilmesi gerektiğini gösterdi. LeakCanary'li bir debug build gibi iki launcher activity'si olan bir uygulama sistemin seçicisini başlatıyor ve 0 ms'lik bir cold launch ölçüyordu; iki satıra bölünen bir bağlantıya dokunuş da satırların arasına iniyordu. Her düzeltme [değişiklik günlüğünde](CHANGELOG.tr.md).

## Hız

5 çalıştırmanın medyanı; MCP üzerinden stdio ile, fixture uygulamasında, 1.6.0'da, bir M1 Pro'da, 2026-12-19'da. iPhone bir 13 Pro Max, Android telefon Android 16'lı bir Xiaomi 25078RA3EY:

| çağrı                | iOS simulator'ı | Android emulator'ı | iPhone   | Android telefon |
| -------------------- | --------------- | ------------------ | -------- | --------------- |
| ekranı okumak        | 26 ms           | 20 ms              | 205 ms   | 79 ms           |
| koordinatla dokunmak | 1.026 ms        | 501 ms             | 1.067 ms | 856 ms          |
| seçiciyle dokunmak   | 1.043 ms        | 680 ms             | 1.215 ms | 883 ms          |
| bir alana yazmak     | 1.513 ms        | 709 ms             | 2.358 ms | 1.196 ms        |
| ekran görüntüsü      | 136 ms          | 38 ms              | 198 ms   | 315 ms          |

Dokunuş, ekran 200 ms boyunca durgun kalana kadar bekler ve neyin değiştiğini söyler; bu yüzden süresinin çoğu uygulamanın kendisine aittir. Bir kaynak kopyasında, `pnpm build` sonrasında ve fixture uygulaması cihazda kuruluyken `node scripts/speed.mjs <device id>` aynı çağrıları sizin Mac'inizde çalıştırır. Her çağrı, sürenin nereye gittiği ve her birinin neyi kanıtladığı: [Hız](docs/reference/perf.tr.md#hız).

**Uzun oturumlar.** 2026-12-02'de, bir M1 Pro'da, iOS 27.2'li bir iPhone 17 Pro simulator'ı ve API 37'li bir Pixel 6 emulator'ı, her biri kütüphane üzerinden 30 dakika ve tek bir MCP sunucusu üzerinden 20 dakika kullanıldı. Kütüphane simulator'da 1.382, emulator'da 2.784 çağrı yaptı, sunucu ise 1.264 ve 2.097: her çağrı yanıtlandı. iOS runner'ı baştan sona 345 MB'ta, Android ajanı 48 ile 56 MB arasında kaldı ve iki oturum da kapandıktan sonra çalışan hiçbir şey kalmadı. Sürüm taraması her çağrı için bellek büyümesini ve geç çağrıların erken çağrılara göre gecikmesini değerlendirir; büyüyen ya da yavaşlayan bir çalıştırmayı başarısız sayar: [CI ve sürümler](docs/reference/ci.tr.md).

## Belgeler

| okuyun                                              | ne için                                                                       |
| --------------------------------------------------- | ----------------------------------------------------------------------------- |
| [İstemci bağlamak](docs/guides/clients.tr.md)       | appdyno'yu MCP istemcinize bağlamak ve bir telefonu hazırlamak                |
| [Flow'lar](docs/guides/flows.tr.md)                 | ajanın yaptığını kaydetmek, model olmadan yeniden oynatmak, CI'da çalıştırmak |
| [Kanıt](docs/guides/evidence.tr.md)                 | geride bir video, rapor, ağ kaydı ya da görsel fark bırakmak                  |
| [Performansı ölçmek](docs/guides/performance.tr.md) | bir uygulamayı ölçmek, baseline tutmak, yavaşlatan değişikliği durdurmak      |
| [Araçlar](docs/reference/tools.tr.md)               | her araç, her platformun neyi yapıp neyi yapamadığı                           |
| [Nasıl yapıldığı](docs/architecture.tr.md)          | parçaların nasıl birleştiği, kodu değiştirecek olan için                      |

Diğer başvuru sayfaları [belgelerin dizininde](docs/README.tr.md).

## Güvenlik

Yalnızca yereldir: varsayılan olarak ağdan bağlantı dinlemez, telemetri yoktur; hangi cihazlara, uygulamalara ve bağlantılara dokunabileceğine siz karar verirsiniz. Test cihazı ve test hesapları kullanın. Kimsenin izlemediği çalıştırmalar için bir cihazın parolası, yalnızca yazılarak, kaydedilebilir: nerede saklandığını ve sınırlarını [Kaydedilmiş cihaz parolası](docs/reference/tools.tr.md#kaydedilmiş-cihaz-parolası) anlatır. Bkz. [SECURITY.tr.md](SECURITY.tr.md).

## Katkıda bulunmak

Bkz. [CONTRIBUTING.tr.md](CONTRIBUTING.tr.md) ve [Davranış Kuralları](CODE_OF_CONDUCT.tr.md). Sürümler [CHANGELOG.tr.md](CHANGELOG.tr.md) dosyasında.

## Lisans

MIT. Bkz. [LICENSE](LICENSE).
