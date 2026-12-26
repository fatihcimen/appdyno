# Uygulamalar: açmak, kurmak, veriler, izinler ve fotoğraflar

[English](apps.md)

`launch_app`, `manage_app` ve `transfer_files` her cihazda ne yapar ve neyi reddeder.

## Bir uygulamayı başlatmak

```sh
appdyno launch-app --app dev.example.shop --restart
```

`launch_app` uygulamayı başlattığını mı, yeniden başlattığını mı, yoksa olduğu ekranla öne mi getirdiğini söyler. `restart`, `args`, `env` ve `language` çalışan uygulamayı önce durdurur.

| ret               | neden                                                                                  |
| ----------------- | -------------------------------------------------------------------------------------- |
| `NOT_FOUND`       | cihazda böyle bir uygulama yok. Olanları `manage_app list` adlandırır                  |
| `APP_NOT_RUNNING` | uygulama başlarken kapandı. Yanıtta crash raporunun nedeni ve son log satırları vardır |

Bir iPhone'da ilk açılış, runner uygulamanın erişilebilirliğini yüklerken 60 s'ye kadar sürebilir.

### Uzun ya da sağdan sola bir dilde

`language` `en-XA` uygulamayı uzun metinlerle, `ar-XB` sağdan sola başlatır. Ardından `types: ["textClipped"]` ile `check_screen` `accessibility`, kesilmiş olabilecek metni söyler.

- iOS'ta yalnızca uygulamanın yerelleştirilmiş olarak aradığı metinler değişir. Sistemin denetimi sığan satırları da söyler; her birine `take_screenshot` `ref` ile bakın.
- Android'de sözcükler yalnızca build `pseudoLocalesEnabled` kullanıyorsa, düzen de yalnızca `android:supportsRtl` ile değişir.

## Kurmak ve derlemek

```sh
appdyno manage-app install --path app/build/outputs/apk/debug/app-debug.apk
```

`manage_app install` uygulamanın verisini korur ve hiçbir şey sormaz. `fresh: true` uygulamayı önce kaldırır; bu yüzden `manage_app uninstall` gibi kişiye sorar. Kurulum bundan sonra başarısız olursa yanıt uygulamanın gittiğini söyler.

`manage_app build_and_run` bir projeyi derler, kurar ve açar. Her seferinde kişiye sorar, çünkü bir derleme projenin kendi betiklerini bu Mac'te çalıştırır. Yalnızca `--allow-build` ile başlatılan bir sunucu sormadan derler. Proje, sunucunun yazabildiği bir klasörde olmalıdır. Başarısız derleme `BUILD_FAILED` ve derlemenin söyledikleriyle reddedilir.

`--allow-apps` altında yalnızca listenin adlandırdığı bir uygulama, dosyasındaki kimliğe göre kurulur ve `build_and_run` reddedilir.

### Android bir kurulumu reddederse

| kod                   | neden                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| `PERMISSION_REQUIRED` | cihazdaki uygulama başka bir anahtarla imzalanmış. Yalnızca verisini silen `manage_app uninstall` yer açar |
| `INVALID_ARGUMENT`    | cihazda daha yeni bir sürüm var                                                                            |
| `UNSUPPORTED`         | yer yok, Android uygulamanın minSdk'sından eski ya da yerel kitaplıklar başka bir işlemci için             |

### Tek bir Android uygulamasının birden çok dosyası

`files`, bir uygulamanın APK'sını bölünmüş APK'larıyla ya da `.dm` dosyalarıyla birlikte, `adb install-multiple` gibi kurar. Bir `.dm`, yanında kendi adını taşıyan bir APK ister (`app.dm`, `app.apk` ile gider). Farklı uygulamaların dosyaları, cihaza bir şey ulaşmadan reddedilir. Bir iOS uygulaması her zaman tek dosyadır.

### Paketler

| `path`               | cihaz             | ne kurar                                                     |
| -------------------- | ----------------- | ------------------------------------------------------------ |
| `.apk`               | Android           | dosyayı                                                      |
| `.aab`, `.apks`      | Android           | bu cihazın istediği parçaları; Google'ın bundletool'u seçer  |
| `.app`, `.ipa`       | simulator, iPhone | uygulamayı                                                   |
| `.zip`               | simulator, iPhone | en üstündeki tek `.app`'i, bir CI artifact'ının tuttuğu gibi |
| `.xcarchive`         | simulator, iPhone | `Products/Applications` içindeki uygulamayı                  |
| yok ya da bir klasör | hepsi             | hiçbir şey. Bulduğu build'leri önerir                        |

Bir `.aab` bu Mac'in debug anahtarıyla, `~/.android/debug.keystore` ile imzalanır; o yoksa reddedilir. Bir `.apks` kendi imzasını korur.

bundletool 1.18.3, ilk gerektiğinde Google'ın sürümünden indirilir ve özetiyle doğrulanır. Bu, önce kişiye sorulur. `appdyno tools install bundletool` onu önceden getirir, `APPDYNO_BUNDLETOOL` sizinkini adlandırır. Bir Java ister: `JAVA_HOME`, macOS'in bulduğu JDK ya da Android Studio'nunki.

Öbür tür cihaz için yapılmış bir build, hiçbir şey gönderilmeden `UNSUPPORTED` ile reddedilir. Bir `.ipa` cihaz build'idir, bu yüzden simulator onu reddeder: `xcodebuild -destination 'generic/platform=iOS Simulator'` ile derleyin.

### Bulunan derlemeler

`path` olmadan ya da bir klasörle, `manage_app install` hiçbir şey kurmaz ve bu Mac'teki en yeni build'leri, en çok 10 tane, önerir. Her biri adı, yaşı ve onu kuran yolla gelir. Şuralara bakar:

- Xcode'un DerivedData'sı
- `manage_app build_and_run`'ın derlediği her projenin ya da verilen klasörün Gradle çıktıları, `build/outputs`, en çok dört klasör derine
- verilen bir klasörde, `xcodebuild -derivedDataPath`'in yazdıkları da

## Hiç sorulmamışa dönen bir izin

`grant`, `revoke` ve `reset_permission`, `service` alır: `camera`, `microphone`, `location`, `contacts`, `notifications`, `photos` ya da Android'de bir iznin tam adı.

Android'de `reset_permission` bir izni, yeni kurulmuş gibi hiç sorulmamış haline, veri kaybetmeden döndürür. Sistem uygulamayı kapatır ve uygulama izni bir sonraki gerektiğinde yeniden sorar. `reset_permission` ve `revoke` önce kişiye sorar; kişinin kendi yanıtları oturum sonunda geri konur.

Bir sözcük, isteminin uygulamanın istediği bütün izinlerini kapsar: `location` hassas ve yaklaşık konum, `photos` görseller ve videolardır. İzin vermek, tam adları gereken arka plan konumunu ve seçilen fotoğrafları kapsamaz. Bilinmeyen bir sözcük, uygulamanın istedikleri söylenerek reddedilir.

## Bir uygulamanın dosyaları, tercihleri ve veritabanları

```sh
appdyno transfer-files list --app dev.example.shop
appdyno transfer-files prefs --app dev.example.shop --key theme
appdyno transfer-files sql --app dev.example.shop --path databases/shop.db --value "SELECT * FROM orders"
```

Bu, simulator'da her uygulamada, Android'de debuggable bir build'de ve bir iPhone'da geliştirme için imzalanmış bir uygulamada çalışır. Android'de bir release build ve App Store'dan bir uygulama nedeniyle reddedilir. iOS'ta `app`, bir App Group'un kimliği olabilir: `group.…`.

### Dosyalar

`list`, uygulamanın dosyalarını en üstten ya da `path` altından, boyutlarıyla bir ağaç olarak verir. `value` kaç düzey inileceğidir, verilmezse 2. Bir liste en çok 200 satırdır ve kaç tane daha olduğunu söyler.

### Tercihler

`prefs` her anahtarı türü ve değeriyle okur: iOS'ta `UserDefaults`, Android'de her `SharedPreferences` dosyası. `path` bir dosyayı, `key` bir anahtarı adlandırır. Token, sır ya da parola gibi görünen bir değer `•••` diye gösterilir. Bir kişi onu Mac uygulamasının Veri panelinde görebilir.

`key` ve `value` ile `prefs` bir anahtarı ayarlar: bir metin, bir sayı, `true` ya da `false`. `value: null` onu kaldırır ve önce kişiye sorar. Uygulama önce durdurulur ve eski değer oturum sonunda geri konur. Bir iPhone'un tercihleri yalnızca okunur.

### Veritabanları

`value` olmadan `sql`, uygulamanın SQLite veritabanlarını her tablonun satır sayısıyla listeler. `value` ile, `path`'in adlandırdığı veritabanında tek bir `SELECT` çalıştırır ve ilk 50 satırı verir. Bu Mac'teki bir kopyayı okur; cihaza hiçbir şey yazılmaz ve yazacak bir deyim reddedilir.

Android'in DataStore dosyaları ve şifreli tercihleri okunmaz, çünkü onları yalnızca uygulama okuyabilir. Yanıt onları adlandırır.

## Bir araç nereden okur, nereye yazar

Bir istemcinin çağırdığı araç yalnızca şuralara yazar:

- sunucunun çalıştığı klasöre; diskin kökü ya da ana klasörünüz değilse
- `--allow-write` ile verilen bir klasöre
- appdyno'nun durum klasöründe raporlar, videolar, dışa aktarımlar ve ölçümler için tuttuğu klasörlere

Verdiğiniz bir dosyayı da aynı yerlerden, bir paketi ayrıca `~/Library/Developer/Xcode` ve `~/Downloads` klasörlerinden okur. Önce bağlantılar izlenir; dışarı çıkan bir bağlantı reddedilir. Başka her yol `POLICY_DENIED` ile reddedilir.

Yazdığınız bir komut, `appdyno test` de içinde, ve kütüphaneyi kullanan bir program yollarının söylediği yerde okur ve yazar.

Sırlar yalnızca metinde gizlenir. Bir ekran görüntüsü ve bir video ekranı olduğu gibi gösterir.

## Bellek uyarıları, sallamalar, fotoğraflar ve arka planda sonlandırılan bir uygulama

### Bellek uyarıları

`set_device` `memory_warning`, uygulamaya sistemin bellek azaldığında gönderdiği uyarıyı gönderir. Bir simulator'da çalışan her uygulama onu alır.

Android'de `value` trim düzeyidir, verilmezse `RUNNING_CRITICAL`. `RUNNING_MODERATE`, `RUNNING_LOW` ve `RUNNING_CRITICAL` öndeki bir uygulamaya, `HIDDEN`, `BACKGROUND`, `MODERATE` ve `COMPLETE` arka plandakine ulaşır. Android yalnızca sürece en son verdiğinden yüksek bir düzeyi kabul eder; bu yüzden bir ret uygulamanın hangi düzeyde olduğunu söyler.

Bir iPhone'da uygulamanın sürecine gider. Bu henüz bir telefonda çalıştırılmadı.

### Sallamalar

`set_device` `shake` bir simulator'ı ya da emulator'ı her çağrıda bir kez sallar. Bir telefon yalnızca elle sallanır ve bunu reddeder. React Native'in geliştirici menüsü için `inspect_app` `rn_dev_menu` kullanın.

### Fotoğraflar ve videolar

`transfer_files` `media`, cihazın kitaplığına bir fotoğraf, bir video ya da bir klasör dolusunu ekler.

| cihaz     | ne alır                                                              | nasıl çıkarılır                                    |
| --------- | -------------------------------------------------------------------- | -------------------------------------------------- |
| simulator | fotoğraflar, videolar, Live Photo'lar ve bir `.vcf` içindeki kişiler | kalır: onu yalnızca simulator'ı silmek kaldırır    |
| Android   | fotoğraflar ve videolar, `Pictures/appdyno` içine                    | dosya değişmediyse `restore` ile ve oturum sonunda |
| iPhone    | hiçbir şey                                                           | çağrıyı reddeder                                   |

Bir Live Photo, fotoğrafı ve yanındaki aynı adlı `.mov` dosyasıdır. Fotoğraflar'ın içe aktaramadığı bir dosya adıyla `INVALID_ARGUMENT` diye reddedilir. `.mp4` ya da `.mov` içinde bir H.264 video ile `.png` ya da `.jpg` bir fotoğraf güvenli seçimlerdir.

### Arka planda sonlandırılan bir uygulama

`background` ile `manage_app stop`, uygulamayı sistemin belleğe ihtiyaç duyduğunda yaptığı gibi sonlandırır: ana ekrana gider, uygulamaya durumunu kaydetmesi için 1,5 s verir, sonra süreci kapatır. Kaldığı yerden dönüp dönmediğini görmek için uygulamayı yeniden açın. Bu, bir iPhone'da henüz çalıştırılmadı.
