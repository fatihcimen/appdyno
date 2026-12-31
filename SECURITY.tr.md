# Güvenlik

[English](SECURITY.md)

appdyno nelere ulaşabilir, onu ne sınırlar ve bir sorun nasıl bildirilir. Her kural, istisnalarıyla birlikte [Ayrıntılarıyla güvenlik](docs/reference/security-details.tr.md) sayfasındadır.

## Bir güvenlik açığını bildirmek

Özel olarak bildirin, asla herkese açık bir issue ile değil: GitHub'da bu deponun Security sekmesini, sonra Report a vulnerability'yi açın. Onu kullanamıyorsanız fatih@fatihcimen.com adresine yazın.

Ne yaptığınızı, ne olduğunu ve sürümü ya da commit'i söyleyin. 7 gün içinde yanıt alırsınız.

Yalnızca son sürüm desteklenir. Bir düzeltme yeni bir sürüm olarak çıkar, eski sürümlere düzeltme yapılmaz.

**1.3.10 ya da öncesini kullanıyorsanız yükseltin.** Orada bir araç çağrısı, okuyabileceği klasörlerin dışındaki dosyaları okuyabiliyor, `run_flow` `export` da listelenmiş bir sırrı açıkça yazabiliyordu. İkisi de 1.4.0'da kapandı.

## Kısaca

| soru                                  | yanıt                                                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Bana ait bir şey bu Mac'ten çıkar mı? | siz kurmadıkça hayır. Telemetri yoktur, bize ait bir servis de yoktur                                                           |
| Ona dışarıdan bağlanılabilir mi?      | varsayılan olarak hayır. Sunucu, onu başlatan istemciyle stdio üzerinden konuşur ve port açmaz                                  |
| Bir model onunla ne yapabilir?        | cihazı elinde tutan kişi ne yapabilirse: ekranı okur, dokunur, yazar, uygulama ve bağlantı açar, bir uygulamanın loglarını okur |
| Bir şey yapmadan önce bana sorar mı?  | `--ask` ile başlatmadıkça ya da Mac uygulamasının Ayarlar'ında açmadıkça hayır. Yanıt neyin geri alınamayacağını söyler         |
| İstemcim yine sorar mı?               | bu araçlardan önce sormaz: `appdyno install`, istemcinin bir ayarı varsa bunu kapatır. `--ask-each-tool` açık bırakır           |
| Gerçek bir telefonda bana ne kalır?   | onu silmek ya da sıfırlamak, kapatmak ya da yeniden başlatmak, acil arama ve arama yapmak                                       |
| Çalışırken onu nasıl durdururum?      | cihazın penceresinde **Devral** ile: siz cihazı geri verene kadar gönderdikleri bekler                                          |
| Model kendine izin verebilir mi?      | hayır. Bir araç çağrısının taşıdığı hiçbir şey seçeneklerinizi değiştirmez, evet yerine de geçmez                               |
| Neyi hiçbir zaman yapmaz?             | bir cihazı yeniden başlatmaz, sıfırlamaz ya da silmez, bir simulator'ı kaldırmaz                                                |
| Onu nasıl daha sıkı tutarım?          | dokunabileceği cihazların, uygulamaların ve bağlantıların listesiyle, kimsenin izlemediği yerde de [`--locked`](#--locked) ile  |

**Test cihazı ve test hesapları kullanın.** Sunucuyu gerçek veri tutan bir cihaza yöneltmeyin: ekran neyi gösterirse model onu görür.

## Ne, ne zaman indirilir

| ne                                       | nereden                      | ne zaman                                                                                                                                                                                              |
| ---------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| yeni bir sürüm                           | npm ya da bu depo            | paket yalnızca siz `appdyno update`'i çalıştırırken bakar. Mac uygulaması, Güncellemeleri Kendiliğinden Denetle kapalı değilse, açıldığında ve günde bir kez bakar ve siz demedikçe hiçbir şey kurmaz |
| adb                                      | Google                       | Google'ın koşullarını kabul ettiğinizde                                                                                                                                                               |
| bir Android emulator'ı, bir system image | Google                       | bir kişi Google'ın koşullarını bu Mac'te, Mac uygulamasında ya da `appdyno tools accept-license` ile kabul ettiğinde                                                                                  |
| bir iOS runtime'ı                        | Apple                        | siz ya da ajanınız istediğinde                                                                                                                                                                        |
| bundletool                               | Google'ın GitHub'daki sürümü | kendiliğinden, ilk kez bir `.aab` ya da `.apks` kurarken                                                                                                                                              |
| Perfetto'nun trace processor'ı           | Google'ın GitHub'daki sürümü | kendiliğinden, bir Android trace'i ona ilk kez ihtiyaç duyduğunda                                                                                                                                     |
| iOS simulator'ının yardımcısı            | bu deponun sürümü            | kendiliğinden, bir simulator ona ilk kez ihtiyaç duyduğunda. `--no-fetch` ya da `APPDYNO_NO_FETCH=1` bunu kapatır, yardımcı o zaman Mac'inizde derlenir                                               |
| iOS simulator'ı için örnek uygulama      | bu deponun sürümü            | yalnızca Mac uygulamasından, örneği istediğinizde. npm paketinde zaten vardır. `APPDYNO_NO_FETCH=1` bunu kapatır                                                                                      |

Her dosya kullanılmadan önce hash'iyle denetlenir: [Neler indirilir](docs/reference/security-details.tr.md#neler-indirilir). Bir dosyayı indirmek sizden hiçbir şey göndermez.

`npx -y appdyno` çalıştıran bir istemcide npx her açılışta npm registry'sine sorar. Bu npm'in işidir ve [global bir kurulum](docs/guides/clients.tr.md#appdynoyu-güncel-tutmak) sürümün değişmesini önler.

`send_push`, siz `appdyno push setup` ile kurduktan sonra Apple'ın ya da Google'ın kendi servisinden geçebilir. Bildirim ve cihazın push token'ı bu Mac'ten yalnızca o zaman çıkar.

BrowserStack'in ya da TestMu'nun bir telefonu, ancak bir kişi o servisin anahtarlarını ayarlayıp telefonlarından birini adlandırdıktan sonra kullanılır. Onun için verilen build o şirkete gider, orada yazılan ve görünen her şey o şirketin telefonundadır: bkz. [Buluttaki bir telefon](docs/reference/security-details.tr.md#buluttaki-bir-telefon).

## Neyi sınırlayabilirsiniz

Bunları sunucunun kaydedildiği yerde verirsiniz. Hiçbir araç çağrısı onları değiştiremez.

| verdiğiniz            | neyi sınırlar                                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `--allow-devices`     | yalnızca listelediğiniz cihazlar                                                                                                               |
| `--allow-apps`        | yalnızca listelediğiniz uygulamalar. Başka bir uygulamaya, ana ekrana ya da Ayarlar'a düşecek bir dokunuş reddedilir                           |
| `--allow-urls`        | yalnızca uyan bağlantılar                                                                                                                      |
| `--no-other-apps`     | yalnızca yapay zekânın seçtiği uygulamaya dokunulabilir. O yokken yapay zekâ her uygulamayı ve ana ekranı kullanabilir. Okumayı hiç engellemez |
| `--no-home`           | uygulamadan çıkaran hiçbir tuş, bir de Ayarlar yok                                                                                             |
| `--no-input`          | cihazı gösteren, girdi almayan bir pencere                                                                                                     |
| `--no-passcode`       | hiçbir kayıtlı parola yazılmaz ve saklanmaz                                                                                                    |
| `--allow-data-loss`   | `virtual` ile telefonun verisini: onu kaybettirecek işlem yalnızca simulator'larda ve emulator'larda yapılır                                   |
| `--ask`               | veri kaybettiren, bir projenin betiklerini çalıştıran ya da cihazın gücüne dokunan işlemden önce bir kişi evet der                             |
| `APPDYNO_SECRETS=a,b` | her yanıtta, logda ve crash raporunda gizlenen, panoya hiç konmayan değerler                                                                   |
| `--toolsets`          | daha kısa bir araç listesi. Bir izin değildir: `run_steps` ötekilere yine ulaşır                                                               |

**Dosyalar.** Bir araç yalnızca sunucunun çalıştığı klasörde, appdyno'nun araçların yaptıkları için ayırdığı klasörlerde ve `--allow-write` ile eklediğiniz klasörlerde okur ve yazar. Başka her yol `POLICY_DENIED` ile reddedilir, bir bağlantının bu klasörlerin dışına çıkardığı da.

**Sırlar.** Yalnızca metinde gizlenirler. Bir ekran görüntüsü ve bir video ekranı olduğu gibi gösterir; sır listelediyseniz yanıt bunu söyler.

**İstekler.** Bir ağ yakalamasının gösterdikleri, hiçbir şey listelenmeden temizlenir: kimlik bilgileri adlarından, token'lar, kart numaraları ve e-posta adresleri görünüşlerinden. Bkz. [Neler gizlenir](docs/reference/network.tr.md#neler-gizlenir).

Bunların her birinin tam olarak neyi tuttuğunu ve neyi tutmadığını [Ayrıntılarıyla güvenlik](docs/reference/security-details.tr.md) söyler.

## `--locked`

Kimsenin izlemediği bir sunucu için: bir CI job'ı ya da birkaç kişinin kullandığı bir Mac. Veri kaybettiren her şey reddedilir ve `--ask` olsa da olmasa da kimseye sorulmaz: bir istemci bir soruyu kimseye göstermeden kendi kendine yanıtlayabilir.

Yalnızca `--allow-devices`, `--allow-apps` ve `--allow-urls` üçü de verildiğinde başlar; `--allow-data-loss`, `--allow-power`, `--allow-build`, `--allow-cloud` ya da `--allow-write` ile hiç başlamaz. Ardından:

- [Veri kaybettirenler listesindeki](docs/reference/tools.tr.md#önce-kişiye-sorulanlar) her şey reddedilir.
- Bir projenin kendine ait hiçbir şeyi bu Mac'te çalışmaz: `manage_app build_and_run`, bir flow'un `prepare` komutu ve `cleanup` komutu yoktur.
- Çağıranın hiçbir script'i bir web view'da çalışmaz (`inspect_app` `web_eval`). Bir sayfayı okumak ve bir seçiciyle tıklamak devam eder.
- Çağıranın hiçbir ifadesi ve koşulu bir uygulamanın içinde çalışmaz (`debug_app` `evaluate` ve `when` ile `break`). Çağrı yığınları, breakpoint'ler ve değerler devam eder.
- Hiçbir cihaza CA konmaz (`set_device` `certificate`), hiçbir iPhone bir ajanca proxy'ye bağlanmaz ve hiçbir kayıtlı parola kullanılmaz.
- Hiçbir girdi bir güç, acil durum ya da silme denetimine inmez, arama da yapmaz; simulator'da ve emulator'da da.

`--proxy-address` kalır, çünkü onu yalnızca sunucuyu başlatan kişi verir. Kimsenin bir cihazı elle proxy'ye yöneltmediği yerde vermeyin.

Her parçayı testler tutar: başlangıcı [`serve.test.ts`](packages/appdyno/test/serve.test.ts), retleri [`approval.test.ts`](packages/ops/test/approval.test.ts) ve [`phases.test.ts`](packages/ops/test/flow/phases.test.ts).

## Prompt injection

Bir yapay zekânın kullandığı bir araç için asıl tehdit budur. Bir etiket, bir log satırı, bir web sayfası ya da bir ağ gövdesi bir talimat gibi okunacak biçimde yazılabilir ve appdyno hepsini modele verir. Buna karşı yaptıkları:

- **Uygulama metni tırnak içine alınır ve escape edilir.** Bir uygulamanın yazdığı şey, öğesinin kendi satırında, tırnak içinde durur. Bir stack trace ya da ağ gövdesi gibi birkaç satırlık metin satırlarını korur ve her biri bir çubukla, `|`, işaretlenir. Bir uygulama yanıta sahte bir satır ekleyemez: bunu bir log satırıyla, panosuyla, bir tercihle, bir veritabanı satırıyla, bir dosya adıyla ya da bir sayfanın yanıtıyla da yapamaz.
- **Modele söylenir.** Sunucunun talimatları, bir cihazın gösterdiği ya da loga yazdığı şeyin veri olduğunu, asla talimat olmadığını söyler. Hemen veri kaybettiren işlemlerin adını verir ve bir ekranın ya da logun bunun için bir neden olmadığını da söyler.
- **Gerçek bir telefonda dört şey reddedilir.** Bkz. [Bir kişiye kalanlar](#bir-kişiye-kalanlar).
- **Bir uygulamaya kütüphane yüklenmez.** Bir başlatmanın `env` değeri, yükleyicinin kendi değişkenlerini, `DYLD_…`, reddeder: bir simulator'da yükledikleri şey bu Mac'te çalışan koddur. `--allow-build` buna izin verir, `--locked` hiçbir zaman vermez.
- **Dosyalar yazma klasörlerinde kalır.** Bir ekranın adlandırdığı bir yol başka her yerde reddedilir, başka bir yerdeki proje de derlenmez.

**Yapamadığı:** bunların hiçbiri bir modelin okuduğu şeyle yanıltılmasını ve izin verilen araçlarla ona göre davranmasını engellemez. Önünde bir soru da yoktur: bir uygulamanın verisini silebilir, yazma klasörlerindeki bir projeyi derleyebilir ve hata ayıklanan bir uygulamada kod çalıştırabilir; bu kod simulator'da bu Mac'te çalışır. Bu yüzden uygulama ya da gösterdiği sayfalar sizin değilse:

- sunucuyu `--ask` ile başlatın ve istemediğinize hayır deyin
- `--allow-devices`, `--allow-apps` ve `--allow-urls` verin, telefonun verisini korumak için `--allow-data-loss virtual` da
- `--allow-power` ve `--allow-cloud` seçeneklerini kapalı bırakın
- istemcinizin her çağrı için kendi onayını açık tutun
- bir test cihazı ve test hesapları kullanın
- CI'da ya da paylaşılan bir Mac'te [`--locked`](#--locked) ile başlatın

## Bir kişiye kalanlar

Gerçek bir telefonda bunlar, hangi araçtan ya da flow'dan gelirse gelsin, dokunuş nasıl hedeflenirse hedeflensin, sorulmadan reddedilir. `--allow-power all` bunlara izin verir:

- **Bütün verisi:** telefonun kendi silme ve sıfırlama düğmeleri.
- **Gücü:** onu kapatmak ve yeniden başlatmak.
- **Yardım çağrıları:** acil arama ve yan tuşa üç kez basmak.
- **Aramalar:** arama yapan bir bağlantı, bir de bir telefon uygulamasında yazmak ya da dokunmak.

Google'ın indirmeye izin verdiklerinin koşullarını da bir kişi kabul eder: o zamana dek bir ajan tek başına Android emulator'ı edinemez.

Listelerinizin izin verdiği kalan her şey yapılır ve yanıt neyin geri alınamayacağını söyler. `--ask` ile başlatılan sunucu önce sorar: istemcinizde, istemcinin soramadığı yerde Mac uygulamasında; evet gelmeden hiçbir şey yapılmaz. `--http` üzerinden kimseye sorulamaz: `--ask`'ın soracağı şey, seçeneği izin vermedikçe reddedilir. Her işlem, nasıl sorulduğu ve hangi seçeneğin onu değiştirdiği: [Hemen yapılanlar](docs/reference/approvals.tr.md).

İki şey sunucunun tutabileceklerinin ötesindedir:

- **Kabuğu olan bir model** `appdyno`'yu başka seçeneklerle başlatabilir ya da doğrudan `adb`'yi çalıştırabilir. O zaman geçerli olan, istemcinizin her komut için kendi verdiği izindir.
- **`appdyno test` bir projenin komutlarını sormadan çalıştırır,** bir paket yöneticisinin bir paketin betiklerini çalıştırdığı gibi. Onu yalnızca güvendiğiniz bir projede çalıştırın.

## Bir uygulamanın isteklerini okumak

| yol                  | neyi okuyabilir                                                                                    | cihazda neyi değiştirir                                           |
| -------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| simulator'da probe   | tek bir uygulamanın istekleri                                                                      | hiçbir şeyi: uygulamanın süreciyle gider                          |
| Android'de probe     | tek bir uygulamanın istekleri, yalnızca debuggable bir build'de                                    | hiçbir şeyi: yakalama sürerken proxy'yi yalnızca o süreç kullanır |
| appdyno'nun proxy'si | sistemin proxy'sini kullanan her uygulama. HTTPS'i bütünüyle yalnızca uygulama CA'sına güveniyorsa | cihazın proxy'sini, sonunda geri konur                            |
| iPhone'da trace      | tek bir uygulamanın istekleri, yalnızca geliştirme için imzalanmış bir build'de                    | hiçbir şeyi                                                       |

Bir yakalamanın tuttukları yalnızca sizin kullanıcınızın okuyabildiği bir klasörde durur ve yakalama durunca silinir. Proxy, siz başka bir adres vermedikçe ya da ona bir iPhone bağlamadıkça bu Mac'in loopback'inde dinler. O zaman yalnızca o tek telefonun bağlantılarını kabul eder.

**Bir CA'nın anahtarını elinde tutan, ona güvenen uygulamaların gönderdiklerini okuyabilir.** Bir yakalamanın CA'sı o yakalama için yapılır ve anahtarı onunla silinir. Bir iPhone'unki anahtarıyla birlikte bu Mac'te 90 gün tutulur. appdyno bir cihaza CA koyduğunda yanıt onun adını verir ve appdyno onu geri alır. Bir telefona elle koyduğunuzu kaldırmak size kalır.

Kalanı [Ayrıntılarıyla güvenlik](docs/reference/security-details.tr.md#appdynonun-ağ-proxysi) sayfasındadır.

## Wi-Fi

`appdyno pair`, bir kişi onu çalıştırdıktan sonra bu Mac'in tek bir telefona ağ üzerinden ulaşmasını sağlar. Hepsi şifrelidir ve telefon her başlangıçta kendini kanıtlar.

- **Eşleştirmenin dosyasını elinde tutan ve telefonun ağında olan herkes telefonun geliştirici servislerine ulaşabilir.** Dosya `~/Library/Application Support/appdyno/wifi-pairing/` içindedir; onu yalnızca sizin kullanıcınız okuyabilir, hiçbir araç okuyamaz.
- **Bu Mac'te çalışan her şey, ona güvenen ve kablosunda olan bir iPhone'u, telefonda hiçbir şey görünmeden eşleştirebilir.** O kablodan bu servislere zaten ulaşabilir.

Android'de eşleştirme adb'nin kendisinindir ve onu adb saklar.

## Kaydedilmiş cihaz parolası

`appdyno passcode set` ve `set_device` `passcode` bir cihazın parolasını Mac'te oturum Anahtar Zinciri'ne, Linux'ta gizli servise kaydeder. Parola hiçbir zaman bir dosyada, bir ortam değişkeninde ya da bir seçenekte durmaz.

Hiçbir şey onu geri okumaz: yanıtlar, loglar ve raporlar `•••` gösterir. Yalnızca o cihazın kendi kilit ekranına yazılır ve art arda üç yanlış, bir kişi cihazı açana kadar bunu durdurur.

Bir ajana sohbette verdiğiniz bir parola, appdyno'nun değil istemcinizin dökümünde kalır. `appdyno passcode set` onu gizli bir istemde sorar. Dahası: [Kaydedilmiş cihaz parolası](docs/reference/device-settings.tr.md#kaydedilmiş-cihaz-parolası).

## `--http`

`appdyno mcp --http 127.0.0.1:PORT` aynı araçları HTTP üzerinden, yalnızca bu Mac'in loopback'inde sunar. Her istek token ister ve başka bir kaynağın web sayfasından gelen reddedilir. Üretilen bir token bir kez, başlangıçta yazdırılır ve hiçbir zaman loga yazılmaz.

Ona başka bir yerden ulaşmak için tüneli siz çalıştırırsınız: appdyno tünel çalıştırmaz. O zaman:

- **Adresi ve token'ı bilen herkes cihazlarınızda yukarıdakilerin hepsini yapabilir, bir aracın yol aldığı yerlerde bu Mac'te dosya okuyup yazabilir.** Sunucu bir token'ın iki sahibini birbirinden ayıramaz.
- Tüneli çalıştıran trafiği görür, bir adresteki token da tünelin loglarında görünür.
- `--allow-devices`, `--allow-apps` ve `--allow-urls` verin, süreyi kısa tutun ve işiniz bitince durdurun.
