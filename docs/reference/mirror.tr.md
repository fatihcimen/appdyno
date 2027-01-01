# Cihaz penceresi ve hub: telefonu ya da simulator'ı Mac'inizden kullanın

[English](mirror.md)

Bir cihazın canlı ekranını Mac'inizde görün, tek başınıza ya da bir ajanla birlikte fare ve klavyeyle kullanın.

Mac uygulaması hub'ı açar: her cihaz kenar çubuğunda, seçtiğiniz de yanında canlı olarak durur. Bir cihazın kendi penceresi de olabilir; hub'dan ya da terminalden açılır:

```sh
appdyno hub                                   # bütün cihazlar tek pencerede
appdyno mirror                                # bu cihazın kendi penceresi
appdyno mirror --all --watch                  # her cihaza, geldikçe yenilerine de bir pencere
appdyno mirror open --detach                  # bu komut bitince de açık kalan bir pencere
appdyno mirror --device A --device B --pair   # yan yana iki cihaz
appdyno mirror status
appdyno mirror close
```

[Bütün seçenekler](#appdyno-mirror-seçenekleri) bu sayfanın sonundadır. Cihazın yanındaki panellerin kendi sayfaları var: [Denetçi](inspector.tr.md) ve [Ağ penceresi](network-window.tr.md).

## Pencere

Araç çubuğundaki kapsül cihazın durumunu söyler: "Canlı · Yansıtma 60 fps · USB", neyi beklediği ya da süren bir ölçüm. Üzerine tıklamak yayının sayılarını gösterir.

Oradaki hız, görüntünün Mac'inize ulaşma hızıdır. Uygulamanızın çizdiği ise Performans panelindeki **Uygulamanın kare hızı**dır ve ikisi aynı olmaz: duran bir uygulama bir kez çizilir.

- Çerçevedeki düğmeler çalışır. Siri için yan düğmeyi basılı tutun.
- Bir uygulama paketini kurmak için cihazın üstüne bırakın.
- Mor halka bir ajanın cihazı kullandığını gösterir; dokunduğu yerde bir nokta belirip söner. Turuncu halka bir şeyin sizi beklediğini, mavi halka da cihazı devraldığınızı söyler.
- Bütün denetimler **Diğer Denetimler**'de ve menü çubuğundadır. Şu an işe yaramayan soluk durur, cihazda olmayan hiç görünmez.
- Görünüm › **Araç Çubuğunu Özelleştir…** istediğinizi çubuğa koyar. Görünüm › **Cihaz Çerçevesini Göster** çerçeveyi her pencerede gösterir ya da gizler.
- Her pencere, cihazı için boyutunu ve yerini korur.

Uygulama Mac'inizin diline göre Türkçe ya da İngilizce konuşur. Yalnızca bu uygulamanın dilini değiştirmek için Sistem Ayarları › Genel › Dil ve Bölge › Uygulamalar'ı kullanın. Hareketi Azalt, Kontrastı Artır, Saydamlığı Azalt ve Renk Olmadan Ayırt Et ayarlarına uyar; her durumun renginin yanında bir simgesi ve sözü de vardır.

## Zaman çizgisi

Cihazın altındaki çizgi, cihazda olanları oldukları sırayla gösterir: bir ajanın her adımını, sizin yaptığınız her şeyi, [ağ yakalaması](network-window.tr.md) sürerken her isteği ve her çökmeyi. Cihazın zaten bıraktığı boşlukta durur, bu yüzden cihaz küçülmez.

| işaret              | ne olduğu                                          |
| ------------------- | -------------------------------------------------- |
| mor nokta           | bir ajanın adımı                                   |
| halka               | kendi dokunuşunuz, kaydırmanız, tuşunuz, yazınız   |
| mavi çubuk          | bir istek, sürdüğü kadar uzun                      |
| eşkenar dörtgen     | uygulamanın logundaki bir uyarı ya da hata         |
| uzun kırmızı işaret | başarısız olan: bir adım, bir istek ya da uygulama |

- **Bir işarete tıklayın ya da çizgi boyunca sürükleyin**: cihaz o anki ekranını gösterir, dokunulan yerde bir halka durur. Bu sırada kapsül **Geçmiş Ekran** der. **Canlıya Dön**, görüntüye bir tıklama ya da herhangi bir tuş cihazı geri getirir; o tıklama ya da tuş cihaza gitmez.
- **Sayının yanındaki oklar** bir sorundan ötekine gider: pencerenin her yerinden ⌥⌘← ve ⌥⌘→.
- Sol ucundaki okla ya da ⇧⌘Y ile **açın**: adımlar, ağ, loglar, işlemci ve bellek tek saatte birer şeritte durur. Daha çok yer için üst kenarını sürükleyin. Kıstırarak daha kısa ya da daha uzun süreyi görün, yana kaydırarak geriye gidin. **İsteği Aç** seçilen isteği bütünüyle gösterir.
- **Klavye ondayken** ← ve → bir işaretten ötekine, ⇧ ile bir sorundan ötekine gider; Return bir isteği açar, Esc canlıya döner.

Geçmiş ekranlar pencere açık kaldıkça bu Mac'in belleğinde tutulur. Hiçbir dosyaya yazılmaz ve hiçbir ajana verilmez.

## Görüntü yokken

Pencere neyi beklediğini söyler ve engel kalkınca kendiliğinden sürer.

| gördüğünüz                          | yapacağınız                                                                                                                                          |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| bir ay: ekran kapalı                | açmak için cihaza ya da **Yeniden Dene**'ye tıklayın                                                                                                 |
| bir kilit                           | cihazın kilidini açın. iPhone'un kilit ekranı buradan kaydırarak açılmaz: Ana Ekran'a basın                                                          |
| "Cihazın bağlantısı koptu"          | kabloyu yeniden takın. Yalnızca şarj eden bir kabloda telefon hiç görünmez, başkasını deneyin                                                        |
| simulator ya da emulator kapatılmış | **Başlat**'a basın. Kendi penceresindeki bir emulator, uygulamanın listesinden başlar. Çalışınca pencere sürer                                       |
| "Yeniden bağlanıyor"                | bekleyin: appdyno cihazdaki yardımcısını yeniden başlatıyor                                                                                          |
| 8 s'den uzun süren **Bağlanıyor**   | **Yeniden Dene** yeni bir yayın ister                                                                                                                |
| nedenini söyleyip durdu             | dediğini yapın, sonra **Yeniden Dene**. Cihazı başka bir aracın tutması bu nedenlerden biridir. Uygulamanın penceresi kendiliğinden de yeniden dener |
| Android'de siyah görüntü            | uygulama o pencereyi güvenli saymış, hiçbir araç okuyamaz. Durum çubuğu yine de çizilir                                                              |

`appdyno mirror status` ve bir ajanın `show_mirror status` çağrısı aynısını tek sözcükle söyler: `connecting`, `live`, `waiting`, `reconnecting` ya da `stopped`; yanında neyin eksik olduğu ve çaresi durur.

## İmleç ve trackpad

| pencerede                        | cihazda                                                                                       |
| -------------------------------- | --------------------------------------------------------------------------------------------- |
| tıklama, sürükleme, çift tıklama | dokunma, kaydırma, çift dokunma                                                               |
| basılı tutma                     | tuttuğunuz sürece uzun basış                                                                  |
| sağ tıklama                      | 0,8 s'lik uzun basış. Çerçevenin üstünde ya da yanında Cihaz menüsü                           |
| kaydırma tekerleği, iki parmak   | tek parmakla sürükleme                                                                        |
| trackpad'de kıstırma             | imlecin iki yanında iki parmak                                                                |
| çerçeveden sürükleme             | ekranın kenarından gelen bir parmak. Çerçeve yoksa görüntünün en dıştaki pikselinden başlayın |

## Klavye

Önce ekrana tıklayın, sonra yazın. Pencere, bir ajan açtığında da, klavyeyi kendiliğinden almaz. Bir ajanın açtığı pencere ilk tıklamanıza kadar "Denetlemek için tıklayın" der; o tıklama yalnızca denetimi size verir, cihazda hiçbir şeye basmaz.

Aksanlı harfler ve giriş yöntemleri her Mac uygulamasındaki gibi çalışır. ⌘V Mac'teki metni cihaza yazar, en çok 4.096 karakter.

Yazdığınız yalnızca cihaza gider: hiçbir log, oturum kaydı ya da çağrı listesi onu tutmaz.

- **Simulator:** yazmaya başladığınızda Mac'inizin klavye dilini alır. ABD klavyesinde tuşu olmayan karakterler panosundan gider, bu yüzden bir uygulama yapıştırmaya izin isteyebilir.
- **iPhone:** ilk harfler appdyno'nun yardımcı uygulamasını başlatır, bu 3 s kadar sürer. Bir alana dokunduktan sonra yazılan harfler, alanın odağı almasını en çok 6 s bekler. Almazsa düşerler ve pencere bunu söyler.

## Kısayollar

| denetim                                                                        | kısayol         | bilinmesi gereken                                                            |
| ------------------------------------------------------------------------------ | --------------- | ---------------------------------------------------------------------------- |
| Ana Ekran, Kilitle, Sesi Aç, Sesi Kıs                                          | ⇧⌘H, ⌘L, ⌘↑, ⌘↓ | cihazın kendi düğmeleri                                                      |
| Geri                                                                           | ⌘[              | Android                                                                      |
| Uygulama Değiştirici                                                           | ⌃⇧⌘H            |                                                                              |
| Siri                                                                           | ⇧⌘K             | iOS                                                                          |
| Denetim Merkezi (iOS) ya da Hızlı Ayarlar (Android)                            | ⌃⌘C             |                                                                              |
| Bildirimler                                                                    | ⌃⌘N             |                                                                              |
| Spotlight (iOS)                                                                |                 | yalnızca menüde, çünkü ⌃⌘F Mac'in tam ekranıdır                              |
| Digital Crown'a Bas, Digital Crown'u Yukarı Çevir, Digital Crown'u Aşağı Çevir |                 | Apple Watch simulator'ı                                                      |
| Sola Döndür, Sağa Döndür                                                       | ⌘←, ⌘→          | cihazın kendisini döndürür                                                   |
| Salla                                                                          | ⌃⌘Z             | Android emulator'ı                                                           |
| Devral, Geri Ver                                                               | ⌃⌘T             | bkz. [Devralmak ve geri vermek](#devralmak-ve-geri-vermek)                   |
| Ajana Not Bırak…                                                               | ⌃⌘M             | bkz. [Ajana not bırakmak](#ajana-not-bırakmak)                               |
| Yapıştır                                                                       | ⌘V              | Mac'teki metni yazar                                                         |
| Ekran Görüntüsünü Kaydet, Ekranı Kopyala                                       | ⌘S, ⇧⌘C         | Masaüstüne ya da Ayarlar'da seçilen klasöre; panoya                          |
| Ekranı Kayda Al                                                                | ⌥⌘R             | Filmler'e; aynı tuşlar durdurur                                              |
| Flow'u Kayda Al                                                                | ⌥⇧⌘R            | bkz. [Elle flow kaydı](../guides/record-a-flow.tr.md)                        |
| Öğe Seç                                                                        | ⇧⌘I             | sonraki tıklama, altındaki öğenin seçicisini kopyalar                        |
| Bağlantı Aç…, Bildirim Gönder…                                                 | ⇧⌘O, ⇧⌘P        | bkz. [Bağlantı ya da bildirim göndermek](#bağlantı-ya-da-bildirim-göndermek) |
| Sığacak Kadar Büyüt, Gerçek Boyut, Yakınlaştır, Uzaklaştır                     | ⌘9, ⌘0, ⌘=, ⌘-  | Gerçek Boyut'ta cihazın bir noktası Mac'in bir noktasıdır                    |
| Yeniden Bağlan                                                                 | ⇧⌘R             | yeni bir yayın ister                                                         |
| Denetçiyi Göster, Performansı Göster                                           | ⌥⌘I, ⌥⌘P        |                                                                              |
| Zaman Çizgisini Göster                                                         | ⇧⌘Y             | bkz. [Zaman çizgisi](#zaman-çizgisi)                                         |
| Önceki Sorun, Sonraki Sorun                                                    | ⌥⌘←, ⌥⌘→        | zaman çizgisinde                                                             |
| Performans, Ağ, Loglar, Veri, Ekran, Cihaz, Flow                               | ⌥⌘1 ile ⌥⌘7     | Denetçi'nin sekmeleri                                                        |
| kenar çubuğundaki Ağ, Testler, Yapay Zekâ İstemcileri, Yardım                  | ⌃⌘1 ile ⌃⌘4     | hub                                                                          |
| Paneli Yenile                                                                  | ⌘R              | açık paneli yeniden okur                                                     |
| Bul                                                                            | ⌘F              | panelin araması; panelde arama yoksa kenar çubuğununki                       |
| Araç Çubuğunu Gizle, Tam Ekrana Geç                                            | ⌥⌘T, ⌃⌘F        |                                                                              |
| kenar çubuğundaki ilk sekiz cihaz                                              | ⌘1 ile ⌘8       | hub                                                                          |
| Cihazlarda Ara                                                                 | ⌥⌘F             | hub; Return ilk bulunanı seçer                                               |
| Yeni Simulator, Yeni Emulator                                                  | ⌘N, ⌥⌘N         | hub                                                                          |
| Yeni Pencerede Aç                                                              | ⇧⌘N             | hub: cihaza kendi penceresini açar                                           |
| Aç…                                                                            | ⌘O              | bir çalıştırmanın raporu, bir HAR dosyası, bir flow ya da bir Maestro testi  |
| Ayarlar…                                                                       | ⌘,              |                                                                              |
| cihazın ekranından çıkmak                                                      | ⌃⇥, ⌃⇧⇥         | pencerenin sonraki ya da önceki bölümüne; ⇥ tek başına cihaza gider          |

⌘ ile bir ok, cihazı yalnızca klavye cihazdayken döndürür. Bir alanda, listede ya da ağaçta her Mac uygulamasındaki işini yapar. Ağ penceresinin [kendi tuşları](network-window.tr.md#kısayollar) vardır.

## Bağlantı ya da bildirim göndermek

**Bağlantı Aç…** (⇧⌘O) ve **Bildirim Gönder…** (⇧⌘P), cihazın yanında **Gönder** panelini açar. İkisi de bir ajanın kullandığı araçlarla, `open_link` ve `send_push` ile, aynı sınırlar içinde çalışır.

Bağlantı için adresi yazıp Return'e basın. İkinci alan onu açacak uygulamayı söyler ve öndeki uygulamayla dolu gelir. Panel son sekiz bağlantıyı ve uygulamanın kendi açtıklarını listeler. Simulator, bir uygulamanın kendi şemasını ilk açışında sorar: yanıtı cihazda verin.

Bildirim için uygulamayı ve türü seçin, alanları doldurun, **Gönder**'e basın. ⌘Return her alandan gönderir. Cihazın almadığı bir tür, nedeni ve yapılacak olanla birlikte soluk durur. **Yük**, alanların yerine kendi JSON'unuzu gönderir.

- Simulator'da bildirimlere izin vermemiş bir uygulama, bildirimi yalnızca öndeyken alır ve ekranda hiçbir bildirim görünmez. Uygulamayı açın ve sorduğunda izin verin.
- `appdyno push setup` sonrasında bildirim Apple'ın ya da Google'ın sunucularından da gidebilir. O zaman bir alan uygulamanın token'ını ister; yazarken gizlenir ve oturum bitince unutulur.

Her tür ve gerektirdikleri [Push bildirimleri ve deep link'ler](push-and-links.tr.md) sayfasındadır.

## Hub

`appdyno hub` onu terminalden açar; `--focus` ve `--allow-devices` alır.

Kenar çubuğunda önce sizi bekleyenler, sonra telefonlar, simulator'lar ve emulator'lar durur. Çalışanlar üsttedir, ötekilerin yanında **Başlat** vardır. Listenin üstündeki **+** telefon bağlar, simulator ya da emulator yapar.

- Bir telefonun ekranı yalnızca siz o telefonu seçince açılır.
- Başkasına geçtiğinizde bıraktığınız cihaz bağlı kalır. Bir süre görüntüsü de sürer, dönünce anında gelir: en çok altı simulator 30 dakika, üç emulator 10 dakika, iki telefon 2 dakika. Sonrasında yalnızca görüntü durur, geri döndüğünüzde yeniden başlar.
- Bir cihazın adının altında cihazda kimin olduğu yazar: bir ajan sizi istiyorsa turuncu bir elle **Acme Agent sizi bekliyor**, cihazı devraldıysanız **Sizde · Acme Agent bekliyor**, değilse ajanı cihazı yöneten istemcinin adı ve mor bir parıltı. Adını vermeyen bir istemci için **Bir ajan kullanıyor** yazar. Pencere › **Yan Yana** böyle en çok 4 cihazı hub'ın yanında pencerelerde açar.
- Uygulamanın menü çubuğundaki simgesi cihazları aynı durumlarla listeler: önce sizi bekleyenler, sizden ne istendiğiyle birlikte. Bir cihaz sizdeyken **Geri Ver** de oradadır. Bir ajan sizi isterken simgenin yanında bir el durur.
- Ağ, Testler, Yapay Zekâ İstemcileri ve Yardım cihazların altında durur; liste ne kadar uzun olursa olsun görünürler.

İlk seferde, çalışan bir şey yoksa hub üç adımlı bir karşılama gösterir; her adım o sayfada yapılır ve siz yaptıkça işaretlenir: bir cihaz çalıştırın, appdyno'yu yapay zekâ istemcinize ekleyin, bir istek kopyalayın. Yardım → Hoş geldiniz onu yeniden gösterir.

### Telefon Bağla

Telefonu takın ve sayfadaki adımı izleyin. Telefonun durumu değiştikçe kendiliğinden ilerler.

| telefon | adımlar                                                                                                                                                 |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android | adb'yi edinin, Geliştirici seçenekleri'ni ve USB hata ayıklamayı açın, telefonda bu Mac'e izin verin                                                    |
| Xiaomi  | ayrıca USB hata ayıklama (Güvenlik ayarları) ve USB üzerinden yükleme                                                                                   |
| iPhone  | Xcode'u edinin, Güven'e dokunun, telefonu yeniden başlatan Geliştirici Modu'nu açın ve appdyno'nun yardımcı uygulamasını derleyip imzalamasını bekleyin |

Xcode'da birden çok ekip varsa önce hangisiyle imzalanacağını seçin. Hiç yoksa Xcode'a bir Apple hesabı ekleyin. Aynı adımların terminaldeki hali [Android telefon](../guides/android-phone.tr.md) ve [iPhone](../guides/iphone.tr.md) sayfalarındadır.

### Yeni Simulator, Yeni Emulator

Açılan sayfa sistemi, modeli ve adı sorar, her birinin diskte ne kadar tuttuğunu gösterir. Bu Mac'te olmayan bir sistem boyutuyla listelenir: **İndir ve Oluştur** onu önce Apple'dan ya da Google'dan indirir. Yeni cihazın satırı hemen gelir; indirmenin ilerleyişini ve arkasında bir şey bırakmayan **Durdur**'u gösterir.

**Daha hafif**, bir testte kullanılmayanları kapatır, böylece cihaz daha az bellek kullanır. Widget'lar ya da ses gibi tek tek özellikleri açık tutmak için altındaki **Açık Kalacakları Seç** bölümünü açın. Var olan bir cihaz için satırının menüsündeki ve Cihaz menüsündeki **Daha Hafif…**, aynı listeyi cihazda olduğu gibi gösterir: [Özellikleri tek tek açmak ya da kapatmak](virtual-devices.tr.md#özellikleri-tek-tek-açmak-ya-da-kapatmak).

### Testler

Testler, tek bir cihazda ve tek bir uygulamada kayıt yaptığınız, ölçtüğünüz ve yeniden oynattığınız yerdir; ikisi de sayfanın başında seçilir. Uygulama listesi cihazın kendi listesidir: önce öndeki uygulama, sonra sizinkiler, sonra ötekiler, adlarıyla.

- **Bir Hatayı Yakala**, yeniden oluşturabildiğiniz bir hata içindir. **Kayda Başla** uygulamayı yeniden başlatır; adımlarınızı, logu ve son 30 saniyeyi tek klasöre kaydeder. Hatayı oluşturup **Hata Oluştu**'ya basın: adımlar kaydedilir ve hatayı geri getiriyor mu diye bir kez çalıştırılır. **Durdur** onları kaydeder, hiçbir şey çalıştırmaz.
- **Test Kaydı** cihazı getirir ve Flow panelinde kayda alır. Yaptıklarınız yeniden çalışan bir flow olur ve Testlerimi Çalıştır'ın çalıştırdığı klasöre kaydedilir. Klasör seçilmemişse bu, Masaüstündeki `Appdyno Tests` klasörüdür. Kaydedilenin yanındaki **Çalıştır**, Testlerimi Çalıştır'ı onunla açar.
- **Testlerimi Çalıştır** bir klasör flow'u bu cihazda ya da aynı anda birkaç cihazda çalıştırır. Bir flow orada regresyon testine de dönüştürülür.
- **Uygulama Yavaşladı mı?** iki derlemeyi açılış süresiyle, kaydırmayla ya da bir flow'la karşılaştırır. **Yeni derleme**'nin dosyasını seçin. **Eski derleme**, şu an cihazda olandır ya da seçtiğiniz bir dosyadır. **Karşılaştır** düğmesine basın: ikisi sırayla kurulup ölçülür, sayfa her çalıştırmayı gösterir. Farkı iki sayıyla birlikte ya da neden karar veremediğini söyler. Derlemeleri kendiniz kurmak için altındaki **Derlemeleri kendiniz kurun** bölümünü açın. **Diğer ölçümler** öteki bütün ölçümleri tutar.
- **Son Sonuçlar** en yeni beş çalıştırmayı, hatayı ve ölçümü gösterir. Bir satır kendi sayfasını açar, **Tümünü Göster** bütün ölçümleri gösterir.

Bir hatayı yakalamak, iki derlemeyi karşılaştırmak ve regresyon testi yapmak birer hedeftir: adımları cihazın yanına dizilmiş işler. Yapılmamış ilk adım şimdi yapılacak olandır. Bir adım, adını verdiği şey gerçekten olunca işaretlenir: açık bir flow kaydı ya da flow olarak okunan bir dosya gibi. Çoğunun işi yapan bir düğmesi vardır. Bir ajan aynı hedefte çalışabilir; ikiniz de ötekinin adımlarının işaretlendiğini görürsünüz. Gerisi [Hedefler](../guides/goals.tr.md) sayfasındadır.

### Hub'daki komutlar

Hub, terminalin çalıştırdığı komutların aynısını çalıştırır. Her satır bir cümle ve sayfasıyla biter; Ayrıntıları Göster komutu ve bütün çıktısını verir.

| hub'da                                                         | komut                                         |
| -------------------------------------------------------------- | --------------------------------------------- |
| Baseline Olarak Kaydet, Baseline ile Karşılaştır, Nedenini Bul | `perf baseline`, `perf compare`, `perf why`   |
| Her Şeyi Ölç                                                   | `perf survey`                                 |
| Gösterge Paneli                                                | `perf dashboard`                              |
| Testlerimi Çalıştır'da Çalıştır, Çalıştır…                     | `test`, `test --parallel`                     |
| Pool'u Başlat, Pool'u Kapat, Pool'u Kaldır                     | `pool up`, `pool down`, `pool remove --yes`   |
| Zaman Çizelgesi, Uçuş Kaydedici                                | `timeline`, `flight`                          |
| Ben Test Ederken Ölç, Durdur'a dek                             | `measure --until-stopped`                     |
| bir çalıştırmanın sayfasında Yeniden Çalıştır, Paylaş…         | sayfanın gösterdiği komut, `test share --zip` |
| Telefon Bağla'da adb'yi edinin                                 | `tools install adb --accept-license`          |
| Telefon Bağla'da Wi-Fi için Eşleştir, Eşleştirmeyi Unut        | `pair`, `pair --forget`                       |
| Telefon Bağla'da Bu Ekibi Kullan, Yardımcı Uygulamayı Derle    | `ios team`, `ios build`                       |
| Yapay Zekâ İstemcileri'nde Tümüne Ekle                         | `install --yes`                               |
| uygulamanın Ayarlar'ında PATH'e Ekle, PATH'ten Çıkar           | `path`, `path --remove`                       |
| npm ile gelen kopyanın Ayarlar'ında İz Araçlarını Al, Güncelle | `tools install`, `update`                     |
| Yardım'da Bir Sorun Bildir…                                    | `record-session bug write`                    |

Ben Test Ederken Ölç önce cihazın canlı görüntüsünü kapatır, böylece kendi arayüz testleriniz cihazı kullanabilir. Android'de testleri başlatmadan önce 3 s kadar bekleyin. Karşılaştırma gerilemede kırmızı, karar veremediğinde turuncu, yalnızca açık bir yanıtta yeşildir.

**Pool**, appdyno'nun flow'ları yan yana çalıştırmak için tuttuğu simulator ve emulator'lardır. Testler › Testlerimi Çalıştır › **Birkaç Cihaz** onu, kaç cihazın hazır olduğunu söyleyen açılır bir bölümde tutar. Açılınca her birini kimin kullandığını gösterir, belirlediğiniz kadarını başlatır ve bu Mac'te yer kalmayınca söyler. Tamamı [Flow çalıştırmak](flow-runs.tr.md#pool) sayfasındadır.

`perf comment` ve `perf budget` gibi, CI ya da betik için olan komutlar terminale bırakılmıştır.

### Ayarlar

| bölüm   | içinde ne var                                                                                                                                                   |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Genel   | güncellemeleri kendiliğinden denetlemek, bir cihaz beklediğinde bildirmek, bir ajanın sormadan yapabildikleri, menü çubuğundan seçilen cihazın nerede açılacağı |
| Pencere | cihazın çerçevesi, Loglar, Ağ ve Veri panellerinin yazı boyutu, ekran görüntülerinin klasörü, her birinin panoya da kopyalanıp kopyalanmayacağı                 |
| Figma   | [bir ekranı tasarımla karşılaştırmak](inspector.tr.md#tasarım) için, oturum açma Anahtar Zinciri'nde saklanan kişisel erişim token'ı                            |
| Bu Mac  | `appdyno` komutunun her terminalin `PATH`'inde olması                                                                                                           |

## İki cihaz

Kenar çubuğunda bir satırın menüsündeki **Bunun Yanında Göster**, iki cihazı yan yana koyar: bir iPhone ile bir Android telefon ya da iki ekran boyutunda tek build. O zaman dokunuşlar, tuşlar ve yazılan metin ikisine de gider.

Dokunuş öteki cihazda aynı yere değil, kimliğinden ya da sözlerinden bulunan aynı öğeye gider. Orada böyle bir öğe yoksa hiçbir şeye dokunulmaz ve penceresi bunu söyler: "Burada Gönder yok". Birini tek başına kullanmak için **Dokunuşlar İkisine de Gitsin**'i kapatın.

Her dokunuştan önce iki ekran da okunur. Bu bir simulator ile bir emulator'da 30 ile 60 ms, iki telefonda 150 ile 250 ms sürdü.

Performans panelindeki **Bir Flow Ölç…** bir flow'u önce bir cihazda, sonra ötekinde çalıştırır; hangisinin, hangi adımda daha yavaş olduğunu söyler.

## Bir ajanla birlikte

Pencere cihazı kimsenin elinden almaz: ajan çalışırken de açılır ve dokunuşlarınız her an geçer. `show_mirror status` ajana pencereye en son ne zaman dokunduğunuzu söyler. [İstemcinin Adımları](inspector.tr.md#i̇stemcinin-adımları) ajanın yaptıklarını listeler.

Ajan pencereleri `show_mirror` ile açar ve kapatır. Bu yoldan ona görüntü gitmez; ekrana `take_screenshot` ile bakar. İlk pencerenin açılması 45 s'den uzun sürebilir; çağrı o zaman `TIMEOUT` yanıtlar ve aynı çağrı yinelenince o pencereyi bekler.

Cihazın altındaki şerit ajanın adını ve en son ne yaptığını ya da neyi neden yapamadığını söyler. Tüm liste için ona tıklayın. Ajanın son çağrısından 10 dakika sonra gider.

### Devralmak ve geri vermek

**Devral** (⌃⌘T), siz cihazı kullanırken ajanları bekletir: oturum açmak, bir şeye bakmak ya da uygulamayı düzeltmek için. Ajanın o anda yaptığı iş önce biter. Ekranın çevresindeki halka maviye döner, pencere **Cihaz sizde** der. **Geri Ver** ajanların sürdürmesini sağlar; pencereyi kapatmak da öyle. **Geri Ver**, cihazın hub'daki satırının menüsünde de vardır.

- Ajan bu sırada ekranı okumayı sürdürür. Bir sonraki dokunuşu bekler ve siz cihazı geri verince hiçbir şey yapılmadan `STALE` ile reddedilir: ajan sürdürmeden önce bıraktığınız ekrana bakar.
- Bir çağrı en çok 45 s bekler, sonra `TIMEOUT` yanıtlar. Aynı çağrı yinelenince beklemeyi sürdürür.
- Terminaldeki bir komut, `appdyno test` ve bir program da bekler, sonra kaldıkları adımdan sürdürür.
- Cihaz sizdeyken ajan pencereyi kapatamaz.

### Ajana not bırakmak

**Not Bırak…** (⌃⌘M) cihazdaki ajana "Öbür hesabı kullan" gibi bir not bırakır. Ajan onu oradaki bir sonraki çağrısının yanıtıyla okur, şerit de o zaman kimin okuduğunu söyler. O zamana kadar notun yanındaki × onu siler. Bir not en çok 1.000 karakter alır ve 24 saat bekler.

İkisi de Cihaz menüsündedir; cihaza henüz hiçbir ajan gelmemişken de.

### Ajan size ihtiyaç duyduğunda

Bazı şeyleri yalnızca bir kişi yapabilir: Face ID, parmak izi, parola, bir hesaba giriş, satın alma. Ajana `needs a person: Face ID` denir; size de pencere sesle, pencere yoksa bir bildirim haber verir.

Ajan sizden `ask_person` ile de bir şey isteyebilir. Cihazın altındaki şerit sizi kimin, ne için beklediğini söyler ve ekranın hiçbir yerini örtmez. **Bitti**'ye ya da **Yapamıyorum…**'a basın, isterseniz nedenini de yazın: ajan bunu okur ve başka bir yoldan devam eder. Başka bir süre verilmezse 300 s, en çok 3.600 s bekler.

- Parola, Yapıştırmaya İzin Ver, VPN, profil ve satın alma yalnızca sistem uyarısının İngilizce ve Türkçe sözlerinden tanınır. Başka dildeki bir cihazda bunlar haber verilmez.
- Uygulamanın kendi çizdiği bir istem tanınmaz.
- Sunucudaki `--quiet` ya da Ayarlar'daki Bir cihaz sizi beklediğinde bildir, bildirimleri kapatır. `--silent`, `ask_person` sesini kapatır.

## Ekran görüntüleri, filmler ve gizli değerler

Pencere ekranın tamamını olduğu gibi gösterir; **Ekran Görüntüsünü Kaydet** ve **Ekranı Kayda Al** da öyle: düz bir alandaki parola içlerindedir. `record_session` gizli değerlerin üstünü boyar, paylaşacağınız şey için onu kullanın.

Film, görüntü bittiğinde biter; örneğin telefonun ekranı kararınca. O ana kadarki kısım saklanır.

## Bir telefonun görüntüsünün boyutu

`--quality auto` telefonun kendi boyutunda başlar. Telefon yetişemezse görüntü ilk harekette daha küçük bir boyuta geçer ve bir kez yeniden başladığını görebilirsiniz. 30 s sonra yeniden büyüyebilir. `--quality high` ve `standard` ekranın boyutunda kalır.

## Wi-Fi

Varsayılan kablodur. Kablosuz kullanmak için her telefonu bir kez eşleştirin:

| cihaz   | eşleştirme                                                                           | açma                                    |
| ------- | ------------------------------------------------------------------------------------ | --------------------------------------- |
| Android | Kablosuz hata ayıklama, Cihazı eşleme kodu ile eşle: `appdyno pair <address> <code>` | `appdyno mirror --device <ip:port>`     |
| iPhone  | kablosu takılıyken: `appdyno pair --device <udid>`                                   | `appdyno mirror --device <udid> --wifi` |

Hub'da Telefon Bağla › Kablosuz aynısını yapar. Eşleştirmeyi Unut bu Mac'teki yarısını kaldırır. Telefondaki yarısını Ayarlar, Geliştirici, Güvenilen Bilgisayarları Temizle'den, Android'de Kablosuz hata ayıklama'dan kaldırın.

- Telefon bu Mac'in ağında olmalı. Android telefonda Kablosuz hata ayıklama açık kalmalı.
- Kablosu takılı telefon kabloyu kullanır ve listede bir kez durur.
- Android telefonda bir dokunuşun görünmesi kablodakinin iki katı kadar sürer. iPhone'un görüntüsü daha az kararlıdır ve `--quality high` istenmedikçe düşük kipte başlar.
- Ağ gidince son görüntü solar, ağ dönünce pencere kendiliğinden sürer.

## `appdyno mirror` seçenekleri

| seçenek                          | ne yapar                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| `--all`, `--watch`, `--max N`    | her cihaz, geldikçe yenileri ve en çok N pencere: varsayılan 8                         |
| `--detach`                       | pencere komuttan sonra da açık kalır. Aşağıdakilerden `--quality` ve `--wifi` ile olur |
| `--pair`                         | tam iki `--device`, yan yana, dokunuş ikisine de gider                                 |
| `--quality auto\|high\|standard` | bkz. [Bir telefonun görüntüsünün boyutu](#bir-telefonun-görüntüsünün-boyutu)           |
| `--codec h264\|hevc`             | telefonun görüntüsünü nasıl kodladığı. Varsayılan `h264`                               |
| `--wifi`                         | Wi-Fi için eşleştirilmiş, kablosu takılı olmayan bir iPhone                            |
| `--no-input`                     | yalnızca bakılan bir pencere                                                           |
| `--focus`                        | pencere ilk açılışında klavyeyi alır                                                   |
| `--record file.mp4`              | ilk görüntüden başlayarak bir film kaydeder                                            |
| `--seconds N`                    | bütün pencereleri N saniye sonra kapatır                                               |
| `--headless`                     | penceresiz yayın                                                                       |
| `--takeover`                     | Android'de cihazın arayüz otomasyonunu tutan başka bir aracı durdurur                  |
| `--allow-devices RE`             | yalnızca kimliği eşleşen cihazlar                                                      |

## Sınırlar

- iPhone'un görüntüsü deneyseldir: iOS 27 ister ve Apple'ın belgelenmemiş servislerine dayanır.
- Android telefonda Android 10 ya da üstü gerekir.
- Çerçevedeki Eylem düğmesi ve Kamera Denetimi çizilir ama iş görmez.
- Ses yoktur.

Her denetimin nasıl ve neden öyle davrandığı [Mac uygulaması, ayrıntılarıyla](mirror-details.tr.md) sayfasında, görüntünün nasıl taşındığı ve nelerin ölçüldüğü [Pencere nasıl çalışır](mirror-internals.tr.md) sayfasındadır.
