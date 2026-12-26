# CI'da erişilebilirlik: baseline ile yalnızca yeni bulgularda başarısız olmak

[English](accessibility-baseline.md)

Ekibinizin bildiği erişilebilirlik bulgularını bir dosyada tutun, CI yalnızca yeni bir bulguda başarısız olsun.

Zaten yayımladığınız bir uygulamanın bulguları vardır; her birinde başarısız olan bir denetim de çok geçmeden kapatılır. Baseline, deponuzda duran bir JSON dosyasıdır, `.appdyno/a11y-baseline.json`, ve şimdilik kabul ettiklerinizi tutar. Bir flow'un `audit` adımı o zaman yalnızca dosyada olmayanda başarısız olur. iOS ve Android bulgularını yan yana tutar, hesap istemez.

## Bir tane başlatmak

Boş bir dosya oluşturun, onu bir çalıştırmaya doldurtun ve commit edin:

```sh
mkdir -p .appdyno && echo '{"version": 1}' > .appdyno/a11y-baseline.json
appdyno test flows --update-baselines                        # her audit adımı bulduğunu içine yazar
git add .appdyno/a11y-baseline.json && git commit -m "Accept today's accessibility findings"
```

İkinci satırı bir kez bir iPhone'da ya da simulator'da, bir kez de Android'de çalıştırın: her çalıştırma kendi platformunun bulgularını yazar, öbürününkileri korur.

`--update-baselines` görsel baseline'ları da kaydeder. O olmadan hiçbir çalıştırma dosyayı yazmaz.

Tek bir ekran için ya da bir ajandan `check_screen` kullanın:

```sh
appdyno check-screen accessibility_baseline --baseline .appdyno/a11y-baseline.json
```

## CI'da

Flow'lar olduğu gibi kalır. Bir `audit` adımı, projede varsa dosyayı kendiliğinden kullanır. Proje, flow'un üstünde `.appdyno` ya da `.git` tutan en yakın klasördür.

```
audit
audit gate=likely max=0
audit baseline=.appdyno/checkout-a11y.json
```

| seçenek     | ne yapar                                                                          |
| ----------- | --------------------------------------------------------------------------------- |
| `gate=`     | hangi yeni bulguların sayılacağı: verilmezse `all`                                |
| `max=`      | adımın bunlardan kaçına izin verdiği: verilmezse 0                                |
| `baseline=` | projenin kökünden başka bir dosya. Dosya yoksa flow ilk adımından önce reddedilir |

Geçen bir adım nasıl karşılaştırıldığını söyler:

```
3. audit: 1840 ms; against .appdyno/a11y-baseline.json: new 0; known 5; waived 2; fixed k3m9, in it and gone now: --update-baselines takes them out
```

Başarısız olan bir adım önce yeni bulguları adlandırır:

```
flows/checkout.flow:7: step 3 failed: audit
1 new findings, and this step allows 0: p2x4 1.1.1,4.1.2 image control, no name; against .appdyno/a11y-baseline.json: new 1; known 5; waived 2
```

| sözcük   | ne demek                                                     |
| -------- | ------------------------------------------------------------ |
| `new`    | dosyada yok. Adım bunda başarısız olur                       |
| `known`  | dosyada var                                                  |
| `waived` | [bir muafiyetin](#birini-bilerek-geçirmek) geçirdiği         |
| `fixed`  | dosyada var, ama öğesi ekranda olduğu halde artık bulunmuyor |

`baseline` ile `check_screen` yeni bulguları listeler, öbürlerini tek satırda sayar. Bir baseline kayıttan hiçbir şey gizlemez: ilk satır her bulguyu yine sayar, `dir` de hepsini `scan.json` içinde saklar.

## Birini düzelttikten sonra

`appdyno test flows --update-baselines` komutunu yeniden çalıştırın. Düzelmiş bulguları dosyadan çıkarır, pull request de dosyanın küçüldüğünü gösterir.

- Öğesi ekranda olmayan bir bulguya düzelmiş denmez, çünkü dosya birçok ekran tutar.
- Öğesi olmayan bir bulgunun `anchor`'ı `none:` ile başlar. Hiçbir çalıştırma ona düzelmiş demez; onu elle çıkarın.
- appdyno'nun sonraki bir sürümü bir kuralın bulduğunu değiştirebilir. O zaman bulgu hem düzelmiş hem yeni görünür ve `--update-baselines` ikisini de alır.

## Birini bilerek geçirmek

Dosyadaki bulgular düzeltmeyi düşündüklerinizdir. Düzeltmeyecekleriniz için elle bir muafiyet yazın:

```json
{
  "version": 1,
  "findings": [],
  "waivers": [
    {
      "rule": "text-contrast",
      "anchor": "#promo_*",
      "reason": "brand colours; the design team's ticket DS-114",
      "expires": "2027-03-31",
      "by": "design"
    }
  ]
}
```

| alan             | ne söyler                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `id`             | ait olduğu tek bulgu, bir yanıtın adlandırdığı gibi                                        |
| `rule`, `anchor` | ya da bir kuralın bütün bulguları; anchor içinde `*` herhangi bir karakter dizisi demektir |
| `reason`         | nedeni. Zorunludur                                                                         |
| `expires`        | geçerli olduğu son gün, UTC'ye göre `YYYY-MM-DD`. İsteğe bağlı                             |
| `by`             | kimin kabul ettiği. İsteğe bağlı                                                           |

`rule` ve `anchor` iki platformda ve her uygulamada eşleşir.

Günü geçen bir muafiyet artık sayılmaz ve yanıt bunu söyler: `waivers run out: text-contrast #promo_* (2027-03-31)`. Geçirdiği bulgular o zaman yenidir; biri onları düzeltene, günü ileri alana ya da `--update-baselines` ile kabul edene kadar adım başarısız olur. Hiçbir çalıştırma bir muafiyet yazmaz ya da silmez.

## Dosyada ne var

```json
{
  "id": "k3m9",
  "platform": "android",
  "app": "com.example.shop",
  "standard": "wcag22-aa",
  "rule": "text-contrast",
  "criteria": ["1.4.3"],
  "anchor": "#price_note"
}
```

`anchor`, kodunuzun öğeye verdiği tanımlayıcıdır. Yoksa öğenin türü ve tanımlayıcısı olan en yakın öğenin altındaki yeridir: `#checkout/Button[2]` gibi. Böylece sözleri değişse ya da cihaz döndürülse de bulgu aynı bulgu olarak kalır.

Dosyada ekrandaki sözler, yazılan metin, cihaz ve zaman yoktur. Yeni bir şey bulmayan bir çalıştırma tek bir baytını değiştirmez, yeni bir bulgu da diff'te tek bir bloktur.

Uygulamanız tanımlayıcıları bir kişinin yazdıklarından kuruyorsa diff'e bakın: öyle bir tanımlayıcı dosyada yer alır. Çalıştırmanın gizlediği bir sır, bir e-posta adresi ve bir JWT `•••` olarak yazılır; ama başka sözcüklere `_` ile bağlanmış bir bearer token ya da parola gizlenmez.

Dosyanın bilmediği bir alan adıyla reddedilir; böylece `expires` yerine `expiry` yazılmış bir muafiyet kimse görmeden sonsuza dek geçerli kalamaz.

Eşleme ve yazma kuralları [Baseline nasıl kurulu](../reference/evidence-details.tr.md#bir-erişilebilirlik-baselineı) bölümünde.
