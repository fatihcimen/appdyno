# Ayrıntılarıyla güvenlik: her sınır neyi tutar, neyi tutmaz

[English](security-details.md)

Güvenlik sayfasının arkasındaki kesin kurallar: indirilenler, soketler, sınırlar, dosyalar, sırlar, sorular ve bir ağ yakalamasının görebildikleri.

Kısa hâli ve bir güvenlik açığının nasıl bildirileceği [Güvenlik](../../SECURITY.tr.md) sayfasındadır.

## Neler indirilir

Her dosya appdyno'nun kendi araç klasörüne girer ve hash'i farklı olan hiç açılmaz.

| dosya                                      | nasıl denetlenir                                                                                    |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| adb                                        | paketin sabitlediği sha256                                                                          |
| appdyno'nun adlandırdığı emulator ve image | paketin sabitlediği sha256 ve Google'ın deposunun listelediği sha1                                  |
| Google'ın listesinden seçilen bir image    | o anda HTTPS üzerinden okunan listenin verdiği sha1. Adı yalnızca düz klasör adlarından oluşmalıdır |
| bundletool 1.18.3                          | paketin sabitlediği sha256. `APPDYNO_BUNDLETOOL` onun yerine sizinkini gösterir                     |
| Perfetto v60.0                             | paketin sabitlediği sha256. `APPDYNO_TRACE_PROCESSOR` onun yerine sizinkini gösterir                |
| iOS simulator'ının yardımcısı              | paketin taşıdığı sha256. Farklı olan kullanılmaz, yardımcı paketteki kaynaklardan burada derlenir   |
| iOS simulator'ı için örnek uygulama        | paketin taşıdığı sha256. Farklı olan kurulmaz                                                       |
| appdyno'nun yeni bir sürümü                | [Ne doğrulanır](../guides/updating.tr.md#ne-doğrulanır)                                             |

`appdyno tools install` bundletool'u, Perfetto'yu ya da adb'yi önceden indirir.

Simulator'ın yardımcısı ya da örnek uygulaması için yapılan istek, herkese açık bir dosyanın indirilmesidir. GitHub isteğin geldiği adresi, dosyanın adından da sürümü ve yardımcının sürümünü görür.

## Ne dinler, kimi kabul eder

| parça                             | nerede dinler                                                    | kim girebilir                                                                                      |
| --------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| MCP sunucusu                      | hiçbir yerde: stdio üzerinden konuşur                            | onu başlatan istemci                                                                               |
| `--http`                          | bu Mac'in loopback'i                                             | token'ı taşıyan ve yabancı `Origin` taşımayan bir istek; token sabit sürede karşılaştırılır        |
| Android ajanı                     | cihazda soyut bir unix soketi; ona adb ile ulaşılır              | kendi başlatma token'ını taşıyan bir bağlantı                                                      |
| simulator'daki runner             | bu Mac'te `127.0.0.1`                                            | kendi başlatma token'ını taşıyan bir bağlantı                                                      |
| iPhone'daki runner                | telefonun loopback'i; ona USB üzerinden ulaşılır                 | kendi başlatma token'ını taşıyan bir bağlantı. Eşleştirilmiş bir telefon için bkz. [Wi-Fi](#wi-fi) |
| bir emulator'ın görüntüsü         | o emulator'ın kendi gRPC portu                                   | yalnızca sizin kullanıcınızın okuyabildiği bir dosyada duran token'ını taşıyan                     |
| bir ağ yakalamasının proxy'si     | yakalama sürerken bu Mac'in loopback'i                           | bkz. [ağ proxy'si](#appdynonun-ağ-proxysi)                                                         |
| komut satırının hata ayıklayıcısı | bir uygulamada hata ayıklanırken geçici bir klasördeki bir soket | yalnızca sizin kullanıcınız                                                                        |
| sizin bağladığınız bir iPhone     | siz kapatana kadar bu Mac'in tek bir adresi                      | bkz. [Wi-Fi üzerinden bir iPhone](#wi-fi-üzerinden-bir-iphone)                                     |
| ajanınızın bağladığı bir iPhone   | yakalama sürerken bu Mac'in tek bir adresi                       | bkz. [Wi-Fi üzerinden bir iPhone](#wi-fi-üzerinden-bir-iphone)                                     |

Android ajanı shell kullanıcısı olarak çalışır. Pencerenin görüntüleyicisi token'ını standart girdisinden alır; böylece token süreç listesinde görünmez.

Ölçümler bu Mac'in diskinde, durum klasöründe ya da `--measurements` klasöründe kalır.

`--http` bir istemciyi verdiği adla tanır. Bu iki istemciyi birbirinden ayrı tutar. Kimseyi dışarıda tutmaz.

## Pano

Bu Mac'in panosu sizindir. Sunucu onu hiçbir zaman bir cihaz üzerinden okumaz ya da ona yazmaz.

- **Bir simulator** panosunu Mac'le paylaşıyor olabilir: Simulator.app panoları eşitlerken (varsayılan olarak eşitler), Device Hub çalışırken ya da `devicectl device pasteboard sync-with-host` çalışırken.
- **Penceresi olan bir emulator** da paylaşabilir. Yazılan metin hiçbir zaman bir emulator'ın panosundan geçmez.
- Bir cihaz paylaşıyor olabildiği sürece panosunu okumak ya da ona yazmak `UNSUPPORTED` ile reddedilir, kopyalayan ya da yapıştıran bir tuş da. Yanıt paylaşımın nasıl durdurulacağını söyler.
- **Bir Android telefon** metni panosundan yalnızca bir alan onu başka türlü almadığında alır. Bu hiçbir zaman bir parola alanının metni ya da listelenmiş bir sır değildir. Hassas diye işaretlenir, böylece telefon onu ne gösterir ne eşitler, ve panonun tuttuğu sonra geri konur. Ajanın günlüğü `restored: yes` ya da `restored: no` der, ne tuttuğunu hiçbir zaman söylemez.

## Cihazlar, uygulamalar ve bağlantılar

### `--allow-devices`

Bir cihazın seri numarasıyla ya da UDID'siyle eşleşir. `manage_simulator` `boot` ve `shutdown` bir adla da eşleşir, durmuş bir emulator'la da en son çalıştığı seri numarasıyla.

O varken `manage_simulator create` ve hub'ın Yeni Simulator'ı kapalıdır: yeni bir simulator listenizde olamaz. `list_devices` listenizdeki cihazların adını verir, ötekileri yalnızca sayar.

### `--allow-apps`

- Her girdi izin verilen bir uygulamanın penceresine ya da kişinin onun üstünde kullandığı birine düşmelidir: klavyesi, bir izin ya da sistem uyarısı, paylaşım sayfası. Ana ekrana, bir tarayıcıya ya da Ayarlar'a düşecek olan reddedilir ve yanıt o uygulamaya nasıl izin verileceğini söyler.
- Ayarlar da her uygulama gibidir. Ona kimliğiyle izin verin: `com.apple.Preferences` ya da `com.android.settings`.
- `manage_app install` yalnızca listedeki bir uygulamayı alır; dosyadaki kimliği, cihaza bir şey ulaşmadan okur. `build_and_run` reddedilir.
- `open_link` bir bağlantıyı yalnızca izin verilen bir uygulamada açar. Android onu `-p` ile tek bir uygulamaya bağlar, bir simulator yalnızca seçili uygulamanın açtığını söylediğini açar, bir iPhone ise onu gönderildiği uygulamada açar.
- [Ağ proxy'sinin](#appdynonun-ağ-proxysi) gördüğünü daraltmaz.

### `--allow-urls`

O varken uymayan bir bağlantı reddedilir. O yokken:

| bağlantı                                                                                                        | ne olur                                                                                      |
| --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `http:`, `https:`, Ayarlar'a giden bir bağlantı ve herhangi bir uygulamanın deep link'i, `sms:` ve `mailto:` de | açılır                                                                                       |
| bir uygulama kuran `itms-services:` ile bir kısayol çalıştıran `shortcuts:` ve `workflow:`                      | açılır. `--ask` ile önce sorar, seçili uygulamanın kendi şeması değilse                      |
| arama yapan `tel:`, `telprompt:`, `facetime:`, `facetime-audio:`                                                | telefonda `--allow-power all` izin vermedikçe reddedilir. Simulator'da ve emulator'da açılır |
| `file:`, `content:`, `intent:`, `javascript:`, `data:`, `android-app:`, `jar:`                                  | hiçbir zaman açılmaz                                                                         |

### `--no-other-apps`

Siz aksini söyleyene kadar bir yapay zekâ cihazdaki her uygulamayı ve ana ekranı kullanabilir. Bu seçenek onu kapatır: bir dokunuş ya da yazı, `--allow-apps` altındaki gibi, yapay zekânın seçtiği uygulamaya, seçili uygulama yoksa son açtığına ya da kişinin onun üstünde kullandığı bir şeye düşmelidir.

- `use_device` başka bir uygulamayı adıyla yine seçer, `launch_app` ise birini açar: seçili uygulama yoksa dokunuşlar ondan sonra o uygulamayla sınırlıdır. Durdurduğu, kimsenin adını vermediği bir uygulamaya düşen dokunuştur; bir bağlantıdan ya da reklamdan sonraki gibi.
- Her ekran yine okunabilir, ana ekran da.
- Mac uygulamasında aynı anahtar var: **Ayarlar › Genel › Diğer uygulamaları kullan**. Bu Mac'te bir yapay zekâ istemcisinin başlattığı her sunucu için geçerlidir, zaten çalışan biri için de. Kendi pencerenizi, `appdyno test`'i ve bir programı sınırlamaz.
- `--allow-apps` varken onun yerine o liste geçerlidir, anahtar açık da olsa kapalı da olsa.

### `--no-home`

Uygulamadan çıkaran her tuşu ve herhangi bir araçla Ayarlar'ı engeller: `open_link` `settings`, ona giden bir bağlantı, `launch_app` ve uygulamasını başlatabilen bir `measure_performance` ölçümü.

Ana ekrana giden x,y ile bir kaydırmayı ya da dokunuşu yalnızca `--allow-apps` engeller.

### `--takeover`

Bir Android cihazını başka bir araç zaten sürüyor olabilir. Bu seçenek olmadan sunucu o aracın adını söyler ve hiçbir şey yapmaz. Onunla, o aracın otomasyonu durdurulur.

## Dosya okumak ve yazmak

Bir araç çağrısı yalnızca şu klasörlerde okur ve yazar:

- sunucunun çalıştığı klasör
- durum klasöründe araçların yaptıkları için ayrılmış olanlar: `appdyno-perf`, `appdyno-repro`, `appdyno-test`, `bug-reports`, `exports`, `measurements`, `measures`, `reports`, `video`
- `--allow-write` ile ya da `PATH`'teki gibi sıralanarak `APPDYNO_ALLOW_WRITE` içinde verilen her klasör

Başka her yerdeki bir yol `POLICY_DENIED` ile reddedilir. Bir yol, tek bir bayt okunmadan ya da yazılmadan önce, bağlantıları izlenerek gerçekte nerede olduğuna göre değerlendirilir.

- **Ev klasörünüzde** ya da diskin kökünde başlatılan bir sunucunun, bazı istemcilerin yaptığı gibi, proje klasörü yoktur. Yalnızca öteki iki tür kalır.
- **Bir ret hiçbir şey söylemez.** Başka bir yerdeki dosya, orada olsun ya da olmasın, reddedilir.
- **Bir dosyanın adlandırdığı da tutulur:** bir flow'un çalıştırdığı flow'lar, kurulumu ve kapanışı, `.appdyno/test.json`, bir mock'un `body=@file`'ı, bir HAR, bir GPX rotası, bir CA, gönderilecek bir klasör.
- **Okunabilen iki yer daha vardır.** Kurulacak bir paket `~/Downloads` ve `~/Library/Developer/Xcode` klasörlerinden gelebilir, semboller de ikincisinden.
- **Dosya yazan araçlar salt okunur diye işaretlenmez,** bu yüzden salt okunur araçları sormadan çalıştıran bir istemci bunlardan önce sorar.

Bu, bir istemcinin stdio ve `--http` üzerinden yaptığı araç çağrılarını ve bir programın `connect`'ini tutar, çünkü ikisi de bir ekranın gösterdiği bir yolu aktarabilir. Bir kişinin adlandırdığını tutmaz: bir komut satırındaki yolu, Mac uygulamasında seçilen bir dosyayı, bir programın kendi `runTests` ve `replay`'ini.

## Sırlar

`APPDYNO_SECRETS=a,b` gizlenecek değerleri listeler. İçinde virgül olan biri için `APPDYNO_SECRETS_FILE`, her satırında bir tane bulunan bir dosyayı gösterir. O dosya okunamazsa sunucu başlamaz. `connect` ikisini de okur, `secrets` da alır.

- Her yanıtta ve rette, loglarda ve crash raporlarında gizlenirler; çağrının kendisi birini seçici ya da süzgeç olarak verdiyse orada da.
- Uzun bir etiket kısaltılmadan önce temizlenir, böylece kesim yerinde bir sırrın başı kalmaz.
- `run_flow` `export` bir sır tutan bir flow'u reddeder. Adımı ve `SECRET_1` adını söyler, değeri asla, ve hiçbir şey yazmaz.
- **Görüntüler temizlenmez.** `take_screenshot`, `watchMs` şeridiyle birlikte, ve bir `record_session` videosu ekranı olduğu gibi gösterir. Bir raporun kendi adım görüntülerinde sır tutan bir öğenin üstü boyanır.

## Bir yakalama neyi gizler

`capture_network` yanıtları, kaydettiği HAR ve Mac uygulamasının ağ görünümleri kimlik bilgilerini hiçbir şey listelenmeden gizler: [Neler gizlenir](network.tr.md#neler-gizlenir).

- **Görünüş bir tahmindir.** Bir kişinin adı, bir sokak adresi ve bir telefon numarası gizlenmez. Onları `APPDYNO_SECRETS` içinde, alanlarını `.appdyno/redact` dosyasında listeleyin.
- **`.appdyno/redact` yalnızca daha fazlasını gizleyebilir,** bu yüzden okunamayan bir dosya hiçbir şeyi değiştirmez. Sunucu başlarken okunur.
- **Kart numaraları ve e-posta adresleri yalnızca bir yakalamada gizlenir.** Bir logda, bir ekranda ve bir uygulamanın verisinde kalırlar, çünkü bir ajan yazdığı bir adresi geri okuyabilmelidir.
- **Gerçek değerler** yalnızca Mac uygulamasında, bir kişi tarafından gösterilir ve kopyalanır. `send` bir isteği, yakalamanın tuttuğu kimlik bilgilerini göstermeden onlarla yeniden gönderir.
- **Bir zaman çizelgesi** bir isteğin method'unu, host'unu ve yolunu tutar. `--full-urls` (`APPDYNO_FULL_URLS=1`) bir token'ın taşınabildiği sorgusunu da tutar. Onu yalnızca sunucuyu başlatan kişi verebilir.

## Cihazın kendi denetimleri

Hiçbir araç bir cihazı yeniden başlatmaz, sıfırlamaz ya da silmez, hiçbiri bir simulator'ı ya da emulator'ı kaldırmaz: herhangi bir kaynak bunun bir yolunu kazanırsa [`device-reset.test.ts`](../../packages/appdyno/test/device-reset.test.ts) başarısız olur.

Ama cihazın kendi düğmeleri bunu yapabilir. Denemelerde bir ajan, hızlı ayarlardaki güç düğmesine, ardından Yeniden başlat'a ve onaya dokunarak bir telefonu yeniden başlattı. Bu yüzden gerçek bir telefonda her girdi, hangi araçtan, `run_steps`'ten ya da flow'dan gelirse gelsin, önce tek bir korumadan geçer: [`power.ts`](../../packages/ops/src/power.ts). Koruma ekranı okur ve onu değiştirmiş olabilecek her girdiden sonra yeniden okur. [Bu denetimlerden](approvals.tr.md#cihazın-kendi-kontrolleri) birine inen girdi sorulmadan reddedilir.

- **Onları nasıl tanır:** gösteren sistem uygulamasından, her dilde aynı olan kimliklerinden, İngilizce ve Türkçe sözlerinden. Dokunuşun nasıl hedeflendiği fark etmez: ref, seçici ya da x,y.
- **Başka bir dil onu zayıflatır,** çünkü iPhone Ayarlar'ındaki sıfırlamalar o zaman hiçbir sözden tanınmaz. appdyno böyle bir dili yine de ayarlar ve telefonda yanıtında bunu söyler.
- **Denetim Merkezi'nin tamamı reddedilir,** çünkü güç düğmesinin kendine ait bir işareti yoktur. Onun değiştireceğini `set_device` değiştirir.
- **Bir telefon uygulaması reddedilir:** bir çevirici, bir arama ekranı, FaceTime, Android'de de, kim yapmış olursa olsun, cihazın varsayılan çeviricisi. Kişiler ve mesajlarda yalnızca İngilizce ve Türkçe sözlerinden tanınan bir arama düğmesi, kişilerde bir de yalnızca numara olan bir satır reddedilir. Bir sistem uyarısının, metni bir telefon numarası olan ya da Call veya Ara diyen düğmesi de.
- **`inspect_app` `ax_press` sözcükleriyle değerlendirilir,** çünkü ekranda bir yeri yoktur: sözcükleri böyle bir denetimin adıysa reddedilir.
- **Koruma karar veremediğinde girdi gönderilmez.**
- Böyle bir ekranı okumak hiç reddedilmez, ondan çıkaran geri ve ana ekran tuşları da.

`--allow-power all` korumayı kapatır. Simulator'da ve emulator'da kendiliğinden kapalıdır, çünkü zarar bu Mac'in dışına çıkmaz. `--ask` ile orada da açıktır ve reddetmek yerine sorar: kişiler ve mesajlardaki her dokunuş, her `ax_press` ve başka bir dil için de. `--http` üzerinden ve `--locked` ile aynılarını reddeder.

`--allow-data-loss` bunları kapsamaz: bir uygulamanın verisini silebilen bir çalıştırma cihazı da yeniden başlatabilmemelidir. Mac uygulamasının penceresindeki girdi kişinin kendisinindir ve hiçbir korumadan geçmez.

`manage_simulator shutdown` kimseye sormaz. Cihazın diskindeki hiçbir şey kaybolmaz, yalnızca oturum ve uygulamalarının bellekte tuttuğu gider.

## Mac uygulamasında bir evet

Sunucu `--ask` ile başlatıldıysa ve bu Mac'teki bir istemci soramıyorsa Mac uygulaması, Bir Kez İzin Ver ve Reddet düğmeleri olan bir sayfa gösterir.

- Tıklama, sorunun tek seferlik kimliğiyle durum klasörünün `handoff/` klasörüne yazılır. Oraya hiçbir araç, hiçbir adla ya da bağlantıyla yazamaz, böylece bir model yanıtı yazamaz.
- Bir evet, soran çağrı için geçerlidir. O çağrı 45 s sonra yanıtsız döndüyse, sorulmasından sonraki 2 dakika içinde aynı cihazda aynı şeyi soran bir sonraki çağrı için bir kez geçerlidir.
- Sayfaya tıklayan bir kişidir ya da Gizlilik ve Güvenlik, Erişilebilirlik'te bu Mac'i denetlemesine izin verdiğiniz bir programdır. İkincisi appdyno'nun tutabileceklerinin ötesindedir.
- Bir yanıt soruya evet gelmediğini söyler, asla kişinin reddettiğini değil, çünkü bir istemci kendi kendine hayır diyebilir.

## Bir projenin kendi komutları

`manage_app build_and_run` bir projenin Gradle ya da Xcode betiklerini bu Mac'te, sizin kullanıcınız olarak çalıştırır.

- Hemen derler ve yanıt, derlemenin burada projenin kendi betiklerini çalıştırdığını söyler. `--ask` ile, cihaz ne olursa olsun, her seferinde sorar ve projenin adını söyler.
- Yalnızca [bir aracın yazdığı klasörlerin](#dosya-okumak-ve-yazmak) içindeki bir projeyi derler, `--allow-apps` ya da `--locked` altında ise hiçbirini.
- `--allow-build` (`APPDYNO_ALLOW_BUILD=1`), `connect` için de `allowBuild: true`, `--ask` varken sormadan derlemesine izin verir; onsuz reddedildiği `--http` üzerinden de derletir.
- `--allow-data-loss` ve `--allow-power` onun yerine geçmez. Onlar bir cihaza ne olabileceğini söyler, bu Mac'te neyin çalışabileceğini değil.
- `--allow-build`, bir simulator'ın uygulamasındaki bir ifadeye de önceden izin verir: bkz. [Hata ayıklayıcı](#hata-ayıklayıcı).
- Bir başlatmanın `env` değerinde `DYLD_` ya da `__XPC_DYLD_` ile başlayan bir ad bulunmasına da `--allow-build` izin verir. Böyle bir ad uygulamaya bir kütüphane yükler ve bir simulator'ın uygulaması bu Mac'in bir sürecidir. Seçenek verilmediyse `launch_app`, `build_and_run` ve bir flow'un `launch` adımı onu her cihazda `POLICY_DENIED` ile reddeder. appdyno'nun kendi probe'ları bunun dışındadır.

Bir flow'un `prepare` komutları da böyledir: `run_flow` onları çalıştırır ve bunu söyler, `--ask` ile de sorar. Bir uygulamanın verisini boşaltan `fresh clear` de öyle. `appdyno test` bunları ve projenin `cleanup` komutunu iki durumda da sormadan çalıştırır ve ne yaptığını söyler.

## Hata ayıklayıcı

`debug_app`, hata ayıklama için derlenmiş bir uygulamaya Xcode'un kendi hata ayıklayıcısı LLDB'yi takar. `--allow-apps` onu da öteki çağrılar gibi sınırlar.

- **Ne okur.** Uygulamanın durduğu yerdeki değişkenlerin değerlerini, ne olurlarsa olsunlar. `APPDYNO_SECRETS`'ta listelenen bir değer gizlenir, kimlik bilgisine benzeyen de öyle. Bir değişkendeki başka her parola, token ya da ad olduğu gibi gösterilir.
- **Ne çalıştırır.** `evaluate` ve `when` ile `break`, ajanınızın kodunu uygulamanın içinde çalıştırır. LLDB'nin kendi komutları orada kabul edilmez, çünkü biri bu Mac'te bir kabuk açar.
- **Bir simulator'da bu kod bu Mac'te çalışır.** Bir simulator'ın uygulaması bu Mac'in bir sürecidir ve onu container'ında tutan bir şey yoktur: bir testte bir ifade, container'ın dışındaki bir dosyayı okudu ve yazdı. Bu yüzden [dosya okuma ve yazma](#dosya-okumak-ve-yazmak) sınırları onu tutmaz.
- **Kim izin verir.** Kimseye sorulmaz ve yanıt, kodun uygulamanın kendi kodu gibi çalıştığını söyler. `--ask` ile her hata ayıklayıcı için bir kez bir kişiye sorulur: evet onunla biter, başka bir uygulama ya da cihaz için geçmez. O soruya önceden, bir projenin derlemesinde olduğu gibi, bir simulator'da `--allow-build`, bir iPhone'da `--allow-data-loss all` izin verir.
- **Ne reddeder.** `--locked` her yerde, `--allow-data-loss virtual` bir iPhone'da.
- **Diskte ne bırakır.** Hangi uygulamada, hangi sürecin hata ayıkladığını ve uygulamanın durduğu breakpoint'i, durum klasörünün `debug/` klasöründe. Hiçbir değer ve uygulamanın hiçbir sözü orada durmaz.
- **Komut satırında** hata ayıklayıcıyı komutlar arasında kendi süreci tutar. Yalnızca sizin kullanıcınızın açabildiği geçici bir klasördeki bir soketi dinler.
- **Öldürülen bir sunucu hiçbir uygulamayı durmuş bırakmaz.** Hata ayıklayıcının yanındaki küçük bir süreç sunucunun gittiğini görür, hata ayıklayıcıyı kapatır ve uygulamayı yeniden çalıştırır.

## Wi-Fi

`appdyno pair`, bu Mac'in tek bir telefonla paylaştığı bir kimliği bir kez oluşturur.

- **Nerede eşleştirilir.** Kablosunda, bu Mac'in eşleştirme kaydının açtığı bir servisle, telefonda hiçbir şey sorulmadan. Bu servisi sunmayan bir telefon, telefonda bir kişiye sorar. Ağ üzerinden bir telefon eşleştirmeye izin vermez.
- **Anahtar** `~/Library/Application Support/appdyno/wifi-pairing/` içindedir; sunucuya hangi klasörler verilmiş olursa olsun onu yalnızca sizin kullanıcınız okuyabilir, hiçbir araç okuyamaz. Bu, eşleştirme kaydı değildir; o kayıt okunur, hiç yazılmaz.
- **Kim yanıt verir.** Her başlangıçta telefon, eşleştirmede verdiği anahtarla kendini kanıtlar. Ağda onun yerine yanıt veren başka bir şey geri çevrilir.

**Runner'ın portu.** Eşleştirilmiş bir telefonun runner'ı aynı token ile bir tüneli de kabul eder. Hiçbir dinleyici yalnızca bir tünelle sınırlanamaz, bu yüzden çalıştığı sürece portu telefonun ağında açık durur. Bir bağlantıyı yalnızca loopback'ten ya da bir tünelin Mac'teki ucundan telefondaki ucuna geldiğinde okur: görülen her tünelde tek bir özel /64'ün `::2` ve `::1` adresleri. Başkası okunmadan kapatılır. Geriye bir istisna kalır: telefonda aynı biçimde adreslerle kurulmuş bir VPN, runner'ın token'ına ulaşabilir.

## appdyno'nun ağ proxy'si

`capture_network` `start` `via: proxy`, yakalama sürerken sunucunun sürecinde bir HTTP proxy'si çalıştırır ve bir Android cihazını `adb reverse` üzerinden ona yöneltir.

- **Nerede dinler.** `127.0.0.1`'de, boş bir portta. Başka bir adreste yalnızca sunucuyu başlatan kişi `--proxy-address` verdiğinde, o zaman da yalnızca `--proxy-client`'taki tek cihaz için; ikincisi olmadan birincisi reddedilir. Parola istemez.
- **Ne görür.** Sistemin proxy'sini kullanan her uygulamanın her isteğini. Düz HTTP'yi bütünüyle. HTTPS'i host'u, süresi ve boyutuyla, bütünüyle yalnızca uygulama yakalamanın CA'sına güveniyorsa.
- **Yakalamanın CA'sı.** Tek bir yakalama için `/usr/bin/openssl` ile yapılır, adı `appdyno session <8 hex>`'tir, bir telefonda ise `appdyno – <Mac name>`; 7 gün geçerlidir. Anahtarı yakalamanın klasöründe, yalnızca sizin kullanıcınızın okuyabildiği biçimde durur ve onunla silinir. appdyno onu kendiliğinden hiçbir cihaza kurmaz: bkz. [Bir cihazda bir CA](#bir-cihazda-bir-ca).
- **Ne tutar.** Her isteğin satırını. `bodies` ile başlıklarını, metin gövdelerini ve bir soketin mesajlarını da: bir gövdeyi 4 MB'ye, bir mesajı 64 kB'ye kadar, bir yakalamada en çok 140 MB. Hepsi `stop`'ta ve oturumun sonunda silinir.
- **Nereye gönderir.** Yalnızca bir isteğin adlandırdığı host'a ya da bir kuralın adlandırdığına. Bir ajanın, bir flow'un ya da bir senaryo dosyasının koyduğu kural bu Mac'teki, onun ağındaki ya da `--allow-urls`'un izin verdiği bir host'u adlandırır. Bir insanın Ağ penceresinde kaydettiği kural herhangi bir host'u adlandırır, çünkü izin onun **Kaydet**'idir; hiçbir araç bu yolla kural koyamaz. Her sunucunun sertifikası denetlenir. Bir sunucu bu Mac'in adresini görür.
- **Loopback.** Bir telefonun kendi loopback'i için yaptığı istek reddedilir, çünkü Mac'te bu Mac'in kendi servislerine ulaşırdı. Bir emulator onlara kendiliğinden `10.0.2.2`'de ulaşır, bu yüzden onun isteği oraya gider.
- **Ne zaman biter.** `stop`'ta, oturumun sonunda ya da yakalamanın klasörü gittiğinde. Sunucu ölürse cihaz, üzerinde bir oturum başlayıp proxy'sini geri koyana kadar ağsız kalır.

### Bir telefon için tutulan CA

Bir iPhone ve proxy'ye kendiniz yönelttiğiniz bir cihaz için tek bir CA tutulur, böylece ona bir kez güvenirsiniz: `appdyno – <Mac name>`, 90 gün geçerli, durum klasörünün `network-ca/` klasöründe. Önceki bir sürümün yaptığı, `appdyno device <8 hex>`, adını ve bir yılını korur.

Onun anahtarını okuyan, telefon ona güvendiği ve proxy'den geçtiği sürece o telefonun HTTPS'ini okuyabilir. Burada bitirmek için klasörü silin, telefonda bitirmek için Profili Sil'i kullanın.

Proxy sertifikayı `/appdyno-ca.crt`'de yalnızca o cihaza ve bu Mac'e verir, anahtarı hiçbir zaman vermez.

### Wi-Fi üzerinden bir iPhone

Mac uygulamasındaki iPhone'u Bağla tek bir adreste ve tek bir portta, yalnızca bir kişi onu kapatana kadar dinler. Onu hiçbir araç çağrısı açamaz.

Bir ajan bir iPhone'u tek bir yakalama için kendisi bağlayabilir; `--ask` ile ancak siz o telefon ve o yakalama için evet dedikten sonra. Sunucusu o zaman yakalama durana kadar bu Mac'in telefonun ağındaki adresinde, yalnızca o telefonun adresini dinler. Telefonu Ayarlar'da ayarlayamadığı yerde, kendi koduyla Mac uygulaması gibi dinler.

- Tek bir iPhone'u kabul eder: QR'daki kodu ilk getireni. Kod 128 rastgele bittir, bir kez ve 10 dakika geçerlidir.
- Kod olmadan CA verilmez ve eşleşmiş telefonunki dışındaki her bağlantı yanıtsız kapatılır.
- **Kod geçerliyken ekranınızı okuyan biri, telefonun yerine kendi cihazını eşleştirebilir.** Mac uygulaması kimi eşleştirdiğini söyler.
- Eşleşme bellekte tutulur ve kapatılınca biter. Telefon yalnızca sunucusu hâlâ çalışan bir yakalamaya geçirilir.

## Bir Android uygulamasında ağ probe'u

`capture_network` `start` `via: probe`, uygulamanın debuggable bir build'ine, başlarken debugger'ının bağlantısıyla appdyno'nun bir sınıfını yükler ve o sürecin isteklerini [proxy'ye](#appdynonun-ağ-proxysi) gönderir.

- **Neyi değiştirir.** Yalnızca o süreçte, yakalama sürerken: varsayılan proxy'sini ve yakalamanın CA'sını da kabul eden varsayılan güvenini.
- **Ne yerinde kalır.** Uygulamanın network security config'inin sabitlediği ya da ayarladığı bir host kendi güvenini korur. Uygulamanın kodundaki bir pin yakalamayı yine reddeder. Başka bir yayıncının sertifikası yine reddedilir; cihaz testi bunu API 34'te ve Android 16'da kanıtlar.
- **Ne bırakır.** Uygulamanın kod önbelleğinde bir dosya ve bir `adb reverse` portu; ikisi de `stop`'ta, oturumun sonunda ya da bir sunucu öldükten sonra bir sonraki oturumun başında kaldırılır.
- **Nereye girer.** Yalnızca `android:debuggable` diyen, bir debugger'ın zaten ulaştığı bir build'e ve yalnızca çağrının adlandırdığı, `--allow-apps`'in sınırladığı uygulamaya.

## Bir iPhone uygulamasının trace'i

`capture_network` `start` `via: trace` tek bir uygulamayı Instruments ile kaydeder. iOS buna yalnızca geliştirme için imzalanmış bir uygulamada izin verir.

- **Ne görür.** O uygulamanın URLSession isteklerini, şifresi çözülmüş olarak, kimlik bilgileri dahil. Hiçbir zaman başka bir uygulamanınkini değil.
- **Ne tutar.** Trace'i, `stop` onu okuyup silene dek yakalamanın klasöründe. `bodies` ile başlıkları ve metin gövdelerini, her birini 4 MB'ye kadar. Bir yanıt ve bir HAR kimlik bilgilerinden temizlenir.
- **Ne zaman biter.** `stop`'ta ya da oturumun sonunda. Sunucu ölürse kayıt 11 dakika sonra kendiliğinden biter, telefonda başlayan bir sonraki oturum da klasörünü siler.

## Buluttaki bir telefon

BrowserStack ve TestMu kendi telefonlarını, kendi adreslerinde HTTPS üzerinden, bir hesabın anahtarlarını elinde tutana ödünç verir: [kılavuz](../guides/cloud-phones.tr.md).

- **Anahtarlar.** Her biri için bir kullanıcı adı ve bir erişim anahtarı; ortamdan, her servisin onlara verdiği adlarla okunur, yalnızca o servise gönderilir ve hiçbir yere yazılmaz. Bir yanıt, bir log, bir rapor ve bir hata yerlerinde `•••` gösterir. Onları elinde tutan hesabı kullanabilir; bu yüzden bir işe secret olarak verin.
- **Kim kullanabilir.** Bir modelin yönettiği bir sunucu, yalnızca onu başlatan kişi `--allow-cloud` verdiğinde; `--locked` bunu reddeder. `appdyno test` ve bir program, bir kişinin yazdığı adıyla kullanır. `--allow-devices` ve `--allow-apps` orada da her yerdeki gibi geçerlidir; build'in kimliği gönderilmeden önce okunur.
- **Ne gönderilir.** `manage_app install` ya da `appdyno test --install` komutunun adlandırdığı tek dosya; bir çalıştırmada gitmeden önce söylenir, gittikten sonra da boyutuyla. Serviste 30 gün ya da daha uzun kalır.
- **Ne görülür.** Servis oturumu filme alır ve filmi oturumun sayfasında tutar. appdyno ondan yazılan metni oturumun metin logunda maskelemesini ister. Film ve Appium logu onu yine de gösterebilir; bu yüzden orada, sayfasında durmaması gereken bir şey yazmayın.
- **Ne zaman biter.** İş bitince, bir sinyalle durdurulunca, 4 dakika çağrı gelmeyince ve öldürülen bir süreçten 5 dakika sonra servisin kendisi tarafından.

## Bir cihazda bir CA

`set_device` `certificate` bir cihaza bir CA koyar. O CA'nın anahtarını elinde tutan, ona güvenen uygulamaların gönderdiklerini okuyabilir ve değiştirebilir.

- **Yanıtta söylenir.** Yanıt sertifikanın adını ve SHA-256'sını verir. `--locked` onu reddeder, `--http` de. `--ask` ile her seferinde, adıyla, onu verenle, SHA-256'sıyla ve geçerli olduğu günlerle sorulur; hiçbir seçenek buna önceden izin vermez. Ajanınızın bağladığı bir iPhone'da yakalamanın sorusu onun sertifikasını da kapsar.
- **Ne konur.** Tek bir CA sertifikası: [bir aracın okuduğu klasörlerden](#dosya-okumak-ve-yazmak), Mac uygulamasının seçtiğiniz birinin kopyasını tuttuğu durum klasöründeki `certificates/` içinden ya da çalışan yakalamanın kendisinden. Bir anahtar, birden çok sertifika ya da hiçbiri bir CA'nın olmayan sertifikalar tutan bir dosya reddedilir. Cihaz, çağrının adlandırdığı dosyayı değil, okunan sertifikayı yeniden yazılmış olarak alır.
- **Nasıl geri alınır.** Yalnızca SHA-256'sıyla: `restore`'da, `none`'da, oturumun sonunda ya da bir sunucu öldükten sonra bir sonraki oturumun başında. Bir telefonda yakalamanın kendi CA'sı, yakalamanın `stop`'unda da kaldırılır. Cihazın önceden güvendiği bir CA'ya asla dokunulmaz.
- **Nereye konur.** Bir simulator'a ve imajında root olan bir emulator'a, bir `google_apis` imajında olduğu gibi. appdyno o root'u yalnızca bunun için kullanır. Bir telefona, appdyno'nun sizin elleriniz gibi sürdüğü kendi Ayarlar'ında konur. Hiçbir parola yazmaz, istemez ve saklamaz. Her dokunuştan önce ekrana bakar ve kendisinin açmadığı bir uyarı orada duruyorsa durur. Root'u olmayan bir emulator'a konmaz: yanıt orada bir kişinin ne yapacağını söyler.
