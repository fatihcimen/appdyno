# Pencere nasıl çalışır: görüntü, girdi ve içerideki hat

[English](mirror-internals.md)

Pencereyi değiştirecek olan için: cihazın görüntüsü ve sizin girdiniz nasıl taşınır, neler ölçüldü.

[Pencere ve hub](mirror.tr.md) ile [Mac uygulaması, ayrıntılarıyla](mirror-details.tr.md) sayfalarının dışarıda bıraktıkları burada: görüntünün ve girdinin nasıl ilerlediği, bir pencereyle üst süreci arasındaki iletişim protokolü ve her iddiayı desteklemek için hangi cihazda, hangi yükte neyin çalıştırıldığı. Yük, Mac'in 1 dakikalık yük ortalamasıdır. Burada adı geçen telefonlar bir Samsung Galaxy A52 (SM-A525F, Android 14), bir Xiaomi (25078RA3EY, Android 16) ve bir iPhone 13 Pro Max'tir (iOS 27.2).

## Görüntü nereden gelir

Emulator'ın karesi, tam kendi boyutundaki bir dosyada RGBA'dır, en üst satır önce (proto'nun yorumu aşağıdan yukarı der,
`screencap` ile karşılaştırılan bir kare öyle olmadığını söyler). Boyut verilmeden ya da daha büyük bir dosyaya istendiğinde her kareye yanıt verir ve
hiçbir şey yazmaz. Dönen bir misafir sistem aynı biçimdeki bir karede yana yatık çizer; bu yüzden görüntü, yeni bir oturum açılmadan
görüntüleyicide dik çevrilir. Bir simulator de yüzeyinde aynısını yapar, geri çağrı olmadan: okuma yardımcısı öndeki uygulamanın nasıl çizildiğini saniyede dört kez söyler; böylece dönmeyen bir uygulama döndürülmüş bir cihazda dik kalır ve bir dokunuş inerken geri döndürülür. `manage_simulator` ile başlatılan bir emulator, `APPDYNO_EMULATOR_ARGS` yanında `-grpc <free port> -grpc-use-token` alır (bunlar
`-grpc` içermiyorsa). Port, adb'ninki adb'ye ait olduğu gibi, emulator'a aittir. Görüntünün dosyası `0600` izniyle durum
klasöründedir ve oturumla birlikte gider.

Her görüntü pencerenin görüntü katmanına, kaynağının onu verdiği iş parçacığında gider, bir videonunki gibi; böylece işi olan bir ana iş parçacığı karelerinden hiçbirini bekletmez: bir telefonunki, bir Android telefonunki de bir iPhone'unki de, decoder'ının iş parçacığından, bir simulator'ın ya da bir emulator'ın surface'i de kaynağının kendi kuyruğundan, olduğu gibi, kopyalanmadan sarılarak. Yalnızca yeni bir boyutun ya da dönüşün görüntüsü ana iş parçacığında, yerleşiminin arkasında bekler ve kendinden sonra gelip katmana önce giden bir görüntünün üstüne hiç geçmez: bir dönüşten sonra duran bir ekran en son görüntüsünde durur. Bir dönüş söylendiği anda yerleşir, çünkü bir iPhone'unki kendi yoklamasıyla okunur ve durgun bir ekran ondan sonra hiç görüntü göndermeyebilir. Yeni bir boyut ilk görüntüsüyle yerleşir ve o gelene kadar pencere olduğu gibi, son görüntüsünde durur: bir Android telefonun yayını yeni bir boyutu, kodlayıcısında onun bir karesi olmadan önce söyler ve `set_device` ile döndürülen bir Xiaomi'de pencere her dönüşün 156 ile 359 ms'sinde yeni şekilde, eski görüntü kenarlarında boşlukla, durmuştu ve her yöne üçer dönüş boyunca her 80 ms'de alınan 120 pencere resminin 16 ile 19'u onu böyle gösterdi. İlk görüntüsüyle yerleşince 120'nin hiçbiri göstermedi ve dönüşün ilk karesi, probe'un saydığıyla, yerleşmesinden 5,5 ile 8,1 ms sonra geldi; 2026-11-23'te, yük 3'te. Bir simulator verdiği surface'e yeniden çizer ve her sunuş katmana o surface'i yeniden verir. Penceresinin bir resmi her 150 ms'de bir yazılırken kaydırılan, bu yüzden ana iş parçacığı 8 s'de 53 ya da 54 kez 50 ms'yi aşan bir Xiaomi'de gelen her kare katmanına gitti, probe'un saydığıyla saniyede 38 ile 43; ana iş parçacığından geçerken saniyede 21 ile 24 kare gidiyordu ve geri kalanların her biri bir tıktan önce bir sonrakiyle değişiyordu, 2 ile 6 yükte her biri altı çalıştırma. Kendi testi, ana iş parçacığı tutulurken bir yayının görüntüsünü ve bir emulator'ın surface'ini pencerenin kendi resminde okur ve o sırada katmanın bir simulator'ın sunuşunu, simulator'ın kendi kaynağından, aldığını görür.

## Durumlar ve her birini neyin test ettiği

Bir pencerenin neyi beklediği tek bir tablodadır, `packages/core/src/mirror/need.ts` içindeki `NEEDS`; bunu pencerenin uyarı bandı, `show_mirror status` ve bir ret kullanır.

| ne olur                             | neyle test edildi                                                |
| ----------------------------------- | ---------------------------------------------------------------- |
| yayın sırasında cihaz gider         | yayını altında öldürülen bir emulator; kablo için elle denendi   |
| simulator kapatılır                 | penceresi altında kapatılan bir simulator                        |
| ekran kapalı                        | emulator'lar ve Xiaomi                                           |
| kodlayıcı başarısız olur            | ajan birim testi; emulator'larda ve Xiaomi'de `failFirst`        |
| çözücü başarısız olur               | görüntüleyici öz testi; oturum birim testi                       |
| görüntüleyici ölür                  | her türde SIGKILL; oturum birim testi                            |
| üst süreç ölür                      | `appdyno mirror` için SIGKILL, ardından `dumpsys`                |
| ajan durur                          | emulator'larda ve Xiaomi'de `shutdown`                           |
| Mac uyur, uyanır                    | oturum birim testi; elle denendi                                 |
| pencere örtülür                     | görüntüleyici öz testi                                           |
| döndürme, katlama                   | emulator'lar; bir simulator'ınki bir suite ile, dokunuşlar dahil |
| bir cihazda ikinci pencere          | üst süreç birim testi; Xiaomi'de iki çalıştırma                  |
| birkaç cihaz                        | üst süreç birim testi; biri öldürülen üç cihaz                   |
| derleyici yok, pencere sunucusu yok | oturum birim testi                                               |

## Bir iPhone

Bir telefonun servisleriyle konuşan her şey `packages/driver-apple/src/phone-stream/` içindedir ve tek bir giriş yolu vardır: o
klasör silinse de geri kalanı derlenir ve testlerini geçer, bir iPhone runner'ını korur ve yansıtması
`no-phone-stream` olarak reddedilir. Başka hiçbir şeyin onun içine uzanmadığını bir test doğrular.

Kendi tünelini kurar: `usbmuxd`, bu Mac'in eşleştirme kaydıyla lockdown, `CoreDeviceProxy`, ardından IPv6, TCP ve UDP, bu
sürecin bir thread'inde. Apple'ın kendi tünelinin keşif portuna asla bağlanmaz; o port tek bir istemci kabul eder ve
`remoted`'u ondan düşürürdü; bunu da bir test doğrular. Eşleştirme kaydı okunur ve hiç yazılmaz; lockdown'ın TLS'i
telefondan yalnızca kaydın onun için tuttuğu sertifikayı kabul eder; kabloyla eşleştirme hiç istenmez ve her ret, bir
kişinin yapması gerekeni söyleyerek durur. Bunların hiçbiri için bu Mac'te soket açılmaz; böylece
appdyno yine hiçbir dinleyici açmaz.

`--wifi` ile aynı tünel ağda TCP ve TLS üzerinden çalışır. Oraya ulaştıran `wifi.ts`'dir: burada soket açan tek dosya odur,
o da yalnızca bir telefona açar: `dns-sd` telefonun duyurduğunu bulur ve telefon, tünel için bir anahtar oluşturulmadan önce,
eşleştirmede verdiği anahtarla kendini kanıtlar. Bir telefonun duyurduğu ad değişir ve yanında bir etiket durur: o adın,
telefonun eşleştirmede verdiği ve bu Mac'in eşleştirmeyle birlikte tuttuğu bir anahtar altındaki SipHash'i. Böylece telefon
etiketinden seçilir ve ağdaki başka hiçbir şeyle konuşulmaz. O anahtar tutulmadan önce yapılmış bir eşleştirmenin etiketi
yoktur; orada olanları, önce telefonun kendi adı, biri kendini kanıtlayana kadar dener. Hiçbir şey dinlemez.

O eşleştirme `appdyno pair`'in işidir: `~/Library/Application Support/appdyno/wifi-pairing/` içinde kendine ait bir
kimlik, `0600`; bir temizleyicinin boşalttığı önbelleklerden ayrı ya da `APPDYNO_STATE_DIR` durumu nereye taşırsa orada
tutulur ve eski bir appdyno'nun durum klasöründe bıraktığı biri, ilk okunduğunda oraya taşınır. Bir kez yapılır,
kabloda: ağda bir telefon `allowsPairSetup: false` der ve hiçbir udid söylemez. Kabloda
`com.apple.dt.remotepairingdeviced.lockdown`'a gider: eşleştirme kaydının TLS ile açtığı, ağın konuştuğunu konuşan ve
PIN'siz, kişisiz bir eşleştirmeye izin veren bir lockdown servisi; çünkü o oturum zaten bir kişinin kabloya verdiği
güveni taşır. Bu servisi sunmayan bir telefon kablonun tüneli içinde eşleştirilir ve orada bir kişiye sorar. İkisi de
keşif portunun yakınına gelmez. Eşleştirme kaydı ikisini de, her tüneli açtığı gibi açar ve ağ üzerinden bir pencerede
hiçbir rol oynamaz; bunu da bir test doğrular.

Yayın önce uzak masaüstü profilini ister, yapılandırmaya göre 20 ile 60 Mbit/s, 4:4:4 olarak; bir telefon onu reddederse ya da
`--quality standard` isterse daha düşük olanı, 4:2:0 olarak alır. Görüntüler görüntüleyiciye `0600` izinli adlandırılmış bir pipe ile gider; pipe,
iki uç da onu tuttuğu anda diskten kaldırılır. Paketlerdeki bir boşluk, bir anahtar görüntü gelene kadar görüntüyü tutar: donma olur, asla
bozuk görüntü olmaz. En çok üç görüntü bekler; ötesinde biri atılır ve bu da görüntüyü bir anahtar görüntüye kadar tutar.
`show_mirror stats`, yayın başladığından beri `lostPackets`, `latePackets`, `heldPictures` ve `droppedPictures` değerlerini verir.
Sayıları en çok 10 s eskidir: bir pencere dosyasını durum değiştiğinde hemen, yalnızca sayılar için 10 s'de bir yazar.

Bir yayının teklifi, telefondan, varsayılan bir saatlik süre yerine, bizden 30 s boyunca rapor gelmezse yayını bitirmesini ister: doğrudan
öldürülen bir süreç telefonun yayınını 28 ile 30 s arasında açık bıraktı, tek çalıştırmada, göstergesini de onunla birlikte. Başlattığımız yayınlar hatırlanır,
böylece bir başlatma geride kalmış olanı durdurur; başka bir istemcininki `taken-over` olarak okunur ve asla durdurulmaz.

Yan düğmesiyle karartılan bir telefon yayınını saniyede bir görüntüyle sürdürür ve yansıtma, telefon böyle kaldıkça `waiting asleep`
der: yeni bir yayın ekranı yakar ve bir kişinin yaptığını geri alırdı. Görüntülerle birlikte geri gelir. Karanlık bir
telefonda `home`'a bir basış kilit ekranını yakar, ikincisi parolası olmayan bir telefonu açar. Ona basan tek şey pencereye bir tıklama ya da penceredeki Yeniden Dene'dir, yalnızca karanlık bir telefonda. Karanlık bir ekrandan sonra girdi yeniden açılır, çünkü ondan önceki bir bağlantıyla gönderilen bir parmak hiçbir yere gitmez; bir telefona gönderilen
bir kaydırma kilit ekranını açmaz.

Dönen bir telefon, uygulama yan yatmış halde aynı biçimde bir görüntü göndermeyi sürdürür. SpringBoard öndeki uygulamanın nasıl çizildiğini saniyede dört kez, kendine ait bir lockdown servisi üzerinden söyler; böylece pencere görüntüyü dik çevirir ve bir dokunuş inerken geri döndürülür.

## Pencerenin görünüşü

Cihaz, sistemin araç çubuğunun altında, hub'ın paletinden boyanmış bir zeminde durur. Sistemin camının kendine ait bir rengi yoktur, bu yüzden bir pencere arkasında duran kadar zengindir; renk görüntünün üstünde değil, çevresinde yaşar.

Pencere çoğu zaman bir kişinin yazdığı pencerenin arkasındadır, bu yüzden söyledikleri orada da gücünü koruyacak biçimde yapılmıştır. AppKit, anahtar (key) olmayan bir pencerenin çubuğundaki sistem renklerini ve her görüntüyü soldurur: kendi başlığını 2:1'e kadar. Bu yüzden çubuktaki ad bize ait bir etikettir, renkler düz renklere çözülür ve simgeleri bize ait bir görünüm çizer. Gerçek pencerenin pikselleri koyu ve açık olarak, bir simulator'da, hub'ın her yerinde, kullanımdaymış gibi ve diğerlerinin arkasındaymış gibi çizilmiş halleriyle okundu: her iki biçimde 854 sözcük ve simgeden her sözcük 4,5:1 ya da üstünde, her simge 3:1'de; Reduce Transparency, Increase Contrast ve Differentiate Without Color açıkken de, Liquid Glass ayarının iki ucunda da öyle. Arkada tutulan bir pencere anahtar yapılamaz; bu yüzden kullanımdaki hal, pencere o halde çizdirilerek elde edildi ve gerçek bir anahtar pencere okunmadı.

Sözleri, Mac'in diline göre Türkçe ya da İngilizcedir ve tek bir tablodan, `mac/Viewer/WordsTable.m` dosyasından gelir. Uygulamanın ve penceresinin `Info.plist` dosyaları iki dili de adlandırır (`scripts/info-plist.mjs`); macOS oradaki kendi sözlerini bu sayede aynı dilde yazar. Ekranda penceresi olmayan bir süreç (`--headless`) İngilizce kalır, çünkü söylediğini bir ajan okur. Anahtar İngilizcedir, bu yüzden üst sürecin bir komut satırı için gönderdiğinin ikinci bir ada ihtiyacı yoktur: bir etiket pencerenin kendi sözlerini tabloda arar; tablonun içermediği, örneğin bir aracın kendi hatası, İngilizce kalır. Bir uygulamanın ya da cihazın adlandırdığı, örneğin bir öğenin etiketi, bir uygulamanın ya da cihazın adı, bir adres, bir log satırı ya da bir ajanın ona yaptığı, tabloda asla aranmaz, çünkü oradaki `Settings` ya da `Small` bir addır: geldiği gibi durur, pencerenin bir cümlesinin içinde de; cümle onun çevresinde söylenir.

Çerçeve, modele göre küçük bir tablodan kodla çizilir: köşeleri, adası ya da çentiği, düğmeleri. Hiçbir parçası hazır bir görsel değildir ve her boyut için bir kez çizilir; bu yüzden durgun bir pencerede çerçevenin hiçbir maliyeti yoktur. Bir simulator'ın görüntüsü kendi adasını taşır, bu yüzden çerçeve adayı yalnızca görüntüde ada olmayan yerde ekler. Görünüm › **Cihaz Çerçevesini Göster** ya da Ayarlar › Pencere onu kaldırır ve ayar kalıcıdır. Zemin, paletten karıştırılmış ve katman tarafından gerilmiş küçük bir görüntüdür, bulanıklaştırma geçişi yoktur ve renkleri gösterilen yerle birlikte döner. Bir cihazın renkleri zemine yalnızca ton olarak ulaşır; iki cihaz yan yana durduğunda her biri kendi tarafında; en çok 2 s'de bir ve bir ekran durunca bir kez daha okunur. macOS 26'nın altında kenar çubuğu ve Denetçi sistemin eski malzemesidir ve zemin onların arkasından görünmez. Reduce Transparency düz bir zemin ve dolu kartlar, Increase Contrast daha güçlü çizgiler ve sözler, Differentiate Without Color da her durum için bir biçim verir.

Yalnızca bir durumu değiştiren şey hareket eder ve 300 ms içinde durulur: bir yerin zemini geçiş yapar, bir adım tek bir halkayla geçer, bir çalıştırma işaretiyle yerine oturur, bir sonuç listesine gelir ve kapsül bir durum için geçiş yapar. Bir kişinin tekrarladığı şey, bir satır, bir sekme ya da bir düğme, hemen olur ve bir okuma solmadan değişir. İki şey açıkladıkları için daha uzun sürer: yapılacak adımdaki halkalar ve onun resmindeki vuruşlar, her biri üç kez, sonra dururlar. Dönen bir gösterge yalnızca bir çalıştırma sürerken döner. Durgun bir pencerede hiçbir şey hareket etmez ve Reduce Motion açıkken hareket bir kesmeye dönüşür.

Hareket değişen şey içindir: kenar çubuğunda gelen ya da giden bir cihaz, 200 ms; hemen beliren bir çerçeveye solarak gelen ilk kare, 200 ms; halka, 240 ms; bir nokta, 300 ms; bir ölçüm çubuğunun bir adımı, 150 ms; bir gerileme için küçük bir yay. Durgunken hiçbir şey hareket etmez ve Reduce Motion açıkken her biri düz bir kesmedir. VoiceOver gelen ya da giden bir cihazı ve bulunan bir gerilemeyi duyurur.

## Paneller, çalıştırıldığı haliyle

**Loglar, Crash'ler, Ağ ve Erişilebilirlik.** iOS 27.2 yüklü bir iPhone 17 Pro simulator'ında ve API 34 bir emulator'da, arkada tutulan hub'dan, 4 ile 10 arası yüklerde, her görünüm ve dilde çalıştırıldı: fixture'ın logu geldi, crash'i raporları arasında durdu, yaptığı bir istek simulator'da token'ı gizlenmiş olarak, emulator'da bayt olarak durdu, erişilebilirlik ekranının sorunları da türlerine göre durdu, biri görüntüde işaretlendi.

**Bir ajanla paylaşılan ağ kuralları.** iOS 26.5 yüklü bir iPhone 17 simulator'ında, arkada tutulan hub'dan, 35 ile 125 arası yüklerde, `device-tests/netpane-shared.test.ts` ile çalıştırıldı: panel bir kuralı alanlarıyla değiştirirken, kendi sürecinde çalışan bir MCP sunucusu olan bir ajan aynı anda başka bir kural ekledi, sonra onu kimliğiyle çıkardı. 50 turluk üç çalıştırmada ikisinin de hiçbir değişikliği kaybolmadı. 1.3.0'ın paneli aynı biçimde çalıştırıldığında, 50 turun 1'inde ajanın kuralını kaybetti.

**Panelin listelediğinin ötesinde bir yakalamanın tamamı.** Aynı biçimde, iOS 26.5 yüklü bir iPhone 17 simulator'ında, 110 ile 160 arası yüklerde çalıştırıldı: fixture, bu Mac'te ondan birini reddeden bir sunucuya 250 istek yaptı. Panele, listelediği son 200 isteğin yanında tamamının sayısı söylendi: 250 ve 25 başarısız; filtresine yazılan `#12`, 12 numaralı isteği işlem üzerinden buldu, Başarısız da 25'ini buldu; ajanın kuralı, istemcisinin kendine verdiği adla anıldı ve ajanın durdurması önce kuralın onunla bittiğini söyledi. Plandaki gibi 1.000 istek çalıştırılmadı: 200'ün ötesinde işlemin okumaları aynıdır.

**Bağlantılar.** Arkada tutulan bir pencereden, iOS 27.2'li bir iPhone 17 Pro simulator'ında ve bir API 34 emulator'ında, 7 ile 57 arası yüklerde çalıştırıldı: `appdyno-fixture://open/form` fixture'ı formunda açtı ve `javascript:alert(1)` reddedildi, hiçbir şey açılmadı. Aynısı iOS 27.2'li bir iPhone 13 Pro Max'te (fixture uygulama alanında adıyla verildi) ve USB üzerinden Android 14'lü bir Samsung Galaxy A52'de, 6 ile 11 arası yüklerde.

**Bildirim.** Arkada tutulan bir pencereden, iOS 27.2'li bir iPhone 17 Pro simulator'ında 5 ile 12 arası yüklerde, uydurma APNs kimlik bilgileriyle ve push Apple'ın yerine teste gönderilerek çalıştırıldı: alan bu bilgilerle göründü, onlarsız yok oldu ve zengin bir push yazılan token ile gitti. Arkada tutulan bir pencereden 40 ile 52 arası yüklerde çalıştırıldı: iOS 27.2'li, yeni silinmiş bir iPhone 17 Pro simulator'ında başlığı ve bir veri anahtarı olan bir uyarı, bir kişi pencerede uygulamanın bildirimlerine izin verdikten sonra fixture'ın koduna ulaştı; bir API 34 emulator'ında ve Samsung'da dokunulan bir push, fixture'ı iki veri anahtarı extras olarak verilmiş halde açtı ve fixture bunları gösterdi. iPhone'da panel her türü iPhone'un kendi nedeniyle listeledi ve bu yüzden gönderilecek hiçbirini sunmadı.

**Cihaz.** Arkada tutulan bir pencereden, bir API 34 emulator'ında 5 ile 10 arası yüklerde çalıştırıldı: panelin ayarladığı karanlık mod ve 1.3 metin boyutu emulator'da öyle okundu; bir konum, bir arama ve bitişi ve bir kısa mesaj ona ulaştı; koyu ve açık görünümde, İngilizce ve Türkçe, hub penceresi kapandıktan 2,4 ile 2,9 s sonra bitti ve ikisi de önceki gibi okundu. iOS 27.2'li bir iPhone 17 Pro simulator'ında 7 ile 33 arası yüklerde aynı ikisi ayarlandı ve öyle okundu; telsizler, ağın hızı, pil, ısıl durum, katlama, animasyonlar, bir arama ve bir kısa mesaj simulator'ın kendi nedenleriyle devre dışı durdu; bir konum ayarlanıp temizlendi ve hub penceresi kapandıktan 0,5 ile 1 s sonra bitti, ikisi de önceki gibi okundu.

## Bir tıklama, ölçülmüş

Bir tıklamadan değiştirdiği ilk görüntüye kadar, her iki durumda 15 tıklama, her biri durgun bir ekrandan, arkada tutulan bir pencere üzerinden. Simulator'da tıklama bir listenin ilk Add'ine, Android'de ise bench'inki gibi fixture'ın frames düğmesine yapılır; bu düğme her kareyi 2 s boyunca çizer. Kaydı olmayan bir pencere Android'de UI otomasyonu tutmaz ve bunlar onsuz başlar. Bir iPhone'da tıklamanın yerine listede bir fiske kullanılır, çünkü küçük bir değişiklik yayınının sürekli gönderdikleri içinde kaybolur.

| cihaz                | kayıt yok, p50, ms | kayıt, p50, ms | Mac'in yükü |
| -------------------- | ------------------ | -------------- | ----------- |
| simulator, iOS 27.2  | 102,3              | 109,8          | 4           |
| emulator, Android 14 | 33,2               | 35,1           | 3           |
| Xiaomi, Android 16   | 68,2               | 67,1           | 3           |
| iPhone 13 Pro Max    | 110,7              | 109,0          | 10          |

## Hub, ölçülmüş

Bir simulator'la bir Android emulator'ı arasında başka birini seçmek, yaklaşık 250 yükte 0,4 ile 0,8 s sürdü. Hub'ın altında öldürülen bir görüntüleyici, bir Android emulator'ında ve bir simulator'da, sahip olduğu cihazla 0,6 s'de geri geldi.

Bir istemcinin adı üst süreç tarafından `packages/cli/src/clients.ts`'ten gelir, asla görüntüleyiciden değil.

Telefon Bağla'nın adımları her sürücünün kendisinindir (sağlayıcısındaki `guide`); gerçekleri `doctor` ve `NEEDS` tutar, diyagramı da görüntüleyicide çizilir. Hub'ın Testler sayfasının çalıştırdığı komutlar tek bir tablodan gelir: `packages/appdyno/src/hub-run.ts` içindeki `HUB_RUNS`.

## İki cihaz, ölçülmüş

Gerçek bir tıklamanın bırakılmasından penceredeki ilk değişen görüntüye kadar; yan yana bir Samsung SM-A525F ve bir Xiaomi 25078RA3EY'de, 720x1600'de, yük 5, her iki durumda 15 tıklama, her biri yerine ulaşarak. Bu, bench'in değil bir kişinin kendi ölçümüdür; bench bir kare gelince durur:

| Tıklanan | Yalnızca burada, iki yayın açık, p50, ms | İkisine de, tıklanan cihazda, p50, ms | İkisine de, diğerinde, p50, ms |
| -------- | ---------------------------------------- | ------------------------------------- | ------------------------------ |
| Xiaomi   | 97                                       | 243                                   | 265                            |
| Samsung  | 113                                      | 368, 180 ile 623 arası                | 363                            |

Yalnızca burada, her telefonun tek başına okuduğudur; bu yüzden ikinci bir yayın ölçülebilir bir bedel getirmez ve İkisine de'nin eklediği o beklemedir. Okumalar ondan ayrı olarak zamanlanmadı.

## Pencerenin kendi hızı

Test build'inin ölçeriyle ([Bir yansıtmayı ölçmek](#bir-yansıtmayı-ölçmek)), M1 Pro'da, 120 Hz ekranıyla, arkada tutulan bir pencerede, yük 4: iOS 27.2'li bir iPhone 17 Pro simulator'ında kaydırılan Ayarlar pencereye saniyede 100 kare geldi ve saniyede 72'si cama ulaştı, çünkü simulator bazılarını tek bir tıkın içinde ikişer sunar. Bir kare ana iş parçacığını 0,1 ms, bir tıkı 7,5 ms bekledi, p95; bir tıklama 66 ms'de camdaydı, p50, ve ana iş parçacığının hiçbir geçişi 50 ms'ye ulaşmadı. 30 dakika tutulduğunda pencerenin belleği 123 MB'tan 119'a indi ve tanımlayıcıları 45'te kaldı. 1080x2400'de bir API 34 emulator'ında, yük 8, fixture'ın frames ekranı guest'in saniyedeki 60 karesiyle geldi ve 59'u cama ulaştı, hiçbirinin yerini bir sonraki almadı; bir kare ana iş parçacığını 0,4 ms, bir tıkı 7,9 ms bekledi, p95; bir tıklama 49 ms'de camdaydı, p50.

Bir kişinin hub'a yaptığı, görüntüleyicinin self test'iyle, eylemden pencerenin çizilip commit edilmesine kadar ölçülmüş, 4 ile 10 arası yüklerde:

| eylem                                  | önce, ms    | şimdi, ms   |
| -------------------------------------- | ----------- | ----------- |
| Inspector'ın açılması                  | 247 ile 339 | 53 ile 63   |
| Araçlar, ilk kez, Testler'den önce     | 158 ile 192 | 101 ile 115 |
| Yardım, ilk kez                        | 91 ile 107  | 65 ile 76   |
| Inspector'ın bir paneli, ilk kez       | 5 ile 12    | 9 ile 136   |
| otuz cihaz, kaydırmanın bir adımı, p95 | 6,6 ile 8,1 | 6,7 ile 8,6 |

Inspector ilk açılışında on panelinin hepsini yerleştiriyordu; şimdi her birini ilk gösterildiğinde yerleştirir. Henüz genişliği verilmemiş bir sayfa bir constraint'i bozuyordu ve AppKit'in her bozulmanın kaydı ana iş parçacığını tutuyordu: hub'ın ve bir Inspector'ın bir turunda 344, şimdi 29.

Hub'ın açılışı ana iş parçacığının tek bir geçişiydi, -O2'de 172 ile 182 ms: pencere, oda, listesiyle kenar çubuğu, çubuk ve her sayfa; pencere içeriğini alırken bir kez, boyutunu alırken bir kez daha yerleştiriliyordu. Şimdi bir seferde bir geçiş gelir, 1 ile 4 yükünde hiçbiri 62 ms'yi aşmaz ve pencere ilk karesi tamamlanana kadar ekran dışında kalır: önce yalnızca pencere, çoğu sürecin ilk penceresinin bedeli; sonra oda, listesiyle kenar çubuğu ve çubuk, pencerenin dışında, pencerenin boyutunda yapılır, böylece bir kez yerleştirilir; sonra pencereye girerler ve pencere gelir, o geçiş biterken yerleştirilip çizilir, çünkü onlardan sonra kendi geçişinde getirilen pencere daha az sürmedi; sonra her sayfa kendi geçişinde, çünkü kişi ona gitmeden hiçbiri görünmez. Bu arada hub'a ulaşan, açılışı bekler ve o zaman, geldiği sırayla yapılır: ebeveynin satırları, hub için bir menü öğesi, ⌘ ve numarasıyla ya da uygulamanın başka bir penceresince istenen bir cihaz, Dock simgesine bir tıklama ve bir güncelleme bakışı. Ebeveynin ilk listesi kendi geçişinde gelir. Başlatmadan çizilmiş pencereye, arkada tutulan, dağıtılan haliyle görüntüleyici önce 247 ile 265 ms, şimdi 180 ile 218 ms sürdü.

Hub'ın bir cihaz odasını ilk açışı ve Inspector'ının her panelinin ilk gösterilişi, gerçek bir hub'da ölçerle, ana iş parçacığının bir geçişi bir geçişi, üst sürecin yanıtları da dahil, 3 ile 12 arası yüklerde:

| eylem                                                  | önce, ms       | şimdi, ms           |
| ------------------------------------------------------ | -------------- | ------------------- |
| ilk cihazın odası, en uzun geçişi, simulator           | 177, sonra 124 | 37 ile 44           |
| aynısı, API 34 emulator                                | 202, sonra 70  | 43                  |
| Cihaz paneli, ilk kez, simulator                       | 166            | 26 ile 39           |
| aynısı, API 36 emulator                                | ölçülmedi      | 27 ile 74           |
| Ağ paneli, ilk kez, simulator                          | 122            | 53, sonra 75 ile 91 |
| Ağ paneli, ilk kez, API 34 emulator                    | 17'nin altında | 37                  |
| kenar çubuğunda otuz cihazdan biri değişti (self test) | 41 ile 45      | 3 ile 6             |

Bu tablonun gerçek hub satırları, bir çalıştırmanın uygulamaya bir olay verdiği yerde başlayan geçişi görmeyen bir ölçerle ölçüldü; şimdi okuduğu gibi, aşağıya bakın.

Bir oda açılırken on panelin hepsini ve cihazın yanındaki sayıları birden yapıyor, simulator'ını da CoreSimulator'a ana iş parçacığında soruyordu. Artık her panel ilk gösterildiğinde ya da ona ilk kez bir şey söylendiğinde yapılır, ilki odasından bir geçiş sonra; sayılar ilk göründüklerinde yapılır ve CoreSimulator'a kendi kuyruğunda sorulur. Kendini çizen bir düğme, sistem onu önce boyutlandırmadan yapılır; bu macOS 26'da SwiftUI'ın bir yerleşimidir ve düğme başına yaklaşık yarım milisaniye sürer. Aynı otuz cihaz yeniden söylenen bir kenar çubuğu otuzunu da yeniden çiziyordu; artık yeri değişen satırı taşır ve yalnızca farklı olanı yeniden çizer. Ağ panelinin ilk gösterilişinin hâlâ tuttuğu AppKit'indir: açılır menülerinin ve onay kutularının her biri kendini SwiftUI'ın o yerleşimiyle boyutlandırır.

Yerini Testler'in aldığı Araçlar sayfası, Ağ paneli ve Cihaz paneli ilk kezlerinde, her biri kendi geçişinden sonra bıraktığı geçişlerle, self test'le, 2 ile 11 yükünde: Araçlar 143 ile 166 ms'den 42 ile 46'ya, Ağ paneli 116 ile 142'den 23 ile 26'ya ve Cihaz paneli 101 ile 122'den 39 ile 48'e. Bir satırın neyi eksik olduğunu söyleyen çipi, pencere genişliğini her sorduğunda kendine ait bir alt ağacı yerleştiriyordu; şimdi parçalarını toplar. Araçlar başlığını ve neyin üzerinde çalıştığını, Cihaz paneli de yalnızca başlığını, onları gösteren geçişte gösterir; ardından Araçlar her geçişte bir bölüm, bu sırada belirerek, Cihaz paneli de bir başlığı altındaki satırla, sonra her geçişte bir satır gösterir, Hazır Ayarlar da öyle; her bölüm ve her satır geldiğinde yapılır ve her adım çalışma döngüsü uykuya geçerken istenir, böylece iki adım tek geçişte çalışmaz: hemen vadesi gelen bir zamanlayıcı yüklü bir Mac'te bunlardan 22'sini 524 ms'lik tek bir geçişte çalıştırdı ve bir satırın anahtarı ya da açılır menüsü gerçek bir hub'da ana iş parçacığının 5 ile 14 ms'sini SwiftUI'a harcatır. Satırlar gelirken başka bir cihaz seçilirse geri kalanları cihaz yeniden seçilene kadar bekler, Inspector'ının henüz yerleştirmediği bir panel de: bir sonraki cihazın seçiminin geçişlerinde çalışıyorlardı ve self test'te başka bir cihazın panellerinden sonraki bir seçim artık 30 ms'yi aşan bir geçiş tutmaz. Genel her platformun kendi satırlarıyla büyüdü ve bütünüyle gösterilince panelin ilk gösterimini 50 ms'nin ötesinde tuttu; ardından gelen satırlarla, Hazır Ayarlar, Sensörler ve Yanıtla aralarında, panelle birlikte yapılan satırlar onu yeniden orada tuttu. Uygulamalar paneli süzgecini ve listesini onu gösteren geçişte gösterir, ardından uygulamanın düğmelerini, Son Derlemeler'le Kur…'u ve yanıtla Temiz kurulum'u her geçişte bir parça: hepsi ilk geçişte, açılır listesinin ve onay kutusunun ilk yerleşimleri SwiftUI'ınken, gerçek bir hub'da onu ana iş parçacığının 46 ile 51 ms'sinde tutuyordu, şimdi 31 ile 32'de. Ağ paneli kurallarını ilk gösterildiklerinde yapar ve bir açılır menüsü ya da kutusu ilk gösterildiğinde panelde yerini alır: gizliyken de her biri panelle birlikte yerleştiriliyordu, SwiftUI'ın bir yerleşimiyle. Cihaz panelinin her anahtarı ve genişliği belli her açılır menüsü boyutunu sisteme bir kez sorar. Gerçek bir hub her eylemi çalıştırmanın uyanışından ya da uygulamaya bir olay verdiği yerdeki bitişinden ölçer; böylece orada başlayan bir geçiş görülür ve sonraki eylemi geçen bir geçiş ona verilir. API 36 emulator'da 8 ile 16 yükünde Ağ panelini önce 90 ile 136 ms, şimdi 26 ile 37; Cihaz panelini 122 ile 139 ve 70 ile 82; Araçlar'ı 133 ile 238 ve 100 ile 118 okudu.

`device-tests/mac-speed.test.ts` bunları bir sürümün taramasında, yapıldığı Mac'te, `APPDYNO_SPEED_BUDGETS` ayarlıyken değerlendirir: hub 1 s'de açılır, ebeveynin ilk listesi birinde olmak üzere hiçbir geçişi 75 ms'yi aşmaz, bir yer ya da panel ilk kez 150 ms'de, sonra 100 ms'de gelir, otuz satırdan değişen biri 8 ms'de ve kaydırmanın bir adımı 60 Hz'lik bir kare sürer. Bir kişinin bastığı her tuş, Command ve bir oku klavyesi olan bir alan, liste ya da ağaç için tutan izleyiciden geçer ve bir tuşun bir mikrosaniyesinden azını alır; hub'ın her menüsü açılırken okunur ve bir cihaz ⌘ ve numarasıyla seçilir, her biri 100 ms'nin altında bir geçişte. Bir tuşun ya da VoiceOver'ın basışında uygulamanın kendi işi 16 ms'ye tutulur; AppKit'in basışı gösterirken bir sonraki olayı saniyenin onda birine kadar beklemesi sistemindir: bu bekleyiş boyunca kareler çizilmeye devam eder, gelen bir tuş onu bitirir ve ebeveynin satırları onun içinde işlenir. Self test Testler'i ve arkasındaki her sayfayı, Ağ panelini ve Cihaz panelini ilk kezlerinde, her eylemi kendi geçişinden sonra bıraktığı geçişlerle birlikte, 50 ms'ye, ilk açılışın boş odasını da karşılaması dururken 30 ms'ye tutar: yirmi çalıştırmada ölçülen 19,5 ile 24,2 ms ve beşte biri kadar fazlası. Gerçek bir hub'da ilk cihazın odası, Testler, Ağ ve Cihaz panelleri ana iş parçacığının 50 ms'yi aşan bir geçişini, başka herhangi bir panel 100 ms'yi aşan bir geçişini tutmaz; Testler hub'ın kendi yeri gibi seçilir ve odada durduğu görülür. 50 ms'sini kaçıran bir ilk kez, ölçüldüğü yerin onda bir üstünde tutulur ve yalnızca aşağı inebilir: API 36 emulator'lı gerçek bir hub'da oda 133 ms'de, Testler, Araçlar'ın tutulduğu 130'da ve Cihaz paneli 90'da, her biri ebeveynin ilk yanıtları geçişlerinin içinde; bir odayı, sürecin ilk kez yaptıklarıyla birlikte tek bir geçişte ölçen self test'te oda 81 ms'de. Bunlar gibi arkada çalıştırılan bir hub hiçbir zaman öne getirilemeyen bir uygulamadır ve macOS onu bir uygulamanın önceliği olan 46 yerine varsayılan öncelikte, 31'de çalıştırır. Bir simulator'ün yanında geçişleri bir çekirdek bekler: Cihaz panelininkiler, her biri ana iş parçacığının 3 ile 27 ms'si, 3 ile 6 yükünde 177 ms'ye kadar okundu; aynı hub Dock simgesi olmayan bir uygulama olarak çalışınca, sırayla üçer çalıştırmada, hiçbiri 25'in üstünde okunmadı. Bir emulator'ün yanında harcadıkları kadar okunurlar, en çok 37 ms. Bu yüzden gerçek bir hub'ın geçişi, test yapısının sondasının her biriyle yazdığı, içindeki ana iş parçacığı CPU süresiyle değerlendirilir ve uzunluğu yanında söylenir: bütçesini CPU süresinde harcayan bir geçiş yine kaçırır. `APPDYNO_PAIR` iki cihaz adlandırdığında hub, her birinin Veri dahil her paneli gösterilmişken ve her Ağ panelinde, bir kişinin bir HAR dosyasından açtığı gibi, bir isteğin kartı açıkken, ağaç olarak bir JSON yanıtı ve bir resim, Etkinlik Monitörü'nün saydığı gibi kendi belleğinin 170 MB'ına tutulur: yerleşik boyut sistemin paylaşılan sayfalarını da sayar ve aynı adımlar onu bir çalıştırmada 216 MB, sonrakinde 311 okudu. Bir cihazın yayını camda saniyede 50 kareye, Mac'ten tıka 20 ms'ye ve ana iş parçacığı için 4 ms'ye tutulur, p95; pencerenin zamanı olup cama koymadığı kareler % 1'in altında; bir tıklama camda bir simulator'da 120 ms'de, bir emulator'da 150 ms'de, p50; 100 ms'yi aşan geçiş yok ve hareketsiz bir ekranda görüntüleyici bir çekirdeğin % 2'sinin altında. Dinlenen hub, bir yerde ve Performans paneli açık cihazında, başlattığı her yardımcıyla birlikte, her birinin kendi CPU zamanı sayılarak, bir çekirdeğin en çok % 10'unu alır. Yoğun bir Mac'te ilk panel süresine yaklaşır; bu yüzden hub'ın eylemleri 3 çalıştırmanın temiz bir tanesiyle geçer. Bir telefonun yayını söylenir ve hiçbir yerde değerlendirilmez, çünkü bir tıklamanın süresini kodlayıcısı belirler. 60 yükünün üstünde sayıları söyler ve hiçbirini değerlendirmez; self test de başka her yerde öyle yapar.

Hub'ın ne kadar akıcı hareket ettiğini self test, her çalıştırma ötekinin ilk seferlerini ısıttığı için kendi sürecinde değerlendirir (`APPDYNO_SPEED_BUDGETS=smooth`, korumanın son durumu). Ana iş parçacığının her geçişini, bir ekran karesinin onu beklediği gibi uyanışından commit'inin sonuna kadar ölçer ve arkada tutulan gerçek bir hub'ınki gibi içindeki ana iş parçacığı CPU süresiyle değerlendirir, uzunluğunu yanında söyler: on ve otuz cihazla adım adım kaydırılan kenar çubuğu, p95 60 Hz'lik bir karenin içinde ve hiçbiri 50 ms'nin üstünde değil; gerçek alana harf harf yazılan bir arama, harflerin çoğu ve ardından listenin canlandırdıkları bir kare içinde; odasında bir cihaz varken adım adım küçültülüp büyütülen pencere, p95 bir karenin içinde ve hiçbiri 50 ms'nin üstünde değil; açılıp kapanan Inspector ile gelip giden Yeni Simulator penceresi ve sayıların açılır penceresi, p95 bir karenin içinde ve hiçbiri 50 ms'nin üstünde değil; pencere her biri kendi geçişinde yapılır, yerleşir, penceresini alır ve gelir, hepsi tek geçişte bir geçişi 42 ile 51 ms tutuyordu; ve bir yerin ilk gelişi, hiçbiri 50 ms'nin üstünde değil; Yardım ve Testler, sayfalarının ilk ekranın ötesinde tuttuklarını her geçişte bir parça olarak sonradan ekler, Yardım'ın bütün sayfası tek geçişte ana iş parçacığını 66 ms tutuyordu. Kaçırdıkları yerde her biri ölçüldüğü yerin onda bir üstünde tutulur ve yalnızca aşağı inebilir: en uzun harf 22 ms'de, çünkü listeyi en çok daraltan harfler satırlarının çoğunu kaldırır ve tablo onları soldurarak çıkarır (liste her satırın hücresini saklar, bu, bir dizi çalıştırmada ortanca harfi 7,6 ile 12,2 ms'den 5,9 ile 10,2 ms'ye indirdi; liste baştan yüklendiğinde daha uzun sürdü).

Cihaz yokken dinlenen bir hub, kendi listelerinden saniyede 2,6 kez `simctl list` istiyordu ve başlattıklarıyla birlikte bir çekirdeğin % 31'ini alıyordu. Şimdi hiçbir simulator'ın dosyası değişmediği sürece tek bir yanıt her isteğe yeter ve % 5,5 alır.

## Klavye

Bir iPhone'da bu, buna göre ayarlanmış bir runner gerektirir. XCTest varsayılan olarak her tuş için, güvenli bir alanınki dahil, bir satırı ve okuduğu her alan değerini `xcodebuild`'in tuttuğu sonuç paketine yazar; kendi yazması da metni `xcodebuild`'in çıktısına yazar. Runner bu satırları kapatır, XCTest'in olay sentezleyicisiyle yazar ve `xcodebuild` her cihaz için durum klasöründe bir klasör tutar, `ios-<udid>.kept`; her başlangıçta değiştirilir ve bir durdurmada gider. Bir cihaz testi onu arar.

Anahtar pencere olmak yetmez. Öndeki uygulama etkinleştirmeyi başlattığı şeye devreder; bu yüzden bir kişinin yazdığı bir terminal, yeni bir pencereye o kişinin tuşlarını verebilirdi. Bu nedenle bir görüntüleyici açılışını tamamlayana kadar etkinleştirilemez, arkada tutulan bir görüntüleyici ise hiç etkinleştirilemez: sistem onu arka plan süreci sayar. Ayrıca bir kişi o pencerede fareye basana kadar cihaz hiçbir tuşu, yazılan metni, yapıştırmayı ya da cihaz kısayolunu duymaz; bu, pencere klavyeyi kaybedene kadar geçerlidir. ⌘Tab ile geri gelmek, tuşlar cihaza ulaşmadan önce bir tıklama gerektirir; fareyle seçilen bir menü gerektirmez.

Bir iPhone'da yazılan metni runner bir dize olarak gönderir, bu yüzden telefonun klavye düzeni onu değiştirmez. Tuş konumlarıyla gönderildiğinde Türkçe bir düzen `quick`'i `quıck`'e, `-`'yi `*`'a çevirdi ve hiçbir şey söylemedi. İlk harfler runner'ı başlatır; bu yaklaşık 3 s sürer. Bir dokunuştan sonraki ilk harfler, altında ne olduğunu sorar. Bir metin alanındaysa o alanı adlandırırlar ve alan odağı alınca giderler; yeni bir pencerede ilk dokunuş için 2,3 s'de, bir alandan diğerine bir dokunuş için 70 ile 200 ms'de; 6 s'de ise, bir sonraki dokunuşa kadar onlardan sonra yazılanlarla birlikte atılırlar ve pencere bunu söyler; çünkü klavye o dokunuş boyunca açık kalır ve erken gelen harfler, aralarında bir parola da olmak üzere, ondan önceki alana ulaşmıştı. Hiçbir alanın üstünde olmayan bir dokunuş metin imlecini olduğu yerde bırakır ve harfler oraya gider. Bir harf runner ile 285 ms sürer ve saniyede 8 harfte bir kişi onları yaklaşık 475 ms sonra görür, en kötüsü 678; çünkü biri yoldayken yazılanlar birlikte gider. Yalnızca metni olan bu yoldan gider: ok gibi metni olmayan bir tuş, kendisinden önceki harflerden sonra tuş olarak gider.

Bir simulator'da bir uygulama, bir tuşu, o uygulamanın kendisi için yeni bir klavye türüyle geldiğini son gördüğünde simulator klavyesinin sahip olduğu dille okur. Klavyenin zaten sahip olduğu türle verilen bir dil, Simulator'ın her seferinde verdiği gibi, okunmaz; bu yüzden Türkçeye geçirilip yeniden başlatılan bir simulator, pencerenin Shift-2'sini ' olarak okumayı sürdürdü. Girdi yardımcısı dili CoreSimulator üzerinden verir, 600 ms bekler, sonra klavyeyi Mac'in ANSI saydığı, hiçbiri Simulator'ınki olmayan iki türden biriyle yeniden bağlar ve her birinin ardından bir Shift gönderir: uygulama düzenini yeniden kurar. Hemen kurulan bir düzen dört denemenin dördünde önceki dile göre gitti; 300 ms ya da daha sonra kurulan on iki düzenin hiçbiri öyle gitmedi. Dil, Simulator'ın okuduğu gibi Mac'in o anki giriş kaynağının ilk dilidir; tuşlarla yazılan bir metin ve bir ajanın karakter yazan tuşları için `en` olur. Bir dizinin ilk tuşunda ve yalnızca değiştiği yerde verilir. Bir pencerenin yardımcısı ile bir ajanınki iki ayrı süreçtir; bu yüzden bir Mac'in girdi yardımcıları her simulator'a en son verilen dili, o açılışın zamanıyla birlikte tek bir kayıtta tutar: önceki bir açılışın kaydı okunmaz. Başka bir süreçten 1,5 s önce verilmiş farklı bir dil, 42 denemenin 19'unda kayboldu; ondan 4 s ya da daha sonra verilen 12 denemenin hiçbirinde kaybolmadı; bu yüzden bir veriliş, başka bir sürecinkinden sonra 4 s bekler. Simulator da Mac'in dilini verir, bu yüzden ikisi aynı dili verir.

Runner'a söylenmemiş bir uygulamada runner bir dokunuşun altında ne olduğunu söyleyemez; bu yüzden harfler, dokunuştan 3 s sonra telefonun erişilebilirlik servisinin tek bir bakışını bekler ve yalnızca bu bakış bir alanı adlandırırsa giderler; o alan da, dokunuş sonuncuya yapılmadıysa, sonuncudan farklı olmalıdır. Tek bir bakıştır, çünkü art arda bakışlar bir alanı 8,9 s boyunca odaktan alıkoydu. Runner bulunamadığında aynı bakış karar verir, harfler tuş konumuna göre gider ve pencere bunları telefonun düzeninin belirlediğini söyler.

Bir Android telefonun bunların hiçbirine ihtiyacı yoktur. Bir Samsung ve bir Xiaomi, yazdırılabilir 95 ASCII karakterin hepsini ve `ç ğ ı İ ö ş ü`'yü, bir pencereden de `type_text` ile de verildiği gibi aldı; güvenli bir alana dokunduktan 100 ile 900 ms sonra yazılan harfler 72 turun 72'sinde oraya ulaştı.

## Boyut nasıl seçildi

Varsayılan olan `--quality auto`, bir kişiye yetişen en büyük boyutu alır: hızını koruyan bir görüntü yine de geç kalabilir ve bir dokunuş tam olarak bunu bekler. Ajan, kodlayıcının her hareket dizisinde, anahtar kareden sonraki beş ya da daha fazla karede ne kadar süre aldığını okur, çünkü bir saatin tıkırtısı ya da bir dalgalanma bu konuda hiçbir şey söylemez. Art arda iki dizide 40 ms'yi aşarsa doğrudan piksellerinin sığacağını söylediği boyuta geçer ve sonraki yayın oradan başlar. Hiçbir yerde bir model adı geçmez ve kodlayıcısı yetişen bir telefon ekranının boyutunda kalır. `--quality high` ve `standard` ekranın boyutunu korur, istenen bir boyut da o boyuttur.

Bir kişinin okuyabileceği en küçük boyutta durur ve cihazın yetişemediğini söyler: ekranın her dp'si için 1,12 piksel görüntü, bu da 914 dp'lik bir ekranda 1024 satırdır. Kare hızının bunda payı yoktur. Mac'in Vision'ı, gerçek bir pencerenin üç Ayarlar ekranından gösterdiğini okudu; cihazın kendi görüntüsünde okuduğu sözcüklerden kaçını okuyabildiği şöyle:

| görüntü  | 14 sp'de metin | 11 sp'de, Material'ın en küçüğü | 9 sp'de |
| -------- | -------------- | ------------------------------- | ------- |
| 576x1280 | 79/79          | 95/95                           | 104/104 |
| 456x1024 | 78/79          | 95/95                           | 102/104 |
| 360x800  | 79/79          | 93/95                           | 74/104  |

Göz de aynı fikirde: 360x800'de 9 sp'lik bir metin satırı seçilemez, 456x1024'te seçilebilir. Gövde metni tek başına burada bir şey söylemez; taban bu yüzden en küçükten alınır. Bir boyutu reddeden kodlayıcı başka bir konudur ve yine de tabanın altına inebilir: herhangi bir boyutta bir görüntü hiç olmamasından iyidir.

Bir boyut yeniden büyüyebilir. Bu boyutta 30 s geçtikten sonra, aynı piksel kuralına göre bir üst boyut için yeterince hızlı art arda üç dizi olursa bir boyut yukarı çıkar; fazla yavaş olduğu görülen bir boyut 5 dakika bırakılır, bir büyüme her geri dönmek zorunda kaldığında bu süre iki katına çıkar, en çok bir saate kadar, yeni bir yayına dek. Durgun bir ekranda hiçbir şey okunmaz, bu yüzden görüntü bir kişi onu hareket ettirdikçe büyür. Bir emulator'da misafir sistem yük altındayken bir görüntü 456x1024'te kaldı ve bunu söyledi; `device-tests/mirror.android.test.ts`, istenen okumayla, gerçek bir yeniden başlatmada bir yayının büyüdüğünü doğrular, çünkü yoğun bir Mac altında bir dizi o boyutta 968 ms okudu ve kendiliğinden hiçbir sakinlik gelmedi. Android 14'lü bir Samsung A52'de, 8 ile 25 arası yükte, istenen okumayla (`roomMs` 1500, böylece her sakin dizi yer var diye okunur ve gerçek olan geri dönüş ve beklemedir), bir yayın 0,51 dk'da 1600 satırdan 1920'ye çıktı ve 2 s sonra geri döndü; bir sonraki deneme bundan 10,0 dk sonra, 5 dakikanın iki katı sonra geldi ve 19 s içinde geri döndü.

| Samsung SM-A525F, 90 Hz | kare/s | yakalamadan varışa p50; p95, ms | dokunuş p50, ms |
| ----------------------- | ------ | ------------------------------- | --------------- |
| 1080x2400               | 89     | 69,3; 73,4                      | 217             |
| 720x1600                | 65     | 36,6; 64,5                      | 107             |
| 576x1280                | 69     | 26,4; 29,3                      | 94,8            |
| 456x1024                | 81     | 23,6; 26,5                      | 93,8            |

O telefonun ilk yayını 576x1280'e yerleşir ve sonraki oradan başlar. Küçük bir ilk dizi eksik okuyabilir, bu yüzden bir boyutun yerleşmesi iki adım sürebilir; her biri, bir kişinin ilk dokunuşlarında görüntünün yeniden başlaması demektir.

Bir kodlayıcının kendisi hakkında yayımladıkları buna karar veremezdi: Android'in ölçeklediği gibi ölçeklendiğinde `measured-frame-rate` değerleri Samsung'un 2400 satırının bir Xiaomi'nin 1600 satırından hızlı olduğunu söyler; oysa Xiaomi'de bir dokunuş iki kattan daha hızlıdır.

## Bir yansıtmayı ölçmek

`packages/appdyno/scripts/mirror-bench.mjs <device>`, Android'de fixture'ın frames ekranını, iOS'ta ise bir
listeyi çalıştırır, dokunmadan önce ekranı okur ve her hedefin kararını host'un yükü yanında söyler. Bütün değerler bir karenin bu Mac'e ulaştığı
zamandır, telefonun camında göründüğü zaman değil. 60 yükünün üstündeki bir ıskalama "run it later" der. Sayılar, ölçümlerin nasıl doğrulandığını anlatan sayfadaki [Yansıtma](perf-evidence.tr.md#yansıtma) bölümündedir.

Pencerenin bu Mac'te bir kareyle yaptığını görüntüleyicinin bir test build'i ölçer. `APPDYNO_VIEWER_PROBE` bir dosya adı verir ve her kare oraya, kaynağının onu ne zaman verdiği, katmana ne zaman verildiği (kaynağının iş parçacığınca ya da, yeni bir boyutunkiyse, ana iş parçacığınca) ve onu alan ekran tıkı ile yazılır; yanında ana iş parçacığının 17 ms ve üstü geçişleri, pencerenin gönderdiği her dokunuş, tuş ya da düğme ve her poke'un başlangıcından pencere yeniden çizildikten sonraki tıka kadarki süresi. Bir kişinin çalıştırdığı build'de bunların hiçbiri yoktur: orada her çağrı hiçbir koda derlenmez ve bir test adın orada olmadığını tutar. `--probe <file>` ile bench bu build'i arkada tutulan bir pencerede çalıştırır, pencere üzerinden bir kişinin yaptığı gibi tıklar ve dosyayı geri okur; `--busy` ile ekran hareket ederken, bir testin bir pencereye bakışı gibi, her 150 ms'de bir pencerenin bir resmini yazar. Tık ekranındır; söylediği, camın başladığı yerde biter.

## Bir pencereye bakmak

Arkada tutulan ya da hiç penceresi olmayan bir görüntüleyici kendine ait bir panoya, `dev.appdyno.behind`'a kopyalar, çünkü bu Mac'in panosu bir kişinindir. `packages/core/test/viewer-behind.test.ts`, bir kopyalamanın öncesinde ve sonrasında Mac'in kendi sayacını okur; görüntüleyicinin öz testi de yaptığı her şeyin çevresinde.

Öz testin gerçek tıklamaları kendi sürecine gönderilir; macOS bunu bir sürece yalnızca altında çalıştığı uygulamanın Erişilebilirlik izni varsa yaptırır. İzni olmadığında, launchd'nin bir aracın altında başlattığı bir iş gibi, görüntüleyici hiç tıklama göndermez; böylece bunun için bir kişiye uyarı çıkmaz ve öz test, grubu tıklayamayan her denetimi nedenini söyleyerek atlar. Hata fırlatan bir denetim sözle başarısız olur ve ondan sonraki denetimler yine çalışır. Bir testin penceredeki tıklamasına `refused` ve nedeniyle yanıt verilir; bir cihaz takımının sonraki beklemesi, süresini sessizce doldurmak yerine orada hemen durur ve macOS'un bu sürecin tıklamalarını reddettiğini söyler.

`packages/appdyno/scripts/mirror-shots.mjs <simulator> <folder>`, hiçbir şeyi öne getirmeden bir pencerenin her durumunu açık ve koyu olarak yazar. `--behind` gerçek bir pencereyi her ekranın dışında tutar; pencere sunucusu onu orada da, cam ve görüntü dahil, birleştirir ve `{"op":"snapshot","file":...}` onu dışarı yazar: resim pencerenin ana iş parçacığında, pencere o an nasılsa öyle alınır ve PNG'si onun dışında yazılır; böylece self test'in penceresi o iş parçacığını 88 ms yerine 13 ms tuttu; `snapped` dosya yerindeyken bunu söyler. Dosya verilmezse hiçbir şey alınmaz: `snapped` pencerenin gösterdiği sözleri, bir metin görünümününkileri başlarından verir; ekrandan hiçbir şey yakalamaması gereken bir çalıştırma içindir. Hiçbir izin sorulmaz, çünkü bir süreç kendi penceresini okuyabilir. İmleç üzerinde durma, animasyon, sayfalar ve menü çubuğu bu yolla görülemez: bunları elle denemek gerekir.

## Pencerenin iletişim protokolü

Bir görüntüleyici ve üst süreci, görüntüleyicinin stdin ve stdout'unda satır başına bir JSON nesnesi konuşur, her birinde bir `op` vardır. İki taraf da bilmediği bir adı atlar, bu yüzden `packages/core/src/mirror/viewer-wire.ts` içindeki `VIEWER_OPS` hepsini listeler, derleyici üst süreci bu listeye bağlı tutar, bir test de listeyi görüntüleyicinin kaynaklarına ve bu tablolara bağlı tutar. Yanındaki `ViewerMessage` ve `ViewerOrder` her ada alanlarını verir, üst sürecin işleyicileri onları adla okur, aynı test de onları görüntüleyicinin yazıp okuduklarına bağlı tutar.

Aldıkları:

| Ad           | Ne ister                                                                                                         |
| ------------ | ---------------------------------------------------------------------------------------------------------------- |
| `activity`   | Olaylar ve zaman çizgisi için çağrılar, her biri bir kişinin okuyacağı gibi; ilki cihazın önceden tuttuklarıdır. |
| `agent`      | Cihazı şimdi kimin, hangi araçla yönettiği ve istemcinin uygulamasının bu Mac'teki yeri.                         |
| `answer`     | Bir panelden istenen bir bağlantının, push'un, yakalamanın ya da ayarlarla denetimin sonucu.                     |
| `approval`   | Soramayan bir istemci için uygulamanın sorusu ya da sonu.                                                        |
| `apps`       | Uygulamalar panelinin listelediği.                                                                               |
| `attach`     | Bu kaynağı göster.                                                                                               |
| `audit`      | Denetimin gösterilen ekranda bulduğu, kuralların seçilen standarda göre yargısıyla, ya da ne durumda olduğu.     |
| `banner`     | Cihazın ne beklediğini söyle, `needsDone` ile `until` zamanına kadar `client` ajanı için iste; `id` yoksa bırak. |
| `clients`    | Yapay Zekâ İstemcileri panelinin gösterdiği.                                                                     |
| `copied`     | Bu görüntüyü panoya koy.                                                                                         |
| `copyText`   | Bu metni panoya koy.                                                                                             |
| `crashes`    | Loglar paneli için uygulamanın crash raporları.                                                                  |
| `detach`     | Kaynağı bırak; pencere kalır.                                                                                    |
| `element`    | İmlecin altında ne olduğu.                                                                                       |
| `flow`       | Kaydın adımları.                                                                                                 |
| `hub`        | Hub'ın listesi ve seçilen cihazın gösterdiği; Ayarlar'a, Figma token'ı ve bildirimlerin durumu.                  |
| `logs`       | Uygulama logunun yeni satırları ya da yeni bir başlangıç.                                                        |
| `mark`       | Şimdiden bir sonraki değişen kareye kadar geçen süre.                                                            |
| `measured`   | Bir ölçümün sonucu.                                                                                              |
| `measuring`  | Süren bir ölçüm hakkında bir satır.                                                                              |
| `network`    | Yakalama, gördükleri ve cihazın sahip olduğu yollar.                                                             |
| `note`       | Cihazın nasıl durduğu, birkaç saniye kapsülünde.                                                                 |
| `notes`      | Bir kişinin ajana bıraktığı sözler, okunduysa kimin okuduğuyla.                                                  |
| `pair`       | Bir çiftin diğer cihazı.                                                                                         |
| `path`       | Bir cihazın hedefinin nerede durduğu ya da orada hangi hedefin açık olduğu.                                      |
| `perf`       | Canlı sayılar.                                                                                                   |
| `poke`       | Bir testin pencereye, bir kişinin yapacağı gibi yaptığı.                                                         |
| `quit`       | Kapan ve çık.                                                                                                    |
| `raise`      | Bir kişinin isteğiyle öne gel.                                                                                   |
| `record`     | Görüntüyü bu dosyaya kaydet.                                                                                     |
| `recording`  | Bir kaydın sürdüğünü göster.                                                                                     |
| `recordStop` | Kaydı bitir.                                                                                                     |
| `results`    | Bu cihazda daha önce ölçülenler.                                                                                 |
| `snapshot`   | Pencereyi bu dosyaya yaz; dosya yoksa yalnızca sözlerini söyle.                                                  |
| `status`     | Gösterilecek durum.                                                                                              |
| `taken`      | Bir kişinin bu pencerede cihazı devralıp devralmadığı.                                                           |
| `timeline`   | Kişinin bu pencerede yaptıkları, zaman çizgisi için, süren bir hareket yine numarasıyla; ya da bir çökme.        |
| `tick`       | Paylaşılan dosyada yeni bir kare.                                                                                |
| `toast`      | Bir basışın ya da hub'ın kendiliğinden yaptığının sonucu, görüntünün alt kenarında, yazılan dosyayla, varsa.     |
| `touchAt`    | Bir dokunuşun nereye indiğini göster.                                                                            |
| `turns`      | Görüntüyü dik çeviren çeyrek dönüşler.                                                                           |
| `watch`      | Sonraki karelerin hareketini oku.                                                                                |

Söyledikleri:

| Ad          | Anlamı                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------ |
| `app`       | Uygulamalar panelinden bir işlem.                                                                      |
| `board`     | Bir testin kendi panosunu okumasına yanıt.                                                             |
| `button`    | Bir cihaz düğmesine basıldı.                                                                           |
| `clicked`   | Bir testin tıklamasına yanıt.                                                                          |
| `closed`    | Pencere kapandı.                                                                                       |
| `control`   | Girdi olmayan bir denetim.                                                                             |
| `done`      | Bir kişi isteneni yaptı, neden yapamadığını `cannot` ile söyledi ya da uygulamanın sorusunu yanıtladı. |
| `fired`     | Bir testin menü öğesine yanıt.                                                                         |
| `first`     | Bir kaynağın ilk görüntüsü.                                                                            |
| `hover`     | İmleç burada duruyor.                                                                                  |
| `hub`       | `action`'ın adını verdiği hub işlemi, Ayarlar'ınki de.                                                 |
| `inspect`   | Öğe denetçisi açıldı ya da kapandı.                                                                    |
| `key`       | Bir tuşa basıldı ya da tuş bırakıldı.                                                                  |
| `lost`      | Yayın kayboldu ve geri gelip gelemeyeceği.                                                             |
| `marked`    | `mark`'a yanıt.                                                                                        |
| `needKey`   | Çözücü bir anahtar kare istiyor.                                                                       |
| `paneWatch` | Cihazı okuyan bir panel görünüyor ya da artık görünmüyor.                                              |
| `perfWatch` | Sayılar isteniyor ya da artık istenmiyor.                                                              |
| `pick`      | Denetçide bir öğeye tıklama.                                                                           |
| `picked`    | Bir testin Gönder panelinin Bildirim'indeki seçimine yanıt.                                            |
| `pushState` | Bir testin Gönder panelinin Bildirim'ini okumasına yanıt.                                              |
| `ready`     | Süreç ayakta.                                                                                          |
| `recorded`  | `recordStop`'a yanıt.                                                                                  |
| `refused`   | Açılamıyor ve neye ihtiyacı olduğu.                                                                    |
| `sight`     | Pencere görünüyor ya da artık görünmüyor.                                                              |
| `sleep`     | Mac uykuya geçiyor.                                                                                    |
| `snapped`   | `snapshot`'a yanıt.                                                                                    |
| `stats`     | Yayının sayıları, saniyede bir.                                                                        |
| `text`      | Yazılan metin.                                                                                         |
| `touch`     | Bir parmak indi, hareket etti ya da kalktı.                                                            |
| `wake`      | Mac uyandı.                                                                                            |
| `watched`   | `watch`'a yanıt.                                                                                       |
| `zoom`      | Pencerenin ölçeği değişti.                                                                             |

Hub penceresinin `clients` ile sorduklarından `apps`'i hub'ın kendisi, adı verilen cihazdan yanıtlar: Uygulamalar panelinin ayırdığı gibi `own` ve `listed`, öndeki uygulama kişinin kendisininse `front`, sorulan cihaz `of`, ötekiler okunurken `more`, cihaz yanıt vermediyse `unread`. Bir uygulamanın `old` ve `new` derlemesi olarak seçilen dosyalar için `builds` de öyledir: her biri okunur ve `app`, `name`, `version` ve yapıldığı an (`made`) ile, ya da bu cihazın neden onu almadığı (`why`) ve ne yapılacağı (`fix`) ile söylenir; yanında cihazda şu an olan derleme (`now`) vardır, uygulama orada değilse o yoktur. Hub penceresinin üst sürecinin hizmetlerine `clients` ile sorduklarından `results`, yalnızca dosyalardan yanıtlanır, hiçbir cihaza sorulmaz. Testler sayfasına üç şey verir. `rows`, en yeni beş sonuçtur: bir flow çalıştırması (`run`), bir kişinin yakaladığı hata (`bug`) ya da bir ölçüm (`measure`); her birinin zamanı (`at`), cihazı ve sonucu vardır. `flows`, sorulan `folder` içinde kaç flow olduğunu söyler. `compared`, iki derlemenin karşılaştırmasının nereye geldiğini söyler; sorulan ölçüme (`by`) ya da cihazda açık olan hedefe göre: eskisi ölçüldü ya da yenisi ona göre ne çıkardı. İkisi de `builds` içindedir; her birinin sürümü, dosyasının ne zaman yapıldığı ve kaç çalıştırmasının değerlendirildiği vardır. Çalıştırmalar, bu Mac'in yaparken durum klasöründeki `runs.json` dosyasına not ettikleridir; her biri ancak klasörü not edileni hâlâ tutuyorsa okunur. Bir ölçüm, karşılaştırılacak bir derleme saklandıysa `compared` gibi, yoksa bir cihazın kendi Sonuçlar'ının yaptığı gibi kendinden önceki çalıştırmalara göre değerlendirilir. Beşinciden eskisi ne okunur ne değerlendirilir.

Bir `path` iletisi hedefin `view`'unu taşır: adımlarını, her birinin yapılıp yapılmadığını ve şu an nerede olduklarını. `doing`, süren adımdır; birden çok ölçüyorsa `run`, `of` çalıştırmanın kaçıncısında (`at`) olduğudur. `app` ve `measure`, bir karşılaştırmanın neyi karşılaştırdığıdır. `failed`, yapılamayan adımdır; nedeniyle (`said`) ve ne yapılacağıyla (`fix`) birlikte, başka bir adım istenene kadar durur. `recording`, bir kişinin yaptıkları kayda alınırken vardır: ne zamandan beri (`since`) ve uçuş kaydedicinin sakladığı son saniyelerin sayısı (`last`). Pencere bir hedefi `do` ile ister: `open` onu açar, `begin` açar ve Testler'deki düğmesinin söz verdiği adımları sırayla yapar, `close` bitirir. `step` verilirse `begin`, oradaki açık hedefin o adımından sürdürür: Yeni Derlemeyi Ölç ve Yeniden Ölç, ardından karşılaştırmanın geldiği `measure-after`'ı gönderir. Karşılaştır'ın gönderdiği gibi `builds` verilirse, bir karşılaştırmanın iki derlemesi dosyalarından kurulup ölçülür: `new`, bir de `old`, o yoksa cihazda olan. `view` o zaman ikisini de `builds` olarak taşır; her birini dosyası (`file`), sürümü (`version`) ve ne zaman yapıldığıyla (`made`). `stop`, süreni bitirir: bitene kadar `stopping` vardır, sonra `failed` nerede bittiğini `stopped` ile birlikte söyler.

## Sınırlar ve çalıştırılmamış olanlar

- Bir iPhone bağlanırken kapatılan bir hub: pencere hemen gider, süreç ise runner'ının başlatılması başladıktan yaklaşık 5 s sonra; çünkü o başlatma sonuna kadar sürer ve bir runner kendi host'undan uzun yaşar. Bu arada açılan bir hub ayağa kalkar ve canlıdır.
- En ağır görüntüde, 167 Mbit/s, yük altındaki bir iPhone: 361 yükünde başlayan 30 dakika boyunca paketlerinin %0,25'i kayboldu, her kayıp görüntüyü bir anahtar kareye kadar dondurdu. 8 yükünde 15 dakika boyunca, görüntü ağırlaşırken bir kez %0,01 kaybetti ve 1,1 s donma oldu.
- Performans panelindeki **Gösterge Panelini Aç** sayfasını yazar ve `open` ile açar: sayfanın ardından bir tarayıcıda göründüğünü elle denemek gerekir, çünkü bir test hiçbir şeyi öne getirmemelidir.
- Bir kişinin tıklamadığı bir pencerede tuşlar hiçbir yere gitmez: bir pencereye yazmayı elle denemek gerekir, çünkü bir testin penceresi klavyeyi hiç tutmaz.
- Katlanan bir iPhone: yayını, devicectl'in etkin dediği ekranı, bir Duo simulator'ının verdiği biçimde izler. Gerçek bir iPhone Duo'da (iPhone19,4, iOS 27.3), telefon açıkken, görüntü telefonla aynı yönde durur; dokunma, fiske ve yazılan metin iç ekrana ulaşır. Yayın sürerken katlanan telefonu izlemesi ise telefonsuz sınandı.
- Canlı sayılar bir simulator'da, bir Android emulator'ında, bir Samsung'da, bir Xiaomi'de ve bir iPhone'da çalıştırıldı. Bir iPhone'da bir kişiyi bir uygulamadan diğerine izleyen bir pencere telefonsuz test edildi.
- Bir pencerenin ölçümleri bir simulator'da ve bir Android emulator'ında çalıştırıldı. Bir iPhone'da bir açılış çalıştırıldı; bir kaydırma turlarını çalıştırır, sonra trace aracı kendi trace'inde başarısız olur ve pencere bunu söyler.
- Okumaların bir cihaza bedeli tek bir Android 14 emulator'ında, saniyede on kez değişen bir ekranda dururken ölçüldü: pencere açık ve sayılar kapalıyken bütün CPU'sunun %6,0'ı, sayılar gösterilirken %10,8'i, 30 s'lik sekiz dönem boyunca. Hiçbir telefon ölçülmedi.
- Bir cihazın rengi: çerçeve bir renk alır ama henüz hiçbir şey onu bir cihazdan okumaz, bu yüzden her çerçeve tablonun kendi grafit ya da karbon rengidir.
- Runner yokken, bir iPhone klavyesinde tuşu olmayan metin panosu üzerinden gider: telefon bir kişiden yapıştırmaya izin vermesini ister ve panonun tuttuğu, metinse sonra geri gelir. Güvenli bir alanda hiç gitmez ve pencere bunu söyler. Orada karar veren tek bakış yalnızca birim testleriyle, turlar halinde ve hiçbir telefon olmadan denendi.
- Yeni bir pencerede ilk dokunuşun bir alana odağı vermesinin neden 2,3 s sürdüğü bilinmiyor. Turdan tura bu değere yakın kalır ve araya erişilebilirlik servisinin hiçbir okuması girmez.
- Hiçbir alan almadığı için atılan harfler yine de bir kayda ulaşır; kayıt onları pencereden çıkarken not eder: bir yeniden oynatma onları yazar.
- Diğer Denetimler menüsü, çerçevenin üzerinde durma, bir pencerenin hatırlanan boyutu ve yeri ve bir trackpad'de kıstırma ya da gerçek bir klavyede ölü tuş elle denenmedi; hesapları öz testle denetlenir.
- Bir telefonun dokunuşunun, hiçbir boyutun altına indiremediği bir tabanı vardır: bir Samsung SM-A525F'de 1024 satırda 94 ms, 1280'de çalıştırmalar boyunca 95 ile 107 arası; hedef olan 80'in üstünde. Bir Xiaomi'ninki kendi boyutunda 92 olarak okunur, bu da bir ıskalama.
- İki cihaz, her birinde fixture ile, bir simulator'da ve bir Android emulator'ında ve bir Samsung ile bir Xiaomi'de çalıştırıldı. Bir ekranda yan yana duran iki pencere gözle değil öz testin hesaplarıyla denetlenir, çünkü bir testin pencereleri her ekranın dışında tutulur; döndürülmüş bir cihaz bir çiftte çalıştırılmadı. İki kimlik altında iki build çalıştırılmadı.
- `key` ile girdi: Android ajanın tuşlarına basar ve orada Esc, Geri'dir; bir kayıt da bunu yazar, böylece bir yeniden oynatma yapılanı yapar. Bir simulator'da bir klavyenin karakterleri ABD tuşları olarak gider; diğer her metin panosu ve command V ile.
- Bir simulator'ın klavyesi, bir pencere ona yazınca Mac'in dilini alır ve bir ajanın oradaki tuşları o dille gider: `type_text` yazdığını geri okur ve farklıysa runner ile yeniden yazar, karakterli bir `key` yazmaz. Pencerenin dili yalnızca bu Mac'teki İngilizce bir kaynakla ve Türkçede bırakılmış bir simulator'la koşuldu; Mac'teki başka bir kaynak ve Simulator'ın kapatılmış ayarı için yalnızca birim testleri var.

Bir flow kaydetmek:

- Bir iPhone'da bir kayıt ve panel, ilk kullanımın başlattığı runner'ı ile okur: `inspect_app` `ax_list` yerleri olmadan sözler ve id'ler verir, bu yüzden runner yokken bir tıklamanın adlandırılacağı bir öğe olmaz ve pencere nedenini söyler.
- Bir iPhone'da ya da bir Xiaomi'de yapılan bir flow orada, bir simulator'da ve bir emulator'da yeniden oynatıldı. Bir simulator'da ya da emulator'da yapılan, diğerinde yeniden oynatıldı, hiçbir telefonda değil.
- Bir cihazın kendi klavyesindeki tıklamalar yalnızca yerine geçen bir cihazda kaydedildi. Gerçek bir imlecin üzerinde durması, bir tekerlek ve bir trackpad elle denenmedi: bir testin penceresine gönderilmiş tıklamalar, sürüklemeler ve üzerinde durmalar verilir.
- Cihazın kendi klavyesindeki tıklamalar sonradan alandan anlaşılır, bu yüzden Return tuşu görülmez: onu Mac'in klavyesi kaydeder ve pencere bunu söyler.
- Başka bir süreçten gelen `run_flow record` bir pencereye çeyrek saniye içinde ulaşır ve bu sürede yapılan tıklamalar kaydedilmez. Aynı anda tek bir kayda yazan iki süreç bir adım kaybedebilir.
- Üzerinde durma ve bir doğrulama en son okunana göre gider; bu yüzden son okumanın süresi içinde değişen bir ekran eski halini gösterir ve o zamandan beri gelen bir şeyin üstünde duran imleç hareket edene kadar hiçbir şey söylemez.

## Wi-Fi, çalıştırıldığı haliyle

Android'de telefonun kendi Wi-Fi'ının gitmesi başka bir konudur. Kablosu takılıyken Wi-Fi seri numarasıyla bağlı bir Samsung SM-A525F'de, Wi-Fi'ı `svc wifi` ile 20 s kapatıldı, 5 yükünde tek çalıştırma: 7,1 s'de söylendi ve kendiliğinden geri gelmedi, çünkü Android Wi-Fi ile birlikte Kablosuz hata ayıklamayı da kapattı ve Wi-Fi döndükten 30 s sonra hâlâ kapalıydı. O kablo üzerinden `adb_wifi_enabled` ile yeniden açılınca pencere 1,6 s sonra canlıydı. Kablosu olmayan bir telefonda bunu Kablosuz hata ayıklama altında elle yapmak gerekir. adb sonra telefonu iki kez listeledi, adıyla ve aynı adın `(2)` eklenmiş haliyle; ikisi de telefonun dinlediği tek porta ulaşıyordu ve Kablosuz hata ayıklama kapatılıp açıldıktan sonra da öyleydi: hub onun için tek bir satır tutar.

Wi-Fi'ın bedeli, bir Samsung SM-A525F'de kabloyla kendisine karşı ölçüldü (tablo [Yansıtma](perf-evidence.tr.md#yansıtma) bölümünde): bir dokunuşun görünmesi yaklaşık iki kat uzun sürer, 103 ile 110 yerine 168 ile 208 ms; bir pencere 100 ile 150 ms, bir kez de 1,4 s daha geç açılır. Görüntülerin çoğu kabloyla olduğu kadar çabuk gelir, yirmide bir en yavaşı ise yaklaşık 50 ms daha geç; bir kişi bunu hareket eden bir telefonda düzensiz bir görüntü olarak görür. Olası neden ağın gidiş-dönüşüdür, ama ayrıca ölçülmedi: o telefona bir ping 6 ile 170 ms arası sürdü.

Bir iPhone 13 Pro Max'te kabloyla kendisine karşı, aynı yerde bedeli: bir pencere 0,5 yerine 1,5 ile 2,5 s'de açılır, bir görüntü 60 yerine saniyede 44 ile 59 kare alır ve bir çalıştırmada 0 ile 4 yerine 13 ile 18 kez donar, her seferinde bir saniyeden kısa; bir fiske 93 ile 98 yerine 121 ile 470 ms'de görünür. Wi-Fi ile beş çalıştırmanın üçünde 10 fiskeden yalnızca 2 ile 5'i göründü ve hiçbir neden bulunamadı.

O Samsung'da, kablosu takılıyken Wi-Fi seri numarasıyla, arkada tutulan pencere suite'iyle, 4 yükünde 12/12 çalıştırıldı: bir görüntü, bir dokunuş, yazma, bir uzun basış, bir sürükleme, Ana Ekran, Son Kullanılanlar, Geri, döndürme, bir ekran görüntüsü, Denetçi, ajanının öldürülüp geri gelmesi, bir kapatma ve yeni bir açılış. Bir telefonun, hangi yoldan ulaşılırsa ulaşılsın tek bir ajanı vardır.

O iPhone'da, kablosu takılıyken çalıştırıldı. Bir eşleştirme: telefonda bir soru belirir, bir kişi onaylar ve `appdyno pair` sonra ikisinin eşleştiğini söyler. Arkada tutulan pencere suite'iyle, harfleri hâlâ kablodan giderken Wi-Fi ile 16/16: bir fiske, bir dokunuş, metin, panodan bir gizli değer, karartma ve geri gelme, döndürme, ekran görüntüleri, öldürülen bir görüntüleyici. Sürücüye kablo olmadığı söylenerek, böylece görüntü, dokunuşlar ve harfler ağda tünellerden geçerek, 4 ile 7 yükte: harfler suite'i, 6/6; bir düzenin başka bir karaktere çevirdiği her karakterle, 100 ve 900 ms önce dokunulmuş güvenli bir alana bir gizli değerle, odağı olmayan bir alanla ve `xcodebuild`'in tuttuklarında hiçbir sözcük kalmadan; ve gerçek penceresi arkada tutulan pencere suite'i, 17/17. Bunların hepsinde runner'ı `xcodebuild` kablo üzerinden başlattı.

Bir runner telefonunun loopback'iyle sınırlı kalır; Wi-Fi için eşleştirilmiş bir telefonda aynı token ile bir tüneli de kabul eder. Hiçbir dinleyici yalnızca bir tünelle sınırlanamazdı, bu yüzden eşleştirilmiş bir telefonda portu Wi-Fi'da da açık durur ve o yoldan gelen bağlantı hiçbir şey okunmadan kapatılır. O iPhone'da denendi: telefonun Wi-Fi adresinden gelen token'ı 15 ms içinde kesildi, bir tünelden geldiğinde ise yanıtlandı. Bu Mac'te eşleştirme yokken o port Wi-Fi'da reddetti.

Runner bulunamazken (bu durumu hemen başarısız olan bir `xcodebuild` taklit etti), her biri bir çalıştırma: düz bir alana dokunduktan sonra yazılan, tuşu olmayan metin panodan gitti, pencere bunu ve harflerin artık tuş konumuyla gittiğini söyledi ve telefonun yapıştırma sorusunu bekledi; güvenli bir alana dokunduktan sonra yazıldığında gitmedi ve pencere hiçbir alanın onu almadığını söyledi. İkisinden sonra telefonun kendi görüntüsü her alanı boş gösterdi.

Sürücüye kablo olmadığı söylendiğinde gerçek bir hub, adb Samsung'u iki kez listelerken bile, bir Samsung'u ve bir iPhone'u Wi-Fi ile, her birini tek satırda listeler ve her pencerenin çubuğu bunu yanında canlı sayılarla söyler. Kablolar görüldüğünde her biri kablosuyla tek bir satırdadır.

Kablo çıkarılmışken çalıştırılmadı, bu yüzden bir iddiada bulunulmaz: kablosu takılı olmayan bir iPhone'un herhangi bir şeyi ve önce `xcodebuild`'in runner'ını başlatıp başlatamadığı; kullanımdaki bir telefondan çekilen bir kablo, Wi-Fi ile süren bir pencere ve gerçek bir hub'da bununla değişen bir satır. Bir telefonda çalıştırılmadı: bir iPhone'da giden bir ağ ve hub'ın kartının gerçek bir telefonu eşleştirmesi; bunları öz testi ve birim testleri doğrular.
