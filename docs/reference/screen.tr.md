# Ekranı okumak: öğeler, ref'ler, yerel görünümler ve ekran görüntüleri

[English](screen.md)

`read_screen` ve `take_screenshot` neyi gösterir, neyi dışarıda bırakır ve ekranın ardındaki görünümlere nasıl ulaşılır.

## Bir okuma, satır satır

```text
foreground: org.wikipedia
11 elements: ref role "label" x,y flags; 4 folded in, by selector
@b03m tappable "" id=touch_outside 540,1200 clickable
@d6bu text "Drag handle" 540,1202
@pvr5 tappable "Mount Ararat Highest mountain in Turkey Saved" 540,1381 clickable
```

Her satır bir öğedir: ref'i, rolü, sözcükleri, dokunuşun gideceği nokta ve bayrakları. Listenin ilk satırı kaç öğe olduğunu ve yinelenen kaç öğenin katlandığını söyler.

## Ref'ler

Bir ref, öğeyi ne olduğuyla adlandırır; bu yüzden kaydırmada ve yeniden çizimde geçerli kalır. Bir alanın ref'i, içine yazılırken de değişmez.

Bir alan, adından sonra içinde ne olduğuyla listelenir: `textField "Search" ="shoes"`. Bir seçicinin `text`'i, alan dolu olsun olmasın adla eşleşir. Bir parola alanında ne olduğu yazılmaz.

Öndeki sekme gibi seçili bir kontrolün bayrakları arasında `selected` vardır: `tappable "Library" 270,1860 selected`. `check_element` bunu `check` `selected` ile denetler.

## Bütün bir ekranda katlananlar

Bütün bir ekran, bir model daha az okusun diye yinelenenleri katlar. Seçiciler, ref'ler, flow'lar ve `record_session` yine her öğeye ulaşır.

- Etiketi kendisini zaten söyleyen bir satırın içindeki metin ya da simge ayrı bir satır almaz.
- Art arda gelen benzer 3 ya da daha çok satır tek bir başlığı paylaşır: `cell x=201 clickable: ref "label" y`.
- Yalnızca çevreleriyle ayırt edilen satırlar, onu yerlerinden sonra taşır: `@d62s "Add" 137 — Product 35`.
- Adı aynı olan ve çevresinde ayırt edecek bir şey bulunmayan kontroller id'lerini gösterir: `button "Aa" 606,1978 clickable — id=button_theme_dark`.
- Bir web sayfasının paragrafı tek satırdır: `p`, yeri, metinleri ve ref'iyle her bağlantı. Dokunuş o ref'i alır.
- Uygulamanın henüz çizmediği sözcükler tek satırdır: `12 placeholders (loading): their words are not drawn yet; read again`.

`selector` ile `read_screen`, en çok 3 eşleşme bulduğunda her birinin bütün sözcüklerini verir: bir makaleyi ya da uzun bir yorumu okumak için bunu kullanın. `raw: true` her öğeyi, dikdörtgeni ve üst öğesiyle, [kütüphanedeki](library.tr.md) gibi veri olarak verir.

## Bir okumanın dışarıda bıraktıkları

Bir okuma, bir kişinin o an dokunabileceklerini listeler. Şunlar satır almaz:

- ekranın dışında kalan ya da bir durum çubuğunun ya da gezinme çubuğunun altına kaymış olan
- bir listenin henüz yerleştirmediği satırlar
- adı olan bir kontrolün tam yerinde duran adsız bir kontrol
- bir simge yazı tipinin simge olarak çizdiği ve okuyana bir şey söylemeyen karakter
- bir sheet'in, bir iletişim kutusunun ya da başka bir görünümün örttüğü; [Eşleşme yoksa ya da birden çoksa](answers.tr.md#eşleşme-yoksa-ya-da-birden-çoksa) anlatır

Bir web sayfasında kendi sözcükleri olmayan bir resim dosyasının adıyla anılır: `120px-Harbour_map.svg.png`.

## Ekran klavyesi

Ekran klavyesi tek bir öğedir: `@keyboard keyboard`. Tuşları listelenmez ve ona dokunmak reddedilir.

| ne için             | çağrı                       |
| ------------------- | --------------------------- |
| yazmak              | `type_text`                 |
| giriş tuşuna basmak | `press_key` `enter`         |
| kapatmak            | `press_key` `hide_keyboard` |

Odakta bir alan yokken `type_text`, `NO_FOCUS` ile reddedilir. Önce alana dokunun ya da alanı hedef olarak verin.

iOS'ta klavye, yazılanı ilk harfi büyüterek, otomatik düzeltmeyle ya da kıvrık tırnaklarla değiştirebilir. Bir simulator'da oturumun ilk `type_text` çağrısı bunu kapatır ve sonunda geri koyar. Bir iPhone'da bu ayarlanamaz: yazdıktan sonra alanı denetleyin.

Uygulamanın kendi çizdiği bir düzenleyici, Flutter'daki zengin metin sayfası gibi, yalnızca düz ASCII alır. Başka harfler ve `replace` orada `UNSUPPORTED` ile reddedilir.

## Ekran görüntüleri

Bir resmin yanıtı, pikselinin nereye dokunulacağını söyler: `image 540x1200 px; its pixel x,y is tapped at x × 2.000, y × 2.000`.

| girdi             | ne yapar                                                                  |
| ----------------- | ------------------------------------------------------------------------- |
| `width`, `points` | resmin genişliği. Verilmezse uzun kenarı en çok 800 px'tir                |
| `file`            | resmi tam boyutta kaydeder ve gösterir. `inline: false` yalnızca kaydeder |
| `ref`             | resmi tek bir öğeye keser                                                 |
| `marks`           | resmin üstüne her öğenin dış çizgisini ve ref'ini çizer                   |
| `watchMs`         | o kadar ms içinde neyin kıpırdadığını resimsiz söyler                     |
| `strip`           | `watchMs`'e zaman damgalı kareler ekler                                   |

`ref` ve `marks` birlikte kullanılabilir ve bir PNG verir. İkisi de `watchMs` ya da `strip` ile kullanılmaz.

Değişmemiş bir ekranın ikinci resmi gönderilmez: yanıt bunu ve sonuncusunun ne kadar önce gönderildiğini söyler. Bir kez daha isteyin, gönderilir. `watchMs` cihazın canlı görüntüsünü ister: bir iPhone bunu iOS 27'den itibaren verir; vermeyen cihaz, nedeniyle `UNSUPPORTED` diye reddedilir.

## Android'de native view'lar

`views` ile `read_screen`, debuggable olsun olmasın her build'de öndeki activity'nin görünümlerini listeler. Her satırda görünümün sınıfı, yeri, kaynak id'si ve bayrakları vardır. İlk satır, ekranın çoğunu çizen çatıyı adlandırır.

Sözcük vermez: onları `views` olmadan `read_screen` okur. İletişim kutuları ve menüler kendi pencereleridir ve burada yer almaz.

Compose'un kendi içeriği, erişilebilirliğe verdiği düğümlerle, her biri rolüyle listelenir. Semantiği olmayan bir `Row`, `Column` ya da `Box` bunların arasında değildir; bir release build ise hiçbir composable'ı adlandırmaz.

### Tek bir görünümü ne yerleştirir

Bir `selector` da verilirse yanıt o tek görünüm ve layout parametreleridir: üst görünümü, `width` ve `height`, sonra dp olarak kenar boşluklarıyla bağlantıları, ağırlığı ya da gravity'si. Bunlar debuggable bir build'in içinden okunur. Başka bir build `no layout parameters: they are read from inside a debuggable build, which this app is not` der.

Compose'un yerleştirdiği bir görünüm `placed by Compose: no layout parameters` der. Başka bir hata ayıklayıcının tuttuğu bir uygulama, Android Studio'nunki gibi, `UNSUPPORTED` ile reddedilir.

## Bir simulator'da native view'lar

Bir simulator'da görünümler uygulamanın içindeki bir probe'dan gelir. Onu `launch_app` `restart: true` `probe: true` ile koyun. Bu oturumun sonraki açılışlarında da kalır ve bir okuma uygulamayı asla yeniden başlatmaz.

Her satırda görünümün sınıfı, yeri, erişilebilirlik kimliği ve etiketi, metni ve değiştiği yerde view controller'ı vardır. Güvenli bir alanın içindeki yazılmaz.

SwiftUI metnini kendisi çizer; bu yüzden bir SwiftUI ekranında az görünüm ve neredeyse hiç sözcük yoktur. Sözcükleri `views` olmadan `read_screen` ile okuyun.

Bir iPhone görünüm vermez: `views` ve `probe` orada reddedilir. Probe'u olmayan bir uygulama `UNSUPPORTED` ile reddedilir ve ipucu yapılacak açılışı verir.

### Bir görünümü kimin API'si değiştirir

Simulator'da ve Android'de, çatının ardından `origins: 212 SwiftUI, 31 UIKit, 9 system` gibi bir satır gelir. Kaynağı üstündeki satırdan farklı olan bir görünüm etiket taşır: `[SwiftUI]`, `[UIKit]`, `[Compose]` ya da `[Android views]`. `raw`, her görünümün kaynağını ve satırlara girmeyen katmanları verir.

### Tek bir görünümü ne kısıtlar

Bir `selector` da verilirse yanıt o tek görünüm ve onu yerleştiren kısıtlardır, her biri bir satırda: `leading = superview.margins.leading + 16 @1000`. Uygulamanın yapmadığı bir kısıt neyin yaptığını söyler, bir stack view'unki gibi: `(UISV-spacing)`. Hiç kısıtı olmayan görünüm `placed by SwiftUI` ya da `placed by its frame` der.

Seçici `id`, `text`, `role` (sınıf, `UILabel` gibi) ve `index` alır. Birden çok eşleşmede her biri index'iyle listelenir. Kıpırdamayı bırakmayan bir ekran `STALE` ile reddedilir.

Komut satırından konan bir probe `set_device restore` çağrısına kadar kalır. Hâlâ süren bir yakalamanın ağ probe'u ona eşlik eder: onu `capture_network` `stop` bırakır.

## Bir Flutter uygulamasının widget'ları

Bir Flutter debug build'inde `views` ile `read_screen`, Android'de ve simulator'da uygulamanın kendi widget'larını da ekler. Her birinde onu yapan dosya ve satır, sözcükleri ve bunları gösteren öğenin ref'i vardır. Hiçbir Flutter aracının çalışması gerekmez; simulator'da bunlar için probe da gerekmez.

Bir API 37 emulator'ında appdyno'nun test uygulaması şunu verdi:

```
Flutter widgets the app made, as built, a covered page's too (type file:line, :line in the file before it, "text" @ref of the element that shows it):
FixtureApp main.dart:13 > MaterialApp :20 > HomePage :20 > Scaffold :57
 Column main.dart:59
  Wrap main.dart:68
   ElevatedButton main.dart:71 > Text :73 "Send" @xzbf
```

- Ağaç, uygulamanın kurduğu her şeydir; bu yüzden üsttekinin altındaki bir sayfa da içindedir. 500 widget'ın ötesinde en son kurulanlar tutulur ve yanıt kalanını sayar.
- Dosya ve satır, bunları kaydeden bir build ister: `flutter run` ya da `flutter build apk --debug`. `flutter build ios --debug` kaydetmez ve yanıt bunu söyler.
- Bir release build'in verecek widget'ı yoktur. Ekranı başka her uygulamanınki gibi okunur.
- `raw: true` her widget'ı `widgets` içinde veri olarak da verir.
