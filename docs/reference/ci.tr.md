# CI ve sürümler

[English](ci.md)

`scripts/ci.sh` her denetimi sırayla çalıştırır ve ilk hatada durmaz: her adımın çıkış kodu ve süresi
`.ci/runs/<stamp>.json` dosyasına, çıktısı `.ci/logs/` altına gider. Betik herhangi bir adım başarısız olduğunda 1 ile, hiçbiri başarısız olmayıp
ölçüm yapan bir adım ertelendiğinde 3 ile çıkar, çünkü hiç çalışmamış bir adım başarılı sayılmaz. zsh ve `mise` ister: her adım `mise exec` altında çalışır; ama `mise` olmayan yerde, kendi Node'unu kuran bir CI job'ında olduğu gibi, `--smoke-android` suite'lerini o Node ile çalıştırır.

| adım                                                | ne                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| install, format, lint, lint-native, typecheck, unit | `pnpm install --frozen-lockfile`, prettier, eslint, native linter'lar (`scripts/lint-native.sh`), tsc, vitest (`--maxWorkers=2`)                                                                                                                                                                                                                                                                                                                                                       |
| agent                                               | Gradle: ajanın birim testleri, ajan, ağ probe'u, fixture uygulaması, onun release build'i, bundle'ı ve test APK'sı, ve push fixture'ı                                                                                                                                                                                                                                                                                                                                                  |
| build                                               | `pnpm build` (ajan derlendiyse onu da paketler)                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| fixture-install, device-functional                  | `--device <serial>` ile: fixture uygulaması ve push fixture'ı, sonra contract, smoke ve stdio suite'leri                                                                                                                                                                                                                                                                                                                                                                               |
| device-perf                                         | ölçüm doğruluğu suite'i (ölçüm yapan bir adım)                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| latency, regression-gate                            | `--nightly` ile: gecikme suite'i (`appdyno bench`, n = 30) ve kapı                                                                                                                                                                                                                                                                                                                                                                                                                     |
| runner-core                                         | iOS runner'ının Swift çekirdeği (`swift test`), Xcode'un olduğu yerde                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ios-build, ios-functional, ios-perf                 | `--ios <simulator id>` ile: runner, contract ve stdio suite'leri, perf doğruluğu                                                                                                                                                                                                                                                                                                                                                                                                       |
| iphone-build, iphone-functional                     | `--iphone <UDID>` ile: telefonlar için runner, iPhone suite'leri (imzalama değişkenleri)                                                                                                                                                                                                                                                                                                                                                                                               |
| ios-build, fixture-release                          | `--all-on <simulator id>` ile, suite'lerinden önce: runner, sonra dSYM'iyle birlikte strip edilmiş Release fixture `.ci/fixture-release` içinde, suite'lere `APPDYNO_IOS_RELEASE_BUILD` ile bildirilir; `crashes` bir simulator'da ona ihtiyaç duyar. İşleminin adı `FixtureRelease`'dir: macOS bir işlemin bir türden çökmesinin günde 25 kadar raporunu tutar ve Debug fixture'ın bir günlük taramalardaki çökmeleri bunları bitirir. Başarısız olan bir build adımı başarısız kılar |
| her dosya için bir adım                             | `--all-on <serial>` ile: o cihazın alabildiği her suite                                                                                                                                                                                                                                                                                                                                                                                                                                |
| soak-fixture, soak                                  | `--release-evidence` ve `--all-on` ile: fixture yeniden, sonra o cihazda 30 dakika soak, bir iPhone'da değil                                                                                                                                                                                                                                                                                                                                                                           |
| fixture-install, smoke-android, smoke-summary       | yalnızca `--smoke-android <serial>` ile, yukarıdaki adımların hiçbiri olmadan: fixture, Android smoke'unun suite'leri, onun `device-summary.md` dosyası                                                                                                                                                                                                                                                                                                                                |

**Hangi suite nerede çalışır.** Hiçbir cihaz suite'i kendiliğinden çalışmaz: her biri bir değişkene bağlıdır ve bir çalıştırmanın alması gereken her birinin adı verilmelidir.

| nerede                                                                     | ne çalışır                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.github/workflows/ci.yml`, `main`'e bir push'ta ya da bir pull request'te | lint, tipler, birim testleri, ajanın birim testleri ve build'i, runner'ın çekirdeği ve simulator smoke'u: `ios`, `keys`, `views.simulator`, `flows-ci` suite'lerinden 22 durum; Linux'ta birim testleri ve Android smoke'u: tamamıyla `android`, `keys`, `flows-ci`, `run-report`. Başka cihaz suite'i yok, bu yüzden onların bozulması yalnızca aşağıdakilerde görülür      |
| `scripts/ci.sh`, seçeneksiz                                                | aynısı, bu Mac'te; simulator smoke'u hariç, onu `node scripts/sim-smoke.mjs` çalıştırır                                                                                                                                                                                                                                                                                      |
| `--device <serial>`                                                        | `android`, `smoke`, `mcp-stdio`, sonra `perf`                                                                                                                                                                                                                                                                                                                                |
| `--ios <simulator id>`                                                     | `ios`, `mcp-stdio`, sonra `ios-perf`                                                                                                                                                                                                                                                                                                                                         |
| `--smoke-android <serial>`                                                 | `android`, Spotlight durumu dışında `keys`, `flows-ci` ve `run-report`, tek bir çalıştırmada, sonra `.ci/smoke-android` içinde `device-summary.md`; yukarıdaki adımların hiçbiri olmadan                                                                                                                                                                                     |
| `--iphone <UDID>`                                                          | `iphone`, `iphone-mcp`, `iphone-logs`. `APPDYNO_IPHONE_FIXTURE_APP` ister ve o olmadan başlamayı reddeder: fixture olmadan ölçümleri atlanır ve adım geçmiş görünürdü. iOS 27'de runner hazır olmalıdır, bir imzalama değişkeniyle ya da bir kez `appdyno ios build` ile: hiçbiri yoksa telefon üzerine hiçbir şey kurulmadan sürülür                                        |
| `--all-on <serial>`                                                        | o cihazın değişkenini okuyan her dosya, her biri bir adım, böylece kimsenin onları hatırlaması gerekmez: Android'de 74, bir simulator'da 66, bir iPhone'da 35; iPhone'a önce `APPDYNO_IPHONE_FIXTURE_APP` kurulur                                                                                                                                                            |
| yalnızca adı verildiğinde, her biri kendi kapısıyla                        | `apple-watch`, `certificate`, `hub-clients-dock`, `hub-look`, `hub.clients`, `hub.connect`, `hub.connect.sim`, `hub.driving`, `hub.paths`, `hub.pool`, `hub.room`, `hub.shared`, `iphone-pair.lan`, `mirror.pair`, `netpane-look`, `netpane-messages`, `netpane-shared`, `pool`, `several-devices`, `soak`, `trace-temp`, `views-pane`: değişkenleri her dosyanın başındadır |

`--all-on` cihazın türünü kendisine verilen kimlikten alır ve ondan başka hiçbir şey istemez. Sahibi olduğunuz bir cihaza ulaşabilenleri çalıştırır, bu yüzden ona yalnızca kendi cihazınızı verin: suite'leri fixture'ı kurar, çökertir ve sıfırlar, bazıları da ayarları değiştirip geri koyar.

Her testi atlayan bir vitest çalıştırması 0 ile çıkar, bu yüzden bir adım çalıştırmanın bildirdiğini okur. `--device`, `--ios` ya da `--iphone` ile adı verilen ve hiçbir şey çalıştırmayan bir suite başarısızlıktır, adımında 3 çıkış koduyla. `--all-on` altında böyle bir dosya `none` okur ve hiçbir şeyi başarısız kılmaz, çünkü bir tarama kendine ait ayrı bir kapısı olan dosyaları da alır ve log neyin atlandığını adıyla söyler; çalışıp başarısız olan bir dosya ise çalıştırmayı yine başarısız kılar.

**Simulator smoke'u.** `ci.yml`'in `sim-smoke` job'ı `node scripts/sim-smoke.mjs` komutunu GitHub'ın barındırdığı macOS runner'ında, imajının seçtiği Xcode ile çalıştırır: bir pull request'te, `main`'e ya da bir `ci-trial/**` dalına yapılan push'ta, Actions sekmesinden elle ve bir sürümün kapısında. Script kendi simulator'ını oluşturur, o Xcode'un SDK'sının iOS runtime'ında adı yalın olan en yeni iPhone'u, penceresiz başlatır, runner'ı ve fixture'ı derler, durumlarını çalıştırır ve ne olursa olsun simulator'ı siler. Durumlar 22 tanedir, script'te adlarıyla yazılıdır ve dört suite'ten gelir: `ios.test.ts` içinden okumalar, dokunuşlar, yazma, bir uyarı ve durmadan hareket eden bir ekranda durulma, `keys.test.ts` içinden ok tuşları, kısayollar ve odağı bırakan bir alana yeniden yazılan metin, `views.simulator.test.ts` içinden SwiftUI, UIKit, bir web görünümü ve gizli bir alan, `flows-ci.test.ts` içinden de derlenmiş komut satırıyla yeniden oynatılan flow'lar. Uzun durumlar, tek bir iOS'un kendi sözcüklerine bağlı olanlar ve simulator'ın yardımcılarını kanıtlayanlar `scripts/ci.sh --ios` ile `--all-on`'da kalır. Çalışmayan bir durum onu çıkış kodu 3 ile başarısız kılar. Durumlardan sonra kütüphanenin [Vitest örneğini](../examples/vitest/README.tr.md) aynı simulator'da, build ettiği paketin npm'in kurduğu gibi yerleştirildiği kendine ait bir projede çalıştırır: testleri cihazı bir fixture'da açar ve bir flow'u `runTests` ile, durumların çalıştığı runner'la çalıştırır. Özet kaçının geçtiğini söyler; başarısız olan bir test job'ı başarısız kılar, çalışmayan biri de çıkış kodu 3 ile.

Durumlardan önce script, simulator'ın yardımcılarının yanıt verip vermediğini `doctor`'a bir kez sorar. GitHub'ın runner'ında 2026-11-16'da Xcode 26.6 ile yanıt vermediler: orada bir simulator için HID servisi yoktur. 60 s içinde bitmeyen bir `doctor` kesilir ve özet bunu söyler. Durumlar o zaman yalnızca runner ile, `APPDYNO_SIM_DIRECT=off` altında çalışır, böylece hiçbir durum bir yardımcıyı beklemez; nedenini de `APPDYNO_SIM_NO_DIRECT` taşır: `ios.test.ts` içinde yardımcıların yolunu kanıtlayan bir test orada atlanır ve bunu söyler, çünkü yardımcıların yerine runner'ın yaptığı onlar hakkında hiçbir şey kanıtlamaz. Elle verilen `APPDYNO_SIM_DIRECT=off` smoke'u bir Mac'te de böyle çalıştırır. Hiçbir şey ölçmez, çünkü barındırılan bir runner'ın süreleri bir Mac'inkiler hakkında bir şey söylemez. Geriye job'ın her denemesi için bir artifact kalır, `sim-smoke-attempt-1` ve sonrakiler; böylece yeniden çalıştırılan bir job önceki denemenin log'larını kendininkilerin yanında tutar; her biri 30 gün tutulur: vitest'in yazdığı haliyle `report.json` ve cihazı, işletim sistemini, Xcode'u ve tarihi [test edilen sürümlerin](tools-tested.tr.md#test-edilen-sürümler) sütunlarıyla, girdinin ve okumaların izlediği yolu, öyle olduğunda nedeniyle birlikte `runner only` olarak, her suite'in sayılarını ve saniyelerini de veren `device-summary.md`; yanlarında, başarısız olan her durum için simulator ekranının resmi ve runner'ın kendi xcodebuild log'u, durum başarısız olduğu anki haliyle ve durumun adıyla. Job yalnızca okuyan bir token ister, hiçbir şey yayımlamaz ve önbellek tutmaz. Bir `ci-trial/**` dalında Linux job'ları onun yanında çalışır, Mac'in öbür job'ı çalışmaz. Bir Mac'te aynı komut onu `pnpm build`'den sonra çalıştırır.

**Android bunun içinde değildir.** Bu job'ın aldığı runner bir Apple silicon sanal makinesidir ve GitHub orada iç içe sanallaştırma sunmaz, bu yüzden bir Android emulator'ı onda başlayamaz. Android smoke'u aşağıda, GitHub'ın Linux runner'ında çalışır; öbür Android suite'leri bir Mac'te, `scripts/ci.sh --device` ve `--all-on` ile çalışır.

**Linux'ta.** `ci.yml`'in iki job'ı GitHub'ın Ubuntu 24.04 runner'ında çalışır: her pull request'te, `main`'de, bir `ci-trial/**` dalında ve bir sürümün kapısında. Runner adıyla seçilir, `ubuntu-latest`'e bırakılmaz: job'lar denenirken o, 24.04'ten 26.04'e geçip geri döndü ve 26.04'te üç test, imajın kendi araçları yüzünden başarısız olur. Her birinde görülen ve yalnızca çıkarsanan:

- `runner-shared`, "ends the DTServiceHub a simulator's killed xcodebuild left to launchd": yerine geçen, başka bir adla bağlanmış `/bin/sleep`, ilk bakıldığında çalışmıyordur. Çıkarsanan: 26.04'ün Rust ile yazılmış coreutils'i ne yapacağını çağrıldığı addan seçer.
- `proxy`, "takes a host whose client refuses its certificate by its host from then on": ret, appdyno'nun sertifikasını kabul etmeyen bir bağlantı olarak değil, TLS el sıkışmasından sonra istek olmadan biten bir bağlantı olarak alınır. Çıkarsanan: 26.04'ün curl'ü ve OpenSSL'i reddedilen bir el sıkışmayı, buranın okuduğu uyarı olmadan bitirir.
- `proxy`, "says a connection the app ended after its handshake with no request": tek bir bağlantı yapılan yerde böyle iki bağlantı sayılır. Çıkarsanan: aynı neden.

`linux-unit` orada lint'i, tipleri, birim testlerini ve build'i çalıştırır; Android'i Linux'tan süren bir kişinin elindeki gibi.

**Android smoke'u.** `android-smoke` job'ı KVM altında, penceresiz, sessiz, snapshot olmadan ve yazılımla çizerek bir Android 14 emulator'ı açar, x86-64 üzerinde API 34. Ajanı, ağ probe'unu ve fixture'ı derler ve `scripts/ci.sh --smoke-android emulator-5554` komutunu çalıştırır: simulator job'ının Android ikizleri, tek bir çalıştırmada. Bunlar tamamıyla `android.test.ts`, yani contract suite'i; `keys.test.ts`; derlenmiş komut satırıyla yeniden oynatılan flow'lar, `flows-ci.test.ts`; ve videolarıyla bir çalıştırmanın raporu, `run-report.test.ts`. Contract suite'inin kendini atlayan bir testi job'ı başarısız kılar, çünkü çalışmayan bir test onun hakkında hiçbir şey kanıtlamaz; çalıştırmanın hiçbir şey çalıştırmayan bir suite'i de öyle: adımı 3 ile çıkar, onunla `scripts/ci.sh` de 1 ile. Bir sürüm bu job'ı bekler; bu yüzden SDK'nın paketlerinin ya da Gradle'ın derlediklerinin gerektirdiklerinin başarısız olan bir indirmesi, bir deponun tek bir runner'daki kesintisinde olduğu gibi, nedenini söyleyen bir uyarıyla 30 saniye sonra bir kez daha denenir; başarısız olan bir build denenmez.

- **İmaj** `default`'tur, Google'ın uygulamalarından hiçbiri yoktur. Bir runner'da Google imajının arama uygulaması arka planda SIGILL ile öldü ve sistemi de beraberinde götürdü; smoke'un hiçbir suite'i Google'ın bir uygulamasını istemez. Dışarıda bırakılan tek durum, Google'ın arama uygulamasını açan `keys.test.ts`'in Spotlight durumudur; o, onu içeren bir imajda `--all-on` ile bir Mac'te çalışır.
- **Emulator'ın Linux'ta istedikleri:** KVM; `-no-audio` ne derse desin QEMU'sunun bağlı olduğu PulseAudio kütüphanesi `libpulse0`; ve `avdmanager` ile emulator için tek bir AVD klasörü, `ANDROID_AVD_HOME`. `appdyno doctor` her birini söyler.
- **Tuttukları:** hiçbir şey. Job yalnızca okuyan bir token ister, hiçbir şey yayımlamaz ve simulator job'ı gibi önbellek tutmaz. Denemelerinde SDK'nın paketleri, aralarında emulator ve imajı, 28 ve 33 saniyede geldi; Gradle yaklaşık 33 saniyede başlayıp derlediklerinin gerektirdiklerini buldu ve emulator 26 ile 41 saniye arasında açıldı: aynı baytların bir önbelleği bunu iyileştirmezdi. Bütün bir çalıştırma 14 ile 16 dakika sürdü.
- **Bıraktığı**, çalıştırmanın 30 gün saklanan `android-smoke` artifact'idir: `smoke-android/` içinde `device-summary.md` ve yanında başarısız olan her durum için, durumun adıyla, emulator'ın ekranının başarısız olduğu andaki resmi; vitest raporu ve `scripts/ci.sh`'ın log'ları, emulator'ın log'u ve logcat'i. Özette [denenen sürümlerin](tools-tested.tr.md#test-edilen-sürümler) sütunlarında emulator'ın modeli, Android'i, Xcode için `none` ve tarih, sonra commit, host ve emulator'ın sürümü, her suite'in sayıları ve saniyeleri vardır.
- **Elle**, Actions sekmesinden `real_app` işaretlenince, ardından Wikipedia'nın kendi uygulamasını Wikimedia'nın yayımladığı gibi, sha256'sına bağlı tutarak kurar ve onda `device-tests/real-apps/wikipedia.flow` dosyasını çalıştırır. Hiçbir push ve hiçbir sürüm onu çalıştırmaz.

**Hak edene kadar zorunlu değil.** `android-smoke` her pull request'te çalışır; simulator job'ı nasıl başladıysa öyle, `main`'de art arda 20 çalıştırmayı geçene kadar orada zorunlu bir denetim değildir. Bir sürüm onu baştan ister: bkz. [Sürüm](#sürüm).

**Mirror.** `device-tests/mirror.simulator.test.ts` ve `mirror.android.test.ts`, aynı değişkenlerle,
headless çalışır. `APPDYNO_MIRROR_WINDOW=1` tek gerçek pencereyi ekler, pencere hemen ardından kapanır. `APPDYNO_MIRROR_ROTATE=1` simulator'ı yayınının altında döndürür, bunun için runner gerekir. `APPDYNO_MIRROR_RESTART=1` adı verilen simulator'ı penceresinin altında kapatıp yeniden başlatır, `APPDYNO_MIRROR_RESTART_AVD=<avd>` da adı verilen emulator'ı yayınının altında öldürür ve o AVD'yi `manage_simulator`'ın yoluyla başlatır: her biri, sahibi olduğunuz bir cihazın baştan bir açılışına mal olur. Şunlar için bir kişi gerekir
ve hiçbir suite bunları yapmaz: bir yayın sırasında telefonun kablosunu çıkarmak; parolalı bir telefonun kilidini açmak; PIN ile kilitli bir Android telefon, burada `DEVICE_LOCKED` yalnızca bir emulator'da kanıtlandı, çünkü hiçbir suite bir kişinin telefonuna PIN koymaz; Mac'i uyutup uyandırmak;
ses çıkaran ve bir bildirim gönderen, penceresiz bir `ask_person`; bir pencerede, sesiyle bir `ask_person`; bir
iPhone'da, yayın sırasında kamera ya da bir arama, bir yayını tutan Device Hub ve parolayla kilitli bir telefon; bir kişinin
tıkladığı bir pencereye yazmak, çünkü bir testin penceresi klavyeyi hiç tutmaz.

`device-tests/mirror.iphone.test.ts` (`APPDYNO_IPHONE_UDID`) derlenmiş olandan çalışır, çünkü yayının thread'i
kaynaklardan başlayamaz: önce `pnpm build`. Her dokunuştan önce ekranı okur. `APPDYNO_MIRROR_WIFI=1` onu ağ üzerinden, Wi-Fi için eşleştirilmiş ve adresi `APPDYNO_IPHONE_ADDRESS` olan bir telefonda çalıştırır.

**Soak.** `device-tests/soak.test.ts`, kütüphane üzerinden, bir programın sürdüğü gibi, tek bir cihazda yarım saat boyunca tek bir oturum tutar. Her döngü fixture'ın ekranlarını tohumunun karıştırdığı bir sırayla alır: ekran ve ham ağacı, doldurulup gönderilen bir form, bir listenin dokunuşları ve `until` ile `swipe_screen`, yanıtlanan bir diyalog, yataya dönüş ve geri, web görünümünün okunması ve içinde bir betiğin çalıştırılması, iOS'ta kayan bir afişin altındaki kopyalar, dokunuşun ya da bir sonraki okumanın bildirmesi ve `launch_app`'in geri alması gereken bir crash, ve cihazın ajanının, appdyno'nun durum dosyasının tuttuğu pid ile oturumun altında sonlandırılması: iOS runner'ının xcodebuild'i ya da bir Android cihazdaki ajan. Başka hiçbir sürece ve başka hiçbir cihaza dokunmaz. Her çağrının aracı, kodu ve süresi saklanır ve her toparlanma sayılır: başlatılan ajanlar, bir diğerinin yerini alan her biri, bir crash'ten ve bir başarısızlıktan sonraki açılışlar. Android'de dokunuşun bildirdiği bir crash'i sistem geri alır, uygulamayı göreviyle yeniden başlatır; böylece bir sonraki okuma ve `launch_app` onu önde bulur. 2026-11-15'te her birinde 30 dakika, tohum 20261115 ile çalıştı: iOS 26.5'te bir iPhone 17 simulator'ı, hiçbiri başarısız olmayan 1312 çağrı, sonlandırılan 41 runner ve 41 crash'in her biri toparlandı; Android 15'te bir Pixel 8 emulator'ı, hiçbiri başarısız olmayan 2900 çağrı, sonlandırılan 100 ajan ve 100 crash'in her biri toparlandı.

`APPDYNO_SOAK_DEVICE`, üzerinde fixture olan bir simulator'ı, bir emulator'ı ya da bir Android telefonu adlandırır; fixture, cihaz suite'lerinin derlediği gibi derlenmiş olmalıdır: `CODE_SIGNING_ALLOWED=NO` ile yapılmış bir iOS build'inin web görünümü başka bir adla listelenir ve `inspect_app` orada hiçbirini bulmaz. `APPDYNO_SOAK_MINUTES` süreyi ayarlar (30), `APPDYNO_SOAK_SEED` bir sırayı yeniden oynatır, `APPDYNO_SOAK_OUT` raporun yazıldığı yerdir (yoksa geçici bir klasör), `APPDYNO_SOAK_MIN_RATE` da başarılı olması gereken çağrıların payıdır (99).

```sh
APPDYNO_SOAK_DEVICE=<id> APPDYNO_SOAK_MINUTES=60 pnpm test:device device-tests/soak.test.ts
```

`soak.json` her çağrıyı tutar, `soak.md` de önce okunacak olanı: başarı oranı, her aracın p50 ve p95'i, bilerek konulan her hata ve bildirilip bildirilmediği, toparlanmalar, aracının medyanının 3 katından yavaş her çağrı, başarısızlıklar ve host sürecinin başta ve sondaki belleği. Isınma ve bilerek konulan hatalar orana ve sürelere girmez. O oranın altında ya da gerektiği gibi bildirilmeyen bir hatada başarısız olur.

**Sürüm kanıtı.** `scripts/ci.sh --release-evidence --all-on <serial>`, bir sürümün tutulduğu şeyi, her çalıştırmada bir cihaz olmak üzere üretir. Commit edilmemiş bir değişiklik içeren bir ağaçta başlamayı reddeder, çünkü başka bir kodun çalıştırılması bir commit hakkında hiçbir şey kanıtlamaz; yazılımla çizen (SwiftShader) bir emulator'da da başlamaz, çünkü onun kareleri ve açılışları bir telefonunki değildir: o `-gpu host` ile açılır. Nasıl çizdiğini söylemeyen, yani adb'nin ulaşamadığı ya da `GLES:` satırı olmayan bir emulator da reddedilir. `--smoke-android` ile birlikte kullanılmaz, çünkü o cihazlardan önceki adımların hiçbirini çalıştırmaz. Bir Android cihazındaki her çalıştırma, SDK'nın `platform-tools` klasöründe de `PATH` üzerinde de adb yoksa ilk adımından önce biter. `--all-on`'un çalıştırdığı her adımı çalıştırır, fixture'ı cihaza yeniden koyar ve bir iPhone dışında onun üzerinde 30 dakika soak çalıştırır. Sonra çalıştırmayı `docs/reference/evidence/<version>.json` dosyasına yazar: commit'in tamamı, cihazın modeli ve OS'u, Xcode, macOS ve Node, her adımın çıkış kodu, her suite'in sayıları ve başarısızlıkları, soak'un oranı ve süresi. Hiçbir seri numarasını ve bu Mac'in hiçbir yolunu adlandırmaz. Aynı commit'te başka bir cihazın çalıştırması ona eklenir, aynı cihazın yeniden çalıştırması onun yerini alır, başka bir commit'teki çalıştırma dosyayı baştan başlatır. `node packages/appdyno/scripts/release-evidence.mjs show` onu bir sayfa olarak yazdırır.

**Gerileme kapısı** (`scripts/ci-gate.mjs`): her işlemin p50'si, `.ci/history.jsonl` içindeki son beş
başarılı çalıştırmanın medyan p50'sine karşı; %20 ve 10 ms'den fazla yavaşlama ya da başarısız herhangi bir işlem
çalıştırmayı başarısız kılar. Her çalıştırma geçmişe commit'i, ortamı (host ve cihaz yükü,
GPU modu) ve sayılarıyla eklenir; başarısız bir çalıştırma saklanır ama asla baseline olmaz.

**Paylaşılan bir makinede**: ölçüm yapan bir adım (device-perf, ios-perf, latency), appdyno'nun her ölçümü gibi, appdyno'nun
host kapısı altında Mac'i yalnız kullanır: başka bir appdyno süreci ölçerken ya da flow dosyalarını ölçmeden çalıştırırken
bekler, log'u kimi beklediğini söyler. Host 5 dakikadan uzun meşgul kalırsa hiçbir şey ölçmez ve ertelenir, log'uyla bir
`skip` satırı yazar, çalıştırma da 3 ile çıkar. Bir cihaz hiçbir zaman varsayılan olarak seçilmez: onu `--device` belirtir.

```sh
scripts/ci.sh                                      # cihaz yok
scripts/ci.sh --device emulator-5580               # + cihaz suite'leri
scripts/ci.sh --device emulator-5580 --nightly     # + gecikme geçmişi ve kapı
scripts/ci.sh --ios <simulator id>                 # + iOS simulator'ı
scripts/ci.sh --iphone <UDID>                      # + iPhone (APPDYNO_IOS_PROFILE, _KEYCHAIN, _KEYCHAIN_PASSWORD, APPDYNO_IPHONE_FIXTURE_APP)
scripts/ci.sh --all-on <serial>                    # + o cihazın alabildiği her suite
scripts/ci.sh --release-evidence --all-on <serial>  # + bir soak, bu sürümün yayımı için saklanır
```

## Kendi pipeline'ınızda flow'lar

`appdyno test`, bir pipeline'ın işleri olarak çalışmak için yapılmıştır. Her iş flow'ların bir parçasını çalıştırır, son bir iş parçaları tek bir kararda birleştirir, pull request metni de sizin adımınızın yazacağı bir dosyadır:

```sh
appdyno test flows/ --shard 2/4 --artifacts part-2             # dört işin her birinde, kendi numarasıyla
appdyno test merge part-1 part-2 part-3 part-4 --out report    # son bir işte, dört klasör indirilmiş olarak
```

Birleştirme `report/timings.json` dosyasını bırakır. Ana dalın son çalıştırmasınınkini işlerin alabileceği bir yerde tutun ve her birine `--timings timings.json` olarak verin: parçalar o zaman süreye göre dağıtılır ve her biri ötekiler kadar sürer.

Her iş, geçse de geçmese de klasörünü yüklesin, çünkü son işin gereksindiği şey başarısız bir parçanın klasörüdür. Bir parça başarısız olduysa ya da eksikse son iş başarısız olur. `report/pr.md`, pull request'e yazılacak metindir; `report/junit.xml` ise her hatanın görüntüsünü, komutun çalıştığı klasörün altındaki yoluyla adlandırır. appdyno hiçbir yere bir şey göndermez ve yüklemez. Her dosyanın ne tuttuğunu [Flow'lar](../guides/flows.tr.md#bir-çalıştırmanın-raporu) söyler.

### GitHub'ın Linux runner'ında bir Android emulator'ı

`android-smoke`'un suite'lerinden önce attığı adımlar, onların yerinde sizin uygulamanız ve flow'larınızla, appdyno 1.4.0'dan itibaren. Her action, bu deponun sabitlediği gibi commit'iyle sabitlenmiştir.

```yaml
name: android-flows
on: [pull_request]
permissions:
  contents: read
jobs:
  flows:
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    env:
      IMAGE: system-images;android-34;default;x86_64
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version: 22
      # emulator için KVM ve QEMU'sunun onsuz açılmadığı PulseAudio kütüphanesi
      - run: |
          echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules
          sudo udevadm control --reload-rules
          sudo udevadm trigger --name-match=kvm
          sudo apt-get update -qq && sudo apt-get install -y -qq libpulse0
      # avdmanager ile emulator için tek bir AVD klasörü: ikisi de varsayılan olarak başka yerlere bakar
      - run: |
          for d in cmdline-tools/latest/bin platform-tools emulator; do echo "$ANDROID_HOME/$d" >>"$GITHUB_PATH"; done
          echo "ANDROID_AVD_HOME=$RUNNER_TEMP/avd" >>"$GITHUB_ENV"
          mkdir -p "$RUNNER_TEMP/avd"
      - run: |
          yes | sdkmanager --install emulator "$IMAGE" >/dev/null
          echo no | avdmanager create avd --name ci --package "$IMAGE" --device pixel_6
          nohup emulator -avd ci -port 5554 -no-window -no-audio -no-boot-anim -no-snapshot \
            -gpu swiftshader_indirect >"$RUNNER_TEMP/emulator.log" 2>&1 &
          until [ "$(timeout 10 adb -s emulator-5554 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do
            sleep 5
          done
      - run: adb -s emulator-5554 install -r -g app/build/outputs/apk/debug/app-debug.apk
      - run: npx -y appdyno test flows/ --device emulator-5554 --artifacts report
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        if: ${{ !cancelled() }}
        with:
          name: flows
          path: report
```

İmajda Google'ın uygulamalarından hiçbiri yoktur; birini isteyen bir flow onun yerine `google_apis` ister, onun arama uygulaması bir runner'da arka planda ölmüştür. `appdyno doctor --serial emulator-5554` host'ta neyin eksik olduğunu söyler. Yalnızca GitHub'ın x86-64 üzerindeki Ubuntu 24.04'ü ve 26.04'ü denendi.

## Sürüm

Bir tag yayımlar, başka hiçbir şey yayımlamaz. `.github/workflows/release.yml`, `v1.2.3` üzerinde çalışır: kapı olarak `ci.yml` ve içindeki simulator smoke'u ile Android smoke'u, böylece commit'i bunlardan birinde başarısız olan bir tag hiçbir şey yayımlamaz; sonra tag'in `packages/appdyno/package.json` içindeki sürüm olduğunun denetimi, derlenen ajan ve paket, `scripts/build-runner.mjs` ile derlenip zip'lenen ve sha256'sı pakette adı geçen simulator runner'ı, derlenip çalıştırılan masaüstü eklentisi, Mac uygulaması, kapıdan `device-summary.md` ve `device-summary-android.md` olarak alınan iki smoke'un özetleri, simulator'ınki son denemesinin, `SHA256SUMS`, disk imajı ve masaüstü eklentisi için bir derleme provenance'ı, `npm publish --provenance --access public` ve disk imajı, masaüstü eklentisi, simulator runner'ının zip'i, cask, appcast, `device-summary.md`, `device-summary-android.md` ve `SHA256SUMS` ile bir GitHub sürümü. Sürüm notları geri alınamayan her şeyden önce yazılır; sonraki bir adım başarısız olduktan sonra yeniden çalıştırılan bir çalışma sürümü npm'de bulur ve GitHub sürümüne geçer. Actions sekmesinden elle çalıştırılan `release.yml` bir provadır: kapı, imzalanıp noter onayından geçmiş Mac uygulaması ve masaüstü eklentisi, açıp bakmak için çalışmayla birlikte 3 gün tutulur; hiçbir şey yayımlanmaz ve hiçbir şey için provenance kaydedilmez.

Sürüm herkese açık olunca `tap` job'ı onun cask'ını Homebrew tap'ine, [fatihcimen/homebrew-appdyno](https://github.com/fatihcimen/homebrew-appdyno) deposuna koyar; `brew install --cask fatihcimen/appdyno/appdyno` oradan kurar. `appdyno.rb` ve `SHA256SUMS` dosyalarını sürümden alır ve `scripts/homebrew-tap.sh`, sha256'sı `SHA256SUMS`'ın adlandırdığı olmayan bir cask'ı reddeder. Cask'ı `Casks/appdyno.rb` olarak yazar, tag'in commit'inin yazarı adına `appdyno <version>` olarak commit eder ve tap'in deploy key'iyle push eder; bu anahtar yalnızca bu job'a ve yalnızca bir tag'de verilir. O cask'ı zaten tutan bir tap olduğu gibi bırakılır, böylece push'u başarısız olduğunda job tek başına yeniden çalıştırılabilir. Bir prova cask'ı kendi çalışmasından alır, onu aynı şekilde kendi `SHA256SUMS`'ına bağlı tutar ve bir tag'in ne yazacağını yazdırır; hiçbir şey push edilmez.

Kapının yanında `checks` job'ı, bir Linux runner'ında deponun geçmişiyle, tag'in commit'ini ondan önceki sürüme bağlı tutar. `node packages/appdyno/scripts/catalog-diff.mjs`, [Araçlar](tools.tr.md#her-araç) sayfasındaki her aracın tablosunu bu sürümün altındaki en yeni sürüm tag'indekiyle karşılaştırır. Bir araç, bir girdi ya da bir girdinin aldığı bir değer ekleyen bir yama sürümü hiçbir şey yayımlamaz; bunlardan birini çıkaran ya da bir girdiyi zorunlu kılan, major olmayan bir sürüm de. Bir prova bulduğunu söyler ve devam eder.

Sürüm notları, changelog'un `## <version> - YYYY-MM-DD` başlığı altındaki bölümüdür ve onları `node packages/appdyno/scripts/release-notes.mjs` yazar; iki dilin changelog'unda da bu başlık tarihiyle bulunmalıdır. Başlığında tarih olmayan bir sürümün tag'i hiçbir şey yayımlamaz, bir prova da bunu söyler ve devam eder.

`checks` job'ı `node packages/appdyno/scripts/release-evidence.mjs check` komutunu da çalıştırır; bu komut bu sürümün kanıtını ister: bir simulator'ın ve bir Android cihazının taraması, her birinin aldığı her suite ve hiçbiri başarısız değil, ve her birinin %99 ya da daha yükseğe bağlı tutulan 30 dakika ya da daha uzun bir soak'u. Hiçbir şey çalıştırmayan bir suite, meşgul bir host'ta ertelenen de, reddedilir; hiçbir sürüm cihazının açmadıkları dışında: `flutter` ve `fold`, bir simulator'da `clipboard.simulator`, Android'de ayrıca `mirror.window.android`. Her çalıştırma cihazlardan önceki adımları adlarıyla ve her biri geçmiş olarak içerir: `install`, `format`, `lint`, `lint-native`, `typecheck`, `unit`, `agent`, `build`. Hepsi denetimin kendisinin çalıştığı andan önceki 7 gün içinde çalıştırılmıştır; ölçü commit'in tarihi değil, saattir: tag, iki çalıştırmadan eskisinin ardından 7 gün içinde push edilir, ve bundan sonra yeniden çalıştırılan bir sürüm job'ı, cihazlar yeniden çalıştırılana kadar reddedilir. Çalıştırma tag'lenen commit'te ya da o zamandan beri yalnızca `docs/`, `site/`, changelog'lar ve README'lerde değişiklik olan daha önceki bir commit'te yapılmıştır. `docs/` içinden, bir cihaz suite'inin okuduğu şey kod sayılır: `docs/examples/` ve `docs/images/social.png`. Sürüm onu `release-evidence.md` olarak ekler. Yani bir sürüm şöyle çıkar: sürüm yükseltilir ve changelog başlığı tarihlenir, commit edilir; bir simulator'da ve bir Android emulator'ında `--release-evidence`; kanıt commit edilir; tag. Denetim, kimsenin cihazlarda çalıştırmadığı bir tag'i ve çalıştırması başka bir kodun olan bir tag'i durdurur. Elle yazılmış bir dosyayı durdurmaz: aceleye karşı bir kapıdır.

Bir sürüm şunlara dayanır:

- Depo herkese açıktır. npm, paket herkese açık olsa bile özel bir depodan provenance üretmez ve `appdyno update` provenance'ı olmayan bir sürümü reddeder.
- `packages/appdyno/package.json` içindeki `repository` onunla, büyük-küçük harf dahil, eşleşir. npm bunu yayımlarken denetler, `update` de her sürümü o adrese bağlı tutar, bu yüzden başka yerde derlenmiş bir sürüm reddedilir.
- npm yayımlamayı paketin güvenilir yayımcısı olarak `release.yml`'den kabul eder, başka hiçbir yoldan değil: workflow'da token yoktur. Yayımcının npmjs.com'da nasıl ayarlandığını [Katkıda bulunmak](../../CONTRIBUTING.tr.md#sürümler) anlatır. npm 11.5.1 ya da daha yenisi gerekir; yayımlama job'ı bunu Node 26'sının npm'inde denetler.
- Tap'in yazabilen bir deploy key'i vardır; özel yarısı deponun `HOMEBREW_TAP_DEPLOY_KEY` secret'ıdır. Nasıl yapıldığını [Katkıda bulunmak](../../CONTRIBUTING.tr.md#sürümler) anlatır.

`SHA256SUMS` bir sürümün diğer her dosyasını SHA-256'sıyla adlandırır, GitHub da disk imajı ve masaüstü eklentisi için, her birini derleyen workflow çalışmasını söyleyen bir derleme provenance'ı tutar. Bir sürümün dosyaları, hangilerini aldıysanız, tek bir klasördeyken:

```sh
shasum -a 256 --ignore-missing -c SHA256SUMS
gh attestation verify appdyno-<version>.mcpb --repo fatihcimen/appdyno
```

Bir tag'den önce, klasöründe pnpm olmayan bir node'dan, `node scripts/check-package.mjs` tarball'ı boş bir ev klasörüne kurar. Workflow'un dışında kalır, çünkü yolunda bir JDK olan yerde çalışmayı reddeder.

`node scripts/build-mcpb.mjs` masaüstü eklentisini, `.app-build/appdyno-<version>.mcpb` dosyasını üretir: `npm pack`'in ürettiği paket, paketlenen sunucunun listelediği araçlarla `packages/appdyno/mcpb/manifest.json` ve 512 px boyutunda Mac uygulamasının simgesi, manifest dosyasını doğrulayan `mcpb pack` ile paketlenir. `node scripts/check-mcpb.mjs` onu açar ve sunucusunu manifest dosyasının kendi komutuyla, boş bir ev klasöründe, kurulum formu boşken ve doluyken stdio üzerinden çalıştırır; `tools/list` yanıtının manifest dosyasındaki araçlarla aynı olmasını şart koşar. Dosya imzalı değildir: nerede derlendiğini derleme provenance'ı söyler.

`scripts/check-update.mjs`, `update`'i ve doğrulamasını gerçekten, geçici bir klasörde, herkese açık paketlerle, bu makinede hiçbir şeyi değiştirmeden çalıştırır: provenance'ı olan bir sürüm, olmayan bir sürüm, yalnızca bağımlılığında olan bir sürüm, kurcalanmış bir registry ve npm ile pnpm altında başarısız bir kurulum. Ağ ve npm 11.12 ya da üstü gerektirir.

### Mac uygulaması

`scripts/build-app.mjs`, `.app-build` içinde `Appdyno.app`'i, disk imajını ve bir cask'i yapar ve her parçanın ne kadar yer kapladığını yazdırır. Secret olmadan ad hoc imzalar. Şunlar, deponun aynı adlı secret'ları olarak, gerisini açar:

| secret                                                                      | ne yapar                                                                                            |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `APPDYNO_CERTIFICATE`, `APPDYNO_CERTIFICATE_PASSWORD`                       | sürümün anahtar zinciri için bir Developer ID Application sertifikası, base64 bir `.p12`            |
| `APPDYNO_SIGN_IDENTITY`                                                     | o kimliğin adı, `build-app.mjs`'in aldığı tek kimlik: hardened runtime ile imzalar                  |
| `APPDYNO_NOTARY_APPLE_ID`, `APPDYNO_NOTARY_PASSWORD`, `APPDYNO_NOTARY_TEAM` | uygulamayı ve disk imajını noter onayından geçirir ve staple eder, böylece çift tıklama onları açar |
| `APPDYNO_UPDATE_KEY`                                                        | bir Ed25519 özel anahtarı, PEM: appcast'i imzalar, açık yarısı uygulamaya girer                     |

`release.yml` onu `--release` ile çalıştırır; bu, imzası ya da noter onayı eksik olan her build'i reddeder: bir sürümdeki disk imajı çift tıklamayla açılır. Bir Mac'ten noter onayı almak için `xcrun notarytool store-credentials` parolayı anahtar zincirinde ve süreç listesinin dışında tutar, `APPDYNO_NOTARY_PROFILE` da onun sakladığı profilin adını verir.

**Disk imajının penceresi.** Disk imajına çift tıklamak kendine ait bir pencere açar: `scripts/icon-art.mjs`'in çizdiği arka planı, uygulama ve Applications onun koyduğu yerlerde, ve birimin üzerinde uygulamanın simgesi. Bunu, imajın `.DS_Store`'unda, Finder ve AppleScript olmadan dmgbuild yazar; böylece başında kimsenin olmadığı bir runner da aynısını derler. `uvx` onu kendi wheel'inden ve ihtiyaç duyduğu iki paketinkilerden, her biri PyPI'nin yayımladığı özete bağlı olarak çalıştırır, `build-app.mjs` de imajı imzalamadan önce içinde ne olduğunu denetler. uv `.mise.toml`'dadır, `release.yml` de aynı sürümü, özetine bağlı olarak, `setup-uv` ile alır.

**Hardened runtime.** Her binary onunla imzalanır ve yalnızca biri bir entitlement taşır: Node'da `com.apple.security.cs.allow-jit` vardır, çünkü V8 çalıştırdığı kodu kendisi yazar. Başka hiçbir şeyin buna ihtiyacı yoktur. Developer ID ile imzalanmış ve noter onayından geçmemiş bir build macOS 27'de, bir simulator'da çalıştırıldı: Node'un JIT'i, WebAssembly ve bir worker; CoreSimulator'ı dosya yolundan yükleyen görüntüleyici (Apple imzaladığı için kütüphane doğrulaması buna izin verir); `TextScan`; yardımcılarıyla birlikte Ayarlar'ı MCP üzerinden yöneten sunucu; ve alt süreç olarak `adb`. Başka birinin imzaladığı bir kütüphaneyi yüklemek `disable-library-validation` gerektirirdi.

`openssl genpkey -algorithm ed25519` bir güncelleme anahtarı yapar. Onu saklayın: bir uygulama yalnızca derlendiği anahtarla imzalanmış sürümleri doğrulayabilir, bu yüzden anahtarı kaybetmek insanların uygulamayı elle yeniden kurması demektir. Bir kimlik yalnızca bu değişkenlerden alınır, asla makinede aranıp bulunmaz.

`scripts/check-app.mjs` uygulamayla bir yabancının karşılaştığı gibi karşılaşır: temiz bir ev klasörü ve Node'u ya da geliştirici araçları olmayan bir PATH; burada olası her aracın yerinde, kendisine ulaşılıp ulaşılmadığını bildiren sahte bir kopya durur. adb'yi indirir, hub'ı açar, gerçek bir disk imajından günceller, kurcalanmış olanı reddeder ve uygulamayı taşır. `--android <serial>` o cihazda, kareleri kaydedilen bir pencere ekler, `--iphone <udid>` de aynısını bir iPhone'da yapar. `--keep`, oluşturduğu geçici klasörü, içindeki temiz ev klasörünü ve oraya kurduklarını bırakır ve yerini yazdırır. Ağ gerektirir ve pencereler geride kalır.
