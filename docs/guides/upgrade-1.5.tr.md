# 1.4'ten 1.5'e geçiş

[English](upgrade-1.5.md)

1.5.0 hiçbir şeyin adını değiştirmez. 28 araç adlarını, komutlarını ve argümanlarını korur; eklediği her parametre ya da eylem verilmeyebilir. 1.4 ile kurulmuş bir düzenin karşılaşabilecekleri, erişilebilirliğin nasıl değerlendirildiğindedir: bir flow'un `audit` adımı, başka türlüsü söylenmedikçe daha az bulgu sayar ve bir erişilebilirlik sorununun `rule` alanının yeni bir kimliği vardır. Bir tane daha var: sizin çalıştırdığınız bir proxy uygulaması üzerinden bir yakalama, dışa aktarılan dosyasından okunur. Bu sayfa her birini anlatır.

## Kısaca

| elinizde olan                                                     | yapılacak                                                                                         |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `audit` adımı her sorunu sayması gereken bir flow                 | [`gate=all` ekleyin](#bir-flowun-denetimi-kesin-başarısızlıkları-sayar)                           |
| `audit` adımı önceden başarısız olduğu yerde geçen bir flow       | [neyi saydığına bakın](#bir-flowun-denetimi-kesin-başarısızlıkları-sayar)                         |
| 1.4'te bir `audit` adımının `max=` değerini tutmuş bir kayıt      | [ona bir eşik verin](#bir-flowun-denetimi-kesin-başarısızlıkları-sayar)                           |
| bir sorunun `rule` alanını okuyan kod ya da filtre                | [yeni kimliklerle eşleştirin](#bir-sorunun-kuralı-appdynonun-kendi-kimliğidir)                    |
| sizin çalıştırdığınız bir proxy uygulaması üzerinden bir yakalama | [onu HAR olarak dışa aktarın](#sizin-çalıştırdığınız-bir-proxy-uygulaması-üzerinden-bir-yakalama) |
| araçların adları, `audit` adımı olmayan bir flow, cihazlar        | [hiçbir şey](#aynı-kalanlar)                                                                      |

## Bir flow'un denetimi kesin başarısızlıkları sayar

1.4'te bir flow'un `audit` adımı, cihazın denetiminin verdiği her sorunu sayar ve sayı `max=` değerinin izin verdiğinden fazla olduğunda başarısız olurdu. 1.5'te bulgular WCAG'e göre değerlendirilir, her biri ne kadar emin olduğuyla birlikte; adım da, `gate=` başka bir şey demedikçe, yalnızca `certain` olan başarısız WCAG bulgularını sayar.

Bu yüzden 1.4'te başarısız olan bir adım 1.5'te geçebilir. Android'de piksellerden okunan bir kontrast ve bir hedef `likely`'dir, iOS'ta ise sistemin denetimi `certain` hiçbir şey vermez: `gate=` verilmemiş bir adım bunların hiçbirini saymaz.

```
# 1.4: her sorun sayılır
audit max=2

# 1.5: her bulgu sayılır
audit gate=all max=2
```

- `gate=certain`, hiçbirini adlandırmayan bir adımın eşiği, kesin olan başarısız WCAG bulgularını sayar.
- `gate=likely` olası olanları da sayar.
- `gate=all`, bir kişiye kalanlar ve platformun kendi yönergeleri dahil, her bulguyu sayar.

1.4 ile yapılmış bir kaydın tuttuğu `max=`, her sorunun sayısıydı: `gate=all` onu her bulgunun sayısı olarak tutar. 1.5 ile yapılan bir kayıt, `certain` eşiğinin saydığını `max=` olarak tutar.

CI'ı yalnızca yeni bir bulguda başarısız kılmak isteyen bir ekip, bir `max=` yerine bir baseline tutar: adımları [Erişilebilirlik baseline'ı](accessibility-baseline.tr.md) sayfasında. Adımın her seçeneği [Flow'lar](flows.tr.md#sayılar-pano-bir-bildirim-ve-bir-denetim) sayfasında.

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

iOS'ta, kontrastını appdyno'nun kendi ölçüsünün başarısız saydığı bir metin bir `text-contrast` bulgusudur ve sistemin denetiminden ikinci bir bulgu gelmez. [Erişilebilirlik standartları](../reference/tools.tr.md#erişilebilirlik-standartları) her kuralı, ölçütlerini ve neyi değerlendirdiğini listeler; yalnızca bir ayar altında çalışan kurallar da oradadır.

Her bulgunun ayrıca bir `id` alanı vardır ve öğenin kendi düzeltmesinden sonra aynı kalır: bir bulguyu taramadan taramaya izleyen bir filtre `rule` alanını değil, `id` alanını okur.

## Sizin çalıştırdığınız bir proxy uygulaması üzerinden bir yakalama

appdyno artık, bir proxy uygulaması üzerinden yapılan bir yakalamanın oturumunu o uygulamanın komut satırı aracına sormaz. Oturumu HAR olarak dışa aktarın ve `capture_network` `read` aracına `har` olarak verin ya da Mac uygulamasının **HAR Aç…** komutuyla açın; böyle bir yakalamanın okunması bunu söyler. appdyno'nun kendi proxy'si ya da probe'u ile bir yakalama neyse odur: [Ağ](evidence.tr.md#ağ).

## Aynı kalanlar

- Araçların adları, komutları ve 1.4'te olan her argüman.
- `.flow` dosyaları: 1.4 ile kaydedilmiş bir flow 1.5'te yeniden oynatılır, yalnızca `audit` adımları başka türlü sayar.
- Yeni bir argüman verilmeden `check_screen` `accessibility`: `wcag22-aa` standardına göre değerlendirir ve yanıtı her bulgu için daha çoğunu söyler.
- `appdyno test`, bayrakları ve raporu; denetim yapan bir çalıştırma ayrıca `a11y.json` dosyasını yazar.
- Kütüphane: `audit` yalnızca `standard` seçeneğini ve her bulgunun yeni alanlarını kazandı.
- Cihazlar, Mac uygulaması ve durum klasörü: yeniden kurulacak bir şey yok.
