# Flow dosyaları: bir .flow'un bütün adımları, seçenekleri ve denetimleri

[English](flow-files.md)

Bir flow satırına buradan bakın: ne yapar, ne alır ve bir kayıt her çağrı için ne yazar.

İlkini kaydedip çalıştırmak için [Flow'lar](../guides/flows.tr.md) sayfasını okuyun. İsteklerin ve sahte yanıtların satırları [Bir flow'un ağı](flow-network.tr.md) sayfasında, bir klasörü çalıştıran komut [appdyno test komutu](flow-runs.tr.md) sayfasındadır.

## Bir dosyanın biçimi

Bir flow, her satırında bir adım olan bir metin dosyasıdır. `#`, satırın sonuna kadar süren bir yorum başlatır. İlk satırlar dosyanın neye gerek duyduğunu söyler, adımlar ardından gelir:

```text
app dev.appdyno.fixture
tag smoke login
param NAME
secret PASSWORD_INPUT

stop
launch
tap role=button text="Form"
type "${NAME}" id=name_input replace
type "${PASSWORD_INPUT}" id=password_input
tap id=submit
assert id=result check=text equals="Sent: ${NAME}"
tap id=add_button index=1 !ambiguous
```

| ilk satır                                                    | söylediği                                                                               |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `app com.example.app`                                        | flow'un hangi uygulama için olduğu                                                      |
| `tag smoke login`                                            | `--tag` ve `--exclude-tag` ile dosya seçmek için adlar                                  |
| `param NAME`                                                 | çalıştırmanın verdiği bir değer                                                         |
| `secret PASSWORD`                                            | çalıştırmanın verdiği ve gizlediği bir değer                                            |
| `setup shared/sign-in.flow`, `teardown shared/sign-out.flow` | adımlardan önce ve sonra çalışacak birer dosya: [Setup ve teardown](#setup-ve-teardown) |
| `fresh stop`                                                 | uygulamanın her denemeye nasıl başladığı: [Baştan başlamak](#baştan-başlamak)           |

Bütün satırlar ilk adım iş yapmadan önce denetlenir. Bozuk bir satır ya da eksik bir değer çalıştırmayı adıyla durdurur.

## Bir öğeyi adlandırmak

Bir adım hedefini `id=`, `role=` ve `text=` ile adlandırır; biriyle ya da birkaçıyla birlikte. 0'dan sayılan `index=` birkaç eşleşmeden birini seçer ve hiç tek başına durmaz. Metin [araçlarda olduğu gibi](answers.tr.md#metin-nasıl-eşleşir) eşleşir. `id=`, bir yerleşim gibi metni olmayan ve ekran okumasında yer almayan bir görünümü de bulur.

`tap`, `long_press`, `double_tap`, `type`, `swipe` ve `drag` bir nokta da alır: `screen=` ve `!coordinates` ile birlikte `x= y=`. Bir kayıt bunu, yeri hiçbir şey adlandırmadığında yazar. Bir `ref=` reddedilir, çünkü bir ref yalnızca tek bir oturumda geçerlidir.

## İşlem yapan adımlar

| adım                                                                        | yaptığı                                                                                            |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `launch [app] [language=] [arg=] [env=NAME=value] [probe]`                  | uygulamayı açar; `arg=` ve `env=` yeniden verilebilir                                              |
| `stop [app] [background]`                                                   | onu durdurur; `background`, sistemin arka plandaki bir uygulamayı sonlandırdığı gibi sonlandırır   |
| `clear [app]`                                                               | uygulamanın verisini siler; [`fresh clear`](#baştan-başlamak) bunu adımlardan önce yapar           |
| `tap`, `long_press [durationMs=]`, `double_tap`                             | hedefe dokunur                                                                                     |
| `type "text" [target] [replace] [submit]`                                   | yazar; `replace` önce alanı temizler                                                               |
| `press_key back [count=]`                                                   | bir tuşa basar                                                                                     |
| `hide_keyboard`                                                             | klavyeyi kapatır                                                                                   |
| `swipe up [target] [distance=] [durationMs=] [exact]`                       | kaydırır                                                                                           |
| `scroll_to <selector> [direction=] [maxSwipes=]`                            | öğe görünene kadar kaydırır                                                                        |
| `drag <target> to="id=bin"`                                                 | bir öğeye ya da bir noktaya sürükler: `to="120,640" !coordinates`; ayrıca `holdMs=`, `durationMs=` |
| `open_link "url"`, `open_link settings=`                                    | bir bağlantıyı ya da bir ayarlar sayfasını açar                                                    |
| `alert allow`                                                               | bir sistem sorusunu yanıtlar; ekranda soru yoksa geçer                                             |
| `web_click "#pay" [page=]`                                                  | bir web görünümünde CSS ile tıklar                                                                 |
| `push alert title="Hi" [body=] [image=] [data=key=value] [payload=] [app=]` | uygulamaya bir push gönderir                                                                       |

## Bakan ve bekleyen adımlar

| adım                                                               | ne zaman geçer                                                                                     |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `assert <selector> [check=] [equals=] [expect=false] [timeoutMs=]` | öğe `check=` değerinin dediği gibiyse                                                              |
| `wait_for <selector> [gone] [timeoutMs=]`                          | öğe geldiyse ya da gittiyse                                                                        |
| `wait 5000`                                                        | o kadar ms geçtiğinde, 1 ile 15000 arası; `wait_for` daha iyidir                                   |
| `clipboard equals="text"`, `clipboard contains="text"`             | pano onu tutuyorsa; `clipboard "text"` onu panoya koyar                                            |
| `notification contains="Order shipped"`                            | uygulama bu sözcüklerle bir bildirim gösteriyorsa, Android'de                                      |
| `audit`                                                            | ekranda izin verilenden çok erişilebilirlik bulgusu yoksa: [aşağıda](#erişilebilirlik-denetimleri) |
| `visual home`                                                      | ekran baseline'ı gibi görünüyorsa: [aşağıda](#resimler)                                            |
| `screenshot home`                                                  | her zaman; resmi kaydeder                                                                          |
| `request "/v1/profile"`                                            | uygulama o isteği yaptıysa: [Bir flow'un ağı](flow-network.tr.md#i̇stekleri-denetlemek)             |

`check=` verilmezse `exists` olur. Öbürleri `absent`, `text`, `enabled`, `checked`, `selected`, `focused`, `moves` ve `count`'tur.

Bekleyen bir adımın, `timeoutMs=` başka bir şey demedikçe 10 saniyesi vardır; `wait_for` ve `assert` için en çok 600000, yani 10 dakika. Bir sayım ve `check=moves` en çok 15000 bekler.

### Saymak

```text
assert id=row_name check=count equals=3
assert role=button text="Add" check=count min=1 max=20
```

`check=count`, seçicinin ekranda adlandırdığı öğeleri sayar. Tembel bir listenin çizmediği satırlar sayılmaz, çünkü orada değildirler. Bir `index=` reddedilir.

### Pano ve bildirimler

Başarısız bir `clipboard` denetimi panonun ne tuttuğunu, gizli değeri saklayarak söyler. Gerçek bir iPhone'un panosu okunamaz, bu yüzden denetim orada başarısız olur. `clipboard "text"` bir gizli değeri reddeder.

`notification` uygulamanın kendi bildirimlerini [`read_logs` gibi](logs.tr.md#bildirimler) okur. Kapatılmış bir bildirim sayılmaz ve hata uygulamanın gösterdiklerini adlandırır.

## Cihazı değiştiren adımlar

| adım                                                                                                       | yaptığı                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `setting dark_mode on [app=]`                                                                              | [`set_device`](device-settings.tr.md#bütün-ayarlar) aracının herhangi bir ayarı, adıyla ve değeriyle                     |
| `setting text_size accessibility-large`, `setting locale tr-TR app=org.example`, `setting biometric match` | aynı biçimde: metin boyutu, tek bir uygulamanın dili, bir yüz ya da parmak                                               |
| `setting orientation landscape_left`                                                                       | ekranı çevirir                                                                                                           |
| `setting sms "Your code is 1234" title=5551234`                                                            | bir emulator'da bir kısa mesaj                                                                                           |
| `setting shake`, `setting memory_warning`                                                                  | değer istemez; Android'de `memory_warning` bir trim düzeyi alır                                                          |
| `set_location 41.0 29.0`                                                                                   | sabit bir yer                                                                                                            |
| `setting location route.gpx`                                                                               | flow'un yanındaki bir dosyadan [bir GPX rotası](device-settings.tr.md#bir-rota-ekran-okuyucu-ve-renk-filtreleri) oynatır |
| `setting media photo.jpg`                                                                                  | galeriye bir resim ya da video ekler                                                                                     |
| `setting restore`                                                                                          | değişen her birini geri koyar                                                                                            |

`appdyno test`, bir dosyanın değiştirdiğini dosya bitince, her yeniden denemeden sonra da geri koyar. Çalıştırmadan önce değişmiş olan kalır. Eklenen resimler Android'de yeniden çıkarılır; bir simulator'ın Photos uygulamasında silme yoktur, orada kalırlar.

Geri konamayan bir şey, dosyanın adımları geçmiş olsa da çalıştırmayı başarısız kılar. Satır `CLEANUP FAILED a.flow: put back failed: dark_mode (was off): …` diye okunur. O cihazda ondan sonraki dosyalar çalışmaz, çünkü her biri onun bıraktığından başlardı.

`run_flow` `run` ve kütüphanenin `replay`'i hiçbir ayarı geri koymaz: bunu oturumun sonu yapar. `mock` kurallarını kaldırırlar ve kaldıramayan bir çalıştırma geçmiş sayılmaz: `run_flow run`, `CHECK_FAILED` ile reddeder, `replay` de `cleanup` ile `passed: false` yanıtını verir.

## Öteki satırlar

| satır                                            | yaptığı                                                                                                                    |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `run shared/login.flow`                          | o dosyanın adımlarını yerinde çalıştırır: [Bir flow'un bir başkasını çalıştırması](#bir-flowun-bir-başkasını-çalıştırması) |
| `only ios <step>`, `only android <step>`         | tek platform için bir adım: [İki platform için tek dosya](#i̇ki-platform-için-tek-dosya)                                    |
| `prepare seed-user [gives=NAME]`                 | projenin bir komutunu çalıştırır: [Veri hazırlamak](#veri-hazırlamak)                                                      |
| `mock …`, `network strict`, `network throttle …` | uygulamanın istekleri: [Bir flow'un ağı](flow-network.tr.md)                                                               |
| `unrecorded "…"`                                 | çalıştırmayı durdurur: bir kayıt onu adımı olmayan bir çağrı, bir içe aktarma adımı olmayan bir komut için yazar           |

Bir adım, `tap id=pay as=checkout.submit` gibi, bir ölçümün geçmişini tuttuğu bir ad taşıyabilir: [Ölçülen ve kapıyla denetlenen bir yolculuk](flow-runs.tr.md#ölçülen-ve-kapıyla-denetlenen-bir-yolculuk).

### İşaretler

Bir kayıt, bakmanız gereken bir adımı işaretler:

| işaret         | nedeni                                                                                |
| -------------- | ------------------------------------------------------------------------------------- |
| `!ambiguous`   | birkaç öğe eşleşti, bu yüzden `index=` ile ayrılıyor                                  |
| `!coordinates` | dokunuşun altında öğe yoktu; tek bir ekran boyutunda geçerlidir, başkası onu reddeder |
| `!running`     | `launch !running`, uygulamanın o an olduğu ekrandan devam eder                        |
| `!review`      | sayı ekranın tuttuğudur, tutması gereken değil: onu siz belirleyin                    |

## Erişilebilirlik denetimleri

```text
audit
audit types="contrast,hitRegion" max=2
audit each settings=text,dark,rtl,long max=3
```

`audit`, `gate=` eşiğini geçen bulgular `max=` değerinin, verilmediyse 0'ın, izin verdiğinden fazlaysa başarısız olur. Denetim yarıda kesildiğinde de başarısız olur. Hata ilk bulguları kimliği, ölçütleri ve değeriyle listeler.

| seçenek        | anlamı                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| `gate=all`     | bir kişiye kalanlar ve platformun kendi yönergeleri dahil her bulguyu sayar; varsayılan budur               |
| `gate=likely`  | kesin ya da olası, başarısız WCAG bulgularını sayar                                                         |
| `gate=certain` | yalnızca kesin olanları sayar                                                                               |
| `types=`       | hangi türler, virgüllerle                                                                                   |
| `standard=`    | hangi WCAG standardına göre sayılacağı, `check_screen`'in aldığı gibi                                       |
| `baseline=`    | kabul edilmiş bulguların dosyası; o zaman yalnızca yeniler sayılır                                          |
| `settings=`    | ekranı her birinin altında yeniden denetler: `text`, `dark`, `contrast`, `bold`, `landscape`, `rtl`, `long` |
| `each`         | bu satırdan sona kadar her yeni ekranı bu satırın seçenekleriyle denetler                                   |

**Bir baseline ile.** Hiçbirini adlandırmayan bir adım, varsa projenin `.appdyno/a11y-baseline.json` dosyasını alır. Satırı dosyanın ne dediğiyle biter: `against .appdyno/a11y-baseline.json: new 0; known 5; waived 2`. `--update-baselines` karşılaştırmak yerine dosyayı yazar. Varsayılanda bilinen bir bulgu, dosya onu o ayarda da tutana kadar o ayarda yenidir. Bir ekibin dosyayı nasıl tuttuğunu [Erişilebilirlik baseline'ı](../guides/accessibility-baseline.tr.md) anlatır.

**`rtl` ve `long`.** Flow geçtikten sonra, uygulama bir sahte dildeyken yeniden çalışır: sağdan sola (`ar-XB`) ya da her metin iki kat uzun (`en-XA`). Buldukları bir kişi içindir, hiçbir adımı başarısız kılmaz ve hiçbir baseline ile eşleşmez.

- Launch satırı olmayan ya da `prepare` adımı olan bir flow yeniden çalıştırılmaz, ölçülen biri de. `visual` ve `screenshot` adımları atlanır.
- Öğesini sözcükleriyle bulan bir adım hiçbir şey bulamayabilir, çünkü sözcükler değişir. O çalıştırma o zaman biter ve `accessibility:` satırı nedenini söyler.
- Android'de uygulamanın dili geri konur. iOS'ta uygulama yeniden başlatılana kadar sahte dilde kalır.

Bir çalıştırmanın yanıtı, denetimlerinin ne bulduğunu ve kaç ekranda bulduğunu sayan bir `accessibility:` satırıyla biter. Bu bir uygunluk sonucu değildir.

1.5.1 ile kaydedilmiş bir flow, `max=` değerini korumak için `gate=certain` ister, çünkü o sürüm yalnızca kesin olanları sayıyordu.

## Resimler

`screenshot home`, `home.png` dosyasını kaydeder: `appdyno test` ile `<artifacts>/<device>/<file>/` içine, `run_flow run` ile `./appdyno-screenshots/` içine.

`visual home` ekranı flow'un klasöründeki `baselines/home.png` ile karşılaştırır ve farklıysa başarısız olur. Hata, farkı kırmızıyla gösteren bir resmi adlandırır.

| seçenek      | anlamı                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------- |
| `tolerance=` | farklı olabilecek piksellerin yüzdesi, verilmezse `0.1`                                           |
| `mask=`      | bir yeri dışarıda bırakır: `x,y,w,h` ya da `mask="id=clock"` gibi bir seçici; yeniden verilebilir |

- İkisi de ekran 500 ms boyunca aynı görünene kadar, en çok 5 s bekler. Durum çubuğu her zaman dışarıda kalır.
- `--update-baselines` karşılaştırmak yerine her baseline'ı kaydeder. `!ambiguous` işaretli bir adımın bir `visual`'dan önce iş yaptığı bir flow'u reddeder, çünkü o adım o çalıştırmada başka bir öğeye ulaşabilir.
- Baseline'ı eksik bir flow ilk adımından önce reddedilir.
- Bir baseline tek bir ekran boyutu içindir ve başka boyuttaki bir cihaz adımı başarısız kılar. Birkaç `--device` ile `--update-baselines` sonuncununkini tutar.

## Değerler ve gizli değerler

Bir adımdaki `${NAME}`, çalıştırmanın verdiği bir değerdir. `$${` düz bir `${` demektir. Bir ad büyük harflerden, rakamlardan ve `_`'den oluşur. Bir değer, ona sahip olan ilk yerden gelir:

1. `--param NAME=value` ya da araçta `params`;
2. `--env-file ci.env` ya da `envFile`: `NAME=value` satırları. O dosyayı depo dışında tutun;
3. komut satırında ve kütüphanede, o adı taşıyan ortam değişkeni. Bir sunucu kendi ortamından hiçbir şey almaz.

Bir `secret` yanıtlardan, rapordan ve kaydedilen ağaçtan gizlenir. Bir ekran görüntüsü ekranın gösterdiğini gösterir, bu yüzden düz bir alana yazılmış bir gizli değer onda görülebilir.

Bir kayıt bir gizli değerin kendisini hiç yazmaz. Bir parola alanına yazılan ve `APPDYNO_SECRETS` içinde listelenen metin adıyla bir `secret` olur: alanın büyük harfle id'si, id'si yoksa `PASSWORD`, ya da `APPDYNO_SECRETS`'in ilki için `SECRET_1`. Aynı metin başka her yerde de o ad olur.

Başka bir değeri parametre yapmak için onu kaydederken ya da saklarken adlandırın: `--param NAME=Grace` ya da `run_flow` `record`, `stop` ya da `save` üzerinde `params`. Onu yazan ya da okuyan her adım o zaman `${NAME}` tutar.

## Bir kayıt ne yazar

Başarılı olan her işlem bir adımdır. Hedefi, onu o ekranda tek başına bulan ilkiyle yazılır: id'si, rolü ve metni, metni. Bir kontrol ile içindeki sözcükler tek sayılır. Bir rol, iki platform onu aynı adla andığında korunur; Android'in kendi id'leri (`android:id/button1`) korunmaz.

| çağrı                                                                                            | adım                                                                                           |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| uygulamayı başlatan `launch_app`                                                                 | `stop`, ardından dili, argümanları ve `probe` ile `launch`                                     |
| çalışan bir uygulama için `launch_app`                                                           | `launch !running`                                                                              |
| `background` ile `manage_app` `stop`                                                             | `stop background`                                                                              |
| `manage_app` `clear`                                                                             | `clear`                                                                                        |
| `until` ile, `to` ile `swipe_screen`                                                             | `scroll_to`, `drag`                                                                            |
| bir değerle `set_device`                                                                         | `setting`, pano için `clipboard`                                                               |
| `transfer_files` `media`                                                                         | `setting media`                                                                                |
| `check_screen` `accessibility`                                                                   | bulduğu sayıyla `audit gate=all max=`, `!review` işaretiyle; bir baseline ile yalnızca yeniler |
| `check_screen` `visual`                                                                          | `visual`: flow'u bir kez `--update-baselines` ile çalıştırın                                   |
| bir dosyaya `take_screenshot`                                                                    | `screenshot`                                                                                   |
| bir şey gönderen `send_push`                                                                     | `push`                                                                                         |
| `inspect_app` `web_click`                                                                        | `web_click`                                                                                    |
| `capture_network` `mock`, `strict`, `throttle`, `check`                                          | `mock`, `network strict`, `network throttle`, `request`                                        |
| `measure_performance`                                                                            | ekranda yaptığı düz adımlar                                                                    |
| bir pinch, serbest bir yol, bir betik, `capture_network`'ün bir şeyi değiştiren başka bir eylemi | `unrecorded "…"`; yeniden oynatma orada durur                                                  |

Adımı olmayan bir çağrının yanıtı bunu hemen, `not recorded:` ile başlayan bir satırda söyler.

`run_flow` `stop` ve `save`, bakılması gereken her adımı listeler. Uygulama kaydın başladığından başka bir ekranda bitiyorsa bunu da söylerler (`look at the end: …`): son ekranında açılan bir uygulama o zaman [`fresh clear`](#baştan-başlamak) ister.

`file` ile `stop` flow'u saklar, `save` son kaydı yeniden yazar. Dosya sunucunun çalıştığı klasöre, durum klasöründe araçların yaptıkları için ayrılmış klasörlere ya da `--allow-write`'ın adlandırdığı bir klasöre yazılır. Var olan bir dosya `overwrite` verilmedikçe reddedilir.

## Bir yeniden oynatma nasıl çalışır

Bir yeniden oynatma her adımı, bir ajanın çağırdığı işlemle çalıştırır:

- Bir adımdan sonra ekran 200 ms durgun kalana kadar, en çok 3 s bekler.
- Bir hedefin gelmesi için 10 s vardır ve dokunulmadan önce 300 ms yerinde durmalıdır.
- Birden çok eşleşme reddedilir. İkinci deneme de yakın eşleşme de yoktur, çünkü ikisi de tahmin olurdu.
- Sırasında uygulamanın öldüğü bir adım, crash'in nedeniyle başarısız olur.
- Bir hata dosyayı ve satırı, adımın numarasını, en yakın adayları ve ekranı verir.

Her adımın süresi yanıtta ve rapordadır: bir dokunuş ya da tuş için cihazın kendi süresi, `launch`, `open_link` ve `scroll_to` için adımın tamamı.

Bir sistem sorusu bir kez gelir, bu yüzden soru bulamayan bir `alert` adımı geçer. Uygulamanın kendi karşılama sayfası herhangi bir ekran gibidir: ona bir dokunuş, gelmediği bir çalıştırmayı başarısız kılar. [`fresh clear`](#baştan-başlamak) onu her seferinde getirir.

## İki platform için tek dosya

```text
launch
only ios tap text="Allow Once"
only android
  press_key back
  tap text="While using the app"
end
only android run shared/android-intro.flow
```

Bir adımdan önceki `only ios` ya da `only android` onu o platformla sınırlar. Bir satırda tek başına, `end` ile kapanan bir blok açar. Bir `run`'dan önce o dosyanın her adımını sınırlar.

Öteki platformda adım atlanır, numarasını korur ve `skipped, ios only` diye okunur. Orada ne değere ne baseline'a gerek duyar. Cihazın platformu için hiçbir adımı kalmayan bir flow başarısız olur, çünkü hiçbir şey çalışmamıştır.

Bir flow'un içinde başka koşul, isteğe bağlı adım, yineleme ve yeniden deneme yoktur: her biri bir çalıştırmanın kimsenin yazmadığı bir yoldan geçmesine izin verirdi.

## Bir flow'un bir başkasını çalıştırması

`run shared/login.flow` o dosyanın adımlarını yerine koyar. Yol, onu adlandıran dosyadan alınır.

- Dosyalar ilk adımdan önce okunur. Eksik bir dosya, bozuk bir satır ve bir döngü reddedilir.
- Bütün dosyalar değerlerini tek bir yerden alır. Birinde gizli olan bir ad hepsinde gizlidir ve tek bir `run`'a değer verilemez.
- Başka bir uygulama için olan bir dosya reddedilir.
- Bir hata, olduğu dosyayı ve satırı adlandırır. Adımlar çalıştıkça sayılır.
- Bir etiket, içinde olduğu dosyanındır.

## Setup ve teardown

Bir flow, ilk satırları arasında, adımlarından önce ve sonra çalışacak birer dosya adlandırabilir:

```text
app dev.appdyno.fixture
setup shared/sign-in.flow
teardown shared/sign-out.flow

tap id=open_basket
```

Bir klasördeki ve altındaki klasörlerdeki her flow için oraya `_setup.flow` ve `_teardown.flow` koyun. Klasörler flow'unkinden projenin köküne kadar sayılır: `.appdyno` ya da `.git` tutan en yakın üst klasör. Setup'lar en dıştakinden başlar, sonra dosyanınki gelir. Teardown'lar bunun tersi sırayla çalışır.

- Teardown, başarısız bir adımdan ve başarısız bir setup'tan sonra da çalışır ve bütün adımları çalışır.
- Başarısız bir setup flow'u başarısız kılar ve kendi adımlarının hiçbiri çalışmaz: `setup step 1 failed`.
- Başarısız bir teardown flow'un kendi sonucunu olduğu gibi bırakır ve çalıştırmayı başarısız kılar: `TEARDOWN FAILED login.flow`, JUnit'te kendi durumuyla.
- Hatanın resmi ve ağacı, teardown ekranı değiştirmeden önce alınır.
- Yalnızca bir çalıştırmanın başladığı dosyanın setup'ı ve teardown'ı vardır, `run`'ın getirdiğinin değil.
- Adı `_` ile başlayan bir dosya, klasörü verildiğinde test olarak çalıştırılmaz.
- İptal edilen bir çalıştırma olduğu yerde durur ve teardown çalıştırmaz.

`--no-setup`, dosyanın yalnızca kendi adımlarını, uygulamanın o anki halinde çalıştırır: setup, teardown, `fresh` ve `cleanup` olmadan. Onu hata ayıklarken kullanın. Setup'taki bir `prepare`'in verdiği ad o zaman `--param` ister.

## Baştan başlamak

İlk satırlardaki `fresh`, her denemeden ve setup'ından önce uygulamaya ne olacağını söyler:

| satır         | uygulama                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------- |
| `fresh keep`  | olduğu gibi kalır; varsayılan budur                                                                                 |
| `fresh stop`  | durdurulur, böylece `launch`'ı onu ilk ekranından başlatır; bunu seçin                                              |
| `fresh clear` | verisini kaybeder, `manage_app` `clear` ile olduğu gibi; Android'de izinlerini de, bu yüzden soruları yeniden gelir |

Bunu her flow için söylemek üzere projenin `.appdyno/test.json` dosyasına `{"fresh": "stop"}` yazın. Uygulama flow'un `app` satırıdır, o yoksa seçili olandır; ikisi de yoksa flow reddedilir.

`appdyno test` neyi durduracağını ya da sileceğini ilk dosyasından önce söyler. Bir araç çağrısı sildiğini yanıtında söyler. Yapılamayan bir `fresh` dosyayı, yeniden denemeden başarısız kılar. `run`'ın getirdiği bir dosyadaki ya da bir setup'taki böyle bir satır sayılmaz.

## Veri hazırlamak

`prepare seed-user gives=USER_EMAIL`, ondan sonraki adımlardan önce projenizin bir komutunu çalıştırır; örneğin bir sunucuda bir kullanıcı oluşturmak için. Flow yalnızca adı tutar. Komut, projenin kökündeki `.appdyno/test.json` dosyasındadır:

```json
{
  "prepare": {
    "seed-user": ["node", "scripts/seed-user.mjs"],
    "signed-in": "flows/shared/sign-in.flow"
  },
  "cleanup": ["node", "scripts/drop-user.mjs"]
}
```

Bir liste bir komut ve argümanlarıdır, projenin kökünde kabuk olmadan çalışır. Bir yol bir flow'dur, adımın yerinde çalışır. Komut ortamında şunları bulur: `APPDYNO_DEVICE`, `APPDYNO_PLATFORM`, `APPDYNO_APP`, `APPDYNO_FLOW` ve `APPDYNO_ATTEMPT` (1, ilk yeniden denemede 2).

Komut her `gives=` adı için bir satır yazar, `USER_EMAIL=ada@example.com`, sonraki adımlar da onu `${USER_EMAIL}` olarak alır. `--param` ile verilen bir değer ona üstün gelir. Hatayla çıkan, 120 saniyeden uzun süren ya da bir ad için değer yazmayan bir komut adımı başarısız kılar.

`cleanup`, her dosyadaki her denemeden sonra, cihaz eski haline konduktan sonra çalışır. Aynı ortamı, denemenin `prepare` adımlarının yazdığı değerleri ve `passed` ya da `failed` olan `APPDYNO_OUTCOME` değerini alır. Başarısız olan biri dosyanın kendi sonucunu bırakır ve çalıştırmayı başarısız kılar: `CLEANUP FAILED login.flow`. `run_flow` `run` ve `--no-setup` hiç çalıştırmaz.

**Bir komutu kim başlatabilir.** O, bu Mac'te çalışan, projenizin kendi kodudur. `appdyno test` onu çalıştırır ve önce söyler: `prepare seed-user runs the project's own command: node scripts/seed-user.mjs (in /path/to/project)`. `run` ile `run_flow` da onu çalıştırır ve yanıtında söyler. `--ask` ile başlatılmış bir sunucu, `--allow-build` de verilmediyse her seferinde bir kişiye sorar. `--locked` reddeder.

## Dışa aktarma

`run_flow` `export` bir flow'u Maestro YAML olarak yazar. O biçimde karşılığı olmayan bir adımı bulunan flow'u reddeder ve her birini adlandırır. `to`, komut satırında `--to`, bir `.yaml` dosyası da yazar; [bir kaydın saklanabildiği](#bir-kayıt-ne-yazar) yerlere.

Orada karşılığı olmayanlar:

- `alert`, `visual`, `setting`, `drag`, `push`, `web_click`, `clipboard`, `audit`, `prepare`, `mock`, `network` ve `request`;
- bir sayım, tek platform için bir adım, `replace`, koordinatlar, id'si ve metni olmayan bir rol;
- `launch language=` ve `stop background`;
- bir setup ya da teardown.

Bir `screenshot`, `takeScreenshot` olur; `fresh` de `stopApp` ya da `clearState`. Bir metnin yanındaki rol yazılmaz ve YAML'daki bir yorum bunu söyler. Oradaki bir metin etiketin tamamıyla eşleşir, bir flow'unki ise bir parçasıyla da eşleşir. `run` ile alınan bir dosyanın adımları onun yerine yazılır.

Komutların bir adım hakkında söylemediği şey, onların üstünde adımın kendi satırı olarak bir yorumda durur: `# flow: type "hi" id=name`. Maestro onu atlar, bir içe aktarma okur; böylece dışa aktarılıp yeniden içe aktarılan bir flow aynı flow'dur. Böyle bir satırın altındaki komutlar o günden beri değiştiyse içe aktarma komutlara bakar.

Listelenmiş bir gizli değeri olduğu gibi tutan bir flow, örneğin `type "the-password"`, dışa aktarılmaz. Onu ilk satırlarda `secret SECRET_1` ile `${SECRET_1}` olarak yazın: YAML `${SECRET_1}`'i korur, Maestro da onu `-e SECRET_1=…` ile doldurur.

## İçe aktarma

`run_flow` `import`, bir Maestro `.yaml` dosyasından ve çalıştırdığı dosyalardan ya da bir klasör dolusundan flow yapar. `to` verilmezse onları gösterir, hiçbir şey yazmaz. `to`, komut satırında `--to`, yazılacak klasörü adlandırır; `overwrite` orada olanı değiştirir. Her komutun neye dönüştüğü [Maestro'dan geçmek](../guides/move-from-maestro.tr.md) sayfasındadır.

- Adımı olmayan bir komut, çalıştırmanın başarısız olduğu bir `unrecorded` satırı olur. Üstündeki yorum dosyayı, satırı ve yerine ne yazılacağını söyler.
- Yanıt her farkı bir kez, bulunduğu bütün yerlerle birlikte söyler. İçinde okunamayan bir dosya olan klasörde ötekiler yazılır, komut 1 ile çıkar.
- Bir dosya yalnızca bir aracın okuyabildiği yerde okunur ve en çok 2 MB olabilir. Listelenmiş bir gizli değeri olduğu gibi tutacak bir flow bütün içe aktarmayı reddettirir.
