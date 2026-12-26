# CI'da erişilebilirlik: baseline ile yalnızca yeni bulgularda başarısız olmak

[English](accessibility-baseline.md)

Ekibinizin bildiği erişilebilirlik bulgularını bir dosyada tutun, CI yalnızca yeni bir bulguda başarısız olsun.

Zaten yayımladığınız bir uygulamanın erişilebilirlik bulguları vardır. Her birinde başarısız olan bir kapı bir hafta içinde kapatılır. Bu rehber, ekibinizin bilinen olarak kabul ettiği bulguları deponun commit ettiği bir dosyada, `.appdyno/a11y-baseline.json`'da tutar; böylece bir flow'un `audit` adımı, onunla birlikte CI da, yalnızca yeni bir bulguda başarısız olur. Aynı dosyadaki muafiyetler bir bulguyu bilerek geçirir; her biri nedeniyle ve isterseniz bittiği günle.

Dosya diskinizde düz bir JSON'dur, her değişiklik gibi bir pull request'te incelenir. Çevrimdışı çalışır, hesap istemez, iOS ve Android bulgularını yan yana tutar.

## Bir tane başlatmak

Bir flow'un `audit` adımı, oradaysa projenin dosyasıyla karşılaştırır. Proje, flow'un üstünde `.appdyno` ya da `.git` tutan en yakın klasördür. Dosyayı ilk kez yazmak için onu bir adımda adlandırın ya da içi boş olarak oluşturun:

```sh
mkdir -p .appdyno && echo '{"version": 1}' > .appdyno/a11y-baseline.json
appdyno test flows --update-baselines                        # her audit adımı bulduğunu içine yazar
git add .appdyno/a11y-baseline.json && git commit -m "Accept today's accessibility findings"
```

`--update-baselines`, görsel baseline'ları da kaydeden bayraktır. O olmadan hiçbir çalıştırma dosyayı yazmaz: bir kapı çalıştırması onu yalnızca okur. Bir iPhone'daki ve bir Android telefondaki çalıştırma her biri kendi platformunun bulgularını yazar, ötekininkini korur; bu yüzden her birinde bir kez çalıştırın.

Bir ajandan ya da tek bir ekran için, `check` `accessibility_baseline` ve `baseline` ile `check_screen` o ekranın tuttuğunu yazar:

```sh
appdyno check-screen accessibility_baseline --baseline .appdyno/a11y-baseline.json
```

## CI'da

Flow'larda hiçbir şey değişmez. Şöyle bir adım

```
audit
audit gate=likely max=0
audit baseline=.appdyno/checkout-a11y.json
```

artık yalnızca dosyaya göre yeni olan bulguları sayar, onlardan da yalnızca `gate=`'inin saydıklarını (verilmezse `all`, yani her bulgu), `max=`'ine karşı (verilmezse 0). `baseline=` projenin kökünden başka bir dosyayı adlandırır; adlandırdığı dosya bulunmalıdır, yoksa flow ilk adımından önce reddedilir.

Geçen bir adım, satırından sonra dosyanın ne dediğini söyler:

```
3. audit: 1840 ms; against .appdyno/a11y-baseline.json: new 0; known 5; waived 2; fixed k3m9, in it and gone now: --update-baselines takes them out
```

Başarısız olan bir adım önce yeni bulguları kimlik, ölçüt ve değerle adlandırır, sonra aynı sayıları verir:

```
flows/checkout.flow:7: step 3 failed: audit
1 new findings, and this step allows 0: p2x4 1.1.1,4.1.2 image control, no name; against .appdyno/a11y-baseline.json: new 1; known 5; waived 2
```

`baseline` ile `check_screen` yalnızca yeni bulguları listeler, her birini bir satırda, gerisini tek bir satırda sayar. Yapılandırılmış yanıtındaki her bulgunun bir `baseline`'ı vardır: `new`, `known` ya da `waived`; yeniler önce gelir. İlk satır ekranın her bulgusunu yine sayar, `dir` her bulguyu `scan.json`'da tutar: bir baseline ya da muafiyet kayıttan hiçbir şey gizlemez.

**Düzelmiş (fixed)**, bulgunun dosyada olduğu, öğesinin ekranda bulunduğu, kuralının çalıştığı ve şimdi bulunmadığı anlamına gelir. Dosya birçok ekran tutar, bu yüzden öğesi bu ekranda olmayan bir bulgu hiçbir şey söylemez. Cihazın yarıda kestiği bir tarama hiçbir şeye düzelmiş demez. Öğesi olmayan, `none:` ve kuralıyla bağlanan bir bulgu tek bir ekrana ait değildir, bu yüzden hiçbir çalıştırma ona düzelmiş demez: gittiğinde onu elle çıkarın. `--update-baselines` ile bir çalıştırma düzelmiş olanları dosyadan çıkarır ve pull request dosyanın küçüldüğünü gösterir.

## Dosyanın tuttuğu

```json
{
  "version": 1,
  "findings": [
    {
      "id": "k3m9",
      "platform": "android",
      "app": "com.example.shop",
      "standard": "wcag22-aa",
      "rule": "text-contrast",
      "criteria": ["1.4.3"],
      "anchor": "#price_note"
    },
    {
      "id": "w7ta",
      "platform": "ios",
      "app": "com.example.shop",
      "standard": "wcag22-aa",
      "rule": "target-size",
      "criteria": [],
      "anchor": "#checkout/Button[2]"
    }
  ],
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

Bir bulgu, kimliği ve kimliğin neyden yapıldığıdır: platform, uygulama, kural ve çapa (anchor). Çapa, öğenin uygulamanın kodunun koyduğu tanımlayıcısıdır (bir Android resource id'si ya da Compose test etiketi, bir iOS accessibility identifier'ı); yoksa bir tanımlayıcısı olan en yakın öğenin altında türü ve kendi türü arasındaki yeridir. Öğenin sözcüklerini, bir alanın tuttuğunu, öğenin nerede olduğunu, ölçüleni, cihazı ya da seri numarasını hiçbir zaman tutmaz: bir kişinin yazdığı bunlarda yaşar ve hiçbiri yazılmaz. Bir tanımlayıcı uygulamanın kendisinindir; bu yüzden onu bir kişinin yazdığından kuran bir uygulama, bir satırın kimliğini bir addan kurmak gibi, onu dosyaya koyar; diff'i inceleyin. Dosya bir tanımlayıcıda bir yanıttan fazlasını gizler, çünkü git onu sonsuza dek saklar: çalıştırmanın gizlediği bir sır (bir flow'un `secret`'ı, `APPDYNO_SECRETS` içindeki biri) ve içinde herhangi bir yerde geçen bir e-posta adresi ya da JWT `•••` olur, `#session_•••` gibi. Bir bearer token, bir API anahtarı ya da bir bağlantıdaki parola, tanımlayıcının bir sözcüğünü başlattığı yerde gizlenir; bir `_` ile önceki sözcüğe bağlandığı yerde gizlenmez. `#price_note` gibi bir tanımlayıcı olduğu gibi kalır.

Dosya sıralı, iki boşluk girintili, içinde zaman ve araç sürümü olmadan yazılır; böylece yeni bir şey bulmayan bir yazma hiçbir baytı değiştirmez, bulan da eklenen ya da giden her bulguyu tek bir blok olarak gösterir. Dosyanın bilmediği bir alan adıyla reddedilir, gün olmayan bir tarih de: `expires` yerine `expiry` yoksa tek söz söylemeden sonsuza dek muaf tutardı.

Bir bulgu kendi platformunda, uygulamasında ve standardında, kimliği, kuralı ve çapasıyla eşlenir. Aynı öğe sözcükleri değişince, döndürülünce ya da başka bir ekran yoğunluğunda kimliğini korur. Sonraki bir appdyno'da bulduğunu değiştiren bir kural düzelmiş ve yeni olarak görünür: `--update-baselines` ikisini de alır.

## Muafiyetler ve bitiş günü

Dosyanın bulguları düzeltmeyi düşündükleriniz iken, bir muafiyet bir bulguyu bilerek geçirir. Her birinde şunlar vardır:

- `id`, bir yanıtın adlandırdığı gibi tek bir bulgu; ya da isteğe bağlı bir `anchor` ile `rule`; `*` herhangi bir karakter dizisi yerine geçer: `"rule": "text-*", "anchor": "#promo_*"`. Bir kural ve bir çapa iki platformda ve her uygulamada eşleşir;
- `reason`, bulunması gerekir;
- `expires`, isterseniz: `YYYY-MM-DD` biçiminde bir gün, UTC'ye göre, o gün dahil;
- `by`, isterseniz: onu kimin kabul ettiği.

Bir muafiyetin geçirdiği bulgu `waived`'dır, adımın satırında sayılır ve `findings`'e yazılmaz. Günü geçince muafiyet hiçbir şey saymaz ve yanıt bunu söyler: `waivers run out: text-contrast #promo_* (2027-03-31)`. Onun geçirdiği bulgular o zaman yenidir ve biri onları düzeltene, günü ileri alana ya da `--update-baselines` ile kabul edene kadar kapıyı düşürür. Hiçbir çalıştırma bir muafiyet yazmaz ya da silmez: onları elle düzenleyin, günü geçeni çıkarın.

## Nasıl kurulu, neden

- **Dosya.** Projenin kökünde `.appdyno/a11y-baseline.json` (flow'un üstünde `.appdyno` ya da `.git` tutan en yakın klasör), ya da bir flow'un `audit baseline=`'inin veya `check_screen` `baseline`'ının adlandırdığı yol. JSON'dur: `version` 1, `findings` ve `waivers`; sıralı, iki boşluk, satırda bir alan; böylece bir pull request'in diff'i eklenen ya da giden bir bulguyu tek bir blok olarak gösterir. Zaman, araç sürümü, cihaz ve seri numarası tutmaz; böylece yeni bir şey olmayan bir yazma hiçbir baytı değiştirmez.
- **Bilinen bir bulgu** `id`, `platform`, `app`, `standard`, `rule`, `criteria`, `anchor` ve onu bir ayar bulduysa `dark=on` gibi `variant`'tır: denetlendiği değer, yazıldığı gibi tutulur. Kimlik bir özettir (hash), çapa da kimliğin neyden yapıldığıdır: öğenin uygulamanın kodunun koyduğu tanımlayıcısı, türü ve kendi türü arasındaki yeri. Etiketi, metni, değeri, ekrandaki yeri, mesaj, ölçülen ya da aranacak sözcükler hiçbir zaman: bir kişinin yazdığı bunlarda yaşar ve hiçbiri yazılmaz.
- **Bir muafiyet** `id`'dir, ya da isteğe bağlı bir `anchor` ile (`*` herhangi bir karakter dizisine uyar) `rule`; gerekli bir `reason`, isteğe bağlı bir `expires` (`YYYY-MM-DD`, UTC'ye göre, o gün dahil) ve isteğe bağlı bir `by`. Günü geçmiş bir muafiyet hiçbir şey saymaz ve yanıt onu adlandırır.
- **Bilinmeyen alanlar reddedilir**, alanın adıyla, gün olmayan bir tarih de. Daha yeni sürümde bir dosya yarım okunmaz, reddedilir.
- **Eşleme** benzerle benzerdir: aynı platform, uygulama ve standart, sonra kimliğin ilk dört karakteri, kural, çapa ve ayar; bir yeniden taramanın sonuncuyla karşılaştırdığı gibi. Ayar, değeriyle değil yalnızca adıyla eşlenir (`dark`, `text`, `contrast`, `bold`, `landscape`): açık temalı bir telefon karanlık modu `on`, karanlık temalı biri `off` olarak denetler; metin Android 14'te 2.0'da, öncesinde 1.3'te denetlenir. Bu yüzden birinde yazılan bir dosya ötekinde `known` okunur ve orada bir yazma dosyadaki değeri korur. Geçerli bir muafiyetin eşlediği bulgu `waived`'dır; değilse dosyadaki `known`'dır; değilse `new`'dur. Sonuç karşılaştırılmaz: aynı yerde bir kişinin bakacağı bulgudan başarısıza geçen bir bulgu aynı bulgudur.
- **Düzelmiş**, öğesi bu ekranda olan, kuralı çalışan ve şimdi bulunmayan, dosyadaki bir bulgudur. Öğesi burada olmayan hiçbir şey söylemez, çünkü dosya birçok ekran tutar. Cihazın yarıda kestiği bir tarama hiçbir şeye düzelmiş demez.
- **Kapı.** Baseline'lı bir flow `audit` adımı, `gate=`'ini geçen yalnızca `new` bulguları `max=`'e karşı sayar. Başarısızlığı yenileri adlandırır; baseline'lı her denetim adımın satırından sonra kaçının yeni, bilinen ve muaf olduğunu, hangilerinin düzeldiğini ve hangi muafiyetlerin günü geçtiğini söyler. Projenin dosyası bulunduğu yerde kullanılır; bir adımın adlandırdığı `baseline=` bulunmalıdır.
- **Yazmak.** Yalnızca istenince: `appdyno test --update-baselines` (ya da `run-flow run --update-baselines`) dosyası adlandırılmış ya da orada olan her audit adımından yazar; böylece yalnızca görsel baseline'ları yenileyen bir ekip istemediği bir dosya almaz. `baseline` ile `check_screen` `accessibility_baseline` tek bir ekrandan yazar. Bir yazma birleştirir: taramanın platformunda, uygulamasında ve standardında yeni olanı ekler, düzelmiş ya da artık muaf olanı çıkarır, öteki her bulguyu ve her muafiyetin sözcüklerini korur. Orada olup baseline olarak okunmayan bir dosya reddedilir, üzerine hiçbir zaman yazılmaz. Bir kapı çalıştırması hiçbir zaman yazmaz.
- **MCP.** `check_screen`'e `baseline` (bir yol) ve `check`'in `accessibility_baseline` değeri eklenir, başka bir şey değil. Dosya yalnızca sunucunun yazdığı klasörlerin içinde, `dir` gibi, okunur ve yazılır.
- **Bilerek dışarıda bırakılanlar:** her yeni bulgu için JUnit durumları ve `pr.md` satırları, kütüphanenin `audit`'inde bir baseline, yalnızca bir platform ya da uygulama için bir muafiyet (bir `id` zaten öyledir) ve dosyada kural sürümleri.
