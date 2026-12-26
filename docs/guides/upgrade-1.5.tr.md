# 1.4'ten 1.5'e geçiş: erişilebilirlik bulguları nasıl sayılır

[English](upgrade-1.5.md)

Sürüm 1.5 hiçbir şeyin adını değiştirmez. 1.4 ile kurulmuş bir düzenin karşılaşabilecekleri burada, çoğu erişilebilirliğin değerlendirilmesinde.

28 araç adlarını, komutlarını ve argümanlarını korur, yeni olan hiçbir şey zorunlu değildir. Üç şey farklıdır:

- Bir flow'un `audit` adımı WCAG'e göre değerlendirilen bulguları sayar. 1.5.1 yalnızca kesin başarısızlıkları sayıyordu, 1.5.2'den beri her bulgu sayılır.
- Bir erişilebilirlik sorununun `rule` alanının yeni bir kimliği vardır.
- Sizin çalıştırdığınız bir proxy uygulaması üzerinden yapılan yakalama, dışa aktarılan dosyasından okunur.

## Kısaca

| elinizde olan                                                             | yapılacak                                                                                         |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `gate=` verilmemiş bir `audit` adımı olan bir flow                        | [1.4'teki gibi her bulguyu sayar](#bir-flowun-denetimi-her-bulguyu-sayar)                         |
| `audit` adımı 1.5.1'de geçip 1.5.2'de başarısız olan bir flow             | [bir baseline tutun ya da ona bir eşik verin](#bir-flowun-denetimi-her-bulguyu-sayar)             |
| 1.5.1 ile yapılmış, bir `audit` adımının `max=` değerini tutmuş bir kayıt | [`gate=certain` ekleyin](#bir-flowun-denetimi-her-bulguyu-sayar)                                  |
| bir sorunun `rule` alanını okuyan kod ya da filtre                        | [yeni kimliklerle eşleştirin](#bir-sorunun-kuralı-appdynonun-kendi-kimliğidir)                    |
| sizin çalıştırdığınız bir proxy uygulaması üzerinden bir yakalama         | [onu HAR olarak dışa aktarın](#sizin-çalıştırdığınız-bir-proxy-uygulaması-üzerinden-bir-yakalama) |
| araçların adları, `audit` adımı olmayan bir flow, cihazlar                | [hiçbir şey](#aynı-kalanlar)                                                                      |

## Bir flow'un denetimi her bulguyu sayar

1.4'te bir flow'un `audit` adımı, cihazın denetiminin verdiği her sorunu sayar ve sayı `max=` değerinin izin verdiğinden fazla olduğunda başarısız olurdu. 1.5'te bulgular WCAG'e göre değerlendirilir, her biri ne kadar emin olduğuyla birlikte; bir adımın bunlardan hangilerini saydığını `gate=` söyler. `gate=` verilmemiş bir adım, 1.4'ün yaptığı gibi, her bulguyu sayar.

1.5.1 orada yalnızca `certain` olan başarısız WCAG bulgularını sayıyordu; 1.5.2 yeniden her bulguyu sayar. 1.5.1'de, 1.4'te başarısız olan bir adım hiçbir şey söylemeden geçebiliyordu: Android'de piksellerden okunan bir kontrast ve bir hedef `likely`'dir, iOS'ta ise sistemin denetimi `certain` hiçbir şey vermez; böylece bir iOS simulator'da açıklaması olmayan bir kontrol ve 1.41:1'lik bir metin, `gate=` verilmemiş hiçbir adımı başarısız kılmıyordu. Bu yüzden 1.5.1'de geçen, `gate=` verilmemiş bir adım 1.5.2'de başarısız olabilir.

```
# 1.4 ve 1.5.2: her bulgu sayılır
audit max=2

# 1.5.1'in saydığı
audit gate=certain max=2
```

- `gate=all`, hiçbirini adlandırmayan bir adımın eşiği, bir kişiye kalanlar ve platformun kendi yönergeleri dahil, her bulguyu sayar.
- `gate=likely`, kesin ya da olası olan başarısız WCAG bulgularını sayar.
- `gate=certain`, kesin olan başarısız WCAG bulgularını sayar.

Bir kayıt, saydığı eşiği `audit gate=all max=2` gibi yazar; böylece `max=` değeri o eşiğin sayısı olarak kalır. 1.5.1 ile yapılmış bir kayıt hiçbir eşik yazmadı ve `certain` eşiğinin saydığını `max=` olarak tuttu: `audit` adımlarına `gate=certain` ekleyin ya da `max=` değerini yeniden belirleyin. 1.4 ile yapılmış bir kaydın tuttuğu `max=`, her sorunun sayısıydı ve yeniden her bulgunun sayısıdır.

CI'ı yalnızca yeni bir bulguda başarısız kılmak isteyen bir ekip, bir `max=` yerine bir baseline tutar: kabul ettiği bulgular `--update-baselines` ile `.appdyno/a11y-baseline.json` dosyasına girer ve adım yalnızca yeni bir bulguda başarısız olur. Adımları [Erişilebilirlik baseline'ı](accessibility-baseline.tr.md) sayfasında. Adımın her seçeneği [Flow'lar](../reference/flow-files.tr.md#bakan-ve-bekleyen-adımlar) sayfasında.

## Bir sorunun kuralı appdyno'nun kendi kimliğidir

Bir erişilebilirlik sorununun `check_screen` verisindeki ve kütüphanenin `audit` çağrısındaki `rule` alanı appdyno'nun kural kimliğidir; önceden motorunkiydi. `rule` alanını okuyan kod ya da filtre yeni kimliklerle eşleşir. `type` hâlâ cihazın denetimini adlandırır, `hitRegion` ya da `contrast` gibi, ve neyse odur.

| 1.4'te `rule`                                      | 1.5'te `rule`                                 |
| -------------------------------------------------- | --------------------------------------------- |
| `android.touchTarget`                              | `target-size`                                 |
| `android.clickableNoLabel`, `android.missingLabel` | `name`, bir metin alanı için `field-label`    |
| `android.textContrast`                             | `text-contrast`                               |
| `android.imageContrast`                            | `nontext-contrast`                            |
| `android.duplicateLabel`                           | `duplicate-name`                              |
| `android.textClipped`                              | `text-clipped`                                |
| iOS'ta `XCUIAccessibilityAuditType.hitRegion`      | `apple:hitRegion`: `apple:` ve denetimin türü |

iOS'ta, kontrastını appdyno'nun kendi ölçüsünün başarısız saydığı bir metin bir `text-contrast` bulgusudur ve sistemin denetiminden ikinci bir bulgu gelmez. [Erişilebilirlik standartları](../reference/accessibility.tr.md#standartlar) her kuralı, ölçütlerini ve neyi değerlendirdiğini listeler; yalnızca bir ayar altında çalışan kurallar da oradadır.

Her bulgunun ayrıca bir `id` alanı vardır ve öğenin kendi düzeltmesinden sonra aynı kalır: bir bulguyu taramadan taramaya izleyen bir filtre `rule` alanını değil, `id` alanını okur.

## Sizin çalıştırdığınız bir proxy uygulaması üzerinden bir yakalama

appdyno artık, bir proxy uygulaması üzerinden yapılan bir yakalamanın oturumunu o uygulamanın komut satırı aracına sormaz. Oturumu HAR olarak dışa aktarın ve `capture_network` `read` aracına `har` olarak verin ya da Mac uygulamasının Dosya › **Aç…** komutuyla açın; böyle bir yakalamanın okunması bunu söyler. appdyno'nun kendi proxy'si ya da probe'u ile bir yakalama neyse odur: [Ağ](../reference/network-sources.tr.md#hangi-yolu-seçmeli).

## Aynı kalanlar

- Araçların adları, komutları ve 1.4'te olan her argüman.
- `.flow` dosyaları: 1.4 ile kaydedilmiş bir flow 1.5'te yeniden oynatılır, yalnızca `audit` adımları başka türlü sayar.
- Yeni bir argüman verilmeden `check_screen` `accessibility`: `wcag22-aa` standardına göre değerlendirir ve yanıtı her bulgu için daha çoğunu söyler.
- `appdyno test`, bayrakları ve raporu; denetim yapan bir çalıştırma ayrıca `a11y.json` dosyasını yazar.
- Kütüphane: `audit` yalnızca `standard` seçeneğini ve her bulgunun yeni alanlarını kazandı.
- Cihazlar, Mac uygulaması ve durum klasörü: yeniden kurulacak bir şey yok.
