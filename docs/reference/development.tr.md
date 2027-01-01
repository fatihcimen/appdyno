# appdyno üzerinde çalışmak: linter'lar, cihaz suite'leri, boyutlar ve değişkenler

[English](development.md)

appdyno'yu değiştirecek olanlar için: her linter neyi tutar, cihaz suite'leri nasıl çalışır ve bir değişiklik nerelere dokunabilir.

[CONTRIBUTING](../../CONTRIBUTING.tr.md) ile başlayın: kurulum, denetimler ve bir commit'in nasıl yazıldığı oradadır. CI'ın neyi çalıştırdığını [Kontroller](ci.tr.md), parçaların nasıl bir araya geldiğini [Mimari](../architecture.tr.md) söyler.

## Linter'lar

### TypeScript ve JavaScript

`pnpm lint`, oxlint'i ve `prettier --check`'i çalıştırır. oxlint kodu, derleyicinin tipleriyle, typescript-eslint'in `strictTypeChecked` ve `stylisticTypeChecked` kurallarına bağlı tutar. `.oxlintrc.json` her kuralı adıyla sayar ve ayarladığı her biri için nedenini söyler. Bir düzeltme kodun yaptığını hiçbir zaman değiştirmez. Kodun, bir seçim bırakan bir kuralı nasıl karşıladığını [Sıkı lint](lint.tr.md) söyler.

- **Yeni bir kod klasörü** bir `tsconfig.json`'un `include`'una eklenir: tipler, dosyanın üstünde onu kapsayan en yakınınkidir. `script-types.test.ts`, hiçbirinin kapsamadığı her dosyanın adını verir.
- **Bir betik**, kökteki `tsconfig.json` ile bir paket kadar sıkı tutulur, çünkü elle çalıştırılır ve ona hiçbir test ulaşmaz. Bir parametrenin ve sonradan dolan boş bir dizinin JSDoc tipi vardır: `/** @param {string} serial */`.

### Geri kalan her şey

`scripts/lint-native.sh`, `.mise.toml`'un sabitlediği linter'ları çalıştırır ve herhangi bir uyarıda başarısız olur.

| ne              | neyle tutulur                                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| shell betikleri | shellcheck ve shfmt. `ci.sh` zsh'tir, shellcheck onu okumaz, bu yüzden onu `zsh -n` ayrıştırır                                     |
| workflow'lar    | actionlint ve zizmor                                                                                                               |
| Swift           | `.swiftlint.yml` ile, `--strict` altında SwiftLint; pencere için de neye hangi thread'den erişilebileceğine dair Swift 6 kuralları |
| Kotlin          | `android/.editorconfig` ile ktlint, her modülün `lint.xml`'i ile Android Lint                                                      |
| Objective-C     | `.clang-format` ile clang-format, Xcode'un önerdiği uyarılar ve clang statik analizörü                                             |
| cask            | CI'da `brew style`. Homebrew'a gem kurar, bu yüzden size ait bir Mac'te onun yerine `ruby -c` geçer                                |

- `clang-format -i <file>` bir biçimi düzeltir, ara sıra ikinci bir geçişte.
- Bir API'nin bloğunun verdiği ve kodun okumadığı bir parametre `__unused` ile işaretlenir.
- Bu uyarılar yalnızca lint'e aittir. Bir Mac'in viewer'ı ilk kullanımda derlediği bayraklar olduğu gibi kalır: daha yeni bir clang'ın yeni bir uyarısı bir kişiyi viewer'sız bırakmamalıdır.

## Birim testleri

`pnpm test` her paketin `test` klasörünü cihaz olmadan çalıştırır.

- **Paylaşılan sahteler**, yani bir cihazınki, bir ajanınki, bir saatinki ve dahası, hiçbir yayımlanan pakete girmeyen `packages/testing` içindedir. Bir test birini dosyasıyla alır, `@appdyno/testing/fake-device.js` gibi.
- **Testleri birini alan bir paket** `@appdyno/testing`'i kendi `package.json`'unda listeler. `packages/testing`'in kendisinin bağlı olduğu bir paket bunu yapamaz, çünkü pnpm döngüyü reddeder: onlar için kökteki `package.json` listeler.
- **Durum.** Her test dosyası, `packages/appdyno/test/no-real-state.setup.ts` ile kendine ait bir durum klasöründe çalışır. Testlerinin her biri boş bir klasör isteyen bir dosya `APPDYNO_STATE_DIR`'ı kendi `beforeEach`'inde stub'lar.

## Cihaz suite'leri

`device-tests` içindeki suite'ler gerçek bir emulator'da, simulator'da ya da telefonda çalışır ve onun adını siz verirsiniz. Hiçbir zaman varsayılan bir cihaz yoktur, çünkü başka cihazlar da bağlı olabilir.

Ajanı, fixture uygulamalarını ve iOS runner'ını derleyin, Android fixture'larını kurun, sonra suite'leri çalıştırın:

```sh
(cd android && ./gradlew :agent:assembleDebug :netprobe:assembleRelease :fixture:assembleDebug :fixture:assembleRelease :fixture:bundleDebug :fixture:assembleDebugAndroidTest :push-fixture:assembleDebug)
adb -s <serial> install -r -g android/fixture/build/outputs/apk/debug/fixture-debug.apk
adb -s <serial> install -r -g android/push-fixture/build/outputs/apk/debug/push-fixture-debug.apk
(cd ios && xcodebuild build-for-testing -project Appdyno.xcodeproj -scheme Runner \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath .derived)
APPDYNO_ANDROID_SERIAL=<serial> APPDYNO_IOS_UDID=<udid> pnpm test:device
```

`demo.test.ts`, `pnpm build`'den sonra `node scripts/build-samples.mjs`'in derlediği örnek uygulamayı kurar.

`pnpm test:device device-tests/android.test.ts` tek bir dosyayı çalıştırır. Yalnızca elinizdeki cihazın değişkenini ayarlayın: cihazı adlandırılmamış bir suite atlanır.

| değişken                 | cihaz                                                                                                            |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `APPDYNO_ANDROID_SERIAL` | bir emulator ya da bir Android telefon                                                                           |
| `APPDYNO_IOS_UDID`       | bir simulator                                                                                                    |
| `APPDYNO_IPHONE_UDID`    | bir iPhone; ayrıca [imzalı bir runner](../guides/iphone.tr.md#bir-ekiple-imzalamak) ister                        |
| `APPDYNO_WATCH_UDID`     | saat uygulamasını `ios/FixtureWatch`'tan kendisi derleyen `apple-watch.test.ts` için bir Apple Watch simulator'ı |

- **Önce hub'ı kapatın**, yani `appdyno hub`'ın ve Mac uygulamasının penceresini. Bir cihazda aynı anda tek bir ajan çalışır ve ikinci gelen `AGENT_CONFLICT` ile durur. Açık bir hub, çalışan bir emulator'ı ya da simulator'ı kendiliğinden alır, bir suite'in iki bağlantısı arasında bile.
- **`ios/` içindeki bir değişiklikten sonra** `node packages/appdyno/dist/main.js ios build`, çalışma kopyasının runner'larını, simulator'ınkini ve iPhone'unkini, yeniden derler. Daha eskisini alan bir oturum bunu yanıtında, onu derleyen satırla söyler. Bir sunucu yeni build'i, runner'ını bir sonraki başlatışında alır.
- **Fixture'ın kendi test case'leri** Android'de test APK'sı, iOS'ta `ios/FixtureTests`'tir. `measure-wrap.test.ts` onları appdyno olmayan bir runner olarak çalıştırır.

`scripts/ci.sh` her denetimi bu Mac'te çalıştırır ve sonuçları kaydeder. Onları [Hangi suite nerede çalışır](ci.tr.md#hangi-suite-nerede-çalışır) listeler.

## Bir görevin bir ajana maliyeti

İki betik, bir ajanın bir görevi bitirmek için ne ödediğini, çağrı sayısı ve okuması gereken metin olarak ölçer. Bir yanıtı, bir ipucunu, bir aracın açıklamasını ya da sunucunun yönergelerini değiştirmeden önce ve sonra çalıştırın.

### Cihaz ve model olmadan

`node scripts/efficiency.mjs`, test fixture'ları arasında kayıtlı ekranlarda on bir görevi, sunucunun kendi sözlerini izleyen bir okuyucunun yapacağı gibi yapar. Her görevin çağrılarını ve yanıtlarının karakter sayısını, ayrıca kataloğun, yönergelerin ve birkaç tekil yanıtın boyutunu yazdırır. `--answers` her yanıtın tamamını ekler.

Aynı görevler bir birim testidir, `packages/ops/test/efficiency`; her görevi çağrı sayısına bağlar: bir göreve bir çağrı daha ödeten bir değişiklik `pnpm test`'i başarısız kılar.

### Gerçek bir modelle

```sh
pnpm build && node scripts/bench.mjs <simulator id>
```

Beş görevi, her birini bir kez, bir MCP istemcisinin yazdırma kipindeki komut satırı üzerinden (`claude -p`, oturum açılmış), fixture kurulu bir simulator'da yapar:

- bir formu doldurup göndermek
- sepete üç ürün koymak
- simulator'ın Ayarlar uygulamasında bir ayarı bulup değiştirmek
- uygulamayı çökertip nedenini log satırıyla söylemek
- bir flow kaydedip yeniden oynatmak

İstemciye yalnızca bu çalışma kopyasının sunucusu verilir. Her görevin geride bıraktığı, modelin sözünden alınmaz, sonradan cihaza sorulur. Her görevin yapılıp yapılmadığını, çağrılarını, modele verilen karakterleri, giren ve çıkan token'ları, turları ve süreyi yazdırır.

| seçenek               | ne yapar                                                                                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--android <serial>`  | o emulator ve simulator üzerinde, tek bir sunucuyla iki görev ekler: iki ekran arasında neyin farklı olduğu ve aynısı, `use_device` ile sırayla sorularak |
| `--tasks login,crash` | bazılarını çalıştırır                                                                                                                                     |
| `--model`             | modeli adlandırır                                                                                                                                         |
| `--out`               | satırları JSON olarak yazar                                                                                                                               |
| `--keep <dir>`        | her çalıştırmanın akışını saklar                                                                                                                          |
| `--budget`            | bir görevin harcayabileceği en çok dolar, verilmezse 2                                                                                                    |

Model kullanımı harcar ve bir görevin tek çalıştırması tek bir gözlemdir: bir model aynı adımları iki kez atmaz.

## Kod nereye aittir

- **`packages/core`**, iki sürücünün de yaptığını tutar. `protocol`'ü içe aktarabilir, başka hiçbir şeyi değil; `driver-android`, `driver-apple` ve `driver-cloud` da birbirini hiçbir zaman içe aktarmaz. Her paketin kuralı `boundaries.test.ts` içindedir. Bir paketin testleri de aynı kurala uyar, o testin adıyla saydığı birkaçı dışında.
- **`packages/ops`** bir istemcinin çağırdığıdır, `packages/hub` ise onun üstünde hub'ın ve bir pencerenin denetleyicisi. Hub'ın `ops`'tan aldığı, `ops`'un `index.ts`'inde dışarı verdiğidir.
- **`ios/RunnerCore`**, iOS runner'ının cihaz olmadan verdiği kararları tutar. Android ajanınınkiler, içinde framework olmayan, birim testinin ulaştığı kendine ait bir sınıftadır.

`structure.test.ts` ve `function-size.test.ts`, [CONTRIBUTING](../../CONTRIBUTING.tr.md#kodu-yazmak) sayfasının listelediği boyutları tutar. Bir closure ayrıca da sayılır: bir dosyanın sınırı, bir sınıf kadar durum tutan tek bir closure'ı hiç görmez.

## Yeni bir platform

Bir platform tek bir sürücü paketidir. Derleyici bunların her birini portun tamamına bağlı tutar; ölçmenin hiçbir yolu olmayan şey için `cannot` vardır:

- kendine ait bir araçla listelediği her cihaz türü için bir `DeviceProvider`: Apple'ın simulator'ları ve iPhone'ları iki türdür
- bir `Device`, bir `PlatformScreen` ve bir `MeasureSource`

Paketin dışında şunları alır; listeyi `platforms.test.ts` tutar:

- `packages/protocol/src/messages.ts` içindeki `PLATFORMS`
- `packages/core/src/device.ts` ve `packages/perf/src/dashboard/format.ts` içinde ona göre anahtarlanmış tablolar
- `packages/appdyno/src/providers.ts` içindeki sağlayıcıları
- `boundaries.test.ts` içindeki kuralı

## Daha yeni bir Perfetto

Android'in trace'lerini okuyan Perfetto trace processor'ı `packages/driver-android/src/tools.ts` içinde, sürümüyle ve sürümünün her zip için yayımladığı sha256 ile sabitlenir. Uygulamanın build'i de aynı sabiti alır.

Daha yeni bir sürümü, Android sürücüsünün gönderdiği her sorgu ondan aynı sütunları okuduğunda ve açılış sayıları tuttuğunda, `perf`, `measures-android` ve `frame-cause` suite'leri bir API 34 emulator'ında geçerek sabitleyin.

## Kendine özgü anlamı olan sözcükler

| sözcük                          | burada ne demek                                                                                                                              |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **place**                       | hub'ın penceresinde bir cihazın duracağı yerde duran şey: Yapay Zekâ İstemcileri ve Yardım. `HubServices` bunların bu Mac'ten istedikleridir |
| **words**                       | `WordsTable.m` ve `wordsOf` içindeki, bir kişi için yazılmış metinler                                                                        |
| **need**                        | bir kişiyle bir cihaz arasında duran şey, düzeltmesiyle birlikte                                                                             |
| **said**, **heard**             | bir sürecin yazdığı ve karşı tarafın ondan aldığı; viewer'ın hattında ya da bir komutun çıktısında                                           |
| bir çalıştırmayı **keep** etmek | kayıtlarını kapı için saklamak                                                                                                               |
| **source**                      | bir pencerenin gösterdiğinin kaynağı ya da bir sayıyı ölçen şey                                                                              |

## Dahili değişkenler

Bir kişinin ayarlayabilecekleri [CLI başvurusunda](cli.tr.md#sunucu-seçenekleri) ve onun yönlendirdiği sayfalardadır. Aşağıdaki değişkenler dahilidir: appdyno'nun süreçlerinden biri onları bir başkasına verir ya da bir test ayarlar. Başka hiçbir şey onları ayarlamamalıdır ve herhangi biri değişebilir.

`environment.test.ts`, TypeScript kaynaklarındaki her `APPDYNO_` adını belgelere ya da bu tabloya bağlı tutar.

| değişken                     | ayarlayan                                     | ne için                                                                                                              |
| ---------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `APPDYNO_HELPERS`            | Mac uygulamasının `appdyno` komutu            | uygulamanın hazır derlenmiş görüntüleyicisinin ve yardımcılarının yeri: ilk kullanımda hiçbir şey derlenmez          |
| `APPDYNO_DEFAULTS`           | `scripts/check-app.mjs` ve testler            | uygulama ve pencereleri için koşunun kendi tercih alanı: kişinin tercihleri olduğu gibi kalır                        |
| `APPDYNO_VERSION`            | her `appdyno` komutu, pencereleri için        | bir pencerenin Hakkında'sının söylediği sürüm: npm paketinden çalışan görüntüleyicinin okuyacağı bir bundle'ı yoktur |
| `APPDYNO_NATIVE_DIR`         | testler ve `build-helpers.mjs`                | görüntüleyicinin ve yardımcıların `~/Library/Caches/appdyno/native` yerine derlendiği yer                            |
| `APPDYNO_RELEASE_URL`        | testler                                       | bir sürümün dosyalarının, sayfası yerine istendiği yer: her birinin sha256'sı yine paketinkidir                      |
| `APPDYNO_HELD_BY_HUB`        | hub, çalıştırdığı bir komut için              | komut hub ile birlikte biter                                                                                         |
| `APPDYNO_BY_PERSON`          | hub'ın çalıştırdığı bir komut                 | başlattığı lane'ler: çağrıları ajanın değil, bir kişinindir                                                          |
| `APPDYNO_FORM_ALLOW_DEVICES` | masaüstü eklentisinin manifest dosyası        | kurulum formunun `--allow-devices` alanı: boş bırakılırsa liste yoktur                                               |
| `APPDYNO_FORM_ALLOW_APPS`    | masaüstü eklentisinin manifest dosyası        | aynısı, `--allow-apps` için                                                                                          |
| `APPDYNO_FORM_ALLOW_URLS`    | masaüstü eklentisinin manifest dosyası        | aynısı, `--allow-urls` için                                                                                          |
| `APPDYNO_FORM_ALLOW_WRITE`   | masaüstü eklentisinin manifest dosyası        | aynısı, `--allow-write` için: aralarında iki nokta olan klasörler, ev klasörü için `~`                               |
| `APPDYNO_FORM_TOOLSETS`      | masaüstü eklentisinin manifest dosyası        | aynısı, `--toolsets` için: aralarında virgül olan araç grupları                                                      |
| `APPDYNO_PROBE_OUT`          | kare probe'unun başlatılışı, uygulama için    | uygulamadaki probe'un karelerini yazdığı dosya                                                                       |
| `APPDYNO_VIEW_SOCKET`        | görünüm probe'unun başlatılışı, uygulama için | uygulamadaki probe'un yanıt verdiği soket                                                                            |
| `APPDYNO_RECORD_SEGMENT_S`   | `device-tests/evidence.test.ts`               | bir Android kaydının parçası, yoksa 180 sn; böylece uzun bir kaydın testi kısa sürer                                 |
| `APPDYNO_VIEWER_NO_CLICKS`   | `viewer-self-test.test.ts`                    | tıklama gönderemeyen bir görüntüleyici, yalnızca öz testin derlemesinde: tıklayan denetimler nedeniyle atlanır       |

## Diyagramlar

Diyagramlar `docs/images` içinde elle yazılmış SVG'lerdir, üreteç yoktur. Bir tane çizmek için başka birinin stil bloğunu kopyalayın ve onun biçimlerine bağlı kalın: mavi sizin Mac'iniz, turkuaz ya da mor cihaz, pembe soran kimse.

- **İki dosya, Türkçede iki dosya daha:** açık `X.svg` ve koyu `X.dark.svg`, `X.tr.svg` ve `X.tr.dark.svg`. Ona iki temada da bakın.
- **Bir sayfa onları bir `<picture>` içinde gösterir**; `<source media="(prefers-color-scheme: dark)">` GitHub'ın temasını izler. Bir SVG'nin içindeki media query ise sisteminkini izler.
- **Her birinin kendi zemini vardır**, böylece her sayfada okunur. Söylediklerini koda `docs.test.ts` bağlı tutar.

## Site

[appdyno.dev](https://appdyno.dev), Astro ve Starlight kullanan bir workspace paketi olan `site/` içinden derlenir.

- **Belgeleri `docs/` içindeki dosyalardır** ve her derlemede oldukları gibi okunur: `X.md` `/docs/X/` adresindeki, `X.tr.md` ise `/tr/docs/X/` adresindeki sayfadır. Bir belgedeki değişiklik `site/` içinde hiçbir şey gerektirmez.
- **Ana sayfa** `site/src/components/home` içindedir; açılışındaki telefon ve zaman çizgisi `site/src/components/clock` içindedir. Öteki sayfaların her birinin, bunların yanında kendi klasörü vardır.
- **Her sözcük** `site/src/i18n` içindedir: bir sayfanınkiler oradaki kendi klasöründe, bütün sayfaların paylaştıkları `en.ts` ile `tr.ts` içinde, iki dilde de anahtarı anahtarına.
- Sayfada dolaşan **ejderha** `site/src/components/mascot` içindedir. Sayfa, modelinin kemiklerini ve kliplerini `names.ts` içindeki adlarla bulur; `models` bu adları dosyada korur, `check` de commit edilmiş dosyayı bu adlara bağlı tutar. Yalnızca sıkıştırılmış model commit edilir.

```sh
pnpm --filter @appdyno/site dev          # site localhost'ta; kaydedilen bir belge ya da bileşen yeniden gösterilir
pnpm --filter @appdyno/site check        # tipleri ve kendi testleri
pnpm --filter @appdyno/site build        # bütün site, site/dist içine
pnpm --filter @appdyno/site check:dist   # derlemedeki her bağlantı, görsel ve çapa, bir de her sayfanın head'i
pnpm --filter @appdyno/site models DIR   # DIR içindeki dyno.glb'yi site/public/models içine sıkıştırır
```

`pnpm run ci` sitenin derlemesini dışarıda bırakır. `.github/workflows/site.yml` bunları `site/` ya da `docs/` içine dokunan bir pull request'te çalıştırır ve `main`'e bir push'ta GitHub Pages'e yayımlar.
