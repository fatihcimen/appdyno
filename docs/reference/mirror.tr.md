# Pencere ve hub

[English](mirror.md)

`appdyno mirror` her cihaz için bir native pencere açar; pencere fare, trackpad ve klavyeyle yönetilir, bu sırada bir ajan
da aynı cihazı yönetebilir. Pencere küçük bir Objective-C programıdır ve simulator yardımcıları gibi ilk kullanımda `clang` ile
derlenir: Command Line Tools yeterlidir. Kontrol düzlemi Node'dur: yayınları başlatır ve durdurur,
girdiyi taşır, neyin yanlış olduğunu söyler ve yeniden bağlanır. Bize ait bir sunucu, daemon ya da dinleyici yoktur.
Bir pencerenin içte nasıl çalıştığı ve her iddiayı desteklemek için neyin çalıştırıldığı [Pencere nasıl çalışır](mirror-internals.tr.md) sayfasındadır.

```sh
appdyno mirror                     # bu cihazın penceresini açar ve çalışmayı sürdürür
appdyno mirror --all [--watch]     # her cihaz ve geldikçe yenileri; en çok --max, varsayılan 8
appdyno mirror open --detach       # bu komuttan uzun yaşayan bir pencere
appdyno mirror --device A --device B --pair   # yan yana iki cihaz, bir dokunuş ikisine de gider
appdyno mirror close | status | stats
  --quality auto|high|standard  --codec h264|hevc  --wifi  --max N  --no-input  --headless
  --seconds N  --takeover  --record file.mp4  --focus  --allow-devices RE
```

`--detach` ile pencere `--quality` ve `--wifi` seçeneklerini alır; bu komutun yanında kaldığı bir pencere için olan `--codec`, `--no-input`, `--headless`, `--seconds`, `--record` ve `--focus` seçeneklerinin hiçbirini almaz. `--pair` tam iki `--device` ister ve `--detach` ile kullanılmaz. `--headless` görüntüleyiciyi penceresiz çalıştırır, `--seconds N` her pencereyi N saniye sonra kapatır, `--record file.mp4` ise akışın gönderdiğini ilk resminden başlayarak bir filme kaydeder.

`show_mirror` aracında `open`, `close`, `status` ve `stats` vardır. MCP üzerinden hiçbir kare geçmez: bir ajanın `take_screenshot`
ve `record_session` araçları vardır. MCP üzerinden `open` çağrısından sonraki 45 s içinde yanıtlar: ilki viewer'ını derlerken olduğu gibi hâlâ
açılan bir pencere bunu söyleyen `TIMEOUT` ile reddedilir ve yeniden yapılan `open` başka bir pencere açmadan o pencereyi bekler. `ask_person`, bir ajanın yapamadığını bir kişiden ister.

## Görüntü nereden gelir

| cihaz     | nasıl                                                                                               | bilinmesi gerekenler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| simulator | CoreSimulator'ın kendi yüzeyi, kodlama yok: her kare sunumunda geri çağrılan framebuffer'ın kendisi | durgun bir ekranın hiçbir maliyeti yoktur. Çalışma anında yüklenen özel API; başarısız olan şey bunu söyler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| telefon   | ajanın yayını, kendine ait bir bağlantıda: Node'dan hiçbir şey geçmez                               | varsayılan olarak H.264, siz isterseniz HEVC. Android 10 ve üstü. Güvenli bir pencere, `screencap`'te olduğu gibi siyahtır (Android 16'da görüldü)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| iPhone    | iOS 27'nin ekran servisi, bu sürecin kendi tüneli üzerinden, USB ile; telefonda hiçbir şey yok      | belgelenmemiştir ve değişebilir. Telefonun kendi boyutunda 4:4:4, ekranının hızına kadar. Durgun bir ekran göndermeyi sürdürür, 120 Hz'lik bir iPhone'da saniyede 60 kareye kadar; pencere her birini, sonraki ondan kodlandığı için çözer ve kodlanmış boyutları hiçbir şeyin değişmediğini söylediği sürece saniyede dördünü gösterir, bu yüzden penceresi diğerleri gibi bedava değildir: hepsini göstermek bir çekirdeğin % 5,1 ile 6,2'sini alırken % 2,4 ile 3,7'sini, 14 ile 19 yükünde. Kilit ekranında yayınlanan bir iPhone 13 Pro Max, kendi başına olduğu gibi sekiz çalıştırmada 7 ile 11 s sonra karardı. Açık tutulan bir yayın, hiçbir şey dokunmadan bir telefonun ekranını 30 dakika yanık tuttu |
| emulator  | emulator'ın kendi gRPC portu, ekranı paylaşılan bir dosyada; misafir sistemde hiçbir şey yok        | port emulator'ın kendi portudur, bizim değil. Portu olmayan yerde kodlamayı misafir sistem yapar; bu saniyelerce gecikme getirir ve bunu söyler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## Bir pencerenin durumları

`connecting`, `live`, `waiting {need}`, `reconnecting {attempt}`, `stopped {why}`. Bir pencerenin neyi beklediği uyarı bandında, `show_mirror status`'ta ve bir retta aynı biçimde, her seferinde kendi sözleri ve çözümüyle söylenir. Bir bekleme her saniye yeniden sorar ve engel kalkınca kendiliğinden sürer.

| ne olur                             | ne yapar                                                                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| yayın sırasında cihaz gider         | son görüntü soluklaşır, uyarı bandı, `waiting not-connected`; geri gelince: yeniden canlı                                            |
| emulator başlıyor ya da kapatılmış  | `waiting emulator-off`; yanıt verince: yeniden canlı                                                                                 |
| simulator kapatılır                 | `waiting simulator-off`; başlatılınca: yeniden canlı                                                                                 |
| ekran kapalı                        | `waiting asleep`; bir kişi uyandırınca yeniden açık                                                                                  |
| kodlayıcı başarısız olur            | 500 ms arayla 3 kez yeniden başlatma; daha küçük boyut; diğer codec; yazılım; ardından nedeniyle birlikte `stopped`                  |
| çözücü başarısız olur               | bir anahtar kare istenir ve görüntü tutulur; art arda üç kez olursa yeni bir yayın; ardından `stopped`                               |
| görüntüleyici ölür                  | hemen, aynı yakınlaştırmayla yeniden başlatılır; bir dakikada iki kez olursa, söylediğiyle birlikte `stopped`                        |
| üst süreç ölür                      | görüntüleyicinin stdin'i biter, böylece görüntüleyici de biter; ajan bunu görür ve ekranı ve codec'i bırakır                         |
| ajan durur                          | `reconnecting` ve ajan, her sürücünün kullandığı yoldan başlar                                                                       |
| Mac uyur, uyanır                    | yayın biter ve uyanınca geri gelir                                                                                                   |
| pencere örtülür                     | kareler okunur, çözülmez ve çizilmez; bir anahtar kareyle geri gelir                                                                 |
| döndürme, katlama                   | yeni oturum olmadan yeni bir boyut: ajanın kodlayıcısı yeniden başlar, bir emulator'ın görüntüsü dik çevrilir, bir simulator'ınki de |
| bir cihazda ikinci pencere          | ilki öne gelir ve ret onu kimin tuttuğunu söyler                                                                                     |
| birkaç cihaz                        | her birine bir görüntüleyici, `--max`; biri başarısız olunca diğerleri sürer                                                         |
| derleyici yok, pencere sunucusu yok | hiçbir şey açılmadan, ihtiyacıyla birlikte `stopped`                                                                                 |

## Pencere

Cihaz, sistemin araç çubuğunun altında renkli bir zemin üzerinde çizilir. Görüntünün üstüne hiçbir şey konmaz ve hiçbir şey onu renklendirmez. Oradaki tek bir kapsül, cihazın içinde bulunduğu her şeyi söyler: "Canlı · Görüntü 60 fps · USB", "Yeniden bağlanıyor", onu neyin beklettiği, alt kenarında bir çubukla "Açılış ölçülüyor: 3/6" ya da bir yapay zekâ istemcisinin yönettiği. Ona tıklamak yayının sayılarını gösterir. Bir durum asla yalnızca bir renk değildir: her birinin bir simgesi ve sözleri vardır. Oradaki hız, görüntünün bu Mac'e ulaştığı hızdır: Performans panelindeki **Uygulamanın kare hızı** uygulamanın çizdiğidir; ikisinin tutması gerekmez, çünkü duran bir uygulama bir kez çizilir, yayın da değişeni gönderir.

Sözleri Mac'in diline göre Türkçe ya da İngilizcedir. Cihazın çerçevesi kodla çizilir; **Cihaz Çerçevesini Göster** (⌥⌘F) onu kaldırır ve bu ayar kalıcıdır. Yalnızca bir durumu değiştiren şey hareket eder ve durgun bir pencerede hiçbir şey hareket etmez. Pencere Reduce Transparency, Increase Contrast, Differentiate Without Color ve Reduce Motion ayarlarına uyar; VoiceOver gelen ya da giden bir cihazı ve bulunan bir gerilemeyi duyurur.

Çerçevedeki düğmeler çalışır: bir tıklama onlara basar, yan düğmeyi basılı tutmak Siri'dir. Bir pencere boyutunu ve yerini cihaz başına korur. Herhangi bir boyutta olabilir: cihaz var olan alanı alır, yakınlaştırma da pencereyi ona sığacak biçimde ayarlar.

Pencere en çok basılanları gösterir; geri kalanı **Diğer Denetimler** içinde ve menü çubuğunda bir tık uzaklıktadır. İkisi de tek bir tablodan gelir, böylece hiçbir denetim birinde olup diğerinde eksik kalmaz. Menü çubuğu bir Mac uygulamasınınki gibidir: Hakkında, Güncellemeleri Denetle ve Ayarlar ile Appdyno, sonra Dosya, Düzen, Görünüm, Cihaz, Pencere ve Yardım. Hub'da Dosya bir simulator ya da emulator oluşturur (⌘N, ⌥⌘N), bir telefon bağlar ve bir koşunun raporunu açar (⇧⌘O); Cihaz seçili cihazı başlatır ya da kapatır, diğer öğeleri ona gider ya da neden bir cihaz beklediklerini söyler. Bir cihazda olmayanı pencere göstermez: Android'de Geri ve Hızlı Ayarlar vardır, Siri yoktur.

| denetim                                                                           | kısayol         | cihazda                                                                                                                           |
| --------------------------------------------------------------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Ana Ekran, Kilitle, Sesi Aç, Sesi Kıs                                             | ⇧⌘H, ⌘L, ⌘↑, ⌘↓ | kendi düğmeleri                                                                                                                   |
| Geri                                                                              | ⌘[              | yalnızca Android                                                                                                                  |
| Uygulama Değiştirici                                                              | ⇧⌘A             | iOS: iki kez Ana Ekran. Android: kendi tuşu                                                                                       |
| Siri                                                                              | ⇧⌘K             | iOS: yan düğme basılı tutulur                                                                                                     |
| Digital Crown'a Bas, Digital Crown'u Yukarı Çevir, Digital Crown'u Aşağı Çevir    |                 | yalnızca bir Apple Watch simulator'ında, çubuğunda: kron, Ana Ekran gibi basılır ve aşağı yukarı bir ekran boyu çevrilir          |
| Denetim Merkezi (iOS) ya da Hızlı Ayarlar (Android), Bildirimler, Spotlight (iOS) | ⌃⌘C, ⌃⌘N, ⌃⌘F   | bir parmağın sürüklemesi                                                                                                          |
| Sola Döndür, Sağa Döndür                                                          | ⌘←, ⌘→          | cihazın kendi yönü: ilk döndürme ajanı başlatır, bir simulator'ın önce onu derlemesi gerekebilir                                  |
| Ekran Görüntüsünü Kaydet, Ekranı Kopyala                                          | ⌘S, ⇧⌘C         | cihazın kendi kayıpsız görüntüsü, Masaüstüne ve panoya ya da yalnızca panoya. Cihazın ajansız bir yolu olduğu yerde ajan gerekmez |
| Ekranı Kayda Al                                                                   | ⌥⌘R             | Filmler'e: bir yayının kendi kareleri ya da görüntüsü yayın olmayan yerde cihazın kaydedicisi                                     |
| Flow'u Kayda Al                                                                   | ⌥⌘T             | bir kişinin yaptığı, bir flow olarak: bkz. [Bir flow kaydetmek](#bir-flow-kaydetmek)                                              |
| Bağlantı Aç…                                                                      | ⌘O              | aşağıdaki Bağlantılar paneli                                                                                                      |
| Bildirim Gönder…                                                                  | ⇧⌘P             | aşağıdaki Bildirim paneli                                                                                                         |
| Sığacak Kadar Büyüt, Gerçek Boyut, Yakınlaştır, Uzaklaştır                        | ⌘9, ⌘0, ⌘=, ⌘-  | Gerçek Boyut, bir cihaz noktasını bir Mac noktasına eşler                                                                         |
| Yeniden Bağlan                                                                    | ⇧⌘R             | yeni bir yayın                                                                                                                    |
| Denetçiyi Göster, Performansı Göster, Cihaz Çerçevesini Göster                    | ⌥⌘I, ⌥⌘P, ⌥⌘F   | yalnızca pencere                                                                                                                  |
| Salla                                                                             | ⌃⌘Z             | bir Android emulator'ün ivmeölçeri; simulator'de gönderilecek bir sarsıntı yoktur, menü bunu söyler                               |
| Yapıştır                                                                          | ⌘V              | Mac'teki metin, klavye cihazdayken cihaza yazılır; bir alanda, Kes, Kopyala, Geri Al ve Tümünü Seç gibi alanın kendisine          |
| İsteklerde Bul                                                                    | ⌘F              | Ağ panelinin filtresi                                                                                                             |

Bir ajan yönetirken ekranın çevresinde mor bir halka döner, kapsül bunu söyler, istemci kim olduğunu söylüyorsa onun adını verir, her dokunuşun indiği yerde de bir nokta solar. Bir kişiye yöneltilen bir istek halkayı turuncuya çevirir.

Bir cihazla görüntüsü arasında duran şey, sonraki adımıyla birlikte sözlerle söylenir. Uykudaysa ya da kilitliyse, soluklaşmış görüntünün üstünde yapılacak şeyi ve **Yeniden Dene**'yi gösteren bir kart durur; düğmesinin yanına bir tıklama yine cihaza gider. Karanlık bir ekranda ikisi de ekranı yakar, çünkü bunu isteyen kişi ekranı geri istiyordur. İlk görüntüsünden önce takılıp kalan bir cihazın soluklaştıracak görüntüsü yoktur, bu yüzden alan bunu aynı sözlerle söyler. Kablosu çıkarılan bir telefon **Sizi Bekleyenler** altında "Bağlantısı kesildi" olarak seçili kalır ve kendiliğinden geri gelir; başka bir cihazla değiştirilmez. Yalnızca şarj eden bir kablo hiç telefon yokmuş gibi görünür, çünkü bu Mac'e ikisini ayırt ettirecek hiçbir şey ulaşmaz; bu yüzden bir kişinin okuduğu metin bunu da söyler.

### Denetçi

Denetçi (⌥⌘I) sistemin kendi denetçisidir, 320 nokta genişliğinde ve kenardan kenaradır; pencere 1.100 noktanın altına daralınca kendiliğinden çekilir, kenar çubuğu da 860'ın altında; pencere yeniden genişleyince ikisi de geri gelir. Panelleri üst kenarında kendi satırlarında simgeler olarak durur; her biri imlecin altında ve ekran okuyucuya adıyla söylenir, seçilenin adı da altlarında kendi satırında durur. Hub'da açık, kendi penceresinde kapalı durur; o pencere de Denetçi'ye yer açmak için büyür.

#### Performans

- Ekranın nasıl olduğunu tek cümleyle söyler, sonra kare hızını, CPU'yu ve belleği her birinin bir dakikasıyla ve ölçümleri gösterir: bkz. [Canlı sayılar](#canlı-sayılar).
- **Sonuçlar**, bu cihazda öndeki uygulama için daha önce ölçülenleri listeler; her biri kapının yöntemiyle, aynı türde build'in kendisinden önceki temiz çalıştırmalarına karşı değerlendirilir: "Gerileme +553 ms" ya da "Karar verilemedi: 3/5 örnek".
- Bu panelden bir ölçüm, sürdüğü sırada pencerenin görüntüsünü "Ölçüm sürerken duraklatıldı" yazısının altında durdurur; böylece çalıştırmanın arkasında bir yansıtma olmaz ve kapı onu diğerleri gibi değerlendirir. Yansıtma açıkken alınan bir çalıştırma, örneğin önceki bir sürümün penceresinden alınan, hiçbir referansa girmez; daha kötü okunan böyle bir çalıştırma "Karar verilemedi: yansıtma açıkken ölçüldü" olarak görünür.
- Bu cihazda başka bir sürecin kapı için sakladığı bir ölçüm de öyle: bir ajanın `scenario` ya da `baseline: true` ile `measure_performance`'ı, ya da `iterations` ile `run_flow`'u. Görüntü her deneme için aynı yazının altında durur ve deneme bitince ya da o süreç gidince geri gelir; böylece bir ajanın pencerenin yanında aldığı baseline saklanır. 3 s içinde durmayan bir pencerenin yanında ölçülür ve çalıştırma `mirrored` der.
- Yalnızca dosya okur, bu yüzden bunun için bir telefona dokunulmaz.
- Cihazda yavaşlamayı bir açılışla ölçen bir hedef açıkken, burada ölçülen bir açılış, hedefin kendi ölçümünün sakladığı gibi hedefin senaryosu `launch` altında saklanır; böylece hedef onu kendi çalıştırması olarak okur: Sonraki derlemeyi ölç yeni build'den sonra alınan biriyle işaretlenir ve senaryonun saklanan bir baseline'ı onu çalıştırmaları arasında sayar.

#### Flow'lar

- Bir kişinin yaptığını bir flow olarak kaydeder: bkz. [Bir flow kaydetmek](#bir-flow-kaydetmek).
- İmlecin altında ne olduğunu ve oraya bir tıklamanın ne yazacağını söyler.

#### Uygulamalar

- Uygulamaları listeler, açar, kapatır ve kaldırır; birini ancak onunla birlikte neyin gideceğini söyleyen bir onay penceresinden sonra kaldırır.
- iOS'ta liste sistemin uygulamalarını da içerir, çünkü yeni bir simulator'da başkası yoktur; Android'de yalnızca kurulmuş olanları.

#### Etkinlik

- Bir ajanın yaptığını iş parçaları halinde anlatır, örneğin "40 saniye çalıştı · 23 çağrı"; her biri çağrılarına açılır, örneğin "Sign in öğesine dokunuldu".
- Bir kişinin pencereden gönderdiği bir bağlantı ya da push hiçbir ajanın değildir ve listelenmez.

#### Loglar ve Crash'ler

- **Loglar**, öndeki uygulamanın logunu geldikçe gösterir: `read_logs` aracının okuduğu satırları aynı gizlemeyle; bir satırdaki token, parola ya da anahtar gizlenir.
- Öndeki uygulamayı Performans gibi izler, her 5 s'de bir sorar ve başka bir uygulama için baştan başlar. Kişinin kendi uygulaması olmayan ya da sunucunun uygulama listesinde bulunmayan bir uygulama adıyla söylenir ve hiçbir şey okunmaz.
- Ayrıntılı'dan Hatalar'a bir düzeyi, bir araması, durduğu yerden okumayı sürdüren Duraklat ve Sürdür'ü, bir seçimin dokunduğu satırların tamamını alan Kopyala'sı ve görünümü boşaltıp cihazın logunu asla silmeyen Temizle'si vardır.
- Yanındaki **Crash'ler**, uygulamanın son 5 raporunu `read_logs` aracının `source: crashes` ile verdiği gibi listeler; her biri ilk satırlarına ve raporun tamamının bu Mac'teki yoluna açılır.
- Log yalnızca panel görünürken ve duraklatılmamışken 2 s'de bir okunur ve arkada çalışan bir şey bırakılmaz. Bir iPhone'daki uygulamanın logu, telefonun log relay'i ile, uygulamanın oturumdaki ilk başlatılışından ya da okunuşundan beri gelir ve panel ne zamandan beri olduğunu söyler; relay izlenemiyorsa panel bunu, neyin okunabildiğiyle birlikte söyler.

#### Ağ

- Uygulamanın isteklerini `capture_network` aracının verdiği gibi, o aracın cihaz için tuttuğu yakalamadan gösterir: bir ajanın başlattığı yakalama burada, burada başlatılan da ajana görünür ve ikisi de aynı biçimde gizlenir. Her isteğin yöntemi, adresi, durumu, süresi ve boyutu vardır; seçilen istek tam olarak görünür.
- Yalnızca bu cihazın sahip olduğu yolları, istekleri listeleyenler önce gelecek biçimde sunar: simulator'da uygulamayı yeniden başlatan, bu yüzden bir kayıt ya da ölçüm sürerken reddedilen probe; Android'de Android 14'ten itibaren bir debug build'inde, sistemin proxy'si üzerinden geçen ve uygulamanın sertifika sabitlediği bir host'a giden isteği başarısız kılan probe, ardından baytlar ve build'in kaydettiği yerlerde Android 14'ten itibaren paketler; bu ikisi adres olmadan sayar; bir iPhone'da ise geliştirme için imzalanmış bir uygulama için, istekleri yakalama durunca listelenen bir trace, onunla birlikte de appdyno'nun kendi proxy'sini ve iki seçeneğini adlandıran satır.
- Proxy yalnızca cihaz zaten birinden geçiyorsa sunulur ve listesi, bu araç proxy'nin kendi dışa aktarımını okuyabiliyorsa okunur. Hiçbir pencere, hiçbir cihazda proxy ayarlamaz.
- Hiçbir yolun istekleri listelemediği yerde, bir iPhone'da ya da proxy'si olmayan bir Android'de, panel kişinin neye ihtiyacı olduğunu söyler.
- Probe'un listesi panel görünürken 3 s'de bir, diğerleri Yeniden Oku ile okunur. Burada başlatılan bir yakalama pencere kapanınca durur. Sonda varken panel, eşleştiği istekleri yanıtlayan, başarısız kılan, geciktiren ya da başka yere gönderen kurallarını ve hız sınırını da tutar; bunlar bir ajanın ayarladıklarıyla aynıdır. **İsteklerde Bul** (⌘F) paneli filtresinde açar.
- Bir ajanın Android cihazda `capture_network` `start` `via: proxy` ile başlattığı, appdyno'nun kendi proxy'siyle yapılan bir yakalama, probe'unki gibi görünür: panel görünürken 3 s'de bir okunur; kuralları, hızı, başlıkları ve gövdeleri ve Diğer menüsüyle. Proxy'nin taşıdığı bir bağlantı host'uyla, uygulaması yakalamanın sertifikasını kabul etmediği için host'u okunmadan geçen bir bağlantı ise kilitle ve "Yalnızca host" diye listelenir; kartı, Cihaz panelinde yakalamanın CA'sına güvenmenin onu bütünüyle okuduğunu söyler. Böyle bir host'tan adından fazlasını, bir yolu ya da bir gövdeyi soran bir kural, isteklerinden hiçbirini almadığı için Kurallar'da "Yalnızca host" ve nedeniyle soluk durur.
- Bir WebSocket ya da sunucunun gönderdiği olayların akışı listede açık durur ve mesajları her yönde sayılır. Kartında **Başlıklar** ve **Mesajlar** vardır: her mesaj ne zaman geldiği, gönderildi mi alındı mı, metin mi, bayt mı, olay mı olduğu ve boyutuyla, ardından bir ajanın okuduğu gibi temizlenmiş metniyle; `capture_network` `read`'in `id` ile verdiği son 50 tanesi. Başlıkları ve gövdeleri saklayan bir yakalama sürerken satır daha fazlasını saydıkça yeniden okunurlar ve sonları görünürken sonlarını izlerler. **Mesajlarda Ara**'daki sözcükler, bir ajanın `contains` değeri gibi, yakalamanın sakladığı her mesaj üzerinde araca sorulur.
- Burada eklenen, değiştirilen, açılıp kapatılan ya da çıkarılan bir kural, `capture_network` `rule` ile olduğu gibi kimliğiyle ve tek başına değişir; bu, kurallardaki her değişikliğin aldığı kilidin altında olur: bir ajanın bir an önce eklediği kural kalır. Başka bir yerde yapılan bir değişiklik, kişi burada bir değişiklik yaparken fark edilse de bir kez söylenir. Burada değiştirilen ama bu arada gitmiş bir kural yeniden konmaz ve panel bunu söyler.
- Bir kural, cümlesinin altında onu kimin yaptığını söyler, bir pencere değilse: bir istemciyi "tarafından" ile ve kendine verdiği adla, bir flow'u dosyasıyla, bir komut satırını `cli` olarak. Yakalamanın satırı ipucunda onu kimin başlattığını, yavaşlamış ağın işareti de kimin yavaşlattığını söyler. Her biri bir kişi için bir etikettir, bir denetim değildir.
- İstekler sayısı, Başarısız ve her host'un başlığı, liste son 200 isteği tuttuğunda bile yakalamanın tamamını sayar. Filtredeki sözcükler ve Başarısız, son tuştan 0,3 s sonra `capture_network`'e de sorulur, bir ajanın `contains`, `status` ve `id` (`#12`) değerleri gibi; böylece uzun bir çalıştırmanın başındaki bir istek de bulunur ve not kaç tanesinin eşleştiğini söyler: "3.000 istekten 14 tanesi eşleşiyor". Başarısız, listenin işaretlediği gibi, yolda başarısız olan ya da 4xx veya 5xx alan ve bir kuralın yapmadığı istektir; bir ajanın `status: failed` değeri bunlardan yalnızca ilkidir.
- Durdur, kuralları ya da yavaşlamış bir ağı bitireceği ya da bu pencerenin başlatmadığı bir yakalamayı durduracağı yerde önce sorar: "Durdurmak bunları da bitirir: 2 kural ve 3G. Önce HAR kaydedilsin mi?"; yakalama istekleri probe ya da bir proxy ile listeliyorsa HAR'ı gövdeler gitmeden Masaüstüne yazan **Kaydet ve Durdur**, **Durdur** ve **Vazgeç** ile. Cihazın penceresini kapatmak da, başlattığı bir yakalama onun ayarlamadığı bir kural ya da hız tutuyorsa aynı şeyi sorar. Yakalamanın logunu okuyamayan bir okuma ya da durdurma bunun nedenini panelin altında söyler ve daha önce okunan liste kalır: hiçbir zaman boş bir liste olarak gösterilmez. Bir ajanın durdurduğu bir yakalama, bir sonraki okumada burada bitmiş görünür ve listesi kalır.
- Panelin Diğer menüsündeki **Host'a Göre** (varsayılan) ve **Zamana Göre**, bitmiş bir yakalamanınki ve bir kişinin kendi proxy'si üzerinden olanınki de dahil, liste olan her yerde listeyi sıralar: Zamana Göre düzdür, en eskisi önce gelir ve sonu görünürken sonunu izler. Başarısız her iki sırada da zamana göre düz durur. Sıra, açık kaldığı sürece pencerenindir.

#### Erişilebilirlik

- `check_screen` aracının `check: accessibility` ile gösterilen ekranda bulduklarını türlerine göre, her türü sayarak gösterir. İmlecin altındaki öğenin kontrastını söyleyen denetim de odur: tek denetim, asla iki.
- Ekran panel görünürken okunur ve bir saniye aynı kaldığında denetlenir, çünkü bir denetim cihazın sırasını saniyelerce tutar. Yeni bir ekran yeniden denetlenir, **Yeniden Denetle** de gösterileni denetler.
- Kayıt sürerken hiçbir denetim çalışmaz, çünkü bir tıklama o zaman kendi yaptığı ekranla adlandırılırdı; panel bunu söyler.
- Seçilen bir sorun, imlecin altındaki öğe gibi, cihazın görüntüsünde işaretlenir.

#### Bağlantılar

- Bir bağlantıyı cihazda, bir ajanın çağırdığı araç olan `open_link` ile, aynı politika altında açar: bir web bağlantısı, bir evrensel bağlantı ya da App Link veya bir uygulamanın kendi şeması. Dosya menüsünde ve Diğer Denetimler içinde bulunan **Bağlantı Aç…** (⌘O), onu alanı hazır halde gösterir ve Return gönderir.
- İkinci bir alan, bağlantının açılacağı uygulamayı belirtir; cihaz öndeki uygulamanın bir kişinin kendi uygulaması olduğunu söylüyorsa onunla doldurulur ve sunucunun uygulama listesine karşı denetlenir. Bir iPhone bir bağlantıyı yalnızca adı verilmiş bir uygulamada açar; başka yerlerde boş bir alan seçimi sisteme bırakır ve `--allow-apps` ile sistem, `open_link`'in tuttuğu gibi, izin verilen bir uygulamayı seçmelidir.
- Bir kişinin gönderdiği bir arama bağlantısı, `tel:` ya da `facetime:`, onundur ve hiçbir şey sormaz; bir ajanınki ise kişiye sorar. Bir kişinin gönderdiği bağlantı hiçbir ajanın değildir: kapsül bir yapay zekâ istemcisinin yönettiğini söylemez ve Etkinlik onu listelemez. İlki, bir ajanın ilk çağrısı gibi, cihazda bir oturum açar.
- Yanıtı iş ilerledikçe gelir ve bir ret tam olarak, hub'ın sözleri varsa yapılacak şey de bir kişinin sözleriyle, İngilizce ve Türkçe gösterilir. Aracın bir ajana verdiği, bir çağrıyı değiştirip yeniden yapmasını söyleyen ipucu gösterilmez.
- Açılan bağlantılar o cihaz için saklanır, son sekizi, en yenisi önce. Altlarında, uygulama alanındaki uygulamanın açtığı bağlantılar, `open_link` `links`'in listelediği gibi, her birinin türü ve bir alan adının durumuyla durur. Seçilen biri alana yerleşir; bir filtrenin `*` kısmı bir kişinin doldurması için bırakılır.
- Bir simulator, bir uygulamanın şeması onu ilk kez açmadan önce sorar ve yanıt bunu söyler, çünkü bir kişi pencerede yanıtlayana kadar hiçbir şey açılmamıştır.

#### Bildirim

- Bir ajanın çağırdığı araç olan `send_push` ile bir uygulamaya push gönderir. Dosya menüsünde ve Diğer Denetimler içinde bulunan **Bildirim Gönder…** (⇧⌘P) onu gösterir ve her seferinde araca bu cihazın neleri aldığını sorar.
- Aracın listelediği her tür sunulur; cihazın almadığı bir tür nedeniyle birlikte durur ve seçilemez. Alanlar türü izler; **Yük** de aracın o tür için kendi şablonundan başlar ve alanların yerine gönderilir.
- Uygulama, cihazın bir kişinin kendi uygulaması olduğunu söylediği öndeki uygulamadır ya da yazılan uygulamadır. Bir kişi birini yazmayı bitirince türleri yeniden sorulur, çünkü bir Android uygulamasının build'i başka bir yol izleyebilir.
- Bir alanda Return gönderir ve yanıt bir bağlantınınki gibi gelir, bir ret tam olarak.
- `appdyno push setup` APNs ya da FCM kimlik bilgilerini kaydettikten sonra, onlar üzerinden giden bir rota uygulamanın yazdırmadığı bir token alabilir: rotanın altında, rotaların kullandığı token türlerini, seçilen türünkini başta sunan bir alan. Yazılırken gizlenir ve o uygulama için yalnızca bu oturum boyunca tutulur, panelin söylediği gibi. Hiçbir şey onu yeniden göstermez, loglamaz ya da bir yere yazmaz ve bir ajanın çağırdığı hiçbir araç ona ulaşamaz. O türden bir push bundan sonra onu kullanır.

#### Cihaz

- Bir ajanın çağırdığı araç olan `set_device` ile cihazın koşullarını ayarlar: karanlık mod, metin boyutu, dil, hareketi azaltma, kontrastı artırma, saydamlığı azaltma, animasyonlar, ekran okuyucu, bir renk filtresi, ağın hızı, Wi-Fi, mobil veri, uçak modu, bir proxy, pil düzeyi, ısıl durum ve katlama; `set_device` `location`'ın ayarladığı gibi bir konum ya da **Rota…** ile bu Mac'in herhangi bir yerinden seçilen, kendi zamanlarında oynatılan bir GPX rotası; cihaz alıyorsa Face ID ya da parmak izi, gelen bir arama ve bir kısa mesaj. Kendi sözü olmayan bir mesaj, pencerenin dilinde "Pencereden gönderildi" der.
- Her denetim, panel her gösterildiğinde yeniden sorulan, cihazın okuduğu değeri gösterir. Bu cihazın yapamadığı şey, bir kişinin okuyacağı sözlerle kısa bir nedenle, örneğin "Bu cihaz katlanmaz.", devre dışı durur; bir ajana ise sürücünün nedeni söylenir. Pencerenin sözü olmayan bir neden, sürücünün verdiği gibi gösterilir.
- Bir telefonda Wi-Fi, uçak modu, mobil veri ve proxy de devre dışı durur, çünkü her biri hub'ın ona Wi-Fi ya da Wi-Fi üzerinden adb ile giden bağlantısını kesebilir.
- Bir değişiklik, bir ajanın değişikliklerinin girdiği tek kayda girer ve burada değiştirilen şeyi bir nokta gösterir. **Tümünü Geri Al**, `set_device` `restore`'un geri aldığını geri alır; çalışan bir ajanın değiştirdiğini o ajana bırakır.
- Proxy'nin altındaki **Sertifika**, bir ajanın çağrısı gibi `set_device` `certificate` ile cihaza bir CA sertifikası koyar. **Dosya Seç…** bu Mac'in herhangi bir yerinden PEM ya da DER bir dosya alır; cihazda appdyno'nun proxy'si yakalarken sunulan **Yakalamanın CA'sı** ise o yakalamanın kendi CA'sını. Bir sayfa, hiçbir şey yapılmadan önce kimin olduğunu, geçerlilik günlerini ve SHA-256'sını gösterir; önce **Vazgeç** gelir. **Güven**, aracın sorduğu evettir: yalnızca gösterilen sertifika, SHA-256'sıyla, konur; araç onu okuyana dek pencerenin durum klasöründe tuttuğu, yalnızca sertifikadan oluşan bir kopyadan okunur. Buradan konan bir sertifikaya güvenildiği sürece satır, kimin olduğunu söyleyen bir rozet taşır ve **Geri Al** sunar; Tümünü Geri Al da onu geri alır. appdyno'nun sertifika koymadığı yerde, bir telefonda ya da root'suz bir emulator'da, sayfa bir kişinin cihazda atacağı adımları, dosyayı ona göndermek için **Finder'da Göster** ile verir ve hiçbir şeye güvenmez; yakalamanın CA'sında dosya, anahtarı yanında durduğu için yalnızca sertifikadan oluşan bir kopyadır.
- Pencerenin değiştirdiği, cihazı pencereden ayrıldığında, yani pencere kapanınca ya da hub'da başka bir cihaz seçilince geri alınır ve hub ancak bundan sonra biter.

#### Görünümler

- Uygulamanın kendi görünümlerini, `read_screen` `views`'ın, yani bir ajanın yaptığı çağrının okuduğu gibi 3B gösterir: bir simulator'da görünüm probe'uyla, ki onu **Görünüm Probe'uyla Başlat** öndeki uygulamayı yeniden başlatarak koyar; Android'de öndeki activity'nin sistem dökümünden. Bir iPhone görünüm vermez.
- Çizilen her görünüm frame'inde duran bir düzlemdir; ebeveyninin ve kendinden önce çizilip örttüğü her görünümün üstüne kaldırılır, kenarları da çizgidir. Ekranın kendi görünümü ve başka hiçbir görünümü tutmayan her görünüm, okumayla birlikte alınan bir ekran görüntüsünden kesilir; başka görünümler tutan bir görünüm yalnızca dış çizgisidir, hiçbir şey tutmayıp ekranın neredeyse tamamını kaplayan da öyle, ki bu çoğunlukla öbürlerinin üstünde saydam bir katmandır, iOS 27'nin yüzen çubuklarının kabı gibi. Bir sürükleme görünümleri dikey eksende 85°'ye, yatay eksende 70°'ye kadar çevirir; **Aralık** da katmanların birbirinden ne kadar uzak durduğunu ayarlar.
- Kamerada perspektif yoktur; bu yüzden düz bakılan görünümlerde bir tıklama, her aralıkta okumanın o noktada çizdiği görünümü, yani orada en son çizileni seçer. Aynı yere yeniden tıklamak seçilenin arkasındaki görünümü seçer ve böylece orada çizilenlerin hepsinde ilerler; öndeki saydam bir katman hiçbirini gizlemez.
- Düzlemine ya da satırına tıklanarak seçilen bir görünüm, bir Erişilebilirlik sorunu gibi cihazın görüntüsünde işaretlenir ve listenin altında bütünüyle durur: sınıfı, kimliği, sözcükleri, frame'i, alfası ve denetleyicisi, sonra onu yerleştiren constraint'ler; bunlar `selector` ile `read_screen` `views`'ın bir ajana verdiği satırlardır, `leading = superview.margins.leading + 16 @1000` gibi. SwiftUI'nin yerleştirdiği bir görünüm constraint'i olmadığını söyler. Android'de kartın başlığı Layout parametreleri'dir ve aynı okumanın orada bir ajana verdiği layout parametrelerini gösterir, `start = parent.start + 10dp` gibi; ya da uygulamanın, yalnızca içinden okunabildikleri debuggable bir build olmadığını. Okumadan beri ekran değiştiyse panel bunu söyler ve başka bir görünümden hiçbir şey göstermez.
- Görünümler panel görününce ve **Yeniden Oku** ile okunur; panel gizliyken ya da bir ölçüm sürerken hiçbir şey okunmaz. **Görünüm Probe'uyla Başlat** bir kayıt ya da bir ölçüm sürerken reddedilir, çünkü uygulamanın yeniden başlaması kayıtta olmazdı. Bir ekran okuyucu için 3B görünüm bir resimdir, liste de her görünümü sözcüklerle söyler.

## Canlı sayılar

**Performansı Göster** (⌥⌘P), cihazın yanında her ölçüm için bir kart açar: kare hızı, takılma, donmuş kareler, CPU, bellek ve ağ; her biri son dakikasını bir çizgi olarak, durumunu da bir rengin yanı sıra sözlerle ve bir simgeyle gösterir. Açılana kadar hiçbir şey okunmaz, kapandıktan sonra hiçbir şey, pencere gizli, küçültülmüş ya da üstü örtülüyken de hiçbir şey. Sayılar, altlarında adı yazan öndeki uygulamanındır ve `perf_*`'ın yansıtılan bir cihazı işaretlediği gibi, yayın açıkken okunmuş olarak işaretlenir.

Bir cihaz her saniye kendi ölçümlerinin okuduğunu, `perf_*`'ın kullandığı aynı okuyucularla verir; belleğini ise her beş saniyede bir, çünkü en ağırı odur. Bir okuma yalnızca bakar: bir kişinin kapattığı ekran kapalı kalır. Veremediği şey nedeniyle birlikte bir tiredir, asla 0 değil. Bir cihazın kare saymadığı yerde kare hızı pencerenin kendisinin gösterdiğidir ve durgun bir ekran Durgun der. Bir kare hızının doğru bir değeri yoktur, çünkü bir ekran ne çizmesi gerekiyorsa onu çizer: yalnızca karelerinin ne kadarının geç geldiğine göre değerlendirilir; geç karelerin sayılmadığı yerde karar olmadan durur.

| cihaz              | kare hızı  | takılma, donma                | CPU, bellek, ağ |
| ------------------ | ---------- | ----------------------------- | --------------- |
| simulator          | pencerenin | yalnızca kare probe'u altında | okunur          |
| Android emulator'ı | cihazın    | okunur                        | okunur          |
| Android telefon    | cihazın    | okunur                        | okunur          |
| iPhone             | ekranın    | hayır                         | CPU ve bellek   |

Bir iPhone'un kare hızı ekranınınkidir; tek başına bir yansıtma onu 20 civarında tutar ve bu, sayının yanında yazar. Runner'ı yalnızca kendisine verilen uygulama hakkında bilgi verebilir, bu yüzden bir pencere bunu bir kişinin uygulamalarının her biri için sorar ve onları izlemek için her beş saniyede bir yeniden sorar: aynı uygulama önde kaldıkça tek çağrı.

Bir simulator'ın bunların hiçbiri için runner'a ihtiyacı yoktur: öndeki uygulamayı okuma yardımcısıyla okur ve ana ekran da herhangi bir uygulama gibi ölçülür. Ajanı olmadan önde ne olduğunu söyleyemeyen bir cihaz, kartlar açılınca ajanı başlatır ve kartlar ajan ayağa kalkana kadar bunu söyler.

Denetçi'deki **Performans**, aynı okumaları gösterildiği süre boyunca on dakikaya kadar tutar ve öndeki uygulamanın gerçek bir ölçümünü alır. **Açılışı Ölç** `measure_performance launch`, **Kaydırmayı Ölç** de `measure_performance scroll`'dur; bir ajanın çağırdığı gibi, varsayılanlarıyla: uygulama yeniden başlar ve çalıştırma diğer hepsiyle birlikte saklanır. Ölçüm sürerken pencerenin görüntüsü "Ölçüm sürerken duraklatıldı" yazısının altında durur ve bir dokunuş hiçbir yere gitmez; ölçüm bittiğinde ya da başarısız olduğunda görüntü geri gelir, böylece çalıştırmanın arkasında bir yansıtma olmaz. **Gösterge Panelini Aç**, saklanan tüm çalıştırmaların sayfasını yazar ve açar. Bir ölçüm sürerken okumalar durur, çünkü ölçümün saydığını sıfırlarlardı. Bir ölçüm cihazı bir ajanın oturumu gibi tutar ve cihazı başka bir şey tutarken adıyla reddedilir. Sisteme ait olan, örneğin bir ana ekran, ölçülmez.

## Bir flow kaydetmek

**Flow'u Kayda Al** (⌥⌘T), bir kişinin pencerede yaptığını bir flow olarak, yani `run_flow run`'ın yeniden oynattığı dosya olarak yazar. **Flow'lar** paneli cihazın yanında açılır ve her adımı yazıldıkça listeler. İkinci bir basış kaydı durdurur ve Masaüstüne `<device> <date>.flow` olarak kaydeder; pencereyi kapatmak da bir film için olduğu gibi aynısını yapar.

Bir kişinin ne demek istediğini, yerle değil öğeyle yazar. Her tıklama, `run_flow record`'un kuralıyla, bir aracın o tıklamanın indiği ekranda kullanacağı seçiciyle adlandırılır; böylece bir cihazda yapılan bir flow, seçicinin tuttuğu her yerde aynı uygulamanın başka bir cihazında çalışır.

| pencerede                                                                                           | dosyada                                                                                                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| bir tıklama                                                                                         | `tap id=submit`                                                                                                                                                                                                                                                       |
| çift tıklama                                                                                        | `double_tap id=submit`                                                                                                                                                                                                                                                |
| basılı tutma, sağ tıklama                                                                           | `long_press id=submit`; olağan 0,8 s değilse `durationMs` ile                                                                                                                                                                                                         |
| sürükleme, tekerlek, iki parmak                                                                     | `swipe up`; hedef yalnızca ekranın ortasından yapılan bir kaydırmanın başka bir şeyi hareket ettireceği yerde eklenir. Bir tekerleğin çentikleri tek bir kaydırmadır. Bir sonraki tıklanana ulaşan kaydırmalar `scroll_to` olur, bu da her ekran boyutunda geçerlidir |
| yazma, yapıştırma                                                                                   | `type "Ada"`; alan boşsa `replace` ile, çünkü kastedilen alanın bunu söylemesidir; Return ile bittiyse `submit` ile. Delete bir harfi geri alır                                                                                                                       |
| bir parola alanına yazma                                                                            | `type "${PASSWORD_INPUT}"` ve `secret PASSWORD_INPUT`: metin ne dosyaya ne de diskteki kayda ulaşır                                                                                                                                                                   |
| hiçbir okumanın alan göstermediği yere yazma                                                        | `type "${TYPED}"` ve pencere bunu söyler: böyle bir alan bir parola alanı olabilir                                                                                                                                                                                    |
| cihazın kendi klavyesine tıklamalar                                                                 | dokunuş yok: alanın son metninin bir `type`'ı, alandan okunarak; parola alanında ise adı                                                                                                                                                                              |
| Ana Ekran, Geri, bir düğme, bir tuş                                                                 | `press_key home`; basılı tutulan bir tuş `count` olur                                                                                                                                                                                                                 |
| Uygulamalar panelinde Aç ve Kapat                                                                   | `launch`, `stop`                                                                                                                                                                                                                                                      |
| hiçbir eksen boyunca olmayan ya da basılı tutmadan sonraki sürükleme                                | `drag id=card to="540,1700" holdMs=600 durationMs=400 screen=1080x2400 !coordinates`: bırakıldığı yer bir noktadır, çünkü orada duran taşınan şey olabilir                                                                                                            |
| Sola Döndür, Sağa Döndür                                                                            | uygulama onunla döndüğünde `setting orientation landscape_left`                                                                                                                                                                                                       |
| Bildirim panelinde bir gönderme, Bağlantılar panelinde bir bağlantı, Cihaz panelinde bir değişiklik | bir ajanın aynı işlemi çağırmasının yazdığı adım: `push alert title="Order 42"`, `open_link`, `setting`; yazılmakta olanın ardından                                                                                                                                   |

Önde bir kişinin kendi uygulaması varsa flow `launch` ile başlar; bu, uygulamayı öne getirir ve hiçbir şeyi yeniden başlatmaz, böylece başka bir cihazın oraya varmanın bir yolu olur. Bir kayıt uygulamanın bulunduğu yerde başlar: uygulamanın derinlerindeki bir ekrandaysa yeniden oynatma da orada başlamalıdır.

Bir kayıt söylemeden hiçbir şeyi atlamaz. Adımı olmayan şey (bir kıstırma, hiçbir eksen boyunca olmayan bir tekerlek hareketi, Hızlı Ayarlar, Page Up ve benzerleri, kaldırılan bir uygulama) o anda pencerede söylenir ve `unrecorded` olarak yazılır; bu, bir yeniden oynatmayı onsuz sürdürmek yerine orada durdurur. Hiçbir şeyin adlandırmadığı bir yer ya da kenardan gelen bir parmak koordinat olarak yazılır, geçerli olduğu ekran boyutuyla `!coordinates` olarak işaretlenir ve pencere bunu söyler. İkisi de nedenleriyle panelin listesinde durur. Bir ölçüm uygulamayı yeniden başlatır, bu yüzden bir kayıt sürerken adıyla reddedilir.

**Bir tıklamanın kastettiği ekran.** Bir tıklama, tıklamadan hemen önceki ekrana göre adlandırılır. Pencere bir tıklamayı duyduğunda cihaz çoktan tepki vermeye başlamıştır. Bu yüzden bir kayıt sürerken ya da panel açıkken ekran, dokunuşların yanında sürekli okunur: bir dokunuş, buradaki herhangi bir şey onu duymadan önce cihaza yola çıkmıştır; parmak basılıyken ya da sonraki 100 ms boyunca hiçbir okuma başlamaz ve bir okuma zamanın en çok yarısını alır. Bir tıklama son girdiden bu yana en yeni okumayı, yoksa sürmekte olanı alır. İmleci üzerinde tutmak cihaza hiçbir şey sormaz. İkisi de kullanımda değilken, yayın kapalıyken ya da bir ölçüm sürerken hiçbir şey okunmaz. Böyle bir okuma bir bakıştır: bir araç için `tree`'nin yaptığı gibi, karanlık bir ekranı uyandırmaz ve kilit açmaz.

**İmlecin altında.** Flow'lar paneli açıkken cihazın üzerindeki imleç, altındaki öğeyi görüntü üzerinde işaretleyerek gösterir: rolünü, sözlerini, ref'ini ve id'sini, oraya bir tıklamanın ne yazacağını ve `check_screen`'in kontrastı hakkında ne dediğini; bu, ekran başına bir kez okunur. Bir denetim imlecin durmasını bekler, bir simulator'ın runner'ını başlatabilir ve panel, bitene kadar okuduğunu söyler. Bir kayıt sırasında hiçbir denetim çalışmaz, çünkü bir denetimin arkasında bekleyen bir okuma, adlandıracağı tıklamadan sonra gelirdi; panel bunu söyler. Cihazdaki bir tıklamanın ne yapacağı orada seçilir: cihaza **Dokunur**, öğenin seçicisini **Kopyalar** ya da kayda bir doğrulama ekleyen ve hiçbir şeye dokunmayan **Doğrular**: `assert id=result check=text equals="Sent: Ada"` ya da öğeyi sözleri adlandırıyorsa `assert text="Bilgiler"`.

**Bir adımı adlandırmak.** Panelin listesinde tıklanan bir adım, listenin altındaki bir alanda `checkout.submit` gibi bir ad alır: bir ölçüm, adımın sayılarını o adla saklar, adım nereye taşınırsa taşınsın (bkz. [Ölçülen ve kapıyla denetlenen bir yolculuk](../guides/flows.tr.md#ölçülen-ve-kapıyla-denetlenen-bir-yolculuk)). Bir kayıt sürerken ad, kaydedilen adıma yazılır; kayıt kaydedildikten sonra ise dosyada o adımın satırına, `as=checkout.submit` olarak; diğer her satır olduğu gibi kalır. Bir ad, bir çalıştırmanın denetlediği gibi, flow'un tamamında, çalıştırdığı dosyalar, setup'ı ve teardown'ı da sayılarak denetlenir: ad olmayan ya da başka bir adımın taşıdığı bir ad, nedeni söylenerek reddedilir ve hiçbir şey yazılmaz. Boş bir ad, adımın adını kaldırır.

Kayıt, `run_flow`'un tuttuğu kayıttır, cihaz başına bir dosya. Bu yüzden bir ajandan ya da komut satırından gelen `run_flow record` bir kişinin tıklamalarını da alır, bir pencerenin kaydı da bir ajanın çağrılarını alır; her biri geldiği sırayla. Bir flow'un `stop` ve `save`'i ikisinde de çalışır.

## Hub

`appdyno hub`, `--focus` ve `--allow-devices` bayraklarını `mirror` gibi alan tek bir penceredir: bu Mac'in ulaşabildiği her cihaz bir kenar çubuğunda, önce telefonlar, sonra bir simulator ve bir emulator bölümü; her bölümde önce çalışanlar, altında kapalı olanların her biri Başlat düğmesiyle; seçilen cihaz da yanında canlıdır ve orada denetlenir. Sekizden fazla cihazı olan bir bölüm başlığından katlanır ve bıraktığınız gibi kalır. Xcode ya da Android'in araçları bir türü listeleyemediğinde, örneğin Xcode seçili değilken, lisansı kabul edilmemişken ya da hiç runtime kurulu değilken, o bölüm nedenini ve ne yapılacağını söyler. Yalnızca pencerede duran yayın yapar ve bir telefon yalnızca bir kişi onu seçtiğinde başlar: zaten çalışan bir simulator ya da emulator hemen görünebilir ve hiçbir seçim bir açılıştan diğerine saklanmaz. Araç çubuğu sistemin kendi araç çubuğudur; kendi penceresindekiyle aynı denetimleri taşır ve yalnızca o cihazda olanları. Denetçi bir tık uzaklıktadır, önce Performans. Arama katlanmış olanları da kapsar. Hub sanal olanları başlatır ve durdurur, bu Mac'te kurulu olandan yeni bir simulator ya da emulator oluşturur: penceresi açılırken neyin oluşturulabileceğini sorar, her sistem için yalnızca onun çalıştırdığı modelleri sunar, bir hata olursa bunu kendi içinde söyler, oluşturulanı başlatır ve seçer. Gösterilecek bir şey olmayan yerde sıradaki adımı söyler.

Cihazların altındaki **Yapay Zekâ İstemcileri**, `appdyno install`'ın bildiği her MCP istemcisini gerçek durumuyla listeler. Bağlı sözünü yalnızca gerçek bir çağrı kazandırır: sunucu her istemcinin adını, sürümünü, giriş yolunu ve son çağrısını tutar, gönderdiği hiçbir şeyi tutmaz. Ekle ve Kaldır önce satırların tam halini gösterir ve ikinci bir tıklama ister; Geri Al da o tek girdiyi geri alır. Test Et, bir girdinin çalıştırdığını araç listesine kadar çalıştırır ve başarısız olursa ne yapılacağını söyler; hiçbir araç çağırmaz. Tarayıcıdaki bir istemci için `appdyno mcp --http`'yi, hub ile biten bir süreçte, token istenene kadar gizli olarak başlatır ve durdurur. Bkz. [İstemci bağlamak](../guides/clients.tr.md).

Yapay Zekâ İstemcileri'nin altındaki **Yardım** ya da command-? ağ gerektirmez. appdyno'nun ne olduğunu söyler, en son önde olan cihaz ve uygulamayla doldurulmuş, hedefe göre istemler sunar, her biri cihaza ne yaptığını söyler; her panelin ve sayının ne anlama geldiğini anlatır ve `doctor`'ı çalıştırır. Bir flow'u test etme, neden yavaşladığını bulma ve iki derlemeyi karşılaştırma istemleri, Hedefler'i açan Hedefi İzle'yi de sunar. Uygulama, Performans panelinin en son adını verdiği uygulamadır; bu yüzden bir sistem uygulaması ya da bir simulator'da yayını başladıktan sonra açılan bir uygulama, `my app` diyen bir istem bırakır. Yardım, Yapay Zekâ İstemcileri gibi, bir cihazın duracağı yerde durur, bu yüzden cihazın yayını biter ve bir cihaz seçilene kadar Denetçi kapanır. Yardım görünürken istemci listesi her 2 s'de bir okunur, görünmezken hiçbir şey çalışmaz.

Diğer Denetimler menüsünde, bir satırın menüsünde ya da shift-command-N ile bulunan **Yeni Pencerede Aç**, bir cihaza kendi penceresini verir; bu, `appdyno mirror`'ın aynı kodla açtığı penceredir: hub onun orada olduğunu gösterir ve onu kapatabilir. Ölen bir görüntüleyici içinde duranı da götürür ve hub onu sahip olduğu cihazla geri getirir. Bir dakikada üç kez geri gelir ve dördüncüsünde durur.

### Telefon Bağla

Hub'ın gösterecek bir şeyi olmadığında yerinde Telefon Bağla durur ve kenar çubuğundaki satırı ona sonra da ulaşılabilmesini sağlar. Hiçbir şeyi bekletmez: o görünürken hub'ın diğer her bölümü açık kalır.

Elinizdeki telefonu kendisi bulur. Mac'in USB kaydı, telefon neye izin verirse versin, takılı olanı kimin yaptığını söyler ve telefona hiçbir şey sormaz: USB hata ayıklaması kapalı bir Android, adb'nin ondan haberi olmadan önce oradadır. Bu yüzden adb yalnızca elde bir Android varken, Google'ın koşulları gösterildikten sonra istenir; Xcode ise yalnızca bir iPhone varken. USB'de hiçbir şey yoksa bunu açıkça söyler; yalnızca şarj eden bir kablonun hiçbir şey göstermediğini ve başka bir kablo denenmesini de söyler.

Geçerli adım kısa bir cümle ve bir diyagramdır ve telefonun durumu değiştikçe ilerler:

| Telefon | Adımlar                                                                            | Nasıl ilerler                                                                                                                                                                                                    |
| ------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android | adb'yi edinin                                                                      | `doctor` adb'yi bulur                                                                                                                                                                                            |
|         | Geliştirici seçenekleri, USB hata ayıklama                                         | adb telefondan haberdar olur. Bir Mac'ten bakınca bu ikisi tek bir durumdur, bu yüzden bir kişi aralarında İleri ile geçer                                                                                       |
|         | USB hata ayıklamaya izin verin                                                     | adb'nin durumu `unauthorized`'dan `device`'a geçer                                                                                                                                                               |
| Xiaomi  | USB hata ayıklama (Güvenlik ayarları), USB üzerinden yükleme                       | `persist.security.adbinput` ve `adbinstall` `1` olarak okunur. İkisi de telefonu bekletmez: öyle okunmadıkları yerde bir kişi İleri ile geçer                                                                    |
| iPhone  | Xcode'u edinin, Güvenin, Geliştirici Modu                                          | `devicectl`'ın eşleştirme ve Geliştirici Modu durumu                                                                                                                                                             |
|         | Runner'ı İmzalayın                                                                 | bu Mac'te telefon için Runner'ı Derle ya da bir oturumla imzalanmış bir runner: Xcode birden çok ekip tutuyorsa önce bir kişi burada birini seçer, hiç tutmuyorsa adım Xcode'a bir Apple kimliği eklemeyi söyler |
|         | Geliştiriciye Güvenin, yalnızca telefon bir runner'ı bunun için reddettikten sonra | runner yanıt verir                                                                                                                                                                                               |

Derleme numarasının yeri Samsung, Xiaomi ve Pixel için adıyla söylenir; başka bir üreticinin telefonunda nerede olabileceği söylenir. Geliştirici Modu, öncesinde telefonun yeniden başlayacağını söyler. Bir kilit ya da karanlık bir ekran yalnızca telefon okunabildiğinde söylenir. Bu Mac'e izin vermemiş bir telefonda hiçbir şey okunamaz, bu yüzden o adım telefonu uyandırmayı söyler. Bir runner'ın neye ihtiyacı olduğu, yanında Runner'ı Derle ile, `doctor`'dan gelir; onu imzalayan ekip de: Bu Ekibi Kullan, `appdyno ios team` gibi seçileni saklar.

Bu yer gösterilirken, sahnede hiçbir cihaz yokken hazır hale gelen bir telefon kendiliğinden açılır. Sahne, neyin deneneceğine dair tek bir cümleye yer açar, Yapay Zekâ İstemcileri bir tık uzaklıktadır; cümle 12 s sonra kendiliğinden gider. Bir kişi başka bir yerdeyken hazır hale gelen bir telefon satırını alır ve hiçbir şey kıpırdamaz; iki telefondan ilki açılır, ikincisi satırını alır. Baştan beri hazır olan bir telefon, diğer her telefon gibi satırını ya da Aç'ı bekler: bir telefona yalnızca bir kişi onunla çalıştığında ya da onu seçtiğinde dokunulur. Sizi Bekleyenler altındaki bir telefon burada, kendi adımında açılır. Bu yer görünürken telefon her 3 s'de bir okunur, görünmezken hiçbir şey okunmaz.

### Hedefler

Telefon Bağla'nın altındaki **Hedefler**, bir kişinin bir cihazda baştan sona izlediği bir hedeftir: Bir hatayı yeniden oluştur, Bu değişiklik yavaşlattı mı ve Bu flow'u bir regresyon testine dönüştür; bir ajanın MCP istemleri olarak istediği üç hedef (bkz. [İstemci bağlamak](../guides/clients.tr.md)). Bir kart, hedefini en son seçilen ve bu pencerede çalışan cihazda, en son önde olan uygulamayla açar. Bir yavaşlama bir açılışla, ekrandaki listenin kaydırılmasıyla ya da bir flow dosyasıyla ölçülür; bir regresyon testi de kişinin seçtiği bir flow dosyasından yapılır. Ardından cihaz, hedefin adımları yanında olarak durur.

Bir adım, bir ajanınki gibi, cihazda ve hedefin klasöründe olanla işaretlenir, asla bir tıklamayla değil: hedef başladıktan sonra yeniden başlatılan uygulama, çalışan bir uçuş kaydedici, açık bir kayıt, bir flow olarak okunan bir dosya. Yapılmamış ilk adım, şimdi yapılacak olandır; nedeni ve adlandırdığı şeyin bu tür bir cihazdaki bir çalıştırmasının [Araçlar nasıl test edildi](tools-tested.tr.md) sayfasında tarihiyle yazılı olup olmadığı ya da yalnızca desteklendiği yanında yazar. Hub'ın yapabildiği bir adımın onu, bir ajana verilen çağrılarla, cihazın penceresinden yapan bir düğmesi vardır: Yeniden Başlat, Uçuş Kaydediciyi Aç, Oldu, Bir Daha Çalıştır, İncele ve Paylaş, Karşılaştır, Nedenini Bul ve İki Kez Çalıştır. Kayda Al ve Adımları Kaydet, Flow'lar panelinin kendi Kayda Al'ıdır; Kalsınlar, Böyle Kalsın ve Kopyala bir kişinin sözüdür, Kopyala da CI komutunu, deponun en üstünden çalıştığı gibi, panoya alır. İncele ve Paylaş, bir yeniden üretme klasöründe `record_session` `write`'ın yaptığı gibi klasörün sayfasını yazar ve onu Paylaş'ıyla açar. Bir adımın düğmesine tıklamak, çağrılarının kaybettireceğine bir evet değildir: Bir Daha Çalıştır ya da İki Kez Çalıştır'ın çalıştırdığı bir flow'un `fresh clear`'ı pencerenin kendi sorusuyla, Bir Kez İzin Ver ya da Reddet diye sorulur; bir hayır, ya da 2 dakikada yanıt gelmemesi hiçbir şeyi silmez, adımı orada durdurur ve bunu söyler; böyle reddedilen bir çalıştırma hedefin bir yeniden oynatması ya da bir geçişi sayılmaz. Bir cihazda aynı anda bir adım yapılır, süren adım bunu söyler, ve uygulamasız açılan bir hedef, kişinin kendi uygulamasıysa öndekini alır. Denetçi'nin bir panelinde üzerinde çalışılan bir adımın ayrıca, Yaptığınızı kaydedin için Flow'ları Aç gibi, o paneli açan bir düğmesi vardır; adımlar herhangi bir sırayla yapılır. Cihazda bir hatayı yeniden üreten bir hedef açıkken ve henüz `repro.flow`'u yokken, Flow'lar panelinin Durdur'u kaydı oraya kaydeder ve bunu çubukta söyler; kaydettiği başka her kayıt Masaüstü'ne gider ve hiçbirinin üzerine yazılmaz. Cihazda bir hedef açıkken kenar çubuğunda seçilen bir yer, cihazın akışını yerin arkasında çalışır bırakır; böylece hedefin uçuş kaydedicisi ve kaydı sürer, cihaz da bırakıldığı gibi geri gelir. Başka bir cihaz seçmek ya da pencereyi kapatmak bunları bitirir; pencerenin kapanışının durdurduğu bir kayıt Masaüstü'ne kaydedilir, asla `repro.flow` olarak değil. Bir adımdan ne çıktığı, yeniden oynatmada oluşmayan bir hata gibi, altında durur. Bir cihazda, kim açmış olursa olsun, aynı anda bir hedef açıktır; böylece bir kişi bir ajanın adımlarının işaretlendiğini, bir ajan da bir kişininkileri görür. Başka bir hedefin üzerine istenen bir kart hangisinin açık olduğunu söyler, onu kapatıp bunu açmayı önerir. Hedefi Kapat onu kapatır ve adımının bu pencerede açtığı uçuş kaydediciyi kapatır; Klasörü Göster, bir adım oraya yazdıktan sonra klasörünü açar. Bir hedefin adımları görünürken 2 s'de bir okunur, görünmediklerinde hiçbir şey okunmaz.

### Hub'daki araçlar

Araçlar, appdyno'nun bir terminalde yaptığını çalıştırır; her satır komutun kendisidir ve hub onu bir terminalin çalıştıracağı gibi çalıştırır; aynı işi yapan ikinci bir kod yoktur. Bir pencerenin gönderdiği hiçbir şey kendi başına komut olmaz. Bir satır, cihazı, ne kadar sürdüğü ve sayfasıyla birlikte bir kişiye yönelik bir cümleyle biter. Komut ve söylediği her şey Ayrıntıları Göster'in arkasında durur, böylece hiçbir cihaz kimliği ya da geçici yol araya girmez. Bir uygulaması, cihazı ya da klasörü eksik olan satır soluk durur ve eksik olan en üstte bir kez söylenir. Durdur, komutun başlattığı her şeye Ctrl-C gönderir, böylece bir uçuş kaydedici tuttuğunu kaydeder, bir test çalıştırması da cihazlarında değiştirdiğini geri koyar. Ona yalnızca Ctrl-C ulaşır, çünkü ikinci bir sinyal değişiklikleri geri koyan işe de ulaşırdı; bitirilmeden önce kendi yoluyla bitmek için 25 saniyesi vardır. Hub'ı altında kapanan bir komutun da öyle. Kapının satırı, kapının çıkış koduna göre değil yazdırdığına göre davranır; çıkış kodu bir gerileme, karar veremediği bir değişiklik ve çok az örnek için aynı biçimde 1'dir: bir gerileme kırmızı, karar veremediği turuncu, yalnızca net bir yanıt yeşildir. Çalıştırması eksik bir baseline kaydedilir ve bunu söyler.

| Hub'da                                                         | Komut                                                                                                                                |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Baseline Olarak Kaydet, Baseline ile Karşılaştır, Nedenini Bul | `perf baseline`, `perf compare`, `perf why`                                                                                          |
| Her Şeyi Ölç                                                   | `perf survey`                                                                                                                        |
| Flow'ları Çalıştır                                             | `test`, çıktıları seçilen klasöre                                                                                                    |
| Pool'u Başlat, Pool'u Kapat                                    | `pool up --ios N --android M`, pool'da hiç olmayan bir tür için `--from` ile, `pool down`                                            |
| Pool'u Kaldır, sayfasındaki evetten sonra                      | `pool remove --yes`                                                                                                                  |
| Flow'ları Lane'lerde Çalıştır, sayfasının istediği gibi        | `test --parallel`, `--device pool:ios:N` ya da işaretlenen her cihazla, `--each-device`, `--shard`, `--measure`                      |
| Zaman Çizelgesi, Uçuş Kaydedici                                | `timeline`, `flight`                                                                                                                 |
| Etrafında Ölç, Durdur'a dek                                    | `measure --until-stopped`, klasörü durum klasöründe: kendi testlerinizi nerede çalıştırıyorsanız orada çalışır                       |
| Gösterge Paneli                                                | `perf dashboard` ve açılır                                                                                                           |
| İz Araçlarını Al, uygulamanın dışında, adb'yi edinin           | `tools install`, `tools install adb --accept-license`                                                                                |
| Telefon Bağla içinde Wi-Fi için Eşleştir, Eşleştirmeyi Unut    | `pair`, `pair --forget`                                                                                                              |
| Tüm Yapay Zekâ İstemcilerine Ekle                              | önce `install --dry-run`, sonra `install --yes`                                                                                      |
| PATH'e Ekle, PATH'ten Çıkar                                    | `path`, `path --remove`, yalnızca uygulamadan                                                                                        |
| Güncellemeleri Denetle, Güncelle                               | `update --check`, `update`                                                                                                           |
| Telefon Bağla içinde Bu Ekibi Kullan                           | `ios team <id>`                                                                                                                      |
| Telefon Bağla içinde Runner'ı Derle                            | `ios build`                                                                                                                          |
| Bir çalıştırmanın sayfasında Yeniden Çalıştır, Paylaş…         | sayfanın seçilen dosya için gösterdiği komut, `appdyno-again` içine; işaretlenenlerle `test share --zip`, bu Mac'in geçici klasörüne |
| Yardım içinde Bir Sorun Bildir…                                | `record-session bug write`                                                                                                           |

Etrafında Ölç cihaza hiçbir şey koymaz ve Durdur'da sayfasını açar: bu arada uygulamanın ne yaptığı, crash'leri ve kendi log'unun işaretledikleri. Android'de Araçlar'ı göstermek seçili cihazın canlı görüntüsünü bitirir; cihazda açık ve boşta kalan appdyno ajanı, UI testlerinin kendileri için gerek duyduğu cihazın tek UI otomasyonunu yaklaşık 3 sn sonra bırakır (bir emulator'da 2.8 ve 2.9 s): testleri bundan sonra başlatın ve cihazı ancak Durdur'dan sonra yeniden gösterin. Ya da runner'ın yazdığı case'leri de okuyan `appdyno measure -- <command>` ile bir terminalden ölçün.

Araçlar'daki Pool, appdyno'nun lane'ler için kendi simulator'ları ve emulator'larıdır (bkz. [Pool](../guides/flows.tr.md#pool)); `pool status`'un söylediği gibi gösterilir: her cihaz, çalışıyor ya da kapalı, boşta ya da kimin tuttuğu, sırada kimin beklediği, bu Mac'in boş belleği, yükü ve çekirdekleri. Xcode'un ve `xcrun simctl list`'in pool'un simulator'larını `appdyno-pool-N` olarak gösterdiğini söyler. Araçlar görünürken pool 2 s'de bir okunur, görünmediğinde hiçbir şey okunmaz. Başlat her türü yanındaki sayıya getirir; bu sayı, bir kişi değiştirmedikçe pool'da olan bir tür için çalışanlardan bir fazla, olmayan bir tür için sıfır, hiç cihazı olmayan bir pool için de bir simulator'dır. Pool'da hiç olmayan bir tür için yanındaki menüde seçili, kapalı simulator ya da emulator kopyalanır; son seçilen cihaz öyleyse odur. Bu Mac'in yeri aşıldığında satır sayıları söyler, Yine de Başlat `--force` ekler. Kaldır önce sorar: bir sayfa kaç cihazın, uygulamalarının tuttuklarıyla birlikte gideceğini söyler ve `pool remove --yes`'i yalnızca o sayfanın Kaldır'ı çalıştırır; hub'da ya da MCP üzerinden başka hiçbir şey pool'u kaldırmaz. Flow'ları Lane'lerde Çalıştır bir sayfada sorar: klasör, pool'un simulator'larında ya da emulator'larında, sahip olduğu kadar ya da daha az lane, ya da işaretlenen çalışan cihazlarda, istenirse her dosya her cihazda, bir shard ve lane'lerden sonra ölçülen `perf` etiketli dosyalar. Çalışırken her lane'in en yeni satırı cihazının altında durur; pool'un bir lane'i bir cihaz kiralayana dek numarasıyla görünür. Sonda her lane'in başlatılma süresi ve host'un en düşük boş belleği gelir, çalıştırmanın sayfası da geçse de kalsa da çalıştırma sayfasında açılır.

Hub'ın başka yerlerinde: Doktor Yardım'dadır; kenar çubuğunda `devices`, Yeni Simulator…, Yeni Emulator… ve emulator ya da imaj yoksa önce sorup Google'ın emulator'ını ve bir imajı indiren Bir Android Emulator'ı Oluştur ile `manage_simulator` `create`'in yaptığı gibi yeni bir simulator ya da emulator oluşturma ve birini başlatıp kapatma vardır; Yapay Zekâ İstemcileri'nde de `mcp --http` ve her istemcinin `install`'ı vardır.

CI ya da betikler için oldukları ya da bir oturuma ait oldukları için bilerek dışarıda bırakılanlar:

| Dışarıda bırakılan                                                                                                               | Neden                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `bench`                                                                                                                          | Boşta duran bir makinede bir sürücüyü diğerlerine karşı zamanlar: bu projenin kendi sayıları için                                               |
| `perf comment`                                                                                                                   | Bir CI'ın göndermesi için Markdown yazar                                                                                                        |
| `perf budget`                                                                                                                    | Bütçeler kodla birlikte tutulan bir dosyadır ve `perf compare` onu okur                                                                         |
| `perf reference`                                                                                                                 | Baseline'ın build'inin cihaza geri kurulmasını gerektirir: bir betiğin adımı                                                                    |
| `perf functions`                                                                                                                 | Saklanmış iki profil kimliği alır; bir kişinin burada bunların listesi yoktur                                                                   |
| `perf prune`                                                                                                                     | Saklanan trace'ler kendiliğinden budanır                                                                                                        |
| `record-session report`                                                                                                          | Bir oturumun kendi adımlarından yazılır, bu yüzden bir ajana aittir. Zaman Çizelgesi, Uçuş Kaydedici ve Gösterge Paneli kendi sayfalarını yazar |
| stdio üzerinden `mcp`                                                                                                            | Bir istemcinin kendisi için başlattığı                                                                                                          |
| `version`                                                                                                                        | `update --check` bunu söyler                                                                                                                    |
| `--junit`, `--format`, `--retries`, `--tag`, `--env-file`, `--param`, `--share`, `--measurements` ve `--allow-*` gibi seçenekler | Bir pipeline içindir ve her birinin burada mantıklı tek bir varsayılanı vardır                                                                  |
| `tap-screen` ya da `read-screen` gibi tek işlemler                                                                               | Cihazın penceresi bunları elle, bir istemci de araçlarıyla yapar                                                                                |

## İki cihaz

Bir ajanın tuttuğu bir cihaz, hub'ın kenar çubuğundaki satırında, istemcisinin `use_device` `as` ile verdiği adla işaretlenir: **android adıyla tutuluyor**, birden çok cihaz tuttuğunda çağrılarının çalıştığı cihaz için de **ios adıyla tutuluyor, varsayılan**; başka bir komutun tuttuğu bir cihaz hangisinin tuttuğunu söyler: **appdyno test tutuyor**. **Pencere**, **Yan Yana**, hub dışında bir ajanın ya da başka bir komutun tuttuğu her çalışan cihazı, en çok 4 tanesini, kendi penceresinde açar ve ekran boyunca yan yana dizer; birinde zaten açık olan bir pencere yerinde yeniden açılır. Hiçbir dokunuşu yansıtmaz: her pencere kendi başına kullanılır.

Hub'ın kenar çubuğundaki bir satırda bulunan **Bunun Yanında Göster**, penceresini iki cihaz arasında böler: bir iPhone ve bir Android telefon ya da iki cihazın her birinde bir build. `appdyno mirror --device A --device B --pair`, aynısını tek bir süreçten yan yana iki pencere olarak açar. Birini kapatmak diğerini tek başına bırakır. İkisinden birinde zaten açık olan bir pencere önce kapanır.

İki pencereden birindeki bir dokunuş ikisine de gider. Ne kastettiği inmeden önceki haliyle okunsun diye iki ekranın da okunmasını bekler, sonra ikisine birden aynı anda gider. **İkisine de**'nin bedeli bu beklemedir: bir okuma bir simulator'da ve bir Android emulator'ında 30 ile 60 ms sürdü, iki telefonda ise bekleme, 150 ile 250 ms'ye varır. Diğer cihazda, id'ye ya da sözlere göre aynı şeye gider ve aynı biçimde adlandırılanlar arasından aynısına; çünkü iki cihazda bir şey nadiren aynı yerdedir. Adı olan hiçbir şeyin üstünde olmayan bir parmak aynı yere gider ve bir sürükleme indiği yerden uzunluğunu korur. Tuşlar, metin ve pencerenin cihaz denetimleri ikisine de gider.

Her cihaz bir dokunuşun nereye gittiğini ve ona ne olduğunu söyler. Alt başlık, cihazın çevresinde vurgu renginde bir kenarla **İkisine de** ya da bağlantı denetimi kapalıysa **Yalnızca burada** der ve bir halka bir dokunuşun her ekranda nereye indiğini gösterir. Başarısız olduğu yerde cihazın kenarı kırmızıya döner ve alt başlık, bir dokunuş yerine ulaşana kadar nedenini söyler: o cihazda öyle bir şey yoksa "Burada Send yok" ve başka hiçbir şeye dokunulmaz, "iPhone 17 Pro canlı değil", "Dokunuş yerine ulaşmadı". Böyle bir şeyin üstünde başlayan bir sürükleme aynı yerden sürer, çünkü tek bir şeyi kastetmez. Çubuğu bir tarafı anlatan hub penceresinde her görüntü, altında kimin olduğunu ve bir dokunuşun nereye gittiğini ya da neyin başarısız olduğunu kırmızıyla söyler, kenar çubuğu da çubuğu açık olan cihazı seçer.

Performans'taki **Yolculuğu Ölç…**, bir flow'u `iterations` ile `run_flow` `run`'ın yaptığı gibi ölçer: ilk çalıştırma dışarıda bırakılır, beşi saklanır, aynı depoda: `compare_performance` onu kapıdan geçirir ve dashboard onu diğer her cihazın yanında gösterir. Uygulama adı vermeyen bir flow öndeki uygulamanızı alır, böylece iki kimlik altındaki build'ler tek bir dosyayı çalıştırabilir. İki pencerede önce bir cihazda sonra diğerinde çalışır, çünkü ikisi aynı anda birbirine yük bindirirdi; bu arada dokunuşlar kendi pencerelerinde kalır. Her pencere sonra durumunu söyler: "97 % slower, 1641 ms there" ve en çok değişen adım, kapının sırayla ölçülen iki koşul için kullandığı sıra testi ve tabana göre; ya da "Belirgin fark yok". Her adımın sayıları satırın araç ipucundadır. Yolculuğun başarısız olduğu pencere bunu kırmızıyla söyler, diğerinin karşılaştıracak bir şeyi yoktur.

Tek bir pencerede yolculuğun satırı, kapının ondan ne çıkardığını üç renkten biriyle söyler: yeşil **Gerileme yok**, kırmızı **Gerileme bulundu** ya da turuncu **Karar verilemedi** ve nedeni: yoğunluk altında ya da yansıtma açıkken ölçüldü, ölçümleri karar verilemeyecek kadar örtüşüyor, örnek çok az, flow'un adımları baseline'dan bu yana değişti, geçerli olmayan bir baseline ya da henüz hiç yok. Pencerenin kendi görüntüsü ölçüm sürerken durur; bu yüzden kapı, orada görülen bir değişikliği `appdyno test --measure`'ün ya da bir ajanın `run_flow`'unun gördüğü bir değişiklik gibi değerlendirir. Bir kez ölçülür. Daha çok örneğin karar verdireceği yerde **Yeniden Ölç** onu bir kez daha ölçer ve iki turu birlikte değerlendirir, `run_flow` `remeasure`'ın tek bir çağrıda yaptığı gibi; bir tur için sunulur, hiçbir örneğin karar verdirmeyeceği yerde, açık bir yansıtma da dahil, sunulmaz.

## İmleç ve trackpad

| pencerede                        | cihazda                                                                                         |
| -------------------------------- | ----------------------------------------------------------------------------------------------- |
| tıklama, sürükleme, çift tıklama | dokunma, kaydırma, çift dokunma                                                                 |
| basılı tutma                     | basılı tutulduğu sürece bir uzun basış                                                          |
| sağ tıklama                      | bir ajanınki gibi 0,8 s'lik bir uzun basış; çerçevenin üstünde ya da yanında, Cihaz menüsü      |
| kaydırma tekerleği, iki parmak   | tek parmakla sürükleme: cihaz bir parmakla olduğu gibi kayar ve süzülmeyi cihazın kendisi yapar |
| trackpad'de kıstırma             | imlecin iki yanında iki parmak                                                                  |
| çerçeveden bir sürükleme         | dışarıdan gelen bir parmak gibi ekranın kenarından başlar: her sistemin kenar hareketleri       |

Bir nokta imlecin dokunduğu yeri gösterir, kıstırmada iki nokta. Çerçeve yokken görüntünün en dıştaki pikselinden bir sürükleme, çerçeveden yapılanla aynı işi yapar.

## Klavye

Bir pencere klavyeyi asla kendiliğinden almaz: ne açılırken, ne yeniden bağlanırken ya da yeniden başlarken, ne de bir ajan onu açtığında.
Klavyeyi bir kişinin tıklaması ya da ilk açılışta `--focus` verir. Klavyesi olmayan bir pencereye ulaşan bir tuş hiçbir
yere gitmez. Bir ajanın açtığı bir pencere de bir kişinin tıklamasına kadar tüm girdiyi tutar ve o tıklama daha öteye gitmez.
Yazılan cihaza ulaşır, başka hiçbir yere değil: ne bir log, ne Etkinlik paneli ne de `record_session` onu tutar. Bir iPhone'da runner, XCTest'in her tuştan tutacağını kapatır, böylece orada da böyledir.

Yazma sistemin kendi metin girişinden geçer, bu yüzden ölü tuş, basılı tutulan bir aksan ve bir giriş yöntemi çalışır. ⌘V, Mac'in metnini aynı yolla, en çok 4.096 karakter gönderir ve bir metni kısa kestiğinde pencere bunu söyler, çünkü uzun bir metin tuş tuş gider. Bir simulator, ABD klavyesinde tuşu olanı tuş olarak, geri kalan her şeyi panosu ve command V ile yazar; bu yüzden bir uygulama Yapıştırmaya İzin Ver diye sorabilir.

Bir iPhone'da yazılan metni runner bir dize olarak gönderir, bu yüzden telefonun klavye düzeni onu değiştirmez. İlk harfler runner'ı başlatır; bu yaklaşık 3 s sürer. Bir metin alanına dokunduktan sonra yazılan harfler, o alan odağı alınca gider; 6 s içinde hiçbir alan onları almazsa atılır ve pencere bunu söyler.

Bir pencere menü çubuğunu ve Dock simgesini bir kişinin ilk tıklamasında alır, daha önce değil: bir ajanın penceresi, biri onu kullanana kadar bir Mac'te hiçbir şeyi değiştirmez.

## Bir cihazı paylaşmak

Bir pencere cihazı sahiplenmez, bu yüzden bir ajan cihazı tutarken de açılır. Kapsülü kimin yönettiğini söyler.
`--no-input` onu yalnızca bakılan bir pencere yapar ve `--allow-devices` geçerlidir.

Hub ve bu Mac'teki her istemci, hangisi önce geldiyse, tek bir ajanda buluşur; hub'da duran bir cihazın penceresini isteyen
bir istemciye pencerenin açık olduğu söylenir. Bu build'ler arasında da geçerlidir: bir güncelleme boyunca açık bırakılan bir hub başlattığı
ajanı korur ve sonradan başlayan, hub kapanana kadar o ajanı kullanır.

Bir kişinin girdisi her zaman kendine ait bir bağlantıdan geçer ve bir ajanın yaptığı işin arkasında
sıraya girmez. `show_mirror status`, bir ajana bir kişinin pencereye en son ne zaman dokunduğunu söyler. Çağrılar geldikçe pencere bir ajanın yönettiğini söyler. Etkinlik paneli her çağrıyı listeler: zaman, araç, ne kadar sürdüğü, sonucu;
yazılan metin uzunluğuyla, gizli değerler gizlenmiş olarak, `record_session`'ın kullandığı kodla. Panel, durum klasöründeki
`activity/<serial>.jsonl` dosyasını okur: soket yok, süreçler arasında.

Yalnızca bir kişinin yanıtlayabileceği bir istem (Face ID, Touch ID, bir parmak izi, bir parola, bir Apple Hesabı ya da bir
Google Hesabı ile giriş, Yapıştırmaya İzin Ver, bir VPN, bir profil, bir satın alma), ekranı okuyan yanıtta söylenir:
`needs a person: Face ID`. Bazıları, her dilde, sistemin kendi görünümlerinin kimliklerinden tanınır: Android'in biyometrik
istemi ve kimlik bilgisi ekranları, cihaza bir hesap ekleyen Google girişi ve iOS Ayarlar'daki Apple Hesabı girişi.
Ötekiler sistem uyarısının sözcüklerinden tanınır: Face ID ve Touch ID adlarından; parola, Yapıştırmaya İzin Ver, VPN, profil ve satın alma yalnızca İngilizce ve Türkçe sözcüklerden, bu yüzden başka bir dilde bunlar hiçbir şey söylemez. Bir uygulamanın kendi çizdiği bir istem, Safari'nin bir profil inmeden önceki istemi gibi, bunlardan değildir. Parolasının
ardında kilitli bir cihaz `DEVICE_LOCKED` ile reddedilir ve kişiye bir parola beklediği söylenir. Kişiye de sorulmadan, her istem için bir kez haber verilir: cihazdaki bir pencere, istem son görüldükten sonra 15 s boyunca bir sesle "Face ID bekliyor" der; pencere yoksa bir bildirim cihazın adını verir. Aynı istem son görülüşünden sonraki bir dakika içinde yeniden görülürse hiçbir şey söylenmez. Sunucudaki `--quiet` ya da hub'ın appdyno menüsündeki Bir Cihaz Sizi Beklediğinde Bildir bunları kapatır; yanıt her iki durumda da aynıdır. `ask_person {reason, timeoutS}`, pencereye bir sesle, Dock'ta bir sıçramayla ve "Bitti" ile bir uyarı bandı koyar, `--silent` ile çalışan bir sunucuda ses ve sıçrama olmadan. Pencere
yoksa bir ses ve elden geldiğince nedeni gösteren bir bildirim verir, böyle bir sunucuda hiçbirini vermez, ve ekranın değişmesini bekler. Beklemeyi kimin bitirdiğini
ya da kimsenin bitirmediğini yanıtlar. Varsayılan olarak 300 s, en çok 3.600 s bekler. Bir istemci bir isteği 60 s'de bitirdiği için MCP üzerinden bir
çağrı başlangıcından sonraki 45 s içinde yanıtlar: hâlâ bekliyorsa `TIMEOUT` ile reddedilir ve isteğin o sürenin geri kalanında durduğunu söyler;
aynı nedenle yapılan `ask_person` hiçbir şeyi yeniden sormadan ya da çalmadan onu beklemeyi sürdürür ve kişinin bu arada yaptığını alır.

Yansıtılan bir cihazda `perf_*`, gürültü işareti `mirrored`'ı alır; bu, yüksek yükün yaptığı gibi bir çalıştırmayı kapının dışında tutar:
bir yayın cihazda bir kodlayıcı çalıştırır.

## Gizlilik: bir pencere ekranın tamamını gösterir

Yansıtma ekranın gösterdiğini gösterir: `record_session` gizli değerlerin üstünü boyar, bir pencere boyamaz. **Ekran Görüntüsünü Kaydet** ve **Ekranı Kayda Al** da boyamaz: kaydettikleri, ekranın o anki halidir, düz alanlardaki parolalar dahil. Ajanın token'ı görüntüleyiciye stdin'i üzerinden gider, asla argümanlarıyla değil.

## Bir telefonun görüntüsünün boyutu

Varsayılan olan `--quality auto`, bir kişiye yetişen en büyük boyutu alır; buna kodlayıcının her hareket dizisinde ne kadar süre aldığına bakarak karar verir. Kodlayıcısı yetişen bir telefon ekranının boyutunda kalır; geride kalan daha küçük bir boyuta geçer ve sonraki yayın oradan başlar. Bir kişinin okuyabileceği en küçük boyutta, ekranın her dp'si için 1,12 piksel görüntüde durur ve cihazın yetişemediğini söyler. Bir boyut yeniden büyüyebilir: 30 s sonra, bir üst boyut için yeterince hızlı üç dizi onu oraya taşır. `--quality high` ve `standard` ekranın boyutunu korur, istenen bir boyut da o boyuttur.

## Belirtilen sınırlar

- Bir iPhone deneyseldir: belgelenmemiş, değişebilecek servislere dayanır.
- Bir iPhone'un kilit ekranı: ona gönderilen bir kaydırma onu açmaz. Pencerenin denetimlerinden Ana Ekran açar.
- Pencere güvenli bir Android penceresinin içeriğini henüz göstermez, çünkü Android 12'den itibaren hiçbir shell ona erişemez: siyahtır, durum çubuğu yine oradadır. Android 12 ve 13'te ya da burada imajı olmayan 10'da çalıştırılmadı.
- Çerçevenin Eylem düğmesi ve Kamera Denetimi çizilir ve hiçbir şey yapmaz: onlara basan bilinen bir girdi yoktur.
- Bir telefonda `auto` ekranın boyutunda başlar ve kodlayıcının geride kaldığını gösteren ilk harekette onu bir kez değiştirir, bu yüzden bir kişi ilk dokunuşlarında görüntünün yeniden başladığını görebilir. `--quality high` ve `standard` ekranın boyutunu korur.

Bir flow kaydetmek:

- Bir kaydırma yönünü korur, uzunluğunu değil: bir yeniden oynatmanınki ekranın %40'ı kadar gider. Ardından bir tıklama ya da doğrulama geldiyse, ulaştığı şey `scroll_to` olarak saklanır.
- Bir adım, girdi cihaza yola çıktığında yazılır, bu yüzden bir cihazın sonra reddettiği şey, örneğin bir iPhone'un güvenli alanına yapıştırma, dosyada yerine ulaşmış gibi durur. Pencere reddi söyler.
- Bir flow cihazın adıyla Masaüstüne gider: onu orada yeniden adlandırın. Adımlar panelde geri alınamaz: bir flow bir metin dosyasıdır, onu düzenleyin.

## Wi-Fi

Varsayılan kablo olarak kalır. Ağ bir kişinin seçimidir ve her telefon için bir kez yapılır.

| cihaz   | eşleştirme                                                                                             | bir pencere                                                   |
| ------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| Android | Kablosuz hata ayıklama, Cihazı eşleme kodu ile eşle: gösterildiği gibi `appdyno pair <address> <code>` | diğerleri gibi bir cihaz: `appdyno mirror --device <ip:port>` |
| iPhone  | kablosu takılıyken, kilidi açık: `appdyno pair --device <udid>` ve bir kişi telefonda onaylar          | `appdyno mirror --device <udid> --wifi`                       |

Pencerenin başlığı Wi-Fi'da olduğunu, bir not da bunun neye mal olduğunu söyler. Bir iPhone, diğer kipi
`--quality high` istemedikçe düşük kipi alır.

Bir iPhone için yeniden çalıştırılan `appdyno pair` de kablosu üzerinden gider: bu Mac'i hâlâ tanıdığını kanıtlayan bir telefon,
bir iPhone 13 Pro Max'te olduğu gibi, hiçbir şey sorulmadan olduğu gibi bırakılır; bu Mac'i unutmuş bir telefon ya da burada okunamayan bir eşleştirme
bir kişinin onayıyla yeniden eşleştirilir. Bu ikinci yolu birim testleri doğrular ve hiçbir telefon onu göstermedi.

Bunların hepsi hub'da da var. Telefon Bağla'da kablodaki bir telefon için bir kart vardır, Kablosuz: Wi-Fi için Eşleştir
aynı `appdyno pair`'i çalıştırır; bir iPhone için tek tıkla, bir Android telefon için telefonun gösterdiği adres ve kodla. Eşleştirmeyi Unut
`appdyno pair --forget`'i çalıştırır; bu, bir iPhone eşleştirmesinin bu Mac'teki yarısını siler; telefon kendi yarısını, güvenilen
bilgisayarları temizlenene kadar tutar; bir Android telefonun eşleştirmesi ise telefonda Kablosuz hata ayıklama altında unutulur.

Bir telefon tek bir satırdır, çünkü tek bir kodlayıcısı vardır. Kablodayken kablodan gider ve adb'nin ağda bulduğu bir ad, o telefon
kablosundayken dışarıda bırakılır. Kablo yokken aynı telefon listede Wi-Fi ile durur ve üstündeki çubuk bunu söyler:
"Canlı · Görüntü 60 fps · Wi-Fi". Bir adres kime ait olduğunu söylemez, bu yüzden `adb connect` ile ulaşılan bir telefon kendine ait bir
satır tutar. Wi-Fi için eşleştirilmiş bir iPhone, bu Mac'te olana dayanarak ve ağa hiç bakmadan, kablo takılı olmadan listede
durur; telefon orada değilse penceresi bunu söyler. `--wifi` olmadan da ağ üzerinden gider, çünkü başka bir yolu yoktur.

Giden bir ağ okunacak bir son bırakmaz, bu yüzden bunu sessizlik söyler: sessizlik sürünce son görüntü soluklaşır ve pencere,
çekilmiş bir kablodaki gibi `waiting not-connected` der. Adresle, sessizleşen bir aktarıcı üzerinden ulaşılan bir emulator'da
ölçüldü: 20 s'lik bir sessizliğin 7 s'si içinde söylendi, dönüşten sonra 1 s içinde kendiliğinden canlı.

Wi-Fi zaman kaybettirir: bir Android telefonda bir dokunuşun görünmesi kabloyla olduğunun yaklaşık iki katı sürer, bir iPhone'un görüntüsü de daha az düzgündür. Ölçümler [Wi-Fi, çalıştırıldığı haliyle](mirror-internals.tr.md#wi-fi-çalıştırıldığı-haliyle) bölümündedir.

Wi-Fi'daki bir pencere bunları yapmaz:

- Bir iPhone'un eşleştirmesi orada yapılamaz: ağda bir telefon eşleştirme başlatmayı reddeder, bu yüzden bir kez kablo ister.
- Bir telefon bu Mac'in ağını paylaşmalıdır: bir iPhone orada duyurduğu şeyle bulunur, bir Android telefon ise Kablosuz hata ayıklamanın açık kalmasını ister; Wi-Fi'ının gitmesi onu kapatır.
- Wi-Fi ile bir iPhone, istenmedikçe düşük kipi alır.

## Şimdilik dışarıda bırakılanlar

Ses.
