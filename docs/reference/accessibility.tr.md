# Erişilebilirlik denetimi: WCAG'ye göre ne ölçülür

[English](accessibility.md)

`check_screen` bir ekranı WCAG'ye göre nasıl değerlendirir, bulguları nasıl okunur ve hangi ölçütleri yine bir kişi sınamalıdır.

## Bir denetimi okumak

`check_screen`'i `check` `accessibility` ile çağırın ya da `appdyno check-screen accessibility` çalıştırın. İlk satır bulguları sayar, ardından her biri için bir satır gelir:

```text
WCAG 2.2 AA, this screen: 3 failed, 1 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.
F k3m9 1.4.3 likely 1.6671:1 #C8C8C8 on #FFFFFF id/a11y_faint "Faint text"
fix name: React Native accessibilityLabel
```

Bir bulgunun satırında sırasıyla şunlar vardır:

1. Başarısızlık için `F`, bir kişinin karar vereceği bulgu için `?`.
2. Sonraki taramada da aynı kalan kimliği ve WCAG ölçütü.
3. Ne kadar emin olunduğu: `certain`, `likely` ya da `needs-human`.
4. Neyin ölçüldüğü ve kaynak kodunuzda neyi arayacağınız.

`fix` satırı, öğeyi çizen araç takımında değiştirilecek API'yi adlandırır. Devamı: [Bulgudan koda](#bir-bulgudan-koda). `also:` satırı Apple'ın ve Android'in kendi önerilerini sayar; bunlar hiçbir zaman WCAG başarısızlığı değildir. Aynı ekranın sonraki taraması hangi kimliklerin düzeldiğini, hangilerinin sürdüğünü ve hangilerinin yeni olduğunu söyler.

Hiçbir yanıt uygunluk iddia etmez. Son satır, hiçbir kuralın sınamadığı ölçütleri listeler; onları bir kişi sınamalıdır.

## Başka ayarlarla denetleyin

`settings` ekranı her ayarla yeniden denetler, ayarı geri koyar ve bunu `settings:` satırında söyler.

| `settings`         | ne değişir                          |
| ------------------ | ----------------------------------- |
| `text`             | yazı boyutu, 200 %'e en yakın olana |
| `dark`             | karanlık mod, tersine               |
| `contrast`, `bold` | artırılmış kontrast, kalın metin    |
| `landscape`        | cihazın yönü, yatay                 |

Biri geri konamazsa tarama orada biter ve yanıt `set_device restore` çağırmanızı söyler.

## Bildiğiniz bulguları saklayın

`baseline`, ekibinizin kabul ettiği bulguları tutan, deponuzdaki bir dosyayı adlandırır. Yanıt o zaman yalnızca yenileri listeler. O dosyayı `accessibility_baseline` yazar: [CI'da erişilebilirlik](../guides/accessibility-baseline.tr.md). `dir`, `scan.json`, `screen.png` ve her bulgunun bir kesitini saklar. `design` ile ekran yerine bir tasarımın çerçevesini değerlendirir: [Bir tasarımın erişilebilirliği](../guides/compare-a-screen.tr.md#bir-tasarımın-erişilebilirliği).

## Bir bulgudan koda

Bir bulgunun satırı, kaynak kodunuzda arayacağınız anahtarla biter: `id/pay` bir Android kaynak kimliği, `tag/pay` bir Compose test etiketi, `#pay` bir iOS erişilebilirlik tanımlayıcısıdır. Bunların hiçbiri olmayan bir öğe, tırnak içinde sözcükleriyle adlandırılır.

`fix` satırı değiştirilecek API'yi adlandırır. Hiçbir yanıt bir etiketin ne demesi gerektiğini söylemez: o sözcükler sizindir.

| Araç takımı   | Kaynaktaki anahtar                           | API'lerden bazıları                                                                                                                                                 |
| ------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SwiftUI       | `.accessibilityIdentifier("pay")`            | `.accessibilityLabel(_:)`, `.accessibilityAddTraits(.isButton)`, `.frame(minWidth:minHeight:)`                                                                      |
| UIKit         | `accessibilityIdentifier = "pay"`            | `accessibilityLabel`, `accessibilityTraits`, `textColor`                                                                                                            |
| Compose       | `testTag("pay")`                             | `contentDescription`, `Modifier.semantics { role = Role.Button }`, `Modifier.minimumInteractiveComponentSize()`                                                     |
| Android views | `@+id/pay or R.id.pay`                       | `android:contentDescription`, `android:labelFor`, `android:minHeight`                                                                                               |
| React Native  | `testID="pay"`                               | `accessibilityLabel`, `accessibilityRole`, `accessibilityState`, stilde `minWidth` ve `minHeight`, `allowFontScaling`, `accessible`                                 |
| Flutter       | `Semantics(identifier: 'pay') or Key('pay')` | `Semantics(label:, button:)`, `MergeSemantics`, `ExcludeSemantics`, `InputDecoration(labelText:)`, `BoxConstraints(minWidth:, minHeight:)`, `MediaQuery.boldTextOf` |

Araç takımı bilinmiyorsa satır platformun ikisini de adlandırır: `fix name: SwiftUI .accessibilityLabel(_:), or UIKit accessibilityLabel` gibi. Bir iPhone'da hep böyledir.

Bir Flutter `Key`'i cihaza ulaşmaz; bu yüzden `Key('pay')` öğeye yalnızca uygulama ikisine de aynı adı verdiyse götürür.

Sonra kaynağı değiştirin, `manage_app` `build_and_run` çağırın ve yeniden denetleyin. `since the last scan of <app>` satırı hangi kimliklerin düzeldiğini, hangilerinin sürdüğünü, hangilerinin yeni olduğunu ya da gittiğini söyler. Kaldırdığınız bir öğe `gone` okunur, `fixed` değil.

`scan.json` içinde her bulgunun `key`, `origin` ve `fix` alanı vardır. [Bir bulgunun kökeni](evidence-details.tr.md#bir-bulgudan-koda), `origin`'in neler diyebileceğini listeler.

## Standartlar

| `standard`              | ölçüt | düzey        |
| ----------------------- | ----- | ------------ |
| `wcag22-aa`, varsayılan | 55    | A ve AA      |
| `wcag21-aa`             | 50    | A ve AA      |
| `wcag20-aa`             | 38    | A ve AA      |
| `wcag22-aaa`            | 86    | A, AA ve AAA |

Bir AA standardında kaçırılan bir AAA ölçütü `advisory` diye adlandırılır ve sayılmaz. EN 301 549, Section 508 ve ADA standart olarak verilemez, ama `scan.json` her ölçütün onlardaki maddesini adlandırır. Bir CSS pikseli, WCAG2ICT'nin yaptığı gibi iOS'ta bir point, Android'de bir dp okunur.

## Kurallar

| Kural                                                          | Ölçütler              | Neyi değerlendirir                                                                                                                                                                                                                               |
| -------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`                                                         | 1.1.1, 4.1.2          | adı olmayan bir kontrol; bir görüntü kontrolü 1.1.1'i de karşılamaz                                                                                                                                                                              |
| `field-label`                                                  | 3.3.2, 4.1.2          | etiketi ya da ipucu olmayan bir metin alanı                                                                                                                                                                                                      |
| `text-contrast`                                                | 1.4.3; 1.4.6 advisory | metnin renkleri arka planına karşı, ekran görüntüsünün piksellerinden ya da uygulamanın bildirdiği renklerden, WCAG2ICT'nin büyük metin boyutlarıyla, 18 pt ve kalın 14 pt; metnin boyutu bilinmeden 3:1 ile 4.5:1 arasında bir kişi karar verir |
| `nontext-contrast`                                             | 1.4.11                | bir kişinin dokunduğu bir simge, 3:1'in altında                                                                                                                                                                                                  |
| `duplicate-name`                                               | 2.4.6                 | aynı okunan iki kontrol, bir kişinin kararına                                                                                                                                                                                                    |
| `target-size`                                                  | 2.5.8; 2.5.5 advisory | 24'ün altı, yalnızca ortasındaki 24'lük bir daire başka bir hedefe değdiğinde başarısızlıktır; iOS'ta 44 pt'nin, Android'de tam dp'ye yuvarlanınca 48 dp'nin altı platformun kendi yönergesidir                                                  |
| `text-clipped`                                                 | iyi uygulama          | varsayılan boyutta platformun hiçbir yere yerleştirmediği karakterler                                                                                                                                                                            |
| `clipped-at-200`                                               | 1.4.4                 | `settings` `text` ile: büyük boyutta kesilen ama varsayılanda kesilmeyen bir metin; karakterler sayıldıysa kesin                                                                                                                                 |
| `text-not-resized`                                             | 1.4.4                 | `text` ile: çerçevesi 5 %'ten az büyüyen bir metin, yazı boyutu okunmadığından bir kişiye kalır                                                                                                                                                  |
| `lost-at-200`                                                  | 1.4.4                 | `text` ile: kaybolan bir denetim ya da metin; kendi kimliği varsa ve ekranda kayan bir şey yoksa olası, yoksa bir kişiye kalır                                                                                                                   |
| `overlap-at-200`                                               | 1.4.4                 | `text` ile: yalnızca büyük boyutta üst üste gelen iki öğe; iki metin için olası, biri denetimse bir kişiye kalır, çünkü çerçevesi çizdiğinden büyük olabilir                                                                                     |
| `orientation-locked`                                           | 1.3.4                 | `landscape` ile: cihaz döndürülmüşken dikey yerleşimde kalan uygulama, bir kişiye kalır                                                                                                                                                          |
| `contrast-pref-ignored`, `bold-pref-ignored`, `dark-unchanged` | iyi uygulama          | `contrast`, `bold` ya da `dark` ile: sistem çubukları dışarıda bırakılarak uygulama penceresinin piksellerinin 0,1 %'inden azı değişti, bir kişiye kalır                                                                                         |
| `layout-not-mirrored`, `clipped-long-text`                     | iyi uygulama          | bir flow'un `audit settings=rtl` ya da `long` satırı: sağdan sola kendi tarafında kalan öğeler; uzun sahte metinde kesilen bir metin                                                                                                             |

Bir bulgunun `rule` alanı, bu tablodaki gibi, kuralının kimliğidir; iOS'un kendi denetiminin bir bulgusunda `apple:` ve denetimin türü vardır: `apple:hitRegion`.

iOS'ta sistemin kendi denetimi de çalışır ve bulguları listeye katılır. `scan.json` içinde, bir kuralın sınayıp aykırı bir şey bulmadığı ölçüt daha fazla sınama gerektiğini söyler: geçtiği hiçbir zaman iddia edilmez.

## Bir kontrast bulgusu ne kadar emindir

| Okunan                                                                                                                                                                                                                                                                                                                                                                                                   | Sonuç                                    | Güven         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------- |
| uygulamanın kendi opak arka planı üzerinde bildirdiği, piksellerin uyuştuğu renkler, bildirilmiş boyutunun gerektirdiği oranın ya da 3:1'in altında                                                                                                                                                                                                                                                      | `failed`                                 | `certain`     |
| okunan bir profilin pikselleri, boyutunun gerektirdiği oranın altında, ya da büyük metin için fazla küçük, 18.662'nin altındaki bir çerçeveyle 4.5:1'in altında, bildirilmiş renkler de 3:1'den itibaren                                                                                                                                                                                                 | `failed`                                 | `likely`      |
| birden çok renkli bir arka plan, en iyi oranı bile gerekenin altında; 18 ile 18.662'nin altı arasında bildirilmiş bir boyut, 3:1 ile 4.5:1 arasında                                                                                                                                                                                                                                                      | `failed`                                 | `likely`      |
| gereken, en kötü ile en iyi arka plan arasında; rengine ulaşamayacak kadar ince bir çizgi; boyut bilinmeden 3:1 ile 4.5:1 arası; metnin yanında gerekenin altında ikinci bir renk, ana mürekkebi değil; piksellerin uyuşmadığı ya da 3:1'in veya 4.5:1'in öbür yanında kaldığı bildirilmiş renkler; bir alanın ipucu; Apple'ın appdyno'nun ölçemediği ya da geçer ölçtüğü bir metindeki kontrast bulgusu | `cantTell`                               | `needs-human` |
| devre dışı bir metin                                                                                                                                                                                                                                                                                                                                                                                     | uygulanamaz, sayılır                     |               |
| kesilmiş, örtülmüş, ekranın dışında, güvenli bir pencerenin, bir filtreyle renkleri değişmiş, renkleri bilinmeyen (okunmayan bir profil ya da filtre), fazla küçük, arka plandan ayrı hiçbir şey okunmamış                                                                                                                                                                                               | ölçülmemiş, `notMeasured` içinde sayılır |               |
