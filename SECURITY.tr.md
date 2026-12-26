# Güvenlik

[English](SECURITY.md)

appdyno nelere ulaşabilir, onu ne sınırlar ve bir sorun nasıl bildirilir. Her kural, istisnalarıyla birlikte [Ayrıntılarıyla güvenlik](docs/reference/security-details.tr.md) sayfasındadır.

## Bir güvenlik açığını bildirmek

Özel olarak bildirin, asla herkese açık bir issue ile değil: GitHub'da bu deponun Security sekmesini, sonra Report a vulnerability'yi açın. Onu kullanamıyorsanız fatih@fatihcimen.com adresine yazın.

Ne yaptığınızı, ne olduğunu ve sürümü ya da commit'i söyleyin. 7 gün içinde yanıt alırsınız.

Yalnızca son sürüm desteklenir. Bir düzeltme yeni bir sürüm olarak çıkar, eski sürümlere düzeltme yapılmaz.

**1.3.10 ya da öncesini kullanıyorsanız yükseltin.** Orada bir araç çağrısı, okuyabileceği klasörlerin dışındaki dosyaları okuyabiliyor, `run_flow` `export` da listelenmiş bir sırrı açıkça yazabiliyordu. İkisi de 1.4.0'da kapandı.

## Kısaca

- Yeni bir sürüm: paket npm registry'sine yalnızca siz `appdyno update`'i çalıştırırken sorar. Mac uygulaması, menüdeki Güncellemeleri Kendiliğinden Denetle kapalı değilse, bu deponun sürümlerine açıldığında ve günde bir kez sorar ve siz demedikçe hiçbir şey kurmaz. MCP sunucusu bunu hiç yapmaz.
- adb, Google'dan, yalnızca Google'ın koşullarını kabul ettiğinizde: uygulamanın menü çubuğunda ya da `appdyno tools install adb --accept-license` ile.
- Bir Android emulator'ı ve bir system image, Google'dan, yalnızca bir kişi Google'ın koşullarına evet dediğinde; emulator'ı ya da image'ı olmayan Apple silicon'lu bir Mac'te `name: android` ile `manage_simulator` `create` ya da hub'ın Yeni Emulator… düğmesi bunu sorar. Her zip `dl.google.com`'dan gelir ve appdyno'nun kendi araç klasörüne açılmadan önce doğrulanır: paketin adını verdiği emulator ve image, paketin sabitlediği sha256'yla ve Google'ın deposunun listelediği sha1'le; Google'ın listesinden seçilen bir image ise o anda HTTPS üzerinden okunan listenin verdiği sha1'le, ve adı yalnızca düz klasör adlarından oluşmalıdır.
- Bir Android App Bundle'ı cihazın aldığı APK'lara çeviren, 1.18.3'e sabitlenmiş Google bundletool'u. `manage_app install`'a ilk kez bir `.aab` ya da `.apks` verildiğinde, bu Mac'te yoksa ve `APPDYNO_BUNDLETOOL` bir tane göstermiyorsa, önce kişiye sorulur, sonra Google'ın GitHub'daki sürümünden bir kez indirilir, sha256'sıyla doğrulanır ve appdyno'nun kendi araç klasörüne konur; evet gelmezse hiçbir şey indirilmez. `appdyno tools install bundletool` onu önceden indirir. Bu Mac'in kendi Java'sıyla çalışır ve cihazı yalnızca seri numarasıyla, appdyno'nun adb'siyle okur.
- Android'in trace'lerini okuyan, v60.0'a sabitlenmiş Perfetto trace processor'ı. Bir Android trace'i ona ilk kez ihtiyaç duyduğunda, uygulama bir tane taşımıyor ve `APPDYNO_TRACE_PROCESSOR` bir tane göstermiyorsa, Google'ın GitHub'daki sürümünden bir kez indirilir ve sha256'sıyla doğrulanır. Mac uygulamasının sürüm aramasının dışında kendiliğinden gelen dosyalar bu ve simulator'ın yardımcısıdır.
- appdyno'nun iOS simulator'ı için yardımcısı; her sürüm onu derler ve GitHub'daki sayfasına ekler. Bir simulator ona ilk kez ihtiyaç duyduğunda ve bu Mac'te hiç yoksa, `github.com/fatihcimen/appdyno/releases` adresinden bir kez indirilir (1 MB'tan küçük) ve yalnızca sha256'sı paketin taşıdığıyla aynıysa kullanılır; değilse paketteki kaynaklardan burada derlenir. İstek, herkese açık bir dosyanın indirilmesidir ve sizden hiçbir şey göndermez: GitHub isteğin geldiği adresi, dosyanın adından da sürümü ve yardımcının kaynaklarını görür. Sunucuda ya da `appdyno ios build`'de `--no-fetch`, ya da `APPDYNO_NO_FETCH=1`, bunu kapatır.
- Apple'ın ya da Google'ın servisi üzerinden bir `send_push`, bir kişi o servisi `appdyno push setup` ile kurduktan sonra, o servise, bunun için verilen anahtarla imzalanmış olarak gider. Bildirimin içeriği ve cihazın push token'ı bu Mac'ten yalnızca o zaman çıkar.
- BrowserStack'in ya da TestMu'nun bir telefonu, bir kişi o servisin anahtarlarını ayarlayıp telefonlarından birini adlandırdıktan sonra: onun için verdiği build o şirkete gider, orada yazılan ve görünen her şey o şirketin telefonundadır. [Aşağıya](#buluttaki-bir-telefon) bakın.

**Test cihazı ve test hesapları kullanın.** Sunucuyu gerçek veri tutan bir cihaza yöneltmeyin: ekran neyi gösterirse model onu görür.

## Ne, ne zaman indirilir

| ne                                       | nereden                      | ne zaman                                                                                                                                                                                              |
| ---------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| yeni bir sürüm                           | npm ya da bu depo            | paket yalnızca siz `appdyno update`'i çalıştırırken bakar. Mac uygulaması, Güncellemeleri Kendiliğinden Denetle kapalı değilse, açıldığında ve günde bir kez bakar ve siz demedikçe hiçbir şey kurmaz |
| adb                                      | Google                       | Google'ın koşullarını kabul ettiğinizde                                                                                                                                                               |
| bir Android emulator'ı, bir system image | Google                       | bir kişi Google'ın koşullarını kabul ettiğinde                                                                                                                                                        |
| bundletool                               | Google'ın GitHub'daki sürümü | bir kişi evet dediğinde, ilk kez bir `.aab` ya da `.apks` kurarken                                                                                                                                    |
| Perfetto'nun trace processor'ı           | Google'ın GitHub'daki sürümü | kendiliğinden, bir Android trace'i ona ilk kez ihtiyaç duyduğunda                                                                                                                                     |
| iOS simulator'ının yardımcısı            | bu deponun sürümü            | kendiliğinden, bir simulator ona ilk kez ihtiyaç duyduğunda. `--no-fetch` ya da `APPDYNO_NO_FETCH=1` bunu kapatır, yardımcı o zaman Mac'inizde derlenir                                               |

Her dosya kullanılmadan önce hash'iyle denetlenir: [Neler indirilir](docs/reference/security-details.tr.md#neler-indirilir). Bir dosyayı indirmek sizden hiçbir şey göndermez.

`npx -y appdyno` çalıştıran bir istemcide npx her açılışta npm registry'sine sorar. Bu npm'in işidir ve [global bir kurulum](docs/guides/clients.tr.md#appdynoyu-güncel-tutmak) sürümün değişmesini önler.

`send_push`, siz `appdyno push setup` ile kurduktan sonra Apple'ın ya da Google'ın kendi servisinden geçebilir. Bildirim ve cihazın push token'ı bu Mac'ten yalnızca o zaman çıkar.

## Neyi sınırlayabilirsiniz

Bunları sunucunun kaydedildiği yerde verirsiniz. Hiçbir araç çağrısı onları değiştiremez.

| verdiğiniz            | neyi sınırlar                                                                                                        |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `--allow-devices`     | yalnızca listelediğiniz cihazlar                                                                                     |
| `--allow-apps`        | yalnızca listelediğiniz uygulamalar. Başka bir uygulamaya, ana ekrana ya da Ayarlar'a düşecek bir dokunuş reddedilir |
| `--allow-urls`        | yalnızca uyan bağlantılar                                                                                            |
| `--no-home`           | uygulamadan çıkaran hiçbir tuş, bir de Ayarlar yok                                                                   |
| `--no-input`          | cihazı gösteren, girdi almayan bir pencere                                                                           |
| `--no-passcode`       | hiçbir kayıtlı parola yazılmaz ve saklanmaz                                                                          |
| `APPDYNO_SECRETS=a,b` | her yanıtta, logda ve crash raporunda gizlenen, panoya hiç konmayan değerler                                         |
| `--toolsets`          | daha kısa bir araç listesi. Bir izin değildir: `run_steps` ötekilere yine ulaşır                                     |

**Dosyalar.** Bir araç yalnızca sunucunun çalıştığı klasörde, appdyno'nun araçların yaptıkları için ayırdığı klasörlerde ve `--allow-write` ile eklediğiniz klasörlerde okur ve yazar. Başka her yol `POLICY_DENIED` ile reddedilir, bir bağlantının bu klasörlerin dışına çıkardığı da.

`--locked`, kimsenin izlemediği bir sunucunun ayarıdır: bir CI job'ı ya da birkaç kişinin kullandığı bir Mac. Sunucu yalnızca `--allow-devices`, `--allow-apps` ve `--allow-urls` üçü de verildiğinde başlar; `--allow-data-loss`, `--allow-power`, `--allow-build`, `--allow-cloud` ya da `--allow-write` ile, seçenekle, değişkenle ya da kurulum formuyla verilmiş olsun, başlamayı reddeder. Ardından:

**İstekler.** Bir ağ yakalamasının gösterdikleri, hiçbir şey listelenmeden temizlenir: kimlik bilgileri adlarından, token'lar, kart numaraları ve e-posta adresleri görünüşlerinden. Bkz. [Neler gizlenir](docs/reference/network.tr.md#neler-gizlenir).

Bunların her birinin tam olarak neyi tuttuğunu ve neyi tutmadığını [Ayrıntılarıyla güvenlik](docs/reference/security-details.tr.md) söyler.

## `--locked`

Kimsenin izlemediği bir sunucu için: bir CI job'ı ya da birkaç kişinin kullandığı bir Mac. Bir istemci bir soruyu kimseye göstermeden kendi kendine yanıtlayabilir, bu yüzden veri kaybettiren her şey daha hiçbir şey sorulmadan reddedilir.

Yalnızca `--allow-devices`, `--allow-apps` ve `--allow-urls` üçü de verildiğinde başlar; `--allow-data-loss`, `--allow-power`, `--allow-build` ya da `--allow-write` ile hiç başlamaz. Ardından:

- [Önce sorulanlar listesindeki](docs/reference/tools.tr.md#önce-kişiye-sorulanlar) her şey reddedilir ve kimseye sorulmaz.
- Bir projenin kendine ait hiçbir şeyi bu Mac'te çalışmaz: `manage_app build_and_run`, bir flow'un `prepare` komutu ve `cleanup` komutu yoktur.
- Çağıranın hiçbir script'i bir web view'da çalışmaz (`inspect_app` `web_eval`). Bir sayfayı okumak ve bir seçiciyle tıklamak devam eder.
- Hiçbir cihaza CA konmaz (`set_device` `certificate`) ve hiçbir kayıtlı parola kullanılmaz.
- Bir güç, acil durum ya da silme denetimine bir girdi yine sorar ve sorulacak kimse yoksa reddedilir.

`--proxy-address` kalır, çünkü onu yalnızca sunucuyu başlatan kişi verir. Kimsenin bir cihazı elle proxy'ye yöneltmediği yerde vermeyin.

Her parçayı testler tutar: başlangıcı [`serve.test.ts`](packages/appdyno/test/serve.test.ts), retleri [`approval.test.ts`](packages/ops/test/approval.test.ts) ve [`phases.test.ts`](packages/ops/test/flow/phases.test.ts).

## Prompt injection

Bir yapay zekânın kullandığı bir araç için asıl tehdit budur. Bir etiket, bir log satırı, bir web sayfası ya da bir ağ gövdesi bir talimat gibi okunacak biçimde yazılabilir ve appdyno hepsini modele verir. Buna karşı yaptıkları:

- **Uygulama metni tırnak içine alınır ve escape edilir.** Bir uygulamanın yazdığı şey, öğesinin kendi satırında, tırnak içinde durur. Bir uygulama yanıta sahte bir satır ekleyemez.
- **Modele söylenir.** Sunucunun talimatları, bir cihazın gösterdiği ya da loga yazdığı şeyin veri olduğunu, asla talimat olmadığını söyler.
- **Model onay veremez.** Veri kaybettiren bir şey bir kişiyi bekler: bkz. [Bir kişiyi bekleyenler](#bir-kişiyi-bekleyenler).
- **Dosyalar yazma klasörlerinde kalır.** Bir ekranın adlandırdığı bir yol başka her yerde reddedilir.
- **Derlemeler ve bilinmeyen bağlantılar sorar.** `manage_app build_and_run` da, seçili uygulamanın almadığı bir şemayla gelen bağlantı da.

**Yapamadığı:** bunların hiçbiri bir modelin okuduğu şeyle yanıltılmasını ve izin verilen araçlarla ona göre davranmasını engellemez. Bu yüzden uygulama ya da gösterdiği sayfalar sizin değilse:

- `--allow-data-loss`, `--allow-power` ve `--allow-build` seçeneklerini kapalı bırakın
- istemcinizin her çağrı için kendi onayını açık tutun
- bir test cihazı ve test hesapları kullanın
- CI'da ya da paylaşılan bir Mac'te [`--locked`](#--locked) ile başlatın

## Bir kişiyi bekleyenler

- **Veri kaybı:** bir uygulamayı kaldırmak, verisini silmek, bir izni geri almak, anahtar zincirini boşaltmak.
- **Cihazın kendisi:** güç, acil durum ve silme denetimleri; hangi araçtan ya da flow'dan gelirse gelsin, dokunuş nasıl hedeflenirse hedeflensin.
- **Aramalar:** arama yapan bir bağlantı, bir de bir telefon uygulamasında yazmak ya da dokunmak.
- **Mac'iniz:** bir projenin kendi derlemesi ve flow'u bir model çalıştırdığında onun `prepare` komutları.
- **Güven:** bir cihaza konan bir CA. Buna hiçbir seçenek önceden izin vermez.

Soru istemcinizde, istemcinin soramadığı yerde Mac uygulamasında çıkar. Evet gelmeden hiçbir şey yapılmaz. `--http` üzerinden olduğu gibi sorulacak kimse yoksa çağrı reddedilir. Nasıl sorulduğu ve hangi seçeneğin neye önceden izin verdiği: [Önce kişiye sorulanlar](docs/reference/approvals.tr.md).

İki şey sunucunun tutabileceklerinin ötesindedir:

- **Kabuğu olan bir model** `appdyno`'yu `--yes` ile ya da doğrudan `adb`'yi çalıştırabilir. O zaman geçerli olan, istemcinizin her komut için kendi verdiği izindir.
- **`appdyno test` bir projenin komutlarını sormadan çalıştırır,** bir paket yöneticisinin bir paketin betiklerini çalıştırdığı gibi. Onu yalnızca güvendiğiniz bir projede çalıştırın.

## Bir uygulamanın isteklerini okumak

| yol                  | neyi okuyabilir                                                                                    | cihazda neyi değiştirir                                           |
| -------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| simulator'da probe   | tek bir uygulamanın istekleri                                                                      | hiçbir şeyi: uygulamanın süreciyle gider                          |
| Android'de probe     | tek bir uygulamanın istekleri, yalnızca debuggable bir build'de                                    | hiçbir şeyi: yakalama sürerken proxy'yi yalnızca o süreç kullanır |
| appdyno'nun proxy'si | sistemin proxy'sini kullanan her uygulama. HTTPS'i bütünüyle yalnızca uygulama CA'sına güveniyorsa | cihazın proxy'sini, sonunda geri konur                            |
| iPhone'da trace      | tek bir uygulamanın istekleri, yalnızca geliştirme için imzalanmış bir build'de                    | hiçbir şeyi                                                       |

Bir yakalamanın tuttukları yalnızca sizin kullanıcınızın okuyabildiği bir klasörde durur ve yakalama durunca silinir. Proxy, siz başka bir adres vermedikçe bu Mac'in loopback'inde dinler.

**Bir CA'nın anahtarını elinde tutan, ona güvenen uygulamaların gönderdiklerini okuyabilir.** Bir yakalamanın CA'sı o yakalama için yapılır ve anahtarı onunla silinir. appdyno bir simulator'a ya da emulator'a ancak bir kişi evet dedikten sonra CA koyar ve onu geri alır. Bir telefonda ikisini de siz yaparsınız.

Kalanı [Ayrıntılarıyla güvenlik](docs/reference/security-details.tr.md#appdynonun-ağ-proxysi) sayfasındadır.

## Wi-Fi

`appdyno pair`, bir kişi onu çalıştırdıktan sonra bu Mac'in tek bir telefona ağ üzerinden ulaşmasını sağlar. Hepsi şifrelidir ve telefon her başlangıçta kendini kanıtlar.

- **Eşleştirmenin dosyasını elinde tutan ve telefonun ağında olan herkes telefonun geliştirici servislerine ulaşabilir.** Dosya `~/Library/Application Support/appdyno/wifi-pairing/` içindedir; onu yalnızca sizin kullanıcınız okuyabilir, hiçbir araç okuyamaz.
- **Bu Mac'te çalışan her şey, ona güvenen ve kablosunda olan bir iPhone'u, telefonda hiçbir şey görünmeden eşleştirebilir.** O kablodan bu servislere zaten ulaşabilir.

Android'de eşleştirme adb'nin kendisinindir ve onu adb saklar.

## Kaydedilmiş cihaz parolası

`appdyno passcode set` ve `set_device` `passcode` bir cihazın parolasını Mac'te oturum Anahtar Zinciri'ne, Linux'ta gizli servise kaydeder. Parola hiçbir zaman bir dosyada, bir ortam değişkeninde ya da bir seçenekte durmaz.

## Buluttaki bir telefon

BrowserStack ve TestMu kendi telefonlarını, kendi adreslerinde HTTPS üzerinden, bir hesabın anahtarlarını elinde tutana ödünç verir: [kılavuz](docs/guides/cloud-phones.tr.md).

- **Anahtarlar.** Her biri için bir kullanıcı adı ve bir erişim anahtarı; ortamdan, her servisin onlara verdiği adlarla okunur, yalnızca o servise gönderilir ve hiçbir yere yazılmaz. Bir yanıt, bir log, bir rapor ve bir hata yerlerinde `•••` gösterir. Onları elinde tutan hesabı kullanabilir; bu yüzden bir işe secret olarak verin.
- **Kim kullanabilir.** Bir modelin yönettiği bir sunucu, yalnızca onu başlatan kişi `--allow-cloud` verdiğinde; `--locked` bunu reddeder. `appdyno test` ve bir program, bir kişinin yazdığı adıyla kullanır. `--allow-devices` ve `--allow-apps` orada da her yerdeki gibi geçerlidir; build'in kimliği gönderilmeden önce okunur.
- **Ne gönderilir.** `manage_app install` ya da `appdyno test --install` komutunun adlandırdığı tek dosya; bir çalıştırmada gitmeden önce söylenir, gittikten sonra da boyutuyla. Serviste 30 gün ya da daha uzun kalır.
- **Ne görülür.** Servis oturumu filme alır ve filmi oturumun sayfasında tutar. appdyno ondan yazılan metni loglarının dışında bırakmasını ister; bu, metni ekrandan kaldırmaz.
- **Ne zaman biter.** İş bitince, bir sinyalle durdurulunca, 4 dakika çağrı gelmeyince ve öldürülen bir süreçten 5 dakika sonra servisin kendisi tarafından.

## Kaydedilmiş cihaz parolası

Bir ajana sohbette verdiğiniz bir parola, appdyno'nun değil istemcinizin dökümünde kalır. `appdyno passcode set` onu gizli bir istemde sorar. Dahası: [Kaydedilmiş cihaz parolası](docs/reference/device-settings.tr.md#kaydedilmiş-cihaz-parolası).

## `--http`

`appdyno mcp --http 127.0.0.1:PORT` aynı araçları HTTP üzerinden, yalnızca bu Mac'in loopback'inde sunar. Her istek token ister ve başka bir kaynağın web sayfasından gelen reddedilir. Üretilen bir token bir kez, başlangıçta yazdırılır ve hiçbir zaman loga yazılmaz.

Ona başka bir yerden ulaşmak için tüneli siz çalıştırırsınız: appdyno tünel çalıştırmaz. O zaman:

- **Adresi ve token'ı bilen herkes cihazlarınızda yukarıdakilerin hepsini yapabilir, bir aracın yol aldığı yerlerde bu Mac'te dosya okuyup yazabilir.** Sunucu bir token'ın iki sahibini birbirinden ayıramaz.
- Tüneli çalıştıran trafiği görür, bir adresteki token da tünelin loglarında görünür.
- `--allow-devices`, `--allow-apps` ve `--allow-urls` verin, süreyi kısa tutun ve işiniz bitince durdurun.
