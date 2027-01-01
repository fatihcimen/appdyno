# Denetimler: ci.sh, GitHub'daki smoke'lar ve cihaz suite'leri

[English](ci.md)

appdyno'yu değiştirecek olan için: hangi denetim ne zaman çalıştırılır, her adım ne yapar, hangi cihaz suite'i nerede çalışır.

Kendi uygulamanızın flow'larını CI'da çalıştırmak için [GitHub Actions'ta mobil regresyon testleri](../guides/flows-ci.tr.md) sayfasını, bir sürüm yayımlamak için [Sürüm çıkarmak](release.tr.md) sayfasını okuyun.

## Ne çalıştırılır

```sh
scripts/ci.sh                                      # cihaz yok
scripts/ci.sh --quick                              # bir commit'ten önce: biçim, lint, tipler, kural testleri
scripts/ci.sh --device emulator-5580               # + cihaz suite'leri
scripts/ci.sh --device emulator-5580 --nightly     # + gecikme geçmişi ve kapı
scripts/ci.sh --ios <simulator id>                 # + iOS simulator'ı
scripts/ci.sh --iphone <UDID>                      # + iPhone (APPDYNO_IOS_PROFILE, _KEYCHAIN, _KEYCHAIN_PASSWORD, APPDYNO_IPHONE_FIXTURE_APP)
scripts/ci.sh --all-on <serial>                    # + o cihazın alabildiği her suite
scripts/ci.sh --release-evidence --all-on <serial>  # + bir soak, bu sürümün yayımı için saklanır
scripts/ci.sh --release-evidence --rerun <suite> --all-on <serial>  # o taramanın başarısız olduğu bir suite, ya da soak'u, yeniden
```

Çıkış kodları:

| kod | anlamı                                                                                                    |
| --- | --------------------------------------------------------------------------------------------------------- |
| 0   | her adım geçti                                                                                            |
| 1   | bir adım başarısız oldu ya da `--release-evidence` ile, saklanan çalıştırmayı sürümün denetimi reddederdi |
| 2   | bir tarama ilk adımından önce, nedeniyle reddedildi                                                       |
| 3   | hiçbir şey başarısız olmadı ama ölçüm yapan bir adım ertelendi; hiç çalışmamış olan geçmiş sayılmaz       |

Denetimler sırayla çalışır, biri başarısız olsa da sürer. Erken duran yalnızca bir cihazın taramasıdır: [aşağıda](#bir-taramayı-ne-reddeder) ve [Sürüm çıkarmak](release.tr.md#kanıt) sayfasında anlatılır. Her adımın çıkış kodu ve süresi `.ci/runs/<stamp>.json` dosyasına, çıktısı `.ci/logs/` altına gider.

zsh ve `mise` ister. `mise` olmayan yerde, kendi Node'unu kuran bir CI işinde olduğu gibi, yalnızca `--smoke-android` çalışır.

Gradle'a ve suite'lere bulduğu Android SDK'sını verir: `ANDROID_HOME` ya da Android Studio'nunki. Bir worktree'de `android/local.properties` olmadığından SDK yoksa `lint-native` ve `agent` başarısız olur.

### Commit'ten önce

**Bir commit'ten önce** `scripts/ci.sh --quick`, bir değişikliği en sık düşüren şeyleri `install`, `lint-native`, `unit`, `build` ve cihaz olmadan denetler: biçimi, lint'i ve tipleri aynı adlı adımların denetlediği gibi, ardından her dosyayı deponun kurallarına (`structure`, `function-size`, `words`, `mac-words`, `docs`, `platforms`, `host`), `ci.sh`'ı ve parçalarını da yaptıklarına bağlı tutan kural testlerini.

Başka hiçbir seçenekle birlikte çalışmaz. Kaydı hiçbir zaman `.ci/runs` içinde değil, `.ci/quick` içinde tutulur, çünkü bir yayımın taraması commit'inin kapıları için oradaki, cihazlardan önceki adımları çalıştırmış son çalıştırmayı alır, hızlı bir çalıştırma ise bunların yalnızca birkaçından geçmiştir. Yalın bir `scripts/ci.sh` hepsini çalıştırır ve bir yayımın taramasının aldığı çalıştırma odur.

### Paylaşılan bir makinede

**Paylaşılan bir makinede**: ölçüm yapan bir adım (device-perf, ios-perf, latency), appdyno'nun her ölçümü gibi, appdyno'nun host kapısı altında Mac'i yalnız kullanır: başka bir appdyno süreci ölçerken ya da flow dosyalarını ölçmeden çalıştırırken bekler, log'u kimi beklediğini söyler.

Host 5 dakikadan uzun meşgul kalırsa hiçbir şey ölçmez ve ertelenir, log'uyla bir `skip` satırı yazar, çalıştırma da 3 ile çıkar.

Bir cihaz hiçbir zaman varsayılan olarak seçilmez: onu `--device` belirtir.

## Adımlar

Cihaz olmadan:

| adım                    | ne çalıştırır                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------- |
| install                 | `pnpm install --frozen-lockfile`                                                    |
| format, lint, typecheck | prettier, oxlint, tsc                                                               |
| lint-native             | native linter'lar, `scripts/lint-native.sh`                                         |
| unit                    | vitest, `--maxWorkers=2` ile                                                        |
| agent                   | Gradle: ajan ve birim testleri, ağ probe'u, iki fixture uygulaması                  |
| build                   | `pnpm build`; ajan derlendiyse onu da paketler                                      |
| runner-core             | iOS runner'ının Swift çekirdeği, `swift test`, Xcode'un olduğu yerde                |
| samples                 | `appdyno demo`'nun kurduğu örnek uygulama, iki platform için, Xcode'un olduğu yerde |
| rules                   | `--quick` ile: kural testleri, `scripts/ci-lib.sh` içindeki `QUICK_RULES`           |

Bir cihazda:

| adım                                          | ne ile                              | ne çalıştırır                                                                      |
| --------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------- |
| fixture-install, device-functional            | `--device <serial>`                 | iki fixture uygulaması, sonra contract ve stdio suite'leri                         |
| device-perf                                   | `--device <serial>`                 | ölçüm doğruluğu suite'i, ölçüm yapan bir adım                                      |
| latency, regression-gate                      | `--nightly`                         | `appdyno bench`, n = 30, ve [kapı](#son-çalıştırmalara-karşı-hız)                  |
| ios-build, ios-functional, ios-perf           | `--ios <simulator id>`              | runner, contract ve stdio suite'leri, perf doğruluğu                               |
| iphone-build, iphone-functional               | `--iphone <UDID>`                   | telefonlar için runner ve iPhone suite'leri                                        |
| ios-build, fixture-release                    | `--all-on <simulator id>`           | runner ve dSYM'iyle birlikte strip edilmiş bir Release fixture                     |
| her dosya için bir adım                       | `--all-on <serial>`                 | o cihazın alabildiği her suite                                                     |
| soak-fixture, soak                            | `--release-evidence` ve `--all-on`  | fixture yeniden, sonra [soak](#soak); telefonda değil                              |
| phone-before, phone-as-found                  | aynısı, bir telefonda               | [telefonun uygulamaları](#bir-kişinin-kendi-telefonu) okunur, sonra yeniden aranır |
| fixture-install, smoke-android, smoke-summary | yalnızca `--smoke-android <serial>` | Android smoke'unun suite'leri ve `device-summary.md` dosyası                       |

- `--quick` ve `--smoke-android` yalnızca kendi adımlarını çalıştırır.
- `crashes` bir simulator'da Release fixture'ı ister. `.ci/fixture-release` içindedir, suite'lere `APPDYNO_IOS_RELEASE_BUILD` bildirir.
- O fixture'ın işleminin adı ayrıdır, `FixtureRelease`: macOS bir işlemin bir türden çökmesinin günde 25 kadar raporunu tutar, bir günlük taramalar da Debug fixture'ınkini bitirir.

### Native linter'lar

`scripts/lint-native.sh` her denetimin süresini söyler. Her Objective-C dosyasını tek başına, buradaki her derleme gibi aynı anda 2 tane, derler ve analiz eder; bir dosyanın temiz geçişini dosyanın kendisi, `mac/Viewer` ve `ios/SimHelper` içindeki her başlık dosyası, bayraklarıyla birlikte betik, clang'ın sürümü ve SDK altında `.ci/cache/lint-native` içinde saklar: bunların hiçbiri değişmemiş bir dosya yeniden derlenmez, bir şey söylemiş bir dosya ise hiçbir zaman saklanmaz.

Her denetimin satırı dosyalarından kaçının böyle olduğunu söyler; `rm -rf .ci/cache/lint-native` hepsini yeniden aldırır. Pencerenin Swift'i tek modüldür; bu yüzden `viewer-swift` onu her seferinde bütün olarak denetler, bu da saniyeler sürer.

## Hangi suite nerede çalışır

Hiçbir cihaz suite'i kendiliğinden çalışmaz: her biri bir değişkene bağlıdır ve bir çalıştırmanın alması gereken her birinin adı verilmelidir.

| nerede                                                   | ne çalışır                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`, `main`'e bir push'ta ya da bir pull request'te | cihaz istemeyen adımlar, viewer'ın self testi ve aşağıdaki iki smoke                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `scripts/ci.sh`, seçeneksiz                              | bu Mac'te aynısı, simulator smoke'u hariç: onu `node scripts/sim-smoke.mjs` çalıştırır                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `--device <serial>`                                      | `android`, `mcp-stdio`, sonra `perf`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `--ios <simulator id>`                                   | `ios`, `mcp-stdio`, sonra `ios-perf`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `--smoke-android <serial>`                               | tek çalıştırmada `android`, Spotlight durumu dışında `keys`, `flows-ci` ve `run-report`                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `--iphone <UDID>`                                        | `iphone`, `iphone-mcp`, `iphone-logs`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `--all-on <serial>`                                      | o cihazın değişkenini okuyan her dosya, her biri bir adım: Android'de 79, bir simulator'da 79, bir iPhone'da 38                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| yalnızca adı verildiğinde, her biri kendi kapısıyla      | `a11y-fix-bench`, `apple-watch`, `certificate`, `hub-clients-dock`, `hub-look`, `hub.builds`, `hub.clients`, `hub.connect`, `hub.connect.sim`, `hub.driving`, `hub.paths`, `hub.pool`, `hub.room`, `hub.shared`, `iphone-connect.lan`, `iphone-pair.lan`, `lock.iphone`, `mirror.pair`, `netpane-look`, `netpane-messages`, `netpane-shared`, `passcode.android`, `passcode.iphone`, `pool`, `react-native`, `readme-pictures`, `settings-app.iphone`, `several-devices`, `soak`, `soak-mcp`, `trace-temp`, `views-pane`: değişkenleri her dosyanın başındadır |

- GitHub simulator smoke'unu çalıştırır: `ios`, `keys`, `views.simulator` ve `flows-ci` suite'lerinden 20 durum. Linux'ta birim testlerini ve Android smoke'unu çalıştırır. Başka cihaz suite'i orada çalışmaz, bozulmaları yalnızca bir Mac'te görülür.
- `--iphone`, `APPDYNO_IPHONE_FIXTURE_APP` ister ve onsuz başlamaz. `--all-on` önce o uygulamayı kurar.
- iOS 27'de imzayı `APPDYNO_IOS_TEAM` ya da `APPDYNO_IOS_PROFILE` ile verin. Durum klasörü kendine ait olan bir takım, `appdyno ios build` ile imzalanan runner'ı görmez ve telefonu, üzerine hiçbir şey kurmadan kullanır. Bir sürümün iPhone'daki testleri, bu ikisinden biri ve fixture verilmeden başlamaz.

`--all-on` cihazın türünü kendisine verilen kimlikten alır ve ondan başka hiçbir şey istemez. Sahibi olduğunuz bir cihaza ulaşabilenleri çalıştırır, bu yüzden ona yalnızca kendi cihazınızı verin: suite'leri fixture'ı kurar, çökertir ve sıfırlar, bazıları da ayarları değiştirip geri koyar.

### Bir kişinin kendi telefonu

`--release-evidence` ile `--all-on`, bir telefonda kendi listesini, `scripts/device-suites.mjs` içindeki `ON_A_PHONE`'u çalıştırır: Android telefonda 19, iPhone'da 12 suite. Her biri yalnızca fixture'ı sürer. Hiçbiri başka bir uygulama açmaz; ana ekranı, kilit ekranını, panoyu ya da bir bildirimi okumaz; geri koymadığı bir ayarı değiştirmez. `phone-evidence.test.ts` bunu metinlerinde arar.

- Yalnızca ulaşılan ve açık duran bir telefonda başlar: hiçbir tarama parola yazmaz.
- Bir şey yüklenmeden önce `scripts/phone-found.mjs` telefonda hangi uygulamaların olduğunu okur. Liste bu Mac'te, `.ci` içinde kalır ve sonunda silinir.
- Son suite'in ardından, önceden orada değillerse fixture'ı, runner'ı ve ajanın dosyalarını kaldırır, sonra kişinin her uygulamasını yeniden arar. Biri eksikse çalıştırma başarısız olur; bizimkilerden biri kaldıysa da öyle.
- Android telefona fixture `manage_app install` ile yüklenir, çünkü bazı telefonlar adb bir şey yüklemeden önce ekranda sorar ve kendiliğinden hayır der.
- Orada soak çalışmaz: yarım saatlik arızaların yeri bir emulator'dır.

### Hiçbir şey çalıştırmayan bir adım

Her testi atlayan bir vitest çalıştırması 0 ile çıkar, bu yüzden bir adım çalıştırmanın bildirdiğini okur.

- `--device`, `--ios` ya da `--iphone` ile adı verilen ve hiçbir şey çalıştırmayan bir suite başarısızlıktır, adımında 3 çıkış koduyla.
- `--all-on` altında böyle bir dosya `none` okur ve hiçbir şeyi başarısız kılmaz, çünkü bir tarama kendine ait ayrı bir kapısı olan dosyaları da alır ve log neyin atlandığını adıyla söyler; çalışıp başarısız olan bir dosya ise çalıştırmayı yine başarısız kılar.
- `--release-evidence` ile, yayımın denetiminin reddettiği bir dosya, yukarıda söylendiği gibi, çalıştırmayı başarısız kılar.

## Bir cihazın taraması

`--all-on` bir cihazın suite'lerini üç bölümde, her bölümü ada göre çalıştırır:

1. Ölçenler. Her biri, Mac'in yükü çekirdek başına 0,7'nin altına inene kadar, en çok 5 dakika bekler. Sonuncusu `mac-use`'dur, çünkü iki çekirdek dışında hepsini meşgul tutar.
2. Kalanlar. Bir sürümün soak'u onlardan sonra gelir.
3. Bir cihazı kapatan, açan ya da öldürenler, çünkü bir cihazın açılması Mac'i dakikalarca yükler. İlki `hub-switch`'tir, çünkü o da sakin bir Mac bekler.

Çalıştırmanın kaydı, bir ölçümden ya da soak'tan önce sakin bir Mac için her beklemeyi saniyeleriyle ve Mac'in o zamana kadar sakinleşip sakinleşmediğiyle birlikte `waits` içinde tutar.

İki listeyi de `scripts/device-suites.mjs` adlandırır, `MEASURING` ve `RESTARTING`, ve `device-suites.test.ts` onları suite'lerin kendi metninin yaptığına bağlı tutar.

### Bir taramayı ne reddeder

İlk adımından önce, 2 çıkış koduyla ve nedeniyle:

- `scripts/ci.sh`'ın ya da cihaz suite'lerinin başka bir çalıştırması sürüyor
- ev klasörünün birimindeki boş yer 20 GB'tan az. Bir taramanın `~/Library/Caches/appdyno/traces` içindeki trace'leri GB'lar tutar
- taramayı başlatan uygulamanın Erişilebilirlik izni olmadığı için macOS pencere suite'lerinin tıklamalarını reddediyor ya da `swift` bunu söyleyemiyor
- simulator açık değil ya da adb Android cihazına ulaşmıyor
- Mac 5 dakika boyunca o yükün üzerinde kalıyor

Tarama, viewer'ı ya da hub'ı başlatan her suite'ten önce, `device-suites.mjs windows` onları metinlerinden listelediği gibi, yeniden sorar ve hayır cevabında hemen, 1 çıkış koduyla ve nedeniyle durur; çalıştırmanın kaydı `stopped` ile tutulur ve kanıta hiçbir şey yazılmaz: taramanın ortasında uygulamadan alınan Erişilebilirlik izni, ondan sonraki her pencere suite'ini başarısız kılmıştı.

## Simulator smoke'u

`ci.yml`'in `sim-smoke` job'ı `node scripts/sim-smoke.mjs` komutunu GitHub'ın barındırdığı macOS runner'ında, imajının seçtiği Xcode ile çalıştırır: bir pull request'te, `main`'e ya da bir `ci-trial/**` dalına yapılan push'ta, Actions sekmesinden elle ve bir sürümün kapısında.

Script kendi simulator'ını oluşturur, o Xcode'un SDK'sının iOS runtime'ında adı yalın olan en yeni iPhone'u, penceresiz başlatır, runner'ı ve fixture'ı derler, durumlarını çalıştırır ve ne olursa olsun simulator'ı siler. Durumlardan önce yükün çekirdek başına 30'un altına inmesini en çok 5 dakika bekler: yeni bir simulator'ın ilk açılışı GitHub'ın Mac'ini bunun çok üstünde tutar.

Durumlar 20 tanedir, script'te adlarıyla yazılıdır ve dört suite'ten gelir: `ios.test.ts` içinden okumalar, dokunuşlar, yazma, bir uyarı ve durmadan hareket eden bir ekranda durulma, `keys.test.ts` içinden ok tuşları, kısayollar ve odağı bırakan bir alana yeniden yazılan metin, `views.simulator.test.ts` içinden SwiftUI, UIKit, bir web görünümü ve gizli bir alan, `flows-ci.test.ts` içinden de derlenmiş komut satırıyla yeniden oynatılan flow'lar.

Uzun durumlar, tek bir iOS'un kendi sözcüklerine bağlı olanlar ve simulator'ın yardımcılarını kanıtlayanlar `scripts/ci.sh --ios` ile `--all-on`'da kalır.

Çalışmayan bir durum onu çıkış kodu 3 ile başarısız kılar. Özet kaçının geçtiğini söyler; başarısız olan bir test job'ı başarısız kılar, çalışmayan biri de çıkış kodu 3 ile.

Durumlardan sonra kütüphanenin [Vitest örneğini](../examples/vitest/README.tr.md) aynı simulator'da, build ettiği paketin npm'in kurduğu gibi yerleştirildiği kendine ait bir projede çalıştırır: testleri cihazı bir fixture'da açar ve bir flow'u `runTests` ile, durumların çalıştığı runner'la çalıştırır.

Bir Mac'te aynı komut onu `pnpm build`'den sonra çalıştırır. Hiçbir şey ölçmez, çünkü barındırılan bir runner'ın süreleri bir Mac'inkiler hakkında bir şey söylemez.

### Simulator'ın yardımcıları yanıt vermezse

Durumlardan önce script, simulator'ın yardımcılarının yanıt verip vermediğini `doctor`'a bir kez sorar. GitHub'ın runner'ında 2026-11-16'da Xcode 26.6 ile yanıt vermediler: orada bir simulator için HID servisi yoktur. 60 s içinde bitmeyen bir `doctor` kesilir ve özet bunu söyler.

Durumlar o zaman yalnızca runner ile, `APPDYNO_SIM_DIRECT=off` altında çalışır, böylece hiçbir durum bir yardımcıyı beklemez; nedenini de `APPDYNO_SIM_NO_DIRECT` taşır: `ios.test.ts` içinde yardımcıların yolunu kanıtlayan bir test orada atlanır ve bunu söyler, çünkü yardımcıların yerine runner'ın yaptığı onlar hakkında hiçbir şey kanıtlamaz.

Elle verilen `APPDYNO_SIM_DIRECT=off` smoke'u bir Mac'te de böyle çalıştırır.

### Ne bırakır

Geriye job'ın her denemesi için bir artifact kalır, `sim-smoke-attempt-1` ve sonrakiler; böylece yeniden çalıştırılan bir job önceki denemenin log'larını kendininkilerin yanında tutar; her biri 30 gün tutulur: vitest'in yazdığı haliyle `report.json` ve cihazı, işletim sistemini, Xcode'u ve tarihi [test edilen sürümlerin](tools-tested.tr.md#test-edilen-sürümler) sütunlarıyla, girdinin ve okumaların izlediği yolu, öyle olduğunda nedeniyle birlikte `runner only` olarak, her suite'in sayılarını ve saniyelerini de veren `device-summary.md`; yanlarında, başarısız olan her durum için simulator ekranının resmi ve runner'ın kendi xcodebuild log'u, durum başarısız olduğu anki haliyle ve durumun adıyla.

Job yalnızca okuyan bir token ister, hiçbir şey yayımlamaz ve önbellek tutmaz.

Bir `ci-trial/**` dalında Linux job'ları onun yanında çalışır, Mac'in öbür job'ı çalışmaz.

**Android bunun içinde değildir.** Bu job'ın aldığı runner bir Apple silicon sanal makinesidir ve GitHub orada iç içe sanallaştırma sunmaz, bu yüzden bir Android emulator'ı onda başlayamaz. Android smoke'u aşağıda, GitHub'ın Linux runner'ında çalışır; öbür Android suite'leri bir Mac'te, `scripts/ci.sh --device` ve `--all-on` ile çalışır.

## Linux'ta

`ci.yml`'in iki job'ı GitHub'ın Ubuntu 24.04 runner'ında çalışır: her pull request'te, `main`'de, bir `ci-trial/**` dalında ve bir sürümün kapısında.

Runner adıyla seçilir, `ubuntu-latest`'e bırakılmaz: job'lar denenirken o, 24.04'ten 26.04'e geçip geri döndü ve 26.04'te üç test, imajın kendi araçları yüzünden başarısız olur.

Her birinde görülen ve yalnızca çıkarsanan:

- `runner-shared`, "ends the DTServiceHub a simulator's killed xcodebuild left to launchd": yerine geçen, başka bir adla bağlanmış `/bin/sleep`, ilk bakıldığında çalışmıyordur. Çıkarsanan: 26.04'ün Rust ile yazılmış coreutils'i ne yapacağını çağrıldığı addan seçer.
- `proxy`, "takes a host whose client refuses its certificate by its host from then on": ret, appdyno'nun sertifikasını kabul etmeyen bir bağlantı olarak değil, TLS el sıkışmasından sonra istek olmadan biten bir bağlantı olarak alınır. Çıkarsanan: 26.04'ün curl'ü ve OpenSSL'i reddedilen bir el sıkışmayı, buranın okuduğu uyarı olmadan bitirir.
- `proxy`, "says a connection the app ended after its handshake with no request": tek bir bağlantı yapılan yerde böyle iki bağlantı sayılır. Çıkarsanan: aynı neden.

`linux-unit` orada lint'i, tipleri, birim testlerini ve build'i çalıştırır; Android'i Linux'tan süren bir kişinin elindeki gibi.

Lint ve tipler yalnızca orada, önce Node 26'da, sonra Node 22'de çalışır, hiçbir Mac'te çalışmaz: ikisinde de aynı sonucu verirler ve `main` ile bir sürümün `check` için beklediği 28 dakikanın 7'sini alıyorlardı.

### Android smoke'u

`android-smoke` job'ı KVM altında, penceresiz, sessiz, snapshot olmadan ve yazılımla çizerek bir Android 14 emulator'ı açar, x86-64 üzerinde API 34.

Ajanı, ağ probe'unu ve fixture'ı derler ve `scripts/ci.sh --smoke-android emulator-5554` komutunu çalıştırır: simulator job'ının Android ikizleri, tek bir çalıştırmada. Bunlar tamamıyla `android.test.ts`, yani contract suite'i; `keys.test.ts`; derlenmiş komut satırıyla yeniden oynatılan flow'lar, `flows-ci.test.ts`; ve videolarıyla bir çalıştırmanın raporu, `run-report.test.ts`.

Contract suite'inin kendini atlayan bir testi job'ı başarısız kılar, çünkü çalışmayan bir test onun hakkında hiçbir şey kanıtlamaz; çalıştırmanın hiçbir şey çalıştırmayan bir suite'i de öyle: adımı 3 ile çıkar, onunla `scripts/ci.sh` de 1 ile.

Bir sürüm bu job'ı bekler; bu yüzden SDK'nın paketlerinin ya da Gradle'ın derlediklerinin gerektirdiklerinin başarısız olan bir indirmesi, bir deponun tek bir runner'daki kesintisinde olduğu gibi, nedenini söyleyen bir uyarıyla 30 saniye sonra bir kez daha denenir; başarısız olan bir build denenmez. Bu job'ın, birim job'ının ve bir sürümün her Gradle build'i bunu yapan `scripts/gradle.sh` üzerinden geçer.

- **İmaj** `default`'tur, Google'ın uygulamalarından hiçbiri yoktur. Bir runner'da Google imajının arama uygulaması arka planda SIGILL ile öldü ve sistemi de beraberinde götürdü; smoke'un hiçbir suite'i Google'ın bir uygulamasını istemez. Dışarıda bırakılan tek durum, Google'ın arama uygulamasını açan `keys.test.ts`'in Spotlight durumudur; o, onu içeren bir imajda `--all-on` ile bir Mac'te çalışır.
- **Emulator'ın Linux'ta istedikleri:** KVM; `-no-audio` ne derse desin QEMU'sunun bağlı olduğu PulseAudio kütüphanesi `libpulse0`; ve `avdmanager` ile emulator için tek bir AVD klasörü, `ANDROID_AVD_HOME`. `appdyno doctor` her birini söyler.
- **Tuttukları:** hiçbir şey. Job yalnızca okuyan bir token ister, hiçbir şey yayımlamaz ve simulator job'ı gibi önbellek tutmaz. Denemelerinde SDK'nın paketleri, aralarında emulator ve imajı, 28 ve 33 saniyede geldi; Gradle yaklaşık 33 saniyede başlayıp derlediklerinin gerektirdiklerini buldu ve emulator 26 ile 41 saniye arasında açıldı: aynı baytların bir önbelleği bunu iyileştirmezdi. Bütün bir çalıştırma 14 ile 16 dakika sürdü.
- **Bıraktığı**, çalıştırmanın 30 gün saklanan `android-smoke` artifact'idir: `smoke-android/` içinde `device-summary.md` ve yanında başarısız olan her durum için, durumun adıyla, emulator'ın ekranının başarısız olduğu andaki resmi; vitest raporu ve `scripts/ci.sh`'ın log'ları, emulator'ın log'u ve logcat'i. Özette [denenen sürümlerin](tools-tested.tr.md#test-edilen-sürümler) sütunlarında emulator'ın modeli, Android'i, Xcode için `none` ve tarih, sonra commit, host ve emulator'ın sürümü, her suite'in sayıları ve saniyeleri vardır.
- **Elle**, Actions sekmesinden `real_app` işaretlenince, ardından Wikipedia'nın kendi uygulamasını Wikimedia'nın yayımladığı gibi, sha256'sına bağlı tutarak kurar ve onda `device-tests/real-apps/wikipedia.flow` dosyasını çalıştırır. Hiçbir push ve hiçbir sürüm onu çalıştırmaz.

`android-smoke` her pull request'te çalışır; simulator job'ı nasıl başladıysa öyle, `main`'de art arda 20 çalıştırmayı geçene kadar orada zorunlu bir denetim değildir. Bir sürüm onu baştan ister: bkz. [Sürüm](release.tr.md).

## Bir pull request'in Mac'leri

GitHub bu depoya aynı anda beş Mac verir ve `ci.yml`'in tek bir çalıştırması beşini de alır. Bu yüzden bütün pull request'ler birlikte aynı anda tek bir Mac alır: Mac job'ları `queue: max` ile tek bir concurrency grubunda, `ci-pull-request-mac` içinde bekler, çünkü bir grup varsayılan olarak tek bir bekleyen job tutar ve kalanını iptal eder.

Hiçbiri Linux geçmeden çalışmaz: Linux'taki küçük bir job olan `linux-first`, `linux-unit` nasıl bittiyse öyle biter; o başarısız olduysa her Mac job'ı da bir Linux runner'ında başarısız olur. Atlanmaz, çünkü atlanmış zorunlu bir denetim geçmiş sayılır.

`main`, bir tag, bir deneme dalı ve elle başlatılan bir çalıştırma bunların hiçbirini beklemez.

Bir pull request'e ya da bir deneme dalına yeni bir push, ondan önceki çalıştırmayı bitirir; başka hiçbir çalıştırmayı daha yenisi bitirmez, çünkü bir sürüm `main`'in sonucunu alır.

Dependabot güncellemelerini pazar günleri saat 02:00'de (UTC) açar ve hiçbirini kendiliğinden güncel hale getirmez: birleştirmeden önce birine `@dependabot rebase` yorumunu yazın.

## Pencerenin suite'leri

`device-tests/mirror.simulator.test.ts` ve `mirror.android.test.ts`, aynı değişkenlerle, headless çalışır.

- `APPDYNO_MIRROR_WINDOW=1` tek gerçek pencereyi ekler, pencere hemen ardından kapanır.
- `APPDYNO_MIRROR_ROTATE=1` simulator'ı yayınının altında döndürür, bunun için runner gerekir.
- `APPDYNO_MIRROR_RESTART=1` adı verilen simulator'ı penceresinin altında kapatıp yeniden başlatır, `APPDYNO_MIRROR_RESTART_AVD=<avd>` da adı verilen emulator'ı yayınının altında öldürür ve o AVD'yi `manage_simulator`'ın yoluyla başlatır: her biri, sahibi olduğunuz bir cihazın baştan bir açılışına mal olur.

Şunlar için bir kişi gerekir ve hiçbir suite bunları yapmaz: bir yayın sırasında telefonun kablosunu çıkarmak; parolalı bir telefonun kilidini açmak; PIN ile kilitli bir Android telefon, burada `DEVICE_LOCKED` yalnızca bir emulator'da kanıtlandı, çünkü hiçbir suite bir kişinin telefonuna PIN koymaz; Mac'i uyutup uyandırmak; ses çıkaran ve bir bildirim gönderen, penceresiz bir `ask_person`; bir pencerede, sesiyle bir `ask_person`; bir iPhone'da, yayın sırasında kamera ya da bir arama, bir yayını tutan Device Hub ve parolayla kilitli bir telefon; bir kişinin tıkladığı bir pencereye yazmak, çünkü bir testin penceresi klavyeyi hiç tutmaz.

`device-tests/mirror.iphone.test.ts` (`APPDYNO_IPHONE_UDID`) derlenmiş olandan çalışır, çünkü yayının thread'i
kaynaklardan başlayamaz: önce `pnpm build`. Her dokunuştan önce ekranı okur. `APPDYNO_MIRROR_WIFI=1` onu ağ üzerinden, Wi-Fi için eşleştirilmiş ve adresi `APPDYNO_IPHONE_ADDRESS` olan bir telefonda çalıştırır.

## Soak

`device-tests/soak.test.ts`, kütüphane üzerinden, bir programın sürdüğü gibi, tek bir cihazda yarım saat boyunca tek bir oturum tutar.

Her döngü fixture'ın ekranlarını tohumunun karıştırdığı bir sırayla alır: ekran ve ham ağacı, doldurulup gönderilen bir form, bir listenin dokunuşları ve `until` ile `swipe_screen`, yanıtlanan bir diyalog, yataya dönüş ve geri, web görünümünün okunması ve içinde bir betiğin çalıştırılması, iOS'ta kayan bir afişin altındaki kopyalar, dokunuşun ya da bir sonraki okumanın bildirmesi ve `launch_app`'in geri alması gereken bir crash, ve cihazın ajanının, appdyno'nun durum dosyasının tuttuğu pid ile oturumun altında sonlandırılması: iOS runner'ının xcodebuild'i ya da bir Android cihazdaki ajan.

Başka hiçbir sürece ve başka hiçbir cihaza dokunmaz. Her çağrının aracı, kodu ve süresi saklanır ve her toparlanma sayılır: başlatılan ajanlar, bir diğerinin yerini alan her biri, bir crash'ten ve bir başarısızlıktan sonraki açılışlar.

Android'de dokunuşun bildirdiği bir crash'i sistem geri alır, uygulamayı göreviyle yeniden başlatır; böylece bir sonraki okuma ve `launch_app` onu önde bulur.

Bir simulator'da crash her çalıştırmada bir kez, ilk döngüde yapılır: macOS bir sürecin aynı türden crash'i için günde 25 kadar rapor saklar, her döngüdeki crash bunları tüketiyor, o gün başka bir suite'in crash'i rapor alamıyordu.

2026-11-15'te, ikisinde de her döngüde bir crash ile, her birinde 30 dakika, tohum 20261115 ile çalıştı: iOS 26.5'te bir iPhone 17 simulator'ı, hiçbiri başarısız olmayan 1312 çağrı, sonlandırılan 41 runner ve 41 crash'in her biri toparlandı; Android 15'te bir Pixel 8 emulator'ı, hiçbiri başarısız olmayan 2900 çağrı, sonlandırılan 100 ajan ve 100 crash'in her biri toparlandı.

`APPDYNO_SOAK_DEVICE`, üzerinde fixture olan bir simulator'ı, bir emulator'ı ya da bir Android telefonu adlandırır; fixture, cihaz suite'lerinin derlediği gibi derlenmiş olmalıdır: `CODE_SIGNING_ALLOWED=NO` ile yapılmış bir iOS build'inin web görünümü başka bir adla listelenir ve `inspect_app` orada hiçbirini bulmaz. `APPDYNO_SOAK_MINUTES` süreyi ayarlar (30), `APPDYNO_SOAK_SEED` bir sırayı yeniden oynatır, `APPDYNO_SOAK_OUT` raporun yazıldığı yerdir (yoksa geçici bir klasör), `APPDYNO_SOAK_MIN_RATE` da başarılı olması gereken çağrıların payıdır (99).

```sh
APPDYNO_SOAK_DEVICE=<id> APPDYNO_SOAK_MINUTES=60 pnpm test:device device-tests/soak.test.ts
```

`soak.json` her çağrıyı tutar, `soak.md` de önce okunacak olanı: başarı oranı, her aracın p50 ve p95'i, bilerek konulan her hata ve bildirilip bildirilmediği, toparlanmalar, aracının medyanının 3 katından yavaş her çağrı, başarısızlıklar, host sürecinin başta ve sondaki belleği ve bütçeleri. Isınma ve bilerek konulan hatalar orana ve sürelere girmez. O oranın altında, gerektiği gibi bildirilmeyen bir hatada, bir bütçenin aşılmasında ya da geride bir şey kaldığında başarısız olur.

### Uzun bir çalıştırma neye göre değerlendirilir

Soak her döngünün sonunda host sürecinin yerleşik boyutunu ve kullanılan heap'ini, başlattığı süreçleri ve cihazdaki ajanın belleğini okur: bir Android ajanının `/proc/<pid>/smaps_rollup` içindeki PSS'i, çünkü ajan `app_process`'in çalıştırdığı bir sınıftır, `dumpsys meminfo`'nun adını bildiği bir paket değil; bir simulator runner'ının ise bu Mac'teki yerleşik boyutu.

3 döngülük ısınmadan sonra çalıştırmanın son üçte biri ilk üçte birine karşı tutulur: bellek her üçte birin medyanıyla; her çağrının p50'si senaryosundaki yeriyle, `list: tap_screen #2` gibi, çünkü bir aracın bir turdaki iki dokunuşu, ortak medyanı hiçbiri yavaşlamadan ikisinin arasında oynayan iki ayrı ölçüdür; p95'i, bütün çağrıları aynı senaryodan sonra geldiğinde ve bir üçte bir bunların 30'unu tuttuğunda, MCP çalıştırmasınınki gibi; ve p95'i yargılanmayan yerlerin, her aracın ve bütün araçların birlikte takılmaları: yerinin son üçte birden önce aynı senaryodan sonra gelen çağrılarının medyanının, ya da o senaryodan sonra 3'ten az geldiyse hepsinin medyanının, iki katını ve onun 100 ms ötesini aşan bir çağrı; çünkü bir senaryodan sonra 115 ms, ötekilerden sonra 18 ms süren bir okuma, karıştırma o senaryoyu son üçte birde daha sık önüne koyduğunda takılma sayılıyordu.

Bir yerin p50'si son üçte birin her çağrısını, ilk üçte birin aynı senaryodan sonra gelen çağrılarının medyanına karşı tutar, çünkü o senaryonun bıraktığı şey süreyi belirler: 2026-12-03'te simulator'da `list: tap_screen` bir senaryodan sonra 770 ile 860 ms, bir başkasından sonra 1570 ile 1720 ms sürdü, çalıştırmanın başından sonuna aynı; karıştırmanın her üçte bire dağıttığı karışım medyanını 1214'ten 1618 ms'ye taşıdı.

30 dakikalık bir soak'ta bir yerin üçte biri simulator'da 14, emulator'da 31 çağrı tutar, karıştırmanın her üçte bire dağıttığı, öncesinde ne geldiğine dair bir karışımla; bu yüzden altı seferde bir yavaş olan bir okuma o üçte birin p95'i oldu, ve bir emulator soak'unun 300 sırasında, hiçbir şey yavaşlamadan, iki yerin p95'i 23 ve 13 kez başarısız oldu: soak bunun yerine takılmaları sayar; son üçte birde ilk üçte birden 3'ten fazla ve ikisinin toplamının kökünün iki katından fazla olduklarında başarısız olur, çünkü bütün araçlarınki 1000 sırada 6 eksikten 6 fazlaya geldi, o okumanınkiler de içinde.

O çalıştırmanın döngülerinin 300 farklı sırasında bundan önceki yargıç 145'inde başarısız oldu, bu 8'inde, MCP çalıştırmasının 300 sırasında hiçbiri, daha önceki üç soak'un her birinin 300 sırasında da bu 11 ile 19 arasında; sonunda yalnız bir yerinde ya da bütün çağrılarında %30 yavaş olan bir çalıştırma onu 50 seferin 48 ile 50'si arasında geçemedi, bir yerin 6 çağrısı 2,5 kat yavaş olan da öyle; herhangi bir yerde 5 kat yavaş 10 çağrı onu 42 kez geçemedi.

Bir ölçü hem bir payı hem bir tabanı aştığında başarısız olur, `device-tests/soak-report.ts` içindeki `BUDGETS`: yerleşik boyut %25 ve 80 MB, kullanılan heap %50 ve 25 MB, ajan %20 ve 15 MB, bir çağrının p50'si %25 ve 50 ms, p95'i %50 ve 100 ms, takılmalar 3 fazla, ve sonda baştakinden fazla süreç olmaz.

30'dan az örneği olan bir çağrı yargılanmaz, üçte bir başına 30'dan az çağrısı olan ya da birden fazla senaryodan sonra gelen p95'i de, 20 dakikadan kısa bir çalıştırma da belleği yargılanmadan geçer.

Oturum kapatılıp ajanı durdurulduktan sonra bu Mac'te ve cihazda olanlar, oturumdan önce orada olanlara karşı tutulur: host'un başlattığı bir süreç, bir runner ya da xcodebuild'i, launchd'nin tuttuğu bir servis hub'ı, host'un dinlediği bir port, bir `adb forward`, cihazdaki bir ajan. Fazladan her biri çalıştırmayı başarısız kılar.

Soak ajanını her döngüde sonlandırır, bu yüzden okuduğu ajan hep yenidir: bir ajanın uzun ömründe tuttuğu şey MCP çalıştırmasında görünür.

### Uzun bir çalıştırma boyunca tek MCP sunucusu

`device-tests/soak-mcp.test.ts` derlenmiş sunucuyu stdio üzerinden, bir istemcinin başlattığı gibi, `scripts/speed.mjs`'in onu ölçtüğü kodla başlatır ve 20 dakika boyunca, hiçbir hata konulmadan, fixture'da turları art arda atar: ekran okunur, form açılıp içine yazılır, bir ekran görüntüsü alınır, geri dönülür, liste açılıp kaydırılır, geri dönülür.

Tek bir sunucu ve tek bir ajan bütün çalıştırma boyunca yaşar. Her turun sonunda sunucunun yerleşik boyutu, başlattığı süreçler ve ajanın belleği okunur; çalıştırma aynı bütçelere ve geride hiçbir şey kalmamasına tutulur; `soak-mcp.json` ve `soak-mcp.md` soak'unkilerin gittiği yere gider.

`APPDYNO_SOAK_DEVICE` ayarlıyken, `APPDYNO_SOAK_MCP_MINUTES` kadar (20; 0 onu atlar), `pnpm build`'in derlediği üzerinde çalışır.

```sh
APPDYNO_SOAK_DEVICE=<id> pnpm test:device device-tests/soak-mcp.test.ts
```

2026-12-02'de, ilk üçte bir son üçte bire karşı, iOS 27.2'li bir iPhone 17 Pro simulator'ında ve API 37'li bir Pixel 6 emulator'ında.

- Soak, 1.5.0 ile 30 dakika: simulator'da 1382 çağrı, host 256'dan 260 MB'a yerleşik ve 95'ten 95 MB'a heap, her yeni runner 341 MB; emulator'da 2784 çağrı, host 242'den 248 MB'a ve 86'dan 92 MB'a heap, her yeni ajan 48 MB; 1.4.2 her birinde 20 dakikada aynı kadar az oynadı, ikisi de geride hiçbir şey bırakmadı.
- Tek bir MCP sunucusu, 1.5.0 ile 20 dakika: simulator'da 1264 çağrı, sunucu 212'den 215 MB'a, runner baştan sona 345,6 MB; emulator'da 2097 çağrı, sunucu 150'den 196 MB'a, ajan 55,2'den 55,5 MB'a.

Sunucunun emulator'daki basamağı 1.4.2'de de var, 149'dan 190 MB'a, ve tutulan bir heap değil: 34 dakikalık bir çalıştırmanın 30., 220. ve 380. turları dolayında alınan üç heap görüntüsü 40,0, 39,4 ve 39,5 MB tuttu, yerleşik boyutu ise ilk görüntüden sonra 276 ile 331 MB arasında yükselip düştü.

Yerindeki hiçbir çağrının p50'si %11'den, p95'i %25'ten fazla oynamadı; soak'un, karıştırmanın bıraktığı ekranı okuyan okuması dışında, 43'ten 74 ms'ye.

Çalıştırmanın bulduğu changelog'da: 1.4.2'nin runner'ı simulator'daki MCP çalıştırmasının 10 dakikasında 374'ten 1476 MB'a çıktı; bu, bütçesini aşar.

### Bir gecenin soak'u

`scripts/ci.sh --soak <serial>`, soak'u ve MCP sunucusunun çalışmasını tek başına, bir simulator'da ya da bir Android cihazında çalıştırır; gece bunun içindir. Aynı içeriğin bir çalıştırması cihazlardan önceki adımları geçmediyse önce onları çalıştırır, taramanın hiçbir suite'ini çalıştırmaz. Hiçbir pencere açmaz ve hiçbir yere tıklamaz; bu yüzden onu `launchd` başlatabilir.

Bir tarama gibi reddedilir: commit edilmemiş bir değişiklik içeren bir ağaçta, çağıranın bir `APPDYNO_` değişkeniyle, neredeyse dolu bir diskte, başka bir çalıştırmanın yanında ya da meşgul bir host'ta.

Ürettiğini `~/.appdyno-ci/soaks` içinde, soak başına bir dosyada tutar; bir sürümün taraması onu bu Mac'teki hangi checkout'ta olursa olsun orada bulur: cihaz, commit, ağacın commit edildiği gibi olup olmadığı, soak'un ve sunucunun sayıları.

Soak'u kendisi yapan bir tarama da kendi soak'unu orada tutar, taramayla birlikte değil soak biter bitmez; `--rerun soak` da öyle: aynı ürünün yeniden yapılan taraması ikinci kez soak yapmaz.

Sürümün taraması, şunların hepsi varsa, cihaz başına yaklaşık 50 dakikalık kendi soak'unun yerine tutulan son soak'u alır:

- aynı model ve OS
- commit edildiği gibi bir ağaçtan aynı [ürün](release.tr.md#cihazları-yeniden-çalıştıran-nedir)
- bir sürümün tutulduğu oranlarla yarım saat ve 20 dakika
- başladığından beri 2 günden az, bunun 24 saati taramaya ve tag'e kalacak biçimde

Son yeşil olan değil, sonuncusu sayılır: başarısız olmuş ya da kısa kesilmiş bir soak'un ötesine, ondan öncekine bakılmaz; öldürülmüş olan da başladığı andan beri, soak'suz olarak oradadır.

O soak'un bir eksiği varsa tarama soak'u kendisi yapar.

Kanıt onun commit'ini, zamanını ve sayılarını `night` altında adlandırır; tag'in denetimi bunların hepsini yeniden sorar, bu Mac'te daha sonraki bir soak'un kırmızı olup olmadığını da; reddettiğini tek bir `--rerun soak` düzeltir.

Yükseltilmiş bir sürüm numarası başka bir üründür, çünkü yayımlanan şey sürümünü adlandırır: numarayı, soak'unu sürümün alacağı geceden önce yükseltip commit edin.

## Mac uygulaması, bir kişinin kullandığı gibi

`device-tests/mac-use.test.ts`, `APPDYNO_IOS_UDID`'nin adlandırdığı simulator'da bir cihazın kendi penceresini açar, kaydırır ve kapatır; sonra aynı simulator'da hub'ı: Ayarlar kaydırılır ve dokunulur, fixture'ın formuna yazılır ve listesi kaydırılır, her panel gösterilir, bir HAR'dan 3.000 isteklik bir Ağ paneli açılır, Loglar ve İstemcinin Adımları panelleri dolmaya bırakılır, karanlık mod açılıp geri alınır, başka bir cihaz ve sonra yine bu seçilir, hub ana ekranda dinlenmeye bırakılır ve kapatılır.

Bu süre boyunca, izlenirken bir uygulama derleyen bir Mac'teki gibi, ikisi dışında her çekirdek testin başlattığı ve onunla biten döngülerle meşgul tutulur.

Ana iş parçacığının 100 ms'yi aşan bir geçişinde başarısız olur: pencereler ekrandayken uzunluğuyla, arkadayken, bir pencerenin 31 önceliğinde çalışıp bir çekirdek beklediği yerde, CPU süresiyle; yeniden seçilen simulator'ın ilk görüntüsüne, bir yerden ve başka bir cihazdan hemen sonra, 250 ms ya da daha uzun sürmesinde; görüntüleyicinin dinlenirken bir çekirdeğin % 2'sini ya da hub'ın başlattığı her süreçle birlikte % 10'unu aşmasında; ve kapanan bir pencerenin ya da kapatılan bir hub'ın bıraktığı herhangi bir süreçte; bir oturumun bilerek bıraktığı ve yanında başlatılan izleyiciyle simulator'ıyla birlikte biten simulator runner'ı bunun dışındadır.

1.4.2, ekrandayken ve on çekirdeğin sekizi meşgulken üç çalıştırmanın her birinde bundan geçmez: penceresi açılırken ana iş parçacığını 86 ile 181 ms, Ağ paneli o istekler için 76 ile 123 ms tuttu; yeniden seçilen simulator bir yerden 428 ile 456 ms, başka bir cihazdan hemen sonra 842 ile 925 ms sürdü.

`APPDYNO_MAC_USE_OTHER` öteki cihazı, bir emulator'ı ya da bir simulator'ı adlandırır; yoksa onun yerine Yapay Zekâ İstemcileri seçilir.

`APPDYNO_MAC_USE_LOAD` meşgul döngüleri belirler (çekirdekler eksi iki), `APPDYNO_MAC_USE_SHOW=1` pencereleri ekrana koyar, yalnızca bu Mac'te on dakika hiç girdi olmadıktan sonra, ve bir kişinin girdisinde hemen durur; `APPDYNO_MAC_USE_SAMPLE` her adımın yığınları için, `sample` ile, bir klasör, `APPDYNO_MAC_USE_OUT` her sayı için JSON olarak bir dosya, `APPDYNO_MAC_USE_LOG` da hub'ın satırları için bir dosya adlandırır.

`APPDYNO_MAC_USE_MINUTES` bir soak ekler: dinlenmeden sonra o kadar dakika boyunca Ayarlar, en çok okunan paneller, başka bir cihaz ve geri, ve ana ekran turları; her biri aynı geçişlere, her sürecin son turdaki belleği de ikinci turdakinin onda bir fazlasına tutulur.

## Son çalıştırmalara karşı hız

**Gerileme kapısı** (`scripts/ci-gate.mjs`): her işlemin p50'si, `.ci/history.jsonl` içindeki son beş başarılı çalıştırmanın medyan p50'sine karşı; %20 ve 10 ms'den fazla yavaşlama ya da başarısız herhangi bir işlem çalıştırmayı başarısız kılar.

Her çalıştırma geçmişe commit'i, ortamı (host ve cihaz yükü, GPU modu) ve sayılarıyla eklenir; başarısız bir çalıştırma saklanır ama asla baseline olmaz.
