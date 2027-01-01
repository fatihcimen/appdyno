# Bir aracın yanıtı, bir öğeyi nasıl bulduğu ve ret kodları

[English](answers.md)

Bir eylemin neyin değiştiğini nasıl bildirdiği, bir hedefin öğeyle nasıl eşleştiği ve her ret kodunun sizden ne istediği.

## Bir işlem ne yanıtlar

Bir eylem, ekran durulduğunda ve ekranda neyin değiştiğiyle yanıt verir. Sonraki çağrıdan önce çoğunlukla ayrı bir okuma gerekmez.

- `settled`, ekranın durgun kaldığı demektir.
- `changed`, ekranın eylemden öncekinden düzeniyle ya da metniyle farklı olduğu demektir. Bunu eylemin yaptığını söylemez.

Hâlâ yüklenen bir web sayfası en çok 10 s beklenir. O zamana kadar gelmediyse yanıt `the web page was still loading` der ve durulmuş sayılmaz. `read: none` ile yapılan bir eylemden sonraki okuma onu en çok 3 s bekler ve aynısını söyler; bir şeyin ekranda olmadığına dair denetim de sayfa gelmeden geçmez. Bir web görünümünde başka bir sayfa yükleyen dokunuş, bir geçiş gibi ekranın tamamıyla yanıtlanır.

Bir açılış, ekranının 200 ms durgun kalmasını en çok 3 s, bir bağlantı en çok 5 s bekler. iOS'ta ekrandaki bir spinner bu beklemeyi uzatır. Hiç durmuyorsa yanıtın ilk satırı onu söyler: `(a spinner kept turning)`.

Kendi kendine kıpırdayan bir bölüm, örneğin bir carousel, beklemeyi uzun tutmaz. Yanıt `settled` olur ve ilk satırı bölümü adlandırır: `(moving: promo_slide at y 162-182)`.

Ekranı henüz hiçbir şey listelemeyen bir açılış, kodu yüklenirken bir React Native uygulamasınınki gibi, 3 s daha izlenir. O zamana kadar bir şey gelmediyse yanıt `the screen lists nothing after 3 s` der ve bir okuma daha ya da bir ekran görüntüsü ister; çünkü bir oyun ya da canvas her şeyi kendisi çizer.

Uygulamanın, üzerinde dokunulacak hiçbir şey olmayan logosunda duran bir açılış, ardından gelen sayfayı en çok 5 s bekler. O zamana kadar gelmediyse yanıt `nothing here takes a touch yet, 5 s on: the app may still be opening` der. Böyle bir ekranda kalan bir uygulama o oturumda bir daha beklenmez, zaten çalışan bir uygulama ise hiç beklenmez.

Hiçbir şey değişmediyse yanıt "no change seen in N ms" der ve yavaş bir tepki beklediğiniz yerde `check_element`'i `timeoutMs` ile kullanmanızı söyler.

Probe ile bir yakalama çalışırken bir yanıt, eylemin başlattığı istekleri de id'leriyle, başarısız olanları ve birden çok kez yaptığı bir isteği de adlandırır: [Bir eylemin başlattığı istekler](network.tr.md#bir-eylemin-başlattığı-istekler).

### Yapılandırılmış yanıt

Her yanıtın `structuredContent`'i, özetin yanında metninin tamamını `text` olarak taşır, çünkü bir istemci iki kısımdan yalnızca birini gösterebilir; yapılan iş (`done`) metnin ilk sözleridir ve metin onu tuttuğunda `structuredContent`'e konmaz.

Başarısız bir çağrı, metni `code` ile başlayıp `hint` ile biten bir `isError` yanıtıdır, ikisi `structuredContent`'te de vardır; başarısız bir işlem de dokunuşunun gidip gitmediğini söyler (`dispatched`).

Süzgeçsiz bir `capture_network` `read` bütün istekleri birkaç satırda anlatır. `entries` bunların en yenilerini tam olarak, `limit`'in istediği kadar tutar: verilmediğinde 50, en çok 200.

Bir işlem, kimsenin görmediği bir ekrana dokunmadan önce onu okur ve kilitli bir telefonda `DEVICE_LOCKED` ile reddedilir. Bir isteğin iptali cihaza ulaşır ve uzun işlemler ilerleme bildirir.

### Önde başka bir uygulama varsa

Uygulama kendi kendine önden gittiyse yanıt uyarır ve şimdi önde olan uygulamayı adlandırır. Bir tuştan, bir Ayarlar sayfasından, başka bir uygulamanın açılışından ya da bir durdurmadan sonra uyarmaz, çünkü bunlar uygulamadan bilerek ayrılır. `read: none` ile, sözcüklerle ya da bir ref ile yapılan bir dokunuş da böyle uyarır. Android'de, son okumadan beri öne başka bir pencere geldiyse yeriyle verilen dokunuş gönderilmez, `STALE` ile reddedilir. Safari'de açılan bir bağlantı gibi, başka bir uygulamayı öne getiren eylem hangisini getirdiğini söyler.

### Bir uygulamanın kendi metni

Bir uygulamanın yazdığı şey hiçbir zaman yanıtın bir satırı gibi okunmaz. Bir etiket, bir tercih ya da pano gibi içinde satır sonu olan bir metin tek satırda, tırnak içinde, satır sonu `\n` olarak gösterilir. Bir log mesajı, bir çökmenin stack'i ve bir ağ gövdesi satırlarını korur; bir mesajın ilkinden sonraki her satırı, bir stack'in ya da gövdenin ise her satırı bir çubukla, `|`, başlar.

### Başarısız bir eylem bir şeye dokundu mu

Başarısız bir eylem üç cümleden biriyle biter ve bir istemci aynısını `dispatched` içinde okur:

| yanıtın sonu                   | `dispatched` | ne yapmalı                           |
| ------------------------------ | ------------ | ------------------------------------ |
| "no touch was sent"            | `false`      | hedefi düzeltip yeniden çağırın      |
| "the touch was sent"           | `true`       | devam etmeden önce ekranı okuyun     |
| "the touch may have been sent" | `unknown`    | yeniden denemeden önce ekranı okuyun |

`run_steps`'te bütün çağrı anlatılır: başarısız adımdan önceki bir adım bir şey yaptıysa `dispatched` `true` olur ve yanıt hangi adımların geçerli kaldığını söyler: `step 3 sent nothing; steps 1 and 2 did, and stand`. Yanıt başarısız olan adımla başlar, `step 3 of 5, tap_screen (2 after it not run)`, ondan öncekilerin yaptığını bunun ardından sıralar. Yalnızca kalanı gönderin.

Orada olmayan bir hedef, hiçbir dokunuş gönderilmeden reddedilir. Sonuna gelen bir listede kaydırma yapılmıştır; alan bulamayan bir yazma da odak için dokunmuş olabilir.

### Bir dokunuş önce ekrana bakar

Bir eylem, son eylemden sonra ve 20 s içinde okunmadıysa önce ekranı okur. Bir telefon son dokunuştan yaklaşık bir dakika sonra kilitlenir ve körlemesine bir kaydırma kilit ekranından Spotlight'ı açabilir.

### Kilitli bir telefon

Kilitli bir telefonda okumalar da dokunuşlar da `DEVICE_LOCKED` ile reddedilir. Android'de kilidi olmayan bir kilit ekranı önce kapatılır; parolası olmayan bir iPhone ise bir açılışla açılır.

Bunu aşmak için telefonun kilidini elle açın ya da parolasını bir kez kaydedin: [Kaydedilmiş cihaz parolası](device-settings.tr.md#kaydedilmiş-cihaz-parolası). Neyin çalıştırıldığı: [Araçlar nasıl test edildi](tools-tested.tr.md#kilitli-bir-telefon).

### Ret kodları

Reddedilen bir çağrının `code` değeri bunlardan biridir ve `hint` sonra ne yapılacağını söyler.

`TIMEOUT`, `DEVICE_GONE` ve `AGENT_UNAVAILABLE` bir kez daha denemeye değer, çünkü cihaz bir sonraki sefer yanıt verebilir; ötekiler bir şey değişene kadar aynı biçimde başarısız olur.

Kütüphane bunları `ErrorCode` olarak dışa verir; her birinin hattaki numarası [Protokol](protocol.tr.md#hatalar) sayfasındadır.

| kod                      | anlamı                                                                                                                                                        | ne yapılır                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TIMEOUT`                | cihaz zamanında yanıt vermedi ya da çağrı cihazdaki sırasını 5 dakika bekledi                                                                                 | dokunuş gitmiş olabileceği için ekranı okuyun, sonra bir kez daha deneyin                                                                                                                                                                                                                                                                                           |
| `CANCELLED`              | istemci çağrıyı iptal etti                                                                                                                                    | ekranı okuyun: dokunuş gitmiş olabilir                                                                                                                                                                                                                                                                                                                              |
| `DEVICE_GONE`            | cihazın bağlantısı kesildi ya da cihaz yanıt vermeyi bıraktı                                                                                                  | bir kez daha deneyin; hâlâ orada olup olmadığını `list_devices` söyler                                                                                                                                                                                                                                                                                              |
| `AGENT_UNAVAILABLE`      | appdyno'nun cihazdaki yardımcısına, ajana ya da runner'a ulaşılamadı                                                                                          | bir kez daha deneyin                                                                                                                                                                                                                                                                                                                                                |
| `AGENT_CONFLICT`         | bir Android cihazı başka bir UI otomasyon aracı tutuyor ya da onun ajanını başka bir süreç kullanıyor                                                         | yanıt onu ve nasıl durdurulacağını söyler; `--takeover` ile başlatılan bir sunucu onu kendisi durdurur                                                                                                                                                                                                                                                              |
| `AGENT_VERSION_MISMATCH` | cihazdaki yardımcı ya da burada derlenmiş olan, bu appdyno'dan başka bir sürümdür                                                                             | hangisi olduğunu ipucu söyler: onu yeniden derleyin ya da onu kullanan süreci güncelleyin veya kapatın                                                                                                                                                                                                                                                              |
| `UNSUPPORTED`            | bu cihaz ya da platform bunu yapamaz                                                                                                                          | yerine kullanılabilecek bir şey varsa ipucu onu söyler                                                                                                                                                                                                                                                                                                              |
| `PERMISSION_REQUIRED`    | bir kişi gerekir: bir Android indirmesinin koşulları, cihazda çıkan bir soru, ya da `--ask` ile veya `--http` üzerinden kimsenin evet demediği bir çağrı için | bir kişi yanıtlar ya da önceden izin verir: [Önce kişiye sorulanlar](tools.tr.md#önce-kişiye-sorulanlar)                                                                                                                                                                                                                                                            |
| `NOT_FOUND`              | hedefle hiçbir şey eşleşmiyor ya da o adda bir uygulama ya da dosya yok                                                                                       | bir dokunuşun yanıtı ekranı şimdiki haliyle gösterir; uygulamaları `manage_app` `list` adlandırır                                                                                                                                                                                                                                                                   |
| `NO_FOCUS`               | yazılacak bir metin var ama hiçbir alan odakta değil                                                                                                          | önce alana dokunun ya da onu hedef olarak verin                                                                                                                                                                                                                                                                                                                     |
| `APP_NOT_RUNNING`        | uygulama çalışmıyor ya da işlemin altında öldü                                                                                                                | yanıt neden öldüğünü son log satırlarıyla söyler; `launch_app` onu yeniden başlatır                                                                                                                                                                                                                                                                                 |
| `POLICY_DENIED`          | sunucunun izin verdiklerinin dışında: cihazları, uygulamaları, bağlantıları ve klasörleri ya da `--no-home`                                                   | bir yol izin verilen klasörlerin içinden seçilebilir; gerisini yalnızca sunucuyu başlatan kişi, seçenekleriyle değiştirir                                                                                                                                                                                                                                           |
| `INVALID_ARGUMENT`       | argümanlar yanlış                                                                                                                                             | hangisi olduğunu ve ne aldığını ipucu söyler                                                                                                                                                                                                                                                                                                                        |
| `STALE`                  | hedef, o zamandan beri yerine başkası gelmiş bir ekranda okundu                                                                                               | ekranı yeniden okuyun, sonra işlemi yapın                                                                                                                                                                                                                                                                                                                           |
| `SCREEN_OFF`             | ekran karanlık, bu yüzden bir dokunuş hiçbir pencereye ulaşmaz                                                                                                | Android'de host telefonu kendisi uyandırıp yeniden dokunur; yine de gelirse telefonu uyandırın ve yeniden deneyin                                                                                                                                                                                                                                                   |
| `INTERNAL`               | appdyno beklemediği bir biçimde başarısız oldu; mesaj hatanın ne dediğini söyler, uzun yolları kısaltarak                                                     | ekranı okuyun; yeniden olursa mesajıyla birlikte bildirin                                                                                                                                                                                                                                                                                                           |
| `AMBIGUOUS`              | seçiciyle birden çok öğe eşleşiyor                                                                                                                            | seçiciyi daraltın ya da bir ref kullanın: [Eşleşme yoksa ya da birden çoksa](#eşleşme-yoksa-ya-da-birden-çoksa)                                                                                                                                                                                                                                                     |
| `CHECK_FAILED`           | bir kontrol tutmuyor ya da onu bekleme süresi doldu                                                                                                           | yanıt ne bulduğunu söyler                                                                                                                                                                                                                                                                                                                                           |
| `BUILD_FAILED`           | projenin kendi derlemesi başarısız oldu                                                                                                                       | yanıt derlemenin ne dediğini aktarır                                                                                                                                                                                                                                                                                                                                |
| `DEVICE_CLAIMED`         | cihazı çalışan başka bir süreç tutuyor ya da cihazda bir kayıt ya da yakalama hâlâ sürüyor                                                                    | onu durdurun ya da cihazı paylaşın: [Bir cihazı paylaşmak](virtual-devices.tr.md#bir-cihazı-paylaşmak); nasıl biteceğini ipucu söyler                                                                                                                                                                                                                               |
| `DEVICE_LOCKED`          | telefon kilitli ve kaydedilmiş hiçbir parola onu açmadı                                                                                                       | `list_devices` bir parolanın kayıtlı olduğunu söylüyorsa `set_device unlock` onu açar; kayıtlı değilse kişiden kilidi açmasını ya da parolasını vermesini isteyin ve onu `set_device passcode` ile kaydedin. Asla parola tahmin etmeyin ve bir kişinin verdiğini asla tekrarlamayın: [Kaydedilmiş cihaz parolası](device-settings.tr.md#kaydedilmiş-cihaz-parolası) |
| `OFFLINE`                | paket registry'sine ya da sabitlenmiş bir aracın sürümüne ulaşılamıyor                                                                                        | çevrimiçi olunca yeniden deneyin                                                                                                                                                                                                                                                                                                                                    |
| `APP_STOPPED`            | uygulama bir hata ayıklayıcıda, bir breakpoint'te, bir throw'da ya da bir crash'te duruyor                                                                    | `debug_app` `continue` ya da `detach` onu yeniden çalıştırır: bkz. [Hata ayıklayıcı](debugger.tr.md)                                                                                                                                                                                                                                                                |

Bir Android cihazı aynı anda tek bir UI otomasyon istemcisi alır ve appdyno'nun ajanı, ona bir sunucu ya da bir komut bağlıyken onu tutar: `adb shell uiautomator dump` o sırada `Killed` ile biter ve hiçbir şey yazmaz. `read_screen` aynı ağacı okur.

## Hedefler

Bir hedef bir `ref`, bir nokta (`x` ve `y`) ya da bir `selector`'dır: `{ text, id, role, index }`. Eylemden hemen önce, yeni bir okumada aranır.

Arada öne başka bir pencere gelirse seçici orada bir kez daha aranır. Bir ref ya da nokta ise `STALE` ile reddedilir, çünkü gösterdiği şey önceki ekrandaydı.

### Metin nasıl eşleşir

Metin, büyük küçük harfe ve aksana bakılmadan eşleşir; "istanbul", "İstanbul"u bulur. Liste uzun bir etiketi kısaltmış olsa da öğenin bütün sözcükleriyle karşılaştırılır. Tam eşleşme kısmi olandan önce gelir ve yanıt, metni yalnızca bir paragrafın parçası olarak bulduğunda bunu söyler.

Bir listenin bir satırını adlandıran metin, çevresindeki listeyi değil o satırı anlatır.

### Dokunuş nereye düşer

Bir dokunuş öğesinin ortasına iner. Orada daha küçük bir kontrol varsa, mini oynatıcıdaki Pause gibi, öğenin boş bir noktasına gider ve yanıt nereye olduğunu söyler. Bir anahtar satırında anahtarın kendisine dokunulur.

`until` ile bir `swipe_screen`, öğesi dokunulacak kadar ekrana girince durur. Birden çok eşleşme varsa durur ve her birini listeler: `found 3 that match text="Names" after 1 swipes: …`. Böylece bir dokunuş birini ref'iyle ya da `index` ile seçebilir.

### Eşleşme yoksa ya da birden çoksa

Birden çok eşleşme `AMBIGUOUS` ile reddedilir ve ref'leriyle listelenir. Seçiciyi daraltın, bir `index` ekleyin ya da bir ref kullanın.

Eşleşme yoksa bir an beklenir, sonra `NOT_FOUND` ve en yakın etiketlerle reddedilir. Önde başka bir şey varsa ret önce onu söyler: başka bir uygulama ya da `answer_alert`'in yanıtladığı bir sistem uyarısı.

Bir sheet ya da iletişim kutusu, altındaki uygulamayı okumadan gizler; okuma bunu bir satırla söyler: `a bottom sheet is open over the app: "Choose a plan"; what is under it is not listed until it closes`. Ret o zaman önce bunu ve nasıl kapanacağını söyler: `a bottom sheet is open over the app: "Choose a plan"; close it (back, or a tap outside) or act in it`.

Başka bir görünümün örttüğü öğe, bir video oynatıcının ardındaki sonuçlar gibi, okumaya girmez. Onu adlandırmak, neyin örttüğü söylenerek reddedilir: `text="Result 9" names @a1b2 "Result 9", which is covered by @c3d4 "Now playing Pause", drawn over it: a touch there lands on that`.

Bir okuma, önce ekrandakiler olmak üzere en çok 5.000 öğe alır. Daha fazlası varsa neyi dışarıda bıraktığını söyler: `the read stopped at its limit, after 5000 elements: at least 1234 more were left out, so one not listed here may still be there`.

Bir gezinme çubuğunun ya da sekme çubuğunun altına kaymış içerik yine görünür sayılır.

`NOT_FOUND` ya da `STALE` ile reddedilen bir dokunuş ekranın şimdiki halini de gösterir; bir sonraki deneme okuma istemez. Ne kadarını göstereceği `read`'e bağlıdır: farkı, `full` ile tamamını, `none` ile hiçbirini.

### Bir hedefin üstündeki bir sistem penceresi

Gelip giden bir sistem penceresi öğesinin üzerindeyken dokunuş bekletilir: bir bildirim banner'ı, bildirim paneli, Denetim Merkezi. Pencerenin gitmesi en çok 8 s beklenir, sonra pencerenin adıyla `STALE` diye reddedilir. Bir sistem uyarısı hemen reddettirir.

`x` ve `y` ile verilen dokunuş verildiği gibi gönderilir. Bir iPhone'da ve simulator'da bildirim banner'ı okunmaz, bu yüzden bir dokunuşu bekletmez.

### Klavyenin altındaki bir hedef

Ekran klavyesinin altındaki bir hedefe, klavye kapatılıp bir kez daha bakılarak ulaşılır. Bir flow'un adımı da aynısını yapar. Uygulama klavyesini açık tutuyorsa dokunuş, yanlışlıkla bir harf yazılmasın diye `UNSUPPORTED` ile reddedilir.

Klavye açıkken `swipe_screen` listenin yalnızca klavyenin üstünde kalan bölümünü kaydırır.

## Tek çağrıda adımlar

`run_steps`, yazıldıkları sırayla ve ekranlar arasında en fazla 30 adım çalıştırır. Bir ref ya da seçicinin yalnızca kendi adımı çalışırken var olması gerekir.

- İlk başarısızlıkta durur, hangi adımın neden başarısız olduğunu söyler. Ondan önceki adımlar yapılmıştır.
- Bir adım `{ tool, ...arguments }` diye, argümanları `tool`'un yanında yazılır. Araç olmayan bir adım, hiçbir şey yapılmadan bütün çağrıyı reddettirir.
- Bir adım kendi `device`'ını verebilir. O zaman her satır cihazının adıyla başlar ve her cihazın ekranı bir kez, son adımından sonra gösterilir.
- `{ tool: 'wait', ms: 5000 }`, 1 ile 15.000 ms arasında o kadar süre geçirir.

Bir hedef önceki bir adımda vardıysa ve artık yoksa, ret arada ne olduğunu söyler: `id="begin_button" was shown at step 2, and the screen changed to "Details" before step 4`.

## Uygulama bir işlemin altında ölürse

Uygulama bir eylem sırasında kapanırsa eylem `APP_NOT_RUNNING` ile reddedilir. Yanıt eylemin ne yaptığını, crash raporunun nedenini ve uygulamanın son log satırlarını, nedeni söyleyen ilk satırdan başlayarak verir. `run_steps` içinde bu, adımı adlandırarak çağrıyı bitirir.

appdyno bakamadıysa bir satır bunu söyler: `not checked for a crash: could not read whether it still runs: …`.

## Beklemeler

`check_element` bir çağrıda en çok 15000 ms bekler. Daha uzun beklemek için yeniden çağırın.

- `check` `moves`, öğeyi ya da bütün ekranı `timeoutMs` boyunca izler; verilmezse 2000 ms.
- `equals`, bir `text` denetiminin istediği metindir ve başka bir denetimle reddedilir.
- `expect: false`, her denetimin tersini sorar.

Bir öğeyi bekleyen çağrı, öğe 200 ms yerinde kaldığında geçer; gelen ya da giden bir ekranın tek bir karesi yetmez. Öğesinin gittiğini gören bekleme bunu söyler: `it was shown, then the screen changed to "Details"`.

Bir seçici, onu alan her araçta ve adımda, aralarında `read_screen` ve `check_element` de olmak üzere, `selector`'a girer, `{"tool":"tap_screen","selector":{"text":"OK"}}` gibi: sözcükleri en üstte verildiğinde, ipucunda çağrı bu biçimde gösterilerek reddedilir.
