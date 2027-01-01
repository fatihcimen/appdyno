# Ağ penceresi: uygulamanın isteklerini elle okuyun, karşılaştırın, kurallarla yanıtlayın

[English](network-window.md)

Öndeki uygulamanın isteklerini izleyin, birini bütünüyle açın, bir tıklamayla yeniden gönderin ya da kurala çevirin.

Kısa rehber [Ağ hatalarını ayıklamak](../guides/network.tr.md) sayfasıdır. Bu sayfada pencerenin her parçası var.

Pencere, `capture_network`'ün tuttuğu yakalamayı gösterir. Bir ajanın başlattığı burada görünür, sizin başlattığınızı da ajan görür; ikisinde de aynı değerler gizlidir.

## Yakalamayı başlatmak

Denetçi'nin Ağ sekmesini (⌥⌘2) açıp **Başlat**'a basın ya da pencerenin tamamı için **Ağ Penceresini Aç**'ı seçin. Ne sunulduğu cihaza bağlıdır:

| cihaz                                       | ne yakalar                                                                                      |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| simulator                                   | uygulamanın isteklerini, içinden. Uygulama yeniden başlar                                       |
| Android 14 ve üstü, bir debug build         | uygulamanın isteklerini, içinden. Uygulamanın sertifikasını sabitlediği bir host başarısız olur |
| Android, herhangi bir uygulama              | **Veri Toplamları**: adres olmadan, yalnızca bayt sayıları                                      |
| iPhone, geliştirme için imzalı bir uygulama | bir iz. İstekleri yakalama durunca listelenir                                                   |
| iPhone, herhangi bir uygulama               | [**Wi-Fi**](#wi-fi-üzerinden-iphone), appdyno'nun kendi proxy'siyle                             |

Her yolun neyi gördüğü ve ne istediği [Yakalama yolları](network-sources.tr.md) sayfasındadır. Penceredeki **Neleri yakalar** bunu bu cihaz için söyler.

İstekler geldikçe görünür, her biri yaklaşık çeyrek saniye içinde. Burada başlattığınız yakalama, cihazın penceresini kapatınca biter. On saniye sonra hâlâ bir şey yoksa pencere, bu yolun neyi görmediğini söyler.

### Wi-Fi üzerinden iPhone

**iPhone'u Bağla**'yı seçin. Bir sayfa, bir QR ile telefonda yapılacak dört adımı, orada yazılacak sunucu ve portla birlikte gösterir ve telefon yaptıkça her adımı işaretler. [Adımlar](network-sources.tr.md#wi-fi-üzerinden-bir-iphone) bir kez yapılır ve birkaç dakika sürer. Yakalama kendiliğinden başlar, ilk HTTPS isteği okununca liste gelir. Ajanınız da [telefonu sizin yerinize bağlayabilir](network-sources.tr.md#ajanınız-yapar) ve sonunda geri alır.

Yakalama yokken telefonun bu Mac üzerinden ağı olmaz. Kenar çubuğu, altında telefonun nasıl durduğunu söyler. Oradaki menüde **Wi-Fi Üzerinden iPhone'u Kapat…** onu bitirir ve telefonun kendi proxy'sinin nereden kapatılacağını söyler. 27 Aralık 2026'da, iOS 27.2.1 yüklü bir iPhone 13 Pro Max ile denendi.

## Bir isteği bulmak

- Kenar çubuğunda **Tüm İstekler** ve **Sorunlar**, varsa **Kuralla Yanıtlanan**, **Duraklatıldı** ve **Sabitlenen**, bir de sayısıyla her host durur. Kırmızı nokta, sorunlu isteği olan bir host'u gösterir. Sorun, yolda başarısız olan, 4xx ya da 5xx alan veya GraphQL yanıtında hata bulunan istektir; bir kuralın başarısız kıldığı sorun sayılmaz.
- Bir iPhone'un kendiliğinden çağırdıkları **iOS Servisleri** altında katlıdır. Oradaki göz hepsini gizler.
- **Filtrele** listeyi **Yöntem**, **Durum**, **Tür** ve **Host**'a göre daraltır.
- **Filtrele**'nin sonundaki **Koşul Ekle…** (⌥⇧⌘F) daha fazlasını sorar: adres, host, yol, yöntem, durum, tür, süre, boyut, bir başlık, bir gövde ya da `$.error.code` gibi yoluyla bir JSON değeri. Her koşul listenin üstünde bir etikettir; önlerindeki **Hepsi** ya da **Biri**, hepsinin mi birinin mi aranacağını söyler. Koşullar yakalamanın tamamında aranır.
- Karttaki bir başlığın ya da değerin menüsünde **Koşul Olarak Ekle** vardır. **Kaydet…** koşulları bir adla saklar; başka yakalamalarda da kenar çubuğundaki **Kayıtlı Filtreler**'de ve **Filtrele**'nin sonunda dururlar.
- 1.060 puntodan dar bir pencerede ya da kenar çubuğu ⌃⌘S ile kaldırılınca aynı seçimler listenin üstünde durur. Orada ⌘ ile tıklamak birini ötekine ekler.
- Arama (⌘F), yakalamanın tamamında adreslere, başlıklara, gövdelere ve bir soketin mesajlarına bakar. `500`, `5xx`, `problems` ve `#12` de çalışır. Return ya da ↓ bulunana geçer. Esc aramayı boşaltır, ikinci Esc listeye döner.
- **Grupla** istekleri **Host**'una ya da **Endpoint**'ine göre toplar; her birinin çağrı sayısını, sorunlularını ve sürelerini gösterir. **Süre**'ye göre sıralayınca en yavaş endpoint üstte durur.
- **Grupla** menüsündeki **Eylem**, istekleri onlardan önce cihazda yapılana göre toplar: bu pencerede kendi dokunuşlarınız ve yazdıklarınız, bir de adı ve saatiyle bir ajanın çağrıları. **Düzenli Aralıklarla** hep yaklaşık aynı arayla yeniden gelenleri, **Kendiliğinden** ise her eylemden çok sonra gelenleri tutar.
- Bir satırın menüsündeki **Bu Host'u Gizle**, kalabalık eden bir host'u listeden çıkarır.

Liste son 200 isteği tutar; sayılar ve arama hepsini kapsar. **Sabitle** (Boşluk) bir isteği bu 200'ün ve **Listeyi Temizle**'nin ötesinde listede tutar.

Bir satırın menüsündeki **Renk** ve **Not…** seçtiğiniz istekleri işaretler. Renk bütün satırdadır; not kartta durur, yolun sonunda da bir işareti vardır ve arama notun sözcüklerini bulur. İkisi de kaydettiğiniz HAR dosyasına girer ve onu açtığınızda geri gelir.

**Zaman Çizelgesi** sütunu her isteği sürdüğü kadar uzun çizer. **Başlangıç**'a göre sıralıyken aynı anda çalışanlar bir çizgiyle birleşir.

20 ya da daha çok istekten oluşan bir listenin üstünde alçak bir şerit, yakalamanın tamamında isteklerin ne zaman geldiğini gösterir; sorunlular kırmızıdır. Yalnızca o zamanı listelemek için üstünde sürükleyin, tek bir an için bir çubuğa tıklayın, hepsine dönmek için Esc'e basın. **Ağ** menüsündeki ya da sağ tıklamadaki **İstek Yoğunluğunu Gizle** onu kaldırır.

Bir başlığın ya da gövdedeki bir değerin menüsündeki **Sütun Olarak Göster**, `X-Trace` ya da `$.error.code` gibi, her istekte orada olanı listeye koyar; adına tıklamak listeyi ona göre sıralar. Sütun adlarının menüsündeki **Sütun Ekle…** bir sütunu adıyla ekler.

Renkler: kırmızı sorunlu, kehribar bekliyor ya da yavaşlatıldı, mor bir kuraldan geldi, mavi yazan bir yöntem. Yolunda gidenin rengi yoktur. Durumun yanındaki çarpı, yanıtın başladığını ama yarıda kesildiğini söyler: çarpılı bir `200` iyi bir yanıt değildir.

## Bir isteği okumak

Bir satır seçince kartı açılır. Return ya da çift tıklama onu kendi penceresinde açar.

| sekme     | içinde ne var                                                                          |
| --------- | -------------------------------------------------------------------------------------- |
| İstek     | sorgu, varsa GraphQL işlemi ve gönderilen gövde                                        |
| Yanıt     | gelen gövde: **Ağaç** olarak, **Metin** olarak ya da değerleri olmadan **Yapı** olarak |
| Başlıklar | iki tarafınkiler, ardından adlarıyla çerezler ve bir token'ın söyledikleri             |
| Zamanlama | DNS, Bağlantı, TLS, Bekleme ve Alma, her biri bir çubuk                                |
| Farklar   | benzeri olan daha önceki bir istekten farkı                                            |
| Mesajlar  | bir WebSocket'in ya da olay akışının son 50 mesajı, iki yönde                          |

**Gövdede Bul** (⇧⌘F) her eşleşmeyi işaretler. JSON'da bir yol da alır: `$.items[*].id` her öğenin `id`'sini tek tek gezer. JSON gövdede bir değer seçince altındaki satır yolunu gösterir, örneğin `$.data.items[0].price`; tıklamak onu kopyalar. Değerin menüsü listede onu arayabilir ya da başka bir değerle yanıt verebilir.

Pencere, yakalamanın bir gövdeden sakladığının tamamını, en çok 4 MB'ı gösterir, arar ve kopyalar; resimde de sınır 4 MB'tır. Daha uzun bir gövdenin yalnızca metnini gösterir ve ne kadarını gösterdiğini söyler: “ilk 4,2 MB gösteriliyor”.

XML ve HTML **Düzenli** olarak, her öğe kendi satırında, ya da **Geldiği Gibi** durur. JSON olmayan her gövde, resim de, **Baytlar** olarak okunabilir.

Host'un altında kart, istekten hemen önce cihazda ne yapıldığını söyler, örneğin “Place order öğesine dokunuldu, 120 ms önce”. İkisini yalnızca zaman bağlar; bu yüzden bir eylem bittikten 10 saniyeden daha sonra başlayan istek hiçbirine bağlanmaz. Cihazın kendisine yapılan dokunuş burada bilinmez, yalnızca bu penceredeki bilinir.

Token ve parola gibi gizli değerlerin yerinde **Gizli** yazar. **Gerçek Değerleri Göster** onları size gösterir, ajana asla. Açıkken **Başlıklar** bir JSON Web Token'ın bölümlerini de okur ve ne zaman dolduğunu söyler.

## İki isteği karşılaştırmak

**Farklar** sekmesi bir isteği, yöntemi, host'u ve yolu aynı olan son istekle karşılaştırır; açılır menüsü 30 başkasını daha sunar. Ters giden bir istek, çalışan son istekle karşılaştırılır; oradaki **Kendiniz Yanıtlayın…** o isteğin yanıtından bir kural yapar. İkisini de siz seçecekseniz iki satır seçip ⇧⌘D'ye basın.

Bir satır ikisinin nasıl bittiğini söyler; altındaki her satır **Eklendi**, **Kaldırıldı** ya da **Değişti** der: önce yanıt gövdesi, sonra istek gövdesi, adres ve sorgu. Başlıklar en sonda katlı durur, `Date` gibi her seferinde değişenler de kendi satırındadır.

## Yeniden göndermek ya da yenisini yazmak

- **Yeniden Gönder** (⌘↩) isteği olduğu gibi yeniden gönderir ve ilkinin yanında **Farklar**'da açılır.
- **Düzenle ve Yeniden Gönder…** (⌥⌘↩) önce değiştirmenizi sağlar.
- **Birkaç Kez Yeniden Gönder…** onu en çok 50 kez, aynı anda en çok 5 tane gönderir; yanıtların ne kadar sürdüğünü ve nerede ayrıldığını söyler. **Durdur** bitirir.
- **Yeni İstek…** (⌥⌘C) baştan bir istek yazar. Yalnızca uygulamanın bu yakalamada aradığı bir adrese gider. Adresine yapıştırılan bir cURL komutu yöntemi, başlıkları ve gövdeyi doldurur; komutta buradan gönderilemeyen ne varsa adıyla söylenir.

Gövdesi bütün olarak tutulmamış bir istek olduğu gibi yeniden gönderilmez: yarısı giderdi. `•••` hiçbir zaman gönderilmez: gizli bir değeri düzenlemek için düzenleyicide **Gerçek Değerleri Göster**'i açın.

Üçü de uygulamadan değil, Mac'inizden gönderilir. Yeni bir istek uygulamanın oturumu ve çerezleri olmadan gider. Hepsi hemen gider ve GET, HEAD ya da OPTIONS dışındaki bir yöntemle giden, sunucuda bir şeyi değiştirebilir. `APPDYNO_ASK=1` ile başlatılmış bir hub'da böyle biri önce sorar.

## Kurallar (mock)

**Kendiniz Yanıtlayın…** (⇧⌘M) bir isteği mock'lar: isteğin ve yanıtının değerleriyle dolu bir kural açar. İstediğinizi değiştirip **Kaydet**'e (⌘↩) basın. Ters giden bir istekte **O zaman**, onun gibi olup çalışan son isteğin aldığını veren **#31 Gibi Yanıtla**'yı da sunar. Kurallar listesindeki **Yeni Kural…** boş bir kural açar.

**Kurallar** (⌥⌘L) her kuralı anahtarı ve kaç istek aldığıyla listeler. İlk uyan kullanılır. Kuralda **İstek şöyleyse** hangi istekleri alacağını, **O zaman** ne olacağını söyler:

- **Yanıtla**: bir durum, başlıklar ve gövdeyle
- **Değiştir**: gerçek yanıttaki bir değeri
- **Başarısız Kıl**: yedi yoldan biriyle
- **Başka Bir Host'a Gönder**: yazdığınız herhangi birine. Çerezler ve token'lar da oraya gider
- **Duraklat**: yoldayken düzenlemek için
- **Yalnızca Bekle**

Hepsi önce bekleyebilir ve yalnızca ilk birkaç sefer için geçerli olabilir. Kural açıkken, listede alacağı her isteğin başında mor bir çubuk durur; **Kaydet**'in üstündeki satır da kuralın o hâliyle ne yapacağını söyler.

Kuralların altındaki **Senaryo**, projenizin `appdyno-network` klasöründeki bir dosyanın kurallarını koyar. Ağın hızı araç çubuğunda bir menüdür: Kayıplı ve Kesintili istek kaybettirir; imleç üzerindeyken her ad ne yaptığını söyler.

Ajan da aynı kuralları görür ve değiştirir. Başkasının koyduğu bir kural kimin koyduğunu söyler. Ajanın kuralı istekleri yalnızca Mac'inize, onun ağına ve `--allow-urls`'un adlandırdığı adreslere gönderir; burada kaydettiğiniz bir kural ise herhangi bir host'a. **Metin Olarak** ile görünen metin biçimi [Mock kuralları](network.tr.md#mock-kuralları) bölümündedir.

## Bir isteği yoldayken düzenlemek

Bir isteğin menüsündeki **Bunun Gibi İstekleri Duraklat** ve **Bunun Gibi Yanıtları Duraklat**, sonraki benzerlerini durdurur. Duraklatılan isteğin bir duraklatma simgesi ve geri sayımı vardır:

1. Satırını seçin. Düzenleyici kartın yerine gelir.
2. Yöntemi, adresi, başlıkları ya da gövdeyi değiştirin. Yanıtta durumu, başlıkları ya da gövdeyi değiştirin.
3. **Gönder** düzenlediğinizi, **Değiştirmeden Gönder** aslını iletir, **Başarısız Kıl** başarısız eder.

Geri sayım önce biterse aslı gider. **30 sn Ekle** süreyi uzatır, toplamı en çok 10 dakikadır; siz yazarken sayım durur. Host değiştirilemez, gizli bir değeri düzenlemek için de önce göstermek gerekir.

## Kaydetmek ya da kayıtlı bir dosyayı açmak

**Durdur** hemen durdurur ve ayarladığınız hiçbir şey onunla gitmez. Listenin üstündeki bir satır sonraki yakalama için neyin saklandığını söyler: "Yakalama durdu. 2 kural ve 3G saklandı; sonraki yakalamada yine geçerli."; yanında **İkisini de Kaldır** durur. Araç çubuğundaki **Başlat** sonraki yakalamayı bunlarla başlatır; kurallarınızı ve hızı ondan önce de değiştirebilirsiniz. Bir ajanın ayarladıkları kendi yakalamasıyla biter; ajanın kendi başlattığı yakalama da sizinkilerin hiçbiriyle başlamaz.

Duran yakalama, onu kim durdurmuş olursa olsun, yenisi başlayana kadar pencerede kalır; Dosya menüsündeki HAR Kaydet… onu saklar.

**HAR Olarak Kaydet…** (⇧⌘S) yalnızca seçtiğiniz istekleri yazar.

Altındaki **OpenAPI Olarak Kaydet…**, seçtiğiniz en çok 1.000 isteğin endpoint'lerini bir OpenAPI 3.0 dosyası olarak yazar: yöntemlerini, yollarını, parametrelerini ve gidenle gelenin türlerini. Değerlerin hiçbiri dosyada yer almaz. Bir endpoint'ten birkaç istek seçin: türleri hepsinden okunur.

Dosya › **Aç…** (⌘O), cihaz gerekmeden bir HAR dosyası açar: CI'dan geleni ya da bir iş arkadaşınızın gönderdiğini. İsteklerini arayabilir, karşılaştırabilir, kopyalayabilir ve kurala çevirebilirsiniz; ondan hiçbir şey gönderilmez.

cURL, fetch, URLSession, Kotlin (OkHttp) ya da Python (requests) olarak kopyalamak, isteğin kartında **İsteği Kopyala**'nın altındadır. **Gerçek Değerleri Göster** açık değilse gizli değerler kopyada da gizli kalır. Kotlin ve Python kopyalarında `Accept-Encoding` yer almaz: ikisi de açabileceği sıkıştırmayı kendisi ister.

## Kısayollar

Ağ penceresi öndeyken çalışırlar.

| işlem                                                            | tuşlar       |
| ---------------------------------------------------------------- | ------------ |
| Yeniden Gönder, Düzenle ve Yeniden Gönder…, Kendiniz Yanıtlayın… | ⌘↩, ⌥⌘↩, ⇧⌘M |
| Yeni İstek…                                                      | ⌥⌘C          |
| Öncekiyle Karşılaştır ya da seçili ikisi                         | ⇧⌘D          |
| Pencerede Aç                                                     | ⌥⌘O          |
| adresleri kopyala, cURL Olarak Kopyala                           | ⌘C, ⌥⇧⌘C     |
| Koşul Ekle…                                                      | ⌥⇧⌘F         |
| Gövdede Bul, Sonrakini Bul, Öncekini Bul                         | ⇧⌘F, ⌘G, ⇧⌘G |
| kartın sonraki, önceki sekmesi                                   | ⇧⌘], ⇧⌘[     |
| Sabitle, HAR Olarak Kaydet…                                      | Boşluk, ⇧⌘S  |
| Listeyi Temizle, Kuralları Göster                                | ⌘K, ⌥⌘L      |

⌘↩, taslakta ya da duraklatılmış istekte yazdığınızı gönderir, kuralda kaydeder.

Görünüm › Araç Çubuğunu Özelleştir… pencerenin araç çubuğunu değiştirir; sütun adlarına sağ tıklamak sütunları seçer. Ayrıntılar Listenin Altında kartı alta alır.
