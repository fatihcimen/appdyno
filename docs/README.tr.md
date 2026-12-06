# Belgeler

[English](README.md)

appdyno, iOS ve Android uygulamalarını Mac'inizden yönetir ve ölçer. [README](../README.tr.md) ne olduğunu söyler ve iş başında gösterir.

## Buradan başlayın

appdyno'da yeni misiniz? Sırasıyla üç sayfa:

1. [İstemci bağlamak](guides/clients.tr.md): appdyno'yu kurun, MCP istemcinize bağlayın ve bir simulator, bir emulator ya da bir telefon hazırlayın.
2. [Araçlar, bir bakışta](reference/tools.tr.md#bir-bakışta): tek ekranda 28 araç ve her birinin ayrıntılarının yeri.
3. [Flow'lar](guides/flows.tr.md): bir ajanın yaptığını kaydedin, modelsiz yeniden oynatın ve CI'da çalıştırın.

Bunlardan sonra: bir rehber bir işi adım adım anlatır, başvuru bir şeye bakmak içindir, bir örnek de olduğu gibi çalışır.

## Rehberler

Her biri sizi bir işin baştan sonuna götürür.

| rehber                                                            | ne için okunur                                                                                      |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [İstemci bağlamak](guides/clients.tr.md)                          | appdyno'yu MCP istemcinize bağlamak ve imzalama dahil bir telefonu hazırlamak                       |
| [iOS simulator'ı](guides/ios-simulator.tr.md)                     | bir yapay zekâ ajanıyla bir iOS simulator'ını kullanmak, sıfırdan ilk yanıta                        |
| [Android emulator'ı](guides/android-emulator.tr.md)               | bir yapay zekâ ajanıyla bir Android emulator'ını kullanmak, Mac'te ya da Linux'ta                   |
| [Gerçek bir iPhone](guides/iphone.tr.md)                          | bir iPhone'u hazırlamak: üzerine hiçbir şey kurmadan ya da imzalı runner ile                        |
| [Gerçek bir Android telefon](guides/android-phone.tr.md)          | bir Android telefonu hazırlamak: kabloyla ya da Wi-Fi üzerinden                                     |
| [Flow'lar](guides/flows.tr.md)                                    | ajanın yaptığını kaydetmek, model olmadan yeniden oynatmak, CI'da çalıştırmak                       |
| [Kanıt](guides/evidence.tr.md)                                    | geride bir video, rapor, ağ kaydı ya da görsel fark bırakmak                                        |
| [Performansı ölçmek](guides/performance.tr.md)                    | bir uygulamayı ölçmek, baseline tutmak ve uygulamayı yavaşlatan bir pull request'i başarısız saymak |
| [Erişilebilirlik baseline'ı](guides/accessibility-baseline.tr.md) | ekibin kabul ettiği erişilebilirlik bulgularını depoda tutmak, CI'ı yalnızca yenilerde düşürmek     |
| [1.2'den 1.3'e geçiş](guides/upgrade-1.3.tr.md)                   | bir istemciyi, bir betiği ya da bir programı 1.3'ün araç adlarına taşımak                           |
| [1.3'ten 1.4'e geçiş](guides/upgrade-1.4.tr.md)                   | bir CI adımını, bir flow'u ya da bir sunucuyu 1.4'e taşımak: kapının 3 ile çıkışı, artık sorulanlar |
| [1.4'ten 1.5'e geçiş](guides/upgrade-1.5.tr.md)                   | bir flow'un `audit` adımını ve bir bulgunun `rule` alanını okuyan kodu 1.5'e taşımak                |

## Başvuru

Bir şeye bakmak için burası.

| başvuru                                                    | içindekiler                                                                                       |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| [Araçlar](reference/tools.tr.md)                           | her araç ve girdileri, her platformun neyi yapıp neyi yapamadığı                                  |
| [Araçlar nasıl test edildi](reference/tools-tested.tr.md)  | her aracın neyin üzerinde çalıştırıldığı ve çalıştırmaların ne gösterdiği                         |
| [Komut satırı](reference/cli.tr.md)                        | her komut, sunucunun seçenekleri ve değişkenleri                                                  |
| [Kütüphane](reference/library.tr.md)                       | bir cihazı TypeScript'ten yönetmek                                                                |
| [Pencere ve hub](reference/mirror.tr.md)                   | canlı pencere ve hub: her denetim, panel ve durum, sınırlarıyla                                   |
| [Pencere nasıl çalışır](reference/mirror-internals.tr.md)  | görüntünün ve girdinin nasıl ilerlediği, iletişim protokolü ve hangi cihazda neyin çalıştırıldığı |
| [Performans](reference/perf.tr.md)                         | her ölçümün her cihazda neyi okuduğu, kapı ve her çağrının ne kadar hızlı olduğu                  |
| [Ölçümler nasıl doğrulandı](reference/perf-evidence.tr.md) | her ölçümün bilinen bir maliyete karşı sınanması: hangi cihazda, hangi gün, hangi yük altında     |
| [Protokol](reference/protocol.tr.md)                       | host ile bir cihazın ajanı arasındaki baytlar                                                     |
| [CI ve sürümler](reference/ci.tr.md)                       | her denetim, cihaz suite'leri, bir sürümün nasıl yapıldığı                                        |
| [Sıkı lint](reference/lint.tr.md)                          | kodun, bir seçim bırakan tipe dayalı bir kuralı nasıl karşıladığı                                 |

## Örnekler

Her biri olduğu gibi çalışır.

| örnek                                     | şunun için deneyin                                                                                  |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [Shop](examples/shop/README.tr.md)        | bir ödemedeki crash'i bir ajanla bulmak, sonra bir flow'la düzeltilmiş tutmak                       |
| [`perf-gate.yml`](examples/perf-gate.yml) | uygulamayı yavaşlatan bir pull request'i bir GitHub runner'ında başarısız saymak                    |
| [Vitest](examples/vitest/README.tr.md)    | bir uygulamayı Vitest'te, cihazı bir fixture açarak ve flow'ları `runTests` çalıştırarak test etmek |

## Nasıl çalışır

[Mimari](architecture.tr.md), parçaların nasıl ve neden birleştiğini, onları değiştirmek üzere olan kişi için anlatır.

[CONTRIBUTING](../CONTRIBUTING.tr.md) kurulumu, kontrollerin nasıl çalıştırılacağını ve bir değişikliğin nasıl gönderileceğini anlatır. [SECURITY](../SECURITY.tr.md) appdyno'nun nelere ulaşabildiğini ve bir sorunun nasıl bildirileceğini söyler.
