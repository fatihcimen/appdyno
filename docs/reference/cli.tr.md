# Komut satırı: bütün appdyno komutları, seçenekleri ve değişkenleri

[English](cli.md)

Bir komuta, sunucunun bir seçeneğine ya da bir ortam değişkenine buradan bakın.

- [Komut olarak araçlar](#komut-olarak-araçlar): ajanın bütün araçları terminalinizden
- [Çıkış kodları](#çıkış-kodları): bir betiğin güvenebileceği şey
- [Diğer komutlar](#diğer-komutlar): install, doctor, test, perf ve ötekiler
- [Bütün seçenekler](#bütün-seçenekler): her komut, aldığı her şeyle
- [Sunucu seçenekleri](#sunucu-seçenekleri): `appdyno mcp` ne alır, hangi değişkenlerle

## Komut olarak araçlar

Her araç bir komuttur; alt çizgi yerine tire yazılır:

```sh
appdyno devices
appdyno read-screen --device emulator-5554
appdyno check-element --selector '{"text":"Done"}' --timeout-ms 5000
appdyno tap-screen --help
appdyno help --all
```

- **İşlem** ilk sözcüktür: `appdyno capture-network stop`, `appdyno record-session video start`.
- **Liste**, araya virgül konan sözcüklerdir, `--also surface,battery`, ya da JSON'dur: `--files '["app.apk","app.dm"]'`.
- **Bütün argümanlar** tek seferde JSON olarak verilir: `--json '{...}'`.
- **Görsel** `--out <file>` ile yazılır.
- **Cihaz** `--device <serial>` ile ya da adıyla seçilir: bir simülatörün, bir emülatörün veya modelin adı. Aynı klasördeki sonraki komutlar da onu kullanır; böylece iki klasördeki iki terminal aynı cihazı paylaşmaz.
- **Uygulama** `--app <id>` ile verilir. Vermeyen bir komut, aynı klasörde `use-device --app`'in seçtiği uygulama içindir. Seçilen yoksa, orada `launch-app`'in son açtığı uygulama içindir.

Yanıt, ajanın aldığı metindir. Sırada ne olduğunu burada bir komutla, ajana bir araç çağrısıyla söyler: `appdyno run-flow run a.flow --from 8` ve `run_flow run with file: "a.flow", from: 8`. `read-screen`'in iki seçeneği daha vardır: `--raw` öğeleri her biri bir JSON satırı olarak ekler, `--views` uygulamanın [yerel görünümlerini](screen.tr.md#bir-okuma-satır-satır) yazar.

Veri kaybettiren bir komut bunu hemen yapar ve yanıtında söyler. `APPDYNO_ASK=1` ile önce terminalde sorar, `--yes` soruyu yanıtlar; terminal de `--yes` de yoksa o zaman reddedilir. Hangileri olduğu [Önce kişiye sorulanlar](tools.tr.md#önce-kişiye-sorulanlar) bölümündedir.

## Çıkış kodları

| kod | anlamı                                              |
| --- | --------------------------------------------------- |
| 0   | yapıldı                                             |
| 1   | reddedildi, bir flow kaldı ya da uygulama yavaşladı |
| 2   | argümanlar yanlıştı                                 |
| 3   | [performans kapısı](perf.tr.md#kapı) karar veremedi |
| 130 | Ctrl-C ile durduruldu                               |

3 yalnızca değerlendiren ya da süre ölçen komutlardan gelir: `perf compare`, `perf budget`, `perf why`, `test --measure`, `test merge`, `measure --gate` ve `bench`. Kapı için `--inconclusive fail` onu 1, `--inconclusive pass` 0 yapar.

## Diğer komutlar

Kurulum:

| komut                      | ne yapar                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `install`                  | appdyno'yu bu Mac'teki MCP istemcilerine ekler ve araçlarını size sormadan çalıştırmalarını sağlar. `--ask-each-tool` [sormalarını sağlar](../guides/clients.tr.md#i̇stemci-her-araçtan-önce-sormasın), `--dry-run` yalnızca gösterir, `--remove` çıkarır, `--always-allow` zaten yaptığı şeydir, `--project` onu orada çalışan herkes için [bulunduğunuz depoya](../guides/team.tr.md) ekler, `--check` [dener](../guides/clients.tr.md#çalıştığını-doğrulayın) |
| `update`                   | doğruladıktan sonra son sürüme geçer ve hangi istemcilerin bir araçtan önce hâlâ sorabileceğini söyler. `--check` yalnızca bakar: bkz. [Güncellemek](../guides/updating.tr.md)                                                                                                                                                                                                                                                                                  |
| `doctor`                   | bu Mac'te ya da bir cihazda neyin eksik olduğunu ve nasıl düzeltileceğini söyler. Gereken bir şey eksikse 1 ile çıkar                                                                                                                                                                                                                                                                                                                                           |
| `devices`, `version`       | bağlı cihazlar ve bunun hangi sürüm olduğu                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `demo`                     | [içinde bir hata bırakılmış örnek uygulamayı](../examples/shop/README.tr.md) açık olan simulator'a ya da emulator'a kurar, açar ve ajanınıza ne soracağınızı yazar. `--device`, birden çok cihazdan birini ya da bir Android telefonu seçer                                                                                                                                                                                                                     |
| `path`                     | Mac uygulamasından: `appdyno`'yu her kabuğun PATH'ine koyar, `--remove` ile çıkarır                                                                                                                                                                                                                                                                                                                                                                             |
| `ios build`                | iOS runner'larını ilk kullanımda değil şimdi hazırlar, kablodaki her iPhone için imzalar                                                                                                                                                                                                                                                                                                                                                                        |
| `ios team`                 | iPhone runner'ını imzalayan Apple ekibini gösterir ya da saklar: bkz. [iPhone](../guides/iphone.tr.md#bir-ekiple-imzalamak)                                                                                                                                                                                                                                                                                                                                     |
| `tools install`            | sabitlenmiş Perfetto trace processor'ı indirir                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `tools install adb`        | Google'ın platform-tools paketini indirir. `--accept-license` Google'ın koşullarını kabul eder                                                                                                                                                                                                                                                                                                                                                                  |
| `tools install bundletool` | `.aab` ya da `.apks` kuran, Google'ın bundletool'unu indirir                                                                                                                                                                                                                                                                                                                                                                                                    |
| `tools accept-license`     | Google'ın Android SDK koşullarını bu Mac'te bir kez kabul eder. Bundan sonra bir ajan, bir emulator için gerekenleri indirebilir                                                                                                                                                                                                                                                                                                                                |
| `passcode`                 | bir cihazın parolasını kaydeder, unutur ya da parolası kayıtlı cihazları listeler: bkz. [Cihaz ayarları](device-settings.tr.md#kaydedilmiş-cihaz-parolası)                                                                                                                                                                                                                                                                                                      |
| `figma`                    | bir ekran, bağlantısı verilen bir frame'le karşılaştırılabilsin diye Figma token'ı kaydeder: bkz. [Bir tasarımla](../guides/compare-a-screen.tr.md#bir-tasarımla)                                                                                                                                                                                                                                                                                               |
| `push setup`               | `apns` ya da `fcm` kimlik bilgilerini saklar: bkz. [Push](push-and-links.tr.md#apple-ve-google-üzerinden-bir-telefona-ve-bir-simulatora-push)                                                                                                                                                                                                                                                                                                                   |

Cihazlar ve pencereler:

| komut                                     | ne yapar                                                                                                                                                                                       |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hub`, `mirror`                           | canlı pencereyi açar: bkz. [Cihaz penceresi ve hub](mirror.tr.md)                                                                                                                              |
| `pair`                                    | bu Mac'i Wi-Fi için bir telefonla bir kez eşleştirir                                                                                                                                           |
| `pool`                                    | paralel çalıştırmalar için simulator ve emulator yapar ve tutar: bkz. [Pool](flow-runs.tr.md#pool)                                                                                             |
| `simulator lean`                          | bir test cihazına gerekmeyenleri sonraki açılıştan itibaren kapatır: bkz. [Hafif bir simulator](virtual-devices.tr.md#hafif-bir-simulator)                                                     |
| `emulator lean`                           | aynısı, bir AVD için: bkz. [Hafif bir emulator](virtual-devices.tr.md#hafif-bir-emulator)                                                                                                      |
| `simulator features`, `emulator features` | hafif bir cihazda nelerin kapalı olduğunu listeler, birini açar ya da kapatır: bkz. [Özellikleri tek tek açmak ya da kapatmak](virtual-devices.tr.md#özellikleri-tek-tek-açmak-ya-da-kapatmak) |

Test ve ölçüm:

| komut                        | ne yapar                                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `goal`                       | bir [hedefin](../guides/goals.tr.md) kullanılan cihaz ve uygulama için adımları. `--new` baştan başlatır                           |
| `test`                       | flow'ları yeniden oynatır: bkz. [`appdyno test` seçenekleri](#appdyno-test-seçenekleri)                                            |
| `test merge`                 | birkaç çalıştırmadan tek rapor yapar: bkz. [Bir çalıştırmayı bölmek](flow-runs.tr.md#bir-çalıştırmayı-ci-işlerine-bölmek)          |
| `test share`, `test comment` | bir raporun göndermeden önce ne tuttuğu ve pull request metni: bkz. [Rapor göndermek](flow-runs.tr.md#bir-raporu-birine-göndermek) |
| `measure`                    | kendi testleriniz çalışırken uygulamayı izler: bkz. [Elinizdeki testleri ölçmek](../guides/measure-your-tests.tr.md)               |
| `perf`                       | performans kapısı, dashboard ve saklanan trace'ler: bkz. [Performans](perf.tr.md)                                                  |
| `timeline`, `flight`         | video, dokunuşlar, kareler, istekler ve log tek sayfada: bkz. [Tek bir zaman çizelgesi](perf.tr.md#tek-bir-zaman-çizelgesi)        |
| `debug`                      | çalışan uygulamada, komuttan komuta kalan bir hata ayıklayıcı: bkz. [Hata ayıklayıcı](debugger.tr.md)                              |
| `bench`                      | bir Android cihazda okuma, dokunma ve yazma sürelerini ölçer                                                                       |

- `passcode`, `figma token` ve `push setup` bir sırrı asla argüman olarak almaz. Parola ve Figma token'ı gizli bir istemden ya da standart girdinin tek bir satırından gelir.
- `figma status` kayıtlı bir token olup olmadığını ve saklanan frame'lerin diskte ne kadar yer tuttuğunu söyler. `figma forget --cache` onları siler.
- `ios build --no-fetch` simulator'ın runner'ını sürümden indirmek yerine burada derler.
- `bench` her birini üç ısınmadan sonra `--n` kez çalıştırır, `--out` sayıları JSON olarak saklar. Mac'in yükü `--max-load`'u aştığında ya da başka bir ölçüm Mac'i 5 dakikadan uzun tuttuğunda 3 ile çıkar.
- `devices` hangi listeyi neden okuyamadığını stderr'e yazar. Listelenecek başka bir şey yoksa 1 ile çıkar.
- `devices --cloud "pixel 16"`, [BrowserStack'in ve TestMu'nun](../guides/cloud-phones.tr.md) bu sözcüklerle sunduklarını listeler, sizin cihazlarınızı değil.

## Bütün seçenekler

`appdyno <command> --help` bunu yazar. `[]` verilmeyebilir, `...` yeniden verilebilir. `appdyno` tek başına başlangıç komutlarını, `appdyno help --all` araçlarla birlikte hepsini yazar.

```text
appdyno mcp [--device S] [--app A] [--allow-devices RE] [--allow-apps a,b] [--allow-urls RE] [--allow-data-loss virtual|all] [--allow-power virtual|all] [--ask] [--allow-write dir]... [--allow-build] [--allow-cloud] [--locked] [--toolsets core,device,apps,evidence,network,perf] [--no-other-apps] [--no-home] [--no-passcode] [--silent] [--quiet] [--takeover] [--share] [--animations on|off] [--measurements dir] [--trace-limit-gb N] [--flight-seconds N] [--full-urls] [--proxy-address IP] [--proxy-client IP] [--pool-max N] [--no-install-consent] [--accept-install-warnings] [--no-fetch] [--http 127.0.0.1:PORT]
appdyno install [--yes] [--dry-run] [--remove] [--project] [--ask-each-tool] [--always-allow] [--check [--serial S]]
appdyno update [--check]
appdyno path [--remove]
appdyno devices [--cloud words]
appdyno demo [--device S] [--share]
appdyno version
appdyno help [command] [--all]
appdyno goal reproduce_bug|check_slowdown|make_regression_test [--device S] [--app A] [--flow file] [--measure launch|scroll|file] [--new]
appdyno test <dir or files> [--device S]... [--install build]... [--param NAME=value]... [--env-file F] [--tag T]... [--exclude-tag T]... [--shard i/n [--timings file]] [--parallel [--each-device] [--force]] [--artifacts dir] [--junit file] [--sarif file] [--pr-body file] [--no-report] [--no-annotations] [--share] [--wait S] [--retries N [--fail-on-flaky]] [--update-baselines] [--measure [--iterations N] [--measurements dir] [--measure-tag T] [--remeasure N] [--inconclusive fail|pass] [--min-samples N]] [--no-setup] [--no-passcode] [--video off|on-failure|always] [--record-network] [--replay-network] [--scenarios a,b] [--faults [--fault-budget N]]
appdyno test merge <dir>... --out dir [--allow-mixed] [--junit file] [--sarif file] [--pr-body file] [--inconclusive fail|pass]
appdyno test share <dir> [--zip file] [--with video] [--without video,logs,trees]
appdyno test comment <dir> [--out file]
appdyno pool up [--ios N] [--android N] [--from S]... [--force]
appdyno pool status [--json]
appdyno pool down
appdyno pool remove [--yes]
appdyno simulator lean <udid|name> [--keep a,b] [--undo]
appdyno simulator features [udid|name] [--on a,b] [--off a,b] [--json]
appdyno emulator lean <avd> [--keep a,b] [--undo]
appdyno emulator features [avd|serial] [--on a,b] [--off a,b] [--json]
appdyno doctor [--serial S]
appdyno ios build [--no-fetch]
appdyno ios team [id] [--forget]
appdyno push setup apns|fcm [--forget]
appdyno passcode set|forget|status [--device S]
appdyno figma token [--forget]
appdyno figma status
appdyno figma forget --cache
appdyno tools install [adb|bundletool] [--accept-license]
appdyno tools accept-license
appdyno bench --serial S [--n 50] [--out file] [--max-load N]
appdyno mirror [open] [--device S]... [--all [--watch]] [--max N] [--detach] [--quality auto|high|standard] [--codec h264|hevc] [--wifi] [--no-input] [--headless] [--pair] [--seconds N] [--takeover] [--record file.mp4] [--focus] [--allow-devices RE]
appdyno mirror close|status|stats
appdyno pair [address code] [--device S] [--forget]
appdyno hub [--focus] [--allow-devices RE]
appdyno debug stacks|break|clear|wait|variables|evaluate|over|into|out|continue|detach [place] [--device S] [--app A] [--when C] [--hits N] [--frame N] [--seconds N]
appdyno perf compare|baseline|budget [--app A] [--scenario S] [--device-class C] [--last N] [--replace] [--kind K] [--max N] [--min N] [--format text|json|junit] [--inconclusive fail|pass] [--min-samples N] [--measurements dir]
appdyno perf why|reference [--app A] [--scenario S] [--device-class C] [--device S] [--dsym path] [--format text|json|junit] [--inconclusive fail|pass] [--min-samples N] [--measurements dir] [--share]
appdyno perf comment --out file [--app A] [--scenario S] [--device-class C] [--min-samples N] [--measurements dir]
appdyno perf functions --from pm-a --to pm-b [--measurements dir]
appdyno perf prune [--limit-gb N] [--dry-run]
appdyno timeline --app A [--device S] [--flow file] [--seconds N] [--dir dir] [--full-urls]
appdyno flight --app A [--device S] [--seconds N] [--dir dir] [--full-urls]
appdyno measure --app A [--device S] [--scenario name] [--gate [--inconclusive fail|pass] [--min-samples N]] [--dir dir] [--marks both|log|stdout|off] [--until-stopped] [--wait S] [--measurements dir] -- command [args]
appdyno perf dashboard [--app A] [--out dir] [--open] [--measurements dir]
appdyno perf survey --app A [--device S] [--measurements dir] [--share]
```

### `appdyno test` seçenekleri

| seçenek                    | ne yapar                                                                                                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--device pool:ios`        | [pool'dan](flow-runs.tr.md#pool) boş bir cihaz alır. `pool:android` ve `pool` da olur                                                                                          |
| `--install build`          | dosyalarından önce her cihaza bir `.apk`, bir `.ipa` ya da bir `.app` kurar: her platform için bir kez verin. [Buluttaki bir telefon](../guides/cloud-phones.tr.md) bunu ister |
| `--wait S`                 | kullanımdaki bir cihaz ne kadar beklensin. Söylemezseniz pool 300 s bekler, adı verilen cihaz hemen reddedilir                                                                 |
| `--retries N`              | kalan bir dosyayı yeniden çalıştırır: bkz. [Yeniden denemeler](flow-runs.tr.md#yeniden-denemeler). `--fail-on-flaky` ile, yeniden denemede geçen de 1 ile çıkar                |
| `--parallel`               | dosyaları birkaç cihazda çalıştırır: bkz. [Lane'ler](flow-runs.tr.md#lanelerde-çalıştırmak). `--each-device` her dosyayı her birinde çalıştırır                                |
| `--shard i/n`              | bir CI işinde dosyaların bir parçasını çalıştırır. `--timings` parçaları önceki bir çalıştırmaya göre dengeler                                                                 |
| `--video on-failure`       | kalan her dosyanın [videosunu](flow-runs.tr.md#video) saklar. `always` hepsini saklar                                                                                          |
| `--sarif`, `--junit`       | [code scanning](flow-runs.tr.md#code-scanning) için raporun ve JUnit dosyasının yazılacağı yer                                                                                 |
| `--pr-body`, `--no-report` | pull request metninin yazılacağı yer ve yalnızca `run.json` ile JUnit                                                                                                          |
| `--no-annotations`         | bir GitHub Actions işinde annotation yazdırmaz                                                                                                                                 |
| `--no-setup`               | her dosyanın yalnızca kendi adımlarını, uygulama nasılsa öyle çalıştırır: hata ayıkladığınız bir dosya için                                                                    |
| `--update-baselines`       | karşılaştırmak yerine [resimleri](flow-files.tr.md#resimler) ve [erişilebilirlik baseline'larını](../guides/accessibility-baseline.tr.md) kaydeder                             |
| `--measure`                | her adımı ölçer ve değerlendirir: bkz. [Bir yolculuk](flow-runs.tr.md#ölçülen-ve-kapıyla-denetlenen-bir-yolculuk)                                                              |
| `--remeasure N`            | karar verilemeyen bir dosya kaç kez yeniden ölçülsün: söylemezseniz bir kez, en çok 3, `0` ile hiç                                                                             |
| `--record-network`         | sunucunun yanıtlarını dosyanın yanına [kayıt](flow-network.tr.md#bir-çalıştırmanın-ağı-kaydedilmiş-ve-yeniden-oynatılmış) olarak saklar                                        |
| `--replay-network`         | her dosyayı sunucu olmadan kendi kaydıyla çalıştırır                                                                                                                           |
| `--scenarios offline,slow` | her dosyayı her [senaryoda](flow-network.tr.md#senaryolar) bir kez çalıştırır                                                                                                  |
| `--faults`                 | her dosyayı, her uç noktası [bozularak](flow-network.tr.md#hata-taraması) yeniden çalıştırır: ilk 3'ü ya da `--fault-budget`, en çok 50                                        |

- `test` bir klasörde her flow'dan önce `_setup.flow`, sonra `_teardown.flow` çalıştırır. Adı `_` ile başlayan bir dosya tek başına test sayılmaz.
- Bir flow'un `prepare` komutlarını ve projenin `cleanup` komutunu sormadan çalıştırır, her birini önce yazdırır: bkz. [Veri hazırlamak](flow-files.tr.md#veri-hazırlamak).
- Ctrl-C çalıştırmayı bitirir ve appdyno'nun cihazda değiştirdiklerini geri koyar.
- Pool adları ve `--wait` her araç komutunda geçerlidir. `run-flow run` ve `run-flow test` ayrıca, aralarında virgülle 2 ile 4 arası seri numarası alan `--devices`'ı alır: dosya her birinde aynı anda çalışır.
- `--update-baselines` ile, bir `visual` adımından önce `!ambiguous` bir adımda işlem yapan flow reddedilir ve resimlerinin hiçbiri kaydedilmez. Proje `.appdyno/network-baseline.json` tutuyorsa JSON yanıtlarının biçimleri de kaydedilir: bkz. [Biçimi değişen yanıtlar](flow-network.tr.md#biçimi-değişen-yanıtlar).

## Sunucu seçenekleri

`appdyno mcp [flags]`. Yalnızca ortamı ayarlayan bir istemci için seçeneklerin çoğunun değişkeni de vardır.

Sunucu neye dokunabilir:

| seçenek              | değişken                  | ne yapar                                                                                                                                  |
| -------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `--device S`         | `APPDYNO_SERIAL`          | kullanılacak cihaz: adb seri numarası, simulator kimliği, iPhone UDID'si ya da adı                                                        |
| `--app A`            | `APPDYNO_APP`             | kullanılacak uygulama, bundle ya da paket kimliğiyle                                                                                      |
| `--allow-devices RE` | `APPDYNO_ALLOW_DEVICES`   | yalnızca seri numarası, UDID'si ya da adı eşleşen cihazlar                                                                                |
| `--allow-apps a,b`   | `APPDYNO_ALLOW_APPS`      | yalnızca bu uygulamalar: başkasına ulaşacak bir dokunuş, tuş ya da bağlantı reddedilir                                                    |
| `--allow-urls RE`    | `APPDYNO_ALLOW_URLS`      | yalnızca eşleşen bağlantılar. Sorulmadan açılırlar                                                                                        |
| `--allow-write DIR`  | `APPDYNO_ALLOW_WRITE`     | bir aracın yazabileceği bir klasör daha. Değişken, `PATH` gibi birkaç tane alır                                                           |
| `--no-other-apps`    | `APPDYNO_NO_OTHER_APPS=1` | yapay zekâ yalnızca seçtiği uygulamaya dokunur. O yokken her uygulamayı ve ana ekranı kullanabilir. İki durumda da her ekran okunabilir   |
| `--no-home`          |                           | uygulamadan çıkaran tuşları ve Ayarlar'ı engeller                                                                                         |
| `--no-passcode`      | `APPDYNO_NO_PASSCODE=1`   | hiçbir cihaz parolası kaydetmez, kayıtlı olanla kilit açmaz                                                                               |
| `--toolsets`         | `APPDYNO_TOOLSETS`        | yalnızca bu [araç gruplarını](tools.tr.md#yalnızca-bazı-araçları-listelemek) listeler, `core,network,perf` gibi                           |
| `--locked`           |                           | CI ve paylaşılan Mac için: veri kaybettireni reddeder, yalnızca üç izin listesiyle başlar: bkz. [SECURITY](../../SECURITY.tr.md#--locked) |

Hiçbir şey önce bir kişiye sormaz. Bunların her biri neyi değiştirir:

| seçenek               | değişken                  | ne yapar                                                                                                                                                                           |
| --------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--ask`               | `APPDYNO_ASK=1`           | veri kaybettiren, projenin kendi betiklerini çalıştıran, bir isteği yeniden gönderen ya da cihazın gücüne dokunan işlemden önce bir kişiye sorar: bkz. [Ne sorar](approvals.tr.md) |
| `--allow-data-loss V` | `APPDYNO_ALLOW_DATA_LOSS` | `virtual` ile veri kaybettiren işlemler simulator'larda ve emulator'larda yapılır; telefonda reddedilir ya da `--ask` ile sorulur. `all` ile ya da seçenek yokken: her cihazda     |
| `--allow-power V`     | `APPDYNO_ALLOW_POWER`     | sistemin güç, acil durum ve silme denetimleri ile arama yapmak: `virtual` ile ya da seçenek yokken simulator'larda ve emulator'larda; `all` ile telefonlarda da                    |

Bir kişinin ayrıca izin verdikleri:

| seçenek                     | değişken                            | ne yapar                                                                                                                                             |
| --------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--allow-build`             | `APPDYNO_ALLOW_BUILD=1`             | bu Mac'te çalışan: sunucunun yazabildiği klasörlerde `manage_app build_and_run`, bir simulator'da `debug_app evaluate`, bir başlatmanın `DYLD_…` adı |
| `--allow-cloud`             | `APPDYNO_ALLOW_CLOUD=1`             | [BrowserStack'in ya da TestMu'nun](../guides/cloud-phones.tr.md) dakikayla ücretlenen bir telefonu                                                   |
| `--accept-install-warnings` | `APPDYNO_ACCEPT_INSTALL_WARNINGS=1` | bir Play Protect uyarısını geçer ve yanıtta aktarır                                                                                                  |
| `--no-install-consent`      | `APPDYNO_NO_INSTALL_CONSENT=1`      | tersi: telefonun kurulumda gösterdiği her soruyu bir kişi yanıtlar                                                                                   |

CI'da `virtual` kullanın. `--allow-power all` ile bir telefonun kapatma, acil arama ya da silme ekranındaki bir dokunuş yapılır. Onu yalnızca içinde ihtiyacınız olan bir şey bulunmayan bir test telefonunda verin. `--http` üzerinden kimseye sorulamaz: veri kaybettiren, betik çalıştıran ya da güce dokunan işlem, seçeneği verilmedikçe reddedilir; betikler için bu `--allow-build` seçeneğidir.

Nasıl davranır:

| seçenek                 | değişken                 | ne yapar                                                                                                               |
| ----------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `--silent`              | `APPDYNO_SILENT=1`       | bir kişi gerektiğinde ses çalmaz, macOS bildirimi göstermez                                                            |
| `--quiet`               | `APPDYNO_QUIET=1`        | bir cihazın Face ID, parola ya da satın alma beklediğini kimseye haber vermez. Yanıt yine söyler                       |
| `--share`               | `APPDYNO_SHARE=1`        | başka bir appdyno sürecinin tuttuğu cihazı kullanır                                                                    |
| `--takeover`            |                          | Android'de UI otomasyonunu tutan başka bir aracı durdurur                                                              |
| `--animations off`      | `APPDYNO_ANIMATIONS`     | bir Android cihaz kullanılırken animasyonlarını kapatır                                                                |
| `--no-fetch`            | `APPDYNO_NO_FETCH=1`     | simulator'ın iOS runner'ını bu Mac'te derler, hiç indirmez. Değişken, `demo`'nun örnek uygulama indirmesini de kapatır |
| `--pool-max N`          | `APPDYNO_POOL_MAX`       | pool'da boş cihaz yoksa bir tane daha yapar, bir platformdan en çok N tane                                             |
| `--measurements dir`    |                          | ölçümlerin saklandığı yer: söylemezseniz durum klasöründeki `measurements`                                             |
| `--trace-limit-gb N`    | `APPDYNO_TRACE_LIMIT_GB` | [saklanan trace'lerin](perf.tr.md#saklanan-traceler) kaplayabileceği yer, söylemezseniz 10                             |
| `--flight-seconds N`    | `APPDYNO_FLIGHT_SECONDS` | [uçuş kaydedicisinin](perf.tr.md#uçuş-kaydedicisi) ne kadarını tuttuğu, 20 ile 120 s arası                             |
| `--full-urls`           | `APPDYNO_FULL_URLS=1`    | bir zaman çizelgesinde isteğin sorgusunu da tutar. Gizli değerler gizli kalır                                          |
| `--proxy-address IP`    | `APPDYNO_PROXY_ADDRESS`  | ağ proxy'si, elle yönelttiğiniz bir cihaz için Mac'in bu adresini de dinler                                            |
| `--proxy-client IP`     | `APPDYNO_PROXY_CLIENT`   | oraya bağlanabilecek tek cihaz. `--proxy-address` onsuz reddedilir                                                     |
| `--http 127.0.0.1:PORT` |                          | stdio yerine [HTTP](#http-üzerinden) ile sunar. Hiçbir değişken onu açmaz                                              |

- iPhone iki proxy seçeneğine de gerek duymaz: Mac uygulaması onu [bir QR koduyla eşleştirir](network-sources.tr.md#wi-fi-üzerinden-bir-iphone).
- `--takeover` olmadan, cihazı tutan araç asla durdurulmaz. Hata onun adını ve onu durduracak komutu verir.
- `--pool-max`, `--locked` ya da `--allow-devices` altında hiçbir şey yapmaz.
- `--no-other-apps`'in Mac uygulamasında bir anahtarı da var: **Ayarlar › Genel › Diğer uygulamaları kullan**. Siz kapatana kadar açıktır ve bu Mac'teki her sunucu için geçerlidir. `--allow-apps` ile başlatılan bir sunucuda onun yerine o liste geçerlidir.
- `--ask`'ın da bir anahtarı var: **Ayarlar › Genel › Veri silmeden ya da derlemeden önce bana sor**. Siz açana kadar kapalıdır; `--ask` ile başlatılan bir sunucu, anahtar ne derse desin sorar.
- `--no-home`, x ve y ile verilen bir dokunuşun nereye gittiğini görmez. `--allow-apps` görür ve uygulamadan çıkaracak olanı reddeder.
- `--allow-urls` olmadan her deep link sorulmadan açılır. Arama yapan bir bağlantı telefonda reddedilir, `--ask` ile de kendisi iş yapan bir bağlantı sorar: bkz. [Soran bağlantılar](approvals.tr.md#soran-bağlantılar).

### İzin listesi yazmak

`--allow-devices` ve `--allow-urls` JavaScript düzenli ifadeleridir, metnin herhangi bir yerinde eşleşirler. Başını ve sonunu sabitleyin, yoksa istediğinizden fazlasını içeri alırlar:

| desen                               | neyi içeri alır                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------ |
| `'https://staging.example.com'`     | `https://staging.example.com.evil.test/` ve `evilapp://x?u=https://staging.example.com` da girer |
| `'^https://staging\.example\.com/'` | yalnızca o host. `/` adını bitirir                                                               |
| `'^emulator-5554$'`                 | o emulator                                                                                       |
| `'^emulator-'`                      | bütün emulator'lar                                                                               |

Boş bir liste her şeyi içeri alacağından sunucu onunla başlamaz. İkisinden biri ayarlanmamışken `"$A|$B"` gibi boş metinle eşleşen bir desenle de başlamaz.

### Yalnızca değişkeni olan ayarlar

Klasörler ve gizli değerler:

| değişken                    | neyi ayarlar                                                                                                                                 |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `APPDYNO_STATE_DIR`         | durum klasörü: `~/Library/Caches/appdyno`. Linux'ta `$XDG_STATE_HOME/appdyno` ya da `~/.local/state/appdyno`                                 |
| `APPDYNO_TRACES_DIR`        | trace'lerin yazıldığı yer: durum klasöründeki `traces`. `perf prune` başka bir klasöre dokunmaz                                              |
| `APPDYNO_TOOLS_DIR`         | indirilen araçların tutulduğu yer: `~/Library/Caches/appdyno/tools`. Linux'ta `$XDG_CACHE_HOME/appdyno/tools` ya da `~/.cache/appdyno/tools` |
| `APPDYNO_PERF_DIR`          | baseline'ların ve bütçelerin tutulduğu yer: çalışma klasöründeki `.appdyno/perf`, hub için ev klasörünüzdeki                                 |
| `APPDYNO_SECRETS=a,b`       | hiçbir zaman geri gösterilmeyen ve panoya konmayan değerler                                                                                  |
| `APPDYNO_SECRETS_FILE=path` | aynısı bir dosyadan, her satırda bir tane, içinde virgül olan bir değer için. Dosya okunamazsa sunucu başlamaz                               |
| `APPDYNO_HTTP_TOKEN`        | `--http`'nin istediği token, 32 karakter ya da daha uzun. Ayarlanmamışsa bir tane üretilir ve yazdırılır                                     |

Cihazlar ve build'ler:

| değişken                           | neyi ayarlar                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `APPDYNO_IOS_TEAM`                 | [iPhone runner'ını imzalayan](../guides/iphone.tr.md#bir-ekiple-imzalamak) Apple ekibi; `ios team`'in sakladığından önce gelir |
| `APPDYNO_IOS_PROFILE`              | o runner için bir provisioning profile, `APPDYNO_IOS_KEYCHAIN` ve `APPDYNO_IOS_KEYCHAIN_PASSWORD` ile                          |
| `APPDYNO_FULL_SIMULATORS=1`        | yeni simulator'ları ve emulator'ları [hafif](virtual-devices.tr.md#hafif-bir-simulator) değil tam yapar                        |
| `APPDYNO_KEEP_FEATURES=siri,sound` | yaptığı hafif cihazlarda o [özellikleri](virtual-devices.tr.md#özellikleri-tek-tek-açmak-ya-da-kapatmak) açık tutar            |
| `APPDYNO_EMULATOR_ARGS`            | `manage_simulator`'ın [başlattığı](virtual-devices.tr.md#bir-simulator-ya-da-emulator-başlatmak) bir emulator için seçenekler  |
| `APPDYNO_EMULATOR_FIRST_PORT`      | böyle bir emulator için denenecek ilk port: 5554                                                                               |
| `APPDYNO_KEEP_AGENT=1`             | sonraki başlangıç hızlansın diye Android ajanını telefonda bırakır: HyperOS'ta yaklaşık 6 s                                    |
| `APPDYNO_ANIMATION_WAIT=0`         | bir iOS dokunuşu uygulamanın animasyonlarının bitmesini beklemez                                                               |
| `APPDYNO_FAST_TAP=0`               | iOS runner'ı daha yavaş yoldan, XCUI ile dokunur. Yaklaşık iki kat uzun sürer                                                  |
| `APPDYNO_HOST_VIRTUAL=0`           | sanal bir Mac'in yüküne güvenir: bkz. [Yük neyi dışarıda tutar](perf.tr.md#yük-neyi-dışarıda-tutar)                            |
| `APPDYNO_NO_ANNOTATIONS=1`         | `test --no-annotations` ile aynı                                                                                               |

Paketinkinin yerine kendi build'iniz:

| değişken                      | neyi ayarlar                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------- |
| `APPDYNO_ANDROID_AGENT`       | Android ajanının `.apk` dosyası                                                 |
| `APPDYNO_IOS_PRODUCTS`        | bir simulator için derlenmiş iOS runner'ının ve `.xctestrun` dosyasının klasörü |
| `APPDYNO_IOS_DEVICE_PRODUCTS` | aynısı, bir telefon için                                                        |
| `APPDYNO_TRACE_PROCESSOR`     | Android'in trace'lerini okuyan `trace_processor_shell`                          |

### Sunucu ne zaman biter

İstemcisi stdin'i kapattığında ya da okumayı bıraktığında ve SIGTERM, SIGINT ya da SIGHUP ile biter. Bir cihazda değiştirdikleri o zaman geri döner, istemci onu öldürse bile. Bu 5 s kadar sürebilir; hemen ardından yapılan bir denetim değişmiş değeri okuyabilir.

### HTTP üzerinden

`--http`, bu Mac'te program başlatamayan bir istemci içindir. Siz vermedikçe kapalıdır ve yalnızca bu Mac'i dinler. Daha uzağı için sizin çalıştırdığınız bir tünel gerekir.

**Adresi ve token'ı bilen herkes cihazlarınızı kullanır** ve bir aracın yol aldığı yerlerde burada dosya okuyup yazar. Bir tane açmadan önce [Tarayıcıdaki istemciler](../guides/clients.tr.md#tarayıcıdaki-istemciler) bölümünü okuyun.

- Token başlıkta gider: `/mcp` üzerinde `Authorization: Bearer <token>`. Başlık alanı olmayan bir istemci `/mcp/<token>` kullanır, bu da tünelin loglarında görünür.
- Bir seçenekle değil `APPDYNO_HTTP_TOKEN` ile ayarlanır, çünkü seçenek `ps` çıktısında görünürdü.
- Bir seferde bir istemci: bir araç çağıran istemci, son çağrısından 10 dakika sonrasına kadar sunucuyu tutar. Başkası, onu adıyla anan bir 409 ile reddedilir.
- Başka bir sitenin `Origin`'ini taşıyan istek 403 ile reddedilir. Kopan bir bağlantı kendi çağrısını durdurur.
