# Sorun giderme: hata iletisi ve çıkış yolu

[English](troubleshooting.md)

Ekranınızdaki sözcükleri aşağıda bulun. Her başlık ne olduğunu ve sırada ne yapacağınızı söyler.

Bununla başlayın. Node'u, `adb`'yi, Xcode'u, yardımcıları ve her cihazı denetler, eksik olan her şeyin altına düzeltmesini yazar:

```sh
npx -y appdyno doctor
```

Bir ret bir kodla başlar ve bir ipucuyla biter:

```text
DEVICE_GONE: no connected device this server may drive (list_devices)
hint: manage_simulator list names the simulators and emulators it can start, and boot starts one; a phone is joined by its cable
```

İpucu, araçları ve girdilerini ajanınızın çağırdığı adlarla söyler. Terminalde `use_device`'ın karşılığı `--device`'tır, araç adları da tireyle yazılır: `appdyno manage-simulator list`.

## İstemci araç göstermiyor

İstemciyi yeniden başlatın: çoğu sunucu listesini yalnızca açılırken okur. Sonra `appdyno install --dry-run` çalıştırın; girdinin yerinde olup olmadığını söyler.

### spawn npx ENOENT

İstemci Dock'tan açılmış ve Node'u bulamıyor. Yazılacak girdi [Uygulama npx'i veya adb'yi bulamıyor](clients.tr.md#uygulama-npxi-veya-adbyi-bulamıyor) bölümünde.

## Cihaz yok

### no connected device this server may drive

Kodu `DEVICE_GONE`. `appdyno devices` çalıştırın.

- Hiçbir şey listelemiyorsa: bir simulator ya da emulator başlatın veya bir telefon bağlayın. `appdyno manage-simulator list` bu Mac'in neleri başlatabildiğini söyler.
- Cihazınızı listeliyorsa: sunucunun `--allow-devices` seçeneği onu dışarıda bırakıyor. O seçeneği sunucuyu başlatan kişi değiştirir.
- Telefonu `debugging-off` olarak listeliyorsa: telefonun Ayarlar'ında, Geliştirici seçenekleri'nden **USB hata ayıklama**yı açın. `no-adb` ise bu Mac'te adb yoktur, `appdyno tools install adb --accept-license` onu alır.
- Telefonu `unauthorized` olarak listeliyorsa: telefonun kilidini açın ve İzin ver deyin. Telefonda soru yoksa kablo büyük olasılıkla yalnızca şarj ediyor.
- Bir Android cihazı eksikse ve `doctor` `adb: not found` diyorsa: `appdyno tools install adb --accept-license` çalıştırın ya da `ANDROID_HOME` ayarlayın.
- Bir iPhone eksikse: telefonda Güven deyin ve Geliştirici Modu'nu açın. Bkz. [Gerçek bir iPhone](iphone.tr.md).

### more than one device this server may drive

Yanıt cihazları listeler. Ajanınızdan istediğinizi kullanmasını isteyin. Terminalde cihazı bir kez adlandırın; aynı klasördeki sonraki komutlar onu korur:

```sh
appdyno read-screen --device emulator-5554
```

### is not allowed on this server

Kodu `POLICY_DENIED`. Cihaz, uygulama, bağlantı ya da klasör, sunucunun başlatıldığı sınırların dışında. Hiçbir çağrı bunu genişletemez: sunucunun başladığı yerde `--allow-devices`, `--allow-apps`, `--allow-urls` ya da `--allow-write` seçeneğini değiştirin ve onu yeniden başlatın.

`is left to a person on a real phone`: telefonda silmek, kapatmak, yeniden başlatmak ve arama yapmak size kalır. Elle yapın ya da sunucuyu `--allow-power all` ile başlatın. `is off on a real phone`: sunucu, telefonun verisini koruyan `--allow-data-loss virtual` ile başlatılmış.

## DEVICE_LOCKED

Telefon parolasının arkasında kilitli, bu yüzden hiçbir şey okunmadı, hiçbir şeye dokunulmadı. Kilidi elle açın ve yeniden isteyin.

Kimsenin izlemediği çalıştırmalar için bir test cihazının parolasını bir kez kaydedin. appdyno kilidi artık kendisi açar:

```sh
appdyno passcode set --device <id>
```

Yazdığınızı göstermeden sorar. `the saved passcode did not open it`, yanlış parolanın kaydedildiği anlamına gelir: doğrusunu kaydedin. Art arda üç yanlıştan sonra, bir kişi cihazı elle açana kadar her kilit açma reddedilir.

Bir iPhone'da bunun için [runner](iphone.tr.md#runner) gerekir. Nerede saklandığını ve sınırlarını [Kaydedilmiş cihaz parolası](../reference/device-settings.tr.md#kaydedilmiş-cihaz-parolası) anlatır.

## DEVICE_CLAIMED

Bu cihazı başka bir süreç kullanıyor ve yanıt onu adıyla söylüyor: `is held by pid 41022 (appdyno mcp) since …`. Çoğunlukla ikinci bir istemci ya da açık bıraktığınız bir penceredir.

O süreci kapatın ya da cihazı paylaşın: ajanınızdan `use_device`'ı `share: true` ile çağırmasını isteyin ya da sunucuyu `--share` ile başlatın. Kuralları [Bir cihazı paylaşmak](../reference/virtual-devices.tr.md#bir-cihazı-paylaşmak) anlatır.

## iOS runner başlamıyor

Runner, appdyno'nun bir simulator'daki ya da iPhone'daki yardımcısıdır.

### İlk çağrı hata veriyor ya da zaman aşımına uğruyor

Runner hâlâ indiriliyor ya da derleniyordu ve istemci vazgeçti. Bunu önceden yapın ve yeniden isteyin:

```sh
appdyno ios build
```

Bir derleme ilk seferde birkaç dakika sürer. `appdyno doctor` artık `ios runner` satırının yanında `ok` der.

### the iOS runner did not start within

Kodu `AGENT_UNAVAILABLE`. Yanıt nereye kadar geldiğini söyler, ipucu da Xcode'un kendi logunun son satırlarını aktarır.

- İpucunda `the developer, Trust` varsa: telefonda Ayarlar, Genel, VPN ve Aygıt Yönetimi'ni açın, geliştiriciyi seçin ve Güven'e dokunun.
- `preparing the device` diyorsa: telefonun kilidini açık, kablosunu takılı tutun ve yeniden isteyin.
- Başka bir şeyse: kurulumunu bitirebilsin diye Xcode'u bir kez açın, cihaza Xcode'un Devices penceresinden bakın ve yeniden isteyin. Neden, meşgul bir Mac de olabilir: bir başlatmanın üç dakikası vardır.

### no signing for the iPhone runner

Xcode'da bu telefon için imza atabilecek bir hesap yok. [Runner](iphone.tr.md#runner) bölümü bunu kurar. iOS 27 ve sonrasında onsuz da olur: telefon, üzerine hiçbir şey kurulmadan okunur ve kullanılır; runner'ı yalnızca ölçüm ister.

### AGENT_VERSION_MISMATCH

Cihazdaki yardımcı başka bir sürümden. İpucunun dediğini yapın: `appdyno ios build` çalıştırın ya da hâlâ eski sürümü çalıştıran istemciyi yeniden başlatın.

## Android'deki ajan başlamıyor

### AGENT_CONFLICT

Android bir cihazı aynı anda tek bir UI otomasyon aracına verir ve onu başka biri tutuyor. Yanıt onu adıyla ve nasıl durdurulacağıyla söyler. `--takeover` ile başlatılan bir sunucu onu kendisi durdurur.

Tersi de olur: appdyno bağlıyken `adb shell uiautomator dump` `Killed` ile biter. Ekranı bunun yerine `read_screen` ile okuyun.

### Bir kurulum reddediliyor

Bir Xiaomi, Redmi ya da POCO'da `PERMISSION_REQUIRED`: Geliştirici seçenekleri altında USB ile yükle'yi açın. HyperOS önce bir Mi hesabıyla giriş yapmanızı isteyebilir.

## İşlem olmadı

### NOT_FOUND

Ekranda bu sözcüklere, id'ye ya da ref'e uyan bir şey yok. Yanıt ekranın şimdiki halini gösterir; ajanınız yeniden seçebilir.

- `a bottom sheet is open over the app`: onu kapatın ya da onun içinde işlem yapın. Altında kalan listelenmez.
- `the app is not in front`: uygulamayı `launch_app` ile yeniden öne getirin.
- Öğe sonradan geliyorsa: `check_element` ve `timeoutMs` ile bekleyin.
- Çizilmiş ama listede yoksa: uygulama ona erişilebilirlik etiketi vermiyordur. Ekran görüntüsü alın, `x` ve `y` ile dokunun.

### AMBIGUOUS

Birden çok öğe uyuyor ve yanıt her birini ref'iyle listeliyor:

```text
AMBIGUOUS: 4 elements match text="Save": @pvr5 tappable "Mount Ararat Highest mountain in Turkey Saved" 540,1381; @bi2r tappable "Saved" 996,1381; …
```

Ref'lerden birini kullanın, bir `role` ya da `id` ekleyin veya `index` ile seçin.

### STALE

Ekran okunduktan sonra değişti. Yeniden okuyun ve şimdi gösterdiğine göre davranın.

### NO_FOCUS

Yazılacak metin vardı ama hiçbir alan odakta değildi. Önce alana dokunun ya da onu `type_text`'e hedef olarak verin.

### APP_NOT_RUNNING

Uygulama çalışmıyor ya da işlem sırasında kapandı. Yanıt son log satırlarını taşır. Gerisini [Bir hatanın nedenini bulmak](debugging.tr.md) anlatır.

### UNSUPPORTED

Bu cihaz bunu yapamaz; ipucu bunun yerine ne kullanılacağını söyler. Tablonun tamamı [Her platform neyi yapabilir](../reference/tools.tr.md#her-platform-neyi-yapabilir) bölümünde.

### PERMISSION_REQUIRED

Bir kişi gerekiyor; ipucu ne için olduğunu söyler.

- Bir Android emulator'ı ya da system image'ı Google'ın koşullarıyla gelir. Bu Mac'te bir kez kabul edin: Mac uygulamasında **Yeni Emulator** ile ya da `appdyno tools accept-license` ile.
- `--ask` ile başlatılmış bir sunucuya evet denmedi. Soruyu istemcide ya da Mac uygulamasında yanıtlayın ya da sunucuyu `--ask` olmadan başlatın.
- `--http` üzerinden kimseye sorulamaz. Sunucu başlarken izin verin: [Bayraklar](../reference/approvals.tr.md#önce-size-sorulsun).

## Bir flow çalıştırması başarısız

- `NOT RUN … no connected device this server may drive`: işin cihazı yok. Çalışmayan bir dosya da, başarısız olan gibi, işi 1 çıkış koduyla düşürür.
- Çıkış kodu 1: bir flow başarısız oldu ya da bir ölçüm baseline'ından yavaş. Hangisi olduğunu çalıştırmanın `index.html`'i gösterir.
- Çıkış kodu 3: bir ölçüm değişti ama kapı karar veremedi. `--inconclusive fail` ya da `pass` bunu 1 ya da 0 yapar.

## Diğer kodlar

| kod                 | ne oldu                                                  | ne yapmalı                                                         |
| ------------------- | -------------------------------------------------------- | ------------------------------------------------------------------ |
| `TIMEOUT`           | cihaz zamanında yanıt vermedi                            | dokunuş gitmiş olabilir: ekranı okuyun, sonra bir kez daha deneyin |
| `DEVICE_GONE`       | cihazın bağlantısı koptu                                 | kabloya bakın, sonra bir kez daha deneyin                          |
| `AGENT_UNAVAILABLE` | cihazdaki yardımcı yanıt vermeyi bıraktı                 | bir kez daha deneyin                                               |
| `SCREEN_OFF`        | ekran karanlık                                           | telefonu uyandırıp yeniden deneyin                                 |
| `CHECK_FAILED`      | bir denetim tutmadı ya da bekleme süresi doldu           | yanıt ne bulduğunu söyler                                          |
| `BUILD_FAILED`      | projenizin kendi build'i başarısız oldu                  | yanıt build'in dediğini aktarır                                    |
| `INVALID_ARGUMENT`  | çağrı yanlıştı                                           | ipucu hangi girdi olduğunu ve ne aldığını söyler                   |
| `CANCELLED`         | istemci çağrıyı iptal etti                               | dokunuş gitmiş olabilir: ekranı okuyun                             |
| `OFFLINE`           | npm'e ya da sabitlenmiş bir aracın sürümüne ulaşılamıyor | çevrimiçi olunca yeniden deneyin                                   |
| `APP_STOPPED`       | uygulama bir hata ayıklayıcıda duruyor                   | `debug_app` `continue` ya da `detach`                              |
| `INTERNAL`          | appdyno beklemediği bir biçimde hata verdi               | ekranı okuyun; yinelenirse bildirin                                |

## Bir sorunu bildirin

```sh
appdyno record-session bug write
```

Bu, göndermeden önce okuyacağınız bir dosya yazar: sürümler, cihazın modeli, hata kodlarıyla son 20 çağrı, her cihazın ne zaman geldiği, neden durduğu ve ne zaman gittiği, ve `doctor`'ın dedikleri. Ekran metni, argüman ya da seri numarası içermez. Hiçbir şey gönderilmez: yanıttaki bağlantıyla bir issue açın ve paylaşmak istediğinizi yapıştırın.

Mac uygulamasında: Yardım, Bir Sorun Bildir.
