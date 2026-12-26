# Performansı ölçmek: uygulamanız yavaşladı mı

[English](performance.md)

Açılış süresini, kareleri, belleği ve CPU'yu cihazdan okuyun, saklayın ve uygulamayı yavaşlatan pull request'i durdurun.

**Gerçek ölçüm gerçek bir cihaz ister.** Bir emulator'ın ya da simulator'ın sayıları Mac'inize göredir. Gerçek kare hızları, donmuş kareler, takılmalar ve enerji bir telefon ister. Bir simulator yine de tek bir makinede iki build arasındaki bir değişikliği yakalamak için iyidir.

## İlk sayı

Ajanınıza sorun ya da komut satırını kullanın. `A` uygulamanızın kimliğidir: `com.example.app`.

```sh
appdyno measure-performance launch --app A --mode cold --repeats 6  # açılış süresi, tekrarlarla
appdyno measure-performance snapshot --app A                        # CPU, bellek, kareler, cihazın yükü
appdyno perf survey --app A                                         # bu cihazdaki her ölçüm, sonra bir sayfa
```

Her çalıştırma geldiği ham çıktıyla birlikte saklanır. Mac'inizden hiçbir şey çıkmaz.

`perf survey`, bir uygulamanın bütün cihazlarınızdaki sayılarını tek sayfada gösteren [dashboard'u](../reference/perf.tr.md#dashboard) yazarak biter. `appdyno perf dashboard --open` onu yeniden açar.

## Baseline ve kapı

Bir kapı, bir çalıştırmayı daha önce sakladığınızla karşılaştırır. Uygulamanızın kendi kendine ne kadar oynadığını bilmek için üç çalıştırmaya ihtiyaç duyar. Çalıştırmalar scenario'ya, yani ölçülen şeyin adına göre saklanır: cold launch için `launch-cold`, bir snapshot için `idle`; `--scenario` da birini seçer.

```sh
appdyno measure-performance launch --app A --mode cold --repeats 6  # üç kez, sonra:
appdyno perf baseline --app A --scenario launch-cold --last 3
appdyno measure-performance launch --app A --mode cold --repeats 6  # değişikliğinizden sonra
appdyno perf compare --app A --scenario launch-cold                 # gerilemede 1, karar veremezse 3 ile çıkar
```

Ajanınız üzerinden `baseline` ile `measure_performance launch` üç çalıştırmayı ölçer ve onları tek çağrıda baseline olarak saklar. Diğer her launch ölçümünün yanıtındaki `next` satırı, çalıştırmanın ne olarak saklandığını ve onu hangi çağrının baseline yapacağını söyler: tek bir çalıştırma baseline değildir.

Baseline `.appdyno/perf/baselines/` altına gider. Onu commit edin. Kendi sınırlarınız `.appdyno/perf/budgets.json` içine girer:

```json
[{ "kind": "launch.ttid_ms", "max": 2000 }]
```

Ajanınız üzerinden "cold launch'ı 200 ms'nin altında tut", `kind` ve `max` ile `compare_performance` `budget`'tır; ölçülmüş bir çalıştırma olsun ya da olmasın o dosyayı yazar: Android'de `launch.ttid_ms`, bir iPhone'da ya da simulator'da `launch.until_ms`.

## Kapı nasıl karar verir

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/perf-gate.tr.dark.svg">
  <img src="../images/perf-gate.tr.svg" alt="Kapı nasıl karar verir: sırayla yedi soru, her biri bir kararla biter: new, refused, ok, few-samples, improvement, noisy ya da regression">
</picture>

Bir kapı üç sonuçtan birine varır ve hangisi olduğunu ilk satırında söyler: `PASS` (0 ile çıkar), bir gerilemede ya da aşılan bir bütçede `REGRESSION` (1 ile çıkar), karar veremediğinde `INCONCLUSIVE` (3 ile çıkar). Karar veremeyen bir kapı geçit vermez, ama bu bir gerileme de değildir: `few-samples`, `noisy`, `refused` ve `steps-changed` (bir flow'un adsız adımlarının baseline'dan beri yer değiştirmesi) 3 ile çıkar; ne baseline'ı ne bütçesi olan bir senaryo da öyle. Her biri nedenini ve neyin karar verdireceğini söyler. Bir yerdeki gerileme kazanır: bir senaryo yavaşlamış, bir başkası kararsızsa 1 ile çıkar. İki durum isteyen bir pipeline için `--inconclusive fail`, 3 yerine 1 ile, `--inconclusive pass` 0 ile çıkar. Bir sürüm için `--min-samples 5`, daha az örnekle ya da yük altında ölçülmüş bir geçişi kabul etmez: bkz. [sürüm için bir kapı](../reference/perf.tr.md#kapı). Yöntem ve neden üç testin de gerektiği [Kapı](../reference/perf.tr.md#kapı) bölümünde.

## Neden kötüleşti

`appdyno perf why --app A`, `compare`'in yaptığını yapar, bir gerilemede nedenini de arar. Bkz. [Neden kötüleşti](../reference/perf.tr.md#neden-kötüleşti).

## Bir yolculuk

Uygulamanızın içinden geçen bütün bir yolu ölçmek için bir [flow](flows.tr.md) kaydedin ve [onu `--measure` ile çalıştırın](../reference/flow-runs.tr.md#ölçülen-ve-kapıyla-denetlenen-bir-yolculuk). Her adım kendi süresini alır, böylece kapı yavaşlayan adımı adıyla söyleyebilir. Çalıştırmaları `journey-` ve flow'un deposundaki yolundan oluşan scenario olarak saklanır; her `/` yerine `-` gelir ve `.flow` düşer.

```sh
appdyno test flows/login.flow --measure --device <id>       # üç kez, her biri 3 ile çıkar: henüz baseline yok
appdyno perf baseline --app A --scenario journey-flows-login --last 3
appdyno test flows/login.flow --measure --device <id>       # 1 ile çıkar, adımı adıyla söyler
```

Çalıştırma ölçtüğü her dosyayı `perf compare`'in yargılayacağı gibi yargılar; daha yavaş biri için 1, kapının karar veremediği biri için 3 ile çıkar: bkz. [Ölçülen ve kapıyla denetlenen bir yolculuk](../reference/flow-runs.tr.md#ölçülen-ve-kapıyla-denetlenen-bir-yolculuk).

## Zaten sahip olduğunuz testler

`appdyno measure`, sizin testleriniz hangi runner için yazılmışsa onunla çalışırken uygulamanızı izler. Cihaza appdyno'dan hiçbir şey konmaz: agent yok, runner yok, uygulamaya giren bir şey yok, ve cihaz kimseden alınmaz; böylece Espresso, UI Automator ya da XCUITest cihazı yalnızken olduğu gibi kullanır. Komutunuzu shell olmadan, bu klasörde çalıştırır, çıktısını olduğu gibi geçirir ve komutun kendi exit code'u ile çıkar.

```sh
appdyno measure --app A --device emulator-5554 -- adb shell am instrument -r -w com.example.test/androidx.test.runner.AndroidJUnitRunner
appdyno measure --app A --device <udid> --scenario checkout --gate -- xcodebuild test -scheme App -destination id=<udid>
```

Okunacak satır komutun kendi çıktısından sonra gelir: `tests exit 0; 14 spans; app active 2m10s of 9m02s (24 %); 0 crashes; slowest: checkout.pay 4.1 s active`. `measure.json`, `index.html` sayfası ve `verdict.txt`, verilmezse `appdyno-measure/<time>/` olan `--dir` klasörüne yazılır. Komut cihazı, uygulamayı ve bu klasörü ortamındaki `APPDYNO_DEVICE`, `APPDYNO_APP` ve `APPDYNO_MEASURE_DIR` içinde bulur.

**Span'ler.** Bir span, çalıştırmanın adı olan bir aralığıdır. Bir test ya da uygulama, uygulamanın log'una (`Log.i`, `os_log` ya da `NSLog` ile, info düzeyinde ya da üstünde) ya da komutun çıktısına yazdığı `APPDYNO_MARK <id> begin` ve sonra `APPDYNO_MARK <id> end` satırlarıyla bir span işaretler. Bir id, noktayla birleştirilmiş küçük harfli sözcüklerdir: `checkout.pay`. Uygulamanın log'undaki bir işaret cihazın kendi saatindedir; çıktıdaki bir işaret bu Mac'te okunur ve span, uçlarının ne kadar kayabileceğini söyler. `xcodebuild test` ve `adb shell am instrument -r` çıktısındaki test case'ler de, işaretlerin yanında, span'dir: `./gradlew connectedAndroidTest` case'lerinden hiçbirini yazmaz, bu yüzden onu sarmak tek span verir; `am instrument -r` her case için bir span verir. Onu işaretleyen hiçbir şey yoksa çalıştırma, `--scenario` ile adlandırılan tek bir span'dir. `--marks log`, `stdout` ya da `off` ile işaretler yalnızca log'da okunur, yalnızca çıktıda okunur ya da hiç okunmaz; varsayılan ikisini de okur. Bir runner'ın case'leri çıktıdan okunur; bu yüzden `log` ve `off` onları da dışarıda bırakır.

**Uygulamanın kendi zamanı, beklemeden ayrı.** `active_ms` bir çıkarımdır, uygulamanın kendi beyanı değil: span içinde uygulamanın aralarında 200 ms'den az boşlukla frame çizdiği ya da bir core'un onda birinden fazlasını kullandığı aralıklardır. Geri kalanı `waiting_ms`'dir: runner beklerken, yoklarken ya da driver'ıyla konuşurken uygulamanın boşta kaldığı süre. Arka planda yoklama yapan bir uygulama active, network bekleyen bir uygulama waiting görünür. Bu bir response time değildir: o `response_ms`'dir; cihaz uygulamaya hangi input'un ulaştığını söylediğinde, input'un bitişinden tetiklediği frame'lerin sonuna kadar geçen süre. Bir simulator'da frame'ler, kim çizerse çizsin ekranın değişimleridir; [başvuru sayfası](../reference/perf.tr.md#başka-bir-runnerın-testleri) bunu anlatır.

**Crash'ler.** Her crash, geldiği span'e, kendinden önceki 50 log satırıyla birlikte konur ve report'u klasöre kopyalanır. İki span arasındaki bir crash çalıştırmanındır. Bir cihazın veremediği bir sayı nedeniyle birlikte dışarıda bırakılır, asla 0 olarak yazılmaz.

**Kapı.** `--scenario checkout`, her span'in sayılarını her çalıştırma gibi `wrap.<span>.<number>` olarak saklar, `--gate` da onları senaryonun baseline'ına ve bütçelerine göre değerlendirir. Komutu başarısız olan bir çalıştırma hiçbir şey saklamaz. Bir test takımının tek bir geçişi her span'den bir örnek saklar: bir bütçe span'i hemen değerlendirir, bir baseline ise 3 çalıştırma tuttuğunda ve her iki tarafta beş örnek olduğunda, bir çalıştırmada beş kez gelen bir span'den ya da beş çalıştırma üzerinde `appdyno perf compare --last 5` ile; o zamana kadar kapı karar veremez, `few-samples`. Exit code, kapı ne derse desin komutun kendisininkidir; yalnızca komut geçtiyse bir regression 1, karar verilemeyen bir kapı 3 ile çıkar; `--inconclusive fail` ya da `pass` bunu 1 ya da 0 yapar. Yazılamayan bir ölçüm, komut geçtiyse, `--until-stopped` ile de, 1 ile çıkar; `--gate` altında hiçbir şey ölçmemiştir ve 3 ile çıkar; bunu `--inconclusive fail` 1 yapar, `pass` ise meşgul bir host'taki gibi 3 bırakır. Bir measure yeniden ölçemez, çünkü komut onun değildir.

**Başka yerde çalışan testler.** `appdyno measure --app A --until-stopped`, testleri Xcode'dan ya da Android Studio'dan çalıştırırken Ctrl-C'ye kadar izler. Agent'ınız üzerinden bu, `app` ile (saklamak için `scenario` ile de) `record_session` `kind: measure` `start`, sonra testler, sonra aynı satırla, `tests exit` kısmı olmadan, ve klasörle yanıt veren `stop`'tur. Span'leri yalnızca uygulamanın log'undan gelir. O cihazda kendi agent'ı açık olan bir sunucu bunu söyler: başka bir UI test runner'ı o zaman cihazı alamayabilir, ve bir terminalden `appdyno measure` cihazda hiçbir şey olmadan ölçer.

## Bir seferde bir ölçüm

Bir ölçüm bu Mac'i yalnız kullanır. `appdyno test --measure`, `iterations` ile `run_flow` `run`, `scenario` ya da `baseline` ile `measure_performance`, `appdyno measure`, `record_session` `measure` ve `appdyno bench` önce host'u alır: buradaki bütün appdyno süreçleri arasında bir seferde biri, ve başka bir süreç `appdyno test` gibi flow dosyalarını ölçmeden çalıştırırken hiçbiri. Böyle bir çalıştırma, başka bir süreç ölçerken sıradaki dosyasına gelirse orada bekler, kimi beklediğini söyler ve ölçüm bitince sürer; o ölçüm onu çalıştıran `appdyno measure` değilse: `appdyno measure -- appdyno test …` komutuna kendi pid'ini `APPDYNO_MEASURE_PID` içinde verir, çalıştırmanın dosyaları ve ölçümleri de o ölçümün kendisinindir. Bekleyen bir ölçüm neyi beklediğini söyler. MCP üzerinden iki dakika, komut satırında 5 dakika ya da `--wait S` ne verirse o kadar bekler; sonrasında hiçbir şey ölçmez ve host'u neyin meşgul tuttuğuyla `inconclusive: host busy` olarak reddedilir, asla yük altında okunmuş bir sayıyla değil. Bir istemci bir isteği 60 s'de bitirdiği için MCP üzerinden bir çağrı yine de başlangıcından sonraki 45 s içinde bekler ve o zaman böyle reddedilir, yeniden yapılan aynı çağrının yeniden bekleyeceğini söyleyerek: host bir sıra tutmaz. `run_flow` `run` ve `test` iki dakikanın tamamını bekler, çünkü bir çalıştırma adımları kadar sürer. `appdyno test --measure` böyle bir dosyayı çalışmamış bırakır ve 3 ile çıkar; `appdyno measure` de o zaman komutunuzu çalıştırmaz ve 3 ile çıkar. Hiçbir şey çalışmadığı için ikisi de `--inconclusive pass` altında 3 kalır, `fail` altında 1 ile çıkar. Bir kişinin açık oturumu böyle bir çalıştırma değildir: bir ölçüm onu beklemez ve gürültü denetimi yüklü bir Mac'i yine işaretler. Kilit durum klasöründeki `host/measuring.lock`, her çalıştırmanın dosyası da `host/busy/` içindedir. `appdyno test --parallel --measure`, `perf` etiketli dosyalarını lane'leri bittikten sonra, bir seferde bir cihazda ölçer: bkz. [Lane'lerde çalıştırmak](../reference/flow-runs.tr.md#lanelerde-çalıştırmak).

## Bir pull request'te

[`perf-gate.yml`](../examples/perf-gate.yml), `.github/workflows/perf-gate.yml` konumuna kopyalanacak bir job'dır. `env` altındaki değerleri ayarlayın: uygulama, flow, simulator ve uygulamanın nasıl derlendiği.

Job GitHub'ın `macos-latest` runner'ında, Xcode 26.6 ve iOS 26.5'li bir iPhone 17 simulator'ıyla çalıştı: hiç kod değiştirmeyen bir pull request gerileme olmadan geçti, bir adımı yavaşlatan bir pull request ise job'ı o adımda, adıyla bir gerileme olarak başarısız kıldı. Kapı adımı o zamandan beri kapının çıkış kodunu saklıyor: o adımın `run:` bloğu bir Mac'te çalıştı ve karar veremediği bir değişiklik için 3, yavaşlamış biri için 1 sakladı; kodu okuyan iki adım henüz çalışmadı. Ölçülen adımın flow'un kendisinin geçtiğini denetlemesi de bir Mac'te çalıştı, henüz bir runner'da çalışmadı. Sizinkinde başarısız olursa lütfen bildirin.

Job, simulator'lı bir macOS runner'ında çalışır, bu yüzden sayıları o runner'a göredir. Yaptığı iş, tek bir makinede iki build arasındaki bir değişikliği yakalamak ve nedenini söylemektir.

Pull request'in base'ini ve head'ini tek bir job'da ölçer, çünkü başka bir makineden gelen bir baseline karşılaştırılamaz:

1. base'i derler, baseline'da üç çalıştırma olana kadar flow'u ölçer ve [referansı](../reference/perf.tr.md#neden-kötüleşti) alır;
2. head'i derler ve flow'u ölçer; bu ölçüm de kapıya göre çıkar: 1 ve 3 sonraki adıma geçer, job'ı orada yalnızca geçmeyen bir flow durdurur, çünkü yargılanacak hiçbir şey saklamamıştır;
3. `appdyno perf why`; job onun çıkış kodunu saklar;
4. kapı ne demiş olursa olsun `appdyno perf comment --out perf-comment.md`;
5. o dosyayı yükler ve `gh pr comment` ile, deponun kendi token'ıyla gönderir;
6. job'ı o çıkış koduna göre, her biri için ayrı bir adımda başarısız kılar: bir gerilemede ya da aşılan bir bütçede 1, karar veremediği bir değişiklikte (`few-samples`, `noisy`, `refused`, `steps-changed` ya da hiç baseline yoksa) 3. Bu da, geçmiş sayılmadığı için, başarısız kılar, ama bunun bir gerileme olmadığını söyleyen bir uyarıyla. Yorum, karar veremediklerini kendi başlığı altına, "Could not decide" altına koyar; her birinde neyin karar verdireceği yazar.

appdyno'nun servisi de token'ı da yoktur ve hiçbir şey göndermez. Bir dosya yazar, onu sizin job'ınız gönderir. Bir fork'tan gelen pull request yorum yapamayan bir token alır, bu yüzden orada yorum yalnızca job'ın artifact'lerindedir. Her çalıştırma yeni bir yorum yazar, çünkü `gh pr comment --edit-last` token'ın son yorumunu düzenler, bu yorum da başka bir workflow'a ait olabilir.

### Bir runner'dan ne beklenir

- Size ait bir Mac'te yük altında görülen bir değişiklik `noisy` sayılır: 3 ile çıkar, job'ı yavaşlamış olarak değil karar verilemedi olarak başarısız kılar ve yanıt yeniden ölçmenizi söyler. Yük altındaki bir çalıştırma baseline olarak reddedilir; aynı nedenle reddedilen birkaç çalıştırma bunu kaç tane olduklarıyla bir kez söyler, `not added, high-host-load: measure launch-cold again ×3` gibi.
- Bir GitHub runner'ı sanal bir Mac'tir ve yük ortalaması onun ne kadar meşgul olduğunu söylemez (3 çekirdekli bir runner boştayken 115 ile 650 arası okudu), bu yüzden appdyno onu orada okumaz: sayıları `host-load-unread` der ve gürültüye kapının kendi testleri karar verir. Job, `perf baseline` çıkış koduyla üç çalıştırmanın tamamlandığını söyleyene kadar ölçer.
- Yeni bir simulator başta kendi kendine meşguldür: iOS 27.2 ile bir M5 Pro'da yaklaşık 3 dakika ve 7 çekirdek. Bu yüzden size ait bir Mac'te job, base'in build'inden önce ve head'in build'inden sonra yükün düşmesini bekler; sanal bir Mac'te beklemez.
- `macos-latest` bir arm64 runner'ıdır ve [bunlarda iç içe sanallaştırma yoktur](https://docs.github.com/en/actions/reference/runners/github-hosted-runners). Bir Android emulator'ı bunun yerine GitHub'ın x86-64 üzerindeki Linux runner'ında, KVM altında, bu deponun Android smoke'u gibi çalışır: bkz. [GitHub'ın Linux runner'ında bir Android emulator'ı](../reference/ci.tr.md#githubın-linux-runnerında-bir-android-emulatorı).
- Yeni bir simulator bir bağlantının uygulamayı açıp açamayacağını bir kez sorar ve bu, bir flow'u ilk `open_link`'inde durdurur. Ölçülen ilk çalıştırmadan önce bir kez yanıtlayın ya da ekrana düğmeleriyle ulaşın.
