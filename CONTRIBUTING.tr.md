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

- `type`; `feat`, `fix`, `perf`, `refactor`, `test`, `docs`, `build`, `ci` ya da `chore`'dur. Kapsam isteğe bağlıdır, `fix(ios): ...` gibi.
- Nedeni ve okurun bunun ötesinde gereksindiği, boş bir satırdan sonra gövdeye girer.
- `git log` içindeki eski konular daha uzundur. Yenilerini buna göre yazın.

## Değişiklik günlüğü

Bir kullanıcının fark edeceği bir değişiklik, `CHANGELOG.md` içinde Unreleased altındaki kendi bölümünün en üstüne tek bir satır ekler. Bir refactor, bir test, CI ya da iç bir belge hiçbir satır eklemez.

`CHANGELOG.tr.md` aynı satırları Türkçe tutar. Yapabiliyorsanız satırınızı oraya da yazın: eksik olanları bakımcı sürümden önce yazar.

## Belgeler

[Belgeler](docs/README.tr.md), bir işi adım adım anlatan rehberleri ve bir şeye bakmak için bir başvuruyu tutar. Yeni bir sayfa ikisinden birine ve dizine girer.

- **Her sayfa İngilizce ve Türkçedir**, `X.md` ve `X.tr.md`; bir değişiklik ikisinde de yapılır. `docs.test.ts` ikisini aynı satırlara, koda, sayılara ve bağlantılara bağlı tutar.
- **Bir sayı, kendi ölçtüğünüz sayıdır.** Hangi cihazda ve hangi yük altında ölçtüğünüzü söyleyin.
- **Bazı terimler Türkçede İngilizce kalır:** cold launch, warm launch, crash, flow, simulator, emulator, runner, deep link, push, setup, teardown ve host; `Flow'u Kayda Al`, `Flow'lar` ve `Crash'ler` gibi. Crash olan bir uygulama için `Uygulama çöktü` yazılır: fiil Türkçedir. Yaygın sözcükler Türkçedir: rapor, ajan, dokunuş, kaydırma.

[Diyagramların](docs/reference/development.tr.md#diyagramlar) ve [sitenin](docs/reference/development.tr.md#site) kendine ait birkaç kuralı var.

## Sürümler

Yayımlamayı bir bakımcı, [Sürüm çıkarmak](docs/reference/release.tr.md) sayfasına göre yapar.
