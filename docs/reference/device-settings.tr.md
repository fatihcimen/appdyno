# Cihaz ayarları: karanlık mod, dil, ağ, pil ve diğerleri

[English](device-settings.md)

`set_device` her cihazda neyi değiştirebilir, her değişiklik nasıl geri okunur ve nasıl eski haline döner.

Bir simulator'ın ya da emulator'ın hafif olmak için vazgeçtikleri, widget'lar, Siri ya da ses gibi, `set_device`'ın ayarları değildir ve kendiliğinden geri dönmez: bkz. [Özellikleri tek tek açmak ya da kapatmak](virtual-devices.tr.md#özellikleri-tek-tek-açmak-ya-da-kapatmak).

## Ayarlamak, okumak ve geri koymak

```sh
appdyno set-device --name dark_mode --value on
appdyno set-device --name dark_mode
appdyno set-device --name restore
```

`value` verilen çağrı ayarlar, verilmeyen okur. Bir değişikliğin yanıtı nasıl geri konacağını söyler: `dark_mode: on; put back when this session ends, or by restore`.

- Bir istemcinin oturumu, bittiğinde değiştirdiği her şeyi geri koyar. Bir oturum ölürse bunu o cihazdaki bir sonraki oturum yapar ve söyler.
- Bir komut satırının oturumu yoktur: değiştirdiği `restore`'a kadar kalır.
- `restore`, çalışan başka bir sürecin değiştirdiğine dokunmaz.

Bir kez olan şeyler geri konmaz: pano, bir arama, bir mesaj, bir sallama, bir bellek uyarısı ve boşaltılmış bir anahtar zinciri.

### Pano

Bir iPhone'da ve bir simulator'da pano, cihazda hiçbir şey sorulmadan okunur ve yazılır. Bir simulator'ınki, onu Mac'inizinkiyle eşzamanlayan bir şey çalışırken reddedilir; böylece sizinkine dokunulmaz. Yanıt neyin eşzamanladığını söyler: Simulator'da Edit › Automatically Sync Pasteboard'u kapatın, Device Hub'dan ve menü çubuğundaki ekinden çıkın ya da `devicectl device pasteboard sync-with-host`'u durdurun.

Bir emulator'ınki, burada penceresi olan bir emulator çalışmıyorken çalışır: [Simulator ve emulator'lar](virtual-devices.tr.md#pano).

## Bütün ayarlar

| `name`                                            | `value`                                                                                                     | nerede                                           |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `orientation`                                     | `portrait`, `landscape_left`, `upside_down`, `landscape_right`, `face_up`, `face_down`                      | her cihaz                                        |
| `location`                                        | `41.01,28.97`, bir `.gpx` dosyası, `none`                                                                   | her cihaz                                        |
| `clipboard`                                       | metin                                                                                                       | her cihaz                                        |
| `dark_mode`, `reduce_motion`, `increase_contrast` | `on`, `off`                                                                                                 | her cihaz                                        |
| `text_size`                                       | iOS'ta `extra-small` ile `accessibility-extra-extra-extra-large` arası, Android'de `1.3`                    | her cihaz                                        |
| `bold_text`                                       | `on`, `off`                                                                                                 | simulator, Android 12 ve sonrası                 |
| `reduce_transparency`                             | `on`, `off`                                                                                                 | iOS                                              |
| `animations`                                      | `on`, `off`                                                                                                 | Android                                          |
| `locale`                                          | `tr-TR`                                                                                                     | her cihaz                                        |
| `voiceover`                                       | `on`, `off`                                                                                                 | her cihaz; Android'de TalkBack                   |
| `color_filter`                                    | `grayscale`, `protanopia`, `deuteranopia`, `tritanopia`, `none`                                             | her cihaz                                        |
| `status_bar`                                      | `on`, `12:00`, `off`                                                                                        | simulator, Android                               |
| `liquid_glass`, `show_borders`, `standby`         | `0` ile `1` arası; `on`, `off`                                                                              | simulator                                        |
| `network`                                         | `slow`, `3g`, `lte`, `full`                                                                                 | Android, iPhone                                  |
| `proxy`                                           | `host:port`, `none`                                                                                         | Android                                          |
| `airplane`, `wifi`, `mobile_data`                 | `on`, `off`                                                                                                 | Android                                          |
| `thermal`                                         | `nominal`, `fair`, `serious`, `critical`                                                                    | iPhone                                           |
| `battery`                                         | `0` ile `100` arası; emulator'da `unplugged`, `full`, `overheat` da                                         | Android                                          |
| `doze`, `battery_saver`                           | `on`, `off`                                                                                                 | Android                                          |
| `standby_bucket`                                  | `active` ile `restricted` arası, `never`                                                                    | Android                                          |
| `background`                                      | `restricted`, `allowed`                                                                                     | Android                                          |
| `compat`, `display`                               | [aşağıda](#bir-uygulamanın-hedef-davranışları-ve-bir-tabletin-ekranı)                                       | Android                                          |
| `sensor`                                          | `light 250`                                                                                                 | emulator                                         |
| `fold`                                            | `closed`, `half`, `open`                                                                                    | katlanan bir Android, bir iPhone Duo simulator'ı |
| `biometric`                                       | `match`, `nomatch`, `enroll`                                                                                | simulator, emulator                              |
| `call`, `sms`                                     | bir numara; sözcükler                                                                                       | emulator                                         |
| `keychain`                                        | `reset`                                                                                                     | simulator                                        |
| `memory_warning`, `shake`                         | [Uygulamalar](apps.tr.md#bellek-uyarıları-sallamalar-fotoğraflar-ve-arka-planda-sonlandırılan-bir-uygulama) | orada yazıyor                                    |
| `web_inspector`, `auto_lock`, `assistive_touch`   | `on`, `off`; `never`, `30s`, `5m`                                                                           | iPhone                                           |
| `certificate`                                     | bir CA dosyası, `appdyno`, `none`                                                                           | her cihaz                                        |
| `passcode`, `unlock`                              | [aşağıda](#kaydedilmiş-cihaz-parolası)                                                                      | bir telefon, bir emulator                        |

Cihazın yapamadığı bir şey, nedeniyle `UNSUPPORTED` diye reddedilir.

## Bir değişiklik nasıl denetlenir

Her değişiklik cihazdan geri okunur. Yanıt yalnızca cihaz öncekinden başka bir şey okuduğunda `changed` der, `restore` da neyi geri koyamadığını söyler.

Bir video kaydı, bir ağ yakalaması, açık bir rapor ve bir flow kaydı da oturumları ölünce aynı biçimde bitirilir.

## Hazır ayarlar

Bir hazır ayar birkaç koşulu tek çağrıda ayarlar:

```sh
appdyno set-device --name preset --value "dark_mode=on text_size=extra-large locale=tr-TR"
appdyno set-device --name preset --title evening
appdyno set-device --name preset --value evening
```

`title` bir tane kaydeder: onunla verilen satırı ya da şu an ayarlı koşulları. `value` da `title` da yoksa kayıtlı olanları listeler; Cihaz paneli de onları sunar. Cihazın ayarlayamadığı bir koşul atlanır ve yanıt bunu söyler.

## Bir rota, ekran okuyucu ve renk filtreleri

`location` bir GPX dosyasıyla rotayı oynatır: bir track'in noktalarını kendi zamanlarında, dosya zaman vermiyorsa saniyede bir. `location` okunduğunda şu an nerede olduğu söylenir, `none` rotayı bitirir. Bir komut satırı yalnızca ilk noktayı ayarlar, çünkü süreci biter; bir sunucu, bir flow ve kütüphane rotanın tümünü oynatır.

`voiceover`, VoiceOver'ı ya da Android'de kuruluysa TalkBack'i açar. Bir simulator'da dokunuş o zaman yalnızca seçer, `count: 2` ile `tap_screen` çalıştırır. Android'de appdyno'nun dokunuşları yine çalıştırır. Ekran okuyucu açıkken bir flow, onu kendisi açmıyorsa reddedilir.

Bir iPhone'da iOS ilk seferinde uygulamanın üstünde kendi VoiceOver penceresini gösterir.

`color_filter`, ekranı iOS'un Renk Filtreleri ve Android'in renk düzeltmesi gibi boyar. Bunu yalnızca bir simulator'ın ekran görüntüsü gösterir: Android ve bir iPhone filtreyi resim alındıktan sonra uygular.

## Temiz bir durum çubuğu, Liquid Glass ve StandBy

`status_bar` `on`, bir mağaza ekran görüntüsünün çubuğunu çizer: 9:41, tam Wi-Fi ve dolu bir pil; böylece bir görsel baseline saat yüzünden farklılaşmaz. `12:00` gibi bir saat onun yerine o saati çizer. Bir uygulama yine gerçek saati, ağı ve pili okur.

Android'de SystemUI'nin demo modunu kullanır. Telefonun üreticisi bunu değiştirmiş olabilir: HyperOS 3'lü bir Xiaomi, hangi saat istenirse istensin 8:16 çizdi.

`liquid_glass`, `0` (saydam) ile `1` (opak) arasında bir opaklık alır; iOS'un kendi değeri `0.5`'tir. `standby`, StandBy'ı yalnızca kilit ekranında gösterir: önce simulator'ı `press_key` `lock` ile kilitleyin. Üçü de Xcode 27 ister.

## Kablosuz bağlantılar, biyometri ve anahtar zinciri

### Kablosuz bağlantılar

Bir radyo, cihazın kendisi 10 s içinde istenen durumu okuyunca tamamdır. Ağı üzerinden ulaşılan bir cihaz `wifi off` ve `airplane on`'u reddeder, çünkü onları geri koymak için cihaza ulaşılamaz. Bir emulator'da `airplane on` bu Mac'e giden yolu da keser.

### Biyometri

| cihaz              | `match`, `nomatch`                                   | `enroll`                                                                |
| ------------------ | ---------------------------------------------------- | ----------------------------------------------------------------------- |
| simulator          | uygulamanın Face ID ya da Touch ID isteğini yanıtlar | onu açar. İlk ikisi bunu kendileri yapar                                |
| emulator           | parmak izi sensörüne dokunur                         | PIN'i 1234 yapar ve bir parmak izi ekler. `restore` ikisini de kaldırır |
| gerçek bir telefon | reddedilir: yalnızca sahibinin yüzü ya da parmağı    | reddedilir                                                              |

`match`'i uygulama sorarken gönderin: yoksa Android'de reddedilir, bir simulator'da kaybolur.

### Anahtar zinciri

`keychain` `reset`, uygulamaların bir simulator'ın anahtar zincirinde tuttuklarını boşaltır ve kaç öğe olduğunu söyler. Hiçbir şey onları geri getirmez.

## Yavaş bir ağ

`network` `slow`, Android 13 ve sonrasında bütün cihazın indirmesini saniyede 30 kB'a sınırlar. Bir sayı saniyedeki bayttır, `3g` saniyede 240 kB, `lte` saniyede 21,6 MB'tır. Gecikme eklemez ve yüklemeler tam hızda kalır.

İstekleri kaybettirmek ya da başarısız kılmak, veya yalnızca bir uygulamayı yavaşlatmak için `capture_network` `throttle` kullanın: [Ağ yakalama](network.tr.md#yavaşlatma). `airplane on` bütün cihazı ağdan çıkarır.

Android 13'ün altındaki bir emulator'ı bunun yerine konsolu yavaşlatır; bu yalnızca mobil ağına ulaşır. Bir iPhone'un profilleri Xcode'un kendisininkilerdir: [Bir iPhone'un kendi koşulları](#bir-iphoneun-kendi-koşulları-verisi-ve-izinleri).

## Diller

### Android'de dil

`locale`, API 33'ten itibaren seçili uygulamanın kendi dilini ayarlar. `app ""` ile ve daha eski sürümlerde bütün cihazınkini ayarlar. Kendi dili olan bir uygulama onu cihazınkine karşı korur.

### Bir simulator'da dil

`locale`, seçili uygulamayı appdyno'nun yaptığı her açılışta bir dilde tutar. Sistemin kendi metni ve bir simgenin, bağlantının ya da push'un başlattığı uygulama değişmez. `app ""` ile bütün simulator'ı ayarlar ve çalışan uygulamalar o dilde yeniden başlar. Bir dili tek açılışta denemek için `launch_app`'i `language` ile kullanın.

### Bütün iPhone'un dili ve yalnızca Ayarlar uygulamasının tuttukları

Bunlar yalnızca Ayarlar uygulamasının tuttuğu anahtarlardır; bu yüzden runner Ayarlar'ı açar ve onları bir kişi gibi ayarlar: `app ""` ile `locale`, `web_inspector`, `auto_lock` ve `assistive_touch`. Ardından önde olan uygulama geri gelir. İmzalı runner gerekir.

Bütün telefonun dilini değiştirmek telefonu yeniden başlatır. Bundan önce telefonun parolasını kaydedin, yoksa çağrı kilit ekranında `DEVICE_LOCKED` ile biter. Oturum bitmeden `set_device restore` çağırın, çünkü bir oturumun sonu geri koymayı tamamlamak için parolayı yazamaz.

## Katlanma

### Katlanabilir bir Android cihaz

Android'de `fold`, cihazın listelediği her duruşu alır: `open`, `closed`, `half_opened`, `rear_display` ve `dual`. Bir okuma duruşu ve o listeyi verir. Bir değişikliğin yanıtında uygulamaların o zaman gördüğü ekran boyutu ve activity'nin yeniden oluşturulup oluşturulmadığı vardır. Kapanınca telefonun ekranı uykuya geçiyorsa, bir Galaxy Z Fold'da olabildiği gibi, yanıt bunu söyler; `launch_app` uygulamayı yeniden gösterir. API 31 ister.

### Bir iPhone Duo simulator'ı

Bir iPhone Duo simulator'ında, Xcode 27.1 ya da sonrasıyla, `fold` `closed`, `half` ve `open` alır. Açıkken okumalar, dokunuşlar ve resimler iç ekranındır. Başka her simulator bunu reddeder.

## Doze, Pil Tasarrufu ve bir uygulamanın standby kovası

Bunlar bir uygulamayı Android'in gece yaptığı gibi geri tutar; böylece neyin hâlâ çalıştığını görürsünüz.

- `doze` `on` cihazı derin Doze'a zorlar, `off` bırakır. Bu araç tuttuğu sürece `on (now IDLE)` okunur, değilse `off` ve cihazın kendiliğinden içinde olduğu durum. İçindeyken sistem uygulamanın işlerini bekletir (aşağıda), Android'in belgesine göre ağını ve alarmlarını da. API 37'li bir emülatörde ekran açıkken ve dokunuşlar boyunca sürdü.
- `battery_saver` `on` Pil Tasarrufu'nu açar, `off` kapatır. Hiç açılmamışsa `default (now off)` okunur. `off` kalıcı ayarını da kapalı bırakır, böylece bir sonraki fişten çekiş onu yeniden açmaz.
- `standby_bucket` bir uygulamayı `active`, `working_set`, `frequent`, `rare`, `restricted` ya da `never` kovasına koyar: `app`'in adlandırdığı uygulamayı, yoksa seçili olanı. Muaf bir uygulama, bir sistem uygulaması gibi, reddedilir. Emülatörde burada ayarlanan bir kova, uygulamanın bir açılışı boyunca kaldı.
- `background` `restricted` uygulamayı arka planda geride tutar, bir kişinin Kısıtlı pil seçimi gibi (`RUN_ANY_IN_BACKGROUND` `ignore`). `allowed` orada çalışmasına izin verir. Hiç ayarlanmamış olan `default (now allowed)` okunur.

Yalnızca pilde geçerlidirler; bu yüzden appdyno önce cihaza fişten çekildiğini söyler ve sonunda geri takar.

`manage_app` `run_job`, uygulamanın zamanlanmış işlerini neyi beklerlerse beklesinler şimdi, ya da yalnızca `service`'in verdiği kimlikteki işi çalıştırır. Derin Doze'da böyle bir iş bile bekler.

## Bir emulator'ın pili, sensörleri ve aramaları

Bir emulator'da `battery` bir düzey, `plugged` ya da `unplugged`, bir durum (`charging`, `discharging`, `not-charging`, `full`), bir sağlık (`good`, `overheat`, `dead`, `overvoltage`, `failure`) ve `absent` ya da `present` alır. `100, plugged, charging, good, present` gibi okunur. Bir telefon yalnızca bir düzey alır.

`sensor` bir sensörü konsoldaki adıyla ayarlar: `light 250`, `proximity 0`, `pressure 990`, `humidity 40`, `temperature 30`, `magnetic-field 10:20:-30`, `heart-rate 80`. `value` olmadan hepsini okur.

`call` `5551234` bir arama getirir, `accept 5551234` onu yanıtlar, `end 5551234` bitirir. `sms` bir mesaj gönderir; sözcükleri `value`'da, göndereni `title`'dadır.

## Bir cihazın güvendiği CA

`certificate`, bir cihazın bir CA'ya güvenmesini sağlar; böylece onun imzaladığı bir proxy bir uygulamanın HTTPS'ini okuyabilir. appdyno'nun kendi yakalamasının CA'sı için `appdyno`, ya da PEM veya DER bir CA dosyası verin. `none` onu geri alır.

CA'nın anahtarını tutan herkes uygulamaların gönderdiğini okuyabilir; bu yüzden yanıt CA'yı ve SHA-256'sını söyler, `--locked` da onu reddeder. `--ask` ile her seferinde size sorar ve hiçbir bayrak buna önceden izin vermez.

| cihaz                                     | ne olur                                                                                                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| simulator                                 | CA eklenir ve kendiliğinden geri alınır                                                                                                           |
| root'lu emulator, bir `google_apis` imajı | kullanıcı deposuna eklenir. Onu yalnızca ağ güvenliği yapılandırması kullanıcı CA'larına güvenen bir uygulama kabul eder, birçok debug build gibi |
| bir Android telefon                       | bir kişinin yapacağı gibi telefonun Ayarlar'ında yüklenir. Onu aynı uygulamalar kabul eder                                                        |
| bir iPhone                                | telefonun Ayarlar'ında bu Mac'in adını taşıyan bir profil olarak yüklenir ve orada ona güven açılır                                               |
| Play Store'lu bir emulator                | reddedilir ve bir kişinin yapacağı adımlar verilir                                                                                                |

Bir telefonda bu yaklaşık 20 saniye sürer ve ekranında görürsünüz. Parolasını isteyen ya da bu sırada bir uyarı gösteren bir telefon sizi bekler: siz yanıtlayınca aynı çağrı sürdürür. Kendi sertifikanıza ya da profilinize dokunulmaz.

Debuggable bir Android build'i hiç CA istemez: HTTPS'ini `capture_network` `via: probe` ile okuyun.

### Bir telefona CA'yı elle koymak

Buna yalnızca appdyno'nun yapamadığı yerde gerek duyarsınız; yanıt o zaman bunu söyler.

Android'de: dosyayı telefona kopyalayın, sonra Settings, Security & privacy, More security & privacy, Encryption & credentials, Install a certificate, CA certificate, Install anyway. Trusted credentials, User onu geri alır.

Bir iPhone'da:

1. Mac uygulamasının iPhone'u Bağla'dan sonra gösterdiği QR'ı okutun ya da yanıtın verdiği adresi, `http://<address>:<port>/appdyno-ca.crt`, Safari'de açın ve indirmeye izin verin.
2. Ayarlar, Genel, VPN ve Aygıt Yönetimi, profil, Yükle.
3. Ayarlar, Genel, Hakkında, Sertifika Güven Ayarları; orada ona tam güveni açın.

Bu 90 günde bir kez yapılır. Telefon CA'ya güvendiği sürece proxy'den geçen her uygulamanın HTTPS'i okunur. VPN ve Aygıt Yönetimi'nde Profili Sil onu geri alır.

Bir uygulamanın açık bağlantıları ve yeniden ele aldığı bir TLS oturumu, bitene dek kuruldukları güveni korur.

## Bir iPhone'un kendi koşulları, verisi ve izinleri

`network` ve `thermal`, Xcode'un Devices penceresinin ayarladığı gibi telefonun kendi koşullarıdır. `network` için `slow`, `capture_network` `throttle`'ın hızlarını, `offline` ya da `lossy` veya adıyla Xcode'un bir profilini verin. Aynı anda biri geçerlidir. `flaky` ve bir sayı reddedilir, çünkü hiçbir profil onları yapmaz.

iOS'ta bir izin vermenin yolu yoktur: `manage_app` `grant` ve `revoke`, uygulama yeniden sorsun diye yanıtı sıfırlar; onu `answer_alert` yanıtlar. `manage_app clear`, yalnızca geliştirme için imzalanmış bir uygulamanın verisini boşaltır.

### Bir iPhone uygulamasının süreci

| `manage_app` | ne yapar                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `suspend`    | takılmış bir uygulamanın nasıl göründüğüne bakmak için uygulamanın sürecini olduğu yerde durdurur. `resume`, `restore` gibi, devam ettirir |
| `signal`     | `args`'ın adlandırdığı sinyali gönderir, verilmezse SIGTERM. Uygulamanın ele almadığı bir sinyal onu kapatır                               |
| `await_exit` | uygulamanın kapanmasını en çok 40 s bekler ve nasıl kapandığını söyler: `ended by signal 15 (SIGTERM)`                                     |

Bir simulator ve Android bu üçünü reddeder.

## Kaydedilmiş cihaz parolası

Kendini kilitleyen bir telefon, kimsenin izlemediği bir çalıştırmayı durdurur. Parolasını bir kez kaydedin; appdyno bir çağrı kilide rastladığında onu açar.

```sh
appdyno passcode set --device <id>
appdyno passcode forget --device <id>
```

`passcode set`, yazdığınızı göstermeden terminalde sorar. Terminal yoksa standart girdiden bir satır okur; böylece bir CI işi onu kendi gizli deposundan aktarabilir. Hiçbir zaman bir bayrağın değeri değildir.

Kişisi sohbette verdiğinde bir ajan da `set_device` `passcode` ile kaydedebilir. O zaman parola sohbetin kendi dökümünde kalır; komut satırı bunu önler.

| çağrı                               | ne yapar                                                   |
| ----------------------------------- | ---------------------------------------------------------- |
| `set_device unlock`                 | kilidi şimdi açar                                          |
| kilitli bir cihazda başka her çağrı | önce kilidi açar ve `unlocked with the saved passcode` der |
| değersiz `set_device passcode`      | birinin kayıtlı olup olmadığını söyler, ne olduğunu asla   |

Parolası olmayan bir iPhone bunların hiçbirini istemez: kilit ekranı, test edilen uygulama başlatılarak açılır.

### Nerede saklanır

Bir Mac'te oturum Anahtar Zinciri'nizde, Linux'ta gizli servistedir. Hiçbir dosyada, bayrakta, logda, raporda ya da yanıtta yoktur. Yine de sizin kullanıcınızla çalışan her program Anahtar Zinciri öğesini okuyabilir; bu yüzden bir test cihazı ve başka yerde kullanılmayan bir parola kullanın.

### Nerede yazılır

Yalnızca o cihazın kendi kilit ekranında; hiçbir zaman bir uygulamada, bir web sayfasında ya da bir sistem isteminde değil. Face ID, Touch ID ve satın almalar kişide kalır. Android'de PIN ve parola çalışır; bir iPhone yalnızca rakam alır ve imzalı runner ister. Desen kaydedilemez. Bu sırada başka hiçbir çağrı ekranı okumaz ya da resmini almaz, bir video kaydı da o anı dışarıda bırakır.

### Yanlış bir parola

Kaydedilmiş bir parola bir kez denenir. Cihaz kilitli kalırsa, doğrusunu kaydedene kadar her çağrı `DEVICE_LOCKED` ile reddedilir. Art arda üç yanlıştan sonra, cihazın kilidini siz elle açana kadar başka hiçbir şey denenmez.

Yönetim kuralları birkaç yanlış denemeden sonra cihazı silen bir telefon, üçten azıyla bile risk altındadır.

### Kapatın

`appdyno mcp` ve `appdyno test` üzerinde `--no-passcode`, `APPDYNO_NO_PASSCODE=1` ya da kütüphanede `policy: { passcode: false }` kaydetmeyi ve kilit açmayı kapatır; `--locked` da öyle. Mac uygulaması, `list_devices` ve `doctor` bir telefonun kilidini hiçbir zaman açmaz.

## Bir uygulamanın hedef davranışları ve bir tabletin ekranı

`compat`, Android 16'nın 36'yı hedefleyen uygulamalara yaptığını, uygulama neyi hedeflerse hedeflesin tek bir uygulama için açar. Değer her birini, aralarında virgülle, `on` ya da `off` olarak listeler, ya da `none`'dır:

- `UNIVERSAL_RESIZABLE_BY_DEFAULT`
- `DISABLE_OPT_OUT_EDGE_TO_EDGE`
- `DEPRECATE_UI_FONT_ENFORCE`
- `ENABLE_USER_AGENT_REDUCTION`
- `ALWAYS_RETURN_TRUE_HIDE_SOFT_INPUT_FROM_WINDOW`
- `ENABLE_OVERLAY_TOUCH_PASS_THROUGH_OPT_IN_ENFORCEMENT`
- `DO_NOT_SHOW_TOAST_WHEN_SECURE_SURFACE_SHOWN`
- `REMOVE_HIDDEN_SEND_INTENT_METHOD`

Her değişiklik uygulamayı kapatır. Herkese açık bir Android build'inde debuggable olmayan bir uygulama bunların yalnızca bazılarını, `UNIVERSAL_RESIZABLE_BY_DEFAULT` gibi, kabul eder; yanıt kalanı için sistemin sözlerini verir.

`display`, her uygulamanın gördüğü ekran boyutunu değiştirir. `tablet` dar kenarı 600 dp yapar; Android 16'nın büyük ekran kuralları orada başlar. `1600x2560` gibi bir boyut, `320 dpi` gibi bir yoğunluk ya da ikisini birden ve `default` da alır. Ağı üzerinden ulaşılan bir cihazda reddedilir.
