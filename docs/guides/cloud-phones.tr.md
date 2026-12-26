# Buluttaki gerçek telefonlar: BrowserStack ve TestMu

[English](cloud-phones.md)

Kaydettiğiniz flow'ları BrowserStack'in ve TestMu'nun gerçek Android telefonlarında ve iPhone'larında çalıştırın ya da ajanınız orada çalışsın.

BrowserStack App Automate'te ya da Ocak 2026'ya kadar adı LambdaTest olan TestMu AI'da, planında uygulama otomasyonu olan bir hesap gerekir. Mac'ten de Linux'tan da, Android için de iOS için de çalışır. Bir oturumun her dakikasını servis ücretlendirir ya da kotanızdan sayar; bu yüzden önce [neye mal olduğunu](#neye-mal-olur-ve-ne-bitirir) okuyun.

## Anahtarları ayarlayın

Kullanıcı adınızı ve erişim anahtarınızı appdyno'ya ortam değişkenleriyle, her servisin kendi kullandığı adlarla verin:

| servis       | değişkenler                                        | nerede bulunur                                                           |
| ------------ | -------------------------------------------------- | ------------------------------------------------------------------------ |
| BrowserStack | `BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY` | [hesabınızın ayarları](https://www.browserstack.com/accounts/settings)   |
| TestMu       | `LT_USERNAME`, `LT_ACCESS_KEY`                     | [hesabınızın güvenlik sayfası](https://accounts.lambdatest.com/security) |

Yalnızca oradan okunurlar. appdyno onları hiçbir dosyaya yazmaz; bir yanıtta, logda ya da raporda yerlerinde `•••` gösterir.

## Bir telefon bulun

```sh
appdyno devices --cloud "pixel 16"
```

```text
browserstack:Google Pixel 9-16.0 (android)
testmu:Pixel 9-16 (android)
```

Sözcüklerin her biri serviste, modelde, sürümde ya da platformda geçmelidir. `--device` bir adı listelendiği gibi alır: servis, model ve sistemin sürümü; içinde boşluk olduğu için tırnak içinde. Listelemek ücretsizdir.

## Flow'ları orada çalıştırın

```sh
appdyno test flows/ --device 'browserstack:Google Pixel 9-16.0' --device 'testmu:iPhone 17-26' \
  --install app-debug.apk --install App.ipa --artifacts report
```

`--install`, build'i dosyalarından önce her telefona kurar; her platform için bir build verilir. Oradaki bir telefon size gelmeden önce silinir ve içinde uygulamanız yoktur; bu yüzden `--install` olmadan çalıştırma başarısız olur ve hiçbir oturum başlamaz.

- Android için bütün split'leri içeren tek bir APK verin, `gradlew assembleDebug` öyle yapar. iOS için cihaza göre imzalanmış bir `.ipa` verin: `.app` simulator içindir.
- Build o şirkete gönderilir ve çalıştırma bunu göndermeden önce söyler. Aynı dosya bir kez gönderilir: sonraki seferde oradaki yükleme yeniden kullanılır.
- Rapor, `junit.xml`, `pr.md` ve çıkış kodu [her çalıştırmadaki](flows-ci.tr.md#bir-işin-çalıştırdığı-komut) gibidir. Her telefonun yanında, oturumun videosunu ve loglarını tutan kendi sayfasının bağlantısı durur. TestMu tek bir oturum için adres belgelemiyor; orada bağlantı oturumların listesine gider.
- `--parallel` ile dosyalar telefonlarda aynı anda, her biri kendi oturumunda çalışır: [Lane'lerde çalıştırmak](../reference/flow-runs.tr.md#lanelerde-çalıştırmak). Planınızda bir oturuma daha yer yoksa hemen reddedilir.

## GitHub Actions'ta

İki anahtarı [deponun secret'ları](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets) olarak kaydedin; sonra bu workflow'u kendi derleme adımınız, APK'nız ve telefonlarınızla kopyalayın:

```yaml
name: cloud-flows
on: [pull_request]
permissions:
  contents: read
jobs:
  flows:
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version: 22
      - run: ./gradlew assembleDebug
      - run: >-
          npx -y appdyno test flows/
          --device 'browserstack:Google Pixel 9-16.0'
          --device 'browserstack:Samsung Galaxy S25 Ultra-15.0'
          --install app/build/outputs/apk/debug/app-debug.apk
          --artifacts report
        env:
          BROWSERSTACK_USERNAME: ${{ secrets.BROWSERSTACK_USERNAME }}
          BROWSERSTACK_ACCESS_KEY: ${{ secrets.BROWSERSTACK_ACCESS_KEY }}
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        if: ${{ !cancelled() }}
        with:
          name: flows
          path: report
```

Fork'tan gelen bir pull request secret almaz; orada çalıştırma bir telefona ulaşmadan başarısız olur. Bir `.ipa` da bu Linux runner'ından test edilebilir, ama onu yalnızca bir Mac derleyebilir.

## Ajanınızla

Bir ajan böyle bir telefonu ancak siz sunucuyu eklediğiniz yerde izin verirseniz kullanır:

```sh
npx -y appdyno mcp --allow-cloud
```

Sunucunun ortamında anahtarlar da olmalıdır. Sonra telefonu adıyla isteyin. `cloud` ile `list_devices` onu bulur, `use_device` seçer, build'inizle `manage_app` `install` da oturumu başlatır. Bundan sonra ajan elindeki araçlarla okur, dokunur, yazar ve ekran görüntüsü alır. `--locked`, `--allow-cloud` bayrağını reddeder.

## Neye mal olur ve ne bitirir

Bir telefonu seçmek ücretsizdir. **Oturum, build kurulunca başlar** ve kurulumun yanıtı bunun ücretli olduğunu söyler. Şunlarla biter:

- `appdyno test` o telefonun dosyalarını bitirince, bir hatadan ya da Ctrl-C'den sonra da;
- ajan o telefonla `manage_simulator` `shutdown` çağırınca ya da sunucusu kapanınca;
- 4 dakika hiç çağrı gelmeyince;
- appdyno öldürüldüyse ya da bağlantısı koptuysa, son çağrıdan 5 dakika sonra servisin kendisi tarafından.

Biten bir oturum hiçbir zaman kendiliğinden yeniden başlamaz: sonraki çağrı `DEVICE_GONE` ile reddedilir, build'i kurmak yenisini başlatır. `appdyno tap-screen` gibi tek bir komut böyle bir telefonu kullanmaz, çünkü oturumu komutla birlikte biterdi.

## Orada çalışmayanlar

Bu servisler bir programın ekrana dokunmasına, onu okumasına ve görüntüsünü almasına izin verir. Cihazın kendisine bir yol vermezler; bu yüzden gerisi `UNSUPPORTED` ile reddedilir, hiçbir zaman uydurulmaz:

| orada olmayan                                      | yerine                                                                        |
| -------------------------------------------------- | ----------------------------------------------------------------------------- |
| ağı yakalamak, taklit etmek ya da bozmak           | makinenize bağlı bir simulator, emulator ya da telefon                        |
| performans ölçmek, `--measure` dahil               | aynısı                                                                        |
| konum ve ekranı döndürmek dışındaki cihaz ayarları | aynısı                                                                        |
| push'lar, aramalar, Face ID ve parmak izi          | aynısı                                                                        |
| uygulamanın dosyaları, görünümleri ve logu         | log, oturumun sayfasında                                                      |
| canlı pencere ve appdyno'nun kendi videosu         | video, oturumun sayfasında                                                    |
| iPhone'da `fresh clear` ve önceden verilen izinler | her kurulum temiz bir telefonda başlar; uygulamanın kendi sorusunu yanıtlayın |
| makinenizdeki ya da özel bir ağdaki sunucu         | internetten ulaşılan bir test sunucusu: appdyno onların tünellerini açmaz     |

İki servis de bir iOS build'ini kendi sertifikasıyla yeniden imzalar; bu yüzden push gibi sizin sertifikanızı isteyen bir özellik orada çalışmayabilir.

## Neyi saklarlar

Gönderdiğiniz build serviste kalır: BrowserStack'te 30 gün, TestMu'da ise 30 gün kullanılmayana kadar. Video, ekranda görünen her şeyi gösterir. appdyno ikisinden de yazdığını oturumun metin logunda maskelemesini ister. Bu, videoyu kapsamaz; [BrowserStack'in kendi belgesine göre](https://www.browserstack.com/docs/app-automate/appium/hide-sensitive-data) oradaki Appium logunu da kapsamaz. TestMu'nun Appium logu [her komutu kaydeder](https://www.testmuai.com/support/docs/debugging-logs/), belgeleri maskenin onu kapsadığını söylemez. Bu yüzden orada yazılanı oturumun sayfasında okunabilir sayın: bir test hesabıyla oturum açın ve yalnızca onlarla paylaşabileceğiniz bir build gönderin.

## Neler denendi

Sürücü, iki servisin Aralık 2026'daki belgelerine göre yazıldı, orada yazılı yanıtların bir kopyasıyla test edildi; oturumu, ikisinden de istediği sürüm olan Appium 3.9.0'da denendi. Henüz gerçek bir hesapta çalışmadı. Orada bir şey reddedilirse iletiyle birlikte [bize yazın](https://github.com/fatihcimen/appdyno/issues): iletide anahtar bulunmaz.

## Sırada ne var

- [Flow'lar](flows.tr.md): önce bir simulator'da ya da emulator'da kaydedin, orada bir dakika hiçbir şeye mal olmaz.
- [GitHub Actions'ta mobil regresyon testleri](flows-ci.tr.md): aynı çalıştırma, runner'ın bir emulator'ında.
- [Sorun giderme](troubleshooting.tr.md): bir hata iletisinden çıkış yolunu bulun.
