# Belgeler: appdyno'nun bütün kılavuz ve başvuru sayfaları

[English](README.md)

appdyno, bir kod ajanının iOS ve Android uygulamalarını Mac'inizden kullanmasını, test etmesini ve ölçmesini sağlar. [README](../README.tr.md) onu iş başında gösterir.

Yeni misiniz? [Hızlı başlangıç](quick-start.tr.md) beş dakika sürer: ajanınız bir iOS simulator'ında bir uygulamayı kullanır. Sonra `npx -y appdyno demo` [alışveriş örneğini](examples/shop/README.tr.md) kurar; ajanınız içindeki crash'i bulur.

Ekranınızda bir hata mı var? [Sorun giderme](guides/troubleshooting.tr.md) onu sözcükleriyle bulur.

## Hazırlık

| sayfa                                                    | ne için okunur                                                     |
| -------------------------------------------------------- | ------------------------------------------------------------------ |
| [Hızlı başlangıç](quick-start.tr.md)                     | sıfırdan ilk dokunuşa beş dakikada varmak                          |
| [İstemci bağlamak](guides/clients.tr.md)                 | appdyno'yu ajanınızla konuştuğunuz uygulamaya eklemek              |
| [Ekipte kullanın](guides/team.tr.md)                     | aynı sürümü, testleri ve sınırları uygulamanın deposuna koymak     |
| [Mac uygulaması](guides/mac-app.tr.md)                   | terminal açmadan istemci eklemek ve cihazları bir pencerede görmek |
| [iOS simulator'ı](guides/ios-simulator.tr.md)            | bir simulator hazırlamak                                           |
| [Android emulator'ı](guides/android-emulator.tr.md)      | bir emulator hazırlamak                                            |
| [Gerçek bir iPhone](guides/iphone.tr.md)                 | imzalama dahil, bir iPhone hazırlamak                              |
| [Gerçek bir Android telefon](guides/android-phone.tr.md) | kabloyla ya da Wi-Fi üzerinden bir telefon hazırlamak              |
| [Linux](guides/linux.tr.md)                              | bir Android emulator'ını Linux'tan kullanmak                       |
| [Buluttaki telefonlar](guides/cloud-phones.tr.md)        | BrowserStack'in ya da TestMu'nun gerçek telefonlarında çalıştırmak |
| [Güncellemek](guides/updating.tr.md)                     | son sürüme geçmek                                                  |

## Bir iş yapmak

| sayfa                                                             | ne için okunur                                                              |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------- |
| [Sorun giderme](guides/troubleshooting.tr.md)                     | bir hata iletisinden çıkış yolunu bulmak                                    |
| [Bir hatanın nedenini bulmak](guides/debugging.tr.md)             | uygulamanın neden kapandığını, donduğunu ya da bozulduğunu anlamak          |
| [Ağ hatalarını ayıklamak](guides/network.tr.md)                   | başarısız isteği yakalamak, ikisini karşılaştırmak, bir yanıtı taklit etmek |
| [Ağı bilerek bozmak](guides/network-faults.tr.md)                 | sunucu hatasında ya da bağlantı yokken uygulamanın ne yaptığını görmek      |
| [Elle kaydetmek](guides/record-a-flow.tr.md)                      | uygulamada gezinmek ve bunu test olarak saklamak                            |
| [Flow'lar](guides/flows.tr.md)                                    | ajanın yaptığını kaydetmek ve test olarak yeniden oynatmak                  |
| [Maestro'dan geçmek](guides/move-from-maestro.tr.md)              | YAML testlerinizi flow olarak içe aktarmak                                  |
| [GitHub Actions'ta testler](guides/flows-ci.tr.md)                | flow'ları her pull request'te çalıştırmak                                   |
| [Performansı ölçmek](guides/performance.tr.md)                    | uygulamanın yavaşlayıp yavaşlamadığını görmek                               |
| [CI'da performans kapısı](guides/performance-ci.tr.md)            | uygulamayı yavaşlatan bir pull request'i durdurmak                          |
| [Kendi testlerinizi ölçmek](guides/measure-your-tests.tr.md)      | Espresso ya da XCUITest çalışırken uygulamanın ne yaptığını görmek          |
| [Erişilebilirlik baseline'ı](guides/accessibility-baseline.tr.md) | CI'ı yalnızca yeni erişilebilirlik bulgularında düşürmek                    |
| [Kanıt](guides/evidence.tr.md)                                    | geride bir video, bir rapor ya da bir zaman çizelgesi bırakmak              |
| [Bir ekranı karşılaştırma](guides/compare-a-screen.tr.md)         | ekranda neyin değiştiğini ya da tasarımından nerede ayrıldığını görmek      |
| [Hedefler](guides/goals.tr.md)                                    | bütün bir işin çağrılarını appdyno'ya sıralatmak                            |
| [React Native uygulamaları](guides/react-native.tr.md)            | testID'leri, JS konsolunu ve yeniden yüklemeyi kullanmak                    |
| [Flutter uygulamaları](guides/flutter.tr.md)                      | semantics'i kullanmak ve bir öğenin arkasındaki widget'ı görmek             |

## Bakmak için

| sayfa                                                        | içindekiler                                                             |
| ------------------------------------------------------------ | ----------------------------------------------------------------------- |
| [Araçlar](reference/tools.tr.md)                             | tek ekranda 29 araç, sonra her biri bir örnek ve yanıtıyla              |
| [Yanıtlar ve hedefler](reference/answers.tr.md)              | bir işlemin yanıtı, bir öğenin nasıl bulunduğu, ret kodları             |
| [Ekranı okumak](reference/screen.tr.md)                      | öğeler, ref'ler, native view'lar ve ekran görüntüleri                   |
| [Erişilebilirlik denetimi](reference/accessibility.tr.md)    | WCAG'ye göre neyin ölçüldüğü                                            |
| [Uygulamalar](reference/apps.tr.md)                          | başlatmak, kurmak, veri, izinler ve fotoğraflar                         |
| [Push, bağlantı ve uyarılar](reference/push-and-links.tr.md) | bir push'un neye ulaştığı ve bir bağlantıyı hangi uygulamanın açtığı    |
| [Cihaz ayarları](reference/device-settings.tr.md)            | karanlık mod, dil, ağ, pil ve ötekiler                                  |
| [Ağ yakalama](reference/network.tr.md)                       | istekleri okumak, mock'lamak, tutmak ve yeniden göndermek               |
| [Yakalama nerede görür](reference/network-sources.tr.md)     | probe, proxy ve trace                                                   |
| [Web görünümleri](reference/web-views.tr.md)                 | uygulama içindeki bir sayfayı okumak, dokunmak ve ölçmek                |
| [Loglar ve crash'ler](reference/logs.tr.md)                  | hangi cihazdan ne okunduğu                                              |
| [Hata ayıklayıcı](reference/debugger.tr.md)                  | çalışan bir uygulama neden çöktü, dondu ya da yanlış değer gösteriyor   |
| [Simulator ve emulator'lar](reference/virtual-devices.tr.md) | başlatmak, hafifletmek, indirmek ve paylaşmak                           |
| [Hemen yapılanlar](reference/approvals.tr.md)                | telefonun reddettikleri ve önce size soran `--ask`                      |
| [Ayrıntılarıyla güvenlik](reference/security-details.tr.md)  | her sınır neyi tutar, bir yakalama neyi görür, ne indirilir             |
| [Komut satırı](reference/cli.tr.md)                          | her komut, sunucunun seçenekleri ve değişkenleri                        |
| [Flow dosyaları](reference/flow-files.tr.md)                 | bir `.flow`'un her adımı, seçeneği ve denetimi                          |
| [Bir flow'un ağı](reference/flow-network.tr.md)              | sahte yanıt kuralları, kayıtlar, senaryolar ve hatalar                  |
| [appdyno test](reference/flow-runs.tr.md)                    | raporlar, çıkış kodları, yeniden denemeler, parçalar, lane'ler ve pool  |
| [TypeScript kütüphanesi](reference/library.tr.md)            | koddan araçlar, flow'lar ve test çalıştırmaları                         |
| [appdyno/device](reference/library-device.tr.md)             | arada bir araç olmadan, koddan okunan ve dokunulan bir ekran            |
| [Pencere ve hub](reference/mirror.tr.md)                     | başlatmak, kısayollar, iki cihaz, Wi-Fi                                 |
| [Denetçi](reference/inspector.tr.md)                         | cihazın yanında performans, loglar, veri, erişilebilirlik ve ayarlar    |
| [Ağ penceresi](reference/network-window.tr.md)               | istekler tek tek: bulmak, karşılaştırmak, yeniden göndermek, kurallar   |
| [Performans](reference/perf.tr.md)                           | her ölçümün neyi okuduğu, kapının nasıl karar verdiği, appdyno'nun hızı |

## Örnekler

| örnek                                     | ne için denenir                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------- |
| [Shop](examples/shop/README.tr.md)        | bir ödemedeki crash'i bir ajana buldurmak, sonra bir flow'la düzeltilmiş tutmak |
| [`perf-gate.yml`](examples/perf-gate.yml) | uygulamayı yavaşlatan bir pull request'i başarısız saymak                       |
| [Vitest](examples/vitest/README.tr.md)    | bir uygulamayı, flow'ları dahil, Vitest'te test etmek                           |

## Sürüm geçişleri

| sayfa                                     | ne için okunur                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------ |
| [1.7'den 1.8'e](guides/upgrade-1.8.tr.md) | soruları geri getirmek ya da onlarsız telefonun verisini korumak               |
| [1.4'ten 1.5'e](guides/upgrade-1.5.tr.md) | bir flow'un `audit` adımını ve bir bulgunun `rule` alanını okuyan kodu taşımak |
| [1.3'ten 1.4'e](guides/upgrade-1.4.tr.md) | bir CI adımını kapının 3 çıkış koduna uydurmak                                 |
| [1.2'den 1.3'e](guides/upgrade-1.3.tr.md) | 1.3'ün araç adlarına geçmek                                                    |

## Geliştirenler için

Yalnızca appdyno'nun kendisini değiştirecek olanlar için. [CONTRIBUTING](../CONTRIBUTING.tr.md) ile başlayın; [SECURITY](../SECURITY.tr.md) appdyno'nun nelere ulaşabildiğini ve bir sorunun nasıl bildirileceğini söyler.

| sayfa                                                            | içindekiler                                                                          |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [Mimari](architecture.tr.md)                                     | parçaların nasıl ve neden birleştiği                                                 |
| [appdyno üzerinde çalışmak](reference/development.tr.md)         | linter'lar, cihaz suite'leri, boyutlar ve değişkenler                                |
| [Denetimler](reference/ci.tr.md)                                 | hangi denetim ne zaman çalışır, cihaz suite'leri                                     |
| [Sürüm çıkarmak](reference/release.tr.md)                        | bir sürümün adımları, kanıtı ve bir tag'in ne yaptığı                                |
| [Araçların iç yapısı](reference/tools-internals.tr.md)           | araçların içeride nasıl beklediği, okuduğu ve ölçtüğü                                |
| [Kanıt, ayrıntılı](reference/evidence-details.tr.md)             | kayıtların, raporların, web görünümlerinin ve tasarım denetimlerinin nasıl çalıştığı |
| [Araçlar nasıl test edildi](reference/tools-tested.tr.md)        | her aracın neyin üzerinde çalıştırıldığı ve ne gösterdiği                            |
| [Performans nasıl ölçülür](reference/perf-details.tr.md)         | ölçümlerin ve kapının her kaynağı, kuralı ve sabiti                                  |
| [Ölçümler nasıl doğrulandı](reference/perf-evidence.tr.md)       | her ölçümün bilinen bir maliyete karşı sınanması                                     |
| [Mac uygulaması, ayrıntılarıyla](reference/mirror-details.tr.md) | pencerenin ve hub'ın her denetimi ne yapar, neden                                    |
| [Pencere nasıl çalışır](reference/mirror-internals.tr.md)        | görüntünün ve girdinin nasıl ilerlediği                                              |
| [Protokol](reference/protocol.tr.md)                             | host ile bir cihazın ajanı arasındaki baytlar                                        |
| [Sıkı lint](reference/lint.tr.md)                                | kodun tipe dayalı kuralları nasıl karşıladığı                                        |
