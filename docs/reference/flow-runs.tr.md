# appdyno test komutu: raporlar, yeniden denemeler, parçalar, lane'ler ve çıkış kodları

[English](flow-runs.md)

`appdyno test` neyi çalıştırır, ardında ne bırakır ve bir çalıştırma işlere ya da cihazlara nasıl bölünür.

Kopyalanacak bir iş için [GitHub Actions'ta mobil regresyon testleri](../guides/flows-ci.tr.md) sayfasını okuyun. Bir flow dosyasının satırları [Flow dosyaları](flow-files.tr.md), bütün bayraklar [Komut satırı](cli.tr.md) sayfasındadır.

## Neyi çalıştırır

```sh
appdyno test flows/ --tag smoke --exclude-tag slow --device emulator-5554 --artifacts out
```

`.flow` dosyaları ve klasörleri her `--device` üzerinde sırayla, birer birer çalışır. Bir hatadan sonra çalıştırma sonraki dosyaya geçer. `--tag`, adı verilen etiketlerden birini taşıyan dosyaları alır, `--exclude-tag` ise bunlardan birini taşıyanları bırakır. Okunamayan bir dosya kalır ve başarısız olur, çünkü nasıl etiketlendiğini kimse bilemez.

`--share`, başka bir sürecin tuttuğu bir cihazı kullanır. Bir ajan aynısını `run_flow` `test` ile, seçili cihazda ya da `devices` ile oturumunun birkaç cihazında yapar.

### Çıkış kodları

| çıkış | ne zaman                                                                                            |
| ----- | --------------------------------------------------------------------------------------------------- |
| 0     | karar PASS; flaky bir dosya geçer                                                                   |
| 1     | karar FAIL ya da hiçbir dosya seçilmedi                                                             |
| 2     | komut başlayamadı: `i/n` olmayan bir `--shard`, okunamayan bir süre dosyası                         |
| 3     | hiçbir şey başarısız olmadı ve performans kapısı `--measure` ile ölçülen bir dosyaya karar veremedi |
| 130   | Ctrl-C; çalıştırma değiştirdiğini geri koyar                                                        |

`--inconclusive fail` ya da `pass` 3'ü 1'e ya da 0'a çevirir. Meşgul bir Mac'in ölçtürmediği bir dosya `pass` altında da 3 kalır, çünkü hiçbir şey çalışmamıştır.

### Karar

Karar, bunlardan biri olduğunda FAIL olur:

- bir dosya başarısız oldu ya da çalışmadı;
- bir teardown ya da projenin `cleanup`'ı başarısız oldu;
- appdyno bir dosyanın değiştirdiğini geri koyamadı;
- `--fail-on-flaky` flaky bir dosyayla karşılaştı;
- kapı ölçülen bir dosyaya yavaşladı dedi.

Açılmayan bir cihaz dosyalarını çalıştırılmamış bırakır: `NOT RUN emulator-5554 login.flow`, neyin açılmasını engellediğiyle. Çalıştırma sonraki cihaza geçer.

## GitHub Actions'ta

`GITHUB_ACTIONS` değeri `true` olduğunda `appdyno test`, başarısız olan her adım için flow dosyasındaki satırında bir `::error`, bir `audit` adımının saydığı her erişilebilirlik bulgusu için de bir `::warning` yazdırır. GitHub bunları çalıştırmanın sayfasında, dosyası bir pull request'in değişiklikleri arasındaysa orada da annotation olarak gösterir.

İlk 50 tanesi yazdırılır, önce başarısız adımlar; bir `::notice` kaçının yazdırılmadığını söyler. `--no-annotations` ya da `APPDYNO_NO_ANNOTATIONS=1` hiçbirini yazdırmaz. Lane'lerdeki bir çalıştırma onları bir kez yazdırır, `test merge` hiç yazdırmaz.

### Code scanning

`--sarif file` çalıştırmayı, GitHub'ın code scanning özelliğinin okuduğu bir SARIF 2.1.0 günlüğü olarak yazar. Onu, güvenlik olaylarını yazabilen bir işte GitHub'ın kendi action'ıyla yükleyin:

```yaml
jobs:
  flows:
    permissions:
      contents: read
      security-events: write
    steps:
      # checkout, cihaz ve uygulama
      - run: npx -y appdyno test flows/ --device emulator-5554 --artifacts report --sarif appdyno.sarif
      - uses: github/codeql-action/upload-sarif@915412ff23e8b7659517e607487dbeae018f2934 # v4.39.5
        if: ${{ !cancelled() }}
        with:
          sarif_file: appdyno.sarif
          category: appdyno-android
```

Günlük, başarısız olan her adım ve her erişilebilirlik bulgusu için bir sonuç tutar; bulgu bir kez, onu bulan ilk `audit` adımında yer alır.

| düzey     | bulgu                                     |
| --------- | ----------------------------------------- |
| `error`   | bir adımın kapısı onu saydı               |
| `warning` | başarısız oldu ve hiçbir kapı onu saymadı |
| `note`    | kararı bir kişi verecek                   |

Bir dosyanın hiçbir adımı olmadan başarısız olan şey günlükte yoktur: açılmayan bir cihaz, başarısız bir teardown ya da cleanup, yavaşlayan bir ölçüm. O, kararda ve JUnit'tedir. Günlük bir uygunluk sonucu değildir.

Kullanmadan önce bilin:

- Her işe kendi `category` değerini verin, çünkü aynı değerle yapılan sonraki bir yükleme öncekinin yerini alır. Parçalara bölünmüş bir çalıştırmada her parçanınkini değil, `test merge --sarif` günlüğünü yükleyin.
- `test merge` komutunu checkout'un, parçaların çalıştığı klasöründe çalıştırın, çünkü dosyalar deponun kökünden adlandırılır.
- Bir uyarı, adımı başka bir satıra taşındığında da aynı uyarı kalır. GitHub'ın action'ı günlükteki parmak izinin kendi üreteceği olmadığını söyler; olması gereken budur.
- Code scanning bir baseline'ın tuttuğunu ya da muaf saydığını okumaz: öyle bir bulgu orada da bir uyarıdır.
- Bir uyarı bir pull request'in değişikliklerinde yalnızca satırı, yani `audit` adımınınki, onların arasındaysa görünür.
- Code scanning'in depo için açık olması gerekir. Özel bir depoda bu, ücretli bir GitHub ürünüdür.

## Bir çalıştırma ne bırakır

`--artifacts` içinde, verilmezse `appdyno-artifacts`:

| dosya              | tuttuğu                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| `verdict.txt`      | ilk satırında karar ve sayılar, sonra bakılacak her dosya, hatası ve onu tek başına çalıştıran komutla |
| `index.html`       | bütün çalıştırma tek sayfada: her cihaza karşı her dosya ve resmiyle her hata                          |
| `run.json`         | öteki dosyaların yazıldığı kayıt                                                                       |
| `junit.xml`        | her cihaz için bir suite, her dosya için bir durum; `--junit` onu başka yere koyar                     |
| `pr.md`            | bir pull request'e yazılacak metin; `--pr-body` onu başka yere koyar                                   |
| `a11y.json`        | bir dosya denetim yaptıysa: her denetim ve bir kez her bulgu                                           |
| `<device>/<file>/` | bir hatanın bıraktığı: resmi, ekran ağacı, son 200 log iletisi ve uygulama çöktüyse `crash.txt`        |

`run.json` her dosyadan sonra saklanır. Böylece öldürülen bir çalıştırma bitirdiğini bırakır: `left` çalıştırmadığı dosyaları adlandırır ve karar FAIL olur.

`--no-report` yalnızca `run.json` ile JUnit'i ve `--sarif`'in adlandırdığı günlüğü yazar.

### Kayıt ne söyler

- commit ve dal, izlenen dosyalarda değişiklik olup olmadığı, deponun kullanıcı adı ya da token olmadan adresi ve CI çalıştırması;
- Xcode ve adb sürümleri;
- her cihazın modeli, işletim sistemi, dili, karanlık modu, metin boyutu, yönü ve animasyonları;
- kurulu uygulamanın sürümü;
- her dosya için, başlamadan önce appdyno'nun neyi değiştirmiş olduğu ve çalışan setup dosyaları;
- ölçülen bir dosya için senaryosu ve kapının nedenleriyle ne dediği.

Bir dosyayı tek başına çalıştıran komut cihazı, `--env-file`'ı ve çalıştırıldığı bayrakları taşır. `--param` ile verilen bir değeri hiç taşımaz: o adlar yanında listelenir.

### Bir hatanın resmi

Bir öğenin parola alanı olduğu ya da gizli bir değer tuttuğu yerde boyanır: bir şey boyandıysa `screen.png`, gerekmediyse `screen.jpg`. `screen-marked.png` aynı resimdir; ekran onu hâlâ gösteriyorsa, başarısız adımın öğesi kırmızıyla çevrilidir.

Üç şey boyanmaz: uygulamanın arkasında öğe olmadan çizdiği metin, bir `screenshot` adımının kaydettiği resim ve bir video. Hata anında okunamayan bir ekran resim bırakmaz. Ağaçta ve logda, listelenmiş gizli değerler ve kimlik bilgisine benzeyen şeyler gizlenir.

### Video

`--video on-failure` başarısız olan her denemenin videosunu resminin yanında tutar. `--video always` hepsini tutar.

- Bir video boyanmaz: düz bir alana yazılmış bir parola onda görünür.
- Kaydediciyi başlatmak ve bitirmek her dosyaya yaklaşık bir saniye ekler ve bir denemenin yalnızca ilk 10 dakikası kaydedilir.
- Cihaz kaydetmezse çalıştırma bunu bir kez söyler ve videosuz devam eder.
- `--measure` ile `--video` reddedilir, çünkü kaydedicinin işi sayılara karışırdı.

### JUnit'te

Geçmeyen bir teardown'ın, bir cleanup'ın ve ölçülen bir dosyanın kapısının kendi durumu vardır, `login.flow (teardown)` gibi. Çalıştırmayı bütün olarak başarısız kılan şey `run` suite'inin, eksik bir parça için `shards` suite'inin bir durumudur.

CI sistemleri farklı biçimler okuduğu için her hatanın dosyaları iki biçimde adlandırılır: bir `attachment` özelliği ve `system-out` içinde bir `[[ATTACHMENT|path]]` satırı. Yol, komutun çalıştığı klasöre göredir. Her durumda ayrıca `appdyno.device`, `appdyno.commit` ve `appdyno.rerun` vardır; [buluttaki bir telefonda](../guides/cloud-phones.tr.md) çalışan birinde de `appdyno.session`, oradaki oturumunun sayfası.

`login.flow (measure)`, kapı dosyaya yavaşladı dediğinde bir `<failure>`, karar veremediğinde `<skipped message="inconclusive: ...">` olur.

### Mac uygulamasında

Hub'ın Testler sayfasındaki **Testlerimi Çalıştır** bir klasörü çalıştırır, ardından **Raporu Aç** çalıştırmanın sayfasını uygulamanın bir penceresinde gösterir. Başarısız bir çalıştırmanın altında, en çok üçü, her test nedenini ve hangi adımda olduğunu söyler; **Adımı Göster** o adımı cihazın Flow panelinde gösterir. Dosya → Aç… (⌘O) herhangi bir çalıştırmanın `index.html` dosyasını orada açar.

- **Paylaş…** klasörün ne tuttuğunu listeler; videolar, loglar ve crash raporları, ekran ağaçları için birer işaret kutusuyla. Videolar işaretsiz başlar. Bir kopya paketler ve sistemin paylaşım sayfasına verir.
- **Yeniden Çalıştır** dosyaları listeler ve seçtiğinizi, çalıştırmanın klasörünün yanındaki `appdyno-again` içine çalıştırır.

Yeniden Çalıştır, başkasından gelen bir klasörün kötüye kullanabileceği şeyleri reddeder: kendisinin yazmadığı bir komut, flow'un projesinin dışındaki bir ortam dosyası ve `prepare` ya da `cleanup` komutu olan bir proje. İndirilenler'deki bir rapor gibi bu Mac'te yapılmamış bir çalıştırma, komutu bir dosyayı, build'i ya da ortam dosyasını göreli bir yolla adlandırıyorsa, klasörü ya da build'i flow'un projesinin dışındaysa ya da komutu listesinin adlandırdığından başka bir dosya ya da cihaz içinse yine reddedilir. appdyno bu Mac'in kendi çalıştırmalarını, son 500'ü için, her birinin başlatıldığı klasörle birlikte tuttuğu bir özetten tanır ve onları yine orada başlatır; 1.7.0'dan önceki ya da `run.json` dosyası değişmiş bir çalıştırma başka yerde yapılmış sayılır. Onları bir terminalden çalıştırın. Uygulama kabuğunuzun değişkenlerini görmez, bu yüzden değerler için `--env-file` kullanın.

## Yeniden denemeler

`--retries N`, bir adımda başarısız olan bir dosyayı baştan sona, en çok N kez yeniden çalıştırır. O zaman geçen bir dosya geçmiş değil, flaky sayılır: `FLAKY login.flow: passed on attempt 2 of 3`. Çıkış yine 0'dır. Birinde 1 ile çıkmak için `--fail-on-flaky` ekleyin.

Bir dosyanın hiç çalışmasını engelleyen şey, örneğin ayrıştırılamayan bir satır, yeniden denenmez. `--measure`, `--retries`'ı reddeder.

| bir denemenin bıraktığı                                          | sonrakinden önce                                                                                               |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| adımlarının değiştirdiği sahte yanıt kuralları, ayarlar ve medya | geri konur                                                                                                     |
| teardown ve projenin `cleanup`'ı                                 | çalışır                                                                                                        |
| uygulama                                                         | dosyanın [`fresh`](flow-files.tr.md#baştan-başlamak) satırının dediği gibi; varsayılan, olduğu gibi kalmasıdır |
| setup                                                            | yeniden çalışır, içindeki bir `prepare` sonraki `APPDYNO_ATTEMPT` ile                                          |
| cihaz, öteki uygulamalar, bir sunucunun verisi                   | dokunulmaz                                                                                                     |
| kanıt                                                            | saklanır, sonraki denemelerinki `attempt-<n>/` altında                                                         |

JUnit'te flaky bir dosya her başarısız denemeyi `<flakyFailure>` olarak, her seferinde başarısız olan bir dosya da öncekileri `<rerunFailure>` olarak tutar.

## Bir çalıştırmayı CI işlerine bölmek

```sh
appdyno test flows/ --shard 2/4 --artifacts part-2
appdyno test merge part-1 part-2 part-3 part-4 --out report
```

`--shard 2/4` dört parçanın ikincisini çalıştırır. Her iş aynı bölmeyi yapar: dosyalar yollarının sırasıyla, dönerek dağıtılır. Bir dosyanın setup'ı ve teardown'ı onunla gider. Hiçbir dosyanın düşmediği bir parça hiçbir şey çalıştırmaz ve 0 ile çıkar.

**Süreye göre.** Her işe, ana daldaki son birleştirmeden gelen aynı `--timings timings.json` dosyasını verin, parçalar birbirine yakın sürer. İçinde süresi olmayan bir dosya ötekilerin ortancası sayılır.

**Birleştirme** bütün parçalar için tek bir `run.json`, `verdict.txt`, `index.html`, `junit.xml`, `pr.md` ve `timings.json` yazar. `--junit`, `--pr-body`, `--sarif` ve `--inconclusive` alır ve `test` gibi çıkar. Şu durumlarda başarısız olur:

- bir parça başarısız oldu;
- bir parça klasörlerin arasında yok: `shard 2/4 did not run`;
- bir parça bütün dosyalarından önce bitti: `shard 1/2 stopped before cart.flow on emulator-5554`;
- hiçbir parça bir dosyayı çalıştırmadı: `no shard ran cart.flow`.

Klasörler tek bir çalıştırma olamayacaksa 2 ile çıkar ve hiçbir şey yazmaz: aynı cihazda iki kez aynı dosya, iki kez aynı parça, farklı bölmelerin parçaları ya da farklı commit'ler veya dosya seçimleri. `--allow-mixed` sonuncusuna, bir `NOTE` satırıyla izin verir.

Daha eski bir sürümün kaydettiği bir parça bitip bitmediğini söylemez. İlk satır o zaman `PASS, but may be incomplete` diye okunur.

## Lane'lerde çalıştırmak

```sh
appdyno test flows/ --device pool:ios:3 --parallel
appdyno test flows/ --device emulator-5554 --device emulator-5556 --parallel
```

`--parallel` dosyaları aynı anda, her lane'i kendi cihazında çalıştırır. Bir lane boşaldıkça sonraki dosyayı alır, bu yüzden uzun bir dosya ötekileri bekletmez. `--each-device` bunun yerine her dosyayı her cihazda çalıştırır; birkaç işletim sistemi sürümü için böyle yapılır.

- **Yazdırdığı.** Her satır lane'in cihazıyla başlar: `[emulator-5554]   ok   login.flow (12 steps, 8412 ms)`. Sonunda her lane'in dosyaları, beklemeleri ve belleği, bir de Mac'in yükü listelenir.
- **Bıraktığı.** Bütün lane'ler için tek bir rapor ve her lane'in `lane-<k>/` altındaki kendi dosyaları. `pr.md` her simulator'ın ya da emulator'ın en yüksek belleğini söyler; onu yalnızca kendisiyle karşılaştırın.
- **Hesaplar.** Lane'ler bir testin değiştirdiği bir hesabı paylaşmamalıdır. Bir değerdeki `{lane}` ve `{serial}` her lane için değiştirilir: `--param USER=qa+{lane}@example.com`.
- **Ölen bir lane** dosyasını çalıştırılmamış, öteki dosyalarını öteki lane'lere bırakır. `--retries` ile başka bir lane o dosyayı bir kez daha alır. Hiç cihaz açamayan bir lane çalıştırmayı başarısız kılar.
- **Baseline'lar.** `--update-baselines`, `--parallel` ile reddedilir.
- **Parçalarla.** `--shard` önce işin payını seçer, sonra lane'ler onu paylaşır.
- **`--measure` ile** lane'ler önce `perf` etiketini taşımayan dosyaları çalıştırır (`--measure-tag T` başka birini adlandırır). Sonra taşıyanlar, her seferinde tek cihazda ölçülür: [Bir seferde bir ölçüm](../guides/performance.tr.md#bir-seferde-bir-ölçüm).

## Pool

Pool, appdyno'nun lane'ler için yaptığı simulator ve emulator'ların kümesidir. Komutları yalnızca onlara dokunur.

```sh
appdyno pool up --ios 2 --from "iPhone 17"
appdyno pool up --android 2 --from Pixel_9
appdyno pool status
appdyno pool down
appdyno pool remove
```

- **iOS'ta** pool, `--from`'un üzerindeki uygulamalarla birlikte klonlarını tutar; adları `appdyno-pool-1` diye başlayıp gider. Simulator, ilk adlandırıldığında kapalı olmalıdır. Xcode da klonları listeler.
- **Android'de** AVD'nin salt okunur örneklerini başlatır. Bir lane'in değiştirdiği, örnek durunca gider.
- `--from` verilmezse pool'un öteki cihazlarının yapıldığı şey yeniden kopyalanır.
- `down` klonları yeniden açılmak üzere tutar; `remove` onları bir evet'ten ya da `--yes`'ten sonra siler. Bir süreç pool'un bir cihazını tutarken ikisi de reddedilir.
- `status` her cihazı kimin tuttuğunu, kimin beklediğini ve bu Mac'in boş belleğiyle yükünü söyler. `--json` bir program için, `poolStatus()` ise [kütüphane](library.tr.md) içindir.

**Kaç tane.** Belleği yetmeyen bir Mac testleri kendi suçları olmadan başarısız kılar. `pool up` boş belleğinin aldığından, simulator başına yaklaşık 4 GB, emulator başına 3 GB, ve her iki çekirdek için bir cihazdan fazlasını açmaz. `--force` ikisini de aşar. Bir klon ancak diskte ona yer varsa yapılır.

**Birini istemek.** Bir serial yerine `pool:ios`, boş bir cihaz alır ya da durdurulmuş birini açar. MCP üzerinden yeni bir tane yalnızca sunucu `--pool-max N` (`APPDYNO_POOL_MAX`) ile başlatıldıysa yapılır; `--locked` altında ya da `--allow-devices` ile hiç yapılmaz. Bu Mac'in yeri kalmadıysa çağrı bir cihaz bekler ya da sayılarla reddedilir.

## Bir raporu birine göndermek

appdyno hiçbir şey yüklemez. `appdyno test share <dir>` bir çalıştırmanın klasörünün ne tuttuğunu, en az gizlenenden başlayarak yazdırır:

```
This folder holds:
  2 videos, NOT painted: anything shown on screen is in them, typed passwords included
  14 pictures: painted over where an element is a password field or holds a listed secret (3 had one); text drawn with no element behind it is not, and neither is a picture a screenshot step saved
  3 screen trees, 5 log tails and 0 crash reports, with listed secrets and what looks like a credential hidden
  0 network captures
  41.0 MB. Listed secrets: 2.
```

`--zip file` bir kopya paketler, `--without video,logs,trees` bu türleri ondan çıkarır. Video tutan bir klasör, `--without video` ya da `--with video` demeden paketlenmez. Kopyanın sayfası, kaydı ve JUnit'i içinde olmayan bir dosyayı adlandırmaz. Klasördeki bağlantılar hiç izlenmez.

Bir yeniden üretimin klasörü kopyada kendi sayfasını korur; bu yüzden, o sayfanın metin olarak tuttuğu şeyler için `--without logs` ya da `trees` reddedilir.

`appdyno test comment <dir>`, `pr.md` dosyasını klasörün `run.json` dosyasından yeniden, `--out`'un adlandırdığı dosyaya da yazabilir.

## Ölçülen ve kapıyla denetlenen bir yolculuk

Bir yolculuk, birkaç kez çalıştırılan ve her adımının süresi tutulan bir flow'dur. Kapı sonra hangi adımın yavaşladığını söyler:

```sh
appdyno test flows/login.flow --measure --device <id>       # üç kez, her biri çıkış 3: henüz baseline yok
appdyno perf baseline --app A --scenario journey-flows-login --last 3
appdyno test flows/login.flow --measure --device <id>       # çıkış 1, yavaşlayan adımın adıyla
appdyno perf why --app A --scenario journey-flows-login           # aynısı, nedeniyle
```

İlk çalıştırma ısınmadır ve sayılmaz. Kaç tanesinin geleceğini `--iterations 5` belirler. Çalıştırmalar, dosyanın yoluyla adlandırılan bir senaryo altında saklanır: `journey-flows-login`. Bir ajan bunu `iterations` ile, kendi adınız için de `scenario` ile `run_flow` `run` çağırarak ister.

Flow'a `stop` ve `launch` ile başlayın, böylece her yineleme aynı başlar. Başarısız olan bir yineleme çalıştırmayı bitirir ve dosyanın durumunu başarısız kılar.

### Kapı ne diyebilir

| kapı                                                                        | dosya          | çıkış |
| --------------------------------------------------------------------------- | -------------- | ----- |
| yavaşladı                                                                   | başarısız olur | 1     |
| karar veremedi: `noisy`, `few-samples`, adımlar değişti, henüz baseline yok | INCONCLUSIVE   | 3     |
| Mac ölçmek için fazla meşguldü                                              | çalışmadı      | 3     |
| yavaşlamadı                                                                 | geçer          | 0     |

`--min-samples 5` her yandan 5 örnek ve sessiz bir makine ister; bir sürüm için böyle yapın.

**Yeniden ölçmek.** Daha çok örneğin çözeceği yerde dosya bir kez daha ölçülür ve iki ölçüm birlikte değerlendirilir: `measured again once in 52 s: pass, on 2 goes pooled`. `--remeasure N` en çok 3'e izin verir, `--remeasure 0` hiç ölçtürmez. Bir gerileme hiç yeniden ölçülmez, değişen adımlar gibi hiçbir örneğin çözmeyeceği şey de.

### Bir adıma ad vermek

Bir adım yeri ve sözcükleriyle saklanır, `journey.04_tap_id_load.ms`; bu yüzden önüne konan bir adım onun numarasını değiştirir. Kapıya bağladığınız bir adıma ad verin:

```text
tap id=pay as=checkout.submit
```

O zaman nereye taşınırsa taşınsın `journey.checkout.submit.ms` olarak saklanır. Bir ad, noktalarla birleştirilmiş küçük harfli sözcüklerdir ve bir flow'un iki adımı, her platform için birer adım dışında, aynı adı taşıyamaz. Bir `run` satırı ad almaz. Mac uygulamasında bir adıma ad vermek için kayıt panelinde ona tıklayın.

### Ne ölçülür

Android'de her adımın süresi, kareleri (p95 ve en kötüsü) ve belleği vardır. Bir iPhone'da yalnızca süresi vardır, çünkü orada belleği okumak saniyeler sürer. İkisi de bir telefonda bilinen bir maliyete karşı sınandı. Bir iOS simulator'ı da bir Mac'te ve bir GitHub runner'ında bir yolculuk çalıştırdı; bir emulator henüz çalıştırmadı.

[Dashboard](perf.tr.md#dashboard)'da bir yolculuk, adımlara bölünmüş tek bir çubuktur. Koddan, [kütüphanenin](library.tr.md) `replay(file, { onStep })` işlevi `onStep`'i her adımın işleminin çevresinde çağırır: hedefi ekrana gelince `before`, ekran durulunca süresiyle `after`.
