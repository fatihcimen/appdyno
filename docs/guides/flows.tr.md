# Flow'lar

[English](flows.md)

Bir ajanın bir kez yaptığı, model olmadan, bu cihazda ya da bir başkasında ve CI'da yeniden çalışabilir.

```sh
appdyno run-flow record           # ya da run_flow aracı, action record: buradan sonraki her işlem kayda geçer
appdyno tap-screen --json '{"selector":{"text":"Form"}}'
appdyno run-flow stop login.flow  # flow'u kaydeder, bakılması gereken her adımla yazdırır
appdyno run-flow run login.flow --param PASSWORD_INPUT=... --from 3
appdyno test flows/ --tag smoke --env-file ci.env --retries 1 \
  --device emulator-5554 --device <udid> --artifacts out --junit out/junit.xml
appdyno run-flow export login.flow > login.yaml
```

Bir flow, her satırında bir adım olan bir metin dosyasıdır:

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

| adım                                                                                                                               | çalıştırdığı                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `launch [app] [language=] [arg=] [env=] [probe]`, `stop [app] [background]`                                                        | `launch_app`, `arg=` ya da `env=` için `args` ya da `env` ile, `manage_app stop` |
| `tap`, `long_press [durationMs=]`, `double_tap`                                                                                    | `tap_screen`, `holdMs` ya da `count: 2` ile                                      |
| `type "text" [target] [replace] [submit]`                                                                                          | `type_text`                                                                      |
| `press_key back [count=]`, `swipe up [target] [distance=] [durationMs=] [exact]`, `scroll_to <selector> [direction=] [maxSwipes=]` | `press_key`, `swipe_screen`, `scroll_to` için `until` ile                        |
| `wait_for <selector> [gone] [timeoutMs=]`                                                                                          | `timeoutMs` ile `check_element`                                                  |
| `assert <selector> [check=] [equals=] [min=] [max=] [expect=false] [timeoutMs=]`                                                   | `check_element`; `check=count` çalıştırmanın kendi okumasıdır                    |
| `open_link "url"` ya da `open_link settings=`, `set_location 41.0 29.0`, `alert allow`, `hide_keyboard`                            | `open_link`, `set_device`, `answer_alert`, `press_key`                           |
| `screenshot home`, `visual home [tolerance=] [mask=]...`                                                                           | `file` ile `take_screenshot`, `check_screen`                                     |
| `setting dark_mode on [app=]`, `setting shake`, `setting restore`, `setting orientation landscape_left`                            | `set_device`                                                                     |
| `mock api.example.com/items* status=503 [body=] [fail=] [to=] [delayMs=]`                                                          | `mock` ile `capture_network`                                                     |
| `request "/v1/profile" [method=] [status=] [has=] [timeoutMs=]`                                                                    | `check` ile `capture_network`                                                    |
| `network strict`, `network strict off`                                                                                             | `strict` ile `capture_network`                                                   |
| `run shared/login.flow`                                                                                                            | o dosyanın adımları, yerinde                                                     |
| `drag <target> to="120,640" !coordinates [holdMs=] [durationMs=]`, `drag <target> to="id=bin"`                                     | `to` ile `swipe_screen`                                                          |
| `push alert title="Hi" [body=] [image=] [data=key=value]... [payload=] [app=]`                                                     | `send_push`                                                                      |
| `web_click "#pay" [page=]`                                                                                                         | `web_click` ile `inspect_app`                                                    |
| `clipboard "text"`, `clipboard equals="text" [timeoutMs=]`, `clipboard contains="text"`                                            | `clipboard` ile `set_device`; bir denetim çalıştırmanın kendi okumasıdır         |
| `audit [types=] [max=]`                                                                                                            | `accessibility` ile `check_screen`                                               |
| `only ios <step>`, `only android <step>`                                                                                           | o adım, yalnızca o platformda                                                    |
| `prepare seed-user [gives=NAME]...`                                                                                                | projenin o adı taşıyan kendi komutu: [Veri hazırlamak](#veri-hazırlamak)         |

Bir seçici `id=`, `role=` ve `text=` alanlarından herhangi biridir; birkaç eşleşmeden birini seçmek için 0'dan sayılan `index=` eklenir, tek başına asla; metin, araçlarda olduğu gibi eşleşir. `launch` bir `language=`, her argüman için bir `arg=`, her değişken için bir `env=NAME=value` ve `probe` alır; `launch_app` da `language`, `args`, `env` ve `probe` alır. `stop background` uygulamayı sistemin arka plandaki bir uygulamayı sonlandırdığı gibi sonlandırır; `background` ile `manage_app stop` da öyle yapar. `assert`'ün `check=` değeri `check_element`'inkidir: verilmezse `exists`, ya da `absent`, `text`, `enabled`, `checked`, `focused` ya da `moves`; bir de çalıştırmanın kendi okuması olan `count`.

Bir `#`, satırın sonuna kadar süren bir yorum başlatır. Bir adımın hedef aldığı yerde `tap`, `long_press`, `double_tap`, `type`, `swipe` ve `drag`, `screen=` ve `!coordinates` ile birlikte `x= y=` de alır; bir kayıt bunu, yeri hiçbir şeyin adlandırmadığı yerde yazar. Bir `ref=` reddedilir, çünkü bir ref bir öğeyi yalnızca tek bir oturum için adlandırır. Dört işaret bakılması gereken bir adımı gösterir: `!ambiguous`, `!coordinates`, `!running` ve `!review`; her biri [Kaydetmek](#kaydetmek) bölümünde açıklanır. `as=checkout.submit` bir adıma, bir ölçüm için ad verir: bkz. [Ölçülen ve kapıyla denetlenen bir yolculuk](#ölçülen-ve-kapıyla-denetlenen-bir-yolculuk).

## Kaydetmek

Bir kayıt, başarılı olan her işlemi, o anda o ekranda hedefini tek başına bulan bir seçiciyle
yazar: id, yoksa rol ve metin, yoksa metin. Bir kontrol ile içindeki kendi metni orada tek hedeftir,
bir dokunuş için olduğu gibi. Ref'ler dosyaya asla ulaşmaz. Hiçbir seçicinin tek başına
bulamadığı hedef index'ini korur ve `!ambiguous` olarak işaretlenir. Yalnızca hiçbir öğenin üstünde olmayan bir nokta, bir kaydırıcı ya da büyük bir
alan koordinat olarak kalır ve geçerli olduğu ekran boyutuyla `!coordinates` olarak işaretlenir; başka boyuttaki bir
ekran o adımı reddeder. Bir rol, iki platform onu aynı adla andığında korunur (`button`, `textField`...);
Android'in kendi id'leri (`android:id/button1`) korunmaz. Adımı olmayan bir işlem (bir pinch ya da `swipe_screen` ile serbest yollar, `inspect_app` `web_eval` ile çalıştırılan bir betik)
`unrecorded "..."` olarak yazılır; yeniden oynatma orada durur, böylece o işlem olmadan geçemez. İşlemin kendi yanıtı bunu hemen, `not recorded:` ile başlayan bir satırda söyler. `to` ile bir `swipe_screen`, `drag` olur: hedefinden bırakıldığı yere; çağrı, bir seçicinin tek başına bulduğu bir öğeyi adlandırdıysa o öğeye, yoksa ekran boyutuyla `!coordinates` olarak işaretlenen bir noktaya. Bir şey gönderen bir `send_push`, türü ve alanlarıyla `push` olur; yalnızca türleri listeleyen biri hiçbir şey olmaz. Bir `set_device` `orientation`, `setting orientation` olur ve bir dosyanın değiştirdiği ayarlarla birlikte geri konur. Bir `inspect_app` `web_click`, CSS seçicisiyle `web_click` olur; çağrı bir sayfayı başlığıyla ya da URL'siyle adlandırdıysa `page=` ile. Değer verilen bir `set_device` `clipboard`, `clipboard` olur; panoyu okumak hiçbir şey olmaz. Bir `check_screen` `accessibility`, bulduğu sayıdaki `max=` ile `audit` olur ve `!review` olarak işaretlenir, çünkü o sayı ekranın tuttuğudur, tutması gereken değil: onu siz belirleyin. Kural koyan bir `capture_network` `mock`, her kural için bir `mock` satırı olur; `from` ya da `unmatched` ile biri bir `mock from=` ya da `mock unmatched=` satırı, `strict` bir `network strict` satırı, bir `check` ise bir `request` satırı olur; bir kuralı kimliğiyle (`rule`) değiştiren biri ile bir şeyi değiştiren öteki eylemleri, `start` ve `throttle` gibi, `unrecorded` olarak yazılır. Bir değerle verilen bir `set_device`, `setting` olur, değere gerek duymayan `shake` ve `memory_warning` de öyle, `restore`'u da `setting restore`; `background` ile bir `manage_app stop`, `stop background` olur; bir `check_screen` `visual`, toleransı ve maskeleriyle `visual` olur ve bir yeniden oynatma onu flow'un kendi baseline'larıyla karşılaştırır, bu yüzden flow'u bir kez `--update-baselines` ile çalıştırın; bir dosyaya kaydedilen bir `take_screenshot`, dosyanın adıyla `screenshot` olur; bir `transfer_files` `media`, dosyasıyla `setting media` olur. Bir ölçüm yolculuk değil, ajanın ölçmesidir: ekrana yaptığı, aynısını yapan düz adımlar olarak kalır (`measure_performance launch` cold: `stop`, `launch`; `measure_performance scroll`: kaydırmaları) ve hiçbir yeniden oynatmayı durdurmaz. Uygulamayı başlatan bir `launch_app`, `stop`, `launch` olarak yazılır, böylece bir yeniden oynatma da onu yeniden başlatır; çalışan bir uygulamayı öne getiren biri `launch !running` olur, çünkü bir yeniden oynatma uygulamanın o an olduğu ekrandan devam eder. `language` ile bir `launch_app`, `launch language=tr` olur, böylece bir yeniden oynatma da uygulamayı o dilde başlatır; uygulamayı yeniden başlattığı için işaretlenmez. `restart`, `args` ya da `env` ile bir `launch_app` her platformda çalışan bir uygulamayı başlatmadan önce durdurur, bu yüzden uygulama çalışsa da çalışmasa da argümanları ve ortamıyla `stop`, `launch` olarak yazılır. `probe` ile bir `launch_app`, `launch probe` olur; probe uygulamayı yeniden başlattıysa önünde bir `stop` ile. `run_flow stop` ve
`run_flow save` bakılması gereken her adımı listeler.

Ajanın yazdığı ya da okuduğu bir değer, `run_flow record`, `stop` ya da `save` üzerinde `params` ile bir parametre olur (komut satırında `--param NAME=Grace`): yazıldığı ya da okunduğu her yerde, önce ya da sonra, `${NAME}` olur, `param NAME` olarak bildirilir ve `run_flow run` değerini `params` içinde alır. Hiçbir kaydedilmiş adımın tutmadığı bir ad `stop` ve `save`'de reddedilir. `file` ile `stop`, `save` gibi kaydeder; `save` son kaydı yeniden yazar. `save` dosyayı, `export` `to` gibi, sunucunun çalıştığı klasörün, durum klasörünün ya da `--allow-write`'ın adlandırdığı bir klasörün içine yazar: başka bir yerdeki bir yol ya da bir bağlantının onların dışına çıkardığı bir yol reddedilir; `overwrite` verilmedikçe var olan bir dosya da reddedilir. Yazdığı dosyayla yanıt verir.

## Gizli değerler

Bir parola alanına yazılan metin ve `APPDYNO_SECRETS` içindeki metin, adıyla bir `secret` olur:
alanın büyük harfle yazılmış id'si (id'si olmayan bir alan için `PASSWORD`) ya da `APPDYNO_SECRETS`'in ilki için `SECRET_1`. O andan itibaren aynı metin başka her yerde,
örneğin onu geri gösteren bir etikette, o ad olur. Dosya hiçbir zaman bir değer tutmaz. Komutlar arasında saklanan
kayıt da tutmaz; o, tuzlanmış bir özet tutar. Bir ad, `MY_NAME` gibi, büyük harflerden, rakamlardan ve `_`'den oluşur. `param` ve `secret` değerleri önce
`--param`'dan (araçta `params`), sonra `--env-file`'dan (`envFile`; bir `.env` dosyasındaki gibi `NAME=value` satırları, onları depo dışında tutmak size kalır), sonra, komut satırında ve kütüphanede, o adı taşıyan ortam değişkeninden gelir; `$${`, düz bir `${` demektir. Bir sunucu kendi ortamından hiçbir şey almaz, çünkü o hiçbir flow'un yazacağı şey değildir; bir çalıştırmanın bir ortam dosyasından aldığı her değeri de o andan sonra bir gizli değer gibi gizler. Bir gizli değer
bir yeniden oynatmanın yanıtlarından, raporundan ve kaydedilen ağacından gizlenir. Bir ekran görüntüsü ekranın gösterdiğini gösterir, bu yüzden
düz bir alana yazılmış bir gizli değer onda görülebilir.

## Yeniden oynatma

Bir yeniden oynatma her adımı, bir ajanın çağırdığı işlemin aynısıyla, onun durulmasıyla çalıştırır: ekranın 200 ms durgun kalmasını, en çok 3 s bekler. Bir hedef dokunulmadan önce
300 ms boyunca yerinde durmalıdır, çünkü hâlâ kayan bir liste dokunuşu "dur" olarak alır. Bir hedefin gelmesi için
10 s, bir `assert`'ün tutması için 10 s vardır (`timeoutMs=` bunu değiştirir); sonra çalıştırma durur. İkinci bir deneme ya da yakın bir eşleşme bir tahmin olurdu. Bir hata `file:line`'ı, adım numarasını, en yakın adayları ve ekranı verir. Birden çok
eşleşme de reddedilir. Uygulamanın sırasında öldüğü bir adım, crash'in nedeniyle başarısız olur. Bir flow'un bütün satırları
ilk adım iş yapmadan önce denetlenir ve eksik bir değer, hiçbir şey çalışmadan önce adıyla reddedilir. Her adımın
işlemden durulmaya kadarki süresi yanıtta ve raporda yer alır: bir dokunuş ya da bir tuş için cihazın kendi süresi,
`launch`, `open_link` ve `scroll_to` için adımın tamamı.

## İki platform için tek dosya

Bir adımdan önceki `only ios` ya da `only android`, onu o platformla sınırlar. Bir satırda tek başına, `end` ile kapanan bir blok açar; bir `run` satırından önce ise o dosyanın her adımını sınırlar:

```text
launch
only ios tap text="Allow Once"
only android
  press_key back
  tap text="While using the app"
end
only android run shared/android-intro.flow
```

Öteki platformda adım atlanır: cihaza ondan hiçbir şey ulaşmaz, bir değere de bir baseline'a da gerek duymaz, numarasını korur ve sonuçlardaki satırı `skipped, ios only` diye okunur. Karar cihazındır, ekranın gösterdiğinin değil; bu yüzden aynı dosya bir platformdaki her çalıştırmada aynı yolu izler. Cihazın platformu için hiçbir adımı kalmayan bir flow başarısız olur, çünkü hiçbir şey çalışmamıştır. Tek bir platform için çalıştırılan bir dosya öteki için bir adım tutamaz. Bir `alert` adımı ekranda bir uyarı yoksa geçer, çünkü bir soru yalnızca bir kez gelir; bunun dışında bir flow'un içinde isteğe bağlı adım, yineleme ve yeniden deneme yoktur, ekranın gösterdiğine bağlı bir koşul da yoktur: her biri bir çalıştırmanın kimsenin yazmadığı bir yoldan geçmesine izin verirdi.

## Sayılar, pano ve bir denetim

Bir öğenin kendi denetimlerinin ötesinde üç denetim:

```text
assert id=row_name check=count equals=3
assert role=button text="Add" check=count min=1 max=20
clipboard "TR33 0006 1005"
clipboard equals="TR33 0006 1005"
clipboard contains=0006 timeoutMs=2000
audit
audit types="contrast,hitRegion" max=2
```

`check=count`, seçicinin okunan ekranda adlandırdığı her öğeyi sayar (tembel bir listede ekran dışına kaymış satırlar orada değildir) ve sayıyı `equals=` değerine ya da `min=` ile `max=` arasına bağlar; bir `index=` reddedilir. Bir metinle `clipboard` onu cihazın panosuna koyar, `clipboard` ile `set_device` aracının yaptığı gibi; o araç bir gizli değeri reddeder. `equals=` ya da `contains=` ile panonun tuttuğunu denetler. İki denetim de bir `assert` gibi bekler, `timeoutMs=` başka bir şey demedikçe 10 saniye, ve `CHECK_FAILED` ile başarısız olur; kaç öğenin eşleştiğini ya da panonun ne tuttuğunu, gizli değeri saklayarak söyler. Gerçek bir iPhone'un panosu okunamaz, bu yüzden denetim orada cihazın kendi sözleriyle başarısız olur. `audit`, ekranın erişilebilirlik denetimini `accessibility` ile `check_screen` aracının yaptığı gibi çalıştırır ve `max=` değerinden, verilmediyse 0 sayısından, fazla sorun bulduğunda ya da denetim yarıda kesildiğinde başarısız olur; hata ilk sorunları listeler. `types=` türleri virgüllerle adlandırır. Sayım ve pano denetimi, çalıştırmanın cihazı kendi okumasıdır: araçlarda böyle bir denetim yoktur.

## Flow'ları CI'da çalıştırmak

`appdyno test`, `.flow` dosyalarını ya da klasörlerini her `--device` üzerinde sırayla, birer birer, `--parallel` ile de [lane'lerde](#lanelerde-çalıştırmak) çalıştırır; `run_flow` `test` de aynısını bir ajandan, seçili cihazda yapar. Bir hatadan sonra sonraki dosyaya geçer. Çalıştırmanın kararı FAIL ise ya da çalıştırılacak bir şey yoksa 1 ile çıkar. `--measure` ile, hiçbir şey başarısız olmadığında ve kapı ölçülen bir dosyaya karar veremediğinde 3 ile çıkar: bkz. [Ölçülen ve kapıyla denetlenen bir yolculuk](#ölçülen-ve-kapıyla-denetlenen-bir-yolculuk). Doğrulamalar birer adımdır. `--share` başka bir sürecin tuttuğu bir cihazı kullanır, `--measurements dir` ise `--measure`'ın okuduklarını orada saklar. `--artifacts` altında (varsayılan `appdyno-artifacts`) bıraktığı şey [çalıştırmanın raporudur](#bir-çalıştırmanın-raporu).

## Bir çalıştırmanın raporu

Bir çalıştırma tek bir kararla biter: PASS ya da FAIL. Bir dosya başarısız olduğunda ya da çalışmadığında, bir teardown ya da projenin cleanup komutu başarısız olduğunda, appdyno bir dosyanın değiştirdiğini geri koyamadığında, `--fail-on-flaky` kararsız bir dosyayla karşılaştığında ya da kapı `--measure` ile ölçülen bir dosyaya daha yavaş dediğinde karar FAIL olur; sonuncusu `because: 1 measured slower` diye okunur. Hiçbir şeyin başarısız olmadığı, ama kapının ölçülen bir dosyaya karar veremediği bir çalıştırma ilk satırında, sayfasında ve pull request metninde INCONCLUSIVE diye okunur ve 3 ile çıkar. Açılmayan bir cihaz, dosyalarının her birini başarısız değil, çalışmamış olarak bırakır: satır, cihazın açılmasını neyin engellediğiyle birlikte `NOT RUN emulator-5554 login.flow` diye okunur, sayılar `, 2 not run` ile biter ve çalıştırma sonraki cihaza geçer. Çalıştırma, artifacts klasöründe şunları bırakır:

| dosya              | ne                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `verdict.txt`      | İlk satır karar ve sayılardır: `FAIL: 38 passed, 1 flaky, 1 failed on 2 devices in 6m12s`. Başarısız bir çalıştırmanın sonraki satırı `because:` ile başlar. Ardından kapının daha yavaş dediği, karar veremediği ya da ancak yeniden ölçüldüğünde geçirdiği her ölçülen dosya için ilk nedeniyle ve yeniden ölçmenin ne yaptığıyla bir satır, sonra başarısız olan, çalışmayan, kararsız olan ya da teardown'u ya da cleanup'ı başarısız kalan her dosya için bir satır gelir: cihazı, hatası, görüntüsünün yolu ve onu tek başına çalıştıran komut. Böyle 30 satırdan sonra sayfada kaç tane daha olduğunu söyler |
| `index.html`       | Bütün çalıştırma için tek sayfa: karar, uygulama, commit ve cihazlar, klasörün ne tuttuğu, her cihaza karşı her dosya, ardından bakılacak her dosya; adımı, hatası, görüntüsü ve onu tek başına çalıştıran komutla. Geçen dosyalar katlanmıştır                                                                                                                                                                                                                                                                                                                                                                     |
| `run.json`         | Öteki dosyaların yazıldığı kayıt. Her dosyadan sonra saklanır; bu yüzden öldürülen bir çalıştırma bitirdiğini bırakır                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `junit.xml`        | Cihaz başına bir suite, dosya başına bir case; başarısız olan bir teardown ya da cleanup ve kapının geçirmediği ölçülen bir dosya için ayrıca kendi case'i. `--junit` onu başka yere koyar                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `pr.md`            | Karar, bakılacak dosyalar, commit, cihazlar ve yeniden çalıştırma komutları, Markdown olarak; CI'ınızın bir adımı bir pull request'e yazsın diye. `--pr-body` onu başka yere koyar                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `<device>/<file>/` | Bir hatanın bıraktıkları: `screen.jpg` ya da `screen.png`, `screen-marked.png`, `tree.json`, uygulamanın son 200 log mesajıyla `log.txt` ve uygulama çalıştırma sırasında crash olduysa `crash.txt`; `--video` ile de videosu. Bir yeniden denemenin dosyaları `attempt-<n>/` altındadır                                                                                                                                                                                                                                                                                                                            |

Kayıt, çalıştırmanın neyi, neyin üzerinde test ettiğini söyler:

- git'ten commit ve dal, ve izlenen dosyalarda değişiklik olup olmadığı;
- deponun adresi, `origin` adresi; bir CI checkout'unun koyduğu gibi, sunucu adından önceki kullanıcı adı ya da token dışarıda bırakılarak;
- ayarlı oldukları yerde `GITHUB_*` değişkenlerinden CI çalıştırması;
- cihazların sürüldüğü Xcode ve adb sürümleri, çalıştırma başına bir kez sorulur;
- her cihazın modeli ve işletim sistemi, ve çalıştırma cihazı açtığında bir kez okunan `locale`, `dark_mode`, `text_size`, `orientation` ve `animations` koşulları; bir cihazın söyleyemediği koşul dışarıda kalır;
- her dosya için, dosya başladığında appdyno'nun değiştirmiş ve henüz geri koymamış olduğu koşullar ve ilk adımından önce çalışan setup dosyaları;
- yüklü uygulamanın sürümü, Android'de sürüm kodu da;
- varsa her adımın `as=` adı;
- `--measure` ile ölçülen bir dosya için senaryosu ve kapının sakladığı çalıştırma için söylediği, `pass`, `regression` ya da `inconclusive`, nedenleriyle, `perf compare`'in o an söyleyeceği gibi; [yeniden ölçüldüyse](#ölçülen-ve-kapıyla-denetlenen-bir-yolculuk) kaç deneme olduğu ve bunun ne yaptığı.

Bir dosyayı tek başına çalıştıran komut dosyayı, cihazı ve `--env-file` yolunu adlandırır ve onu çalıştırmanın istendiği gibi çalıştırır: `--no-setup` ile, `--video` ve kipiyle, çalıştırmanın ölçtüğü bir dosya için de `--measure` ile, varsayılan değilse `--iterations` ve `--remeasure` ile. `--param` ile verilen bir değeri asla tutmaz. Adlar yanında listelenir; onları ortamda ya da bir env dosyasında siz ayarlarsınız.

Hatanın görüntüsü, bir öğenin parola alanı olduğu ya da bir gizli değer tuttuğu yerde boyanır. Bir şey boyandıysa `screen.png`, boyanacak bir şey yoksa `screen.jpg` olur. Adım, ekranın hâlâ gösterdiği bir öğede başarısız olduysa, örneğin metninin denetiminde ya da ona dokunmada, `screen-marked.png` aynı görüntüdür, aynı biçimde boyanır ve o öğe kırmızıyla çerçevelenir; karar, sayfa ve pull request metni ona götürür. Hedefi bulunamayan bir adımın çerçevelenecek bir şeyi yoktur, böyle bir dosyası da olmaz; birkaç öğeyi aynı biçimde adlandıran bir adımın da, örneğin onları sayan bir adımın, indeksi birini seçmedikçe yoktur. Üç şey boyanmaz: uygulamanın arkasında öğe olmadan çizdiği metin, bir `screenshot` adımının kaydettiği görüntü ve bir video. Hata anında ekran okunamıyorsa görüntü saklanmaz. Ağaçta ve log satırlarında, listelenen gizli değerler ve kimlik bilgisine benzeyenler gizlenir. Sayfa klasörün ne tuttuğunu listeler; klasörü birine göndermeden önce o listeyi okuyun.

`--video on-failure`, bir dosyaya yapılan her denemeyi, [Video](evidence.tr.md#video) bölümünün anlattığı gibi cihazın kendi kaydedicisiyle, kurulumundan öncesinden temizliğinin sonrasına kadar kaydeder ve başarısız olan her denemenin videosunu görüntüsünün yanında saklar: bir simulator'den `video.mov`, bir Android cihazdan `video.mp4`; Android cihaz bunun için 1 Mbps ile kaydeder. Çıktı, kayıt, sayfa ve JUnit onu denemenin diğer dosyalarıyla birlikte adlandırır; sayfa onu oynatır. `--video always` her denemeninkini saklar; kayıt onları adlandırır, sayfa da geçen dosyaların listesinden onlara götürür. Bir video boyanmaz: ekranın gösterdiği her şey, düz bir alana yazılan bir parola da, içindedir; bu yüzden sayfa, `pr.md` ve `test share` önce videoları sayar, `test share --zip` de siz hangisini söyleyene kadar hiçbirini paketlemez. Kaydediciyi başlatmak ve bitirmek her dosyaya yaklaşık bir saniye ekler. Cihaz kaydetmiyorsa, üzerinde başka bir kayıt sürüyorsa ya da bir video oynatılamıyorsa, çalıştırma bunu bir kez söyler ve videosuz devam eder; dosya da videosuz nasıl bitecekse öyle biter. Bir denemenin yalnızca ilk 10 dakikası kaydedilir; daha uzun süren bir dosyanın sonu ve hatası videosunun dışında kalır. Ölçülen bir çalıştırma kaydedilmez, çünkü kaydedicinin işi sayılarına karışırdı: `--measure` ile birlikte `--video` reddedilir. Ctrl-C çalıştırmanın oturumunu bitirir; bu, kaydını durdurur ve çalıştırmanın değiştirdiklerini geri koyar, sonra 130 ile çıkar.

JUnit, bir hatanın her dosyasını iki biçimde adlandırır, çünkü ekleri gösteren CI sistemleri farklı biçimleri okur: vakanın `attachment` adlı bir özelliği ve `system-out` içinde bir `[[ATTACHMENT|path]]` satırı. Yol, komutun çalıştığı klasöre göredir. Her vakada ayrıca `appdyno.device`, `appdyno.commit` ve `appdyno.rerun` özellikleri vardır.

`--measure` ile ölçülen ve kapının geçirmediği bir dosyanın, dosyanınkinin yanında `login.flow (measure)` adlı kendi vakası vardır: kapı onu daha yavaş bulduğunda bir `<failure>`, baseline'dan beri adımlar değiştiğinde olduğu gibi karar veremediğinde `<skipped message="inconclusive: ...">`. İletisi, kararın satırındaki gibi, kapının ilk nedeni ve yeniden ölçmenin ne yaptığıdır. Dosyanın kendi vakası adımlarının vardığı sonuçta kalır. Meşgul bir host'un ölçülmesini engellediği bir dosya çalışmamıştır ve kendi vakası bir hata değil, `inconclusive: host busy, ...` satırıyla `<skipped>` olur. `--inconclusive fail` ya da `pass` yalnızca çıkış kodunu değiştirir: JUnit, `perf compare`'inki gibi, kapının karar veremediğini skipped olarak tutar.

`--no-report` yalnızca `run.json` ve JUnit yazar.

Mac uygulamasında, hub'ın Araçlar sayfasındaki Flow'ları Çalıştır klasörün flow'larını çalıştırır; çalıştırma bittiğinde, geçse de geçmese de, Aç düğmesi çalıştırmanın `index.html` dosyasını açar.

## Bir çalıştırmayı CI işlerine bölmek

`--shard i/n` dosyaların bir parçasını çalıştırır, gerisini öteki işlere bırakır: `appdyno test flows/ --shard 2/4` dört parçanın ikincisini çalıştırır. Bölme makineden hiçbir şey okumaz, bu yüzden her iş aynı bölmeyi yapar. Seçilen dosyalar, `--tag` ve `--exclude-tag` sonrasında, paylaştıkları klasörün altındaki yollarının sırasına konur ve sırayla dağıtılır: ilki parça 1'e, ikincisi parça 2'ye. Bir dosyanın `_setup.flow` ve `_teardown.flow` dosyaları, dosya hangi parçaya düşerse orada çevresinde çalışır. Parça; çıktının ilk satırında, `verdict.txt` içinde, sayfada, `run.json` içinde ve JUnit'te, `<testsuites>` adı ve her vakanın `appdyno.shard` özelliği olarak adlandırılır.

Sırayla dağıtıldığında, uzun dosyaların düştüğü bir parça ötekilerin hepsi kadar sürer. `--timings file` dosyaları her birinin daha önce ne kadar sürdüğüne göre dağıtır: en uzunu önce, her biri o ana kadar en az süresi olan parçaya. Dosya, `test merge` komutunun yazdığı `timings.json` ya da bir çalıştırmanın `run.json` dosyasıdır; her işe aynısını verin, örneğin ana dalda son birleştirmeninkini, böylece her iş aynı bölmeyi yapar. İçinde süresi olmayan bir dosya, süresi olanların ortancası sayılır; böylece yeni bir flow bölmeyi bozmaz. Okunamayan bir süre dosyası, hiçbir cihaz açılmadan 2 ile çıkar: yerine hiçbir zaman yola göre bölünmez, çünkü iki farklı bölme yapan iki iş bir dosyayı iki kez ya da hiç çalıştırmaz. Çıktının ilk satırı dosyaların kaçının süresi olduğunu söyler.

Hiçbir dosyanın düşmediği bir parça hiçbir şey çalıştırmaz, cihaz açmaz ve 0 ile çıkar. Bu, dosyadan çok parça olduğunda olur. Hiç dosya seçmeyen bir çalıştırma yine 1 ile çıkar. `i/n` olmayan, `i` değeri 1 ile `n` arasında bulunmayan bir `--shard` 2 ile çıkar.

Her iş çalıştıktan sonra `appdyno test merge part-1 part-2 --out report`, klasörlerinden tek bir çalıştırma yapar. Her hatanın bıraktığı dosyaları `--out` içine kopyalar ve hepsinin üzerine tek bir `run.json`, `verdict.txt`, `index.html`, `junit.xml` ve `pr.md` yazar; bir de sonraki bölmenin `--timings` seçeneği için her dosyanın süresini tutan `timings.json` dosyasını. `--junit` ile `--pr-body`, `junit.xml` ile `pr.md`'yi başka yere koyar. Birkaç cihazda çalışmış bir dosyanın süresi onların ortancasıdır, çalışmamış bir vakanın süresi yoktur. Birleşik karar PASS ise 0, FAIL ise 1 ile çıkar; karar PASS olup kapı ölçülen bir dosyaya karar veremediyse 3 ile çıkar. Herhangi bir parça başarısız olduysa birleşik karar FAIL olur. Bölmenin bir parçası klasörler arasında yoksa da FAIL olur, çünkü hiç çalışmayan şey geçmiş sayılmaz: `because:` satırı onu `shard 2/4 did not run` diye adlandırır. İki işin emulator'ları aynı seri numarasını taşıyabilir; dosyaları onun altında birleşir.

Klasörler tek bir çalıştırma olamıyorsa `merge` 2 ile çıkar ve hiçbir şey yazmaz:

- ikisi aynı dosyayı aynı cihazda tutuyorsa;
- ikisi aynı parçaysa ya da farklı bölmelerin parçalarıysa;
- farklı commit'lere aitlerse. `--allow-mixed` bunları yine de birleştirir.

## Lane'lerde çalıştırmak

`--parallel` dosyaları lane'lerde çalıştırır; her lane kendi sürecinde ve kendi cihazındadır, çalıştırma da tek bir kararla biter: `appdyno test flows/ --device pool:ios:3 --parallel`, her biri appdyno'nun pool'undaki boş bir simulator'da olan üç lane çalıştırır; `--device emulator-5554 --device emulator-5556 --parallel` her emulator'da bir lane çalıştırır. Bir platformun lane'leri dosyaları paylaşır: her biri boşaldıkça sıradaki dosyayı alır; böylece uzun bir dosya ötekileri bekletmez ve süre bilgisi gerekmez. `--each-device` bunun yerine her dosyayı her cihazda çalıştırır, OS sürümleri boyunca bir çalıştırmanın istediği gibi; pool'un cihazları birbirinin aynısı olduğundan, seri numarasıyla adlandırılmış cihazlar alır. `--parallel` olmadan `pool:ios:3` reddedilir; iki kez adlandırılmış bir cihaz da.

Bir lane'in yazdığı her satır, köşeli parantez içinde cihazının adından sonra bütün olarak gelir: `[emulator-5554]   ok   login.flow (12 steps, 8412 ms)`; pool'un bir lane'i cihazını kiralayana dek `[lane 2]` olarak görünür. Bu Mac'te cihazının agent'ını bir seferde tek bir lane başlatır, çünkü aynı anda başlatılan üç runner sırayla başlatılan üçünden yavaş başlar; sırada pool'un bir cihazını bekleyen bir lane de hiçbir ötekini bekletmez. Sonda çalıştırma her lane için cihazını, kiralaması onu başlattıysa bunun ne kadar sürdüğünü, çalıştırdığı dosyaları ve sırada ne kadar beklediğini söyleyen bir satır, bir de host'un başlangıçtaki, en yüksek ve sondaki yükünü ve en düşük boş belleğini yazar.

Her lane, hatalarının bıraktıklarını ve kendi `run.json` dosyasını artifacts klasöründeki `lane-<k>/` altında tutar; çalıştırma hepsinin üzerine tek bir `run.json`, `verdict.txt`, `index.html`, `junit.xml` ve `pr.md` yazar. Kayıt her lane'in cihazını lane'inin numarasıyla, pool'un bir cihazını da öyle adlandırır. Süreci bir dosyanın ortasında biten bir lane o dosyayı çalışmamış bırakır, `its lane, lane 2 on emulator-5556, ended while it ran it`, almadığı dosyaları da öteki lane'lere bırakır; `--retries` ile hâlâ çalışan bir lane o dosyayı bir kez daha alır. Hiçbir cihaz açamayan bir lane hiçbir dosya almaz ve çalıştırma başarısız olur, onu `because:` satırında adlandırır, çünkü onun için orada olduğu dosyalar hiçbir yerde çalışmamış olabilir.

Lane'ler aynı anda çalışır; bu yüzden bir testin değiştirdiği bir hesabı paylaşmamalıdırlar. `--param` ya da `--env-file` değerleri `{lane}` ve `{serial}` tutabilir; her lane bunların yerine kendi numarasını ve cihazının seri numarasını koyar: `--param USER=qa+{lane}@example.com`. Paralel olmayan bir çalıştırmada `{lane}` 1'dir. İki lane tek bir baseline'ı yazacağından `--update-baselines`, `--parallel` ile reddedilir.

`--shard i/n` ile `--parallel` birlikte kullanılır: önce işin dosya parçası alınır, sonra lane'lerine dağıtılır; birleşik kayıt da `appdyno test merge` için o parçadır.

`--measure` ile paralel bir çalıştırmanın iki aşaması vardır. Önce lane'ler `perf` etiketini taşımayan dosyaları çalıştırır (`--measure-tag T` başka bir etiket adlandırır). Sonra, her lane bittiğinde, etiketi taşıyan dosyalar journey olarak, bir seferde bir cihazda ve her biri [Performans](performance.tr.md#bir-seferde-bir-ölçüm) sayfasının dediği gibi host'u yalnız kullanarak ölçülür ve `measured/` altında tutulur. İki aşama da tek kararla ve tek çıkış koduyla biter; kapının karar veremediği ölçülen bir dosya için, meşgul bir host'un ölçülmesini engellediği bir dosya gibi, bu kod 3'tür. Etiketi taşıyan hiçbir dosyanın olmadığı bir çalıştırma bunu söyler ve hiçbirini ölçmez. `--parallel` olmadan `--measure` her zaman olduğu gibi her dosyayı ölçer; `--retries` her iki durumda da onunla reddedilir.

## Pool

Pool, appdyno'nun lane'ler için yaptığı simulator'lar ve emulator'lardır; durum klasöründeki `pool/pool.json` onları listeler ve pool'un komutları yalnızca bunları kapatır ya da siler.

`appdyno pool up --ios 2 --from "iPhone 17"` pool'da iki simulator'ı açık hale getirir: önce pool'un kapalı olanları başlatılır, sonra `--from`'un, id'si ya da adıyla verilen kapalı bir simulator'ın klonları yapılır ve başlatılır. Bir klon, yapıldığı simulator'da kurulu uygulamaları taşır ve `appdyno-pool-1`, `appdyno-pool-2` diye adlandırılır. Varsayılan kümededir, bu yüzden Xcode ve `xcrun simctl list` onu gösterir; runner kendine ait bir kümede tutulan bir simulator'a ulaşamaz. `--android 2 --from Pixel_9` o AVD'nin iki örneğini, her birini kendi portunda salt okunur olarak başlatır: bir lane'in birinde değiştirdiği, o durunca gider; böylece her biri AVD'nin olduğu halinden başlar. Bir `--from` kendinden önceki sayıya aittir; verilmezse pool'un ötekilerinin yapıldığı şey yeniden kopyalanır. `appdyno pool status` her cihazı, çalışıyor ya da kapalı olduğunu, kimin tuttuğunu, sırada kimin beklediğini ve bu Mac'in boş belleğini, yükünü ve çekirdeklerini söyler (bir program için `--json`, ya da [kütüphanede](../reference/library.tr.md) `poolStatus()`). `appdyno pool down` pool'u kapatır ve klonları tutar; `appdyno pool remove` onları terminalde bir evetten ya da `--yes`'ten sonra siler. İkisi de başka bir sürecin tuttuğu bir cihaza dokunmaz.

Bir cihaz bu Mac'in belleğinden ve çekirdeklerinden pay alır; swap yapan bir Mac testleri onların suçu olmayan bir nedenle başarısız kılar. `pool up` boş belleğin taşıdığından fazlasını, bir simulator için yaklaşık 4 GB ve bir emulator için 3 GB, ya da her iki çekirdek için açık bir cihazdan fazlasını başlatmaz ve sayıları söyler; `--force` ikisini de aşar. Bir klon yalnızca disk onu yapıldığı şeyin boyutuna büyümüş haliyle taşıyabiliyorsa yapılır. `test --parallel` çekirdeklerin izin verdiğinden fazla lane almaz; `--force` bunu da aşar.

Bir pool adının kiralaması boşta açık bir cihaz bulamazsa pool'un kapalı bir cihazını başlatır; kayıt ve çalıştırmanın son satırları bunun ne kadar sürdüğünü söyler. MCP üzerinden, sunucu `--pool-max N` (`APPDYNO_POOL_MAX`) ile başlatılmadıkça hiçbir cihaz yapılmaz: o zaman boşta cihaz bulamayan bir kiralama pool'un ötekileri gibi bir tane daha yapar, bir platformdan en çok N tane. `--locked` altında ya da `--allow-devices` ile hiçbiri yapılmaz. Bu Mac'in boş belleği aşıldığında bir kiralama hiçbirini başlatmaz ve bir cihazın boşalmasını bekler; pool'un hiçbiri açık değilse sayılarla reddedilir.

## Bir raporu birine göndermek

appdyno hiçbir şey yüklemez. `appdyno test share <dir>`, bir çalıştırmanın klasörünün ne tuttuğunu, en az gizlenmiş olandan başlayarak yazdırır:

```
This folder holds:
  2 videos, NOT painted: anything shown on screen is in them, typed passwords included
  14 pictures: painted over where an element is a password field or holds a listed secret (3 had one); text drawn with no element behind it is not, and neither is a picture a screenshot step saved
  3 screen trees, 5 log tails and 0 crash reports, with listed secrets and what looks like a credential hidden
  0 network captures
  41.0 MB. Listed secrets: 2.
```

`--zip file` klasörü tek bir dosyaya paketler; klasörün kendisi değişmez. `--without video,logs,trees` bu türleri kopyanın dışında bırakır; burada `logs`, log satırları ve crash raporlarıdır. Kopyanın sayfası, kaydı, kararı ve JUnit dosyası yeniden yazılır; böylece kopyada olmayan hiçbir dosyayı adlandırmazlar ve sayfa neyin dışarıda bırakıldığını söyler. Video tutan bir klasör, siz `--without video` ya da `--with video` diyene kadar paketlenmez, çünkü bir video boyanmaz. `appdyno test --video` oraya video koyar; başka bir şeyin klasöre koyduğu bir video da sayılır.

`appdyno test comment <dir>`, `pr.md` dosyasını klasörün `run.json` dosyasından yeniden yazar; `--out` bir dosya adlandırıyorsa oraya yazar.

## Sahte yanıt kuralları

`mock`, bir simulator'da uygulamanın istekleri için bir kural koyar; `mock` ile `capture_network` de öyle yapar ve `mock` sözcüğünden sonraki satır, o aracın aldığı biçimiyle kuralın kendisidir:

```
mock api.example.com/v1/items* status=200 body=@items.json
mock api.example.com/v1/pay method=POST fail=timeout
mock "*.example.com" regex="/v\\d+/profile" query="lang=tr" status=404 body="{}" header="X-Test: 1"
mock cdn.example.com to=http://127.0.0.1:8080 delayMs=300
launch
```

İlk sözcük istektir: bir host ve ardından bir yol; `*` herhangi bir karakter dizisidir, tek başına `*` ise her istektir. `regex=` yolun yerine, yolun tamamı için bir kalıptır; `method=` tek bir yöntemdir; `query=` ise isteğin sorgusunda bulunması gereken çiftlerdir. `has=` isteğin gövdesinde bulunması gerekendir: gövde JSON ise yoluyla verilen bir değer (`has=operationName=Cart`, `has=variables.items[0].id=7`) ya da gövdenin herhangi bir metni; `when="Name: value"` ise isteğin taşıdığı bir başlıktır, değerinde `*` olabilir. İkisi de birden çok kez verilebilir ve hepsinin tutması gerekir. Böylece tek bir GraphQL adresi her işlemi ayrı yanıtlar: `mock api.example.com/graphql has=operationName=Cart body=@cart.json`. Akış olarak gönderilen bir gövde `has=` için yalnızca 64 kB'ye kadar okunur. Ardından kuralın ne yaptığı gelir, üçünden biri: kendi yanıtı (`status=`, verilmezse 200; `type=`; her başlık için bir `header=`; ve `body=`, burada `body=@file` flow'un yanındaki, çalıştırmanın başladığı klasörün içindeki bir dosyadır); `fail=offline`, `timeout`, `reset`, `dns`, `tls`, `stall` ya da `cut` (her birinin ne yaptığı [Araçlar](../reference/tools.tr.md#appdynonun-ağ-proxysi) sayfasındadır); ya da isteğin gönderileceği başka bir host olan `to=`. Bu host bu Mac'te ya da onun kendi ağında olmalıdır (`127.0.0.1`, `10.…`, `192.168.…`, `name.local`), çünkü istek oraya çerezleri ve token'larıyla gider; başka bir host için sunucunun onu adlandıran `--allow-urls` ile başlatılması gerekir. Yalın bir `to=localhost:8080`, `http://127.0.0.1:8080` demektir: yerel bir sunucu nadiren TLS konuşur ve bir uygulamanın bir adrese gitmesine izin verilirken bir ad reddedilebilir. `delayMs=` bunlardan önce, tek başına verilirse gerçek istekten önce bekler; `times=` bir kuralın tükenmesini sağlar, `off` ise onu etkisiz tutar. Bir isteği alan ilk kural geçerlidir.

İki kalıp sık kullanılır. Bir kez başarısız olup sonra çalışan bir istek, yani bir yeniden denemenin atlatması gereken durum, tükenen tek bir kuraldır: `mock api.example.com/v1/pay fail=timeout times=1`. Bu Mac'ten hiçbir şeyin çıkmadığı bir çalıştırma bunu bir kez söyler: `mock unmatched=fail`, hiçbir kuralın almadığı her isteği ağ yokmuş gibi başarısız kılar ve liste bunların her birini `[failed: no rule took it]` diye işaretler.

Bir çalıştırma, kaydedilmiş olanı yeniden oynatabilir. `save` ile `network` `read`, bir yakalamanın yanıtlarını bir HAR dosyası olarak saklar; `mock from=checkout.har` ise içindeki her yanıttan bir kural yapar ve dosya flow'un klasöründen bulunur: iki kez yapılan istek son yanıtlandığı gibi yanıtlanır, birkaç sorguyla yapılan isteğin her sorgusu için bir kuralı olur ve gövdeler `appdyno-network/checkout/` klasörüne yazılır; bu klasör de HAR gibi git'in dışında tutulmalıdır. Böylece `mock from=checkout.har unmatched=fail` bir flow'u sunucu olmadan çalıştırır ve uygulamanın kayıtta olmayan bir şey istediği gün flow'u başarısız kılar. Bu aracın kaydettiği bir HAR'da kimlik bilgisi adı taşıyanlar gizlidir (`•••`) ve ondan yapılan kural da bununla yanıt verir: çalışan bir token döndürmesi gereken bir girişin kendi kuralı olmalıdır. Aynı anda en çok 50 kural geçerli olur.

Kurallar uygulamaya ağ probe'uyla girer; bu yüzden ilk `mock`, çalışan bir yakalama yoksa probe'la bir yakalama başlatır ve bu, uygulamayı yeniden başlatır: `mock` satırlarını `launch` satırından önce yazın. Bir kural, dosyası çalışıp bitene kadar, başarıda da hatada da geçerlidir; sonra yalnızca o kural kaldırılır: çalıştırmadan önce bir ajanın ya da Mac uygulamasının koyduğu kural kalır. Yakalama, `capture_network` `stop` çağrısına ya da oturumun sonuna kadar sürer. Yalnızca uygulamanın kendi URLSession istekleri alınır: bir web görünümününkiler ya da arka plan oturumununkiler alınmaz ve sistem Mac'in ağını olduğu gibi okumayı sürdürür. Bir Android cihazı ve bir iPhone bu adımı reddeder.

## Başarısız olan istekler

Bir simulator'da ağ probe'uyla bir yakalama çalışırken, altında uygulamanın bir isteği başarısız olan adım bunu uyarıları arasında, her istek için bir satırla söyler: `network: POST api.example.com/v1/pay 500 (id 44)`. Sunucunun reddettiği (4xx, 5xx) ya da yolda başarısız olan istek sayılır; uygulamanın kendi vazgeçtiği istek sayılmaz.

`network strict` bunu bir hataya çevirir: o satırdan sonra, bir istek 5xx aldığında ya da yolda başarısız olduğunda ve bunu bir kural yapmadıysa adım başarısız olur; böylece ekranda geçen ama arkasındaki bir çağrısı bozulan flow geçmez. 4xx yanıtları ile bir `mock` kuralının verdiği yanıtlar ve hatalar uyarı olarak kalır. `network strict off` bunu bitirir, dosyanın sonu da öyle. Çalışan bir yakalama yoksa probe'la bir yakalama başlatır ve bu, uygulamayı yeniden başlatır; bu yüzden onu `launch` satırından önce yazın. Bir isteğe, altında gerçekleştiği adım bittiğinde bakılır: daha sonra başarısız olan istek bir sonraki adımı başarısız kılar ve ondan önce geldiğini söyler.

`request`, uygulama uyan bir istek yaptıysa geçer; henüz gelmemiş bir isteği de bekler, `timeoutMs=` başka bir süre vermedikçe 10 sn: `request "/v1/profile" method=PUT status=2xx has="name=Grace"`. İlk sözcük adresin bir parçasıdır; `status=` tek bir durum kodu, bir kod sınıfı (`2xx`) ya da `failed` olur; `has=` isteğin gövdesinde bulunması gerekendir: JSON bir gövdede yoluyla verilen bir değer (`user.name=Grace`, `items[0].id=7`) ya da gövdenin herhangi bir metni; `has="response: ok=true"` ise aynısını yanıtın gövdesi için sorar. `has=`, gövdeleri saklayan bir yakalama ister (`bodies` ile `network` `start`). Yalnızca çalıştırma başladıktan sonraki istekler sayılır; böylece ondan önceki bir istek adımı geçiremez; yakalaması çalıştırma başlarken okunamayan bir çalıştırma reddedilir, daha sonra okunamayan bir yakalamadaki adımları da öyle; `network strict` altındaki bir adım da o zaman başarısız olur. Bulunamadığında, en yakın isteği ve onun neyinin farklı olduğunu söyler: `nearest: PUT api.example.com/v1/profile 409 (id 52): 409, not 2xx`.

## Ekran görüntüleri, görsel denetimler ve ayarlar

`screenshot home` ekranı `home.png` olarak kaydeder: `appdyno test` içinde `<artifacts>/<device>/<file>/` altına, bir hatanın bıraktıklarının yanına, `run_flow run` içinde ise `./appdyno-screenshots/` altına. Yeniden bir çalıştırma onu yeniden çeker.

`visual home` ekranı, flow dosyasının klasöründeki `baselines/home.png` ile `check_screen` `visual`'ın yaptığı gibi karşılaştırır; başka bir flow'un çalıştırdığı bir dosyanın adımı o dosyanın klasörüne bakar. `tolerance=` farklı olabilecek piksellerin yüzdesidir, verilmezse `0.1`; her `mask=` bir parçayı dışarıda bırakır: dokunma birimlerinde `x,y,w,h` ya da `mask="id=clock"` gibi seçici sözcükleri; bunlar hiçbir öğeyi adlandırmazsa adım başarısız olur. Durum çubuğu her zaman dışarıda bırakılır. Bir `screenshot` ya da `visual` adımı önce ekranın 500 ms boyunca aynı görünmesini bekler, en çok 5 s; yoksa karanlık moda geçişin solması resimde olurdu. Toleransın ötesinde farklı olan bir ekran adımı başarısız kılar; hata, farklı olanın kırmızı olduğu diff görüntüsünü ve okuduğu ekranı adıyla söyler. `--update-baselines` ile `appdyno test` ya da `appdyno run-flow run`, karşılaştırmak yerine her baseline'ı kaydeder. Bir `visual` adımı, `!ambiguous` işaretli ve bir `tap` gibi işlem yapan (bir `assert` ya da `wait_for` yapmaz) bir adımdan sonra gelen flow'un hiçbir baseline'ını kaydetmez: o adım o çalıştırmada başka bir öğeye ulaşabilir, bu yüzden flow ilk adımından önce, iki satırı da söyleyerek reddedilir. Baseline'ı eksik olan bir flow, ilk adımından önce, bunu söyleyerek reddedilir. Bir baseline tek bir ekran boyutunundur: başka boyutta bir cihazda adım, iki boyutu da söyleyerek başarısız olur; birkaç `--device` üzerinde `--update-baselines` sonuncununkini tutar.

`setting dark_mode on` bir cihaz ayarını `set_device` gibi, onun adları ve değerleriyle değiştirir: `setting text_size accessibility-large`, `setting locale tr-TR app=org.example`, `setting biometric match`, `setting sms "Your code is 1234" title=5551234`; değersiz olarak da `setting shake` ve değeri olarak Android'in trim düzeyini alan `setting memory_warning`. `setting restore` değiştirilen her birini geri koyar. `setting media photo.jpg`, `set_device` gibi değil, `transfer_files` `media` gibi cihazın galerisine bir resim ya da video koyar. `appdyno test` her dosyanın değiştirdiğini, bir ayarı, sabitlenmiş bir konumu ya da ekranın dönüşünü (bir Android cihazın döndürme kilidini, bir simulator'ın dönüşünün kendisini), dosya çalıştıktan sonra, her yeniden denemesinden sonra da geri koyar; böylece bir dosyanın karanlık modu bir sonrakine geçmez. Ölçülen bir dosya yinelemelerinden sonra geri koyar, aralarında değil. Çalıştırmadan önce değiştirilmiş olan olduğu gibi bırakılır. Bir `setting media` adımının eklediği fotoğraflar ve videolar da, cihaz onları çıkarabiliyorsa (bir Android cihaz ya da emulator) aynı şekilde çıkarılır; bir simulator'ın Fotoğraflar'ında silme yoktur, orada kalırlar. Geri koyamadığı şey, dosyanın kendi adımları geçmiş olsa bile çalıştırmayı başarısız kılar: satır `CLEANUP FAILED a.flow: put back failed: dark_mode (was off): …` olur, JUnit dosyasında `a.flow (cleanup)` adlı ayrı bir durum başarısız olur, dosyanın `run.json` içindeki durumunda `cleanup` bulunur ve çalıştırma 1 ile çıkar. O dosya yeniden denenmez ve o cihazda ondan sonraki dosyalar çalışmaz, çünkü her biri onun bıraktığından başlardı: her biri `not_run` olur; `why` önceki dosyayı adlandırır, bir `NOT RUN` satırı ve JUnit'te başarısız bir durum vardır. [Lane'lerde](#lanelerde-çalıştırmak) o lane başka dosya almaz, onları öteki lane'ler çalıştırır. Başarısız bir proje `cleanup` komutu sonraki hiçbir dosyayı durdurmaz. `run_flow run` ve kütüphanenin `replay` çağrısı hiçbir ayarı geri koymaz, bunu oturumun sonu yapar; adımlarından sonra çıkardıkları, `mock` adımlarının eklediği mock kurallarıdır ve bunlar çıkarılamazsa çalıştırma geçmiş sayılmaz: `run_flow run` adımların geçtiğini söyledikten sonra `CHECK_FAILED` ile reddeder, `replay` de `cleanup` ile `passed: false` yanıtını verir.

## Etiketler

Adımlardan önce `tag smoke login`; `--tag smoke` adı verilen etiketlerden herhangi birini taşıyan dosyaları çalıştırır, `--exclude-tag slow` bunlardan herhangi birini taşıyanları dışarıda bırakır. Okunamayan bir dosya seçimde kalır ve başarısız olur, çünkü nasıl etiketlendiğini kimse bilemez. Hiçbir şey seçilmezse 1 ile çıkılır: hiçbir şey çalıştırmamış bir job geçmiş sayılmaz.

## Bir flow'un bir başkasını çalıştırması

`run shared/login.flow` o dosyanın adımlarını kendi yerine koyar; yolu, onu anan dosyaya göre alınır. Adımlar ilk adım iş yapmadan önce okunur; böylece eksik bir dosya, bozuk bir satır ya da doğrudan ya da başka dosyalar üzerinden kendini çalıştıran bir dosya, döngü adıyla söylenerek reddedilir ve hiçbir şey çalışmaz. Bir ad hepsinde tek bir şey anlamına gelir, çünkü hepsi değerlerini tek bir yerden alır. Tek bir çalıştırmaya değer geçiremezsiniz ve bir dosyada gizli olan bir ad hepsinde gizlidir. Başka bir uygulamaya ait bir dosya reddedilir. Bir hata, bulunduğu dosyayı ve satırı adıyla söyler; adımlar `--from`, rapor ve [bir yolculuğun](#ölçülen-ve-kapıyla-denetlenen-bir-yolculuk) türleri için çalıştıkça sayılır. Bir dışa aktarma adımları yerinde yazar. Bir etiket içinde bulunduğu dosyaya aittir.

## Setup ve teardown

Bir flow, ilk satırları arasında, adımları kendi adımlarından önce çalışan bir dosyayı ve adımları sonra çalışan bir dosyayı adlandırabilir:

```text
app dev.appdyno.fixture
setup shared/sign-in.flow
teardown shared/sign-out.flow

tap id=open_basket
```

Bir klasör aynısını, içindeki ve altındaki klasörlerdeki her flow için iki dosyayla söyler: `_setup.flow` ve `_teardown.flow`. Klasörler, flow'un kendi klasöründen projesinin köküne kadar sayılır; kök, yukarıda `.appdyno` ya da `.git` tutan en yakın klasördür; ikisi de yoksa yalnızca flow'un kendi klasörü. Setup'lar en dıştakinden başlar, sonra dosyanın kendisininki çalışır; teardown'larda önce dosyanın kendisininki, sonra klasörlerinki en içtekinden başlayarak çalışır. Adı `_` ile başlayan bir dosyayı `appdyno test`, klasörü verildiğinde test olarak çalıştırmaz, ama tek başına adı verilen biri çalışır; böyle bir dosyanın kendi ortak dosyaları olmaz. Yalnızca bir çalıştırmanın başladığı dosyanın setup'ı ve teardown'u vardır: `run` ile içeri alınan bir dosya yalnızca adımlarını getirir.

Teardown son adımdan sonra, başarısız bir adımdan sonra ve başarısız bir setup'tan sonra çalışır; her adımı, bir önceki ne yapmış olursa olsun çalışır, çünkü her biri tek bir şeyi temizler. Bir hatanın ekranı, ekran görüntüsü ve ağacı, teardown onları değiştirmeden önce alınır. Başarısız bir setup flow'u başarısız kılar, hatası `setup step 1 failed` diye okunur ve flow'un kendi adımlarından hiçbiri çalışmaz. Başarısız olan bir teardown flow'un kendi sonucundan ayrı söylenir: flow'un vakası adımlarının vardığı sonuçta kalır, JUnit dosyasında `login.flow (teardown)` adlı ayrı bir vaka başarısız olur, satır `TEARDOWN FAILED login.flow` diye okunur ve çalıştırma 1 ile çıkar, çünkü sonraki dosya teardown'un bıraktığı yerden başlar. `run_flow run` da, adımların geçtiğini söyledikten sonra, `CHECK_FAILED` ile aynı biçimde reddeder. Adımlar her bölümde ayrı sayılır; bu yüzden `--from 3` yine flow'un üçüncü adımı demektir ve setup ondan önce çalışır. Ölçülen bir flow setup'ını ve teardown'unu her yinelemenin çevresinde çalıştırır ve hiçbirini ölçmez. Maestro YAML'a aktarım, ikisinden birine sahip bir flow'u reddeder. İptal edilen bir çalıştırma olduğu yerde durur ve teardown çalıştırmaz.

Bir flow'un ilk satırları arasındaki `fresh stop`, her denemede, kurulumundan önce uygulamanın ne hâle getirileceğini söyler: `keep` onu olduğu gibi bırakır, `stop` onu durdurur, böylece `launch` onu soğuk başlatır, `clear` ise verisini `manage_app clear` gibi siler. Bu satır yoksa projenin `.appdyno/test.json` dosyası bunu her flow için `{"fresh": "stop"}` gibi söyler; ikisi de yoksa, eskisi gibi, `keep` geçerlidir. `stop` seçin: o zaman her dosya, önceki dosya ne bırakmış olursa olsun, uygulamanın ilk ekranından başlar ve bir yeniden deneme ilk deneme gibi başlar. Yalnızca bir çalıştırmanın başladığı dosyanın bir `fresh` satırı geçerlidir; `run` ile içeri alınan bir dosyadaki ya da bir kurulumdaki satır hiçbir şey saymaz. Uygulama, flow'un `app` satırındaki ya da yoksa seçili olandır; ikisi de olmayan bir flow hiçbir şey çalışmadan reddedilir. `appdyno test` ilk dosyasından önce neyi durduracağını ya da sileceğini söyler: `fresh clear: the data of dev.app is cleared before the setup of each attempt at 3 files`. Silmek uygulamanın tuttuğu her şeyi kaybettirir; bu yüzden bir araç çağrısı, `manage_app clear` gibi, önce kişiye sorar; terminaldeki `appdyno test` ise bunu yapar, çünkü onu çalıştıran kişi projeyi seçmiştir. Ölçülen bir flow her yinelemeden önce bu hâle getirilir; böylece `stop` ile her yineleme soğuk bir başlangıçtır. `--from` da, kurulumu çalıştırdığı gibi, bunu yapar; yapılamayan bir `fresh` dosyayı ilk adımından önce, yeniden denemesiz başarısız kılar. Maestro YAML'a aktarım önce `stopApp` ya da `clearState` yazar.

`appdyno test --no-setup`, kişinin hata ayıklamak için elle hazırladığı bir dosya için, her dosyanın yalnızca kendi adımlarını uygulama olduğu gibiyken çalıştırır: kurulum yok, temizlik yok, `fresh` yok, `cleanup` yok. appdyno'nun cihazda kendisinin değiştirdiği, bir ayar ya da eklenen medya, yine de geri konur; kurulumdaki bir `prepare` satırının verdiği bir ad o zaman `--param` ister. Bir çalıştırmanın bir dosyayı yeniden çalıştıran komutu `--no-setup` bayrağını korur.

## Veri hazırlamak

`prepare seed-user gives=USER_EMAIL`, kendisinden sonraki adımlardan önce projenin kendi komutlarından birini çalıştırır: bir sunucuda bir kullanıcı oluşturmak ya da bir sepeti boşaltmak için. Flow yalnızca adı tutar. Komut, projenin kökündeki `.appdyno/test.json` dosyasındadır:

```json
{
  "prepare": {
    "seed-user": ["node", "scripts/seed-user.mjs"],
    "signed-in": "flows/shared/sign-in.flow"
  }
}
```

Listesi olan bir ad bir komut ve argümanlarıdır; kabuk olmadan, projenin kökünde, ortamında `APPDYNO_DEVICE`, `APPDYNO_PLATFORM`, `APPDYNO_APP`, `APPDYNO_FLOW` ve `APPDYNO_ATTEMPT` (1, ilk yeniden denemede 2) ile çalışır. Her `gives=`, komutun bir değer yazdırdığı bir addır, `USER_EMAIL=ada@example.com` gibi bir satırla; sonraki adımlar onu `${USER_EMAIL}` olarak alır, her ad gibi `param` ya da `secret` olarak bildirilir ve bir `secret` her gizli değer gibi gizlenir. `--param` ile verilen bir değer, komutun yazdırdığının üstündedir. Hatayla çıkan, 120 saniyeden uzun süren ya da bir ad için değer yazdırmayan bir komut adımı başarısız kılar. Yolu olan bir ad bir flow'dur; `run` yapacağı gibi adımın yerinde çalışır. Her dosyanın ve her yeniden denemenin çevresinde olmaları için bir `prepare` satırını `_setup.flow` içine, temizleyeni de `_teardown.flow` içine koyun.

Bir komut, projenin bu Mac'te çalışan kendi kodudur; bu yüzden onu kimin başlatabileceğine flow'un dışında karar verilir. `appdyno test` onu çalıştırır, çünkü o komutu çalıştıran kişi projenin komutlarını çalıştırmıştır, ve her birini önce söyler: `prepare seed-user runs the project's own command: node scripts/seed-user.mjs (in /path/to/project)`. Bir araç çağrısı, `run` ile `run_flow`, her seferinde önce kişiye sorar ve istemcinin soramadığı yerde reddedilir; `--allow-build` ile başlatılan bir sunucu onu hiçbir şey sormadan çalıştırır. Projenin dosyası, sunucunun yazdığı klasörlerin içinde olmalıdır. Dosyanın tutmadığı bir ad ilk adımdan önce reddedilir.

Aynı dosyadaki `"cleanup": ["node", "scripts/drop-user.mjs"]`, `appdyno test`'in her dosyanın her denemesinden sonra, geçsin ya da başarısız olsun, denemenin cihazda değiştirdiği geri konduktan sonra çalıştırdığı bir komuttur. Ortamı aynıdır; yanında `passed` ya da `failed` olarak `APPDYNO_OUTCOME` ve denemenin `prepare` adımlarının yazdırdığı her değer, kendi adıyla bulunur; böylece bir `prepare` satırının oluşturduğu kullanıcıyı silebilir. İlk dosyadan önce söylenir ve bir `prepare` komutu gibi çalıştırılır ya da sorulur. Başarısız olan bir cleanup, dosyanın kendi sonucunu adımlarının vardığı yerde bırakır ve kendi başına bir hatadır: satır `CLEANUP FAILED login.flow` diye okunur, JUnit dosyasında `login.flow (cleanup)` adlı bir vaka başarısız olur, `run.json` söylediğini vakanın `cleanup` alanında tutar ve çalıştırma 1 ile çıkar, çünkü sonraki dosya onun bıraktığı yerden başlar. Ölçülen bir dosya onu yinelemelerinden sonra bir kez çalıştırır; `run_flow run` ve `--no-setup` hiç çalıştırmaz.

## Yeniden denemeler

`--retries N`, bir adımda başarısız olan bir dosyayı ilk adımından başlayarak bütünüyle, kendi çalıştırmasında yeniden çalıştırır: bir çalıştırmanın içinde başarısız bir adım başarısız kalır. Bir yeniden denemede geçen dosya kararsızdır (flaky), geçmiş değildir. Satır `FLAKY login.flow: passed on attempt 2 of 3` der, çalıştırma çalıştırdığı her şeyin sayısıyla biter (`2 passed, 1 flaky, 0 failed`, yeşil bir çalıştırmada da) ve onu adıyla söyler, JUnit case'i her başarısız denemeyi `<flakyFailure>` olarak tutar ve suite'inde `flakes="1"` bulunur, her başarısız denemenin kanıtı da kalır, sonrakiler `attempt-<n>/` altında. Kararsız bir dosya 0 ile çıkar, yoksa yeniden deneme boşuna olurdu. Birinde durmak için `--fail-on-flaky` ekleyin: çalıştırma o zaman 1 ile çıkar ve son satırı her birini adıyla söyler, `failed by --fail-on-flaky: flaky, passed only on a retry: emulator-5554/login.flow` gibi; ya da `flakes`'i okuyun, ya da `--retries`'ı kullanmayın. Her denemede başarısız olan bir dosya, sonuncusunu `<failure>`, ondan öncekileri `<rerunFailure>` olarak taşır. Bir dosyanın hiç çalışmasını engelleyen şey (ayrıştırılamayan bir satır, eksik bir değer) yeniden çalıştırılmaz ve `--measure`, `--retries`'ı reddeder, çünkü kapı başarısız bir denemenin bıraktığını sonrakinin okuduğuyla karşılaştırırdı. Her yeniden denemenin satırı, dosyanın uygulamasını nasıl başlattığını söyler, `retry login.flow (fresh stop), attempt 1 of 3: line 4, step 3: ...` gibi; ilk yeniden denemede de çalıştırma, bir yeniden denemenin neyi sıfırladığını bir kez söyler:

| bir denemenin bıraktığı                                                         | sonraki denemeden önce                                                                                                                      |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| başarısız denemenin teardown'u                                                  | çalışır                                                                                                                                     |
| adımlarının değiştirdiği sahte yanıt kuralları, cihaz ayarları ve eklenen medya | geri konur                                                                                                                                  |
| projenin `cleanup` komutu                                                       | denemenin sonucu ve `prepare` adımlarının yazdırdığı değerlerle çalışır                                                                     |
| uygulama                                                                        | dosyanın `fresh` satırının dediği gibi: verisiyle çalışır kalır (`keep`, varsayılan), durdurulur (`stop`) ya da verisi silinir (`clear`)    |
| setup                                                                           | yeniden çalışır; içindeki bir `prepare` komutu, `APPDYNO_ATTEMPT` denemenin numarasıyken çalışır ve yeni değerleri eskilerinin yerine geçer |
| dosya                                                                           | ilk adımından çalışır                                                                                                                       |
| cihaz, başka uygulamalar ve bir sunucunun verisi                                | dokunulmaz; bir `prepare` komutunun yaptığı dışında                                                                                         |
| kanıt                                                                           | her deneme kendininkini tutar, sonrakiler `attempt-<n>/` altında                                                                            |

## Dışa aktarma

`run_flow export` Maestro YAML'ı yazar ya da karşılığı olmayan her adımı adıyla söyleyerek reddeder (bir `alert`, bir `visual`, bir `setting`, bir `drag`, bir `push`, bir `web_click`, bir `clipboard`, bir `audit`, bir `prepare`, bir `mock`, bir `network` ya da bir `request`, karşılığı olmayan bir seçenek (`launch language=` ya da `stop background` gibi), bir sayım, tek platform için bir adım, `replace`,
koordinatlar, id'si ya da metni olmayan bir rol); bir `screenshot`, `takeScreenshot` olur. Bir metnin yanındaki rol dışarıda bırakılır, çünkü o biçimde rol yoktur ve YAML
bunu bir yorumda söyler. Oradaki bir metin bütün bir etiketle eşleşir, bizimki ise bir etiketin bir parçasını da kabul eder. İçe
aktarma yoktur.

Araç YAML ile yanıt verir; `to` (komut satırında `--to`) onu ayrıca bir `.yaml` dosyasına yazar, sunucunun çalıştığı klasörün, durum klasörünün ya da `--allow-write`'ın adlandırdığı bir klasörün içine, çünkü bir istemcinin bir dosya yazmanın başka yolu olmayabilir. Başka bir yerdeki bir yol ya da bir bağlantının onların dışına çıkardığı bir yol reddedilir; `overwrite` verilmedikçe var olan bir dosya da reddedilir.

## Ölçülen ve kapıyla denetlenen bir yolculuk

`appdyno test flows/login.flow --measure [--iterations 5]` ya da `iterations` ile `run_flow` `run` (kendi adınız için `scenario` ile), bir flow'u bir performans senaryosu olarak çalıştırır: ısınma olarak dışarıda bırakılan ilk çalıştırma, sonra her adım için bir süreyle ve cihazın bir anda okuduklarıyla her yineleme. Hepsi, adını dosyanın deposundaki yolundan alan bir senaryonun, `journey-flows-login`'in, saklanan tek bir çalıştırmasıdır; böylece iki klasördeki iki `smoke.flow` iki ayrı senaryo olur. Kapı her zamankidir:

```sh
appdyno test flows/login.flow --measure --device <id>       # üç kez, her biri 3 ile çıkar: henüz baseline yok
appdyno perf baseline --app A --scenario journey-flows-login --last 3
appdyno test flows/login.flow --measure --device <id>       # 1 ile çıkar, yavaşlayan adımı adıyla söyler
appdyno perf why --app A --scenario journey-flows-login           # aynısı, nedeniyle
```

`appdyno test --measure` da kapıya göre çıkar. Ölçülen her dosyanın çalıştırması saklanırken, `perf compare`'in yargıladığı gibi baseline'ına ve bütçelerine karşı yargılanır. Kapının daha yavaş dediği bir dosya çalıştırmayı başarısız kılar, 1 ile çıkar. Hiçbir şey başarısız olmadığında ve kapı bir dosyaya karar veremediğinde (`noisy`, `few-samples`, baseline'dan beri değişen adımlar, henüz baseline ya da bütçe olmaması) çalıştırma 3 ile çıkar; `--inconclusive fail` ya da `pass` bunu 1 ya da 0 yapar. Host kapısının ölçülmesini engellediği bir dosya, meşgul bir Mac'in `--wait` süresini aşması gibi, çalışmamıştır: satırı `INCONCLUSIVE login.flow: host busy, ...: nothing was measured; the file was not run` diye okunur; hiçbir şey çalışmadığı için `--inconclusive pass` ile de 3, `fail` ile 1 ile çıkar. `verdict.txt`, sayfa ve pull request metni, kapının geçirmediği her ölçülen dosyaya nedeniyle ve yeniden ölçmenin ne yaptığıyla bir satır verir; ancak yeniden ölçüldüğünde geçen bir dosyaya da, `PASS emulator-5554 login.flow: journey-flows-login; measured again once in 52 s: pass, on 2 goes pooled` gibi. JUnit, geçmeyenlere kendi vakalarını verir: bkz. [Bir çalıştırmanın raporu](#bir-çalıştırmanın-raporu).

**Yeniden ölçmek.** Kapı bir dosyaya daha çok örneğin çözdüğü bir nedenle karar veremediğinde, gürültü altında bir değişiklik (`noisy`) ya da çalıştırma tarafında çok az örnek olduğunda, çalıştırma onu yeniden ölçer. Bu Mac ve cihaz ilk denemenin gürültüsünün istediği kadar sakinleşene kadar bekler (yüklü bir Mac, meşgul ya da sıcak bir cihaz), host'u yeniden alır, ısınmayı ve yinelemeleri bir kez daha çalıştırır, o çalıştırmayı da saklar ve denemeleri birleştirerek yargılar; `perf compare --last 2` gibi birleştirir, ama yük altında ölçülmüş bir sayıyı, başka bir deneme onu sakin ölçtüyse dışarıda bırakır. Varsayılan bir kezdir; `--remeasure N` en çok 3, `--remeasure 0` hiç; ilki yargılandıktan sonra, host için bir beklemenin sürdüğünden, MCP üzerinden bir dakika, komut satırında 5 dakika ya da `--wait` ne verirse, en az bir ve en çok 10 dakikadan, daha geç hiçbir deneme başlamaz. Bir gerileme hiçbir zaman yeniden ölçülmez; hiçbir örneğin karar verdirmediği de: `refused`, `steps-changed`, çalıştırması eksik bir baseline, hiç baseline olmaması. Yanıt ve `run.json` içindeki case'in `measured` alanı kaç denemenin yargılandığını, `goes`, ve yeniden ölçmenin ne yaptığını, `remeasured`, söyler: `measured again once in 52 s: pass, on 2 goes pooled` gibi; ya da neden yapılmadığını. `run_flow` `run` da `remeasure` alır. Bir adımda başarısız olan bir deneme onu bitirir ve dosyanın hatası olur. `perf compare` ve `perf why`, `--last` verilmedikçe yalnızca en yeni denemeyi okur.

Bir adımın türü satırından gelir, `journey.04_tap_id_load.ms`; bir `${NAME}` yazıldığı gibi kalır, böylece bir değer türü değiştirmez, araya eklenen bir adım da kendisinden sonrakileri yeniden numaralar. `tap id=pay as=checkout.submit` gibi `as=` ile adlandırılan bir adım, nereye taşınırsa taşınsın adıyla saklanır, `journey.checkout.submit.ms`: önüne eklenen bir adım onun geçmişini bozmaz. Bir ad, noktalarla birleşen küçük harfli sözcüklerdir ve ilki bir harfle başlar. Bir flow'un iki adımı, çalıştırdığı dosyalar, setup'ı ve teardown'ı da sayılarak, aynı adı taşıyamaz; her platformdan birer adım (`only ios`, `only android`) bunun dışındadır. Bir `run` satırı ad almaz, çünkü getirdiği dosya kendi adımlarını adlandırır. Mac uygulamasında bir kişi bir adımı Flow'lar panelinde tıklayarak adlandırır; panel `as=`'i o adımın satırına yazar: bkz. [Bir flow kaydetmek](../reference/mirror.tr.md#bir-flow-kaydetmek). Kaydın `steps` alanı her adımın adını verir. Kapı bir çalıştırmanın adımlarını baseline'ınkilerle karşılaştırır: kapıdan geçirdiğiniz adımları adlandırın, [Kapı](../reference/perf.tr.md#kapı) bölümünün söylediği gibi. Android'de bir adımın kareleri (p95, en kötü) ve belleği vardır, bir iPhone'da ise yalnızca süresi, çünkü belleğini okumak saniyeler süren bir kayıttır. Yanıt bunu söyler. İkisi de bir telefonda, bilinen bir maliyete karşı kanıtlandı; bir iOS simulator'ı da, burada ve bir GitHub runner'ında, bir tane çalıştırdı; bir emulator henüz çalıştırmadı. Her yinelemenin aynı biçimde başlaması için bir flow'a `stop` ve `launch` ile başlayın. Başarısız olan bir yineleme çalıştırmayı bitirir: ondan önce geçenler saklanır ve dosyanın case'i başarısız olur. [Dashboard](../reference/perf.tr.md#dashboard) üzerinde bir yolculuk, adımlara bölünmüş tek bir çubuktur ve her adımın sayılarını içeren bir tablosu vardır.

Koddan, [kütüphanenin](../reference/library.tr.md) `replay(file, { onStep })` çağrısı, setup'ın ya da teardown'un değil, flow'un kendi her adımının işleminin etrafında `onStep`'i çağırır ve bekler:
hedefi ekrana geldiğinde `before`, ekran durulduğunda süresiyle `after`.
