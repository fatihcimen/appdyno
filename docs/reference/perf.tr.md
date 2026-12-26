# Performans başvurusu: her ölçüm neyi okur, kapı nasıl karar verir

[English](perf.md)

Bir ölçüme buradan bakın: neyi, hangi cihazda okur ve sayısı ne anlama gelir.

Uygulamanızı ilk kez ölçecekseniz [Performansı ölçmek](../guides/performance.tr.md) sayfasını okuyun.

Her çalıştırma, geldiği ham çıktıyla birlikte Mac'inizde, `~/Library/Caches/appdyno/measurements` içinde ya da `--measurements` neresini söylerse orada saklanır. Linux'ta yeri `~/.local/state/appdyno/measurements`'tır. Makineden hiçbir şey çıkmaz.

## Ne nerede çalışır

| ölçüm                      | Android emulator'ı    | Android telefon       | iOS simulator'ı      | iPhone                            |
| -------------------------- | --------------------- | --------------------- | -------------------- | --------------------------------- |
| Açılış                     | çalışıyor             | çalışıyor             | çalışıyor            | çalışıyor                         |
| Derleme durumu             | çalışıyor             | çalışıyor             | uygulanmaz           | uygulanmaz                        |
| Baseline Profile           | çalışıyor             | ölçülmedi             | uygulanmaz           | uygulanmaz                        |
| Açılış neden yavaştı       | çalışıyor             | çalışıyor             | çalışıyor            | çalışıyor, geliştirme için imzalı |
| Kareler, takılmalar        | çalışıyor             | çalışıyor             | çalışıyor, probe ile | çalışıyor                         |
| Bir yüzeyin kareleri       | çalışıyor             | çalışıyor             | hayır                | hayır                             |
| Donmuş kareler             | çalışıyor             | çalışıyor             | çalışıyor            | çalışıyor                         |
| Ana thread duraklamaları   | çalışıyor             | çalışıyor             | çalışıyor            | çalışıyor                         |
| Bellek                     | çalışıyor             | çalışıyor             | çalışıyor            | çalışıyor                         |
| Sızıntılar                 | sayı yok              | sayı yok              | çalışıyor            | çalışıyor, geliştirme için imzalı |
| CPU                        | çalışıyor             | çalışıyor             | çalışıyor            | çalışıyor                         |
| Ağ baytları                | çalışıyor             | çalışıyor             | çalışıyor            | çalışıyor                         |
| Enerji                     | modellenmiş           | modellenmiş           | bu Mac'in enerjisi   | bir puan, joule yok               |
| Bir uygulama neden başladı | Android 15 ve sonrası | Android 15 ve sonrası | hayır                | hayır                             |
| Pil sinyalleri             | çalışıyor             | çalışıyor             | hayır                | hayır                             |
| Crash'ler, ANR'ler         | çalışıyor             | çalışıyor             | yalnızca crash'ler   | yalnızca crash'ler                |
| Diğer trace'ler            | çalışıyor             | çalışıyor             | çalışıyor            | çalışıyor                         |
| Uygulama boyutu            | çalışıyor             | çalışıyor             | çalışıyor            | hayır                             |
| Build türü                 | çalışıyor             | çalışıyor             | çalışıyor            | bilinmiyor                        |

Bir cihazda olmayan ölçüm, nedeniyle birlikte `UNSUPPORTED` yanıtlar, asla sıfır demez. Her hücrenin bilinen bir maliyete karşı ne okuduğu [Her cihazda denenenler](perf-details.tr.md#ne-nerede-çalışır) bölümündedir.

Emulator'ın ve simulator'ın sayıları Mac'inize görelidir. Onları yalnızca aynı tür cihazla karşılaştırın. Gerçek kare hızı, donmuş kareler, takılmalar ve enerji için telefon gerekir.

## Her sayı nasıl okunur

| ölçüm                    | Android                                                        | iOS simulator'ı                          | iPhone                                     |
| ------------------------ | -------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------ |
| açılış                   | sistemin kendi raporu, `am start -W`                           | ilk ekran okunabilene kadar              | ilk ekran okunabilene kadar                |
| kareler                  | `dumpsys gfxinfo` ve Perfetto'nun kare zaman çizelgesi         | [kare probe'u](#simulatorın-kare-probeu) | bir Animation Hitches kaydı                |
| donmuş kareler           | 700 ms ya da daha uzun süren kareler                           | aynısı, probe ile                        | 700 ms ya da daha uzun takılma ve donmalar |
| ana thread duraklamaları | en uzun kare ya da logdaki "Skipped frames" satırı             | probe                                    | kayıttaki donmalar                         |
| bellek                   | `dumpsys meminfo`: toplam PSS, heap'ler, grafik                | `footprint`                              | Activity Monitor ile footprint             |
| CPU                      | `/proc`, 2 s boyunca, tek çekirdeğin payı olarak               | `ps`, bir pencere boyunca                | Activity Monitor                           |
| en meşgul fonksiyonlar   | simpleperf                                                     | Time Profiler                            | Time Profiler                              |
| sızıntılar               | sayı yok. Ekranlardan çok `Activities` görünmesi bir işarettir | `leaks`                                  | Leaks şablonu                              |
| ağ baytları              | `dumpsys netstats`                                             | `nettop`                                 | Power Profiler enstrümanı                  |
| enerji                   | batterystats ya da CPU süresi ve baytlardan bir model          | uygulama için bu Mac'in enerjisi         | alt sisteme göre bir puan, joule yok       |

- **Açılış.** Cold launch uygulamayı önce durdurur, warm launch ana ekrana gidip döner. Bir ısınma dışarıda bırakılır, sayı kalanların medyanıdır. `trace: true` bir açılışın neden yavaş olduğunu evreleriyle söyler.
- **Kaydırma.** `measure_performance scroll` bir tur okur, `scenario` verilirse 5. Listeyi `selector` ile ya da `x` ve `y` ile gösterin. Takılan kareler %10'u geçerse CPU profiler altında bir kez daha kaydırır ve en meşgul fonksiyonu söyler.
- **Kaydırırken bellek**, ikinci turun sonundan sonuncununkine %30'dan çok artarsa büyüme sayılır.
- **Bir oyun ya da Flutter uygulaması** kendi yüzeyine çizer, `gfxinfo` bunu saymaz. `also: surface` ile `measure_performance snapshot` o yüzeyi okur, `scroll` ise bunu kendiliğinden yapar.
- **iPhone'da** sızıntılar ve yavaş açılışın nedenleri, geliştirme için imzalı bir uygulama ister. Aynı anda tek kayıt çalışır: ikincisi `DEVICE_CLAIMED` alır.

### Simulator'ın kare probe'u

Simulator'ın kendi kare kaynağı yoktur. Bu yüzden `measure_performance scroll` ve `frames`, uygulamaya karelerini zamanlayan küçük bir kütüphane koyar. Uygulama bir kez yeniden başlar, yeniden derlenmez.

Bu başlangıçtan sonra uygulama ilk ekranındadır. Listeniz başka bir ekrandaysa çağrı bir şey ölçmez ve `CHECK_FAILED` ile reddedilir: ekranı yeniden açın ve bir kez daha çağırın. `probe: false` probe'u dışarıda tutar.

Ana thread'in ne kadar düzenli çalıştığını, Mac'inizin hızında ölçer. Bir duraklamayı ve iki build arasındaki değişikliği bulur. Bir telefonun kare hızını tahmin etmez.

## Kapı

Kapı, bir çalıştırmayı sakladığınız bir baseline ile karşılaştırır ve uygulamanın yavaşlayıp yavaşlamadığını söyler.

| komut                                                                | ne yapar                                                                                 |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `appdyno measure-performance launch --app A --mode cold --repeats 6` | bir çalıştırmayı ölçer ve saklar                                                         |
| `appdyno perf baseline --app A [--last 3]`                           | en yeni çalıştırmaları baseline'a ekler. 3 çalıştırma ve 5 örnek olana kadar 1 ile çıkar |
| `appdyno perf compare --app A [--format text\|json\|junit]`          | en yeni çalıştırmayı değerlendirir                                                       |
| `appdyno perf budget --app A`                                        | yalnızca kendi sınırlarınızı denetler                                                    |
| `appdyno perf why --app A`                                           | değerlendirir ve bir gerilemenin nedenini arar                                           |

`--scenario S` ve `--device-class C` tek bir senaryoda ya da tek bir cihaz türünde kalır. Ajan aynısını `compare_performance` ile yapar; `action`'ı `baseline`, `compare`, `budget` ya da `why` olur.

### Ne yanıtlar

| ilk satır      | çıkış | anlamı                             |
| -------------- | ----- | ---------------------------------- |
| `PASS`         | 0     | gerileme yok                       |
| `REGRESSION`   | 1     | yavaşlamış ya da bir bütçeyi aşmış |
| `INCONCLUSIVE` | 3     | karar veremedi; ikisi de değildir  |

Bir yerdeki gerileme, başka yerde karar verilemeyene üstün gelir. `--inconclusive fail` 3'ü 1, `--inconclusive pass` 0 yapar.

Neden karar veremediği ve ne yapılacağı:

| neden           | ne yapmalı                                                                                                     |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| `few-samples`   | daha çok ölçün: 3 baseline çalıştırması ve her yanda 5 örnek ister                                             |
| `noisy`         | sakin bir Mac'te, cihaz serinken ve hiçbir pencere onu yansıtmazken yeniden ölçün                              |
| `refused`       | iki yan karşılaştırılamaz: başka build türü, başka derleme durumu ya da artık olmayan adlı bir adım            |
| `steps-changed` | flow'un adsız adımları yer değiştirdi. `as=` ile ad verin ya da `perf baseline --replace` ile yeniden başlayın |

Baseline'ı da bütçesi de olmayan bir senaryoda da karar verilemez. Baseline'da olmayan tek bir sayı `new` olur ve geçer.

### Nasıl karar verir

1. %15'ten ya da 10 ms'den az değişen bir süre `ok` olur. Baseline'ın kendi çalıştırmaları bundan çok oynuyorsa sınır, medyanlarının 4 standart sapmasıdır. İki sınırın arasında kalan daha yavaş bir çalıştırmayı aşağıdaki test de bulursa sonuç `noisy` olur.
2. Bunun ötesinde iki yanda da yeterince örnek gerekir, yoksa `few-samples` olur.
3. Bir sıra testi bütün örnekleri karşılaştırır. p 0,01'in altındaysa değişiklik gerçektir: `improvement` ya da `regression`.
4. 0,01 ile 0,05 arasında daha yavaş bir çalıştırma `noisy` olur: büyük olasılıkla yavaşlamıştır ama yeterince kesin değildir. Üstünde `ok` olur.
5. Yük altında, sıcak bir cihazda ya da bir pencere onu yansıtırken ölçülen daha yavaş bir çalıştırma, test ne kadar emin olursa olsun `noisy` olur.

`scenario` ile `measure_performance` ve `appdyno test --measure`, daha çok örnek kararı değiştirecekse kendiliğinden bir kez daha ölçer. `remeasure` bunu kaç kez yapacağını belirler, en çok 3; 0 kapatır.

### Yük neyi dışarıda tutar

Meşgul bir Mac'te, çekirdek başına 0,8'in üstünde yükte ölçülen bir sayı baseline'a eklenmez ve yanıt bunu söyler. Sıcak ya da meşgul bir cihaz ve bir pencerenin yansıttığı cihaz için de böyledir. Hub'ın penceresi bir çalıştırma ölçülürken görüntüsünü kendiliğinden durdurur.

CI runner'ının Mac'i sanal bir makinedir ve yükü bir şey söylemez. Orada sayı `host-load-unread` diye işaretlenir ve saklanır.

### Sürüm için bir kapı

Küçük bir değişiklik, örneği ne kadar az olursa olsun geçer. Bir sürüm için daha fazlasını isteyin: `--min-samples 5`, her yanda 5'ten az örneği olan ya da yük altında ölçülmüş bir geçişi kabul etmez.

### Bütçeler

Bütçe, `.appdyno/perf/budgets.json` içindeki kendi sınırınızdır:

```json
[{ "kind": "launch.ttid_ms", "max": 2000 }]
```

`app`, `scenario`, `deviceClass` ve `min` isteğe bağlıdır. `appdyno perf budget --app A --kind launch.ttid_ms --max 200` bir tane yazar; ajan bunu `compare_performance` `budget` ile yapar.

### Neyi nerede saklar

| ne            | nerede                                                      | commit edilir mi |
| ------------- | ----------------------------------------------------------- | ---------------- |
| çalıştırmalar | ölçümler klasöründeki `runs/`                               | hayır            |
| baseline'lar  | `.appdyno/perf/baselines/` ya da `APPDYNO_PERF_DIR` altında | evet             |
| bütçeler      | `.appdyno/perf/budgets.json`                                | evet             |

## Neden kötüleşti

`appdyno perf why` kapının kendisidir; bir gerilemede nedeni bulmak için cihazda yeniden ölçer. Neyin, ne kadar kötüleştiğini, bunun ne kadar kesin olduğunu ve en olası nedeni kanıtıyla söyler.

| komut                                           | ne yapar                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| `appdyno perf reference --app A`                | baseline'ın build'inde, sonra karşılaştırmak için bir profil saklar |
| `appdyno perf why --app A`                      | kapı ve bir gerilemenin nedeni                                      |
| `appdyno perf comment --app A --out comment.md` | yanıtları Markdown olarak yazar, cihaz istemez                      |

Neye baktığı, değişen sayıya bağlıdır:

| sayı                                  | neyi söyleyebilir                                 |
| ------------------------------------- | ------------------------------------------------- |
| bir açılış                            | uzayan evreyi                                     |
| bir yolculuğun adımı                  | artan fonksiyonu ve ana thread'in ne yaptığını    |
| kareler, donmuş kareler, duraklamalar | aynısını                                          |
| CPU                                   | artan fonksiyonu                                  |
| bellek, ağ, enerji ve ötekiler        | neden yok: buradaki hiçbir ölçüm onları açıklamaz |

- Referansı kodu değiştirmeden önce saklayın. O olmadan yalnızca bir karenin ya da donmanın kendi nedeni okunabilir, çünkü eski build artık kurulu değildir.
- Bir neden, yalnızca değişikliğin %40'ını ya da fazlasını açıklıyorsa söylenir. Yoksa yanıt neden bulunamadığını söyler.
- Bir uyku, zamanlayıcı ya da ağı beklemek CPU kullanmaz, bu yüzden Android'de ve simulator'da adı geçmez.
- Telefonda `--dsym`, bir iPhone uygulamasının fonksiyonlarını adlandırır; o olmadan adres olarak görünürler.
- Bir değer isteyen flow onu ortam değişkeninden alır, saklanmayan `--param`'dan değil.

`action: functions` ile ve iki `measure_performance cpu` çalıştırmasının id'leriyle `compare_performance`, aralarında hangi fonksiyonların değiştiğini listeler. `appdyno perf functions --from pm-a --to pm-b` de aynısını yapar.

## Yavaş bir kare neden yavaştı

Android'de `measure_performance frames`, geç kalan karelerde ana thread'in ne yaptığını söyler: bir kilidi, bir binder çağrısını ya da çöp toplayıcıyı mı bekledi, çalıştı mı, CPU mu bekledi. Bir nedeni ancak kare başına 10 ms'den ve sürenin %40'ından itibaren adlandırır. Yoksa karelere açıklanamadı der.

iPhone'da `what: hangs` ile `measure_performance frames`, her donmada ana thread'in meşgul mü yoksa bloke mi olduğunu ve hangi fonksiyonda olduğunu söyler.

Android'de bir dokunuşta takılan ana thread hiç yavaş kare göstermeyebilir. appdyno o zaman süreyi logdaki "Skipped frames" satırından alır. One UI'lı bir Samsung böyle bir satır yazmaz, bu yüzden orada böyle bir duraklama görülmez.

## Bir uygulama neden başladı

Android 15 ve sonrasında `also: startInfo` ile `measure_performance snapshot`, en yeni başlangıcın nedenini, türünü ve zamanının nereye gittiğini verir.

## Bir Baseline Profile

`baselineProfile: true` ile `measure_performance launch`, uygulamanın Baseline Profile'ının APK'da olup olmadığını, Android'in onu uygulayıp uygulamadığını ve cold launch'ın onunla ne kadar hızlandığını söyler. Profille ve profilsiz sırayla ölçer, her birinden 3 tur.

Debug edilebilir olmayan bir build ve uygulamanın ProfileInstaller'ını ya da bir `.dm` dosyasını ister. Henüz hiçbir telefonun kazancı ölçülmedi: denenen tek telefonda ProfileInstaller reddetti.

## Bir yolculuk

`appdyno test <flow> --measure` ya da `iterations` ile `run_flow` `run`, bir flow'un her adımını ölçer. İlk çalıştırma dışarıda bırakılır, 5 tanesi `journey-` ve flow'un yolundan oluşan senaryoda saklanır.

| tür                                                    | ne                                                    |
| ------------------------------------------------------ | ----------------------------------------------------- |
| `journey.total_ms`                                     | tek çalıştırmanın adımlarının toplamı                 |
| `journey.<n>_<line>.ms`                                | işlemden ekran durulana kadar                         |
| `journey.<n>_<line>.frames_p95_ms`, `.frames_worst_ms` | bir şey çizdiyse adımın kareleri                      |
| `journey.<n>_<line>.memory_kb`                         | ekran durulduktan sonraki bellek                      |
| `journey.unsettled`                                    | kaç adımın hiç durulmadığı. Süre sınırında sayılırlar |

`as=checkout.submit` ile adlandırılan bir adım, flow'da nereye taşınırsa taşınsın `journey.checkout.submit.<what>` olarak saklanır. Bkz. [Ölçülen ve kapıyla denetlenen bir yolculuk](flow-runs.tr.md#ölçülen-ve-kapıyla-denetlenen-bir-yolculuk).

## Başka bir runner'ın testleri

`appdyno measure -- <command>`, kendi testleriniz uygulamanızı kullanırken onu izler; cihazda appdyno'dan hiçbir şey olmaz. Nasıl çalıştırılacağı [Elinizdeki testleri ölçmek](../guides/measure-your-tests.tr.md) sayfasındadır.

| sayı                 | Android                                               | iOS simulator'ı                          |
| -------------------- | ----------------------------------------------------- | ---------------------------------------- |
| kareler              | uygulamanın çizdiği her kare, Android 12'den itibaren | ekranın her değişimi, kim çizerse çizsin |
| donmuş kareler       | evet                                                  | görülmez                                 |
| girdi, `response_ms` | uygulamaya verilen her girdi                          | görülmez                                 |
| CPU                  | her saniye                                            | her saniye                               |
| bellek               | 5 s'de bir: anonim bellek ve swap, PSS değil          | 5 s'de bir: footprint                    |
| log ve işaretler     | `logcat`, uygulamanın her süreci                      | simulator'ın logu, sonda okunur          |
| crash'ler            | evet                                                  | evet                                     |

iPhone reddedilir, çünkü üzerinde hiçbir şey yokken bunların hiçbiri Mac'ten okunamaz.

`--scenario` ile her span, varsa `wrap.<span>.active_ms`, `.response_p50_ms`, `.response_p95_ms`, `.frames_p95_ms`, `.frozen` ve `.memory_kb` saklar.

## Tek bir zaman çizelgesi

Bir yolculuğun videosu, dokunuşları, adımları, kareleri, istekleri, logu ve belleği tek bir HTML dosyasında, tek bir saatte. Yavaş bir kareye tıklayın, video oraya gitsin.

```sh
appdyno timeline --app com.example.app --flow journey.flow
appdyno timeline --app com.example.app --seconds 30
```

Birincisi bir flow'u, ikincisi kendi ellerinizi izler. En çok 180 s sürer. Ajan `record_session` `timeline` `start` ve `stop` çağırır.

| satır        | Android                                 | iOS simulator'ı                       | iPhone                        |
| ------------ | --------------------------------------- | ------------------------------------- | ----------------------------- |
| Video        | 40 ms içinde                            | 150 ms içinde                         | 620 ms içinde                 |
| Kareler      | her kare                                | uygulamayı yeniden başlatan probe ile | yalnızca takılma ve donmaları |
| Duraklamalar | logdan, ama One UI'da değil             | uzun bir kare gösterir                | bir donma gösterir            |
| Dokunuşlar   | kimden gelirse gelsin uygulamaya ulaşan | hayır                                 | hayır                         |
| İstekler     | bir proxy yakalamasıyla                 | probe ya da proxy ile                 | bir proxy ile                 |
| Log          | evet                                    | evet                                  | hayır                         |
| Bellek       | 5 s'de bir                              | evet                                  | kendi enstrümanlarıyla        |

Dosyayı göndermeden önce bakın. Videonun üstü boyanmaz ve log satırındaki bir ad ya da adres kalır. Listelenen gizli değerler ve kimlik bilgileri gizlenir, yazılan metin konmaz ve `--full-urls` vermedikçe isteklerin sorgusu gösterilmez.

### Uçuş kaydedicisi

```sh
appdyno flight --app com.example.app --seconds 30
```

Uygulamanın son 30 s'sini, isterseniz 20 ile 120 arasını tutar; uygulama çöktüğünde ya da 700 ms veya daha uzun durakladığında bunları zaman çizelgesi olarak kaydeder. Ctrl-C'ye kadar çalışır. Ajan `record_session` `flight` kullanır.

Siz açana kadar kapalıdır ve cihaza bir maliyeti vardır: bir telefonda CPU yaklaşık 9,5 puan yükseldi. O sırada alınan bir ölçüm `mirrored` diye işaretlenir. Bir çalıştırmada en çok 20 sayfa kaydedilir.

## Dashboard

| komut                                                   | ne yapar                                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------- |
| `appdyno perf survey --app A [--device S]`              | o cihazdaki bütün ölçümleri sırayla çalıştırır, sonra sayfayı yazar |
| `appdyno perf dashboard [--app A] [--out dir] [--open]` | sayfayı saklananlardan, cihaz olmadan yazar                         |

Sayfada dikkat isteyenler, cihaza göre her ölçüm, baseline'ın bandıyla eğilimler ve `perf why` bulduysa bir gerilemenin nedeni vardır. Script'i olmayan tek bir dosyadır, ölçümler klasöründeki `dashboard/index.html`'dir ve her çalıştırmadan sonra yeniden yazılır.

## Saklanan trace'ler

Trace'ler ve heap dump'ları 10 GB'a kadar saklanır. Sınırı `--trace-limit-gb` ya da `APPDYNO_TRACE_LIMIT_GB` değiştirir, `appdyno perf prune --dry-run` nelerin silineceğini listeler.

Önce en eskiler gider. Bir baseline'ın dayandığı, bir senaryonun en yeni 30 çalıştırması ve bir günden yeni olan her şey kalır.

## Saklanan bir trace'e sormak

`compare_performance query`, yeni bir kayıt olmadan saklanan bir trace'ten yanıt verir: sabitlenmiş trace processor üzerinden bir `.pftrace` üzerinde salt okunur SQL (isteğe bağlı
`INCLUDE PERFETTO MODULE` satırları, sonra tek bir `SELECT` ya da `WITH`) ve bir Instruments `.trace`'inde en üst satırlarına özetlenmiş bir tablo (`table`; verilmezse
tablolar listelenir). Satırlar sınırlıdır, hücreler 200 karakterde kesilir ve yalnızca traces ya da measurements klasörlerinin altındaki dosyalar okunur.

Xcode 27 ile iki tablo, trace aracının dışa aktarılan satırlardan daha kısa yanıt veren kendi okuyucularıyla okunur:
`time-profile` `xctrace show` ile, fonksiyonlar kendi süreleriyle, en ağırı önce, bütün thread'ler bir arada ve bir sistem
kütüphanesinin süresi onu çağıran frame'e verilmiş olarak; `potential-hangs` de `xctrace triage` ile, her takılma başlangıcı,
süresi, ana thread'inin CPU'su ve içinde olduğu uygulamanın en derin frame'iyle, uykuda geçen bir takılma için de
`none sampled: it waited` ile. Fixture'ın ikisi uykuda, ikisi çalışırken geçen dört 500 ms'lik takılmalı trace'inde
`time-profile` 50 satırda 17.014 karakterden 501'e, 10 satırda 3.366'dan 411'e, `potential-hangs` de 551'den 303'e indi.
27'den önceki bir Xcode'da iki okuyucu da yoktur ve her tablo önceden olduğu gibi dışa aktarılır; başka her tablo da öyle.
Tabloların listesi dışa aktarmanınki olarak kalır: o trace'te 348 karakter, `xctrace toc` ise 1.397 verdi.

## Simulator'ın kare probe'u

Bir simulator'da `measure_performance scroll` ve `measure_performance frames` için varsayılan olarak açıktır. `probe: false` bir çağrının onu uygulamaya koymasını önler, yani hiçbir şey yeniden başlatılmaz: zaten probe altında çalışan bir uygulama, örneğin probe tutulurken bu aracın başlattığı bir uygulama, yine onunla ölçülür ve yanıt bunu söyler; probe olmadan çalışan bir uygulama `UNSUPPORTED` ile reddedilir, çünkü bir simulator'ın başka kare kaynağı yoktur. `measure_performance launch` onu istek üzerine alır, böylece saklanan bir açılış, uygulamayı başka ne ölçmüş olursa olsun tek türde kalır. `ios/SimHelper/SimProbe.m`, ilk kullanımda clang ile derlenir (hiçbir ikili dosya gelmez), `SIMCTL_CHILD_DYLD_INSERT_LIBRARIES` üzerinden enjekte edilir. Uygulama, zaten probe altında çalışmıyorsa bir kez yeniden başlar; uygulama yeniden derlenmez. Bir kez girdikten sonra probe, bu aracın uygulamayı her başlatışında, süren bir yakalamanın ağ probe'unun yanında, oturum bitene ya da `set_device restore` çağrılana kadar tutulur; restore, hâlâ süren bir yakalamanın ağ probe'unu tutulu bırakır; başka yerden yapılan bir başlatmada (ana ekran, uygulamayı başlatan bir bağlantı) yoktur ve bir ölçüm bunu söyler. Yeniden başlama onu ilk ekranında bırakır: bu, öğelerinin onda dokuzu aynı olmak üzere ondan önce okunan ekransa, `measure_performance scroll` ve `measure_performance frames` onu aynı çağrıda ölçer; değilse hiçbir şey ölçmez ve `CHECK_FAILED` ile reddeder: ekranı yeniden açın ve bir kez daha çağırın. Uygulamayı olduğu yere geri getirmezler, çünkü oraya giden yol uygulamanın kendisinindir ve onun hiçbir tekrarı kesin değildir: fixture'da bir bağlantıyla açılan bir liste ilk ekranını iki çalıştırmada %0,4 ve %3,1 takılmayla ölçtü; oysa listenin kendisi her karede takılır.

Ana run loop'ta bir `CADisplayLink` çalıştırır ve her kare aralığını, 100 ms'nin üstündeki duraklamaları ve uygulamanın bir dokunuşu en son ne zaman işlemeyi bitirdiğini, durum klasöründeki kendi dosyasına yazar. Oturum bitince bu dosya silinir, uygulamada kalan probe da o zaman durur: ekranı artık izlemez, hiçbir şey yazmaz. Her sonuç ne olduğunu söyler: render server ya da GPU değil, ana thread'in temposu, Mac'in hızında. Tek bir makinede duraklamaları ve gerilemeleri bulur; bir telefonun kare hızını öngörmez, çünkü [Apple simulator'lar için](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices) bir cihazın performansını yeniden üretmediklerini söyler.

Onun üzerinden bir başlangıç (`trace` ile `measure_performance launch`) evrelerini yazar: `load`, süreç başlangıcından kütüphanenin ilk koduna; `main`, UIKit'in uygulama nesnesine kadar, yani statik başlatıcılar ve `UIApplicationMain`'den önce çalışan her şey, aralarında bir SwiftUI uygulamasının `init`'i de; `uikit`, did finish launching'e kadar; `first_frame`. `simctl launch --wait-for-debugger` ile ilk komutundan önce tutulan ikinci bir başlangıç oradan itibaren profillenir ve en meşgul fonksiyonları yanıttadır.

## Ne ölçülür ve nasıl

| ölçüm          | kaynak                                                                                                    | notlar                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| kareler        | `dumpsys gfxinfo <pkg> framestats`, sonra aynı shell'de `reset`                                           | özet (toplam, takılan yüzdesi, p50-p99, donmuş = histogramdan ≥ 700 ms kareler) ve her pencerenin son ~120 karesi: vsync'inden tamamlanmasına kadar iki vsync aralığından uzun süren bir kare yavaştır (akıcı bir kare yaklaşık bir aralık sürer, render hattı). Bazı sürümler `FrameInterval` ve `FrameStartTime`'ı başlıklarına göre yer değiştirmiş yazdırır: aralık, makul bir periyodu olan sütundur. Okunduktan sonra bittiği yazılan bir satır dışarıda bırakılır ve sayılır, çünkü bir emulator bazı karelerin 2^56 ns sonra bittiğini yazar. |
| frame timeline | Perfetto `android.surfaceflinger.frametimeline` (Android 12+), sabitlenmiş trace processor ile çözümlenir | uygulamanın sürecinin her karesi takılma türüyle: app deadline missed, buffer stuffing, compositor (SurfaceFlinger, display HAL, prediction error). Uygulamanın kendi payı (app deadline missed) ayrı bildirilir: bir emulator neredeyse her kareyi emüle edilen ekranının bir prediction error'ıyla işaretler (ölçülen: akıcı bir animasyonun 122 karesinden 122'si), bu uygulamanınki değildir. Perfetto v59.1, sha256'sıyla: uygulamadaki ya da ilk ihtiyaçta indirilen.                                                                           |
| bellek         | `dumpsys meminfo <pkg>`                                                                                   | TOTAL PSS (sistemin uygulamaya yüklediği), Java ve native heap, grafik, private dirty; çoğu zram'e takas edildiğinde, ki heap'ler onu saymaz, bunu söyler; CPU gibi yalnızca ana sürecinki: snapshot, uygulamanın çalışan öteki süreçlerini adlandırır                                                                                                                                                                                                                                                                                                |
| CPU            | bir pencereden önce ve sonra `/proc/<pid>/stat` utime + stime, `getconf CLK_TCK`                          | pencere boyunca tek bir çekirdeğin yüzdesi (varsayılan 2 s, `cpuWindowMs`); yanında her thread'in payı; `measure_performance cpu` fonksiyonları simpleperf ile adlandırır                                                                                                                                                                                                                                                                                                                                                                             |
| açılış         | `am start -W`                                                                                             | soğuk: uygulama önce durdurulur; ılık: ana ekrana gider ve geri gelir. Bir ısınma açılışı dışarıda bırakılır, sonra sistemin o durumda bildirdiği açılışların TotalTime medyanı alınır; sistem bazılarını başka bir durumda ölçtüyse yanıt bunun kaç açılış olduğunu söyler. WaitTime `am`'in kendi maliyetini içerir ve kullanılmaz.                                                                                                                                                                                                                 |
| cihaz durumu   | `/proc/loadavg`, `/proc/pressure/cpu`, `/proc/meminfo`, `dumpsys thermalservice`, `dumpsys battery`       | ölçümlerle birlikte kaydedilir: yüklü bir cihaz, uygulamadan kaynaklanmayan yavaş kareleri açıklar                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## Play'in tanımlarına karşı

Bir çalıştırma, bu oturumun Google Play'in sınırlarına sayılıp sayılmayacağını söyler. Tek telefonda tek çalıştırmadır; Play'in gösterdiği, kullanıcıların 28 günlük payı olan oran değildir.

| sayı                                                    | ne zaman sayılır                                                                         | Play'in tanımı                                                                                |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `frames.slow_percent`                                   | karelerin %50'den fazlası 16 ms'den uzun sürerse                                         | [yavaş kareler](https://developer.android.com/google/play/vitals/render)                      |
| `frames.frozen_percent`                                 | %0,1'den fazlası 700 ms ya da daha uzun sürerse, 1.000 kareden itibaren                  | [donmuş kareler](https://developer.android.com/google/play/vitals/render)                     |
| `launch.worst_cold_ms`, `worst_warm_ms`, `worst_hot_ms` | günün en uzun başlangıcı 5 s, 2 s, 1,5 s'yi aşarsa                                       | [yavaş başlangıç](https://developer.android.com/google/play/vitals/launch-time)               |
| `wakelocks.percent`                                     | bu tempoda 24 saatte 2 saatten uzun wake lock tutulursa                                  | [aşırı wake lock'lar](https://developer.android.com/google/play/vitals/excessive-wakelock)    |
| `wakelocks.longest_ms`                                  | tek bir kilit 1 saatten uzun tutulursa                                                   | [takılı kalan wake lock'lar](https://developer.android.com/google/play/vitals/stuck-wakelock) |
| `wakeups.per_hour`                                      | bu tempoda saatte 10'dan fazla                                                           | [aşırı uyandırmalar](https://developer.android.com/google/play/vitals/wakeup)                 |
| `memory.anon_swap.<state>.<tier>gb_kb`                  | uygulamanın durumu ve cihazın RAM'i için olan sınırı aşarsa                              | [bellek kullanımı](https://developer.android.com/google/play/vitals/memory-usage)             |
| `memory.bitmap.<state>_kb`                              | arka planda 200 MB'ı, önbellekte 400 MB'ı aşarsa                                         | [bitmap belleği](https://developer.android.com/google/play/vitals/bitmap-memory-usage)        |
| `surface.slow_50_percent`, `surface.slow_34_percent`    | bir oyunun karelerinin %25'inden fazlası sonuncudan 50 ya da 34 ms veya daha geç gelirse | [yavaş oturumlar](https://developer.android.com/google/play/vitals/slow-session)              |
| `exits.user_anrs`                                       | bir `Input dispatching timed out` ANR'si                                                 | [ANR'ler](https://developer.android.com/google/play/vitals/anr)                               |

Bazıları ayrıca istenir: `measure_performance snapshot`, wake lock ve uyandırmalar için `also: battery`, duruma göre bellek için `anonMemory`, bir oyunun kareleri için `surface` alır.

## Hız

appdyno'nun kendi çağrıları ne kadar sürer: 5 çalıştırmanın medyanı ve en kötüsü, ms olarak, MCP sunucusu üzerinden.

| çağrı                                                     | iOS simulator'ı | Android emulator'ı | iPhone        | Samsung       | Xiaomi        |
| --------------------------------------------------------- | --------------- | ------------------ | ------------- | ------------- | ------------- |
| `initialize`                                              | 198 / 243       | 176 / 184          | 180 / 183     | 120 / 131     | 178 / 182     |
| `tools/list`                                              | 12 / 23         | 9 / 9              | 9 / 9         | 6 / 6         | 9 / 9         |
| `list_devices`                                            | 185 / 243       | 159 / 163          | 375 / 381     | 118 / 148     | 157 / 159     |
| `read_screen`, bir sunucunun ilki                         | 667 / 730       | 60 / 241           | 844 / 894     | 147 / 181     | 1.815 / 2.733 |
| fixture'ın `launch_app`'i, soğuk                          | 4.241 / 5.662   | 1.079 / 1.106      | 3.423 / 3.733 | 1.548 / 1.615 | 2.444 / 2.492 |
| `read_screen`                                             | 26 / 28         | 20 / 25            | 205 / 217     | 49 / 59       | 79 / 80       |
| `swipe_screen`, yalnızca dokunuş (`read: none`)           | 317 / 322       | 699 / 718          | 961 / 1.078   | 380 / 432     | 647 / 705     |
| `swipe_screen`, durulmuş ekranla                          | 3.218 / 3.350   | 1.319 / 1.406      | 4.055 / 4.074 | 2.344 / 2.350 | 2.488 / 2.839 |
| `selector` ile `read_screen`                              | 19 / 72         | 16 / 102           | 122 / 126     | 123 / 151     | 56 / 63       |
| koordinatla `tap_screen`, yalnızca dokunuş (`read: none`) | 162 / 269       | 287 / 297          | 375 / 382     | 80 / 108      | 323 / 382     |
| koordinatla `tap_screen`, durulmuş ekranla                | 1.026 / 1.069   | 501 / 530          | 1.067 / 1.073 | 711 / 1.517   | 856 / 921     |
| geri                                                      | 463 / 484       | 487 / 503          | 1.208 / 1.215 | 768 / 803     | 572 / 638     |
| seçiciyle `tap_screen`, durulmuş ekranla                  | 1.043 / 1.066   | 680 / 712          | 1.215 / 1.308 | 989 / 1.075   | 883 / 914     |
| seçiciyle bir alana `type_text`                           | 1.513 / 4.805   | 709 / 732          | 2.358 / 2.684 | 930 / 949     | 1.196 / 1.249 |
| ekrandaki bir öğe için `timeoutMs` ile `check_element`    | 462 / 570       | 260 / 352          | 476 / 590     | 160 / 162     | 510 / 521     |
| `take_screenshot`                                         | 136 / 222       | 38 / 43            | 198 / 314     | 166 / 284     | 315 / 325     |
| `read_logs`, 20 satır                                     | 1.147 / 1.871   | 43 / 48            | 171 / 186     | 717 / 747     | 331 / 561     |

Durulmuş ekranı bekleyen bir dokunuş, neyin değiştiğini yanıtlar. `read: none` ile dokunuş gider gitmez yanıtlar ve hiçbir şey kanıtlamaz.

Simulator, emulator, iPhone ve Xiaomi 1.6.0 ile bir M1 Pro'da, Samsung daha eski bir build'le bir M5 Pro'da ölçüldü. Her cihaz, yük ve kendiniz nasıl çalıştıracağınız [Nasıl ölçüldü](perf-details.tr.md#hız) bölümündedir.

## Yansıtma

Bir pencerenin maliyeti, her cihazdaki kare hızı ve gecikmesi [Yansıtma](perf-evidence.tr.md#yansıtma) bölümündedir.
