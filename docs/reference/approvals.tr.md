# Neler hemen yapılır, telefon neyi reddeder ve önce size nasıl sorulur

[English](approvals.md)

appdyno, ajanınızın istediğini size sormadan yapar. Gerçek bir telefonda dört şey size kalır; `--ask` soruları geri getirir.

## Hemen yapılanlar

Bunların her biri hemen yapılır, telefonda da; yanıtı neye mal olduğunu söyler:

| çağrı                                                               | yanıtının söylediği                                                                      |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| bir uygulamayı kaldırmak                                            | geri alınamaz, uygulamanın orada tuttukları da onunla gider                              |
| bir uygulamanın verisini silmek ya da bir klasördekiyle değiştirmek | geri alınamaz                                                                            |
| anahtar zincirini boşaltmak                                         | geri alınamaz                                                                            |
| iPhone'daki gibi, vermenin sıfırladığı yerde bir izin vermek        | uygulama izni yeniden ister                                                              |
| `manage_app` `build_and_run`, bir flow'un `prepare` adımı           | projenin kendi betikleri bu Mac'te çalıştı                                               |
| `debug_app` `evaluate` ve `when` ile `break`                        | kod uygulamanın kendi kodu gibi çalışır. Simulator'da uygulama bu Mac'in bir programıdır |
| ilk kez bir `.aab` ya da `.apks` kurmak                             | bundletool bu Mac'e bir kez indirilir                                                    |
| uygulama kuran ya da kısayol çalıştıran bir bağlantı                | uygulama böyle bağlantıları açtığını söylemiyor, bu yüzden onu sistem alır               |
| telefonda, İngilizce ve Türkçe dışında bir dil                      | appdyno o dilde Ayarlar'ın sıfırlama ve silme düğmelerine bir dokunuşu durduramayabilir  |
| `manage_simulator` `download` ile bir iOS runtime'ı indirmek        | bir kişi kaldırana kadar bu Mac'te kalır                                                 |

Şunlar böyle bir satır olmadan yapılır: bir izni geri almak, bir tercihi kaldırmak, `capture_network` `send`, `set_device` `certificate` ile bir CA koymak ve bir iPhone'u proxy'ye bağlamak. Yanıtları ne yapıldığını söyler.

Veri kaybettirenlerin tam listesi [Araçlar](tools.tr.md#önce-kişiye-sorulanlar) sayfasındadır.

Bir indirme bir kez sizi bekler: Android emulator'ı ve system image'ı; çünkü Google'ın koşullarını kabul etmek bir kişiye düşer. O zamana dek yanıt `PERMISSION_REQUIRED` olur. Bu Mac'te Mac uygulamasındaki **Yeni Emulator** ile, `appdyno tools accept-license` ile ya da Android Studio'da kabul edin.

Bir cihazdan gelen hiçbir şey derlenmez, ona güvenilmez: `transfer_files` `pull`'un doldurduğu bir klasördeki ya da appdyno'nun araçlarının yaptıkları için tuttuğu klasörlerdeki bir proje ya da sertifika `POLICY_DENIED` ile reddedilir.

[BrowserStack'in ya da TestMu'nun](../guides/cloud-phones.tr.md) bir telefonu dakikayla para tutar. Onun için soru sorulmaz: `--allow-cloud` olmadan başlatılan bir sunucu onu reddeder.

## Gerçek bir telefonun reddettikleri

Gerçek bir telefonda dört şey size kalır: onu silmek ya da sıfırlamak, kapatmak ya da yeniden başlatmak, acil arama ve arama yapmak. Bunlardan birini yapabilecek bir girdi ya da bağlantı sorulmadan `POLICY_DENIED` ile reddedilir ve cihaza hiçbir şey gönderilmez.

`--allow-power all` bunlara izin verir. Simulator'da ve emulator'da onsuz da yapılırlar.

### Cihazın kendi kontrolleri

Telefonda bunlardan birine inen her girdi, hangi araçtan, `run_steps`'ten ya da flow'dan gelirse gelsin reddedilir:

- Android'de: güç menüsü (Kapat, Yeniden başlat, Acil durum) ya da hızlı ayarlardaki düğmesi, bir kilit ekranının acil araması, Ayarlar'ın sıfırlamaları ve tüm verileri silme ekranı, bir de sistemin sunduğu bir yeniden başlatma ya da sistem güncellemesi (Şimdi yeniden başlat, Şimdi güncelle)
- iOS'ta: Vazgeç'i dışındaki kapatma ekranı, güç düğmesinin kendine ait bir işareti olmayan Denetim Merkezi'nin herhangi bir yeri, bir de Ayarlar'ın Sıfırla ve Tüm İçerikleri ve Ayarları Sil'i
- ikisinde de: güç ya da yan tuşa 5 saniye içinde üçüncü basış; bu birçok telefonda yardım çağırır

appdyno'nun hiçbir aracı bir cihazı yeniden başlatmaz, sıfırlamaz ya da silmez. Yalnızca bir simulator'ı ya da emulator'ı, `manage_simulator` `shutdown` ile kapatır.

### Aramalar, diller ve sözcükle basış

- **Aramalar.** Telefonda arama yapan bir bağlantı reddedilir (`tel:`, `telprompt:`, `facetime:`, `facetime-audio:`); bir çeviricide, bir arama ekranında ya da FaceTime'da her dokunuş, tuş ya da yazı ve bir sistem uyarısının Ara düğmesi de öyle. Kişiler ve mesajlar uygulamalarında yalnızca arama yapan şeyler reddedilir: bir arama ya da görüntülü arama düğmesi, kişilerde bir de yalnızca numara olan bir satır.
- **Diller.** Bu kontroller kimliklerinden, bir de İngilizce ve Türkçe sözcüklerinden tanınır. Başka bir dilde bazılarının ikisi de yoktur, iPhone Ayarlar'ındaki sıfırlamalar gibi; onlara bir dokunuş geçebilir.
- **Sözcükle basış.** Bir iPhone'da `inspect_app` `ax_press`'in ekranda bakılacak bir yeri yoktur. Sözcükleri böyle bir kontrolün adıysa reddedilir. `--allow-apps` ya da `--no-home` altında her zaman reddedilir.

## Bunu değiştiren bayraklar

| sunucuyu bununla başlatırsanız              | ne değişir                                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `--ask`                                     | önce bir kişiye sorulur: aşağıya bakın                                                                       |
| `--allow-data-loss virtual`                 | telefonda veri kaybettirenler ve `debug_app` `evaluate` reddedilir                                           |
| `--allow-power all`                         | yukarıdaki dört şey telefonda da yapılır                                                                     |
| `--allow-urls`                              | uymayan bir bağlantı reddedilir                                                                              |
| [`--locked`](../../SECURITY.tr.md#--locked) | veri kaybettiren, bir projenin betiklerini çalıştıran ya da güce dokunan her şey reddedilir, simulator'da da |
| `--http`                                    | `--ask` neyi soracaksa, bayrağı izin vermedikçe reddedilir                                                   |

Bu bayrakları bir kişi, sunucunun kaydedildiği yerde verir. Bir aracın hiçbir argümanı, adımı ya da dosyası onları değiştirmez, evet yerine de geçmez.

## Önce size sorulsun

```sh
appdyno mcp --ask
```

`APPDYNO_ASK=1` aynısını yapar, terminaldeki bir komut için de. Mac uygulamasında **Ayarlar › Genel › Veri silmeden ya da derlemeden önce bana sor** bunu bu Mac'te bir yapay zekâ istemcisinin başlattığı her sunucu için yapar, zaten çalışan biri için de. Siz açana kadar kapalıdır; kendi pencerenizde, bir komutta ya da `appdyno test`'te hiçbir şeyi değiştirmez. O zaman bunların her birinden önce bir kişiye sorulur:

| çağrı                                                                                                         | neden sorar                                                                     | önceden izin veren bayrak    |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------- |
| bir uygulamayı kaldırmak, verisini silmek ya da değiştirmek, bir izni geri almak, anahtar zincirini boşaltmak | veri kaybettirir. [Listenin tamamı](tools.tr.md#önce-kişiye-sorulanlar)         | `--allow-data-loss`          |
| cihazın kendi güç, acil durum ve silme kontrolleri, simulator'da ve emulator'da da                            | cihazın kendisine etki ederler                                                  | `--allow-power`              |
| arama yapan bir bağlantı ve bir çeviricide, kişiler ya da mesajlar uygulamasında her girdi                    | para tutar ya da bir kişiye ulaşır                                              | `--allow-power`              |
| bütün cihaz ya da onun Ayarlar'ı için İngilizce ve Türkçe dışında bir dil                                     | yukarıdaki kontroller artık sözcükleriyle tanınamaz                             | `--allow-power`              |
| bir iPhone'da `inspect_app` `ax_press`                                                                        | ekranda bir yeri olmadan, yalnızca sözcüklerle basar                            | `--allow-power all`          |
| bir iPhone'da `debug_app` `evaluate` ve `when` ile `break`                                                    | uygulamanın içinde kod çalıştırır; her hata ayıklayıcı için bir kez sorar       | `--allow-data-loss all`      |
| aynısı bir simulator'da                                                                                       | uygulaması bu Mac'in bir programıdır, kod buradaki dosyaları okur ve değiştirir | `--allow-build`              |
| `manage_app` `build_and_run`, bir flow'un `prepare` adımı                                                     | bir projenin kendi betiklerini bu Mac'te çalıştırır                             | `--allow-build`              |
| uygulama kuran ya da kısayol çalıştıran bir bağlantı                                                          | önce bakılacak bir ekran göstermeden kendisi iş yapar                           | `--allow-urls`               |
| GET, HEAD ve OPTIONS dışında `capture_network` `send`                                                         | bir sunucu işi iki kez yapabilir                                                | `--allow-urls`               |
| bir iPhone'da `capture_network` `start` `via: proxy`                                                          | yakalama durana kadar telefonun bütün trafiği, HTTPS de, bu Mac'ten geçer       | yok: her yakalama için sorar |
| `set_device` `certificate`                                                                                    | anahtarını tutan herkes uygulamaların gönderdiğini okuyabilir                   | yok: her seferinde sorar     |
| `manage_simulator` ile bir sistem, ilk kurulumda da bundletool indirmek                                       | büyüktür, bu Mac'te çalışır ya da Google'ın koşullarıyla gelir                  | yok: her seferinde sorar     |

### Soru nasıl sorulur

Soru, MCP elicitation ile istemcinizin kendi penceresinde çıkar. Cihazı, uygulamayı ve neyin kaybolacağını söyler. Onu model yanıtlayamaz.

Bir hayır, kapatılan bir pencere ya da yanıtsız geçen 5 dakika hiçbir şey yaptırmaz. Çağrı o zaman `PERMISSION_REQUIRED` ile reddedilir ve ipucunda buna önceden izin veren bayrak vardır.

### İstemci soramıyorsa

İstemciniz soramıyorsa bunu Mac uygulaması yapar: cihazın canlı penceresindeki bir sayfa hangi istemcinin ne istediğini, Bir Kez İzin Ver ve Reddet düğmeleriyle söyler. Açık bir pencere yoksa bir tane açılır. Yanıtsız geçen 2 dakika hayır sayılır.

Siz yanıtlamadan çağrı biterse yeniden yapın: aynı soruyu bekler. `--silent` ile çalışan bir sunucu pencere açmaz ve zaten açık bir pencere yoksa çağrı reddedilir.

### Sorulacak kimse yoksa

`--http` üzerinden, `--ask` olsa da olmasa da, kimseye sorulmaz; çünkü soruyu token'ı elinde tutan yanıtlardı. Tablodaki her çağrı, bayrağı önceden izin vermiyorsa `PERMISSION_REQUIRED` ile reddedilir.

`APPDYNO_ASK=1` varken terminali olmayan bir komut satırında ve kütüphanenin `connect`'inde de böyledir.

### Önceden izin vermek

`--ask`'ın yanında `--allow-data-loss` ve `--allow-power`, sorunun nerede sorulmayacağını söyler. Simulator ve emulator'lar için `virtual`, telefonlar da içinde olsun diye `all` alırlar:

```sh
appdyno mcp --ask --allow-data-loss virtual
```

Bir komut kendi terminalinde sorar ve yanıt olarak `--yes` alır.

### Soran bağlantılar

`open_link` bir deep link'i, şeması hangi uygulamanın olursa olsun ve hiçbir uygulama seçili değilken de sormadan açar: bir web bağlantısını, Ayarlar'a giden bir bağlantıyı, sizin uygulamanızınkini ya da bir başkasınınkini. `sms:` ve `mailto:` henüz kimsenin göndermediği bir ileti açar.

`--ask` ile, kendisi iş yapan bir bağlantı sorar: `itms-services:` bir uygulama kurar, `shortcuts:` ve `workflow:` bir kısayol çalıştırır, `tel:` ve `facetime:` arama yapar. İlk üçü, seçili uygulamanın kendi şemasıysa sormaz. `--ask` yokken açılırlar; yalnızca telefonda arama yapan reddedilir.

## İstemcinin kendi sorusu

Bir istemci, araç ne yaparsa yapsın, onu çalıştırmadan önce sorabilir. Bu soru appdyno'nun değil istemcinindir: istemcinin bunun için bir ayarı varsa `appdyno install` onu [kapatır](../guides/clients.tr.md#i̇stemci-her-araçtan-önce-sormasın).
