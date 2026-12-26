# Katkıda bulunmak

[English](CONTRIBUTING.md)

appdyno'ya yardım ettiğiniz için teşekkürler. Burada herkes [Davranış Kuralları](CODE_OF_CONDUCT.tr.md)'na uyar.

## Bir değişiklik göndermek

1. **Önce bir issue açın.** Bir düzeltmeden büyük her şey için neyi değiştirmek istediğinizi söyleyin; uymayabilecek bir işe emek vermekten sizi kurtarır. Hata için ayrı, özellik için ayrı bir form var.
2. Bir pull request'te **tek bir değişiklikte kalın**.
3. **`pnpm run ci` çalıştırın.** Geçmesi gerekir.
4. Değişiklik bir cihaza dokunuyorsa **hangi cihazda çalıştırdığınızı söyleyin**.

Bir güvenlik sorununu [SECURITY](SECURITY.tr.md) sayfasının dediği gibi özel olarak bildirin, asla bir issue ile değil.

Katkınız, geri kalanı gibi [MIT Lisansı](LICENSE) altındadır.

## Kurulum

macOS, Node 26 ve pnpm 12 gerekir. [mise](https://mise.jdx.dev), `.mise.toml` dosyasının sabitlediği sürümleri kurar; başka bir yolla kurulmuş olanlar da olur.

```sh
mise install        # isteğe bağlı: Node 26, pnpm 12, yerel parçalar için de JDK 25 ve linter'lar
pnpm install
pnpm run ci         # lint, tipler, testler, derleme
```

Bu, temiz bir klonda çalışır; cihaz, Xcode projesi ya da JDK istemez. appdyno'nun çalıştığı en eski sürüm Node 22'dir ve CI onda da test eder.

### Bir cihaz için

| üzerinde çalışılan | ayrıca gereken                                                     |
| ------------------ | ------------------------------------------------------------------ |
| iOS                | Xcode 16.3 ya da yenisi; Mac penceresinin Swift'i bunu ister       |
| Android            | `adb` ile birlikte Android SDK, cihazlara derlemek için bir JDK 25 |

Android ajanını ve ağ probe'unu bir kez, birini değiştirdiğinizde de yeniden derleyin:

```sh
(cd android && ./gradlew :agent:assembleDebug :netprobe:assembleRelease)
pnpm build          # ikisini pakete koyar; onlar yoksa `pnpm pack` başarısız olur
```

### Çalışma kopyanızı kurmak

```sh
sh scripts/install.sh      # ajanı ve paketleri derler, appdyno'yu paketleyip kurar
appdyno doctor             # bu Mac'te ve bir cihazda hâlâ neyin eksik olduğu
```

Bu, çalışma kopyanızın `appdyno` komutunu npm'in global prefix'ine ya da `APPDYNO_PREFIX`'in adını verdiği klasöre koyar. Bir değişiklikten sonra yeniden çalıştırın.

Yalnızca iOS kullansanız da Android ajanını derler; bu yüzden JDK'yı ve platform 37.2 ile build-tools 37.0.0 içeren SDK'yı ister. iOS runner'ları ilk kullanımda derlenir, ya da hemen `appdyno ios build` ile.

Mac uygulamasını derlemek için bkz. [Mac uygulaması](docs/reference/release.tr.md#mac-uygulaması).

## Değişikliğinizi denetleyin

| komut                                                                | neyi denetler                                 | gereken          |
| -------------------------------------------------------------------- | --------------------------------------------- | ---------------- |
| `pnpm run ci`                                                        | lint, tipler, birim testleri ve derleme       |                  |
| `npx vitest run <file>`                                              | tek bir test dosyası                          |                  |
| `pnpm format`                                                        | hiçbir şey: biçimi düzeltir                   |                  |
| `scripts/lint-native.sh`                                             | TypeScript olmayan her şey                    | Xcode ve bir JDK |
| `(cd android && ./gradlew --console=plain :agent:testDebugUnitTest)` | Android ajanının kendi testleri               | bir JDK          |
| `(cd ios/RunnerCore && swift test)`                                  | iOS runner'ının çekirdeği                     | Xcode            |
| `pnpm test:device <file>`                                            | adını verdiğiniz gerçek bir cihazda bir suite | bir cihaz        |

Gerisi [appdyno üzerinde çalışmak](docs/reference/development.tr.md) sayfasında: cihaz suite'leri nasıl çalıştırılır, her linter neyi tutar, bir görevin bir ajana maliyeti nasıl ölçülür. CI'ın neyi çalıştırdığını [Kontroller](docs/reference/ci.tr.md) söyler.

## Kodu yazmak

- **Yorumlar**, kodun gösteremediği nedeni söyler. Kodun ne yaptığını yinelemez.
- Fixture'lardaki ve testlerdeki **adlar** nötr ve İngilizcedir.
- **Paketler** yalnızca `packages/appdyno/test/boundaries.test.ts` dosyasının izin verdiğini içe aktarır. Mimari daha fazlasını gerektiriyorsa kuralı orada değiştirin, etrafından dolaşmayın.
- **Bir lint kuralı** yalnızca yanlış olduğu yerde, tek bir satır için, `-- why` ile kapatılır.

Testler kaynakları şu boyutlara bağlı tutar; istisnalar testte adıyla ve nedeniyle yazılıdır:

| ne                                                             | en çok                            |
| -------------------------------------------------------------- | --------------------------------- |
| TypeScript, Kotlin, Swift ya da Objective-C bir kaynak dosyası | 450 satır                         |
| bir test dosyası                                               | 800 satır                         |
| bir TypeScript fonksiyonu, içindeki closure'lar da             | 200 satır                         |
| iki yerde duran aynı satırlar                                  | 7: 8 satırlık bir dizi reddedilir |

## Commit'ler

Commit başına tek değişiklik. Konu, en fazla 72 karakterlik tek bir satırdır:

```text
type(scope): what changed
```

`ios/` değiştiğinde `node packages/appdyno/dist/main.js ios build` checkout'un runner'larını, simulator'ınkini ve iPhone'unkini yeniden derler; daha önce derlenmiş birini alan bir oturum da bunu yanıtında, onu derleyen satırla söyler. Bir sunucu yeni bir build'i runner'ını bir sonraki başlatışında alır.

Yalnızca elinizdeki cihazın değişkenini ayarlayın: bir emulator ya da Android telefon için `APPDYNO_ANDROID_SERIAL`, bir simulator için `APPDYNO_IOS_UDID`, bir iPhone için `APPDYNO_IPHONE_UDID`; sonuncusu [Araçlar](docs/guides/android-phone.tr.md#kurmak) sayfasındaki imzalama değişkenlerini de ister. `APPDYNO_WATCH_UDID`, fixture'ın saat uygulamasını `ios/FixtureWatch`'tan kendisi derleyen `apple-watch.test.ts`'e bir Apple Watch simulator'ı adlandırır. Cihazı adlandırılmamış bir suite atlanır. `pnpm test:device device-tests/android.test.ts` tek bir dosyayı çalıştırır. iOS derlemesi runner'ı ve her simulator suite'inin kurduğu fixture uygulamasını yapar. Fixture'ın, `measure-wrap.test.ts` suite'inin appdyno olmayan bir runner olarak çalıştırdığı kendi test case'leri Android'de test APK'sı, iOS'ta ise o suite'in derlediği `ios/FixtureTests`'tir. Bkz. `vitest.device.config.ts` ve hangi suite'in nerede çalıştığını da söyleyen [CI başvurusu](docs/reference/ci.tr.md); `scripts/ci.sh` her kontrolü yerelde çalıştırır ve sonuçları kaydeder.

Bir suite bir cihazı kullanmadan önce hub'ı, yani `appdyno hub`'ın ve Mac uygulamasının penceresini kapatın. Bir suite durumunu kendi klasöründe (`APPDYNO_STATE_DIR`), hub ise varsayılan klasörde tutar; bu yüzden hiçbiri diğerinin token'ını okuyamaz ve bir cihazda aynı anda tek bir ajan çalışır: ikinci gelen `AGENT_CONFLICT` ile durur. Açık bir hub ayrıca çalışan her emulator'ı ve simulator'ı kendiliğinden alır; bir suite'in cihazını da iki bağlantısı arasında alabilir.

### Bir görevin bir ajana maliyeti

İki betik, bir ajanın bir görevi bitirmek için ne ödediğini çağrı sayısı ve okuması gereken metin olarak ölçer. Bir yanıtı, bir ipucunu, bir aracın açıklamasını ya da sunucunun yönergelerini değiştirmeden önce ve sonra çalıştırın.

`node scripts/efficiency.mjs` cihaz istemez. Bu süreçteki bir istemci, test fixture'ları arasında kayıtlı ekranlarda on bir görevi, sunucunun kendi sözlerini izleyen bir okuyucunun yapacağı gibi yapar: ekranı yönergelerin söylediği ya da bir yanıtın göstermediği yerde okur, bilinen işlemleri ancak yönergeler öyle diyorsa tek çağrıda gönderir, bir crash'in raporunu ya da logunu bir ipucu oraya yolluyorsa ister. Her görevin çağrılarını ve yanıtlarının karakter sayısını, metin ve yapılandırılmış içerik olarak, ayrıca kataloğun, yönergelerin ve birkaç tekil yanıtın boyutunu yazdırır; `--answers` her yanıtın tamamını ekler. Aynı görevler bir birim testidir, `packages/ops/test/efficiency`; her görevi çağrı sayısına bağlar, böylece bir göreve bir çağrı daha ödeten değişiklik `pnpm test`'i başarısız kılar.

`pnpm build && node scripts/bench.mjs <simulator id>` beş görevi gerçek bir modelle, her birini bir kez, bir MCP istemcisinin yazdırma kipindeki komut satırı üzerinden (`claude -p`, oturum açılmış) fixture kurulu bir simulator'da yapar: bir formu doldurup göndermek, sepete üç ürün koymak, simulator'ın Ayarlar uygulamasında bir ayarı bulup değiştirmek, uygulamayı çökertip nedenini log satırıyla söylemek, bir flow kaydedip yeniden oynatmak. İstemciye yalnızca bu çalışma kopyasının sunucusu verilir; her görevin geride bıraktığı, modelin sözünden alınmaz, sonradan cihaza sorulur. Her görev için yapılıp yapılmadığını, çağrıları, modele verilen yanıtların karakter sayısını, giren ve çıkan token'ları, turları ve süreyi yazdırır. `--android <serial>`, o emulator ve simulator üzerinde, ikisinde de fixture kurulu, ikisini de kullanabilen bir sunucuyla iki görev ekler: iki ekran arasında neyin farklı olduğu, bir kişinin soracağı gibi, ve aynısı, `use_device` ile bir seferde bir cihazda sorularak. `--tasks login,crash` bazılarını çalıştırır, `--model` modeli adlandırır, `--out` satırları JSON olarak, `--keep <dir>` her çalıştırmanın akışını yazar. Model kullanımı harcar, görev başına en çok `--budget` dolar (verilmezse 2); bir görevin tek çalıştırması tek bir gözlemdir: bir model aynı adımları iki kez atmaz.

## İç değişkenler

Bir kişinin ayarlayabilecekleri [CLI başvurusunda](docs/reference/cli.tr.md#sunucu-seçenekleri) ve onun yönlendirdiği sayfalardadır. Aşağıdaki değişkenler iç değişkenlerdir: appdyno'nun süreçlerinden biri onları bir başkasına verir ya da bir test ayarlar. Başka hiçbir şey onları ayarlamamalıdır ve herhangi biri değişebilir. `packages/appdyno/test/environment.test.ts`, TypeScript kaynaklarındaki her `APPDYNO_` adını belgelere ya da bu tabloya bağlı tutar.

| değişken                     | ayarlayan                                     | ne için                                                                                                              |
| ---------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `APPDYNO_HELPERS`            | Mac uygulamasının `appdyno` komutu            | uygulamanın hazır derlenmiş görüntüleyicisinin ve yardımcılarının yeri: ilk kullanımda hiçbir şey derlenmez          |
| `APPDYNO_DEFAULTS`           | `scripts/check-app.mjs` ve testler            | uygulama ve pencereleri için koşunun kendi tercih alanı: kişinin tercihleri olduğu gibi kalır                        |
| `APPDYNO_VERSION`            | her `appdyno` komutu, pencereleri için        | bir pencerenin Hakkında'sının söylediği sürüm: npm paketinden çalışan görüntüleyicinin okuyacağı bir bundle'ı yoktur |
| `APPDYNO_NATIVE_DIR`         | testler ve `build-helpers.mjs`                | görüntüleyicinin ve yardımcıların `~/Library/Caches/appdyno/native` yerine derlendiği yer                            |
| `APPDYNO_RUNNER_URL`         | testler                                       | simulator runner'ının zip'inin, sürümün sayfası yerine istendiği yer: sha256'sı yine paketinkidir                    |
| `APPDYNO_HELD_BY_HUB`        | hub, çalıştırdığı bir komut için              | komut hub ile birlikte biter                                                                                         |
| `APPDYNO_FORM_ALLOW_DEVICES` | masaüstü eklentisinin manifest dosyası        | kurulum formunun `--allow-devices` alanı: boş bırakılırsa liste yoktur                                               |
| `APPDYNO_FORM_ALLOW_APPS`    | masaüstü eklentisinin manifest dosyası        | aynısı, `--allow-apps` için                                                                                          |
| `APPDYNO_FORM_ALLOW_URLS`    | masaüstü eklentisinin manifest dosyası        | aynısı, `--allow-urls` için                                                                                          |
| `APPDYNO_FORM_ALLOW_WRITE`   | masaüstü eklentisinin manifest dosyası        | aynısı, `--allow-write` için: aralarında iki nokta olan klasörler, ev klasörü için `~`                               |
| `APPDYNO_FORM_TOOLSETS`      | masaüstü eklentisinin manifest dosyası        | aynısı, `--toolsets` için: aralarında virgül olan araç grupları                                                      |
| `APPDYNO_PROBE_OUT`          | kare probe'unun başlatılışı, uygulama için    | uygulamadaki probe'un karelerini yazdığı dosya                                                                       |
| `APPDYNO_VIEW_SOCKET`        | görünüm probe'unun başlatılışı, uygulama için | uygulamadaki probe'un yanıt verdiği soket                                                                            |
| `APPDYNO_RECORD_SEGMENT_S`   | `device-tests/evidence.test.ts`               | bir Android kaydının parçası, yoksa 180 sn; böylece uzun bir kaydın testi kısa sürer                                 |
| `APPDYNO_VIEWER_NO_CLICKS`   | `viewer-self-test.test.ts`                    | tıklama gönderemeyen bir görüntüleyici, yalnızca öz testin derlemesinde: tıklayan denetimler nedeniyle atlanır       |

## Modüller

`packages/` altındaki her paket yalnızca kendi kuralının izin verdiği paketleri içe aktarabilir. Örneğin `core` `protocol`'ü içe aktarabilir, başka hiçbir şeyi değil; `driver-android`, `driver-apple` ve `driver-cloud` da birbirini hiçbir zaman içe aktarmaz. Kurallar ve onları uygulayan test `packages/appdyno/test/boundaries.test.ts` içindedir. Bir paketin testleri de aynı kurala uyar; yalnızca o testin adıyla saydığı birkaçı dışında. Mimari gerektiriyorsa kuralı orada değiştirin, etrafından dolaşmayın.

`packages/appdyno/test/structure.test.ts`, `packages/*/src` içindeki her dosyayı ve bizim yazdığımız her `.kt`, `.java`, `.swift`, `.m` ve `.h` dosyasını 450 satıra, bir paketin `test`'indeki ya da `device-tests`'teki her test dosyasını da 800 satıra bağlı tutar; testin bir gerekçeyle adını verdiği dosyalar dışında. Kaynaklarda iki kez geçen 8 satırlık bir diziyi de reddeder. İki sürücünün de yaptığı şey `core`'a aittir; iOS runner'ının cihaz olmadan verdiği kararlar `ios/RunnerCore`'a, Android ajanınınkiler ise içinde framework olmayan, birim testinin ulaştığı kendine ait bir sınıfa.

`packages/appdyno/test/function-size.test.ts` aynısını bir TypeScript fonksiyonu için 200 satırda yapar ve içindeki bir closure'ı da ayrıca sayar: bir dosyanın sınırı, bir sınıf kadar durum tutan tek bir closure'ı hiç görmez. Sınırı aşanların her biri, neyinin uzun olduğuyla birlikte adıyla anılır.

## Değişiklik günlüğü

Bir kullanıcının fark edeceği bir değişiklik, `CHANGELOG.md` içinde Unreleased altındaki kendi bölümünün en üstüne tek bir satır ekler. Bir refactor, bir test, CI ya da iç bir belge hiçbir satır eklemez.

`CHANGELOG.tr.md` aynı satırları Türkçe tutar. Yapabiliyorsanız satırınızı oraya da yazın: eksik olanları bakımcı sürümden önce yazar.

## Belgeler

[Belgeler](docs/README.tr.md), bir işi adım adım anlatan rehberleri ve bir şeye bakmak için bir başvuruyu tutar. Yeni bir sayfa ikisinden birine ve dizine girer.

- **Her sayfa İngilizce ve Türkçedir**, `X.md` ve `X.tr.md`; bir değişiklik ikisinde de yapılır. `docs.test.ts` ikisini aynı satırlara, koda, sayılara ve bağlantılara bağlı tutar.
- **Bir sayı, kendi ölçtüğünüz sayıdır.** Hangi cihazda ve hangi yük altında ölçtüğünüzü söyleyin.
- **Bazı terimler Türkçede İngilizce kalır:** cold launch, warm launch, crash, flow, simulator, emulator, runner, deep link, push, setup, teardown ve host; `Flow'u Kayda Al`, `Flow'lar` ve `Crash'ler` gibi. Yaygın sözcükler Türkçedir: rapor, ajan, dokunuş, kaydırma.

[Diyagramların](docs/reference/development.tr.md#diyagramlar) ve [sitenin](docs/reference/development.tr.md#site) kendine ait birkaç kuralı var.

## Sürümler

Yayımlamayı bir bakımcı, [Sürüm çıkarmak](docs/reference/release.tr.md) sayfasına göre yapar.
