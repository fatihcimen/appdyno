# Mimari: appdyno'nun parçaları nasıl birleşir

[English](architecture.md)

appdyno'yu değiştirmek üzere olan kişi için: parçalar nasıl birleşir ve neden bu biçimdedir.

Okuduktan sonra ihtiyacınız olan klasörü kolayca bulabilmelisiniz.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/overview.tr.dark.svg">
  <img src="images/overview.tr.svg" alt="Bir yapay zekâ ajanı, bir kişi ya da bir betik sorar; Mac'inizdeki appdyno yönetir, gösterir, ölçer ve saklar; simulator'lara, emulator'lara ve telefonlara ulaşır">
</picture>

appdyno Mac'inizde çalışır, başka hiçbir yerde değil. Servis yok, daemon yok, telemetri yok. Her komut, MCP sunucusu ya da pencere kendi başına bir süreçtir; süreçler bir cihazı, onu kimin tuttuğunu söyleyen küçük bir dosya aracılığıyla paylaşır.

## Paketler

TypeScript'teki her şey `packages/` altındadır. Bir paket yalnızca buradaki haritada kendi altında kalanları içe aktarabilir.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/package-map.tr.dark.svg">
  <img src="images/package-map.tr.svg" alt="Paket haritası: en üstte appdyno; ops'un üstünde mcp, cli ve hub; flows ve perf'in üstünde ops; en altta core ve protocol; üç sürücünün adını yalnızca en üstteki paket anar">
</picture>

| paket            | içindekiler                                                                             |
| ---------------- | --------------------------------------------------------------------------------------- |
| `protocol`       | Host ile bir cihaz arasındaki her mesaj, bir şema olarak. Hiçbir şeye bağımlı değildir. |
| `core`           | `Device` portu, bir ekranı okumak, yansıtma oturumu, durum dosyaları.                   |
| `driver-android` | adb, Android ajanı, Android'in ölçümleri.                                               |
| `driver-apple`   | Simulator'lar ve iPhone'lar, runner, yardımcılar, Apple'ın ölçümleri.                   |
| `driver-cloud`   | BrowserStack'in ve TestMu'nun telefonları, WebDriver üzerinden.                         |
| `flows`          | `.flow` biçimi: ayrıştırma, kaydetme, yeniden oynatma, dışa ve içe aktarma.             |
| `perf`           | Bir ölçümün kayıtları, kapı, dashboard. Cihaz yok.                                      |
| `ops`            | Araçlar. Her biri bir `Op`: bir ad, bir şema, bir handler.                              |
| `mcp`            | MCP sunucusu, stdio ya da Streamable HTTP üzerinden.                                    |
| `cli`            | Komut satırını ayrıştırma, `install`, `update`.                                         |
| `hub`            | Pencereleri yönetir: hub'ın listesi, kayıt, ölçümler, bir kişinin girdisi.              |
| `appdyno`        | Yayımlanan tek paket. Diğerlerini birbirine bağlar ve giriş noktalarını tutar.          |

`packages/testing`, testlerin paylaştığı sahteleri tutar. Hiçbir şeyin içinde gönderilmez ve harita onu dışarıda bırakır.

Bunu üç karar biçimlendirir.

**Bir araç bir kez yazılır.** `packages/ops` içindeki bir `Op`, bir MCP istemcisi için bir araç, komut satırında bir komut, bir flow'da bir adım ve kütüphanede bir çağrıdır. Böylece bir düzeltme dördüne birden ulaşır ve hiçbiri diğerlerinden ayrı düşemez.

**Bir sürücünün adını yalnızca en üstteki paket anar.** `ops`, `core` içindeki `Device` portuna karşı çalışır. Ona Android ve Apple sürücülerini veren tek yer `appdyno/src/providers.ts`'dir. Bu, iki platformun birbirine yaslanmasını önler; yeni bir platformun tek bir paket olmasının nedeni de budur. Başka nelere dokunduğunu [appdyno üzerinde çalışmak](reference/development.tr.md#yeni-bir-platform) listeler.

**Tek bir paket yayımlanır.** `packages/appdyno/scripts/bundle.mjs`, çalışma alanını ve her bağımlılığı `dist` içine gömer; böylece bir kurulum başka bir paket gerektirmez. Üç giriş noktası, yani komut satırı, `appdyno` ve `appdyno/device`, ortak kodlarını yanlarındaki chunk'larda bir kez paylaşır. Denetlemediğimiz host'ların yüklediği masaüstü eklentisi ve Mac uygulaması ise komut satırını tek bir dosyada, bütün olarak build edilmiş taşır (`packages/appdyno/scripts/bundling.mjs`). Diğerleri `private`'tır. Paketler arasında adla içe aktarırsınız; aşağıdaki kurallar bu içe aktarmaları haritaya bağlı tutar.

## Bir araç çağrısı

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/tool-call.tr.dark.svg">
  <img src="images/tool-call.tr.svg" alt="Bir araç çağrısı: istemci tap_screen çağırır; mcp onu ops'taki araca iletir; araç ekranı okur, sonra sürücü üzerinden ajana tek bir act isteği gönderir; ajan ekranın durulmasını bekler ve yanıt verir">
</picture>

Bir ajanın en çok yaptığı şey bakmak, işlem yapmak ve yeniden bakmaktır. Tasarımın büyük kısmı bu döngüye hizmet eder.

**Yanıt ekranı taşır.** Bir işlem durulmuş ekranı, neyin değiştiğini gösteren bir diff olarak döndürür; böylece bir istemcinin ne olduğunu görmek için ikinci bir çağrıya ihtiyacı olmaz. `settled`, ekranın durgunlaştığını söyler. `changed`, öncekinden farklı olduğunu söyler.

**Ekranın ne zaman durgun olduğuna ekrana en yakın taraf karar verir.** Ajan ya da runner ekranı izler ve ekran 200 ms boyunca sessiz kaldığında, en çok 3 s içinde, yanıt verir. Bunu cihazda yapmak gidiş-dönüş gerektirmez ve hiçbir şey kıpırdamazken hat sessiz kalır. Runner'ı olmayan bir simulator aynısını Mac'te, `packages/driver-apple/src/simsettle.ts` içinde, kendi zamanlamalarıyla yapar: orada bir okuma yaklaşık 30 ms sürer, bu yüzden daha sık bakabilir. Kurallar ve pencerenin neleri yakaladığı [protokolde](reference/protocol.tr.md#durulma).

**Bir seçici son anda çözülür.** Hedef, dokunuştan hemen önce, yeni bir okumada bulunur. Arada kıpırdayan bir ekran onu yanlış yere gönderemez. Birden çok eşleşme, ref'leriyle birlikte reddedilir. Bir tahmin başarı gibi görünürdü.

**Bir ret öğretir.** Başarısız bir çağrı, bir `code` ve bir `hint` taşıyan bir `isError` yanıtıdır; başarısız bir işlem dokunuşunun gidip gitmediğini de söyler. Argümanlar geldiklerinde sıkı biçimde denetlenir; bir sunucunun neye dokunabileceğini her zaman seçenekleri belirler, hiçbir zaman bir araç çağrısı değil.

Her platformun kendi giriş yolu vardır. Bir simulator'ın hiç ajana ihtiyaç duymadığı yer dışında hepsi aynı protokolü konuşur.

| cihaz     | orada ne çalışır                                              | Mac ona nasıl ulaşır                                     |
| --------- | ------------------------------------------------------------- | -------------------------------------------------------- |
| Android   | ajan: shell kullanıcısı olarak çalışan bir `app_process`      | adb sunucusu üzerinden, token ile bir abstract soket     |
| simulator | başta hiçbir şey: Mac'teki yardımcılar okur, dokunur ve yazar | yardımcılar; runner ilk okumada onların arkasında başlar |
| iPhone    | runner, bir XCTest paketi                                     | `usbmuxd` ya da Wi-Fi için eşlenince bir tünel           |

## Bir pencere

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/touch-and-frame.tr.dark.svg">
  <img src="images/touch-and-frame.tr.svg" alt="Bir dokunuş ve bir görüntü: her cihaz pencereyi kendi yoluyla besler; bir dokunuş her zaman pencereden Node'a, sonra cihaza gider">
</picture>

Bir pencere cihazın kendisi gibi hissettirmelidir. Biçimini bu belirler.

**Pencere native'dir, kontrol düzlemi Node'dur.** `mac/Viewer` içindeki görüntüleyici Objective-C ve Swift'tir ve her pencere için bir süreçtir: yeni parçaları Swift'tir, bir görüntünün içinden geçtiği yerler Objective-C kalır. Bir sürüm onu derlenmiş taşır; bir checkout ilk kullanımda `clang` ve `swiftc` ile derler. Görüntüyü çözer ve çizer. Node yayınları başlatır ve durdurur, girdiyi taşır ve neyin yanlış olduğunu adıyla söyler. İkisi görüntüleyicinin stdin ve stdout'unda, her seferinde bir satır JSON konuşur. Her mesajı, pencerenin nasıl çalıştığını anlatan sayfadaki [iletişim protokolü](reference/mirror-internals.tr.md#pencerenin-iletişim-protokolü) listeler.

**Bir görüntü var olan en kısa yolu izler.** Bir Android telefonda görüntüleyici ajana kendisi bağlanır, böylece Node hiçbir kareyi görmez. Bir simulator yüzeyini paylaşır, bir emulator de bir dosyayı doldurur. Node'un bunlardaki tek payı yeni bir karenin geldiğini söylemektir. İstisna iPhone'dur: yayınını Node sürecinin bir worker thread'i tutar ve bu thread adlandırılmış bir pipe'a yazar.

**Bir dokunuş tek bir yol izler ve bir kişinin girdisi hiç beklemez.** Her dokunuş `MirrorSession` ve cihazın `Mirror.input`'u üzerinden geçer. Android'de bu kendi başına bir bağlantıdır, böylece bir parmak bir sürücünün yaptığı işin arkasında sıraya girmez.

Bir kişi ve bir ajan bir cihazı aynı anda kullanabilir. Bir ajanın çağrıları sürücü üzerinden, bir kişinin girdisi pencerenin oturumu üzerinden geçer. Hub'ın eklediği şeyler `packages/hub` içindedir ve hub işi yalnızca bir dokunuşun yanında sıraya koyar, asla önünde değil.

## Ölçmek

Her ölçüm platformun kendi araçlarından okunur ve geldiği ham çıktıyla birlikte saklanır. Okunamayan bir sayı adıyla reddedilir, asla sıfır olarak bildirilmez. Her cihazın neyi okuyabildiğini [Ne nerede çalışır](reference/perf.tr.md#ne-nerede-çalışır) söyler.

Bir çalıştırma `packages/perf` içinde bir kayıt kümesine dönüşür; bir baseline da bir çalıştırma kümesidir. Kapı bunları tek bir fonksiyonda, `compareMetric` içinde, şu sırayla karşılaştırır.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/perf-gate.tr.dark.svg">
  <img src="images/perf-gate.tr.svg" alt="Kapı nasıl karar verir: sırayla yedi soru, her biri bir kararla biter: new, refused, ok, few-samples, improvement, noisy ya da regression">
</picture>

Önemli olan sıradır. Bir değişiklik bir tabanı, bir sıra testini ve baseline'ın çalıştırmadan çalıştırmaya kendi oynamasını geçmelidir. Bir çalıştırmanın örnekleri onun yükünü ve ısısını paylaşır; bu yüzden değişmemiş bir uygulamanın iki çalıştırması, yalnızca bir sıra testine bakılırsa çoğu zaman anlamlı biçimde farklıdır. Her parçayla ve her parça olmadan oranlar [Kapı](reference/perf.tr.md#kapı) bölümünde.

Karar veremeyen bir kapı geçirmemelidir. Bu yüzden `few-samples`, `noisy` ve `refused` hepsi 1 ile çıkar.

## Native kod

| klasör             | dil         | ne olduğu                                                                                    |
| ------------------ | ----------- | -------------------------------------------------------------------------------------------- |
| `android/agent`    | Kotlin      | Cihazdaki ajan: ağaç, girdi, durulma, video yayını.                                          |
| `android/netprobe` | Java        | Ağ probe'u, debuggable bir uygulamaya başlarken yüklenir.                                    |
| `android/shop`     | Kotlin      | Alışveriş örneğinin Android'i; hatası ve sözleri iOS'takiyle aynıdır.                        |
| `ios/Runner`       | Swift       | XCTest runner'ı, bir simulator'da ya da bir telefonda.                                       |
| `ios/RunnerCore`   | Swift       | Runner'ın cihaz olmadan verdiği kararlar, `swift test` ile test edilir.                      |
| `ios/SimHelper`    | Objective-C | Bir simulator'ın ihtiyaç duyduğu yardımcılar: dokunma, erişilebilirlik, başlatma, probe'lar. |
| `mac/Viewer`       | karma       | Pencere ve hub: Objective-C, yeni parçalarında Swift.                                        |
| `mac/App`          | karışık     | Mac uygulamasının kabuğu: menü çubuğu, başlatıcı, simge, cask.                               |
| `mac/TextScan`     | Objective-C | Bir ekranın sözcüklerini ağaç olmadan okuyan `TextScan`.                                     |

`android/fixture` ve `ios/Fixture` test uygulamalarıdır. Her birinde bilinen maliyetler yerleşiktir, böylece bir ölçüm bir doğruya karşı denetlenebilir: 40 ms çizen bir ekran, 50 MB'lık bir ayırma, 500 ms'lik bir takılma.

## Durum

| ne                                                                        | nerede                                                                                                                               |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| bir cihazı kim tutuyor, ajan adresleri                                    | `~/Library/Caches/appdyno`, Linux'ta `~/.local/state/appdyno` ya da `APPDYNO_STATE_DIR`                                              |
| çalıştırmalar, trace'ler                                                  | aynı klasörün altında ya da `--measurements`                                                                                         |
| komut satırının derlenmiş kodu                                            | kendi geçici klasörünüz, içinde `node-compile-cache`: Node'undur; başkalarının yazabildiği bir klasörde tutulmaz                     |
| kayıtlı bir parolanın yanlış denemeleri, bir iPhone'un Wi-Fi eşleştirmesi | `~/Library/Application Support/appdyno`, Linux'ta `~/.local/state/appdyno`: bir temizleyicinin boşalttığı bir önbellek klasörü değil |
| baseline'lar ve bütçeler                                                  | projenizde `.appdyno/perf/`, commit etmek için                                                                                       |

Bir cihaz üzerindeki talep bir pid ve bir başlangıç zamanı tutar; böylece ölü bir sahibin talebi talep sayılmaz ve bir crash'ten sonra temizlenecek bir şey kalmaz. Her birim testi çalıştırması kendi klasörünü alır ve sizin gerçek durumunuza ulaşamaz.

**Bir oturumun değiştirdikleri, süreç öldürülse bile geri alınır.** Her koşul değişmeden önce eski değeri ve sahibiyle yazılır ve oturumun sonu onu geri koyar. Bir cihazda başlayan oturum, artık ölmüş bir sahibin orada bıraktığını geri koyar. İstemcisinin bitirdiği bir sunucu, bıraktığını sunucunun grubu dışında kendine ait bir süreç olan `appdyno mcp --put-back-after <pid>`'e (appdyno'nun kendi süreçleri arasındaki bir seçenek; elle yazılmaz) devreder; o sunucunun gitmesini bekler ve sonra böyle bir oturum başlatır: bir istemci sunucusunu, bitmesini istedikten yarım saniye sonra, yani cihaz eski hâline dönemeden önce öldürebilir. Her değişiklik, appdyno'nun cihazda bir yeri olduğu yerde, bir Android cihazda ya da bir simulator'da, cihazın kendisine de yazılır; böylece durum klasörü başka olan bir oturum ya da bir yeniden başlatmadan sonraki bir oturum, doğrudan öldürülen bir sunucunun bıraktığını bulur ve onu yalnızca cihaz hâlâ ayarlananı okuyorsa geri koyar.

## Testlerin tuttukları

Önemli kurallar birer testtir, böylece sessizce eskiyemezler.

| test                                          | tuttuğu                                                                                                      |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `packages/appdyno/test/boundaries.test.ts`    | Paket haritası: her paketin neyi içe aktarabileceği.                                                         |
| `packages/appdyno/test/structure.test.ts`     | Kaynak dosya başına en çok 450, test dosyası başına en çok 800 satır; iki kez geçen 8 satırlık bir dizi yok. |
| `packages/appdyno/test/function-size.test.ts` | Fonksiyon başına en çok 200 satır.                                                                           |
| `packages/mcp/test/catalog.test.ts`           | Kataloğun boyutu ve belgelerin her aracı listelemesi.                                                        |
| `packages/protocol/test/native.test.ts`       | Kotlin, Swift ve TypeScript taraflarının protokolde anlaşması.                                               |
| `packages/appdyno/test/docs.test.ts`          | Belgelerdeki her bağlantının bir yere varması ve bu diyagramların kodla uyuşması.                            |

Cihaz suite'leri `device-tests` içindedir. Adını verdiğiniz bir cihaz isterler ve CI, kendi oluşturduğu bir simulator'daki simulator smoke dışında hiçbirini çalıştırmaz: bkz. [CI sayfası](reference/ci.tr.md).

**Diyagramlar nasıl doğru kalır.** Her biri `docs/images` içinde elle yazılmış SVG'dir, üreteci yoktur ve dört dosyadan oluşur: açık `X.svg` ile koyu `X.dark.svg`, Türkçe sayfalar için de `X.tr.svg` ile `X.tr.dark.svg`. Bir sayfa açık ve koyu olanı, GitHub'ın temasına göre seçen bir `<picture>` içinde gösterir. Biri koddan uzaklaştığında `docs.test.ts` başarısız olur: koyu bir dosya, açık olanın koyu renklerle aynısı olmalı ve başka hiçbir farkı olmamalıdır; kapının resmi kapının sabitlerini, bir araç çağrısınınki de durulmanın sürelerini söylemelidir; bir diyagramın andığı her yol da var olmalıdır. `boundaries.test.ts`, İngilizce paket haritasının satırlarını içe aktarma kurallarına karşı denetler. Bir testin görmediği biçimde değişen bir rotayı ya da yerleşimi yeniden çizmek yine size kalır.
