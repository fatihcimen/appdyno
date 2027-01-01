# Denetçi: cihazın yanında performans, loglar, veri ve ayarlar

[English](inspector.md)

Cihazın ekranının yanındaki yedi sekme uygulamanın ne yaptığını gösterir ve cihazı bir ajanın kullandığı çağrılarla değiştirir.

⌥⌘I ile, hub'da ya da cihazın kendi penceresinde açılır:

| tuşlar | sekme                     | neyi yanıtlar                                                                          |
| ------ | ------------------------- | -------------------------------------------------------------------------------------- |
| ⌥⌘1    | Olaylar                   | cihazda neler oldu: [Olaylar](#olaylar) ve [Flow Kaydı](../guides/record-a-flow.tr.md) |
| ⌥⌘2    | Ağ                        | hangi istekleri yaptı. Bkz. [kendi sayfası](network-window.tr.md)                      |
| ⌥⌘3    | [Loglar](#loglar)         | uygulama ne yazdı, son crash'leri neler                                                |
| ⌥⌘4    | [Veri](#veri)             | dosyaları, tercihleri ve veritabanları                                                 |
| ⌥⌘5    | Ekran                     | [Erişilebilirlik](#erişilebilirlik), [Görünümler](#görünümler) ve [Tasarım](#tasarım)  |
| ⌥⌘6    | Cihaz                     | [Ayarlar](#ayarlar) ve [Uygulamalar](#uygulamalar)                                     |
| ⌥⌘7    | [Performans](#performans) | uygulama şu an ne kadar hızlı, yavaşladı mı                                            |

Her sekmenin adı simgesinin altındadır. Denetçi yedi ada yetmeyecek kadar darsa yalnızca seçili sekmenin adı görünür; ötekiler adlarını imlecin altında söyler. ⌘F açık panelde arar. ⌘R Erişilebilirlik'i, Veri'yi, Tasarım'ı, Cihaz'ı ve Uygulamalar'ı yeniden okur; ötekiler uygulamayı kendiliğinden izler. ⌘C, Olaylar'da, Uygulamalar'da, Erişilebilirlik'te, Veri'de ve Görünümler'de seçtiğiniz satırları kopyalar.

Kenarından sürükleyerek 320 ile 560 nokta arasında daraltıp genişletebilirsiniz. Dar pencerede kendiliğinden kapanır, yer açılınca geri gelir.

Panel gizliyken hiçbir şey okunmaz. Ölçüm ve kayıt, bir denetim ya da uygulamanın yeniden başlaması gibi onları bozacak işleri bekletir; panel bunu söyler.

## Olaylar

Bu cihazda olan her şey tek listede, en yenisi üstte: bir ajanın adımları, pencerede sizin yaptıklarınız, yakalama sürerken her istek ve logdaki uyarılar, hatalar, crash'ler.

Ekranın o anki hâlini görmek için bir satır seçin. Cihazın altındaki [zaman çizgisi](mirror-details.tr.md#zaman-çizgisi) aynı ana gider; orada tıklanan bir işaret de satırını burada seçer. Esc cihazı canlıya döndürür. **İsteği Aç**, seçtiğiniz isteği Ağ'da gösterir; çift tıklama da aynısını yapar.

Aramanın yanındaki menü listeyi **Sorunlar**'a, **Yapay Zekâ İstemcisi**'ne, **Siz**'e, **Ağ**'a ya da **Loglar**'a daraltır. Zaman çizgisindeki "2 sorun" listeyi yalnızca onlarla açar.

**Yapay Zekâ İstemcisi** bir ajanın işini çalıştırmalar halinde listeler. Bir çalıştırma istemciyi, saatini, kaç çağrı yaptığını ve kaçının başarısız olduğunu söyler; çağrıları okumak için açın. Yazılan metin uzunluğuyla görünür, gizli değerler gizlidir. **Çalıştırmayı Kopyala** bir çalıştırmayı metin olarak kopyalar.

Panelin altındaki **Flow'u Kayda Al**, bundan sonra olanları flow olarak saklar: bkz. [Ajanınızın yaptığını saklamak](../guides/record-a-flow.tr.md#ajanınızın-yaptığını-saklamak). Zaten listelenmiş olanlar flow'a dönüşmez.

## Performans

Panel öndeki uygulamanın CPU'sunu, belleğini ve kare hızını son bir dakikalarıyla gösterir. Cihazın vermediği bir değerin yerinde, nedeniyle birlikte, bir çizgi durur; asla 0 yazmaz. Bir simulator uygulamanın karelerini ancak bir ölçüm onu öyle başlattıktan sonra sayar: o zamana dek kare hızının satırında **Kaydırmayı Ölç** durur.

Ölçmek için **Açılış Süresi**'nin ya da **Kaydırma**'nın yanındaki **Ölç**'e basın ya da bir flow dosyası alan **Bir Flow Ölç…**'ü seçin. Uygulama yeniden başlar ve yansıtma yük bindirmesin diye penceredeki görüntü ölçüm bitene kadar durur. **Durdur** ölçümü erken bitirir, hiçbir şey saklanmaz.

**Sonuçlar** bu cihazda bu uygulama için ölçülenleri listeler. Her biri kendinden önceki temiz ölçümlerle karşılaştırılır: "Gerileme +553 ms", "İyileşme -40 ms" ya da "Karar verilemedi: 3/5 örnek". **Gösterge Panelini Aç** saklanan bütün ölçümlerin sayfasını açar. Karara nasıl varıldığı [Kapı](perf.tr.md#kapı) bölümündedir.

Bir akış **Gerileme yok**, **Gerileme bulundu** ya da nedeniyle birlikte **Karar verilemedi** ile biter. Daha çok örnek sonucu belli edecekse **Yeniden Ölç** bir kez daha ölçer ve ikisini birlikte değerlendirir.

### Canlı sayılar

**Performansı Göster** (⌥⌘P) her ölçü için cihazın yanına bir kart koyar: kare hızı, takılma, donan kareler, CPU, bellek ve ağ. Her cihazın verdiği:

| cihaz              | kare hızı  | takılma, donma                              | CPU, bellek, ağ |
| ------------------ | ---------- | ------------------------------------------- | --------------- |
| simulator          | pencerenin | yalnızca uygulama içi kare yakalama altında | okunur          |
| Android emulator'ı | cihazın    | okunur                                      | okunur          |
| Android telefon    | cihazın    | okunur                                      | okunur          |
| iPhone             | ekranın    | hayır                                       | CPU ve bellek   |

Kare hızının doğru bir değeri yoktur, çünkü duran bir ekran hiçbir şey çizmez. Yalnızca geç kalan karelerinin payına göre değerlendirilir. Bir iPhone'daki sayı ekranınkidir; yalnızca yansıtma bile onu 20 dolayında tutar.

## Loglar

Öndeki uygulamanın logu, geldikçe; token ve parolalar gizlenmiş olarak. **Her şey**'den **Yalnızca hatalar**'a bir düzey seçin, arayın ya da duraklatın. Görünümü Temizle yalnızca görünümü boşaltır, cihazın logunu asla.

Yanındaki **Crash'ler** uygulamanın son 5 raporunu listeler. Her biri ilk satırlarına ve raporun tamamının Mac'inizdeki yoluna açılır.

Sistemin kendi uygulamasının adı yazılır, logu okunmaz. iPhone'da log, oturumda uygulamanın ilk açılışından ya da okunuşundan başlar; panel ne zamandan başladığını söyler.

## Veri

Öndeki uygulamanın sakladıkları: dosyalar, tercihler ve SQLite veritabanları. Simulator'da, emulator'da, debug edilebilir bir Android uygulamasında ve geliştirme için imzalı bir iPhone uygulamasında çalışır. Android telefondaki bir release build okunamaz, panel de bunu söyler.

- **Dosyalar:** bir resmi, plist'i, JSON'u, metni ya da bir veritabanının tablolarını görmek için dosyayı seçin. **Masaüstüne Kaydet** bütün kabı kopyalar. **Dosya Ekle…** seçili klasöre kendi dosyanızı koyar. Panelin altındaki **…** içinde duran **Finder'da Göster** simulator'da çalışır.
- **Tercihler:** bir anahtar seçin, sonra **Yaz** ya da **Kaldır**; ikisinin de **Geri Al**'ı vardır. Uygulama önce durdurulur. iPhone'da tercihler yalnızca okunur. DataStore dosyası ve şifreli tercihler **Okunmayanlar** altında listelenir.
- **Veritabanları:** bir tablo ilk 50 satırını gösterir. Alana yazılan bir `SELECT` kopya üzerinde çalışır, böylece hiçbir şey geri yazılmaz. **CSV Olarak Kopyala** görünen satırları alır.

Token'a, gizli bir değere ya da parolaya benzeyenler gizlenir. Panelin altındaki **…** içinde duran **Gerçek Değerleri Göster** onları panel kapanana kadar bu pencerede gösterir; bir ajan bu yoldan asla almaz.

Simulator'da, App Group'ta olan bir uygulamanın grupları kendi verisinin yanında sunulur.

## Erişilebilirlik

Panel, ekran durduktan bir saniye sonra onu `check_screen` gibi denetler. Menü standardı seçer: başta WCAG 2.2 AA; ya da 2.1 AA, 2.0 AA veya 2.2 AAA.

Hatalar üstte durur; her biri Kesin, Olası ya da Bir kişi gerekir diye işaretlidir. Birini seçince cihazda işaretlenir. İyi uygulamalar ve hiçbir denetimin sınamadığı ölçütler sonda katlıdır. "Hata bulunmadı" bir uygunluk sonucu değildir; panel kaç ölçütün sınanmadığını söyler.

- **Ayarlarla Denetle** en büyük metin, öteki görünüm, Kontrastı Artır, Kalın Metin ve yatay ekranla yeniden denetler, her birini sonra eski haline getirir.
- **Baseline…** bir baseline dosyası alır, böylece yalnızca ondan sonra çıkanlar öne çıkar. **Baseline'ı Güncelle** dosyayı yazar ve kaç bulgunun girip kaçının çıktığını **Geri Al** ile söyler. Bkz. [Erişilebilirlik baseline'ı](../guides/accessibility-baseline.tr.md).
- **Dışa Aktar**, `scan.json`'ı, ekranın resmini ve her bulgunun kesitini Masaüstünde bir klasöre yazar.

Bir düzeltmeden sonra her bulgu Yeni, Hâlâ başarısız ya da Düzeldi der.

## Görünümler

Uygulamanın kendi görünümleri 3B katmanlar halinde, altında da ana hatlarıyla. Döndürmek için sürükleyin; **Aralık** katmanları birbirinden ayırır, **Önden Göster** geri çevirir.

Bir görünümü seçmek için tıklayın, arkasındaki için yeniden tıklayın. Cihazda işaretlenir; sınıfı, kimliği, sözleri, frame'i ve yerini belirleyen kısıtlar listenin altında durur. **Görüntüyü Kopyala** onu resim olarak kopyalar.

- **Simulator:** önce **Uygulama İçi Yakalamayla Yeniden Başlat**'ı seçin. Uygulama yeniden açılır.
- **Android:** her uygulama. Yerleşim parametreleri yalnızca debug edilebilir bir build'den gelir. Compose ekranı Compose'un düğümlerini gösterir.
- **SwiftUI:** panel, SwiftUI'ın üzerine kurulduğu UIKit görünümlerini gösterir; iOS 27.2'de kendi metin ve şekillerinden hiçbirini göstermez.
- **iPhone:** görünüm vermez.

## Tasarım

Ekranı bir Figma frame'iyle karşılaştırın: frame'in bağlantısını yapıştırın ya da dosyasını panele bırakın, sonra **Karşılaştır**'ı seçin. Bu panel hub'da çalışır.

Farklı, eksik ve fazla olanlar aradaki farkla listelenir: "12 pt daha aşağıda" ya da "dolgu #1E88E5, tasarımda #0D47A1" gibi. Birini seçince cihazda görürsünüz.

Cihazın altındaki çubuk karşılaştırmayı orada çizer: **Kaplama** her farkın çevresini çizer, **Soğan Kabuğu** frame'in resmini ekranın üstüne serer, **Yan Yana** yanına koyar.

Bağlantı, [Ayarlar](mirror.tr.md#ayarlar) › Figma'ya kaydedilen bir token ister. Dosya istemez. **Figma'da Yorum Yap…** yazdığınız yorumu gönderir ve yalnızca token yorum yazabiliyorsa görünür. Hiçbir ajan yorum gönderemez. Bkz. [Bir tasarımla](../guides/compare-a-screen.tr.md#bir-tasarımla).

## Ayarlar

Cihazın koşullarını `set_device` gibi değiştirin: karanlık mod, metin boyutu, dil, ağ hızı, pil, konum, proxy ve dahası. Her satır cihazın şu an okuduğu değeri gösterir; bir nokta burada değiştirdiğinizi işaretler.

**Tümünü Geri Yükle** değişenleri eski haline getirir ve basmadan önce her birini söyler. Pencereyi kapatmak ya da başka bir cihaz seçmek de aynısını yapar. Çalışan bir ajanın değiştirdiği, ajanda kalır.

- **Filtrele** bir satırı başlığından bulur.
- **Hazır Ayarlar** kayıtlı bir koşul grubunu tek seferde koyar, **Şu Ankini Kaydet…** şimdikileri bir adla saklar.
- **Sertifika**, bir proxy için cihaza bir CA koyar. Ona hemen güvenilir; satır kimin olduğunu **Geri Al** ile söyler. Bunu bu yoldan almayan bir telefonda, orada izlenecek adımları verir.
- Bu cihazda olmayanlar tek satırda katlıdır: "Bu simulator'da yok (7)".
- Telefonda Wi-Fi, mobil veri, uçak modu ve proxy buradan değiştirilemez, çünkü her biri hub'la bağını kesebilir.
- Simulator'daki bir uygulama yeni dili yeniden açılınca gösterir.

Her koşul ve onu hangi cihazın aldığı [Cihaz ayarları](device-settings.tr.md) sayfasındadır.

## Uygulamalar

Uygulamaları açın, kapatın, kaldırın ve kurun. Çift tıklama uygulamayı açar. Bir telefonda kaldırmak önce sorar ve uygulamayla birlikte neyin gideceğini söyler; bir simulator ya da emulator'da hemen kaldırır.

Kurmak için paketi panele ya da cihaza bırakın, **Kur…**'u seçin ya da **Son Derlemeler**'den birini alın. `.apk`, `.aab`, `.apks`, `.app`, `.ipa`, bir uygulamanın `.zip`'i ya da `.xcarchive` alır. **Temiz kurulum**'u seçmedikçe uygulamanın verisi korunur. Bkz. [Kurmak ve derlemek](apps.tr.md#kurmak-ve-derlemek).

iOS'ta sistemin uygulamaları da sizinkilerin altında listelenir. Android'de yalnızca kurulmuş olanlar vardır.
