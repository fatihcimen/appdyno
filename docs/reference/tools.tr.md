# Araçlar: bir yapay zekâ ajanı iOS ve Android cihazda neler yapabilir

[English](tools.md)

Bir MCP istemcisinin çağırabildiği 29 araç: bir uygulamayı okumak, kullanmak, test etmek ve ölçmek için, her biri bir örnek ve yanıtıyla.

Her biri aynı zamanda [bir komut](cli.tr.md) ve [kütüphanede](library.tr.md) bir çağrıdır. Her birinin neyin üzerinde çalıştırıldığı [Araçlar nasıl test edildi](tools-tested.tr.md) sayfasındadır.

## Bir bakışta

| grup                                | araç                  | ne için                                                                                         |
| ----------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------- |
| [Cihazlar](#cihazlar)               | `list_devices`        | neyin bağlı olduğunu ve hangi cihazın kullanıldığını görmek                                     |
|                                     | `use_device`          | kullanılacak cihazı ve test edilen uygulamayı seçmek                                            |
|                                     | `set_device`          | bir koşulu okumak ya da değiştirmek: karanlık mod, konum, ağ, katlanma                          |
|                                     | `manage_simulator`    | simulator ya da emulator listelemek, başlatmak, oluşturmak, kapatmak, sistemini indirmek        |
| [Pencere](#pencere)                 | `show_mirror`         | bir kişinin izleyip dokunabildiği canlı bir pencere açmak                                       |
|                                     | `ask_person`          | Face ID'de olduğu gibi işi bir kişiye bırakmak ve beklemek                                      |
| [Okuma](#okuma)                     | `read_screen`         | ekranı öğeler ya da native view'lar olarak okumak                                               |
|                                     | `check_element`       | bir öğeyi denetlemek ya da denetim tutana kadar beklemek                                        |
|                                     | `take_screenshot`     | bir resim almak ya da neyin hareket ettiğini görmek                                             |
| [İşlem](#i̇şlem)                     | `tap_screen`          | dokunmak, çift dokunmak ya da uzun basmak                                                       |
|                                     | `swipe_screen`        | kaydırmak, bir öğeye kadar kaydırmak, sürüklemek ya da pinch yapmak                             |
|                                     | `type_text`           | bir alana yazmak                                                                                |
|                                     | `press_key`           | bir tuşa ya da düğmeye basmak, klavyeyi kapatmak                                                |
|                                     | `run_steps`           | tek çağrıda birkaç araç çalıştırmak                                                             |
|                                     | `answer_alert`        | bir sistem uyarısını okumak ya da yanıtlamak                                                    |
| [Uygulamalar](#uygulamalar)         | `open_link`           | bir deep link ya da bir Ayarlar sayfası açmak, bir uygulamanın bağlantılarını listelemek        |
|                                     | `launch_app`          | uygulamayı başlatmak ya da baştan başlatmak                                                     |
|                                     | `manage_app`          | kurmak, durdurmak, temizlemek, izin vermek, derleyip çalıştırmak                                |
|                                     | `transfer_files`      | bir uygulamanın verisini almak ya da koymak, dosyaları, tercihleri, veritabanları, fotoğraflar  |
|                                     | `send_push`           | uygulamaya bir push bildirimi göndermek                                                         |
| [Denetim](#denetim)                 | `check_screen`        | erişilebilirliği denetlemek ya da kayıtlı bir görüntüyle karşılaştırmak                         |
|                                     | `read_logs`           | uygulamanın logunu, crash'lerini ya da bildirimlerini okumak                                    |
| [Kanıt](#kanıt)                     | `record_session`      | bir video, bir rapor, bir zaman çizelgesi ya da bir uygulamanın son saniyelerini saklamak       |
|                                     | `capture_network`     | HTTP trafiğini incelemek, mock'lamak, yavaşlatmak ve denetlemek                                 |
| [Uygulamanın içi](#uygulamanın-içi) | `inspect_app`         | bir web view'a, bir React Native uygulamasına ya da imzasız bir iPhone ekranına ulaşmak         |
|                                     | `debug_app`           | her thread'in ne yaptığını görmek, bir satırda ya da bir crash'te durmak, değişkenlerini okumak |
| [Ölçüm](#ölçüm)                     | `measure_performance` | açılışı, kaydırmayı, kareleri, CPU'yu, heap'i ya da o anki durumu ölçmek                        |
|                                     | `compare_performance` | çalıştırmaları bir baseline'a karşı denetlemek ya da saklanan bir trace'i sorgulamak            |
| [Yeniden oynatma](#yeniden-oynatma) | `run_flow`            | bir flow kaydetmek, modelsiz yeniden oynatmak, dışa aktarmak                                    |

Eski bir sürümden geliyorsanız: [1.2'den](../guides/upgrade-1.3.tr.md), [1.3'ten](../guides/upgrade-1.4.tr.md), [1.4'ten](../guides/upgrade-1.5.tr.md).

## Bir çağrı nasıl çalışır

- Bu sayfada _pencere_, bir cihazın `show_mirror`'ın, hub'ın ya da Mac uygulamasının açtığı canlı penceresidir.
- _Runner_, appdyno'nun bir iPhone'daki ya da simulator'daki yardımcı uygulaması, _ajan_ ise Android'deki yardımcısıdır. _Fixture_, appdyno'nun kendi test uygulaması `dev.appdyno.fixture`'dır.
- _Koşul_, appdyno'nun değiştirdiği ve geri koyduğu bir cihaz ayarıdır.
- _İzin listesi_, `--allow-devices`, `--allow-apps` ve `--allow-urls` seçeneklerinin bu sunucunun dokunmasına izin verdiği şeylerdir.

Hangi cihaz: `list_devices` ve `use_device` dışındaki her araç `device` alır; bir seri numarası ya da `use_device`'ın `as` ile verdiği ad. Hiçbirini vermeyen bir çağrı seçili cihazda çalışır. Seçili bir cihaz yoksa sunucunun `--device`'ını ya da bağlı tek cihazı alır. Tek bir çağrıda başka bir cihaz vermek seçili olanı değiştirmez.

Birkaç cihaz: bir oturum en çok 4 tane tutar. `as` ile `use_device`, seçili olanın yanında, sizin verdiğiniz kısa bir adla bir tane daha tutar ve `list_devices` onu `← held` diye işaretler.

Hangi sırayla: işlem yapan çağrılar geldikleri sırayla, birer birer çalışır. Birlikte gönderilen iki dokunuştan ikincisi, ilkinin bıraktığı ekranla karşılaşır; bu yüzden artık olmayan bir ref `STALE` ile reddedilir. Yalnızca okuyan çağrılar beklemez.

Sunucu, MCP'nin 2024-10-07 ile 2025-11-25 arasındaki sürümlerini ve 2026-07-28'i, stdio ve `--http` üzerinden konuşur. Araçlar hepsinde aynıdır.

## Her araç

Her kaydın biçimi aynıdır: aracın ne zaman kullanılacağı, girdileri, bir çağrının argümanları ve bir çalıştırmanın verdiği yanıt, bir de neyin reddedildiği.

- Kalın bir girdi zorunludur. İki noktadan sonra değerleri ya da varsayılanı gelir.
- `read`, bir işlemden sonra ekranın ne kadarının döneceğini söyler: değişen (`diff`), tamamı (`full`) ya da hiçbiri (`none`).
- Hedef bir `ref`, `x` ile `y` ya da bir `selector`'dır: [Hedefler](answers.tr.md#hedefler).
- Bir işlemin almadığı bir girdi `INVALID_ARGUMENT` ile reddedilir ve hiçbir şey yapılmaz.
- Komut satırında `appdyno tap-screen --json '{…}'` aynı argümanları alır.

[Ret kodları](answers.tr.md#ret-kodları) her kodu ve sonrasında ne yapılacağını içerir.

iOS'ta hedefsiz bir `type_text`, hiçbir alan odakta değilken ve klavye açık değilken, bir tuş gönderilmeden `NO_FOCUS` ile reddedilir: iOS odakta hiçbir şey yokken de tuş alır ve ilk tuş, kalanların içine düştüğü bir alanı odaklayabilir. iOS runner'ı `press_key` `delete` ve `tab`'ı da böyle reddeder; XCTest'in kendi yazması orada onu sonlandırıyordu. Tuşlar hiçbir alan klavye odağını bildirmeden giderse, bir kod girişinin gizli alanına ya da iOS 27.2.1'li bir iPhone'da, telefon yeniden başlayana dek, Ayarlar'ın arama alanına gittikleri gibi, runner uygulamanın alanlarını önce ve sonra okur ve `data`'da `noFocus: true` olur: metni tutan bir alan fazlası `verified: true` olur ve yanıt `typed` der; hiçbiri tutmuyorsa yanıt `sent the keys of … characters, but no field reported the keyboard focus and none read back holds them: read the screen for where they went` der.

Android'de hedefli bir `type_text`, dokunuşun odakladığı alana yazar; hiçbiri odağı almazsa, bir text-input layout'un alanını tuttuğu gibi, dokunuşun içinde olduğu küçük öğenin tek alanına yazar. Başka bir kontrole ya da tek alanı başka bir yerde olan bir ekrana veya sayfaya düşen bir dokunuş, o alana yazılmadan `NO_FOCUS` ile reddedilir. Dokunuştan önce odakta olan alana da, dokunuş onun üzerinde değilse, yazılmaz; Chrome yeni bir alanın odağını geç bildirir: yazma odağın geçmesini bekler, sonra odağı dokunuştaki alandan ister, hiçbiri almazsa metin reddedilir ve daha önce yazılan alana yazılmaz.

Uygulamanın çizdiği bir düzenleyici, bir Flutter notunun zengin metin sayfası gibi, bir alan değildir: klavye açıkken odağı yarım saniye tutmuşsa ve bir dokunuş varsa onu, orada bir alan olmadan, içeriyorsa, `type_text` ona düz ASCII metni tuş olarak yazar ve geri okumaz. Başka harfler ve `replace`, nedeni söylenerek hemen `UNSUPPORTED` ile reddedilir.

Bir iOS simulator'ında, yardımcılarıyla ya da onlarsız, odaktaki alana basılan bir klavye tuşu alanın metninden ve seçiminden runner tarafından geri okunur; bir iPhone'un tuşları önceden olduğu gibi, geri okunmadan gider. Alanın 1,5 s sonra hiçbir izini göstermediği bir tuşa yeniden basılır, çünkü barındırılan bir Mac'te XCTest ara sıra hiçbir uygulamaya ulaşmayan bir tuş gönderdi; alan 1,5 s daha okunur ve geç gelen ilk tuş geri alınır, böylece tuş bir kez girer. Az önce başlamış bir uygulamaya XCTest'in değiştiricili ilk tuşunun yapabileceği gibi düz tuşu olarak giren bir tuş geri alınır ve ona yeniden basılır. Alanın hâlâ göstermediği bir tuş yanıtta söylenir: "but the field read back does not show it". Düz bir harf ya da rakam alana yazılmış metin olarak gider: `type_text`'ten sonra klavyenin shift'i bir süre açık kalır ve o sırada basılan bir tuş büyük harf olarak geliyordu. Ne yaptığı okunamayan bir tuşa bir kez basılır: `enter`, `tab`, `escape`, `arrow_up`, `arrow_down`, `option` ya da `command` ile bir ok, başka bir kısayol ya da güvenli bir alana basılan bir tuş. Klavye odağı hiçbir alandayken basılan bir tuş ekrana gider ve yanıt bunu söyler: "no field had the keyboard focus: … went to the screen, and nothing was read back"; ne yaptıkları uygulamanın olan `enter`, `escape` ve `tab` bunu söylemez.

iOS'un klavyesi bir metni yazıldıktan sonra değiştirebilir: alan odağı bırakırken otomatik düzeltme ("Grace Hopper", iOS 27.2'de "Good" oldu), iki boşluk için bir nokta, kıvrık tırnaklar ve iki tire için bir uzun tire. Bir simulator'da bir oturumun ilk `type_text` çağrısı bunları kapatır; her koşul gibi geri alınır. Bir iPhone'da hiçbiri ayarlanamaz; adımdan sonraki bir `assert` bunu yakalar.

### Bir okumanın dışarıda bıraktıkları

iOS'ta ekranın üstündeki bir gezinme çubuğunun yukarısında, durum çubuğunun altında kalan ve o çubuğun kendi ekranından çubuğun altına kaymış olan, ekranın kenarının ötesindeki gibi dışarıda bırakılır, çünkü iki çubuktan birine bir dokunuş bir listeyi başına kaydırır; çubuğun kendi düğmeleri kalır, o ekranın üstündeki bir sayfa da.

Biri ötekini tutmayan, tek bir noktadaki dört ya da daha çok öğe, bir listenin henüz yerleştirmediği, başladığı yere yığılmış satırlardır: onlar da dışarıda bırakılır.

Tamamen ekranın dışındaki bir öğenin tuttuğu, ağaç onu nereye koyarsa koysun onunla birlikte dışarıda bırakılır: iOS 27.2, bir tablonun ekranın altındaki satırlarına ekranın tepesinde, görünür denen metinler verir; sözcükleriyle yapılan bir dokunuş orada gerçekte duranın üstüne düşerdi. Yarısından azı ekranda olan da dışarıda bırakılır; ekrandan uzun bir metin, görsel ya da denetim için ekrana sığanın yarısı yeterlidir, noktası da görünen bölümünün ortasıdır. iOS, kaydırılabilen bir menünün her satırını menünün sonundan sonraki yerinde verir: kendisini tutan kutuyla aynı genişlikte ve ondan uzun bir liste, satırlarını yalnızca o kutuda gösterir.

Bir okuma bir ekranın en çok 5.000 öğesini alır. Bundan çoğu olan bir web sayfasında iOS'taki bir okuma, görüneni ve içinde durduğu her şeyi ötekilerden önce tutar. iOS 27.2 kaydırılmış bir sayfanın öğelerini çizildiklerinden binde bir daha aşağıda bildirir; bir okuma onları çizildikleri yerde verir.

Unicode'un özel kullanım alanlarından bir karakter, bir React Native uygulamasınınki gibi bir ikon fontunun bir ikon çizdiği yer, bir okuyucuya hiçbir şey söylemez ve bir etiketin ya da metnin sözcüğü değildir: yalnızca böyle karakterlerden oluşan bir metin dışarıda bırakılır, yalnızca biriyle adlandırılmış bir kontrol ise, ikonunun bir ekran okuyucusu için olduğu gibi, adsızdır.

Adlı bir kontrolün kutusunun tam aynısını alan adsız bir kontrol, ağaçta nerede durursa dursun dışarıda bırakılır; bir React Native uygulamasının bir dokunulabiliri, bir ekran okuyucusunun adlandırdığı düğmenin yanına çizmesi gibi: adlı olana bir dokunuş ona bir dokunuştur.

Yalnızca türüyle adlanan bir şeyin kendi sözü yoktur: iOS'ta türünün adlandırdığı bir çubuk, `Tab Bar` ya da `Toolbar`, ya da telefonun dilindeki karşılığı, ve bir web sayfasının çizgisi, `separator`, listelenmez; başka türlü adlanan listelenir. Hiçbir şey tutmayan, 24 dokunma birimi ya da daha alçak adsız bir satır da, bir listenin satırları arasında bıraktığı boşluk, listelenmez.

Bir sayfanın, kendi sözcükleri olmayan bir görsel gibi dosyasıyla adlandırdığı bir resim, klasörü ve sorgusu olmadan dosyanın kendi adıyla adlandırılır, `120px-Harbour_map.svg.png` gibi. Tuttuğu sözcüklerle adlandırılan bir kontrol, aralarındaki bir alanı içine yazılanla değil alanın adıyla söyler; böylece bir arama çubuğu aranan şeyle adlandırılmaz. `check_screen` `accessibility` ve Mac uygulamasının Accessibility paneli bir öğeyi bir okumanın adlandırdığı gibi adlandırır: dolu bir alanı tuttuğuyla değil etiketi ya da ipucuyla.

### Ref'ler

Bir ref bir öğeyi ne olduğuyla adlandırır, bu yüzden kaydırmalarda ve yeniden çizimlerde kalır; kendi kimliği olmayan bir alan çevresindeki sözcüklerle adlandırılır, bu yüzden yer tutucusu gelirken ve içine yazılırken ref'i kalır. Çevresindeki başka bir alanı da tutuyorsa, her alanın satırında tek başına durduğu bir form gibi, kendi yer tutucusuyla, o yoksa etiketiyle adlandırılır: iki alan `@k3f9` ve `@k3f9-2` gibi tek bir ref'i ve ardındaki bir sayıyı almaz, bir form değişmeden önce okunan bir ref de adlandırdığı alanı ya da hiçbirini adlandırır. Kendi adı, yalnızca bir yer tutucusu ya da Compose'un text field'ı gibi içinde çizdiği bir etiketi olan bir alan, adından sonra içinde ne olduğuyla listelenir, `textField "Search" ="shoes"` ya da `textField "URL" ="https://example.com/feed.xml"` gibi; bir seçicinin `text`'i alan dolu olsun olmasın adla eşleşir; bir parolanınki yazılmaz. İçine yazılan her şey, uygulama ona ne derse desin, bir `textField`'dır; içine yazılabildiğini söylemeyen bir iOS text view'u ise, Ayarlar'daki bir dipnot gibi, bir `text`'tir.

Öndeki sekme ya da seçilmiş bir satır gibi seçili bir kontrolün bayrakları arasında `selected` vardır, `tappable "Library" 270,1860 selected` gibi: yalnızca en dıştaki, çünkü Android seçili bir view'un tuttuklarını da seçer. Android'in alt gezinme çubuğundaki gibi seçiliyken dokunuş almayan bir sekme bir metin değil, satırındaki ya da sütunundaki kardeşlerinin olduğu kontroldür. `read_screen` `selector` ile bir eşleşme için, `check_element` da `check` `selected` ile ağacın söylediğini söyler ve denetler; bu yüzden seçili bir sekmenin kendi metni de orada seçilidir. Bir kontrolü ve içindeki kendi metnini adlandıran bir seçici, bir dokunuşun yaptığı gibi kontrolü adlandırır.

### Bütün bir ekranda katlananlar

Bir yanıttaki bütün bir ekran, tekrar edeni katlar.

- Etiketi kendisini, büyük ya da küçük harfle, zaten içeren bir satırın içindeki düz bir metin ya da görsel ayrı bir satır almaz, "Home" sekmesindeki "home" adlı bir simge gibi; bir web bağlantısının kendi metni ve bir dipnotun işaretleri de almaz. Satırla aynı adı taşıyan ve satırın tam yerinde duran bir kontrol, uygulamanın bir yerde iki kez verdiği bir öğe ve içindeki düz bir metnin sözleriyle adlanan düz bir öğe de almaz; bir uyarının başlığıyla adlanması gibi, bunlar başlığın yerinde söylenir. İlk satır katlananları sayar.
- Safari'nin ya da Chrome'un gösterdiği bir web sayfası, okunduğu gibi söylenir. Sayfanın bir bloğunun yan yana tuttuğu metinler ve bağlantılar tek satırdır, onun paragrafı: `p` ve yeri, metinleri bütün olarak tırnak içinde, her bağlantı da sayfadaki yerinde ref'i ve sözleriyle, `p 200,516 "Istanbul," @c7e3 "[b]" "historically known as" @zkr4 "Constantinople" "," @exfo "[c]" "is the" …` gibi. Bir dokunuş o ref'i alır; bir seçici de bir bağlantıyı ya da bir metni kendi sözleriyle eskisi gibi bulur. Sayfanın satırları sayfadaki sırasıyla gelir, bir başlık başlığı olduğu paragraftan önce; ağacın önce-genişlik sırası ise bir başlığı üstündeki paragraflardan önceye koyardı. Bir başlık kendi satırıdır, `heading` (Chrome onu işaretler, Safari de düzeyini verir); bir kontrol, bir alan, bir görsel ve tek başına bir bağlantı da öyledir; bir liste madde madde söylenir, bir maddenin işaretine satır verilmez. Sayfanın listelenenleri tutan bir bölgesi, `banner` ya da `Names, region` gibi, ve bir başlığın kendi metni satır almaz.
- Kendi anahtarını içeren bir toggle, SwiftUI'ninki gibi, tek satırdır: içindeki anahtar, içindeki kendi sözlerinden bir kontrol ve onu çevreleyen, sözleri ve durumuyla adlanan hücre ("Bold Text 0") satır almaz; kendi sözlerinden bir toggle'ı çevreleyen ya da bir SwiftUI Form'unun bir satırı verdiği gibi onun kutusunun tam aynısını alan bir hücre de almaz.
- iOS 27'nin Ayarlar'ındaki bir hücre, ortasının üstünde kendi sözlerinden bir düğme tutar: hücrenin satırı ikisini birden söyler, metinlerini bir boşluk fazlasıyla birleştirse de (düğmenin "Capacity, 494,38 GB"si için "Capacity, 494, 38 GB"). Sözleri, tamamının üstündeki bir düğmenin sözleriyle başlayan bir hücre de öyledir; düğmesi, düğmenin simgesi ve metniyle "Send Feedback Paper Plane Send Feedback" diye adlanan, üstünde "Send Feedback" düğmesi duran bir SwiftUI List satırı gibi. Bir satırın sonundaki işaret, sistemin kapattığı bir `button "chevron"`, hiç listelenmez: bir dokunuş satıra ulaşır.
- Adı verilmiş bir düğmenin içinde, onun tam kutusundaki bir düğme, sözcükleri ne olursa olsun, adı verilmiş olanla söylenir; SwiftUI'ın bir Label tutan Button'ı böyle verir: dıştakine uygulama ad verir, "Repost" gibi, içtekine de çizdiği sembol ve metin, "Arrow Loop 12" gibi. İçtekinin sözcüklerinin sonundaki bir sayı, dıştakinin değeridir: `button "Repost" ="12"`. Ağaçta onun yanında, aynı kutudaki bir düğme kalır, çünkü başka bir şey yapıyor olabilir.
- İçindeki sözlerle adlanan bir satır, aynısının hemen ardından gelen bir adı bir kez söyler; harfsiz ya da tek karakterli bir değer, 3'e 3 biten bir skor gibi, kaç kez varsa o kadar kalır.
- Bir uygulamanın sözleri yüklenirken çizdiği yer tutucular, SwiftUI'nin her sözcüğü 16. düzlemin özel kullanım alanındaki tek bir SF Symbols glifinin dizisi olarak çizmesi gibi, tek satırdır, `12 placeholders (loading): their words are not drawn yet; read again`; glifleri hiçbir şeyi adlandırmaz. Tek başına böyle bir glif ve bir simge yazı tipinin glifleri, bir puanın beş yıldızı gibi, yer tutucu sayılmaz: özel kullanım alanlarının her karakteri gibi sözcüklerin dışında bırakılır.
- Art arda gelen, birbirine benzeyen üç ya da daha fazla satır tek bir başlığı paylaşır (`cell x=201 clickable: ref "label" y`).
- Yalnızca bağlamlarının ayırdığı satırlar da bir başlığı paylaşır; her biri bağlamını yerinden sonra taşır (`button x=339 clickable: ref "label" y — context`, ardından `@d62s "Add" 137 — Product 35`). Bir kontrolün bağlamı yalnızca kendi satırının sözcükleridir: bunlar gizliyse, uygulamanın arkasına çizdiği bir durum çubuğunun altındaki ilk satırınkiler gibi, bağlamı olmaz, sonraki satırınki de hiçbir zaman olmaz.
- Bir öğenin iki kez verdiği etiket bir kez gösterilir; benzer iki öğeyi ayıran bilgi, örneğin yerleri, yalnızca başka bir satır aynı adı taşıdığında gösterilir. Çevrelerinde onları ayıracak bir şey olmayan aynı adlı öğeler, uygulamanın onlara verdiği id'leri söyler (`button "Aa" 606,1978 clickable — id=button_theme_dark`); listede ve birkaç eşleşmeyi sayan bir rette.

Yalnızca metin katlanır: `selector` ile `read_screen`, seçiciler, ref'ler, diff'ler, flow'lar ve `record_session` yine her öğeye ulaşır. `selector` ile `read_screen`, en çok 3 eşleşme bulduğunda her eşleşmenin bütün sözcüklerini verir; ekranın bir okuması bunları bir satırın uzunluğunun ötesinde keser, bu yüzden native bir uygulamanın gösterdiği bir paragraf, bir makale ya da bir yorum gibi, orada bütün okunur. `raw: true`, yapılandırılmış yanıtta ağacın her öğesini de dikdörtgeni ve üst öğesinin index'iyle verir, [kütüphane](library.tr.md) bunu anlatır; verdiği bir ref `tap_screen`'in aldığı bir ref'tir.

### Android'de native view'lar

Android'de `views` ile `read_screen`, öndeki aktiviteyi sistemin ondan aldığı kendi dökümünden okur; her derlemede, hata ayıklanabilir olsun olmasın, probe olmadan: her görünümün sınıfı, dokunma birimlerinde yeri, kaynak kimliği ve bayrakları (`clickable`, `disabled`, `focused`, `selected`, `gone`, `invisible`), başlarında ekranın çoğunu çizen çatının adıyla. Sözcük vermez: onları `read_screen` okur. Kendi biçimindeki birinden sonra gelen iki ya da daha çok görünüm, tuttukları her şeyde aynı sınıflar, kimlikler ve bayraklarla, bir listenin satırları gibi, bütün olarak söylenen ilkinden sonra her birinin yeriyle tek satırdır: `ConstraintLayout ×7 more as the one above, at 0,440 0,680 …`; `selector` ile her birine önceki gibi ulaşılır.

Yanıt, görünümlerin dışarıda bıraktıklarıyla biter: gösterdiğinden fazlasını tutan bir kaydırma görünümünün ya da görünüm sayfalayıcının altında yerler onun yerleşiminin yerleridir, çünkü kaydırması görünümlerini değil çizdiğini taşır; aktivitenin üstündeki bir diyalog ya da menü kendi penceresidir ve orada yoktur; küçültülmüş bir derlemenin küçültücüsünün adlandırdığı görünümler ekranı tutuyorsa, R8'in Flutter'ınkini `V4.v`, Compose'unkini `p3` diye adlandırdığı gibi, framework'ü uygulamanın paketinde taşıdığı söyler: Flutter'ın ya da React Native'in motoru (`libflutter.so`, `libreactnative*.so`, `libhermes*.so`), ya da ajanın uygulamanın hiçbir düğümünü Compose'un diye işaretlemediği bir ekranda, yeniden adlandırılmış bir görünümün Compose'unki gibi odak alıp çizdiği yerde Compose. Not, etiketin neye dayandığını söyler; paket bir şey söylemiyorsa etiket Android views olarak kalır ve not, orada neyin çizdiğini hiçbir adın söylemediğini belirtir.

Compose'un kendi içeriği, önce okunan ekranın öğelerinden gelir: ajan, Compose'un yaptığı her düğümü listelediği `androidx.compose.ui.semantics.id` anahtarıyla işaretler; bu, düğümün zaten tuttuğu bir alandır, bu yüzden bir küçültücünün adları hiçbir şeyi değiştirmez. İşaretli her düğüm, onu tutan görünümün altında bir görünümdür: kökeni Compose, sınıfı `read_screen`'in adlandırdığı rolü (`button`, `text`, `image`, `textField`, `node`), yeri öğeninki; bir parola alanının metni orada yoktur. Tutan görünüm, dökümde tutan öğenin kaynak kimliğine sahip görünümdür, yoksa üstündeki hiçbir görünümün kaydırmadığı yerde, onun yerinde bir piksel içinde duran görünüm; ikisi de tek bir görünüm vermiyorsa, penceresi dökümde olmayan bir diyalogdaki gibi, düğümler aktivitenin görünümlerinden sonra ayrı listelenir, `Compose content whose holding view this read did not find` notuyla, ve hiçbir şey yakınlıkla eşleştirilmez. Compose'un çizmek için kullandığı görünümler sayılır ve listelenmez; uygulamanın bir `AndroidView` içindeki görünümü Android views olarak tutucusunun altında kalır, onu tutan composable'ın bir release derlemesinde bilinmediğini söyleyen bir notla. Etiket o zaman Compose'un düğümlerine dayanır ve paket okunmaz. Bir not, öğelerin veremediğini bir kez söyler: yalnızca yerleşim yapan composable'lar (semantiği olmayan `Row`, `Column`, `Box`) ve birleştirilmiş çocuklar listelenmez, bir release derlemesi hiçbir composable'ı adlandırmaz.

Önce ekran, `read_screen`'in okuduğu gibi okunur: hiçbir şey sormayan bir kilit açılır; PIN, desen ya da parola arkasındaki bir kilit `DEVICE_LOCKED` ile reddedilir.

Android'de asistanın sayfası öndeyken bir okuma pencere bulamaz: `read_screen` ve `launch_app` bunu söyleyerek `NOT_FOUND` yanıtını verir; asistan dinlemeyi bitirince, yaklaşık 10 s sonra, `press_key` `home` sayfayı kapatır: dinlerken hiçbir tuşu almayabilir. Görevinde başka bir uygulamanın penceresinin arkasında sonlanan bir uygulamayı (`background` ile `manage_app stop`'tan sonraki izin istemi gibi) bir başlatma başlatmaz, yalnızca o pencereyi öne getirir: `launch_app`, öndeki uygulamayı adıyla söyleyerek `APP_NOT_RUNNING` yanıtını verir.

Ana iş parçacığı sisteme 5 s içinde yanıt vermeyen bir uygulama `TIMEOUT` ile reddedilir. Android'de `probe` ile `launch_app` istendiği gibi başlatır ve probe gerekmediğini söyler.

### Bir simulator'da native view'lar

Bir simulator'da `views` ile `read_screen`, uygulamanın görünümlerini, `probe` ile `launch_app`'in uygulamaya koyduğu ve bu aracın uygulamayı sonraki başlatışlarının oturum bitene dek taşıdığı görünüm probe'uyla okur; bir okuma yalnızca probe'a sorar ve uygulamayı asla yeniden başlatmaz.

Okumaların aldığı uygulamaya, probe'un tutulduğu her uygulamaya ve öndeki uygulamaya aynı anda sorar ve ekrandakinin görünümlerini verir: her görünümün sınıfı, çözülmüş bir Swift adıyla ve dosyasına özel bir tür kendi adıyla, dosyanın hash'i olmadan, dokunma birimlerinde yeri, erişilebilirlik kimliği ve etiketi, metni (bir etiketin, bir alanın, bir düğmenin başlığı; asla bir güvenli alanınki ya da onun içindeki herhangi bir şeyinki değil), ne kadar saydam olduğu ve değiştiği yerde görünüm denetleyicisi, başlarında ekranın çoğunu çizen çatının adıyla, SwiftUI UIKit'ten ayrılarak. SwiftUI kendi metnini ve şekillerini kendisi çizer, bu yüzden bir SwiftUI ekranının az görünümü ve daha az sözcüğü olur: barındıran görünümleri, üzerine kurulduğu UIKit görünümleri, bir alan, bir liste ya da bir gezinme çubuğu gibi, ve uygulamanın UIKit olarak verdikleri. iOS 27.2'de view'lar SwiftUI'nin kendi sözcüklerinin hiçbirini tutmaz: iOS 27.2'li bir simulator'da fixture'ın SwiftUI ekranlarında, `read_screen`'in ana ekranda bulduğu 7 sözcüğün ve erişilebilirlik ekranındaki 9 sözcüğün hiçbiri view'larda yoktu; formdaki 9 sözcükten yalnızca UIKit alanlarının tuttuğu 3'ü vardı. `views` olmadan `read_screen` bu sözcükleri ve yerlerini verir.

Cihazın söylediği yerde yanıt, uygulamanın her görünümü kimin API'siyle değiştirdiğini söyler; bir simulator'da da Android'de de. Çatının ardından `origins: 212 SwiftUI, 31 UIKit, 9 system` gibi bir satır gelir ve kökeni üstündeki satırınkinden farklı olan bir satır bir etiket taşır: `[SwiftUI]`, `[UIKit]`, `[Compose]` ya da `[Android views]`. SwiftUI'ın yaptığı art arda görünümlerin ilki `(made by SwiftUI)` der, bir host `host` der ve bir representable kendi türüyle adlandırılır: `MapView (UIViewRepresentable)`. SwiftUI'ın değiştiricileri ve sarmalayıcıları, çıplak çizim katmanları ve Compose'un çizimde kullandığı görünümler satırların dışında bırakılır ve kendi satırlarında sayılır; `raw` onları, her görünümün `origin`, `part`, `from`, `clip`, `quad`, `order`, `paints` ve `modifiers` alanlarıyla birlikte tutar. Bir `selector` ile bir SwiftUI görünümü değiştiricileriyle ve `placed by SwiftUI: no constraints` ile, bir Compose düğümü `placed by Compose: no layout parameters` ile yanıtlanır. İçinde hiçbir köken olmayan bir okuma önceki gibi yanıtlanır.

Probe'u olmayan bir uygulamanın okunması `UNSUPPORTED` ile reddedilir; uygulamanın paketinin ne tuttuğunu söyler (Flutter, `Flutter.framework` ile; React Native, Hermes ya da `main.jsbundle` ile) ve ipucunda `launch_app restart:true probe:true` vardır, kendi widget'ları yine de gelen bir Flutter debug build'i dışında, aşağıdaki gibi; ana iş parçacığı 2 s içinde yanıt vermemiş bir uygulama `TIMEOUT` ile, iOS'un askıya aldığı, başka birinin arkasındaki bir uygulama da `APP_NOT_RUNNING` ile reddedilir.

Bir iPhone 17 simulator'ında, iOS 26.5, bir okuma fixture'ın ekranlarında 2 ile 26 ms, 273 görünüme kadar olan uygulamalarda 2 ile 17 ms sürdü.

Bir `selector` de verilirse yanıt, onun adını verdiği tek görünüm ve onu yerleştiren constraint'lerdir; her biri bir satır, önce görünümün kendi özelliği: `leading = superview.margins.leading + 16 @1000`. Uygulamanın koymadığı bir constraint onu neyin koyduğunu söyler, bir stack view'ın `(UISV-spacing)`'i gibi; içeriğin verdiği bir boyut da ne kadar sıkı tuttuğunu söyler: `(content size, hugs @250, resists @750)`. Selector bir görünümü, bir öğeyi adlandırdığı gibi adlandırır: `id` erişilebilirlik kimliğiyle, `text` etiketiyle ya da metniyle, `role` sınıfıyla, tam adıyla ya da yalnızca kendi adıyla (`UILabel`); `index` de birkaçından birini seçer. Birkaçı eşleşirse her biri, onu adlandıran index ile listelenir ve hiçbirinin constraint'i okunmaz. Constraint'i olmayan bir görünüm onu neyin yerleştirdiğini söyler: SwiftUI'nin yerleştirdikleri için `placed by SwiftUI`, onların constraint'i yoktur; öbürleri için `placed by its frame`. Probe bunları yalnızca o görünüm için, ikinci bir taramada okur; bu yüzden tüm ekranın okuması hiçbirini taşımaz. İki tarama arasında ekranın yerini değiştirdiği bir görünüm bir kez daha bulunur; durmadan değişen bir ekran `STALE` ile reddedilir. Bir iPhone 17 Pro simulator'ında, iOS 27.2, fixture'ın 131 görünümlü UIKit ekranı stack view'ının dördünü, rozetinin ve noktasının constraint'lerini `UIKitScreen.swift`'in koyduğu gibi, ekranın önceki okumasıyla birlikte 42 ile 150 ms'de verdi. Android'de satırlar layout parametreleridir.

Android'de satırlar görünümün layout parametreleridir; debuggable bir build'in, `android:debuggable` diyen birinin içinden okunur. Önce ebeveyn gelir, yalnızca bir layout türünü genişletiyorsa o türle birlikte: `in LinearLayout, horizontal, gravity center_vertical, weightSum 3` ya da `in ScrollView, a FrameLayout` gibi; sonra `width` ve `height`, `match_parent`, `wrap_content` ya da şu kadar dp olarak (ConstraintLayout'ta `0dp (match_constraint)`); sonra o türün bir görünümü neyle yerleştirdiği. Bir ConstraintLayout'un anchor'ları margin'leriyle gelir, `start = parent.start + 16dp` ve `top = @id/title.bottom + 8dp` gibi; ardından bias'ı, görünümün içinde olduğu chain ve chain'in stili, görünümün oradaki weight'i ve oranı. Bir RelativeLayout'un kuralları da aynı biçimde yazılır; bir LinearLayout'un `weight` ve `layout_gravity`'si ile bir FrameLayout'un `layout_gravity`'si de adlandırıldıkları gibi. Hiçbir anchor'ın almadığı margin'ler yazıldıkları gibi gelir (`marginStart = 4dp`, `margin = 10dp`), sonra padding. Bir değer yazıldığı dp ile, bir id de kaynak adıyla verilir. Kendi kuralları okunmayan bir layout türü, bir CoordinatorLayout'unki gibi, bunu son satırında söyler. Bunlar bir debugger'ın değişkenler panelinin okuduğu gibi, uygulamanın sürecine bir debugger bağlantısı üzerinden, `capture_network` `via: probe`'un girdiği yoldan okunur: alan alan, uygulamanın hiçbir metodu çağrılmadan ve hiçbir thread tutulmadan; bağlantı sonra bırakılır, uygulama da olduğu gibi sürer. Bir Compose layout'unun çizildiği görünümün içindeki bir görünüm `placed by Compose: no layout parameters` der; o görünümün kendisi de kendi satırlarından sonra, tuttuğunu Compose'un yerleştirdiğini, onun modifier'larına bu okumanın ulaşmadığını söyler. Debuggable bir build olmayan bir uygulama `no layout parameters: they are read from inside a debuggable build, which this app is not` der. Ekranın okumasındaki gibi olmayan bir görünüm `STALE` ile, başka bir debugger'ın tuttuğu bir uygulama, Android Studio'nun tuttuğu gibi, `UNSUPPORTED` ile reddedilir. API 36'lık bir emulator'da fixture'ın layouts ekranı, bir ConstraintLayout'ta, bir LinearLayout'ta, bir RelativeLayout'ta ve bir FrameLayout'ta, her görünümünü `res/layout/layouts.xml`'in yazdığı gibi verdi; her yanıt, önündeki ekran okumasıyla birlikte 220 ile 360 ms sürdü.

Çalışmayan ya da probe'u yanıt verirken iOS'un askıya aldığı bir uygulama (`home`'dan bir saniye sonra sorulan gibi) `APP_NOT_RUNNING` ile reddedilir: başlatmaları bir probe tutuyorsa bu aracın onu bir sonraki başlatması probe'u koyar, tutmuyorsa `probe` ile `launch_app`.

Komut satırından tutulan bir probe, `set_device restore`'a ya da o simulator'da probe tutan bir sunucu bitene dek kalır; sunucunun sonu hepsini bırakır. `restore` ve oturumun sonu, hâlâ süren bir yakalamanın ağ probe'unu tutulu bırakır ve bunu söyler: onu `capture_network` `stop` bırakır.

#### `list_devices`

Önce bunu çağırın; bir cihaz yanıt vermediğinde de. Hiçbir şeye dokunmaz.

| araç           | ne yapar                                                                                                                                                                                                                                                                                                                                                                                                          | girdiler            |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| `list_devices` | Bağlı telefonlar, simulator'lar ve emulator'lar: bu sunucunun hangilerini yönetebileceği, her birini kimin tuttuğu ve neyin engellediği; `selected` ile kullanılan cihaz: modeli, işletim sistemi sürümü, ekranı, ajan sürümü ve öndeki uygulama, bir iPhone'un hazırlığı da; bir telefonun sözcükleri olan `cloud` ile, bunların yerine [BrowserStack'in ve TestMu'nun](../guides/cloud-phones.tr.md) sundukları | `selected`; `cloud` |

```json
{}
```
Flutter widgets the app made, as built, a covered page's too (type file:line, :line in the file before it, "text" @ref of the element that shows it):
FixtureApp main.dart:13 > MaterialApp :20 > HomePage :20 > Scaffold :57
 Column main.dart:59
  Wrap main.dart:68
   ElevatedButton main.dart:71 > Text :73 "Send" @xzbf
```

Service'in adresi, uygulamanın başlarken log'a yazdığı satırdır, `The Dart VM service is listening on …`; logcat'ten ya da simulator'ın log'undan okunur, Android'de portu çağrı için `adb` ile yönlendirilir ve ardından geri alınır. Dolan bir log'dan gitmiş bir satırı `launch_app restart:true` yeniden yazdırır. Bir release build'in VM service'i yoktur: yanıt bunu oturumda bir kez söyler, görünümler ve ekran da eskisi gibi okunur. Bir profile build'in VM service'i vardır, widget inspector'ı yoktur. Dosya ve satır için widget'larının nerede yapıldığını kaydeden bir build gerekir, `flutter run`'ın ve `flutter build apk --debug`'ın kurduğu gibi; `flutter build ios --debug` kaydetmez, yanıt da bunu söyler. İlk okuma uygulamanın inspector'ına hangi paketin uygulamanınki olduğunu söyler, `runApp`'e verilen widget'ın yapıldığı paketi, DevTools'un yaptığı gibi; uygulama da bunu kapanana dek tutar. `flutter run` service'i tutarken okumalar araçla yan yana ona gider. O emulator'da, Flutter 3.50.1 ile, fixture'ın 54 widget'ı 498 karakterlik native view'larına 1.511 karakter ekledi, üç okumada da aynı. Flutter 3.47.9 ile kurulmuş açık kaynak bir uygulama olan Wonderous'ta, üç sayfanın üstündeki bir eser sayfası 1.475 ile 1.654 widget'tı, service'inin o emulator'da ve bir iPhone 17 simulator'ında 22 ile 238 ms içinde verdiği 768 ile 860 kB'lık bir ağaç; yanıt eser sayfasını bütün olarak verdi, emulator'da 8.538, simulator'da 8.299 karakterde, ve ondan önce kurulmuş kaç widget'ı dışarıda bıraktığını söyledi, üç okumada da aynı. `views` olmadan bir okuma değişmez, bir Flutter uygulaması için de başka her uygulama için de.

### Ekran görüntüleri

Bir ekran görüntüsünün yanıtı, pikselinin nereye dokunulacağını söyler: x ve y'si, dokunuş birimine ölçeğiyle çarpılır; bu bir tam sayıya bölmeyse bölme olarak söylenir, bir iPhone'un tam boyutlu resmi için `x/3`. Ölçek ve `width`, döndürülmüş olsun ya da olmasın ekranın şu anki duruşuna göredir; bir simulator'ın resmi öndeki uygulamasının durduğu gibi dikleştirilir. Ekrandan hâlâ başka türlü duran bir resim ölçek almaz ve yanıt ekranın dokunuş birimindeki boyutunu söyler.

`file` ile resmi tam boyutta, ya da `width` ne kadar genişlik isterse o genişlikte kaydeder ve yanında görüntüyü bir ekran görüntüsünün yaptığı gibi gösterir, yanıt onun boyutunu ve ölçeğini verir; böylece dosyanın geri okunması gerekmez; `inline: false` yalnızca dosyayı kaydeder. `file` olmadan görüntü, `width` ya da `points` başka bir şey istemedikçe uzun kenarında en fazla 800 px'tir; değişmemiş bir ekranın ikinci görüntüsü, son görüntü hâlâ geçerli olduğu için `INVALID_ARGUMENT` ile reddedilir. `watchMs` görüntü vermez, o kadar ms içinde neyin hareket ettiğini verir; `strip` buna zamanlı kareler ekler. Cihazın canlı görüntüsünü izler; bir iPhone ya da iPad bunu iOS 27'nin görüntü servisiyle verir: hiç vermeyen biri, bir şey söylediyse cihazın kendi sözleriyle, nedeniyle birlikte `UNSUPPORTED` ile reddedilir, görüntü servisi bunu söylediğinde `This version of the OS is too old: it said "Remote control requires iOS 27.0, watchOS 27.0"` gibi. Sistemi ne olursa olsun hiç canlı görüntü vermeyen bir cihaz, sistemi çok eski biri gibi değil, `Not supported on this device: it said "Remote control is not supported on this device."` ile reddedilir.

`ref` resmi o öğeye ve çevresindeki 12 dokunuş birimine keser; `marks` her öğenin dış çizgisini, sonra ref'ini dış çizgilerin üstüne çizer: öğenin kendi sözcükleri görünsün diye sol üst köşesinin hemen üstüne, orası daha önce çizilmiş bir ref'i örtüyorsa öğenin içinde sol üst, sol alt ya da sağ üst köşesine. Böyle bir yeri olmayan ref çizilmez ve yanıt onu sayar. İkisi birlikte, kesilen parçadaki öğeleri işaretler. Resim o zaman PNG'dir, çünkü host onun üstüne çizer ve JPEG yazmaz; `width` ya da `points` başka bir şey istemedikçe uzun kenarında en fazla 800 px'tir: bir kesit için cihazdan, öğe tek başına bu boyutu dolduracak kadar büyük bir resim istenir, cihazın elindekinden fazlası asla. Yanıt kesitin köşesini dokunuş biriminde ve ölçeğiyle verir: `its pixel x,y is tapped at 4 + x/3, 154 + y/3`. İkisi de `watchMs` ya da `strip` almaz; `file` PNG'yi, bir komut satırının `--out`'u gibi oraya kaydeder; artık ekranda olmayan bir ref, bir dokunuşunki gibi `STALE` ile reddedilir. Bir iOS 27.2 simulator'ında fixture'ın Network ekranı 368x800 px ve 13.417 B'lık bir JPEG olarak geldi, yaklaşık 390 görüntü token'ı; yalnızca Fetch düğmesi 201x132 px ve 2.179 B, yaklaşık 35; işaretli ekranın tamamı yaklaşık 15 kB, 10 ref'inden 9'u çizilmiş ve biri dışarıda bırakılmış olarak; her biri 3 seferin 3'ünde aynı. Bir Android 37 emulator'ında fixture'ın işaretli ana ekranı 12 kB'tı, 13 ref'inin hepsi çizilmişti. `q`, öbür küçük harflerin yüksekliğinde çizildikten sonra bir model iki resimden 22 ref'in hepsini doğru okudu; önceden üç `q`'yu `9` ya da `g` diye okumuştu.

### Erişilebilirlik standartları

`check_screen` `accessibility` bir WCAG standardına göre sayar: `wcag22-aa` (Level A ve AA'nın 55 ölçütü), `wcag21-aa` (50), `wcag20-aa` (38) ya da `wcag22-aaa` (86, Level AAA ile). Bir AA standardında, bir bulgunun ayrıca karşılamadığı AAA ölçütü `advisory` olarak adlandırılır ve sayılmaz. EN 301 549 (V3.2.1 ve V4.1.1), Section 508 ve ADA verilecek bir standart değildir: `scan.json` her ölçütün bunlardaki maddesini adlandırır. Boyutlar, WCAG2ICT'nin CSS pikselini okuduğu gibi okunur: iOS'ta point, Android'de dp.

Kuralların ölçtükleri:

| Kural                                                          | Ölçütler              | Neyi değerlendirir                                                                                                                                                                                                                               |
| -------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`                                                         | 1.1.1, 4.1.2          | adı olmayan bir kontrol; bir görüntü kontrolü 1.1.1'i de karşılamaz                                                                                                                                                                              |
| `field-label`                                                  | 3.3.2, 4.1.2          | etiketi ya da ipucu olmayan bir metin alanı                                                                                                                                                                                                      |
| `text-contrast`                                                | 1.4.3; 1.4.6 advisory | metnin renkleri arka planına karşı, ekran görüntüsünün piksellerinden ya da uygulamanın bildirdiği renklerden, WCAG2ICT'nin büyük metin boyutlarıyla, 18 pt ve kalın 14 pt; metnin boyutu bilinmeden 3:1 ile 4.5:1 arasında bir kişi karar verir |
| `nontext-contrast`                                             | 1.4.11                | bir kişinin dokunduğu bir simge, 3:1'in altında                                                                                                                                                                                                  |
| `duplicate-name`                                               | 2.4.6                 | aynı okunan iki kontrol, bir kişinin kararına                                                                                                                                                                                                    |
| `target-size`                                                  | 2.5.8; 2.5.5 advisory | 24'ün altı, yalnızca ortasındaki 24'lük bir daire başka bir hedefe değdiğinde başarısızlıktır; iOS'ta 44 pt'nin, Android'de tam dp'ye yuvarlanınca 48 dp'nin altı platformun kendi yönergesidir                                                  |
| `text-clipped`                                                 | iyi uygulama          | varsayılan boyutta platformun hiçbir yere yerleştirmediği karakterler                                                                                                                                                                            |
| `clipped-at-200`                                               | 1.4.4                 | `settings` `text` ile: büyük boyutta kesilen ama varsayılanda kesilmeyen bir metin; karakterler sayıldıysa kesin                                                                                                                                 |
| `text-not-resized`                                             | 1.4.4                 | `text` ile: çerçevesi 5 %'ten az büyüyen bir metin, yazı boyutu okunmadığından bir kişiye kalır                                                                                                                                                  |
| `lost-at-200`                                                  | 1.4.4                 | `text` ile: kaybolan bir denetim ya da metin; kendi kimliği varsa ve ekranda kayan bir şey yoksa olası, yoksa bir kişiye kalır                                                                                                                   |
| `overlap-at-200`                                               | 1.4.4                 | `text` ile: yalnızca büyük boyutta üst üste gelen iki öğe; iki metin için olası, biri denetimse bir kişiye kalır, çünkü çerçevesi çizdiğinden büyük olabilir                                                                                     |
| `orientation-locked`                                           | 1.3.4                 | `landscape` ile: cihaz döndürülmüşken dikey yerleşimde kalan uygulama, bir kişiye kalır                                                                                                                                                          |
| `contrast-pref-ignored`, `bold-pref-ignored`, `dark-unchanged` | iyi uygulama          | `contrast`, `bold` ya da `dark` ile: sistem çubukları dışarıda bırakılarak uygulama penceresinin piksellerinin 0,1 %'inden azı değişti, bir kişiye kalır                                                                                         |
| `layout-not-mirrored`, `clipped-long-text`                     | iyi uygulama          | bir flow'un `audit settings=rtl` ya da `long` satırı: sağdan sola kendi tarafında kalan öğeler; uzun sahte metinde kesilen bir metin                                                                                                             |

Bir bulgunun `rule` alanı, bu tablodaki gibi, kuralının kimliğidir; iOS'un kendi denetiminin bir bulgusunda `apple:` ve denetimin türü vardır: `apple:hitRegion`. O denetimin dokunmak için fazla küçük bulduğu, ağacın ise dokunulabilir göstermediği bir öğe, bir cümlenin kendi metni gibi, bir insanın kararına kalır.

iOS'ta sistemin kendi denetimi çalışır: adlandırdığı bir hedef çerçevesinden aynı boyutlarla değerlendirilir, kendi etiketi olmayan adlandırdığı bir kontrol olası bir başarısızlıktır, diğer türleri bir kişiye kalan bulgulardır. Kontrast bulgusu, aynı metnin appdyno'nun kendi ölçüsü onu başarısız saydığında ikinci bir bulgu değildir, başka yerde bir kişiye kalır; diğer her durağan metin ve alan Android'deki gibi ölçülür, bir anahtarın değeri ölçülmez. Bir bulgu W3C ACT'nin sonuçlarıyla `failed` ya da `cantTell`'dir ve `certain`, `likely` ya da `needs-human`'dır; bir `cantTell` her zaman sonuncusudur. Bir öğe için hiçbir zaman geçti denmez. `scan.json`'da bir kuralın çalıştığı ve karşısında hiçbir şey bulmadığı bir ölçüt bunu söyler: bu kurallar bir başarısızlık bulmadı; daha fazla test gerekir. Hiçbir yanıt uygunluk iddia etmez; uygunluk her ölçütün eksiksiz süreçler üzerinde değerlendirilmesini ister (WCAG 2.2 §5.2): hiçbir kuralın denemediği ölçütler her seferinde, bir kişi için listelenir.

Bir kontrast bulgusunun ne kadar emin olduğu, okunana göre. Okunan profiller: sRGB ve Display P3; bir PNG'nin cICP parçasına, ICC profiline ya da sRGB parçasına göre. Hiçbiri olmayan bir PNG, gAMA'sı ya da cHRM'si sRGB'ninkinden başkasını demedikçe sRGB okunur, başka bir profil ölçülmez.

| Okunan                                                                                                                                                                                                                                                                                                                                                                                                   | Sonuç                                    | Güven         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------- |
| uygulamanın kendi opak arka planı üzerinde bildirdiği, piksellerin uyuştuğu renkler, bildirilmiş boyutunun gerektirdiği oranın ya da 3:1'in altında                                                                                                                                                                                                                                                      | `failed`                                 | `certain`     |
| okunan bir profilin pikselleri, boyutunun gerektirdiği oranın altında, ya da büyük metin için fazla küçük, 18.662'nin altındaki bir çerçeveyle 4.5:1'in altında, bildirilmiş renkler de 3:1'den itibaren                                                                                                                                                                                                 | `failed`                                 | `likely`      |
| birden çok renkli bir arka plan, en iyi oranı bile gerekenin altında; 18 ile 18.662'nin altı arasında bildirilmiş bir boyut, 3:1 ile 4.5:1 arasında                                                                                                                                                                                                                                                      | `failed`                                 | `likely`      |
| gereken, en kötü ile en iyi arka plan arasında; rengine ulaşamayacak kadar ince bir çizgi; boyut bilinmeden 3:1 ile 4.5:1 arası; metnin yanında gerekenin altında ikinci bir renk, ana mürekkebi değil; piksellerin uyuşmadığı ya da 3:1'in veya 4.5:1'in öbür yanında kaldığı bildirilmiş renkler; bir alanın ipucu; Apple'ın appdyno'nun ölçemediği ya da geçer ölçtüğü bir metindeki kontrast bulgusu | `cantTell`                               | `needs-human` |
| devre dışı bir metin                                                                                                                                                                                                                                                                                                                                                                                     | uygulanamaz, sayılır                     |               |
| kesilmiş, örtülmüş, ekranın dışında, güvenli bir pencerenin, bir filtreyle renkleri değişmiş, renkleri bilinmeyen (okunmayan bir profil ya da filtre), fazla küçük, arka plandan ayrı hiçbir şey okunmamış                                                                                                                                                                                               | ölçülmemiş, `notMeasured` içinde sayılır |               |

## Adımlar, hareketler, uygulamalar ve ayarlar

### Tek çağrıda adımlar

`run_steps`, ekranlar arasında en fazla 30 adım çalıştırır. Bir ref ya da seçicinin yalnızca kendi adımı çalıştığında var olması gerekir. İlk başarısızlıkta durur, hangi adımda ve neden olduğunu söyler ve ekranı başarısız adımın kendi `read`'inin, o yoksa çağrınınkinin istediği gibi gösterir: son gösterilen ekrandan farkını, tamamını ya da `none` ile başarısız adımın kendi satırından başka hiçbir şeyi. Araç olmayan bir adım, hiçbir şey yapılmadan bütün çağrıyı reddettirir ve yanıt bunu söyler; bir istemcinin çağrısı gibi, argümanları `args` altında yazılmış bir adım da öyle: yanıt bir adımın `{ tool, ...arguments }` olduğunu söyler ve adımı yazılması gerektiği gibi verir. Bir adım kendi `device`'ını verebilir, vermezse çağrınınkinde çalışır; adımlar yazıldıkları sırayla, birbiri ardınca çalışır. Bir adımın seri numarasıyla verdiği bağlı bir cihaz, bir aracın `device`'ı gibi, hiçbir adım çalışmadan tutulur; ne tutulan ne bağlı olan ve kendinden önceki bir `use_device` adımının da adını vermediği bir cihazdaki adım, hiçbir şey yapılmadan çağrıyı reddettirir. Adımlar birden çok cihazdaysa her adımın satırı cihazının adıyla başlar ve her cihazın ekranı bir kez, son adımından sonra olduğu gibi gösterilir. Yanıtı hiçbir ekran göstermeyen son bir adımın, bir `capture_network` `check`'i gibi, ardından, ondan önceki adımların dokunduğu ekran çağrının `read`'inin istediği gibi okunur. Bir adımın değiştirdiğinin ne zaman geri konduğunu, bir `set_device` adımınınki gibi, onu söyleyen ilk adım söyler, başka hiçbiri söylemez. `{ tool: 'wait', ms: 5000 }` adımı, hiçbir koşul olmadan ve cihaza hiçbir şey göndermeden, 1 ile 15.000 arasında o kadar ms geçirir; bir videonun, sonraki adım ekranı okumadan önce oynaması için olduğu gibi. Bir kayıt onu bir flow'un `wait` satırı olarak tutar.

Aynı çağrıdaki bir bekleme hedefini aynı cihazda gösterdikten sonra hedefi orada olmadığı için reddedilen bir adım, aradan ne geçtiğini sonraki satırda söyler: `id="begin_button" was shown at step 2, and the screen changed to "Details" before step 4`; ekranı durulduktan sonra kendiliğinden ilerleyen bir uygulamada olduğu gibi. Ana ekrana, oradaki bir uygulama simgesine olduğu gibi, bir dokunuş, çağrı başına bir kez, `launch_app`'in bir uygulamayı daha sağlam açtığını ekler, çünkü uygulama öne gelene ve ekran durulana kadar bekler.

`timeoutMs` ile `check_element` ve seçiciler cihazda bekler, böylece ağaç bağlantı üzerinden yalnızca ekran değiştiğinde gönderilir.

### Uygulama bir işlemin altında ölürse

Uygulama bir işlemin altında ölürse işlem `APP_NOT_RUNNING` ile reddedilir: yanıt, işlemin ne yaptığını, crash raporundaki nedeni ve uygulamanın son log satırlarını, nedeni söyleyen ilk satırdan başlayarak verir. `run_steps` içinde bu, çağrıyı adımın adını vererek bitirir. Uygulamanın ölümüne bakış, uygulamanın hâlâ çalışıp çalışmadığı ya da crash raporları gibi gereken bir şeyi okuyamadığında hiçbir ölüm bilinmez ve yanıt bunu bir satırda söyler: `not checked for a crash: could not read whether it still runs: …`.

İzlenen uygulama seçili olandır, yoksa dokunuş hedeflenirken önde olandır; onu aynı çağrıda daha önceki bir başlatma ya da bağlantı açmış olabilir. Önceki bir crash geride uygulama bırakmadığı için başarısız olan sonraki bir adım, kendi hatasına `APP_NOT_RUNNING`'i ve ne yapılacağını ekler; bir flow'un adımı da öyle.

Bir saniyeden uzun süren bir işlemde uygulamanın süreci izlenir ve süreç gider gitmez, cihaz sonra ne yanıtlarsa yanıtlasın, işlem reddedilir: bir dokunuşun altındaki bir crash cihazın yanıtını süresinin sonuna kadar tutabiliyordu, bu da takılmış bir ajan gibi okunuyordu.

### Beklemeler ve seçiciler

`check_element`, açıklamasının söylediği gibi, bir çağrıda en fazla 15000 ms bekler; bir argümanın sınırını aşan bir sayı, ipucunda sınırıyla reddedilir. `check` `moves`, öğeyi ya da öğe verilmezse bütün ekranı `timeoutMs` boyunca, verilmezse 2000 ms, izler ve `expect: false` ile yalnızca kıpırdamadığında geçer; `equals`, bir `text` denetiminin beklediği metindir ve başka bir denetimle reddedilir, `expect: false` ise her denetimin tersini ister.

Bir öğenin görünmesini bekleyen bir bekleme, öğe durulmanın sessiz penceresi olan 200 ms'den sonra, önde aynı pencerelerle ve Android'de kayan bir pencere olmadan hâlâ oradaysa geçer: gelmekte ya da gitmekte olan bir ekranın bir karesi hiçbir beklemeyi geçirmez. Duran bir ekranda bu, sessiz pencereyi ve bir bekleme ya da okuma ekler: 2026-11-18'de tek başına bir bekleme, bir API 36 emulator'ünde önce 13 ms sürerken 226 ms, bir iOS 26.5 simulator'ünde önce 20 ms sürerken 251 ms sürdü, host load 10 ile 24 arasındaydı. Öğesinin yerleşmeden gittiğini gören bir bekleme bunu söyler: `it was shown, then the screen changed to "Details"`. İçeriği durmadan kıpırdayan bir ekran, bir banner gibi, öğe kaldıkça yerleşmiş sayılır.

Bir seçici, onu alan her araçta ve adımda, aralarında `read_screen` ve `check_element` de olmak üzere, `selector`'a girer, `{"tool":"tap_screen","selector":{"text":"OK"}}` gibi: sözcükleri en üstte verildiğinde, ipucunda çağrı bu biçimde gösterilerek reddedilir.

### Her araç neleri içerir

- `tap_screen`; `count: 2` ile çift dokunuşu ve `holdMs` ile uzun basışı, `swipe_screen`; `to` ile sürüklemeyi, `scale` ile pinch'i ve `pointers` ile serbest yolları içerir; bir çağrı bunlardan yalnızca birini alır, ikisi reddedilir. Bir kaydırmanın `direction`'ı içeriğin gittiği yöndür, `up` içeriği yukarı taşır; `until`, verilmezse 10 olan `maxSwipes` kadar kaydırır. `distance`, `x` ve `y` gibi dokunma birimidir, 10 ile 5.000 arası; `exact` içeriği o kadar kaydırır: `0.6` gibi ekranın bir payı bunu söyleyerek reddedilir. iOS runner'ı üzerinden, ekranının dönüşünü okuyamadığı düz yatan bir cihazda, masadaki bir iPad gibi, dik duran bir uygulamanın üzerinde tek parmağın düz bir yolu, `until` ve `exact`'in her çekişi gibi, XCTest'in sürüklemesiyle ilk noktasından son noktasına gider; bu sürükleme dönüşü uygulamadan alır ve yol başında ve sonunda ne kadar duruyorsa orada o kadar tutulur. Geniş duran bir uygulamanın üzerinde böyle bir arama bir iPad simulator'ında 15 denemenin 7'sinde satırını geçti; bu yüzden orada, dönen ya da geri giden bir yolda ve birkaç parmağın yolunda `UNSUPPORTED` ile reddedilir, çünkü cihaz ekranının hangi yönde durduğunu söylemez: onu dikeye çevirin ya da kaldırın.
- `press_key`; düğmeleri (`back`, `home`, `app_switch`, `volume_up`, `volume_down`, `mute`, `siri`, `power`, `lock`), bir klavyenin tuşlarını (`enter`, `delete`, `tab`, `escape`, `space`, `arrow_up`, `arrow_down`, `arrow_left` ve `arrow_right` ok tuşları ve önce basılı tutulan tuşlarla bir harf ya da rakam, `command+a` gibi; Android'de `command` Ctrl'dir) ve `home`'un kapattığı `control_center`, `notification_center` ile `spotlight`'ı, bir iPhone'da duruşuna göre; yan çevrilmiş bir iPhone'da `app_switch` `UNSUPPORTED` ile reddedilir, çünkü orada hiçbir sürükleme switcher'ı açmaz; bir saatte de `crown`, `crown_up` ve `crown_down`'u içerir ([Bir Apple Watch simulator'ı](#bir-apple-watch-simulatorı)). Bir tuşun adı büyük küçük harf fark etmeksizin okunur; `return` `enter`, `esc` `escape`, `backspace` de `delete`'tir. Bir harf küçük harftir, çünkü büyük bir harf aynı zamanda bir shift olurdu. `count` tuşa 100 kereye kadar yeniden basar; `type_text` de metnini alandakinin yerine koymak için `replace`, ardından bir `enter` için `submit` alır. iOS'ta `back` tuşu yoktur: bir simulator'da ve bir iPhone'da `back`, öndeki navigation bar'ın geri düğmesine dokunur; onu sözcükleriyle değil, UIKit'in verdiği adla bulur, çünkü sözcükleri önceki ekranın başlığıdır. Yanıt onu bar'ıyla adlandırır: `back: the back button "General" of the navigation bar "About"`. Ekranda böyle bir düğme yoksa, bir uygulamanın ilk ekranında ya da bir sheet'te olduğu gibi, önceki gibi reddedilir. Ekranı gittikten sonra bir an daha okumada kalan bir bar, bir SwiftUI yığınının bıraktığı gibi ekranın kenarının ötesinde gizliyse, yok sayılır.
- `manage_app`; `list`, `state`, `install`, `uninstall`, `clear`, `grant`, `revoke`, `reset_permission`, `run_job`, `stop` ve bu Mac'teki bir projeden `build_and_run` içerir: `scheme` ve `configuration` ile bir Xcode projesi ya da modülü `scheme`, varyantı `configuration` olan bir Gradle klasörü. `install` tek bir paketi `path` olarak (`.apk`, `.aab`, `.apks`, `.app`, `.ipa`, bir uygulamanın `.zip`'i, bir `.xcarchive`), ya da bir Android uygulamasının APK'sını `.dm` dosyaları ya da split APK'larıyla birlikte `files` olarak alır; ikisi de yoksa ya da bir klasörse bu Mac'te bulunan derlemeleri sunar, `fresh` de önce uygulamayı kaldırır: [Kurmak ve derlemek](#kurmak-ve-derlemek). Bir iPhone'da `suspend`, `resume`, `signal` ve `await_exit` de içerir: [Bir iPhone uygulamasının süreci](#bir-iphone-uygulamasının-süreci). Bir iPhone ya da iPad'de `list`, `devicectl`'in varsayılan olarak listelediği gibi bir geliştiricinin derleyip kurduğu uygulamaları verir; `all` diğer hepsini, sistemin uygulamalarını ve `devicectl`'in kendi açıklamasına göre App Store'dan gelenleri ekler: denenen iPhone'da 3 ve 74, bunların 71'i Apple'ın. `all` olmadan yanıt bunu listeden sonraki bir satırda, `no apps` da dahil, söyler; böylece listede olmayan App Store'dan bir uygulama kurulu değil sanılmaz.
- `transfer_files`; bir uygulamanın verisini yeni ya da boş bir klasöre alan `pull`, bir klasörden koyan `push` (uygulamayı durdurur ve klasörde olmayanı kaldırır), `media` ve `list`, `prefs`, `sql` içerir: [Bir uygulamanın dosyaları, tercihleri ve veritabanları](#bir-uygulamanın-dosyaları-tercihleri-ve-veritabanları). iOS'ta `app`, uygulamanın extension'larıyla paylaştığı container için bir App Group'un kimliği, `group.…`, olabilir: [Bir iPhone'un kendi koşulları, verisi ve izinleri](#bir-iphoneun-kendi-koşulları-verisi-ve-izinleri).
- `set_device`; `orientation`, `location`, `clipboard`, `dark_mode`, `text_size`, `reduce_motion`, `increase_contrast`, `bold_text`, `reduce_transparency`, `animations`, `locale`, `network`, `thermal`, `proxy`, `certificate`, `battery`, `airplane`, `wifi`, `mobile_data`, `fold`, `voiceover`, `color_filter`, `status_bar`, `liquid_glass`, `show_borders`, `standby` ve Android'de `doze`, `battery_saver`, `standby_bucket`, `background`, `compat`, `display` ve bir emulator'da `sensor`'ı; bir iPhone'da Ayarlar uygulamasında ayarlanan `web_inspector`, `auto_lock` ve `assistive_touch`'ı; tek seferlik `biometric`, `call`, `sms`, `keychain`, `memory_warning` ve `shake`'i; ve değiştirileni geri koyan `restore`'u içerir. `dark_mode` iki platformda da ayarlandığı gibi okunur, `on` ya da `off`. `orientation` cihazın durduğu gibi okunur, cihaz hangi yöne döndüğünü söylemiyorsa, bir iPhone gibi, yalnızca dik ya da yatık olduğu; bir simulator'da `face_up` ve `face_down` onu `devicectl` (Xcode 27) ile yatırır, ekranı durduğu gibi kalır; öyle geri okunur ve bir dönüş gibi geri konur; `location` bu aracın sabitlediği yeri okur, çünkü bir cihaz kendi konumunu söylemez. `call` bir telefon numarası alır, `end` ve numara ile çağrıyı kapatır; `sms` metni alır ve `title`'daki numaradan gelir, verilmezse 5551234.

### Bir uygulamayı başlatmak

`launch_app` uygulamayı başlattığını mı, yoksa çalışan birini olduğu ekranda öne mi getirdiğini söyler; `restart`, `args`, `env` ya da `language` ile çalışan birini önce durdurur ve uygulamayı başlattığını mı, yeniden mi başlattığını söyler. iOS'ta uygulamayı başlatan bir açılış, ekranı durgunlaştıktan sonra 1 sn daha izler; o sırada toplu gelen, bir ilk açılış sayfası ya da yüklenen bir ızgara, beklenip 2 sn daha izlenir: yanıt onu gösterir. Ekranı runner'ın okuduğu yerde, bir iPhone'da ve yardımcıları okumayan bir simulator'da, uygulamayı başlatan ve `restart`, `args`, `env`, `language` ya da `probe` almayan bir açılış, runner onu okuduğunda döner: yeni bir süreç okunabilmeden önce erişilebilirliğini yükler, bu bir GitHub runner'ında 15 sn ile 30 sn'den fazla sürdü, ve bu bekleyiş açılışındır, en çok 60 sn; ilk okumanın 15 sn'si değil. Cihazda olmayan bir uygulama iki platformda da `NOT_FOUND` olarak reddedilir; ipucunda `manage_app list` vardır. Başlarken sona eren bir uygulama, `read` ne olursa olsun ve hangi uygulama seçili olursa olsun, crash raporunun nedeni ve son log satırlarıyla `APP_NOT_RUNNING` ile reddedilir; nedenini söyleyen satır bütün verilir.

`language` `en-XA` uygulamayı uzun bir sözde dilde, `ar-XB` ise sağdan sola başlatır; adlar Android'in sözde yerel ayarlarınınkilerdir. iOS'ta bunlar Xcode'un sözde dillerinin başlatma argümanlarıdır: `-NSDoubleLocalizedStrings YES`, uygulamanın yerelleştirilmiş olarak aradığı her dizeyi iki kez; `-AppleTextDirection YES` ile `-NSForceRightToLeftWritingDirection YES`. Uygulamanın aramadığı metin, `Text(verbatim:)` gibi, olduğu gibi kalır. Android'de bunlar, başka herhangi biri gibi, uygulamanın kendi dilidir ve geliştirici seçeneği olmadan `cmd locale` ile ayarlanır; sözcükleri yalnızca APK'sı dize kaynaklarının en-XA ve ar-XB sürümlerini tutuyorsa değişir, bunları bir build'de `pseudoLocalesEnabled` yapar; sağdan sola yerleşim de yalnızca `android:supportsRtl` ile olur. Koddaki metin olduğu gibi kalır. Bir simulator'da `read_screen` bir metnin sözcüklerini erişilebilirliğinin verdiği gibi verir; bunlar en-XA altında, ekran onları iki kez çizerken tek kaldı: çizileni denetimin sözcükleri ve bir ekran görüntüsü gösterir. Sonra `types: ["textClipped"]` ile `check_screen` `accessibility`, ekranın bütün göstermiyor olabileceği metni söyler. Android'de platformun hiçbir yere ya da bir üç noktanın aldığı tek bir noktaya yerleştirdiği karakterleri sayar: fixture'ın Locale ekranında, bir Android 37 emulator'ında, İngilizce, en-XA ve ar-XB'nin her birinde 3 denetim, en-XA'nın kestiği tek satırı her seferinde ve başka hiçbir şeyi söylemedi: 3 doğru bulgu, hiç yanlış yok. Platformun her karakterini tek bir noktaya yerleştirdiği bir metin değerlendirilmez: bu, her karaktere verilen metnin kendi kutusudur; bir Android 37 emulator'ında bir WebView, bütün gösterilen bir makalenin her metni için bunu verdi, önce 29 yanlış bulgu olan şey artık hiçtir. iOS'ta sistemin kendi denetimidir; en-XA o satırı her kestiğinde onu söyledi, sığdığı yerde de, İngilizcede ve sağdan solda: bir iOS 27.2 simulator'ında 9 denetimde 3 doğru ve 6 yanlış bulgu. Bu yüzden iOS'un söylediği bir satırın kesilip kesilmediğini `take_screenshot` `ref` gösterir. Sağdan sola, ekranı ikisinde de 3 seferin 3'ünde aynaladı. Pencerenin Uygulamalar paneli bir uygulamayı bir kişinin yaptığı gibi, dil olmadan başlatır: Cihaz panelinin dil satırı ise cihazın tamamınındır.

### Bir değişiklik geri okunur

Her değişiklik geri okunur: yanıt `changed`'i yalnızca cihaz sonra öncekinden başka okunduğunda söyler, `restore` da yalnızca yeniden eskisi gibi okunan için "geri konuldu" der. `text_size` iOS'ta kendi boyutlarından biridir, `extra-small`'dan `accessibility-extra-extra-extra-large`'a kadar; Android'de 0,25 ile 5 arasında bir ölçek ya da `default`: başkası, aldıklarıyla birlikte reddedilir. Bir simulator'da bir erişilebilirlik boyutu Larger Accessibility Sizes'ı da açar ve iOS 27.2 onu sonra açık bırakır: önce yazılır, `restore` da onu boyuttan sonra geri koyar. Bir iPhone'da böyle bir boyuttan önce onu `set_device` kendisi açar; aynı biçimde yazılır ve geri konur. `set_device` `location`'ın sabitlediği bir konum da bir koşul gibi yazılır, böylece `restore` ve oturumun sonu onu gerçek konuma geri götürür. Android'de sabitlenen bir yer, kapalı olduğu yerde ihtiyaç duyduğunu açar: shell'in konum taklit etme hakkını ve konum anahtarını; ikisini de bir yeniden başlatma korur. Her biri yerden önce yazılır ve ondan sonra geri konur; hak en son konur, çünkü yerin test sağlayıcıları onunla kaldırılır.

Her değişiklik, yapılmadan önce, appdyno'nun cihazda bir yeri olduğu yerde cihaza da yazılır: bir Android cihazın bir yeniden başlatmanın koruduğu ve bir silmenin temizlediği `/data/local/tmp/appdyno.conditions` klasörüne ve bir simulator'ın kendi veri klasörüne. Doğrudan öldürülen bir sunucu onu orada bırakır, durum klasörünü sonraki sunucunun okumadığı bir sunucu da öyle; cihazdaki sonraki oturum, cihaz hâlâ ayarlananı okuyorsa her birini geri koyar ve bunu oturumu başlatan çağrının yanıtında bir kez söyler: `restored what an ended session left changed: network: full`. O zamandan beri başka bir elin değiştirdiği bir değer olduğu gibi bırakılır ve artık yazılı tutulmaz. Bir Android kaydı, sistem ayarı diskine yazdıktan sonra, geri konuşundan 3 s sonra gider; daha önce öldürülen bir emulator eski değerle açılırdı. Bir oturumun sonu bunu bekler; daha önce biten bir sunucunun bıraktığı kayıt, cihaz artık ayarlananı okumadığından sonraki oturumda gider. Bir iPhone'da böyle bir yer yoktur: bir sunucunun orada bıraktığı yalnızca bu Mac'in durum klasöründen geri konur.

### Hazır ayarlar

`set_device` `preset` birkaç koşulu tek çağrıda ayarlar: `value` her birini `name=value` olarak, boşluk ya da virgülle ayırarak adlandırır, `dark_mode=on text_size=extra-large locale=tr-TR network=slow` gibi; ya da daha önce kaydedilmiş bir hazır ayarın adıdır. Her biri, `set_device`'ın onu tek başına ayarladığı gibi ayarlanır: eski değeri önce yazılır, sonra geri okunur; böylece `restore` ve oturumun sonu her birini geri koyar. Koşul olmayan bir ad ya da `=` içermeyen bir sözcük adıyla söylenip atlanır; cihazın ayarlayamadığı bir koşul nedeniyle birlikte söylenip atlanır; başka türlü başarısız olan, nedeniyle söylenir. Hiçbir şey söylenmeden atlanmaz, ayarlanmış olan da ayarlı ve yazılı kalır. Yanıt cihazın her birinden ne okuduğunu verir; `data` da `changed`, `reads`, `skipped` ve `failed`'i tutar. `title` bir hazır ayarı o adla kaydeder: onunla verilen satırı, ya da `value` olmadan cihazda şu an yazılı olan koşulları, her birini şu an okunduğu gibi. İkisi de yoksa kayıtlı hazır ayarları listeler. Durum klasöründeki `presets.json`'da tutulurlar: bu Mac için ve her cihaz için tek bir liste. Bir hazır ayar yalnızca `set_device`'ın geri okuduğu koşulları tutar: ekran yönü, bir konum, pano, bir sertifika ve bir arama gibi bir kez olan şeyler onun parçası değildir. Bu, `set_device`'ın bir adı ve bir değeri daha demektir; kendi aracı ya da her koşul için bir parametre, her oturumun kataloğuna daha pahalıya gelirdi. Kaydedilen bir ad da bir kişiyle bir ajanın paylaştığı şeydir: Cihaz paneli aynı hazır ayarları sunar.

### Bir rota, ekran okuyucu ve renk filtreleri

`set_device` `location` değer olarak bir aracın okuduğu yerde ([aşağıda](#bir-araç-nereden-okur-nereye-yazar)) bir GPX dosyası alır: bir track'in noktalarını, yoksa bir rotanınkileri, yoksa waypoint'lerini. İlk noktası hemen sabitlenir, kalanlar kendi zamanlarında gelir, dosya zaman vermiyorsa saniyede bir nokta; her biri cihazın bir yeri sabitleme yoluyla. Yavaş bir cihazın geç kaldığı bir nokta atlanır ve zamanı gelmiş en son nokta alınır. `location` okunduğunda hangi noktada olduğu söylenir; `none`, başka bir yer, `restore` ve oturumun sonu rotayı olduğu yerde durdurur. Bir komut satırının süreci komutuyla biter, bu yüzden `appdyno set-device --name location --value route.gpx` yalnızca ilk noktayı sabitler ve bunu söyler; bir sunucu, bir flow ve kütüphane rotanın tümünü oynatır. Bir flow'da `setting location route.gpx` dosyayı flow'un yanında arar. Mac uygulamasında Cihaz panelinin konum satırında Rota… vardır; her yerden seçilen bir dosyayı oynatır.

`voiceover` ekran okuyucuyu açar ya da kapatır: bir simulator'da VoiceOver, Android'de TalkBack, cihazın çalıştırdığı başka erişilebilirlik hizmetlerinin yanında, TalkBack yüklüyse; yüklü değilse `on` `UNSUPPORTED` ile reddedilir. Onu açan yanıt bir kez, bir dokunuşun artık ne anlama geldiğini söyler: bir simulator'da appdyno'nun kendi dokunuşu bir kişininki gibi seçer, `tap_screen` `count: 2` işlem yapar; Android'de bir kişinin dokunuşu seçer, appdyno'nun dokunuşları yine işlem yapar. `run_flow`, bu aracın açtığı bir ekran okuyucu açık kaldıkça bir flow'u reddeder; flow onu kendisi bir `setting voiceover` satırıyla değiştiriyorsa reddetmez. Bir simulator'ın VoiceOver'ı simulator'ın içindeki bir yardımcıyla açılır; bu yardımcı VoiceOver'ın hareketler bildirimini okunmuş sayar, böylece bildirim uygulamanın üstünü kapatmaz.

`color_filter`; `grayscale`, `protanopia`, `deuteranopia`, `tritanopia` ya da `none` alır: iOS'un Renk Filtreleri (kırmızı/yeşil, yeşil/kırmızı, mavi/sarı) ve Android'in renk düzeltmesi (protanomali, döteranomali, tritanomali, gri tonlama). Bir simulator'da bir screenshot filtreyi gösterir. Android onu ekran çizilirken, screenshot alındıktan sonra uygular; bu yüzden onun screenshot'ları renklerini korur. `none` filtreyi kapatır ve Ayarlar'da son ayarlananı seçili bırakır. Bir iPhone'da ikisi de `devicectl` ile ayarlanır ve ondan geri okunur: VoiceOver `info voiceover` ile, filtre `info appearance` ile, çünkü bir telefonun screenshot'ı filtresini göstermez. VoiceOver'ı açmak, uygulamanın üstünde bir kişi için iOS'un kendi VoiceOver iletişim kutusunu gösterir (Öğreticiyi Başlat, VoiceOver'ı Kullan, Vazgeç): VoiceOver o açıkken tutar; kutu, VoiceOver yeniden kapandıktan sonra da ekran uyuyana dek uygulamanın üstünde kalabilir. İlk seferde iOS, VoiceOver'ın bildirim gönderip gönderemeyeceğini de sorar: `answer_alert` onu yanıtlar ve bir daha gelmez. VoiceOver açıldıktan sonra 3 s izlenir: iOS 27.2'de 13 açılışın 6'sında 3 s içinde kendiliğinden yeniden kapandı; böyle bir açılış bunu söyleyerek `UNSUPPORTED` ile reddedilir. İkisi de her koşul gibi `restore`'da ve oturumun sonunda geri konur; biri açıkken öldürülen bir oturumun bıraktığını bir sonrakinin başlangıcı geri koyar.

`bold_text` Kalın Metin'i açar ya da kapatır: bir simulator'da, VoiceOver gibi, içindeki yardımcıyla; Android'de API 31'den başlayarak Ayarlar'ın Kalın metin seçeneğinin yazdığı ağırlıkla, `font_weight_adjustment` 300; orada `off` bu ayarı siler, onu hiç ayarlamamış bir cihazda olduğu gibi. API 31'in altında `UNSUPPORTED` ile reddedilir, çünkü Android orada bir ağırlık uygulamaz; bir iPhone'da ya da iPad'de de reddedilir, çünkü orada onu ne `devicectl` ne `simctl` ayarlar.

### Temiz bir durum çubuğu, Liquid Glass ve StandBy

Bir simulator'da `status_bar` `on`, Apple'ın kendi ekran görüntülerinin durum çubuğunu çizer: 9:41, tam Wi-Fi ve çekim, bir operatör ve dolu bir pil; böylece bir `check_screen` görsel tabanı saatle farklılaşmaz. `HH:MM` biçiminde bir saat onun yerine o saati çizer, `off` da simulator'ın kendi çubuğunu geri verir. `on`, `off` ya da çizilen saat 9:41 değilse o saat okunur, `12:00` gibi; böylece açıkken verilen bir saat değişiklik olarak yanıtlanır ve `restore` öncekini geri koyar. Yalnızca `simctl status_bar` ile çizilir: bir uygulamanın okuduğu saat, ağ ve pil yine Mac'inkidir, yanıt da bunu söyler.

Android'de `status_bar` `on`, durum çubuğunu SystemUI'nin demo kipiyle sabit tutar: saat 9:41'de ya da `12:00` gibi verilen bir saatte, pil dolu, Wi-Fi ve mobil çubuklar tam, bildirim ya da durum simgesi yok. Yalnızca durum çubuğu böyle çizilir: uygulama gerçek pili, ağı ve saati okumaya devam eder. `off` onu bitirir. `on` okunur, ya da yanında demo kipine izin veren ayarla `off`, `off (allowed 0)` gibi; o ayar olduğu gibi geri konur. Açıkken yeniden ayarlanırsa reddedilir, çünkü cihaz gösterdiği saati söylemez. HyperOS 3'lü bir Xiaomi durum çubuğunu sabit tuttu, bildirim ve ağ simgeleri gitti, ama hangi saat istenirse istensin, 9:41 için de 12:05 için de 8:16 çizdi ve kendi pil simgesini korudu.

`liquid_glass` `0` (saydam) ile `1` (opak) arasında bir opaklık alır, iOS'un kendisininki `0.5`'tir; `show_borders` ve `standby` birer anahtardır. `standby` StandBy'ı yalnızca kilit ekranında gösterir: simulator'ın kilidi açıkken `off` okunur ve `on`, ekranı kilitlenene kadar reddedilir; `press_key` `lock` onu kilitler. İlk seferde iOS onu kendi Welcome to StandBy ekranıyla örter. Her biri, bir simulator'a ulaşan `devicectl` (Xcode 27) ile ayarlanır ve geri okunur, her koşul gibi `restore`'da ve oturumun sonunda geri konur; `devicectl` simulator'a ulaşamıyorsa her biri `UNSUPPORTED` ile reddedilir. iOS'un renkli görünümü (`--look-and-feel tinted`) sunulmaz: bir iOS 27.2 simulator'ı tek görünümü olarak Liquid Glass'ı listeler ve tinted'i bir şey demeden, hiçbir şeyi değiştirmeden alır. `liquid_glass`, `show_borders` ve `standby` bir simulator'ındır: Android ve bir iPhone onları reddeder.

### Doze, Pil Tasarrufu ve bir uygulamanın standby kovası

Android'de `set_device`, bir uygulamayı gece boyunca geride tutan durumları ayarlar; her biri her koşul gibi geri okunur ve geri konur.

- `doze` `on` cihazı derin Doze'a zorlar, `off` bırakır. Bu araç tuttuğu sürece `on (now IDLE)` okunur, değilse `off` ve cihazın kendiliğinden içinde olduğu durum. İçindeyken sistem uygulamanın işlerini bekletir (aşağıda), Android'in belgesine göre ağını ve alarmlarını da. API 37'li bir emülatörde ekran açıkken ve dokunuşlar boyunca sürdü.
- `battery_saver` `on` Pil Tasarrufu'nu açar, `off` kapatır. Hiç açılmamışsa `default (now off)` okunur. `off` kalıcı ayarını da kapalı bırakır, böylece bir sonraki fişten çekiş onu yeniden açmaz.
- `standby_bucket` bir uygulamayı `active`, `working_set`, `frequent`, `rare`, `restricted` ya da `never` kovasına koyar: `app`'in adlandırdığı uygulamayı, yoksa seçili olanı. Muaf bir uygulama, bir sistem uygulaması gibi, reddedilir. Emülatörde burada ayarlanan bir kova, uygulamanın bir açılışı boyunca kaldı.
- `background` `restricted` uygulamayı arka planda geride tutar, bir kişinin Kısıtlı pil seçimi gibi (`RUN_ANY_IN_BACKGROUND` `ignore`). `allowed` orada çalışmasına izin verir. Hiç ayarlanmamış olan `default (now allowed)` okunur.

`doze`, `battery_saver` ve `standby_bucket` yalnızca pille çalışırken geçerlidir, bu yüzden her biri önce cihaza fişten çekildiğini söyler. Bu, cihaz son şarjdan beri olan pil sayımını tutmayı kabul ettikten sonra olur: kabul etmeyen bir build reddedilir. `battery`, ilkinden önce bir kez yazılır ve `restore`'da ve oturumun sonunda hepsinden sonra geri konur; şarj cihazı da böylece geri takılır. Bu arada bir `measure_performance` enerji okuması pili tutulduğu gibi bırakır. Bir telefonun `battery` ile şarj cihazındayken tutulan seviyesine okuma için fişten çekildiği söylenir ve okumadan sonra yine o seviyede tutulur.

`manage_app` `run_job` uygulamanın zamanlanmış işlerini şimdi çalıştırır, `cmd jobscheduler run -f` gibi, her biri neyi beklerse beklesin; ya da yalnızca kimliğini `service`'in verdiğini. Yanıt, sistemin kendi iş geçmişinde başlangıç görülünce `ran` der. Derin Doze'da sistem böyle çalıştırılan bir işi de bekletir: yanıt beklediğini söyler, emülatörde iş Doze biter bitmez çalıştı.

### Hiç sorulmamışa dönen bir izin

Android'de `service` ile `manage_app` `reset_permission`, bir uygulamanın iznini hiç veri kaybetmeden, yeni kurulmuş gibi hiç sorulmamışa döndürür: izni geri alır ve kişinin iki bayrağını, user-set ve user-fixed'ı temizler. Bunu, sistemin aynı istemde sorduğu, uygulamanın istediği her izin için yapar: `location` hassas, yaklaşık ve arka plan konumudur. Sistem, bir geri almada yaptığı gibi uygulamanın sürecini bitirir ve uygulama bir sonraki isteyişinde yeniden sorar. `revoke` gibi önce kişiye sorar. Kişinin kendi yanıtları, her çalışma zamanı izninin verilip verilmediği ve iki bayrağı, önce yazılır ve `restore`'da ve oturumun sonunda geri konur. Uygulamanın istemediği bir izin, istedikleriyle birlikte reddedilir.

Android'de `grant` ve `revoke` aynı sözcükleri, `camera`, `microphone`, `location`, `contacts`, `notifications` ve `photos`'u, ya da bir iznin tam adını alır ve sözcüğün isteminin, uygulamanın istediği her izni üzerinde çalışır: `photos` görseller ve videolardır, çünkü sistemin fotoğraf ve video istemi ikisini birlikte verir; `location` ise hassas ve yaklaşık konumdur. Bir sözcükle verilen izin, kişinin ayrıca yanıtladıklarını, arka plan konumunu ve yalnızca seçilen fotoğrafları dışarıda bırakır; bunları tam adıyla verilen izin verir. Bir sözcükle geri alma ise istemin hepsini geri alır. Başka bir sözcük, sözcüklerle ve uygulamanın istediği izinlerle birlikte reddedilir; cihazın reddettiği bir izin de cihazın gerekçesini söyler.

### Bir uygulamanın hedef davranışları ve bir tabletin ekranı

`set_device` `compat`, Android 16'nın hedefi 36 olan uygulamalar için davranışlarını, bir uygulama için (`app`, yoksa seçili olan), uygulamanın hedefi ne olursa olsun tutar. Bunlar `UNIVERSAL_RESIZABLE_BY_DEFAULT`, `DISABLE_OPT_OUT_EDGE_TO_EDGE`, `DEPRECATE_UI_FONT_ENFORCE`, `ENABLE_USER_AGENT_REDUCTION`, `ALWAYS_RETURN_TRUE_HIDE_SOFT_INPUT_FROM_WINDOW`, `ENABLE_OVERLAY_TOUCH_PASS_THROUGH_OPT_IN_ENFORCEMENT`, `DO_NOT_SHOW_TOAST_WHEN_SECURE_SURFACE_SHOWN` ve `REMOVE_HIDDEN_SEND_INTENT_METHOD`'dur; her biri `on` ya da `off`, aralarında virgülle, ya da `none`. Değer, tutulan kümenin tümüdür ve dışarıda bıraktığı bir değişiklik uygulamanın kendi davranışına döner; aynı biçimde okunur. Her değişiklik, sistemin yaptığı gibi uygulamanın sürecini bitirir, yanıt da bunu söyler. Herkese açık bir build'de, debuggable olmayan bir uygulama için sistem yalnızca `UNIVERSAL_RESIZABLE_BY_DEFAULT` gibi overridable olarak işaretli bir değişikliği alır, kalanları reddeder: yanıt onun sözlerini verir. Yalnızca yeniden başlatmadan sonra etkili olan `RESTRICT_LOCAL_NETWORK` reddedilir, çünkü bu araç bir cihazı hiç yeniden başlatmaz.

`set_device` `display`, uygulamalara verilen ekranı tüm cihaz için, başlatıcısıyla birlikte ayarlar. `tablet` panelin boyutunu korur ve dar kenarını 600 dp yapan yoğunluğa geçer; Android 16'nın büyük ekran kuralları orada başlar. `1600x2560` gibi bir boyut, `320 dpi` gibi bir yoğunluk ya da ikisini, ve `default`'u da alır. Bir geçersiz kılma yokken `default (1080x2400, 420 dpi)`, bir tabletin yoğunluğunda `tablet (…)`, değilse ayarlananı okur. Sistem onu bir yeniden başlatmadan sonra da tutar, bu yüzden değişmeden önce yazılır; ağı üzerinden ulaşılan bir cihazda reddedilir, çünkü orada kopan bir bağlantı onu öyle bırakırdı. Geri konunca, hiç geçersiz kılma olmamış bir cihaz gibi, geride ona ait bir ayar bırakmaz.

Bunların her biri, her koşul gibi `restore`'da ve oturumun sonunda geri konur.

### Bir cihazın güvendiği CA

`set_device` `certificate`, bir uygulamanın HTTPS'i o CA'nın imzaladığı bir proxy üzerinden okunabilsin diye bir simulator'a ya da emulator'a bir CA sertifikası koyar: appdyno'nun kendi proxy'sininkini, `appdyno` olarak, yani çalışan `via: proxy` yakalamasının ya da bir simulator'da probe'un yanındaki proxy'nin ([web view'lar](#bir-simulatorda-web-viewlar)) CA'sını; ya da bir kişinin çalıştırdığı bir proxy'ninkini, bir aracın okuduğu yerdeki ([aşağıda](#bir-araç-nereden-okur-nereye-yazar)) dosyasıyla, PEM ya da DER. Bir anahtar ya da birden fazla sertifika tutan, ya da tuttuğu sertifika bir CA'nın olmayan bir dosya reddedilir. `value` olmadan bu aracın cihaza koyduğu CA'yı okur, `none` da onu geri alır. Her şeyden önce cihaza CA'ya güvenip güvenmediğini sorar: bu aracın koyduğu ama cihazın artık güvenmediği bir CA, bir silmeden sonra olduğu gibi, yeniden sorulur ve yeniden konur.

Her seferinde kişiye sorar; sertifikayı, başkasıysa onu vereni, SHA-256'sını ve geçerli olduğu günleri söyler, çünkü anahtarını elinde tutan, ona güvenen uygulamaların gönderdiklerini okuyabilir. Hiçbir seçenek onu önceden izinli kılmaz, soramayan bir istemci reddedilir, `--locked` ile başlatılmış bir sunucu da kimseye sormadan onu reddeder. Cihazın zaten güvendiği bir CA ne sorulur ne yazılır, ve asla geri alınmaz.

Önce SHA-256'sıyla yazılır ve yalnızca onunla, öteki koşullarla birlikte en yenisi önce geri alınır: `restore`'da, `none`'da ve oturumun sonunda, ölen bir sunucudan sonra da bir sonraki oturumun başında.

- **Bir simulator**: `simctl keychain add-root-cert` ile eklenir ve trustd'nin deposundaki kendi satırıyla geri alınır; bu, anahtar zincirini ve öteki her kökü olduğu gibi bırakır. `simctl keychain reset` o satırı bırakır ve her uygulamanın anahtar zincirini boşaltır. iOS 26.5 ve 27.2'de denendi.
- **Root'u olan bir emulator, bir `google_apis` imajı**: Ayarlar'ın koyduğu gibi cihazın kullanıcı deposuna, konusunun hash'iyle adlanan bir dosya olarak, ekran kilidi olmadan konur, çalışan uygulamalara da Ayarlar'ın sisteme söylettiği gibi söylenir. Bir uygulama kullanıcı deposundaki bir CA'ya yalnızca network security config'i kullanıcı CA'larını aldığı yerde güvenir; birçok debug build bunu `debug-overrides` içinde yapar, pek az release build yapar. Debuggable bir build'in HTTPS'i, cihazda hiç CA olmadan `capture_network` `via: probe` ile okunur. API 34 ve 37'de denendi. Sistem deposuna yazılmaz: Android 14'ten bu yana imzalı bir modülün içindedir ve yanına konan bir dosyaya güvenilmez.
- **Bir telefon ve root'u olmayan bir emulator, bir Google Play imajı gibi**: reddedilir ve bir kişinin ne yapacağı söylenir. Android'de: dosyayı cihaza kopyalayın, sonra Ayarlar'da Security & privacy, More security & privacy, Encryption & credentials, Install a certificate, CA certificate, Install anyway ve dosyayı seçin; Trusted credentials, User, sertifika, Uninstall onu geri alır. API 34 ve 37'de Ayarlar bunun için ekran kilidi istemedi. Bir iPhone'da appdyno'nun onun için tuttuğu CA, Mac uygulamasındaki Wi-Fi üzerinden iPhone kartının QR'ından ([appdyno'nun ağ proxy'si](#appdynonun-ağ-proxysi)), bu Mac'in adını taşıyan bir profil olarak yüklenir; bir kişi onu kamerayla Safari'de açar ve izin verir; ya da sunucu `--proxy-address` ile başlatıldıysa `appdyno` ile, yanıtın verdiği adresten, `http://<address>:<port>/appdyno-ca.crt`; bir kişi onu telefonda Safari'de açar ve indirmesine izin verir; sonra Ayarlar, Genel, VPN ve Aygıt Yönetimi, profil, Yükle; sonra Ayarlar, Genel, Hakkında, Sertifika Güven Ayarları ve Kök sertifikalar için Tam Güven'i etkinleştir altında ona tam güven; Apple'ın kendi sayfası bunları böyle adlandırır (Türkçede VPN ve Aygıt Yönetimi ile Sertifika Güven Ayarları iOS 27.2'de okundu). appdyno o CA'yı telefon için tutar, bu yüzden bu bir kez yapılır; telefon ona güvendiği sürece proxy'den geçen her uygulamanın HTTPS'i okunur, yalnızca test edilen uygulamanınki değil. Bir dosyayla, dosya orada açılır, AirDrop ya da e-postayla gönderilir. VPN ve Aygıt Yönetimi'ndeki Profili Sil onu geri alır. appdyno hiçbir telefonun ekran kilidini ayarlamaz ve hiçbir telefona CA koymaz.

Bir uygulamanın açık bağlantıları ve yeniden ele aldığı bir TLS oturumu, bitene dek kuruldukları güveni korur.

### Kaydedilmiş cihaz parolası

Kendini kilitleyen bir cihaz, kimsenin izlemediği bir çalıştırmayı durdurur. `set_device` `name: passcode` bir `value` ile o cihazın parolasını kaydeder ve o andan sonra kilit onunla açılır: `set_device` `name: unlock` ile ya da kilidin reddedeceği çağrının içinde; o çağrının yanıtı bir kez `unlocked with the saved passcode` der. Hiçbir şey kayıtlı değilse kilitli bir cihaz, önceki gibi, `DEVICE_LOCKED` ile reddedilir. Hiçbir şey kurulmadan sürülen bir iPhone parola yazamaz, bunu söyler ve hiçbir şey denenmez.

**Parolası olmayan bir telefon.** Parola istemeyen ve kilit ekranını ya da karanlık bir ekranı gösteren bir iPhone, bir sonraki okumadan önce test edilen uygulama başlatılarak, o yoksa Ayarlar başlatılıp Home ile ana ekrana dönülerek açılır ve o yanıt `its lock screen was up, with no passcode: opened` der. iOS 27'de Home tek başına ekranı yakar ama kilit ekranını açmaz; XCTest'in çizdiği, ana ekran çubuğundan yukarı kaydırma da onu yarıda bırakır. `set_device unlock` da onu açar; bir parola kayıtlı olsun ya da olmasın, `--no-passcode` ile başlatılan bir sunucuda da; yanıtı `opened: its lock screen was up, with no passcode` olur. Parolasını isteyen bir telefon kayıtlı olana gider; hiçbiri kayıtlı değilse `set_device unlock` `DEVICE_LOCKED` ile reddedilir: `it is locked behind its passcode, and none is saved for it`. `devicectl` yalnızca bir parolanın istenip istenmediğini söyler; bu yüzden `list_devices` kilit ekranını, çalıştığı yerde runner ile okur ve `on its lock screen, which no passcode guards` der; runner çalışmıyorsa `no passcode wanted` der.

**Ne saklanır, nerede.** Parola bir Mac'te oturum Anahtar Zinciri'ndedir; `dev.appdyno.device-passcode` servisinin, hesabı cihazın kimliği olan genel bir parolasıdır. Linux'ta `secret-tool` ile gizli servistedir; gizli servis çalışmıyorsa kaydetme reddedilir. Hiçbir zaman bir dosyada, bir ortam değişkeninde ya da bir bayrakta değildir. Bu kullanıcının kendi klasörü yalnızca birinin kayıtlı olduğunu, denemesinin işaretini ve yanlış denemelerin sayısını tutar: Mac'te `~/Library/Application Support/appdyno/passcode`, Linux'ta `~/.local/state/appdyno/passcode`; hiçbir değişken onu taşımaz ve hiçbir araç içine yazmaz; okunamayan bir sayı üç olarak okunur. İkisi de seri numarası için değil cihaz için tutulur, cihaz hangisi olduğunu söylüyorsa: bir emulator AVD'siyle, bir telefon kendi seri numarasıyla; böylece kabloyla ve Wi-Fi üzerinden bağlı bir telefon tek cihazdır ve bir porttaki başka bir emulator hiçbir şey bulmaz. Hiçbir araç, kütüphane çağrısı, log, rapor ya da kayıt onu geri vermez: değersiz `set_device passcode` yanıtı `saved`, `none saved` ya da `saved, and it did not open the device` olur ve `list_devices` `passcode saved` der. Onu kaydeden çağrı Activity'de, zaman çizelgesinde, uçuş kaydedicisinde ve bir raporda `set_device passcode •••` olarak görünür. Değer hiçbir gizli listesinde değildir, bu yüzden hiçbir ret ve hiçbir maske onun ne olduğunu söyleyemez: hiçbir yanıtta yoktur, çünkü hiçbir yanıt ve hiçbir hata ondan yapılmaz.

**Kaydetmek.** Bir ajan, kişisinin sohbette verdiğini `set_device passcode` ile kaydeder. `appdyno passcode set --device <id>` onu bir terminalde göstermeden sorar, terminal yoksa standart girdiden bir satır okur, böylece bir CI işi onu kendi gizli deposundan aktarır; hiçbir zaman bir bayrağın değeri değildir. Sohbette verilen bir parola sohbetin kendi dökümünde ve modelin bağlamında kalır; bunlar istemcinindir, appdyno'nun değil: komut satırının standart girdisi bundan kaçınır. Bir flow dosyası ve bir preset parola tutmaz: bir dosyadaki `setting passcode` ve parola adlandıran bir `setting preset` satırı hiçbir adım çalışmadan reddedilir, `setting unlock` ise herhangi bir adım gibidir. `appdyno passcode set` bağlı bir cihaz için kaydeder, bir simulator için kaydetmez.

**Nereye yazılır.** Yalnızca o cihazın kendi kilit ekranına; sürücü bunu parola okunmadan ve ilk tuştan önce denetler: asla bir uygulamaya, bir web sayfasına ya da bir uygulamanın içindeki bir sistem istemine, örneğin bir satın almaya ya da bir profil kurulumuna değil. Face ID, Touch ID ve satın almalar kişide kalır. Hem PIN hem parola kabul edilir; bir desen kaydedilemez ve yazılamaz.

- **Android**, cihazdaki appdyno ajanıyla. Sistem, kilit ekranının bir PIN ya da parolanın ardında açık olduğunu ve cihazın başladığından beri bir kez açıldığını söyler: ondan önce kilidi bir kişi açar. Ekran uyandırılır ve kilit ekranı girişine getirilir; odaktaki pencere sistem arayüzünün kendisinindir, üstünde sistemin kendi pencereleri ve klavyeden başka bir şey yoktur, PIN ya da parola girişi tuş alır ve bekleme göstermez. Ajan ardından tuşlara tek tek, bastığı her tuşun gittiği yoldan tuş olayları olarak basar; Enter'a yalnızca pencereler hâlâ öncekiyle aynıysa basar. Hiçbir kabuk komut satırı parolayı tutmaz.
- **iPhone**, runner ile. `devicectl` telefonun parolasını istediğini söyler ve runner önde ana ekran uygulamasını, kilit ekranının kendi işaretiyle ya da Home'un açtığı tuş takımıyla bulur. Her rakama o tuş takımındaki tuşunda XCTest'in olay sentezleyicisiyle basar; bu, `xcodebuild`'in tuttuklarına hiçbir tuşun etiketini yazmaz. Kilit ekranı tuş takımı göstermeyen, harfli bir parola reddedilir.
- **Hiçbir şey kurulmadan sürülen bir iPhone** bunu reddeder: onu imzalı runner yazar.
- **Bir iOS simulator'ının** parolası yoktur.

**Görüntüsü yok.** Ekran uyandırılmadan öncesinden deneme bitene kadar başka hiçbir çağrı cihazı okumaz, görüntülemez ya da ona dokunmaz: her biri onu bekler, bu yüzden zaman çizelgesinde ve uçuş kaydedicisinde ondan hiçbir şey yoktur. Bu arada bir Android kaydı bekletilir ve filmi, kilit açmadan önceki kareyi onun üzerinde ekranda tutar; kaydı durduran yanıt bunun ne kadar sürdüğünü söyler. Bir Android ekranını kaydeden başka herhangi bir şey ve bu Mac'te çalışan bir iPhone kaydı kilit açmayı reddettirir, çünkü kareleri her tuşu gösterirdi. Tuşlar ajana ve runner'a bir çağrının değeri olarak ulaşır; bunu bu Mac'in ya da cihazın hiçbir logu tutmaz. Mac uygulamasının canlı penceresi, cihazda açıksa, kilit ekranını yazıldığı sırada göstermeye devam eder.

**Yanlış bir parola.** Kaydedilmiş bir parola bir kez denenir. Cihaz kilitli kalırsa iki kilit açma da, biri yeniden kaydedilene kadar, `DEVICE_LOCKED` ile reddedilir: "the saved passcode did not open it: save the right one". Kaydetmeler arasında art arda üç yanlış her şeyi durdurur: her kilit açma ve her kaydetme, `set_device unlock` cihazı açık görene kadar, "3 wrong passcodes in a row: a person unlocks the device by hand first" ile reddedilir. Kişinin kendi kilit açması bu sayıyı kaldırır, cihazı açmamış bir parolanın işaretini kaldırmaz: yalnızca yeni bir kayıt denenir. Bekleme gösteren bir kilit ekranı deneme yapılmadan reddedilir. Bir iOS simulator'ı için kaydetme reddedilir: bir simulator'ın parolası yoktur.

**Kapatmak.** Kaydedildiği anda açıktır. `value: ""` ile `set_device passcode` ya da `appdyno passcode forget --device <id>` onu unutur. `appdyno mcp` ve `appdyno test` üzerinde `--no-passcode`, `APPDYNO_NO_PASSCODE=1` ya da kütüphanede `policy: { passcode: false }` bir oturum için kaydetmeyi ve iki kilit açmayı kapatır; `--locked` de kapatır; değişken kütüphane için de kapatır ve kapalıyken yapılmış bir çalıştırmadan yeniden çalıştırılan bir dosyada da kapalıdır. Yalnızca bir istemcinin çağrısı ya da bir flow adımı kilidi açar: Mac uygulamasının kendi okumaları, canlı pencere, `list_devices`, `doctor`, havuz ve arka plandaki bir denetim kilitli bir telefonu kilitli bırakır.

**Sınırlar.** Anahtar Zinciri öğesi, bu Mac'te aynı kullanıcı olarak çalışan herhangi bir program tarafından sistemin kendi anahtar zinciri aracıyla geri okunabilir. Depo parolayı dosyalardan, loglardan, raporlardan ve yanıtlardan uzak tutar; aynı kullanıcının başka yazılımlarından uzak tutmaz. Başında kimse olmayan kilidi açık bir telefonu yakınındaki herkes kullanabilir. Bir yönetim kuralının birkaç yanlış denemeden sonra sildiği bir cihaz üçten azında da risk altındadır. Mümkünse yalnızca teste ayrılmış bir cihaz ve başka hiçbir yerde kullanılmayan bir parola kullanın.

### Bir uygulamanın dosyaları, tercihleri ve veritabanları

`transfer_files`, bir uygulamanın verisini cihazın açtığı yerde okur: bir simulator'ün container'ı, bir emulator'de ya da telefonda `run-as` ile debug edilebilir bir Android uygulamasınınki ve `devicectl` ile geliştirme için imzalanmış bir iPhone uygulamasınınki. Bir release build ya da App Store'dan bir iPhone uygulaması nedeni söylenerek reddedilir. iOS'ta `app`, uygulamanın extension'larıyla paylaştığı container için bir App Group'un kimliği, `group.…`, olabilir.

- `list`, dosyalarını boyutlarıyla bir ağaç olarak verir: `path` altında ya da en üstten, `value` düzey derinliğinde, verilmezse 2. Bir klasör, dosyalarının toplamıdır; derinliğin ötesindeki bir klasör kaç dosya tuttuğunu söyler. iOS'ta bunlar `Documents`, `Preferences`, `Caches` ve `Application Support` ile `Library`, `tmp` ve `SystemData`'dır; Android'de uygulamanın `lib` bağlantısı dışında `files`, `shared_prefs`, `databases`, `cache`, `code_cache` ve `no_backup`. Bir liste en çok 200 satır verir ve kaç tane daha olduğunu söyler.
- `prefs`, tercihlerini her anahtar türü ve değeriyle okur: iOS'ta uygulamanın kendi `UserDefaults`'ı ve `Library/Preferences` içindeki her başka suite, `app: group.…` ile bir App Group'un suite'i; Android'de her `SharedPreferences` dosyası. `path` bir dosyayı ya da suite'i, `key` bir anahtarı adlandırır; 200 karakteri aşan bir değer kesilir. Baytları UTF-8 metin olan bir data değeri o metindir, bir uygulamanın `true`'yu ya da JSON'u data olarak tutması gibi: `last-state (data, as text): {"count":4}`; başka baytlar base64 kalır. Anahtarından ya da biçiminden, olduğu gibi ya da o metin olarak okunduğunda token, secret ya da parola gibi görünen bir değer, log'lar ve istekler nasıl okunuyorsa öyle `•••` olur ve yanıt kaçını gizlediğini söyler. Bir kişi onları Mac uygulamasının Veri panelinde görür. Bir simulator'da en üstten `list` ve `path` ya da `key` olmadan `prefs`, sonunda uygulamanın içinde olduğu App Group'ları, simulator'ın onları yetkilerine göre listelediği gibi adlandırır: `App Groups: group.dev.example.shop; app with one reads its data`.
- `key` ve `value` ile `prefs` bir anahtarı yazar: varsa kendi türünde, yoksa JSON'un verdiği gibi, bir metin, bir tam sayı, bir sayı, `true` ya da `false`; `value: null` onu siler ve önce sorar; hiçbir yazmanın geri koyamayacağı bir tarih, veri, liste, sözlük ya da küme uygulamanın silmesine kalır ve reddedilir. Uygulama tercihlerini bellekte tuttuğu ve eskilerini geri yazacağı için önce durdurulur; yanıt anahtarı geri okur. Bir agent'ın yazdığı, yazılmadan önce not edilir ve `set_device` `restore` ile ve oturum sonunda geri konur; bir komut satırınınki `restore`'a dek kalır. Bir kişinin Veri panelindeki düzenlemesi kalır.
- `sql`, SQLite veritabanlarını, `.db`, `.sqlite`, `.sqlite3` ya da `.store` ile biten dosyaları, her tabloyu satır sayısıyla listeler. `value` ile `path`'in adlandırdığı veritabanında tek bir `SELECT` çalıştırır ve ilk 50 satırını verir. Her okuma, bu Mac'teki bir kopyadandır: veritabanı `-wal` ve `-shm`'iyle, uygulama kopyalanırken yazdıysa yeniden alınır ve Mac'in `sqlite3`'ü ile salt okunur ve güvenli kipinde okunur: ikinci bir ifade, bir yazma, `ATTACH` ve kabuğun komutları reddedilir ve cihaza hiçbir şey geri gitmez. Kopyalanan şey bir dosya olmalıdır: bir bağlantı olan ya da bir bağlantının ardında duran veritabanı, `-wal` ya da `-shm`, bu Mac'in bir dosyasını gösterebileceği için `INVALID_ARGUMENT` ile reddedilir. Bir hücre, bir tercihin değeri gibi, sütunundan ya da biçiminden gizlenir: bir token'ın sütununa başka bir ad veren bir sorgu, `SELECT token AS t` gibi, biçimi ele vermedikçe onu gösterir.

Bir simulator'de bir tercih, onları tutan daemon'a soran simulator'ün kendi `defaults`'ı ile okunur ve yazılır, böylece uygulamanın az önce yazdığı bir değer geri okunur. Android'de dosya, uygulama durdurulmuşken yerinde düzenlenir ve SharedPreferences'ın bitiremediği bir yazmadan sonra bıraktığı yedek silinir, çünkü uygulama onun yerine onu okurdu. Bir iPhone'da bir tercih, daemon'un uygulamadan birkaç saniye sonra yazdığı dosyasından okunur ve hiç yazılmaz: daemon uygulamanın tercihlerini bellekte tutar ve uygulamanın bir sonraki başlangıcında yerlerine konan bir dosyanın üstüne onları geri yazar; iOS 27.2'deki bir deneme bunu gösterdi, bu yüzden bir yazma bunu söyleyerek reddedilir.

Okunmayanlar: yalnızca uygulama okuduğu için yanıtın adlandırdığı Android'in DataStore dosyaları ve şifreli tercihleri; `run-as`'in açmadığı bir release build'in verisi; ve geliştirme için imzalanmamış bir iPhone uygulaması.

## Önce kişiye sorulanlar

```text
emulator-5554 device sdk_gphone64_arm64 (emulator)
```

Reddedilir:

- `DEVICE_GONE`: hiçbir cihaz bağlı değil ve her liste okundu. adb ya da Xcode yanıt vermediyse bunu söyler

Ayrıntısı: [Sorun giderme](../guides/troubleshooting.tr.md), [Bir cihazı paylaşmak](virtual-devices.tr.md#bir-cihazı-paylaşmak).

#### `use_device`

Birden çok cihaz bağlıyken ve sonraki çağrılar adını vermesin diye test edilen uygulamayı söylemek için kullanın. `device` bir seri numarası, bir UDID, bir ad, bir model ya da [bir havuz adı](virtual-devices.tr.md#havuzdan-bir-cihaz) alır.

| araç         | ne yapar                                           | girdiler                           |
| ------------ | -------------------------------------------------- | ---------------------------------- |
| `use_device` | Yönetilecek cihazı ve test edilen uygulamayı seçer | **`device`**; `as`; `app`; `share` |

```json
{ "device": "emulator-5554", "app": "org.wikipedia" }
```

```text
selected emulator-5554: Google sdk_gphone64_arm64, Android 17, screen 1080x2400 (agent started); app org.wikipedia
```

Reddedilir:

- `DEVICE_CLAIMED`: onu başka bir süreç tutuyor. O süreci durdurun ya da `share: true` verin
- `POLICY_DENIED`: cihaz ya da uygulama `--allow-devices` ya da `--allow-apps` dışında
- `INVALID_ARGUMENT`: beşinci cihaz. Bir oturum en çok 4 tane tutar

Ayrıntısı: [Bir çağrı nasıl çalışır](#bir-çağrı-nasıl-çalışır), [Bir cihazı paylaşmak](virtual-devices.tr.md#bir-cihazı-paylaşmak).

#### `set_device`

Uygulamanızı karanlıkta, başka bir dilde, yavaş bir ağda ya da başka bir yerde görmek için kullanın. `value` verilmezse okur. Ayarladığı, oturum sonunda ya da `restore` ile geri konur.

| araç         | ne yapar                                                                                                                                | girdiler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `set_device` | Bir koşulu okur ya da ayarlar: karanlık mod, ekran yönü, sahte GPS konumu, pano, metin boyutu ya da yavaş ağ gibi; `value` olmadan okur | **`name`**: `orientation`, `location`, `clipboard`, `dark_mode`, `text_size`, `reduce_motion`, `increase_contrast`, `bold_text`, `reduce_transparency`, `animations`, `locale`, `network`, `proxy`, `battery`, `airplane`, `wifi`, `mobile_data`, `fold`, `thermal`, `voiceover`, `color_filter`, `status_bar`, `liquid_glass`, `show_borders`, `standby`, `doze`, `battery_saver`, `standby_bucket`, `background`, `compat`, `display`, `sensor`, `web_inspector`, `auto_lock`, `assistive_touch`, `certificate`, `restore`, `preset`, `passcode`, `biometric`, `call`, `sms`, `keychain`, `memory_warning`, `shake`, `unlock`; `value`; `title`; `app`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "name": "dark_mode", "value": "on", "read": "none" }
```

```text
dark_mode: on; put back when this session ends, or by restore; it cannot be kept past the session
```

Reddedilir:

- `UNSUPPORTED`: bu cihazda böyle bir ayar yok. Bkz. [Her platform neyi yapabilir](#her-platform-neyi-yapabilir)
- `PERMISSION_REQUIRED`: `keychain`, `certificate` ve bütün cihazın dili [kişiye sorar](approvals.tr.md)

Ayrıntısı: [Cihaz ayarları](device-settings.tr.md) her ayarı ve değerlerini içerir.

#### `manage_simulator`

Hiçbir cihaz çalışmıyorken ya da kullanıcınızınki gibi bir tane yapmak için kullanın. `boot` sonrasında cihazı `use_device` ile seçin; `create` kendisi başlatır ve seçer.

| araç               | ne yapar                                                                                                                     | girdiler                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `manage_simulator` | Simulator'ları ve emulator'ları listeler, başlatır, oluşturur ve kapatır; iOS runtime'larını ve Android image'larını indirir | **`action`**: `list`, `boot`, `create`, `shutdown`, `systems`, `download`; `name`; `device` |

```json
{ "action": "systems", "name": "iOS 27" }
```

```text
iOS, 79.0 GB free on this Mac:
  to download (GB): iOS 27.0 8.1, iOS 27.1 7.9, iOS 27.3 9.0
```

Reddedilir:

- `NOT_FOUND`: bu adda bir simulator ya da emulator yok. `list` onları verir
- `PERMISSION_REQUIRED`: gigabaytlarca olan bir indirme kişiye sorar
- `POLICY_DENIED`: `--allow-devices` altında `create`

Ayrıntısı: [Simulator ve emulator'lar](virtual-devices.tr.md).

### Pencere

#### `show_mirror`

Bir kişi izlemek istediğinde ya da cihaza dokunması gerektiğinde kullanın. Ajan pencerede hiçbir şey görmez; `read_screen` ile okur. Pencere `close`'a ya da kişi onu kapatana kadar kalır.

| araç          | ne yapar                                                   | girdiler                                                                                                                                     |
| ------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `show_mirror` | Cihazın, bir kişinin izleyip dokunabildiği canlı penceresi | **`action`**: `open`, `close`, `status`, `stats`; `quality`: `auto` (varsayılan), `high`, `standard`; `wifi`: `false` (varsayılan); `device` |

```json
{ "action": "status" }
```

```text
no mirror is open
```

Reddedilir:

- `TIMEOUT`: ilk pencere hâlâ hazırlanıyor. `open`'ı yeniden çağırın: aynısını bekler
- `UNSUPPORTED`: bu host bir Mac değil

Ayrıntısı: [Pencere ve hub](mirror.tr.md), [Mac uygulaması](../guides/mac-app.tr.md).

#### `ask_person`

Hiçbir aracın yapamadığı için kullanın: bir iPhone'da Face ID ya da başka bir telefona gelen kod gibi. Kişi `reason`'ı canlı pencerede ya da bir bildirimde görür ve bitti der. Pencere yoksa ekranın değişmesi beklemeyi bitirir.

| araç         | ne yapar                                                                                      | girdiler                                               |
| ------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `ask_person` | Kişiden bir aracın yapamadığını, örneğin Face ID'yi, yapmasını ister ve bitirene kadar bekler | **`reason`**; `timeoutS`: `300` (varsayılan); `device` |

```json
{ "reason": "Face ID", "timeoutS": 1 }
```

```text
no answer in 1 s: Face ID
```

Reddedilir:

- `TIMEOUT`: önce istemcinin kendi süresi doldu. Yeniden çağırın: beklemeyi sürdürür

Ayrıntısı: [Mac uygulaması](../guides/mac-app.tr.md).

### Okuma

#### `read_screen`

Bir dokunuştan önce ve orada ne olduğunu bilmeniz gerektiğinde kullanın. Bir resimden hızlı ve küçüktür; her öğenin üzerinde işlem yapılacak bir ref'i vardır. `views` bunun yerine native view'ları verir, `raw` hiçbir şeyi dışarıda bırakmaz.

| araç          | ne yapar                                                                                        | girdiler                             |
| ------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------ |
| `read_screen` | Ekranın öğeleri, her biri bir ref ile; `selector` ile eşleşen öğeler, durumları ve sınırlarıyla | `selector`; `raw`; `views`; `device` |

```json
{ "selector": { "text": "Community" } }
```

```text
@etu5 tappable "Community" 148,354 254x126
@dou1 text "Community" 148,345 190x53
```

Reddedilir:

- `DEVICE_LOCKED`: telefon kilitli ve kayıtlı hiçbir parola onu açmadı
- `UNSUPPORTED`: bir iPhone'da `views`

Ayrıntısı: [Ekranı okumak](screen.tr.md).

#### `check_element`

Bir sonucu kanıtlamak ve yüklenen bir ekranı beklemek için kullanın: `timeoutMs` en çok 15.000 ms bekler. Hiçbir şeye dokunmaz.

| araç            | ne yapar                                                                                                    | girdiler                                                                                                                                                                                                                                                 |
| --------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check_element` | Bir öğeyi denetler, geçti ya da kaldı; `timeoutMs` ile denetim tutana kadar bekler: tutmazsa `CHECK_FAILED` | `ref`; `selector`; `check`: `exists` (varsayılan), `absent`, `text`, `enabled`, `checked`, `selected`, `focused`, `moves`; `equals`; `expect`: `true` (varsayılan); `timeoutMs`: `0` (varsayılan); `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "selector": { "text": "Subscribe" }, "timeoutMs": 15000, "read": "none" }
```

```text
found: @56h7 "Subscribe"
```

Reddedilir:

- `CHECK_FAILED`: denetim tutmuyor. Yanıtta bulduğu ve en yakın öğeler vardır
- `AMBIGUOUS`: birden çok öğe eşleşiyor

Ayrıntısı: [Beklemeler](answers.tr.md#beklemeler).

#### `take_screenshot`

Sözcüğü olmayan şeyler için kullanın: bir grafik, bir renk, bir yerleşim. `width` onu küçültür, `ref` tek bir öğeyi keser, `watchMs` neyin hareket ettiğini söyler. Geri kalan her şey için `read_screen` daha az tutar.

| araç              | ne yapar                                                               | girdiler                                                                                       |
| ----------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `take_screenshot` | Ekranın bir görüntüsü ya da `watchMs` ile ekranda neyin hareket ettiği | `points`; `width`; `watchMs`; `strip`; `file`; `overwrite`; `inline`; `ref`; `marks`; `device` |

```json
{ "width": 540 }
```

```text
image 540x1200 px; its pixel x,y is tapped at x × 2.000, y × 2.000
```

Reddedilir:

- `POLICY_DENIED`: `file`, bu sunucunun yazdığı klasörlerin dışında
- `INVALID_ARGUMENT`: `file` zaten var. `overwrite: true` verin

Ayrıntısı: [Ekran görüntüleri](screen.tr.md#ekran-görüntüleri).

### İşlem

#### `tap_screen`

Yerinde kalan her dokunuş için kullanın. `count: 2` çift dokunuş, `holdMs` uzun basıştır.

| araç         | ne yapar                                                            | girdiler                                                                                              |
| ------------ | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `tap_screen` | Bir hedefe dokunur; `count: 2` çift dokunuş, `holdMs` uzun basıştır | `ref`; `x`; `y`; `selector`; `count`; `holdMs`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "selector": { "text": "Save" }, "read": "none" }
```

```text
tapped @0mqo "Save"
```

Reddedilir:

- `AMBIGUOUS`: birden çok öğe eşleşiyor. Yanıt ref'lerini listeler: birini kullanın
- `NOT_FOUND`: hiçbir şey eşleşmiyor. Yanıtta en yakın etiketler vardır
- `STALE`: ref okunduktan sonra ekran değişti. Yeniden okuyun

Ayrıntısı: [Hedefler](answers.tr.md#hedefler).

#### `swipe_screen`

Beşinden birini verin: kaydırmak için `direction`, bir öğeye kadar kaydırmak için `until`, sürüklemek için `to`, pinch için `scale`, serbest yollar için `pointers`. Ekranın dışındaki bir satıra `until` ile ulaşılır.

| araç           | ne yapar                                                                                                                            | girdiler                                                                                                                                                                                                                     |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `swipe_screen` | Parmağı hareket ettirir: kaydırma, bir öğe ekrana gelene kadar kaydırma, sürükleme, pinch ya da birden çok parmağın serbest yolları | `direction`: `up`, `down`, `left`, `right`; `ref`; `x`; `y`; `selector`; `until`; `maxSwipes`; `distance`; `exact`; `to`; `durationMs`; `holdMs`; `scale`; `pointers`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "direction": "up", "until": { "text": "Political borders" }, "maxSwipes": 25, "read": "none" }
```

```text
found @gcu1 text "According to Kevork Bardakjian, in Armenian literature, Ara…" 517,2139 after 23 swipes (only a part of its words: nothing here reads "Political borders" alone)
```

Reddedilir:

- `NOT_FOUND`: liste bitti ya da `maxSwipes` doldu. Yanıt hangisi olduğunu söyler
- `INVALID_ARGUMENT`: beşinden ikisi birden

Ayrıntısı: [Bir işlem ne yanıtlar](answers.tr.md#bir-işlem-ne-yanıtlar).

#### `type_text`

Bir alanı doldurmak için kullanın. Alanı hedef olarak verirseniz önce ona dokunur. `replace` `true` değilse metin orada olana eklenir. `submit` sonrasında enter'a basar.

| araç        | ne yapar                                                  | girdiler                                                                                                            |
| ----------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `type_text` | Odaktaki alana ya da bir hedefe en çok 500 karakter yazar | **`text`**; `ref`; `x`; `y`; `selector`; `replace`; `submit`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "text": "Ağrı Dağı", "selector": { "text": "Search Wikipedia" }, "read": "none" }
```

```text
typed (9 characters)
```

Reddedilir:

- `NO_FOCUS`: hiçbir alan odakta değil ve bir alan verilmedi

Ayrıntısı: [Ekran klavyesi](screen.tr.md#ekran-klavyesi).

#### `press_key`

`back`, `home`, `enter`, ses ya da `command+a` gibi bir kısayol için kullanın. `hide_keyboard` klavyeyi kapatır. iOS'ta `back`, gezinme çubuğunun geri düğmesine dokunur.

| araç        | ne yapar                                                               | girdiler                                                                  |
| ----------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `press_key` | Bir tuşa ya da düğmeye basar; `hide_keyboard` ekran klavyesini kapatır | **`key`**; `count`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "key": "back", "read": "none" }
```

```text
pressed back
```

Reddedilir:

- `UNSUPPORTED`: cihazda böyle bir tuş ya da bu ekranda geri düğmesi yok
- `POLICY_DENIED`: `--no-home` ile başlatılan bir sunucuda `home` ve `app_switch`

Ayrıntısı: [Her platform neyi yapabilir](#her-platform-neyi-yapabilir).

#### `run_steps`

Sonraki birkaç işlemi biliyorsanız kullanın: her biri için bir gidiş dönüş kazandırır. `run_steps` en çok 30 adım çalıştırır; her adım başka bir aracın çağrısıdır. Hepsi ilki işlem yapmadan önce denetlenir.

| araç        | ne yapar                   | girdiler                                                           |
| ----------- | -------------------------- | ------------------------------------------------------------------ |
| `run_steps` | Tek çağrıda en çok 30 araç | **`steps`**; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{
  "steps": [
    { "tool": "tap_screen", "selector": { "text": "Contents" } },
    { "tool": "swipe_screen", "direction": "up", "until": { "text": "Cuisine" } },
    { "tool": "tap_screen", "selector": { "text": "Cuisine" } }
  ]
}
```

```text
1. tapped @cl6z "Contents"
2. found @47uw tappable "Cuisine" 686,2214 after 2 swipes
3. tapped @47uw "Cuisine"
```

Reddedilir:

- başarısız olan ilk adım, kendi koduyla. Önceki adımlar yapılmıştır, sonrakiler çalıştırılmaz
- `INVALID_ARGUMENT`: bir adım yanlış. Hiçbir şey yapılmadı

Ayrıntısı: [Tek çağrıda adımlar](answers.tr.md#tek-çağrıda-adımlar).

#### `answer_alert`

Sistem uygulamanızın üzerinde bir izin gibi bir şey sorduğunda kullanın. `answer` verilmezse uyarıyı okur. `answer` bir düğmenin sözcüklerini ya da cihazın dili ne olursa olsun `allow` ve `deny` alır.

| araç           | ne yapar                                  | girdiler                                                        |
| -------------- | ----------------------------------------- | --------------------------------------------------------------- |
| `answer_alert` | Açık sistem uyarısını okur ya da yanıtlar | `answer`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "answer": "Don’t allow" }
```

```text
answered the system alert: "Don’t allow"
```

Reddedilir:

- `NOT_FOUND`: açık bir sistem uyarısı ya da öyle bir düğme yok. Uygulamanın kendi uyarısı `tap_screen`'indir

Ayrıntısı: [Sistem uyarıları](push-and-links.tr.md#sistem-uyarıları).

### Uygulamalar

#### `open_link`

Bir ekrana dokunmadan ulaşmak için kullanın. `settings` bir Ayarlar sayfasını açar; `links` hiçbir şey açmadan bir uygulamanın neleri açtığını listeler.

| araç        | ne yapar                                                                                           | girdiler                                                                                               |
| ----------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `open_link` | Bir bağlantıyı ya da bir Ayarlar sayfasını açar ya da bir uygulamanın açtığı bağlantıları listeler | `url`; `settings`; `links`; `verify`; `restart`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "url": "https://en.wikipedia.org/wiki/Mount_Ararat", "read": "none" }
```

```text
opened https://en.wikipedia.org/wiki/Mount_Ararat
```

Reddedilir:

- `NOT_FOUND`: bağlantıyı açan bir uygulama yok
- `PERMISSION_REQUIRED`: seçili uygulamanın almadığı bir şema ya da bir numarayı arayan bir bağlantı [kişiye sorar](approvals.tr.md#soran-bağlantılar)

Ayrıntısı: [Bağlantılar](push-and-links.tr.md#bağlantılar).

#### `launch_app`

Uygulamayı öne getirmek ya da `restart: true` ile ilk ekranından başlatmak için kullanın. Kaydettiği veri kalır: hiç veri olmadan başlamak için `manage_app` `clear`.

| araç         | ne yapar                                                             | girdiler                                                                                                    |
| ------------ | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `launch_app` | Uygulamayı başlatır ya da öne getirir; `restart` onu baştan başlatır | `app`; `restart`; `args`; `env`; `language`; `probe`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "restart": true, "read": "none" }
```

```text
restarted org.wikipedia, which was running
```

Reddedilir:

- `NOT_FOUND`: uygulama kurulu değil
- `APP_NOT_RUNNING`: başlarken öldü. Yanıtta son log satırları vardır
- `POLICY_DENIED`: uygulama `--allow-apps` dışında

Ayrıntısı: [Bir uygulamayı başlatmak](apps.tr.md#bir-uygulamayı-başlatmak).

#### `manage_app`

Bir build kurmak, uygulamayı durdurmak, verisini boşaltmak, bir izni ayarlamak ya da projenizi derleyip çalıştırmak için kullanın.

| araç         | ne yapar                                                                                         | girdiler                                                                                                                                                                                                                                                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `manage_app` | Uygulamaları ve izinlerini kurar, listeler, durdurur ve yönetir; bir projeyi derleyip çalıştırır | **`action`**: `list`, `state`, `install`, `uninstall`, `clear`, `grant`, `revoke`, `reset_permission`, `run_job`, `build_and_run`, `stop`, `suspend`, `resume`, `signal`, `await_exit`; `app`; `path`; `files`; `fresh`; `service`; `scheme`; `configuration`; `args`; `env`; `all`: `false` (varsayılan); `read`: `diff` (varsayılan), `full`, `none`; `background`; `device` |

```json
{ "action": "state" }
```

```text
org.wikipedia: foreground
```

Reddedilir:

- `PERMISSION_REQUIRED`: veri kaybettirenler ve `build_and_run` [kişiye sorar](#önce-kişiye-sorulanlar)
- `BUILD_FAILED`: proje derlenmedi. Yanıt nedenini alıntılar
- `UNSUPPORTED`: Android'de `suspend` gibi, başka bir platformun işlemi

Ayrıntısı: [Kurmak ve derlemek](apps.tr.md#kurmak-ve-derlemek).

#### `transfer_files`

Uygulamanızın ne kaydettiğini görmek, onu hazırlanmış veriyle başlatmak ya da galeriye bir fotoğraf koymak için kullanın. `list`, `prefs` ve `sql` okur; `pull` ve `push` verinin tamamını taşır.

| araç             | ne yapar                                                                                                                                                                                 | girdiler                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `transfer_files` | Bu Mac ile cihaz arasında dosya taşır: bir uygulamanın verisini dışarı ya da içeri, fotoğraf ve videoları galeriye; dosyalarını, tercihlerini ve veritabanlarını okur, bir tercihi yazar | **`action`**: `pull`, `push`, `media`, `list`, `prefs`, `sql`; `path`; `app`; `key`; `value`; `device` |

```json
{ "action": "list" }
```

```text
dev.app: 7 B in 1 file
Documents/ 7 B
  notes.json 7 B
```

Reddedilir:

- `UNSUPPORTED`: Android'de bir release build ya da bir iPhone'da geliştirme için imzalanmamış bir uygulama
- `PERMISSION_REQUIRED`: `push` ve bir tercihi silmek
- `POLICY_DENIED`: `path`, bu sunucunun okuyup yazdığı klasörlerin dışında

Ayrıntısı: [Bir uygulamanın dosyaları, tercihleri ve veritabanları](apps.tr.md#bir-uygulamanın-dosyaları-tercihleri-ve-veritabanları).

#### `send_push`

Uygulamanın bir push'u nasıl karşıladığını sunucu olmadan görmek için kullanın. `type` ve içerik verilmezse hiçbir şey göndermez, bu cihazın hangi türleri aldığını söyler.

| araç        | ne yapar                                                                                    | girdiler                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `send_push` | Uygulamaya bir push bildirimi gönderir; `type` verilmezse bu cihazın neleri aldığını söyler | `app`; `type`; `title`; `body`; `image`; `data`; `payload`; `read`: `diff` (varsayılan), `full`, `none`; `device` |

```json
{ "title": "Order 42 shipped", "read": "none" }
```

```text
pushed to dev.app (as alert: no type was given)
```

Reddedilir:

- `UNSUPPORTED`: bu cihaz ya da build o türde bir push almıyor. İpucu işe yarayanları söyler
- `INVALID_ARGUMENT`: `title`, `body`, `image` ya da `data` yanında `payload`

Ayrıntısı: [Push bildirimleri](push-and-links.tr.md#push-bildirimleri).

### Denetim

#### `check_screen`

Bir ekran bittiğinde erişilebilirliği için ya da onu kayıtlı bir resimle veya tasarımıyla karşılaştırmak için kullanın. Uygulamada hiçbir şeye dokunmaz. Bir denetimin ilk satırları `WCAG 2.2 AA, this screen: 3 failed, 1 for a person; 8 of 55 criteria tested, 47 not` gibi okunur, sonra her bulgu gelir.

| araç           | ne yapar                                                                                                                                                                         | girdiler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check_screen` | Ekranın tümünü denetler: WCAG'e göre erişilebilirlik bulguları, ekranın kaydedilmiş bir görüntüyle ya da bir Figma frame'iyle karşılaştırması, ya da o frame'in erişilebilirliği | **`check`**: `accessibility`, `visual`, `visual_baseline`, `accessibility_baseline`, `design`; `name`; `dir`; `tolerance`: `0.1` (varsayılan); `masks`; `types`: `contrast`, `elementDetection`, `hitRegion`, `sufficientElementDescription`, `dynamicType`, `textClipped`, `trait`, `imageContrast`, `duplicateLabel`; `maxIssues`: `50` (varsayılan); `standard`: `wcag22-aa`, `wcag21-aa`, `wcag20-aa`, `wcag22-aaa`; `settings`: `text`, `dark`, `contrast`, `bold`, `landscape`; `baseline`; `design`; `node`; `device` |

```json
{ "check": "accessibility" }
```

```text
WCAG 2.2 AA, this screen: 0 failed, 0 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.
```

Reddedilir:

- `CHECK_FAILED`: `visual`, `tolerance`'tan çok fark ediyor
- `NOT_FOUND`: bu adda kayıtlı bir resim yok. `visual_baseline` ile yapın

Ayrıntısı: [Erişilebilirlik denetimi](accessibility.tr.md), [Bir tasarımla](../guides/compare-a-screen.tr.md#bir-tasarımla).

#### `read_logs`

Bir crash'ten, bir donmadan ya da başarısız bir adımdan sonra kullanın. Son işlemden beri uygulamanın kendi satırlarını verir. `source: crashes` uygulamanın neden öldüğünü verir.

| araç        | ne yapar                                                                                                                                                             | girdiler                                                                                                                                                                              |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read_logs` | Uygulamanın logu, gizli değerler saklanmış olarak; `source: crashes` ile crash, ANR ve çıkış raporları; `source: notifications` ile gönderdiği bildirimler (Android) | `source`: `app` (varsayılan), `crashes`, `notifications`; `app`; `since`; `level`: `verbose`, `debug`, `info` (varsayılan), `warn`, `error`; `contains`; `limit`; `symbols`; `device` |

```json
{ "level": "warn", "limit": 25, "since": "3m" }
```

```text
25 lines of org.wikipedia from logcat --pid=22648 since 2026-12-26T10:04:31.105Z (262 older lines left out)
every line: 12-26, pid 22648, left out below
13:07:10.646 23026 W libc    : Access denied finding property "vendor.mesa.virtgpu.kumquat"
13:07:10.646 23026 E MESA    : Failed to open rendernode: No such file or directory
```

Reddedilir:

- `UNSUPPORTED`: iOS'ta `source: notifications`

Ayrıntısı: [Loglar ve crash'ler](logs.tr.md), [Bir hatayı ayıklamak](../guides/debugging.tr.md).

### Kanıt

#### `record_session`

Olanı başka birinin görmesi gerektiğinde kullanın. `video` ve `report` bir testi, `flight` bir uygulamanın crash'ten önceki son saniyelerini, `timeline` ise ekranı, logu ve kareleri tek bir saatte saklar. `start` çağırın, adımları yapın, sonra `stop`; `bug` yalnızca `write` alır.

| araç             | ne yapar                                                                                                                                                                                                                                                                                                               | girdiler                                                                                                                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `record_session` | Kanıt saklar: ekranın videosu, tek bir HTML dosyasında bir test raporu, bir zaman çizelgesi bir uygulamanın bir crash'te ya da takılmada saklanan son saniyeleri, ya da testler başka yerde çalışırken cihazında hiçbir şey olmadan bir uygulamanın ne yaptığı; ya da bir issue açmadan önce okunacak bir sorun raporu | **`kind`**: `video`, `report`, `timeline`, `flight`, `measure`, `bug`; **`action`**: `start`, `stop`, `write`; `file`; `overwrite`; `maxSeconds`: `1800` (varsayılan); `dir`; `app`; `scenario`; `device` |

```json
{ "kind": "video", "action": "stop" }
```

```text
checkout.mp4: 7.4 s, 2 frames, 1080x2400, avc1
```

Reddedilir:

- `NOT_FOUND`: hiçbiri başlatılmamışken `stop`
- `DEVICE_CLAIMED`: bu cihazın bir kaydı zaten sürüyor
- `UNSUPPORTED`: runner'ı olmayan bir iPhone'da `flight` ve `timeline`

Ayrıntısı: [Kanıt](../guides/evidence.tr.md).

#### `capture_network`

Ekran bir hata gösterdiğinde hangi isteğin başarısız olduğunu ve ne döndüğünü görmek, istekleri bilerek düşürmek için kullanın. `har` kaydedilmiş bir dosyayı cihaz olmadan okur.

| araç              | ne yapar                 | girdiler                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `capture_network` | Uygulamanın HTTP trafiği | **`action`**: `paths`, `start`, `read`, `stop`, `mock`, `throttle`, `check`, `release`, `send`; `via`: `proxy`, `probe`, `packets`, `bytes`, `trace`, `dart`; `proxy`; `app`; `bodies`; `har`; `id`; `ids`; `path`; `shape`; `diff`; `after`; `contains`; `method`; `status`; `limit`; `save`; `overwrite`; `rules`; `add`; `rule`; `has`; `edit`; `timeoutMs`; `absent`; `count`; `from`; `unmatched`: `pass`, `fail`; `strict`; `throttle`; `device` |

```json
{ "action": "read", "har": "shop.har", "contains": "checkout" }
```

```text
3 of 3 that match, of 16 from shop.har; last id 9
bodies: 3 of 3 in the file; read with har and id gives one request whole
7 POST https://api.shop.test/v1/checkout 401 96 ms 55 B
8 POST https://api.shop.test/v1/checkout 500 2367 ms 75 B
9 POST https://api.shop.test/v1/checkout 201 96 ms 34 B
```

Reddedilir:

- `UNSUPPORTED`: o yol bu uygulamaya ulaşmıyor, probe'un bir release build'e ulaşmadığı gibi. İpucu ulaşanı söyler
- `CHECK_FAILED`: `check` öyle bir istek bulamadı
- `PERMISSION_REQUIRED`: GET, HEAD ve OPTIONS dışında `send`

Ayrıntısı: [Ağ hatalarını ayıklamak](../guides/network.tr.md), [her işlem](network.tr.md), [Hangi yolu seçmeli](network-sources.tr.md#hangi-yolu-seçmeli).

### Uygulamanın içi

#### `inspect_app`

`read_screen`'in göremediği yerde kullanın: bir web view'ın sayfası (`web_`), bir React Native uygulamasının konsolu (`rn_`), hiçbir şey kurulu olmayan bir iPhone (`ax_`).

| araç          | ne yapar                                                                                                                                                                                                        | girdiler                                                                                                                                                                                                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inspect_app` | Bir uygulamanın içi: hata ayıklanabilir bir uygulamanın web görünümü, Metro üzerinden debug bir React Native uygulaması ya da imzalama olmadan, telefonun kendi erişilebilirlik servisiyle bir iPhone'un ekranı | **`action`**: `web_pages`, `web_elements`, `web_click`, `web_eval`, `web_measure`, `rn_targets`, `rn_logs`, `rn_reload`, `rn_dev_menu`, `ax_list`, `ax_press`; `app`; `page`; `selector`; `js`; `metro`: `localhost:8081` (varsayılan); `target`; `ms`: `3000` (varsayılan); `name`; `device` |

```json
{ "action": "web_click", "selector": "#pay" }
```

```text
clicked button "Pay"
```

Reddedilir:

- `NOT_FOUND`: sayfada eşleşen bir şey yok, `metro`'da yanıt veren bir Metro yok ya da uygulamada, bir release build'de olduğu gibi, incelenebilen bir web view yok
- `POLICY_DENIED`: `--locked` ile başlatılan bir sunucuda `web_eval`

Ayrıntısı: [Web görünümleri](web-views.tr.md), [Bir React Native uygulamasını test etmek](../guides/react-native.tr.md).

#### `debug_app`

Uygulama çöktüğünde, donduğunda ya da yanlış bir değer gösterdiğinde ve log nedenini söylemediğinde kullanın. `stacks` her thread'in şimdi ne yaptığını söyler. `break` bir breakpoint koyar: öteki araçlarla devam edin; ona varan çağrı çağrı yığınını ve değişkenleri döndürür. Duran bir uygulama `continue` ya da `detach` gelene kadar girdi almaz.

| araç        | ne yapar                                                                                                                                                                                                                | girdiler                                                                                                                                                                                        |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `debug_app` | Çalışan uygulamada bir hata ayıklayıcı: her thread'in çağrı yığını, bir satırda, bir fonksiyonda, bir throw'da ya da bir crash'te duruş, oradaki değişkenler, bir ifade ve adımlar. Android'de yalnızca çağrı yığınları | **`action`**: `stacks`, `break`, `clear`, `wait`, `variables`, `evaluate`, `over`, `into`, `out`, `continue`, `detach`; `at`; `when`; `hits`; `expression`; `frame`; `seconds`; `app`; `device` |

```json
{ "action": "variables" }
```

```text
in #0:
  ms: Double = 7
  end: Date = 2026-12-26 13:42:59 UTC
```

Reddedilir:

- `APP_STOPPED`: uygulama dururken ona dokunacak ya da onu okuyacak başka her araç
- `NOT_FOUND`: uygulamanın o satırda ya da o adda bir kodu yok
- `PERMISSION_REQUIRED`: `evaluate` ya da `when` ile `break`, kimse evet demediyse: ikisi de uygulamanın içinde kod çalıştırır
- `UNSUPPORTED`: hata ayıklama için derlenmemiş bir uygulama, başka bir hata ayıklayıcının tuttuğu bir uygulama ya da Android'de `break`

Ayrıntısı: [Hata ayıklayıcı](debugger.tr.md), [Bir hatayı ayıklamak](../guides/debugging.tr.md).

### Ölçüm

#### `measure_performance`

Bir sayı için kullanın: `launch`, `scroll`, `frames`, `cpu`, `heap` ya da şu anın bir `snapshot`'ı. Çalıştırma saklanır; böylece `compare_performance` sonrakini yargılayabilir.

| araç                  | ne yapar                                                                                                                                                                                                         | girdiler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `measure_performance` | `metric` ile ölçer: açılış süresi, kayarken bir listenin kareleri, karelerin neden yavaş olduğu ve bir iPhone'un takılmaları, CPU zamanının nereye gittiği, bir heap dökümü ya da şu anki CPU, bellek ve kareler | **`metric`**: `snapshot`, `launch`, `scroll`, `frames`, `cpu`, `heap`; `app`; `cpuWindowMs`: `2000` (varsayılan); `also`: `threads`, `network`, `energy`, `anonMemory`, `startInfo`, `surface`, `battery`, `exits`, `size`; `batteryWindowMs`: `30000` (varsayılan); `scenario`; `remeasure`; `mode`: `cold` (varsayılan), `warm`, `hot`; `repeats`; `compile`: `speed`, `speed-profile`, `verify`; `trace`; `baselineProfile`; `probe`; `baseline`; `direction`: `up`, `down`; `swipes`; `x`; `y`; `selector`; `seconds`; `what`: `frames` (varsayılan), `hangs`, `xct_hitches`, `xct_launch`; `dsym`; `profile`: `java_hprof`, `heapprofd`; `device` |

```json
{ "metric": "launch", "repeats": 5 }
```

```text
measurement pm-efb30c97 (virtual device: relative, compare only with the same kind of device)
cold launch: 986 ms (COLD), 658 ms (COLD), 693 ms (COLD), 724 ms (COLD), 810 ms (COLD)
median: 724 ms, longest 986 ms
noise: this Mac was loaded
```

Reddedilir:

- `UNSUPPORTED`: runner'ı olmayan bir iPhone ya da öteki platformun bir ölçüsü
- `APP_NOT_RUNNING`: çalışan bir uygulamanın ölçümünde uygulama önde değil

Ayrıntısı: [Performansı ölçmek](../guides/performance.tr.md), [Performans](perf.tr.md).

#### `compare_performance`

Bir değişiklikten sonra uygulamanın yavaşlayıp yavaşlamadığını bilmek için kullanın. İlk satırı `PASS`, `REGRESSION` ya da `INCONCLUSIVE` olur. Üç çalıştırmalık bir baseline ya da bir bütçe ister.

| araç                  | ne yapar                                                                                                                                 | girdiler                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compare_performance` | Performans kapısı: saklanan çalıştırmalar, baseline'a ve bütçelere karşı; `query` ile saklanan bir trace'ten, SQL ya da adıyla bir tablo | `action`: `compare` (varsayılan), `why`, `reference`, `budget`, `baseline`, `dashboard`, `functions`, `prune`, `query`; `limitGb`; `dryRun`; `from`; `to`; `app`; `scenario`; `deviceClass`; `last`: `1` (varsayılan); `replace`; `kind`; `max`; `min`; `format`: `text` (varsayılan), `json`, `junit`; `dsym`; `trace`; `sql`; `table`; `limit`: `50` (varsayılan); `device` |

```json
{ "action": "compare" }
```

```text
INCONCLUSIVE: dev.app idle: no baseline and no budget, so nothing judged it: keep one with compare_performance baseline, or appdyno perf baseline
```

Reddedilir:

- `NOT_FOUND`: henüz hiçbir çalıştırma saklanmadı. Önce ölçün

Ayrıntısı: [Kapı nasıl karar verir](../guides/performance.tr.md#kapı-nasıl-karar-verir).

### Yeniden oynatma

#### `run_flow`

Az önce yaptığınızı bir test olarak saklamak için kullanın. `record`, adımları öteki araçlarla yapın, sonra `file` ile `stop`. `run` tek bir dosyayı yeniden oynatır; `test` bir dosyayı ya da klasörü tek bir karara, [bir raporla](flow-runs.tr.md#bir-çalıştırma-ne-bırakır) çalıştırır. `devices` aynı anda 2 ile 4 arası cihaz alır.

| araç       | ne yapar                                                                                                                                                                             | girdiler                                                                                                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run_flow` | İşlemleri tekrarlanabilir bir test olarak kaydeder, onu modelsiz yeniden oynatır, bir klasör dolusunu tek bir karara çalıştırır, Maestro YAML olarak dışa aktarır ve onu içe aktarır | **`action`**: `record`, `stop`, `save`, `run`, `test`, `export`, `import`; `file`; `to`; `from`; `params`; `envFile`; `overwrite`; `iterations`; `remeasure`; `retries`; `tags`; `scenario`; `devices`; `device` |

```json
{ "action": "stop", "file": "flows/article.flow", "overwrite": true }
```

```text
stopped, and saved 4 steps to …/flows/article.flow

app org.wikipedia

stop
launch
tap text="Search"
type "Ağrı Dağı" id=search_text_view
```

Reddedilir:

- bir `run`'ın başarısız olan ilk adımı, kendi koduyla ve adımın numarasıyla. Teardown yine çalışır
- `PERMISSION_REQUIRED`: bir flow'un bu Mac'te komut çalıştıran `prepare` adımı
- `NOT_FOUND`: `devices`'taki bir cihaz ne tutuluyor ne bağlı. Hiçbir şey çalışmadı
- `INVALID_ARGUMENT`: `overwrite` olmadan, yerinde duran bir dosyanın üstüne `import`. Hiçbir şey yazılmadı

Ayrıntısı: [Flow'lar](../guides/flows.tr.md), [Maestro'dan geçmek](../guides/move-from-maestro.tr.md), [Flow dosyaları](flow-files.tr.md), [Flow çalıştırmak](flow-runs.tr.md).

## Yalnızca bazı araçları listelemek

Bir istemci her oturumda bütün araç listesini okur. `--toolsets` ya da ortamındaki `APPDYNO_TOOLSETS`, bir sunucunun yalnızca adını verdiği grupları listelemesini sağlar:

```sh
appdyno mcp --toolsets core,network,perf
```

Boyutlar bir istemciye gönderilen listenin karakter sayısıdır; listenin tümü 36.712 karakterdir.

| grup       | araçlar                                                                                                                                                                                         | boyut  |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `core`     | `list_devices`, `use_device`, `read_screen`, `take_screenshot`, `check_element`, `tap_screen`, `swipe_screen`, `type_text`, `press_key`, `run_steps`, `answer_alert`, `launch_app`, `open_link` | 12.561 |
| `device`   | `manage_simulator`, `set_device`, `ask_person`, `show_mirror`                                                                                                                                   | 3.824  |
| `apps`     | `manage_app`, `transfer_files`, `send_push`, `inspect_app`                                                                                                                                      | 5.149  |
| `evidence` | `read_logs`, `check_screen`, `record_session`, `run_flow`, `debug_app`                                                                                                                          | 7.215  |
| `network`  | `capture_network`                                                                                                                                                                               | 3.116  |
| `perf`     | `measure_performance`, `compare_performance`                                                                                                                                                    | 4.902  |

Listenin tümü, açık `o200k_base` tokenizer'ıyla sayıldığında yaklaşık 8.800 token'dır. Bunun yaklaşık 8.300'ü modele verilir: başlıklar ve ipuçları istemci ve kişi içindir. Bazı istemciler daha azını yükler: önce araçların adlarını ve sunucunun yönergelerini, bir aracın sözlerini ise onu ararken okurlar.

Liste, her argümanın adının söylemediğini birkaç sözcükle söyler. Gerisi sorulduğu yerdedir:

- `appdyno <command> --help` her argümanı tam olarak anlatır.
- Yanlış biçimde verilen bir argüman, tam açıklamasıyla reddedilir.
- Bir koşulun değeri ya da bir tuş gibi yanlış bir sözcük, kabul edilenler sayılarak reddedilir.

Gruplar sunucu çalışırken değil, başlarken seçilir. MCP'nin 2026-07-28 sürümü her bağlantıda aynı araçları ister ve değişen bir listeyi her istemci okumaz.

Bir grup daha kısa bir listedir, bir izin değil: izinler sunucunun `--allow-` bayraklarıdır. Komut satırı, kütüphane ve `run_steps`, listede ne olursa olsun her araca ulaşır.

Bir [hedefin prompt'u](../guides/goals.tr.md) yalnızca çağırdığı her araç listelendiğinde sunulur. Her birinin istediği gruplar:

- `reproduce_bug`: `core`, `device`, `evidence` ve `network`
- `check_slowdown`: `device`, `evidence` ve `perf`
- `make_regression_test`: `core`, `device` ve `evidence`

## Ayrıntıların olduğu sayfalar

| sayfa                                                        | neyi yanıtlar                                                         |
| ------------------------------------------------------------ | --------------------------------------------------------------------- |
| [Yanıtlar ve hedefler](answers.tr.md)                        | ne döner, bir öğe nasıl bulunur, her ret kodu                         |
| [Ekranı okumak](screen.tr.md)                                | öğeler, ref'ler, native view'lar, resimler                            |
| [Erişilebilirlik denetimi](accessibility.tr.md)              | WCAG'ye göre neyin ölçüldüğü                                          |
| [Uygulamalar](apps.tr.md)                                    | başlatmak, kurmak, veri, izinler, fotoğraflar                         |
| [Push, bağlantılar ve uyarılar](push-and-links.tr.md)        | bir push neye ulaşır, bir bağlantıyı hangi uygulama açar              |
| [Cihaz ayarları](device-settings.tr.md)                      | her ayar ve nasıl geri konduğu                                        |
| [Ağ yakalama](network.tr.md)                                 | kurallarıyla her işlem                                                |
| [Bir yakalama istekleri nerede görür](network-sources.tr.md) | probe, proxy, trace                                                   |
| [Loglar ve crash'ler](logs.tr.md)                            | hangi cihazda ne okunduğu                                             |
| [Hata ayıklayıcı](debugger.tr.md)                            | çalışan bir uygulamanın çağrı yığınları, breakpoint'leri ve değerleri |
| [Simulator ve emulator'lar](virtual-devices.tr.md)           | başlatmak, hafifletmek, indirmek, paylaşmak                           |
| [Kişiye sorulanlar](approvals.tr.md)                         | nasıl sorulduğu ve nasıl önceden izin verileceği                      |

### Erişilebilirlik standartları

Bir denetim WCAG 2.2 AA'yı ya da adını verdiğiniz standardı ölçer: [Standartlar](accessibility.tr.md#standartlar).

### Kaydedilmiş cihaz parolası

Kaydettiğiniz bir parola kilitli bir telefonu açar ve onu hiçbir şey geri okumaz: [Kaydedilmiş cihaz parolası](device-settings.tr.md#kaydedilmiş-cihaz-parolası).

## Önce kişiye sorulanlar

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/approval.tr.dark.svg">
  <img src="../images/approval.tr.svg" alt="Bir yapay zekâ ajanı bir uygulamanın verisini silmek ister. appdyno durur, çünkü bu veri kaybettirir, ve kişiye istemcinin kendi penceresinde sorar: uygulamayı, cihazı ve neyin kaybolacağını söyler. Kişi evet der; appdyno ancak o zaman veriyi siler ve ajana yanıt verir. Hayır derse ya da yanıt gelmezse hiçbir şey yapılmaz">
</picture>

Bunlar bir kişinin isteyebileceği bir şeyi kaybettirir; bu yüzden her biri kişinin evetini bekler. Güç kontrolleri, aramalar ve bazı bağlantılar da sorar: [Önce kişiye sorulanlar](approvals.tr.md).

- `manage_app uninstall`: uygulama ve cihazda tuttuğu her şey
- `manage_app clear`: uygulamanın tuttuğu her şey; bu yüzden `run_flow` altında bir flow'un `fresh clear` satırı ve `clear` adımı da
- `transfer_files push`: uygulamanın şu an tuttuğu her şey; yerini klasördeki veri alır
- `manage_app revoke`: uygulamaya verilmiş bir izin, ve `reset_permission`: oturumun sonunda geri konan bir izin
- `manage_app grant`: yalnızca bir iPhone'da; orada `grant` izni "sor" durumuna sıfırlar ve kişinin daha önce verdiği yanıt kaybolur. Bir simulator'ınki ve Android'inki hiçbir şey kaybettirmez ve hiçbir şey sormaz
- `set_device keychain`: uygulamaların anahtar zincirinde tuttuğu her öğe
- `transfer_files prefs`: `value: null` ile bir anahtarı silmek; bir agent'ın sildiği, oturum sonunda geri konur
- `debug_app evaluate` ve `when` ile `break`: çağıranın uygulamanın içinde çalışan kodu, her hata ayıklayıcı için bir kez sorulur

## Her platform neyi yapabilir

Bir platformun yapamadığı, `UNSUPPORTED` ve nedeniyle reddedilir. Bir cihaz bağlamak için: [bir Android telefon](../guides/android-phone.tr.md), [bir Android emulator](../guides/android-emulator.tr.md), [bir iPhone](../guides/iphone.tr.md), [bir iOS simulator](../guides/ios-simulator.tr.md).

| özellik                                               | Android                                                                         | simulator                                                                                              | iPhone                                                                     | iPhone, hiçbir şey kurulmadan                                          |
| ----------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| ses düğmeleri                                         | evet                                                                            | evet (geri okumanın yolu yok)                                                                          | runner                                                                     | giriş hizmetleri                                                       |
| bir uygulamanın verisini silmek                       | `pm clear`                                                                      | container'ını boşaltır                                                                                 | geliştirme imzalı uygulamalar                                              | geliştirme imzalı uygulamalar                                          |
| imzalamadan okuma                                     | gerek yok                                                                       | gerek yok                                                                                              | `inspect_app` `ax_list`: sözcükler ve id'ler                               | her okuma: resmin sözcükleri, dolaşımın id'leri                        |
| çalışan bir uygulamanın logu                          | logcat                                                                          | `log show`                                                                                             | log relay'i, ilk başlatma ya da okumadan beri                              | log relay'i, runner'la olduğu gibi                                     |
| her thread'in şimdi ne yaptığı (`debug_app` `stacks`) | hata ayıklanabilir build'ler: Kotlin ve Java (henüz bir cihazda çalıştırılmadı) | evet, uygulama çalışırken                                                                              | geliştirme imzalı uygulamalar (henüz bir telefonda çalıştırılmadı)         | geliştirme imzalı uygulamalar (henüz bir telefonda çalıştırılmadı)     |
| breakpoint'ler, değerler, adımlar (`debug_app`)       | hayır                                                                           | evet                                                                                                   | geliştirme imzalı uygulamalar (henüz bir telefonda çalıştırılmadı)         | geliştirme imzalı uygulamalar (henüz bir telefonda çalıştırılmadı)     |
| yerel görünümler (`read_screen` `views`)              | sistemin dökümü, probe yok                                                      | görünüm probe'u: `launch_app` `probe`                                                                  | hayır                                                                      | hayır                                                                  |
| uygulama verisini indirmek, değiştirmek               | hata ayıklanabilir build'ler                                                    | evet                                                                                                   | geliştirme imzalı uygulamalar                                              | geliştirme imzalı uygulamalar                                          |
| bir izni vermek, geri almak                           | `pm grant`, `pm revoke`                                                         | `simctl privacy`                                                                                       | sorulacak hale sıfırlar, sonra `answer_alert`                              | hayır: runner sıfırlar                                                 |
| bir izni hiç sorulmamışa döndürmek                    | geri alınır, iki bayrağı temizlenir, geri konur                                 | hayır                                                                                                  | hayır                                                                      |
| başlatma ortamı                                       | hayır: argümanlar intent extra'larıdır                                          | evet                                                                                                   | evet                                                                       | evet                                                                   |
| karanlık mod, metin, hareket, kontrast                | evet                                                                            | evet                                                                                                   | `devicectl`                                                                | `devicectl`                                                            |
| saydamlığı azaltma                                    | hayır: bulanıklıkları bir geliştirici seçeneğidir                               | evet                                                                                                   | `devicectl`                                                                | `devicectl`                                                            |
| animasyonlar                                          | evet                                                                            | hayır: `reduce_motion` kullanın                                                                        | hayır                                                                      | hayır                                                                  |
| dil                                                   | uygulama başına, API 33+; `app ""` ya da altında: bütün cihaz                   | uygulama başına; `app ""`: bütün simulator                                                             | uygulama başına, aracın başlattıkları; `app ""`: bütün telefon, Ayarlar'da | uygulama başına, aracın başlattıkları; `app ""`: hayır, runner ayarlar |
| Web Denetçisi, Otomatik Kilit, AssistiveTouch         | hayır                                                                           | hayır: Ayarlar'ında yok                                                                                | Ayarlar'da, runner ile                                                     | hayır, runner ayarlar                                                  |
| yavaş ağ                                              | emulator; bir telefonun indirmeleri, 13+                                        | hayır                                                                                                  | Xcode'un koşulları                                                         | Xcode'un koşulları                                                     |
| ısıl durum                                            | hayır                                                                           | hayır                                                                                                  | Xcode'un koşulları                                                         | Xcode'un koşulları                                                     |
| biyometri                                             | bir emulator'ın parmak izi                                                      | evet                                                                                                   | hayır: `devicectl` hiçbirini taklit etmez                                  | hayır                                                                  |
| uçak modu, Wi-Fi, mobil veri                          | evet, geri okunur                                                               | hayır: Mac'in ağını kullanır                                                                           | hayır                                                                      | hayır                                                                  |
| anahtar zinciri                                       | hayır: Android'de yok                                                           | boşaltılır, sayılır                                                                                    | hayır                                                                      | hayır                                                                  |
| katlanma duruşu                                       | katlanabilir bir cihaz, API 31+: listelediği her duruş, geri alınır             | iki ekranlı bir simulator (iPhone Duo, Xcode 27.1+): closed, half, open, geri alınır; diğerleri: hayır | hayır                                                                      | hayır                                                                  |
| gelen arama, SMS                                      | yalnızca emulator                                                               | hayır: telefon hizmeti yok                                                                             | hayır                                                                      | hayır                                                                  |
| pil seviyesi                                          | evet                                                                            | hayır: yalnızca bir tane çizer                                                                         | hayır                                                                      | hayır                                                                  |
| pil şarjı ve sağlığı, sensörler                       | yalnızca emulator                                                               | hayır                                                                                                  | hayır                                                                      | hayır                                                                  |
| bir aramayı yanıtlamak                                | yalnızca emulator                                                               | hayır                                                                                                  | hayır                                                                      | hayır                                                                  |
| proxy                                                 | evet, geri alınır                                                               | Mac'inkini izler                                                                                       | hayır: Wi-Fi ayarlarında                                                   | hayır: Wi-Fi ayarlarında                                               |
| bellek uyarısı                                        | uygulamanınkinin üstünde bir trim düzeyi                                        | oradaki her uygulama, çağrı başına bir                                                                 | `devicectl` (henüz bir telefonda çalıştırılmadı)                           | `devicectl` (henüz bir telefonda çalıştırılmadı)                       |
| sallamak                                              | bir emulator'ın ivmeölçeri                                                      | evet                                                                                                   | hayır: yalnızca elle                                                       | hayır: yalnızca elle                                                   |
| kitaplığa fotoğraf ve video                           | gönderilir, taranır, `restore`'da çıkarılır                                     | `simctl addmedia`, silme yok                                                                           | hayır                                                                      | hayır                                                                  |
| arka planda sonlandırma                               | `am kill`                                                                       | sürecinin SIGKILL'i                                                                                    | `devicectl` (henüz bir telefonda çalıştırılmadı)                           | `devicectl` (henüz bir telefonda çalıştırılmadı)                       |
| Doze, Pil Tasarrufu, standby kovası, arka plan        | evet, pille, geri konur                                                         | hayır                                                                                                  | hayır                                                                      |
| bir uygulamanın işlerini şimdi çalıştırmak            | `cmd jobscheduler run -f`                                                       | hayır                                                                                                  | hayır                                                                      |
| App Link'leri yeniden doğrulamak                      | API 31+, durumlar ve seçim geri konur                                           | hayır                                                                                                  | hayır                                                                      |
| bir uygulamanın hedef davranışları (`am compat`)      | debuggable bir uygulama, ya da bir userdebug build'de herhangi biri; geri konur | hayır                                                                                                  | hayır                                                                      |
| ekran boyutu ve yoğunluğu                             | evet, geri konur; ağı üzerinden değil                                           | hayır                                                                                                  | hayır                                                                      |
| sabit bir durum çubuğu                                | SystemUI'nin demo kipi, geri konur                                              | `simctl status_bar`, geri konur                                                                        | hayır                                                                      |

Kabloyla bağlı bir iPad, bir iPhone gibi kullanılır.

### Hiçbir şey kurulu olmayan bir iPhone

iOS 27 ve sonrasında bir iPhone, üzerinde runner olmadan çalışır. Ekranı resminden okunur ve ona telefonun kendi girdi hizmetleriyle dokunulur. Bunun değiştirdikleri:

- Bir okuma, runner'ın 0,1 s aldığı yerde yaklaşık 1,5 s sürer.
- `measure_performance`, `record_session` `flight` ile `timeline` ve ölçülen bir `run_flow` reddedilir.
- Yazma, telefonun bildirdiği klavye düzenine göre yapılır. Alanda sonra başka bir metin durursa yanıt bunu ve telefonda hangi düzene geçileceğini söyler.
- Okumadan sonra değişen bir ekrana dokunuş `STALE` ile reddedilmez.

`appdyno ios build`, [runner'ı](../guides/iphone.tr.md#runner) kurar. Hangi yolun kullanıldığını `list_devices` söyler: `drive: bare` ya da `drive: runner`.

### API 37'yi hedefleyen bir Android uygulaması

Böyle bir uygulama bu Mac'e ya da yerel ağa yalnızca `ACCESS_LOCAL_NETWORK` izniyle ulaşır. O olmadan istekleri askıda kalır; `measure_performance` `snapshot` ve `capture_network` 0 bayt sayar.

### Linux host'ta

Linux'ta appdyno yalnızca Android'i kullanır. Yalnızca bir Mac'in yaptığı, hostu adlandıran bir cümleyle `UNSUPPORTED` olarak reddedilir. Kılavuzu: [Linux'ta appdyno](../guides/linux.tr.md).

| istenen                                                                                                                                                                                                                                                                         | yanıt                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| bir iOS cihazı: bir simulator'ın ya da bir iPhone'un kimliğiyle `use_device`, `manage_simulator` `create`, havuz için iOS cihazları, bir Xcode projesinin `manage_app` `build_and_run` işi, `inspect_app` `ax_list` ve `ax_press`, `appdyno ios build`, `appdyno pair --device` | `iOS devices need a Mac; this host is Linux`                                                   |
| `show_mirror`, her eylemiyle, ve `appdyno mirror`                                                                                                                                                                                                                               | `the live window needs a Mac; this host is Linux`                                              |
| `appdyno hub`                                                                                                                                                                                                                                                                   | `the hub needs a Mac; this host is Linux`                                                      |
| ağacında hiç sözcük olmayan bir ekranın, resminden okunan sözcükleri                                                                                                                                                                                                            | okuma neden hiç olmadığını söyler: `reading a picture's words needs a Mac; this host is Linux` |

appdyno'nun ağ proxy'si ve `set_device` `certificate`, PATH'te `openssl` ister. `appdyno test share --zip` ise `zip` ister.
