# Değişiklik günlüğü

[English](CHANGELOG.md)

## Yayımlanmamış

## 1.3.10 - 2026-11-21

appdyno 1.3.10, bir simulator'ın ve bir emulator'ın panosunu bu Mac'inkinden uzak tutar: bir simulator'ın panosunu Mac'inkiyle eşleyen Xcode 27'nin Device Hub'ı artık Simulator.app gibi sayılır; panosunu paylaşabilen pencereli bir emulator da öyle ele alınır.

### Düzeltilenler

- Xcode 27'nin Device Hub'ı ya da menü çubuğu öğesi veya `devicectl device pasteboard sync-with-host` çalışırken bir simulator'ın panosuna dokunulmaz, çünkü her biri onu bu Mac'inkiyle eşitliyor sayılır: onu okumak, ona yazmak, Command-C, Command-X ve Command-V ve bir pencereden gelen, tuşu olmayan harfler, neyin kapatılacağı söylenerek `UNSUPPORTED` ile reddedilir. Önceden yalnızca Simulator.app sayılıyordu ve Xcode 27 onu içermiyor; bu yüzden `set_device` `clipboard` Mac'in panosunu ele verebilir ya da değiştirebilirdi.
- Bu Mac'te penceresi olan bir emulator çalışırken bir emulator'ın panosuna dokunulmaz, çünkü böyle bir emulator panosunu Mac'inkiyle paylaşabilir: onu okumak, ona yazmak ve C, X ya da V ile birlikte Command ya da Control, `-no-window` ile başlatılan birinin hiçbir şey paylaşmadığı söylenerek `UNSUPPORTED` ile reddedilir. Bir emulator'da, bir alanın ayarlanarak almadığı metin tuş vuruşlarıyla girilir, hiçbir zaman yapıştırılmaz. Önceden `set_device` `clipboard` Mac'in panosunu okuyabilir ya da değiştirebilirdi; yazılan metin, bir parola da, oraya düşebilirdi.

## 1.3.9 - 2026-11-20

appdyno 1.3.9, araç çağrılarını kendi durum dosyalarından uzak tutar ve okumalarını yazdıkları klasörlerle sınırlar; Android'de dokunuşun üzerinde olmadığı bir alana artık yazmaz ve yavaş bir UI automation bağlantısından sonra takılı kalmaz; bir Flutter anahtarını, aynı adlı bir denetimi ve etiketiyle adlanan bir alanı oldukları gibi okur.

### Düzeltilenler

- Bir araç çağrısı appdyno'nun durum klasörüne yalnızca araçların yaptıkları için ayrılmış klasörlerde (`exports`, `measurements`, `reports`, `video`) yazar; önceden bir cihazı kimin tuttuğunu, HTTP token'ını, appdyno'nun geri koyduklarını ve bir push servisinin anahtarını yazabiliyordu. Oradaki başka bir yol, hangi klasörden ulaşılırsa ulaşılsın, `POLICY_DENIED` ile reddedilir.
- Bir araç çağrısının okumak için adlandırdığı bir dosya (bir mock kuralının `body=@file`'ı, bir HAR, medya, `capture_network read`'in `har`'ı) yalnızca bir aracın yazdığı klasörlerden okunur; önceden diskin kökünde ya da ev klasöründe başlatılan bir sunucu bu Mac'in herhangi bir dosyasını, `capture_network read` ise herhangi bir klasördeki bir HAR'ı okuyordu. appdyno'nun kendi dosyalarından hiçbiri okunmaz.
- `appdyno test share --zip` ve `appdyno test merge`, bir çalıştırmanın klasöründeki bağlantıları dışarıda bırakır ve kaç tane olduğunu söyler; önceden bağlantıların götürdüğü dosyaları kopyalıyorlardı.
- Komut satırında çalışan bir flow, ortamdan aldığı her değeri bir ortam dosyasından aldığı gibi gizler; önceden onları yanıtlarda ve raporlarda gösteriyordu.
- Bir uygulamanın aynı yerde satır ve switch olarak verdiği anahtar (Flutter) bir kez, durumu ile switch olarak listelenir; önceden kapalı bir anahtar düz bir satır olarak okunuyordu.
- Hem bir metni hem de alanını adlandıran etiketle `type_text` alana yazar; önceden belirsiz diye reddediliyordu.
- Çevrelerinde onları ayıracak bir şey olmayan aynı adlı öğeler, uygulamanın verdiği id'leri söyler; ekran listesinde ve birkaç eşleşmeyi sayan bir rette.
- Etiketi kısaltılmış bir satır, zaten içerdiği metni ayrı bir satırda yeniden listelemez.
- Android'de alan olmayan bir noktaya yazma, bir Flutter notunun sayfası gibi, artık ekranın tek alanına, başlığına yazılıp yazıldı denmiyor: alan dokunuşun olduğu yerde olmalı ya da dokunuş, bir text-input layout gibi, alanın kendi küçük kabının içinde olmalı; değilse `NO_FOCUS` ile reddedilir.
- Android'de Chrome'da ikinci bir `type_text` dokunduğu alana yazar; Chrome yeni odağı geç bildirdiği için metin daha önce yazılan alana giriyor ve yazıldı deniyordu.
- Android'de `type_text`, uygulamanın çizdiği bir düzenleyiciye, bir Flutter zengin metin sayfası gibi, düz ASCII metni tuş olarak yazar; önce 5 s bekleyip reddediyordu. Başka harfler ve `replace`, nedeni söylenerek hemen `UNSUPPORTED` ile reddedilir.
- Yüklü bir cihazda UI automation bağlantısı süresini aşan bir Android ajanı o bağlantıyı bırakır: sonraki her çağrı dakikalarca başka bir otomasyon sunucusunu göstererek `AGENT_CONFLICT` ile reddediliyordu, oysa cihazı tutan ajanın kendisiydi. Bırakamadığı bir bağlantı `AGENT_UNAVAILABLE` ile söylenir ve ajan sona erer; sonraki çağrı başka bir ajan başlatır.
- Bir Android ekranı, klavyesi açıkken bir Flutter uygulamasını tutan görünümü artık adsız olarak odağı için listelemiyor.
- iOS runner'ı ile (barındırılan bir CI Mac'i, yardımcıları yanıt vermeyen bir simulator ya da ABD klavyesinin yazamadığı metin) yazılanı biçimlendiren bir alanın, örneğin bir telefon numarasının metnini değiştirmek, yavaş bir Mac'te eski metnin rakamlarını yeninin önünde bırakabiliyor ve `verified: false` dönüyordu. Tümünü seçmenin bıraktığı artık tuş tuş, her birinin gittiği görülerek silinir.

## 1.3.8 - 2026-11-20

appdyno 1.3.8, bir simulator'da bulduğu daha eski bir iOS runner'ını değiştirir; başka bir appdyno sürecinin bıraktığı biri her dokunuşu reddediyordu. Ayrıca yavaş bir Mac'te bir uygulamanın başlamasını açılışın içinde bekler ve başka bir dilde çalışan bir process'in tuttuğu cihazı tutulmuş sayar.

### Düzeltilenler

- Bir sunucu, bir cihazda bulduğu iOS runner'ını, başka bir canlı appdyno süreci onu kullanırken, o runner hangi build'den olursa olsun kullanmayı sürdürüyordu. `tree.get` `pkg` almadan önce derlenmiş biri, ana ekran uygulaması istendiğinde öndeki uygulamayı okuyordu; bu yüzden güç koruması dokunuşları `AGENT_VERSION_MISMATCH` ile ve runner'ı bir checkout'tan yeniden derleme ipucuyla reddediyordu, oysa npm'den yapılan bir kurulumun checkout'u yoktur. Runner artık hello'sunda bir `protocol.minor` söyler; bir sunucu kendisininkinden eski bir runner'ı, onu kim kullanırsa kullansın, kendiliğinden değiştirir ve devam eder; öteki süreç yerinde yenisini bulur ve nedeni ona söylenir. Sunucunun kendi başlattığı runner hâlâ eskiyse, nereden geldiğine göre onu yeniden kendisininki yapmanın yolunu söyler: bir checkout, onu gösteren değişken ya da durum klasörünün `ios-build`'i.
- **iOS: yavaş bir Mac'te bir açılıştan sonraki ilk okumanın süresi dolabiliyordu, runner da sonra takılmış sayılıp yeniden başlatılıyordu.** Yeni başlamış bir süreç, runner onu okuyabilmeden önce erişilebilirliğini yükler; bu, GitHub'ın barındırdığı bir Mac'te 15 sn ile 30 sn'den fazla sürdü. `launch_app` iOS uygulamayı öne koyduğunda dönüyordu, bu yüzden bu bekleyiş sonraki okumaya ya da dokunuşa düşüyor, onun 15 sn'si doluyordu (`tree.get did not answer within 30000 ms`). Ekranı runner'ın okuduğu yerde, uygulamayı başlatan bir açılış artık runner onu okuduğunda döner, en çok 60 sn bekleyerek; Android'in açılışının ilk ekranı beklemesi gibi.
- Çalışan bir process'in tuttuğu cihaz, kilit ya da sıra, başka bir dilde çalışan process tarafından artık bırakılmış sayılmıyor; örneğin Türkçe ayarlı bir terminalin yanındaki Mac uygulaması.
- Bir ret, verilecek aracı, eylemi ve argümanı katalogdaki adlarıyla söyler: ölçüm yokken `compare_performance` `measure_performance`'ı, `read_screen` `views` `read_screen`'i, `check_screen` `visual` `check: visual_baseline`'ı gösterir; `transfer_files` ve `inspect_app` kendi eylemlerini ve `path`'i adlandırır. Yedi ret hâlâ 1.3.0 öncesinin adlarını kullanıyordu.

## 1.3.7 - 2026-11-20

appdyno 1.3.7, bir iPhone'un `increase_contrast` değerini telefonda olduğu gibi okur; böylece bir `restore` artık bir kişinin açtığı kontrastı kapatmaz. Ayrıca iOS runner'ın başlangıcını düz satırlarla söyler ve sürecinin ikinci bir oturumu açılırken bir flight recorder'ın halkasını korur.

### Düzeltilenler

- Bir iPhone'da `set_device`, telefonda ne olursa olsun `increase_contrast`'ı `off` okuyordu, çünkü devicectl bu tek anahtarı yalın bir true ya da false olarak verir. Bu yüzden bir `restore`, bir kişinin açtığı kontrastı kapatabiliyordu. Artık telefonda olduğu gibi okunur.
- iOS runner'ın başlarkenki ilerlemesi stderr'e JSON olarak gidiyordu; `appdyno test` bunu terminalde gösteriyordu. Artık cihazın öteki satırları gibi, cihazın kimliğiyle başlayan bir satırdır.
- Aynı sürecin başka bir oturumu cihazda açılınca, bir programın aynı cihaza ikinci `connect()` çağrısında olduğu gibi, flight recorder halkasını kaybediyordu. Artık çalıştığı sürece halkasını korur.

## 1.3.6 - 2026-11-19

appdyno 1.3.6, bir flow'un olduğu gibi tuttuğu bir sırrı bir test çalıştırmasının yazdığı ve yanıtladığı her şeyde gizler.

### Değişenler

- Bir sır tutan ölçülmüş bir adım artık yeni bir adla tutulur; bu yüzden önceki baseline'ıyla karşılaştırılmaz.

### Düzeltilenler

- **Bir flow'a olduğu gibi yazılmış bir sır, test çalıştırmasının kaydında, sayfasında ve JUnit'inde duruyordu.** `APPDYNO_SECRETS`'ın bir değeri ya da bir flow'un `secret`'ı için verilen bir değer, bir adım onu olduğu gibi tuttuğunda, `type "${PASSWORD}"` gizlenirken `type "the-password"` gibi, `run.json`'daki, çalıştırmanın sayfasındaki ve JUnit'teki adım satırında, `test merge` ile `test share --zip`'in bunlardan kopyaladığında, `run_flow` `run`'ın yanıtında ve ölçülen bir flow'un sayılarında, onları tutan adlarda ve satırlarında duruyordu. Satırı ayrıştırılamayan bir dosyanın hatasında satırdaki değer vardı; bunu `verdict.txt`, pull request metni ve `appdyno test`'in yazdığı satırlar da gösteriyordu. Değer artık orada da, başka her yerde olduğu gibi, `•••` olur. Böyle bir flow'un çalıştırması paylaşıldıysa o sırrı değiştirin ve flow'a `${NAME}` olarak yazın.

## 1.3.5 - 2026-11-19

appdyno 1.3.5, Simulator.app bir simulator'ın panosunu eşitlerken Mac'in panosuna dokunmaz ve onu appdyno'nun yanıtlarının dışında tutar; bir iOS simulator'ında bir alana basılan her tuşu geri okur, girmeyen bir tuşa yeniden basar, hâlâ girmeyeni söyler ve metinden sonra basılan bir harfi kendi büyüklüğünde yazar.

### Düzeltilenler

- **iOS: appdyno'nun yazdığı bir simulator panosu Mac'inkinin yerine geçiyor, okuduğu bir simulator panosu ise Mac'inkini ele veriyordu.** Simulator.app, Edit › Automatically Sync Pasteboard açıkken (varsayılan olarak açıktır) çalıştıkça bir simulator'ın panosunu Mac'inkiyle iki yönde eşitler: appdyno'nun bir simulator'ın panosuna koyduğu, kişinin Mac'te kopyaladığının yerine geçiyordu; bir simulator'ın panosunu okumak da kişinin kendi Mac panosunu, bir parola ya da bir token olabilecek her şeyi, yanıtlara, flow report'larına ve modelin bağlamına getiriyordu. Bu eşitleme sürerken appdyno artık ikisini de `UNSUPPORTED` ile reddeder ve eşitlemenin nasıl kapatılacağını söyler. Bir yazma şunlarda reddedilir: bir değerle `set_device` `clipboard`, bir flow'un `clipboard` adımı, `press_key` Command-C ve Command-X ve bir pencerede yazılan ya da yapıştırılan, tuşu olmayan harfler; pencere bunun nedenini söyler. Bir okuma şunlarda reddedilir: değersiz `set_device` `clipboard` ve bir flow'un `clipboard` denetimi, hem Mac'ten hem de runner üzerinden, ve Mac'in panosunu bir alana koyacak olan `press_key` Command-V, tuş gitmeden önce. Simulator.app bu ayarı yalnızca açılışında ve o menüden okur, bu yüzden appdyno onu bir oturum için Simulator.app'i yeniden başlatmadan kapatamaz ve onu yeniden başlatmaz. Simulator.app çalışmıyorsa ya da eşitleme kapalıysa ikisi de eskisi gibi gider.
- **iOS: bir alana basılan bir tuş yavaş bir Mac'te kaybolabiliyordu ve hiçbir şey bunu söylemiyordu.** Barındırılan bir Mac'te XCTest'in tuşları ara sıra hiçbir uygulamaya ulaşmıyordu: `command+a` hiçbir şey seçmedi, bu yüzden ardından gelen `delete` bir harf aldı ve alan "5" yerine "h5" okudu; bir oktan sonra basılan bir harf de hiçbir yere gitmedi. XCTest'in az önce başlamış bir uygulamaya değiştiricili ilk tuşu değiştiricisi olmadan geliyordu; önünden gönderilen bir tuş bunu seyrekleştirmişti, ortadan kaldırmamıştı: `command+a` o zaman hiçbir şey yapmadı, `shift+arrow_left` ise imleci tek başına kaydırdı. Bir simulator'da, yardımcılarıyla ya da onlarsız, odaktaki alana basılan bir klavye tuşu artık runner tarafından alanın metninden ve seçiminden geri okunur; bir iPhone'un tuşları önceden olduğu gibi gider, çünkü bunu orada henüz bir telefon çalıştırması kanıtlamadı. Alanın 1,5 s sonra hiçbir izini göstermediği bir tuşa yeniden basılır ve alan 1,5 s daha okunur; geç gelen ilk tuş geri alınır, böylece tuş bir kez girer. Düz tuşu olarak giren bir tuş geri alınır ve ona yeniden basılır; hâlâ görünmeyen bir tuş ise yanıtta söylenir: "but the field read back does not show it"; bir `count`'un her basışı için de. Ne yaptığı okunamayan bir tuşa, `enter`, `escape` ya da başka bir kısayol gibi, önceden olduğu gibi bir kez basılır. Klavye odağı hiçbir alandayken basılan bir tuş önceden olduğu gibi ekrana gider ve yanıt artık bunu söyler; ne yaptıkları uygulamanın olan `enter`, `escape` ve `tab` dışında.
- **iOS: `type_text`'ten sonra basılan bir harf büyük harf olarak gelebiliyordu.** Boş bir alana metin yazıldıktan sonra klavyenin shift'i bir süre açık kalır ve `press_key` `x` o zaman "X" yazdı; iOS 26.5'te dört denemenin dördünde. Bir simulator'da bir alana basılan düz bir harf ya da rakam artık yazılmış metin olarak, kendi büyüklüğünde gider.

## 1.3.4 - 2026-11-19

appdyno 1.3.4 kendiliğinden biten bir kaydın yerini bir sonrakine bırakmasını sağlar, bir simulator'da yazılan metni yazıldığı gibi tutar, bir telefonun duran görüntüsünü sonsuza dek değil bir süre yeniden dener ve Yeniden Dene'yi işe yarar kılar, bir Xiaomi'nin USB üzerinden kurulumları reddetmesine yol açan anahtarın adını verir ve cihaz penceresine Appdyno adını verir.

### Değişenler

- **Hâlâ süren bir kayıt ya da yakalama `DEVICE_CLAIMED` ile reddedilir.** Cihazda biri sürerken bir videonun, bir timeline'ın ya da flight recorder'ın `record_session` ile başlatılması ve bir `capture_network` `start`'ı "stop it first" ile `INVALID_ARGUMENT` olarak reddediliyordu. Kod artık, ikinci bir trace'inki gibi, `DEVICE_CLAIMED`'dir ve ipucu o kaydın nasıl bittiğini söyler.

### Düzeltilenler

- **Kendiliğinden biten bir kayıt, ondan sonraki her kaydı reddediyordu.** `maxSeconds`'ında, Android'in screenrecord sınırında ya da süreci gidince biten bir kayıt cihazınki olarak yazılı kalıyordu ve saatler sonraki bir `start` reddediliyordu. Bir başlatma artık biten bir kaydı `stop`'un yapacağı gibi bitirir, dosyasını saklar ve yanıtı kaydın ne zaman bittiğini ve dosyanın nerede olduğunu söyler; dosyası saklanamayan bir kayıt nedenini söyler ve başlatma sürer. Bitmiş olmak, Android'de döngüsünün bunu söylemesi ya da hiçbir screenrecord'un çalışmaması, bir Mac'te kaydedicisinin sürecinin gitmiş olması ya da kendisine verilen sürenin geçmiş olmasıdır; uyuyan bir Mac bu sürenin ötesine geçebilir. Bir timeline ve flight recorder da aynı biçimde başlar; onlar kendi kayıtlarını tutarken bir video başlatma reddedilir.
- **Android: kendiliğinden biten bir paket trace'i sonraki yakalamayı reddediyordu.** Trace 10 dakika sonra biter. Ondan sonra gelen bir `capture_network` `start` onu `stop`'un yapacağı gibi okur ve yanıtı ne zaman bittiğini ve ne gördüğünü söyler.
- **iOS: bir simulator'da yazılan metin, alanı odağı bırakınca değişiyordu.** Simulator'ın klavyesi, `type_text` metni yazıldığı gibi okuduktan sonra onu yeniden yazıyordu: otomatik düzeltme, iOS 27.2'de beş denemenin ikisinde, Gönder'e basılırken "Grace Hopper"ı "Good" yaptı; iki boşluk noktaya döndü ve tırnaklar kıvrıldı. Bir oturumun bir simulator'daki ilk `type_text`'i artık otomatik düzeltmeyi, tahmini, nokta kısayolunu ve akıllı noktalamayı kapatır; önce bunları yazar ve her koşul gibi geri koyar: oturumun sonunda, `set_device` `restore` ile ve ölen bir süreçten sonraki oturumda. Bir iPhone ve Android olduğu gibi bırakılır.
- **Bir iPhone'un penceresi duran bir görüntüyü sonsuza dek yeniden deniyordu.** Başlarken, hiçbir neden söylenmeden biten bir yayın, gitmiş bir telefon gibi okunuyordu: pencere, kablosundaki bir telefona veri kablosu takılmasını söylüyor ve her saniye, sonsuza dek yeniden deniyordu. Artık görüntünün durduğunu, telefonun kilidinin açılıp uyanık tutulmasını söyler, 0,2 s sonra, ardından her seferinde iki kat uzun ve en çok 5 s arayla yeniden dener ve on denemeden sonra Yeniden Dene ile durur; Yeniden Dene, önceden duran yayından istenip hiçbir şey yapmazken artık cihazın oturumunu yeniden açar. Durmanın söyledikleri pencerenin dilindedir: Türkçe bir pencere onları İngilizce gösteriyordu. Gitmiş bir telefon yine gitmiş okunur.
- **Android: bir Xiaomi'nin soru sormadan reddettiği bir kurulum, kimsenin yanıtlamadığını söylüyordu.** Developer options › "Install via USB" kapalıyken bir Xiaomi, Redmi ya da POCO, USB üzerinden her kurulumu hemen ve hiçbir şey sormadan reddeder; ret ise telefonun ekranında sorduğunu söylüyordu. Artık telefonun anahtarını okur ve adını verir; HyperOS'un anahtar açılmadan önce bir Mi hesabıyla oturum açılmasını isteyebileceğini de söyler. Kimse yanıtlayamadan reddeden her telefona aynısı söylenir; soran bir telefon eski sözlerini korur.
- **Bir cihazın penceresinin adı Appdyno Window'du.** Bir cihazın penceresi ve hub'ınki, Appdyno.app'in içinde `Appdyno Window.app` adlı bir klasördeki yardımcı bir uygulamadır. Bundle'ı ona Appdyno diyordu, ama macOS bir bundle'ı, klasörünün adı bundle'ın verdiği addan farklıysa, bir kişinin adını değiştirdiği bir uygulamadaki gibi klasörünün adıyla gösterir. Yardımcının görünen adı artık Appdyno olarak yerelleştirilmiştir ve macOS bunu olduğu gibi alır; klasörü ve bundle kimliği olduğu gibi kalır. Uygulama menüsünde 1.3.1'den beri hub'ın kendi Appdyno Hakkında, Güncellemeleri Denetle… ve Ayarlar… öğeleri vardır; viewer'ın kendi testi artık bir cihaz penceresinin menüsünü de hub'ınki gibi denetler.

## 1.3.3 - 2026-11-19

appdyno 1.3.3 odağı alırken yer değiştiren bir arama alanına yeniden yazar, öndeki diyalogda bir selector'a dokunur, bir serial'ın arkasındaki başka bir emulator'a kendi oturumunu verir ve istemcisi gitmiş bir sunucuyu bitirir.

### Değişenler

- **Bir talep, tutanın son çağrısını söyler.** `DEVICE_CLAIMED` ve `list_devices`, tutanın cihazdaki son çağrısının ne kadar önce olduğunu söyler; böylece günlerce açık bırakılmış bir sunucu öyle görünür.
- Çalışan başka bir sürecin ajanını paylaşan bir sunucu, yanıtında onun başka bir build'den olduğunu, sürümünü ve o sürecin pid'ini söyler.
- Araçlar başvurusu, bir Android cihazının aynı anda tek bir UI otomasyon istemcisi aldığını söyler: appdyno'nun ajanı bağlıyken `uiautomator dump` hiçbir şey döndürmez, ekranı `read_screen` okur.

### Düzeltilenler

- **Odağı alırken yer değiştiren bir arama alanı metnini reddediyordu.** iOS: Ayarlar'ın arama alanı iOS 26.5 ve 27.2'de klavyeyle yukarı çıkıp kapatma düğmesine yer açıyor ve 1.3.2'den beri odağı bırakmış bir alan gibi okunuyordu; `replace` ile `type_text` hiçbir tuştan önce `NO_FOCUS` ile reddediliyordu. Tanımlayıcısı olmayan bir alan, odaklı alan bulunduğu yerle örtüşüyorsa ya da onun sözcüklerini taşıyorsa odağı tutuyor sayılır.
- **Selector ile bir dokunuş, düğmesi öndeyken STALE ile reddediliyordu.** Cihazın, okuma ile dokunuş arasında öne başka bir pencere geldiği için reddettiği bir selector, uygulamanın yeniden açtığı bir diyalog gibi, öndeki ekranda bir kez daha aranır ve orada dokunulur. Bir ref ya da nokta yine reddedilir.
- **Bir serial'ın arkasındaki başka bir emulator, öncekinin oturumunu koruyordu.** Kapanan bir emulator'ın portunda açılan bir AVD, `use_device`'a öncekinin Android'i ve SDK'sıyla yanıt veriyordu. Ajanın bağlantısının gittiğini bulan bir çağrı artık AVD adını sorar; başka bir cihaz kendi bilgileri ve ajanıyla, izin listesi yeniden eşleştirilerek kendi oturumunu alır. Son oturumun değişiklikleri ona geri konmaz ve yanıt ya da ret bunu söyler. Yeniden açılan aynı AVD oturumunu korur.
- **İstemcisi gitmiş bir sunucu cihazını süresiz tutabiliyordu.** İstemcisi gittikten sonra yanıt yazan bir sunucu stdin'i okumayı bırakıp talebiyle yaşamayı sürdürüyordu; kırılan bir stdout artık onu bitirir. SIGHUP bir sunucuyu SIGTERM gibi, değiştirdiklerini geri koyarak bitirir.
- **Android: launcher activity'si çözülmeyen kurulu bir uygulama, belki kurulu değilmiş gibi okunuyordu.** Yanıt artık hangisi olduğunu ve uygulamanın yeniden kurulmasını söyler.
- Bir çağrının yolda bulduğu, reddiyle birlikte de söylenir.

## 1.3.2 - 2026-11-18

appdyno 1.3.2 yavaş bir Mac'te runner'ı ayakta ve yazmasını eksiksiz tutar, bir adım hiçbir şey bulamadığında uygulamanın üstünde ne durduğunu önce söyler, bir beklemeyi öğesi yerinde kalana kadar tutar ve daha ayrıntılı bir ejderha getirir.

### Değişenler

- **Daha ayrıntılı bir ejderha.** Sitenin, disk image penceresinin ve karşılamanın ejderhası yeniden yapıldı: aynı karakter, artık derinliği olan ve ışığı yakalayan gözleri, ince pulları, daha keskin dikenleri ve pençeleri, arkasına katlanan daha büyük kanatlarıyla. Sitenin modeli 270 KB yerine 332 KB.
- **Bir bekleme tutar.** Bir öğenin görünmesini bekleyen bir bekleme artık yalnızca öğe durulmanın sessiz penceresinden sonra hâlâ oradaysa geçiyor, böylece gelmekte ya da gitmekte olan bir ekranın bir karesi onu geçirmiyor; öğesinin gittiğini gören bir bekleme ekranın değiştiğini ve neye değiştiğini söylüyor. Duran bir ekranda bir bekleme yaklaşık 200 ms daha uzun sürüyor.
- Ana ekrana, oradaki bir uygulama simgesine olduğu gibi, bir `run_steps` dokunuşu, çağrı başına bir kez, `launch_app`'in bir uygulamayı daha sağlam açtığını söylüyor.
- **Yavaş bir cihazda süresini geçen bir çağrı.** iOS ve Android: süresi dolduğunda cihazın ajanının hâlâ üzerinde çalıştığı bir çağrı, ajan bir ping'e yanıt verdiği sürece 15 s daha beklenir ve yanıtı cihazın yavaş olduğunu, çağrıyı ve ne kadar sürdüğünü söyler. Barındırılan bir Mac'te yeni açılmış bir uygulamanın okunması 15 s'sini, bir dokunuş 18 s'sini geçti; runner o zaman takılmış sayılıp yeniden başlatılıyordu (orada 40 ile 70 s süren bir başlatma) ve adım başarısız oluyordu. 15 s'den sonra da yanıtlanmamış bir çağrı eskisi gibi bırakılır; takılmış bir runner çağrıdan 21 s yerine yaklaşık 36 s sonra yeniden başlatılır.

### Düzeltilenler

- **Hiçbir şey bulamayan bir adım uygulamanın üstünde ne durduğunu söylemiyordu.** Hedef bulamayan bir adım, süresi dolan bir bekleme ve hiçbir şey bulamayan bir denetim artık önce uygulamanın ekranının üstünde ne gösterdiğini ve onu nasıl kapatacağını söylüyor: `a bottom sheet is open over the app: "Choose a plan"; close it (back, or a tap outside) or act in it`. Android'de Material'ın modal bottom sheet'i ve bir dialog, iOS'ta uygulamanın kendi alert'i, action sheet'i ya da sheet'i.
- `run_steps`'te aynı çağrının bir beklemesinin gösterdiği hedefi bulamayan bir adım, sonraki satırda hedefin hangi adımda göründüğünü ve ekranın bu adımdan önce değiştiğini söylüyor.
- **Bir alan klavye odağını bırakınca runner bitiyordu.** iOS: metin bir alana yalnızca alan klavye odağını tutarken yazılır. Odağı bırakan bir alana bir kez dokunulur ve beklenir; odağı geri almayan bir alan hiçbir tuştan önce `NO_FOCUS`, ilk yazma girmişse `verified: false` yanıtını verir. Barındırılan bir Mac'te bir telefon alanı metni silinmeden önce odağı kaybetti ve XCUI'nin ona sildirmesi runner'ı bitirdi; sonraki adım başka bir runner buldu. Silmeler ve Return artık metin gibi XCTest'in olay sentezleyicisiyle gider.
- **Yazılanı biçimlendiren bir alan yavaş bir Mac'te bir tuş kaybediyordu.** iOS: bir alanın başka bir metin olarak geri okuduğu metin, her tuş alan bir öncekini gösterdikten sonra olmak üzere tek tek yeniden yazılır: yazılanı biçimlendiren bir telefon alanı, barındırılan bir Mac'te saniyede 15 tuşla giden ikinci yazmada da bir tuş kaybetti. Geri okuma, alanın metni değişmeye devam ettiği sürece en çok 10 s bekler. Satır sonu içeren metin, Return'ü bir formu göndermiş olabileceği için hiçbir zaman ikinci kez yazılmaz.

## 1.3.1 - 2026-11-18

appdyno 1.3.1, bir çalıştırmanın denetlemediği bir şey için PASS okuyabildiği yollardan birkaçını kapatır, bir simulator'ın dönüşünü geri koyar ve 1.2'den geçiş için bir kılavuz ekler. Mac uygulaması artık her simulator'ı ve emulator'ü Başlat ile listeler, yeni bir simulator yapar, kendi güncellemelerini arar ve Dock'tan başlatılan bir AI istemcisine çalıştırabileceği bir komut verir. Bir simulator daha erken yazar, launch eder ve bir uygulamayı öne getirir.

### Eklenenler

- **Mac uygulaması ilk açıldığında bir karşılama.** Ejderha kelimeyi ateşiyle yakar, ardından ilk üç adım birer düğmeyle bekler: AI istemcinizi bağlayın, bir simulator başlatın, bir telefon bağlayın. Yardım → Hoş geldiniz onu yeniden açar; Hareketi Azalt açıkken son karesini gösterir.
- **Mac uygulamasının menü çubuğu bir Mac uygulamasınınki gibi.** Appdyno, Dosya, Düzenle, Görünüm, Cihaz, Pencere ve Yardım, İngilizce ve Türkçe, her kısayol bir kez. Uygulama menüsünde sürümü ve uygulamanın nasıl güncellendiğini söyleyen Hakkında, Güncellemeleri Denetle… ve otomatik denetimin açılıp kapandığı Ayarlar… var. Dosya bir simulator (⌘N) ya da bir emulator (⌥⌘N) yapar, bir telefon bağlar ve bir rapor açar. Cihaz, seçili cihazı başlatır ya da kapatır ve onun kendi eylemlerini tutar; o cihazın yapamadığı biri nedeniyle birlikte soluk görünür, bir simulator'daki Shake gibi. Düzenle sistemin kendisidir; böylece Kes, Kopyala, Yapıştır ve Geri Al bir alanda çalışır, Ekranı Kopyala da ⇧⌘C'ye geçer.
- Kütüphane `ScreenNode`, `CallOptions` ve `StopSignal`'ı dışa verir.

### Değişenler

- **Simulator'da daha hızlı.** Yeni bir simulator'da ilk yazma artık 5 s bekleyip runner'a düşmüyor: klavyenin kaydırarak yazma tanıtımı klavyenin yerinde durur ve o sırada gönderilen tuşlar alana gider, 7,9 s'den 2,9 s'ye. `restart`, `args`, `env` ya da `language` ile bir launch, düz bir launch gibi, uygulamasının öne gelmesini okuma yardımcısıyla bekler; böylece bir sunucunun `restart` ile ilk launch'ı artık runner'ın başlamasını beklemez: runner çalışmıyorken yeniden başlatılan Settings 7,3 s'den 5,5 s'ye. Runner'a ihtiyaç duyan bir ilk çağrı, bir web sayfası ya da bir sistem uyarısı gibi, onu hâlâ bekler ve bir launch'ın uygulamasını bekleyişi üzerinde bir sistem uyarısı olduğunda durur. Bir seçiciyi, başlatılan bir uygulamayı ve ilk açılış sayfasını bekleyen çağrılar, okuma yardımcısı uygulamayı okuyabildiği yerde ekranı onunla okur. Bir sistem uygulamasının çalışıp çalışmadığı Mac'in süreçlerinden, simulator'ın launchd_sim'i üzerinden okunur: çalışan bir uygulamayı öne getirmek Settings 2,5 s'den 1,7 s'ye, Maps 1,6 s'den 1,0 s'ye.
- **Disk image penceresi** evin açık görünümüyle yeniden çizildi: sitenin ejderhası Applications'ın yanında bekler, accent renginde tek bir çizgi yolu gösterir ve simgelerin altındaki adlar açık ve koyu görünümde okunan plakaların üzerinde durur. Pencere artık kaymaz ve satırı artık uygulamanın yalnızca menü çubuğunda yaşadığını söylemez.
- Bir `scenario` altında ölçülen kaydırma, gate'in her yanda istediği kadar 5 tur okur; önceki 3 tur ancak `few-samples` dönebiliyordu.
- Türkçe: belgeler ve Mac uygulaması İngilizce tutulan terimlerin tek bir listesini izler; aralarında simulator, emulator, flow, crash, runner ve host var (`Flow'u Kayda Al`, `Crash'ler`, `Runner'ı Derle`) ve bir test bunu korur.
- Belgeler: her sayfa koda karşı denetlendi; bir ret kodları tablosu, her seçenek ve değişken, Homebrew dahil ilk çağrıya kadar her kurulum yolu ve masaüstü eklentisinin beş alanı eklendi. Türkçe sayfalar İngilizcelerin söylediğini söyler.
- [1.2'den 1.3'e geçiş](docs/guides/upgrade-1.3.tr.md): eski ve yeni araç adları, bir istemcide kaydedilmiş izinler ve sunucuya bütün olarak nasıl izin verileceği, komutlar, `tool` ile verilen `run_steps` adımları, kütüphane ve aynı kalanlar. README, belgelerin dizini ve 1.3.0'ın uyumluluğu bozan değişiklikler bölümü ona götürür; eski adların tablosu da Araçlar'dan oraya taşındı.
- `answer_alert`, `open_link`, `run_flow` ve `compare_performance`, her birinin ne yaptığını, komşusu yerine ne zaman kullanılacağını, ana parametrelerini, neyi değiştirdiğini ve ne döndürdüğünü söyler. `read_screen`, `take_screenshot`, `check_element`, `check_screen`, `run_steps` ve `run_flow` her biri, yerine kullanılacak komşuyu tek satırda adlandırır. Bir istemcinin okuduğu katalog 26.851 karakterden 26.838 karaktere iner.

### Düzeltilenler

- **Network strict, kimsenin okumadığı bir capture'da geçiyordu.** `capture_network` strict altındaki bir eylem, capture okunamadığında geçiyordu, çünkü okuma hatası hiç isteği olmayan bir liste sayılıyordu. Artık `network strict: the capture could not be read: …` ile başarısız olur; strict kapalıyken de yanıt capture'ın okunamadığını söyler. `request` adımları başlarken capture'ı okuyamayan bir çalıştırma reddedilir, çünkü bu adımlar çalıştırmadan önceki bir isteği kendi isteği sayardı; klasörü gitmiş bir simulator capture'ı da, logunun boş okunduğu yerde reddedilir.
- **Geri konmayan bir ayar çalıştırmayı PASS bırakıyordu.** `appdyno test`'in bir dosyadan sonra geri koyamadığı şey yalnızca loga yazılıyordu. Artık çalıştırmayı bir cleanup hatası olarak başarısız kılar: logda ve `verdict.txt` içinde `CLEANUP FAILED`, `<file> (cleanup)` adlı ayrı bir JUnit durumu, `run.json` içinde ve sayfada `cleanup` ve 1 ile çıkış; dosyanın kendi sonucu ise adımlarının vardığı gibi kalır. O dosya yeniden denenmez ve o cihazda ondan sonraki dosyalar çalışmaz: her biri `why` ile `not_run` olur. Adımlarının eklediği mock kuralları çıkarılamadığında `run_flow run` `CHECK_FAILED` ile reddeder, `replay` de `cleanup` ile `passed: false` yanıtını verir; kütüphanenin önceden sessiz kalan `close` çağrısı da geri koyamadığını `{ cleanup }` ile yanıtlar ve stderr'e yazar, yine de reddetmez.
- **Okuyamadıkları şeyde geçen denetimler.** Bir flow'un `alert` adımı her `NOT_FOUND`'da geçiyordu: uyarıda olmayan bir düğme ya da okunamayan bir ekran artık onu başarısız kılar ve yalnızca açık bir uyarının olmaması geçer. `check_element` `absent` ve bir öğenin gitmesini bekleme, sözcükleri resminden okunan bir ekranda o resim okunamadığında geçiyordu: artık başarısız olur ve bunu söyler. Bir Android `check_screen` `accessibility` denetimi, ekran görüntüsü çözülemediğinde kontrastı tek söz etmeden atlıyordu: artık, istenen türler arasında kontrast yoksa dışında, reddedilir. Uygulamasının ölümüne bakışı, uygulamanın hâlâ çalışıp çalışmadığı gibi gereken bir şeyi okuyamayan bir eylem, hiçbir şey söylemediği yerde bunu bir satırda söyler: `not checked for a crash: …`.
- **Bir simulator'ın dönüşü geri konur.** `set_device` `restore`, bir oturumun sonu ve bir test dosyası, bir simulator'ın dönüşünü Android'in döndürme kilidini geri koydukları gibi geri koyar: runner bir dönüş yapılmadan önce dönüşü okur. iOS 26.5'li bir iPhone 17 simulator'ında 9 denetimin 9'u tuttu.
- **Simulator'da bir uygulamaya bağlantı, uygulama onu hiç almadan `opened` diyebiliyordu.** Simulator'ın yardımcısının okumadığı yerde, bir simulator için HID servisi olmayan bir Mac'teki gibi, `open_link` iOS'un "Open in …?" sorusunu 3 s aradı, sonra `opened` dedi: daha geç gelen soru, bağlantı arkasında beklerken açık kaldı ve soruya bir dokunuş bağlantının ekranı sayıldı. Uygulamanın ekranı artık bağlantıdan önce okunur ve değişene kadar, en az bir saniye ve en çok 10 s izlenir; soru ne zaman gelirse yanıtlanır. Uygulamaya tutulan ve ekranı olduğu gibi bırakan bir bağlantı, her cihazda, yolda bir soru yanıtlanmış olsun ya da olmasın, hiçbir değişiklik görülmeden `sent` der. Ekranı hemen gelen bir bağlantı artık 3 s beklemez.
- **Mac uygulaması hiçbir simulator göstermiyordu.** Kapalı simulator'lar kapalı bir başlığın altına katlanıyordu ve ilk pencere Telefon Bağla'da açılıyordu. Kenar çubuğunda artık her zaman görünen bir Simulator'lar ve bir Emulator'ler bölümü var; önce çalışan cihazlar gelir ve kapalı her biri Başlat ile durur; bir bölüm yalnızca 8'i geçince katlanır. Pencere cihaz listesinde açılır. Xcode simulator'ları listeleyemediğinde, hiçbiri seçili olmadığında, yalnızca Command Line Tools olduğunda, lisansı ya da ilk açılışı yapılmadığında, CoreSimulator eski olduğunda ya da kurulu runtime olmadığında olduğu gibi, uygulama boş bir liste göstermek yerine bunu düzelten komutla söyler.
- **Yeni Simulator hiçbir şey yapmıyordu.** Modelleri seçilen sistemle eşleşmiyordu, hataları hiçbir yere gitmiyordu ve yeni cihaz katlı listeye düşüyordu. Sayfa artık seçeneklerini açılırken sorar, her runtime'a yalnızca çalıştırdığı modelleri sunar, hatasını gösterir ve başarılı olunca yeni simulator'ı başlatıp seçer.
- **Mac uygulaması güncellemeleri yalnızca menü çubuğu öğesinden arıyordu.** Artık açılışta, 24 h'lik bir saate göre saatte bir ve uyanınca arar, daha yeni bir sürümü hub'ın penceresinde bir sayfayla sunar ve sorulduğunda "Güncelsiniz" der. Disk image'dan ya da İndirilenler'den çalıştırılan ve kendini güncelleyemeyen bir kopya, daha yeni bir sürümün çıktığını ve Appdyno'yu Applications'a sürüklemeyi bir kez söyler.
- **Dock'tan başlatılan bir AI istemcisi appdyno'yu başlatamıyordu.** Mac uygulaması bir istemcinin kaydını Dock'tan açılan bir uygulamanın kısa PATH'iyle deniyor ve yazıyordu, bu yüzden `npx` bulunamıyordu. Hub artık kişinin PATH'ini login shell'inden, Homebrew, nvm, mise, asdf, Volta ve Bun ile alır ve hâlâ bulamadığı bir komutu nerelere baktığıyla adlandırır. Ekle ve Güncelle, `appdyno install`'ın yaptığı gibi, mutlak bir komut ve Node'lu bir PATH yazar; çıplak bir komut çalıştıran bir kayıt işaretlenir ve onu düzeltmek için Güncelle sunulur. 11 istemcinin hepsi Dock'un PATH'iyle bulma, ekleme, Test ve kaldırmadan geçti.
- **Simulator'da bir web sayfasını bekleyen çağrı, runner gelmeden süresi dolup bitebiliyordu.** Okuma yardımcısı bir sayfayı runner'a ancak sayfa uygulamanın ağacına girdiğinde bırakıyordu; bu da web view göründükten birkaç saniye sonra oluyor. Böylece runner henüz çalışmıyorken bir sayfanın sözlerini bekleyen `check_element` ya da bekleme, yalnızca uygulamanın kendi kontrollerini görüp süresi dolarak bitebiliyordu. Ekranda bir web view varken okuma artık runner'a gider ve çağrı onu bekler: runner çalışmıyorken bir web sayfasına `open_link`, runner başladıktan sonra sayfayla cevap verir (iOS 27.2 iPhone 17 simulator'ında 5,9 s; önce 1,6 s'de sayfasız cevap veriyordu).
- **Inspector'daki bir alanda ⌘V ve ⌘C cihaza gidiyordu.** Artık alanı düzenler.
- **Yaklaşık 30 s hiçbir şey taşımayan bir iPhone bağlantısı telefon tarafından kapatılıyordu**, çünkü appdyno telefonun keepalive yoklamasına cevap vermiyordu. Artık veriyor; sessiz bir bağlantı açık kalır.
- Bir iPhone'un ekran görüntüsü, telefonun yakalama hizmeti JPEG'i reddettiğinde (iOS 27.2) PNG ister, JPEG'i Mac'te yapar, yakalamaları sırayla alır ve resmi hangi yolun aldığını söyler.
- `value` verilmeyen `set_device`, açıklamasının dediği gibi, yönü cihazın bildirdiği dönüşlerle ya da ekranın biçimiyle, konumu da bu aracın sabitlediği yer olarak okur.
- `read: none` ile başarısız olan bir `run_steps`, kendi satırlarından başka bir şey göstermez.
- `appdyno perf compare|baseline|budget` yardımında `--kind`, `--max` ve `--min`'i listeler; `perf prune` artık reddettiği `--measurements`'ı listelemez. `appdyno run-flow test`, `--retries N` ve `--tags T` alır. `appdyno test`, almadığı bir seçenekte ve `--retries` ile `--measure`'da 2 ile çıkar; `test merge`, `share` ve `comment` de öyle.
- Kütüphane: flow'unun setup'ında durdurulan bir `replay`, bir setup adımı tamamlandıysa `dispatched: true` der.
- Bir raporun sayfası yalnızca kendi klasöründeki resim ve videoları gösterir.

## 1.3.0 - 2026-11-17

appdyno 1.3.0 araçlarına yeni adlar verir ve bir uygulamanın ağıyla daha fazlasını yapar. 48 araç artık 28'dir, hepsi fiil_ad biçiminde adlandırılmıştır ve eski adlar kaldırılmıştır: eski bir adla yapılan çağrı, ipucunda yeni ad söylenerek reddedilir. Bir iOS simulator'ında uygulamanın isteklerini inceler, mock'lar ve yavaşlatır. Katlanabilir cihazlar iki platformda da katlanır, bir araç yalnızca bir kişinin izin verdiği yere yazar ve yalnızca orada derler, her sürüm de CI'da bir simulator üzerindeki çalıştırmaya bağlıdır. Uyumluluğu bozan bir sürümdür: eski ve yeni adların tablosu "Uyumluluğu bozan değişiklikler" başlığının altındadır.

### Öne çıkanlar

- Katalog 48 araçtan 28 araca indi; her biri `read_screen`, `tap_screen` ve `manage_app` gibi fiil_ad biçiminde adlandırıldı. Bir istemci 1.2.0'daki 29.451 ve 1.3.0'ın yeni parçalarıyla eski adlar altındaki 30.865 yerine 26.851 karakter okur ve `--toolsets` yalnızca adı verilen grupları listeler: `core`, `device`, `apps`, `evidence`, `network`, `perf`.
- iOS simulator'ında ağ: `capture_network` başlıkları ve gövdeleri tutar ve HAR 1.2 yazar, istekleri kurala göre yanıtlar (`mock`; kural yakalanmış bir yanıttan ya da bir `.har` dosyasından da yapılır), yavaşlatır (`throttle`), bir isteği bekler (`check`); bir eylemin yanıtı da o eylem sırasında başarısız olan istekleri adlandırır. Mac uygulamasının Ağ paneli aynı yakalama üzerinde çalışır.
- Katlanabilir cihazlar: `set_device` `fold`, katlanabilir bir Android cihazın listelediği her duruşu alır; iPhone Duo simulator'ında da `closed`, `half` ve `open` alır ve orada okumalar, dokunuşlar, ekran görüntüleri ve kayıtlar iç ekranı izler.
- Güvenlik: bir araç yalnızca sunucunun klasörlerinin ya da `--allow-write` ile verilenlerin içine dosya yazar; `manage_app build_and_run`, `--allow-build` verilmedikçe her seferinde kişiye sorar; bir uygulamanın yazdığı şey kendi satırında tırnak içine alınır ve escape edilir, sunucunun talimatları da buna veri der; seçili uygulamanın almadığı bir şemayla gelen bağlantı önce sorar; listelenen bir sır, uzun bir etiket kısaltılmadan önce gizlenir.
- Bir sürüm bir cihaz çalıştırmasına bağlıdır: CI bir iOS simulator'ı başlatır ve herhangi bir şey yayımlanmadan önce adı belli 21 test case'ini çalıştırır. Her sürümde `SHA256SUMS` ve bir derleme provenance'ı vardır; npm de sürümü trusted publishing ile alır, depoda npm token'ı tutulmaz.
- iOS daha hızlı. Tekrarlı kontrolleri durmadan hareket eden bir ekran 237 ms yerine 25 ms'de okunur; durmadan hareket eden bir parçanın yanındaki dokunuş, 3,1 s sürüp hiç durulmazken artık yaklaşık 0,3 s'de durulur; bir simulator'ın runner'ı da önceden derlenmiş olarak indirilir ve sha256'sıyla doğrulanır: ilk okuma indirildiğinde 4,8 s'de, derlendiğinde 20,5 s'de yanıt verdi.
- Kütüphane: `appdyno/device`, `aim`, `screenshot`, `logs`, `openLink`, `windows`, `setOrientation`, `audit`, `clearData` ve `stopAgent` çağrılarını kazanır; bir dokunuş durulması için `quietMs` ve `maxMs` alır; `connect` ve `openDevice` de bir `policy` ve bir iPhone'un `signing` değerini alır.
- Flow'lar: bir flow'un bir setup'ı ve bir teardown'u vardır, kendisinin ya da klasörünün `_setup.flow` ve `_teardown.flow` dosyalarıyla; teardown, flow başarısız olsa da çalışır. `prepare` bir projenin kendi veri komutunu çalıştırır; yeni `only`, `clipboard`, `audit`, `mock`, `request`, `network strict` ve `setting fold <pose>` adımları da bir adımı tek platforma ayırır, panoyu ve ekranın erişilebilirliğini denetler, istekleri yanıtlar ve bekler, bir cihazı katlar.

### Uyumluluğu bozan değişiklikler

**48 araç artık 28 ve hepsi fiil_ad biçiminde adlandırıldı. Eski adlar kaldırıldı, takma ad yok.** Eski bir adla yapılan çağrı reddedilir ve ipucu çağrılacak aracın adını söyler. [1.2'den 1.3'e geçiş](docs/guides/upgrade-1.3.tr.md), değişecek her şeyi verir: adlar, kaydedilmiş izinler, komutlar, `run_steps` ve kütüphane.

- Bir istemcide eski adla kaydedilmiş izin (`mcp__appdyno__screen`) artık eşleşmez: sunucunun tümüne izin verin (`mcp__appdyno`).
- Komutlar adları tireyle izler (`appdyno read-screen`, `appdyno manage-app stop`, `appdyno run-flow run a.flow`, `appdyno record-session video start`). `appdyno perf compare|why|reference|baseline|budget|functions|prune`, `perf dashboard|survey|comment`, `push setup`, `mirror`, `timeline`, `flight`, `devices` ve `test` aynı kalır.
- `.flow` dosyaları değişmedi.
- `run_steps` içindeki bir adım `{ action, ... }` değil `{ tool, ...arguments }` biçimindedir; `run_steps` ve `run_flow` dışındaki her araç adım olabilir.
- Süresi dolan bir bekleme `TIMEOUT` yerine `CHECK_FAILED` ile başarısız olur; bekleme `timeoutMs` değerini kendisi verir (5000 varsayılanı yok).
- Önce kişiye sorulanlar: `manage_app uninstall`, `manage_app clear`, `transfer_files push`, `manage_app revoke`, `manage_app grant`, `set_device keychain`.
- `--toolsets` (`APPDYNO_TOOLSETS` ve masaüstü eklentisinin bir alanı) yalnızca adı verilen grupları listeler: `core`, `device`, `apps`, `evidence`, `network`, `perf`.
- Bir araç cihazın ve bu Mac'in ötesine ulaşıyorsa `openWorldHint` true olur.
- İstemcinin okuduğu katalog 1.2.0'daki 29.451 karakterden, bu sürümün yeni parçalarıyla 48 eski ad altındaki 30.865 karakterden 26.851 karaktere indi.

| önce                                                       | şimdi                 | argümanlar                                                                                                               |
| ---------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `device_info`                                              | `list_devices`        | `selected: true`                                                                                                         |
| `set_orientation`                                          | `set_device`          | `name: orientation`, `value`                                                                                             |
| `set_location`                                             | `set_device`          | `name: location`, `value: "lat,lon"` ya da `none`                                                                        |
| `clipboard`                                                | `set_device`          | `name: clipboard`, `text` yerine `value`                                                                                 |
| `device_setting`                                           | `set_device`          | aynı; `media` artık `transfer_files` `action: media`, `path`                                                             |
| `simulator`                                                | `manage_simulator`    | aynı                                                                                                                     |
| `screen`                                                   | `read_screen`         | aynı                                                                                                                     |
| `find`                                                     | `read_screen`         | `selector`                                                                                                               |
| `wait_for`                                                 | `check_element`       | `gone: true` yerine `check: absent`; `timeoutMs` verin                                                                   |
| `assert`                                                   | `check_element`       | aynı                                                                                                                     |
| `screenshot`                                               | `take_screenshot`     | aynı                                                                                                                     |
| `audit`                                                    | `check_screen`        | `check: accessibility`                                                                                                   |
| `visual`                                                   | `check_screen`        | `compare` yerine `check: visual`, `baseline` yerine `check: visual_baseline`                                             |
| `tap`                                                      | `tap_screen`          | aynı                                                                                                                     |
| `gesture`                                                  | `tap_screen`          | `double_tap` yerine `count: 2`; `long_press` için `durationMs` yerine `holdMs`                                           |
| `gesture`                                                  | `swipe_screen`        | `drag`: `to`; `pinch`: `scale`; `plan`: `pointers`; `kind` yok                                                           |
| `swipe`                                                    | `swipe_screen`        | aynı                                                                                                                     |
| `scroll_to`                                                | `swipe_screen`        | `selector` yerine `until`                                                                                                |
| `keyboard`                                                 | `press_key`           | `dismiss` yerine `key: hide_keyboard`, `enter` yerine `key: enter`; `status`: `read_screen` `@keyboard` öğesini listeler |
| `steps`                                                    | `run_steps`           | her adımda `action` yerine `tool`                                                                                        |
| `alert`                                                    | `answer_alert`        | aynı                                                                                                                     |
| `terminate_app`                                            | `manage_app`          | `action: stop`                                                                                                           |
| `app`                                                      | `manage_app`          | aynı, iki veri eylemi dışında                                                                                            |
| `app`                                                      | `transfer_files`      | `download_data` yerine `pull`, `replace_data` yerine `push`                                                              |
| `push`                                                     | `send_push`           | aynı                                                                                                                     |
| `logs`                                                     | `read_logs`           | `maxLines` yerine `limit`                                                                                                |
| `crashes`                                                  | `read_logs`           | `source: crashes`                                                                                                        |
| `record`                                                   | `record_session`      | `kind: video`                                                                                                            |
| `report`                                                   | `record_session`      | `kind: report`; `timeline` ve `flight` artık `kind`, `action: start` ile                                                 |
| `mirror`                                                   | `show_mirror`         | aynı                                                                                                                     |
| `inspector`                                                | `inspect_app`         | `ax_list`, `ax_press`                                                                                                    |
| `hand_off`                                                 | `ask_person`          | aynı                                                                                                                     |
| `network`                                                  | `capture_network`     | aynı                                                                                                                     |
| `webview`                                                  | `inspect_app`         | `web_pages`, `web_elements`, `web_click`, `web_eval`                                                                     |
| `react_native`                                             | `inspect_app`         | `rn_targets`, `rn_logs`, `rn_reload`                                                                                     |
| `perf_snapshot`, `perf_launch`, `perf_scroll`, `perf_heap` | `measure_performance` | `metric: snapshot`, `launch`, `scroll`, `heap`                                                                           |
| `perf_trace`                                               | `measure_performance` | `metric: frames`; `scroll` yerine `direction`                                                                            |
| `perf_profile`                                             | `measure_performance` | `metric: cpu`; `scroll` yerine `direction`                                                                               |
| `perf_compare`                                             | `compare_performance` | aynı                                                                                                                     |
| `perf_query`                                               | `compare_performance` | `action: query`                                                                                                          |
| `flow`                                                     | `run_flow`            | `start` yerine `record`                                                                                                  |

### Güvenlik

- `hono` (MCP SDK'nın HTTP taşıyıcısı üzerinden) 4.13.18'de, `@hono/node-server` 2.1.8'de; ikisi de yayımlanmış beş güvenlik uyarısının ötesinde. Yalnızca geliştirme araçlarında olan `minimatch`, `glob` ve `tmp` da yamalı sürümlerinde.
- `read_logs` `source: crashes`, bir iPhone'da Mac'e yalnızca uygulamanın kendi raporlarını, sürecinin adını taşıyanları kopyalar; önceden SpringBoard'unkiler ve başka uygulamalarınkiler de içinde olmak üzere her sürecin 200 raporuna kadarını kopyalayıp durum klasöründe tutuyordu. Aynı adlı başka bir uygulamanın sürecine ait bir rapor (her Flutter uygulamasınınki `Runner`'dır) okunur okunmaz silinir; güncellemeden sonraki ilk okuma da önceki bir sürümün başka süreçlerden kopyaladıklarını siler. Raporları kendi süreçlerinin adını taşıyan extension'lar artık iPhone'da verilmez. Android'de bir `measure_performance` `exits` okuması her uygulamanın ANR başlıklarını ölçümle birlikte tutuyordu ve `app.other`'a ait bir kayıt uygulamanınki sayılıyordu: artık yalnızca uygulamanınkiler tutulur.
- Bir araç, çağıranın söylediği yere yalnızca sunucunun çalıştığı klasörün, durum klasörünün ya da `--allow-write` (`APPDYNO_ALLOW_WRITE`) ile verilen bir klasörün içinde dosya yazar: `take_screenshot`, `check_screen`, `record_session`, `transfer_files pull`, `capture_network save` ve `run_flow`. Başka bir yerdeki yol `POLICY_DENIED` ile reddedilir. Diskin kökünde ya da ev klasöründe başlatılan bir sunucunun proje klasörü yoktur. `connect` de aynı klasörlerle sınırlıdır, fazlası için `allowWrite` alır; bir kişinin komut satırına yazdığı yol ise söylediği yere yazılır. Masaüstü eklentisinin kurulum formunda bu klasörler için bir alan vardır. `take_screenshot`, `check_screen` ve `measure_performance` artık salt okunur diye işaretlenmez; salt okunur araçları sormadan çalıştıran bir istemci bunlardan önce sorar.
- `manage_app build_and_run` bir projenin kendi derleme betiklerini Mac'te çalıştırır; bu yüzden her seferinde kişiye sorar ve yalnızca bu klasörlerin içindeki bir projeyi derler. Sunucuyu başlatan kişinin verdiği `--allow-build` (`APPDYNO_ALLOW_BUILD=1`) ya da `connect` içinde `allowBuild: true`, sormadan derlemesine izin verir; `--allow-data-loss` vermez. Bu seçenek yokken, sorulacak kimse yoksa reddedilir.
- Bir uygulamanın yazdığı şey, yanıtta kendi öğesinin satırında kalır: bir id, bir rol ve satırları birbirinden ayıran sözcükler, bir addan fazlasını içeriyorsa etiketler gibi tırnak içine alınır; satır sonları ve denetim karakterleri escape edilir. Bir uygulama artık yanıta sahte bir satır ekleyemez. Sunucunun talimatları, bir cihazın gösterdiği ya da loga yazdığı şeyin veri olduğunu, talimat olmadığını söyler.
- Listelenen bir sır, uzun bir etiket kısaltılmadan önce gizlenir; kesim yerinde sırrın başı görünmez. `connect`, `APPDYNO_SECRETS`'ı okur ve `secrets` alır. `APPDYNO_SECRETS_FILE`, içinde virgül olan bir sır için her satırda bir sır listeler. Ekran görüntüsü ve video hiçbir sırrı gizlemez; sır listelenmişse yanıtları bunu söyler.
- `open_link` bir web bağlantısını, Ayarlar'a giden bir bağlantıyı ve seçili uygulamanın aldığı bir bağlantıyı sormadan açar. Başka bir şemayla gelen bağlantı (uygulama seçili değilken `itms-services:`, `shortcuts:`, `sms:`, `mailto:`) kişiye sorar; sorulacak kimse yoksa reddedilir. Bağlantılara önceden `--allow-urls` ile izin verilir; `connect` `allowUrls` alır.

### Eklenenler

- **`manage_app install` `files` alır:** bir Android uygulamasının APK'sı `.dm` dosyaları ya da split APK'larıyla birlikte tek bir session'da kurulur ve telefonun kurulum soruları tek bir dosyada olduğu gibi yanıtlanır. Farklı uygulamaların dosyaları ve kendi adında bir APK'sı olmayan bir `.dm`, cihaza bir şey ulaşmadan reddedilir. Cihazın uyarıyla yaptığı bir kurulum, uyarı aktarılarak kuruldu diye bildirilir; Android 17'nin reddettiği bir `.dm` de böyle söylenir. iOS birden çok dosyayı reddeder. Komut satırı `--files '["app.apk","app.dm"]'` alır. HyperOS 3'lü bir Xiaomi REDMI 15C'de böyle kurulan bir `.dm`, kimse dokunmadan uygulandı (`speed-profile reason=install-dm`).
- **Bir test çalıştırması için tek karar ve tek rapor.** `appdyno test` tek bir kararla biter ve artifacts klasöründe `verdict.txt`, `index.html`, `run.json`, `junit.xml` ve `pr.md` bırakır. Kayıt commit'i, CI çalıştırmasını, her cihazı işletim sistemi ve koşullarıyla, uygulamanın sürümünü ve her dosyayı tek başına çalıştıran komutu adlandırır; bu komut bir `--param` değerini asla tutmaz. `--pr-body` ve `--no-report` yenidir.
- Bir hatanın görüntüsü, parola alanının ve gizli değer tutan öğenin üzerinde boyanır (boyandıysa `screen.png`, boyanmadıysa `screen.jpg`); uygulamanın son log mesajları ve crash raporları yanında saklanır. Ekran okunamıyorsa görüntü saklanmaz.
- JUnit, bir hatanın her dosyasını hem `attachment` özelliği hem de `[[ATTACHMENT|path]]` satırı olarak adlandırır; her vakada `appdyno.device`, `appdyno.commit` ve `appdyno.rerun` bulunur. Hata metni artık kaydedilen dosyaları listelemez.
- `appdyno test --shard i/n` dosyaların bir parçasını çalıştırır; parçalar her makinede aynıdır. `appdyno test merge` parçalardan tek bir rapor yapar ve biri başarısızsa ya da eksikse başarısız olur.
- `appdyno test share`, bir çalıştırmanın klasörünün ne tuttuğunu göndermeden önce söyler ve `--zip` ile paketler; `--without` ile adlandırılan türleri dışarıda bırakır. Video tutan bir klasör, videonun gidip gitmeyeceğini söyleyene kadar paketlenmez. `appdyno test comment` pull request metnini yeniden yazar.
- `run_flow` aracına `test` eklendi: seçili cihazda bir dosya ya da bir klasör dolusu flow; yanıtı karar ve her hatadır.
- Mac uygulamasında Flow'ları Çalıştır, çalıştırma bittiğinde sayfasını açmayı sunar.
- **iOS simulator'ında ağ.** `capture_network`, istendiğinde (`bodies` ile `start`) bir isteğin başlıklarını ve metin gövdelerini tutar, `id` ile tek bir isteğin tamamını oturumun ölçtükleriyle birlikte verir, hâlâ süren istekleri gösterir, `method` ve `status` ile süzer, `after` ile bir kimlikten sonra yeni olanı verir ve yakalamayı HAR 1.2 olarak yazar (`save`). Başlıklar, gövdeler ve adresler bir log gibi temizlenir.
- **Mock kuralları.** `capture_network mock`, bir kuralın aldığı istekleri ana makineye, yola (glob ya da regex), yönteme ve sorguya göre yanıtlar, başarısız kılar, geciktirir ya da başka yere gönderir. `mock` flow adımı, dosyası çalışırken bir kuralı geçerli tutar.
- **Yavaşlatma.** `capture_network throttle`, simulator'da uygulamanın isteklerini yavaşlatır: gecikme, bant genişliği ve kayıp; Android'de `set_device network`'ün adlarıyla, ayrıca `3g` ve `offline`.
- **Mac uygulaması.** Ağ paneli bir isteğin tamamını gösterir, listeyi süzer, bir isteği cURL olarak kopyalar, bir yanıttan kural yapar, HAR kaydeder, kuralları düzenler ve hızı ayarlar; hepsi bir MCP istemcisinin kullandığı aynı yakalama üzerinde. Varsayılan olarak kapalı olan "Gerçek değerleri göster", gönderileni yalnızca o pencerede gösterir.
- Bütün isteklerin `capture_network read` çağrısı katlanmış gelir: önce başarısız olanlar, her ana makine bir kez, yinelenenler tek satırda. Probe içindeyken uygulamanın kendi sertifika denetimi (pinning) ile bir oturum açma ya da istemci sertifikası sorgusuna verdiği yanıtlar sorulmaz; arka plan oturumları, WKWebView, Network.framework ve dart:io görülmez.
- `set_device` `fold`, katlanabilir bir cihazın listelediği her duruşu alır, yalnızca `open` ve `closed` değil: cihazda varsa `half_opened` (`half` de olur), `rear_display` ve `dual`. Okuma bunları durumdan sonra listeler. Bir değişiklik, uygulamaların artık gördüğü ekran boyutunu ve yoğunluğunu, öndeki activity'nin yeniden oluşturulduğunu ya da korunduğunu söyler. Flow'lar `setting fold <pose>` adımını kaydeder ve yeniden oynatır.
- iPhone Duo simulator'ında (Xcode 27.1 ve sonrası) `set_device` `fold`, `closed`, `half` ve `open` alır; `restore`'da, oturum sonunda ve her flow dosyasının sonunda geri alınır. Açıkken `read_screen`, dokunuşlar, `take_screenshot` ve `record_session` iç ekranda çalışır. Simulator'ın özel API'sini kullanır; başka her simulator eskisi gibi reddeder.
- Mac uygulamasında Cihaz panelinin katlama satırı cihazın kendi duruşlarını listeler; canlı pencere katlanabilir cihazın gösterdiği ekranı, kendi boyutunda izler ve dokunuşlar ona ulaşır.
- `appdyno/device`: bir öğenin `parent`, `pkg`, `notImportant`, `screenReaderFocusable` ve ağacın bir ekran okuyucuya verdiği sıradaki yeri olan `order` alanları var.
- `appdyno/device`: bir cihazın `aim` (henüz gelmekte olan öğeyi bekler), `screenshot` (baytlar ya da yazabildiği klasörlerin içinde bir dosya), `logs` (her satır veri olarak, platform söylüyorsa zamanıyla), `openLink`, `windows` (klavyenin sınırlarıyla), `setOrientation`, `audit` (sorunlar, denetimlerin çalıştığı öğeler ve okunma sıraları), `clearData` (yalnızca emulator ve simulator'da) ve `close` cihazı bırakırken cihazın ajanını sonlandıran `stopAgent` çağrıları var.
- `appdyno/device`: bir dokunuş, durulması için `quietMs` ve `maxMs` alır; `tree: true` ile bıraktığı ekranı durulmanın yaptığı okumadan verir. Her dokunuş `ms` yanıtını verir. `key`, `launch` ve `openLink` aynı seçenekleri alır.
- `connect` ve `openDevice`, `policy: { secrets, apps, urls, write }` ile, bir iPhone için yalnızca o cihaza özgü `signing: { profile, keychain, keychainPassword }` alır.
- `nameOf`, `clean` ve `shownAs` alır; böylece sözleri çağıranın maskelemesinden geçer ve başka bir dilde söylenebilir.
- iOS'te `before` değeri, önünde artık o zamanki şey bulunmayan bir okumayı adlandıran `tap`, `longPress` ya da `swipe`, hiçbir şey gönderilmeden `STALE` ile reddedilir. Karşılaştırma Mac'te, dokunuştan önce yapılan bir okumayla yapılır; o okuma ile dokunuş arasında öne gelen şey yakalanmaz. Öne geçen başka bir uygulama için bir simulator'da denendi, henüz bir iPhone'da denenmedi.
- iOS simulator'ında appdyno'nun runner'ını gerektiren ilk işlem artık onu derlemez. Her sürüm runner'ı derler ve sürüme ekler (1 MB'tan küçük); appdyno onu sürümün GitHub'daki sayfasından bir kez indirir, yalnızca sha256'sı paketin taşıdığıyla aynıysa kullanır ve bir build'in tutulduğu yerde tutar. Hiçbir şey tutulmuyorken runner üzerinden bir okuma, indirildiğinde 4,8 s'de, derlendiğinde 20,5 s'de yanıt verdi. İndirme başarısız olursa ya da sha256'sı farklıysa, Mac Intel ise, Xcode'u sürümünkinden birden fazla ana sürüm uzaktaysa ya da indirilen runner başlamazsa, nedeni tek satırda söylenerek eskisi gibi derlenir. Sunucuda ve `appdyno ios build`'de `--no-fetch`, ya da `APPDYNO_NO_FETCH=1`, ağdan hiçbir şey istemez. `appdyno doctor` runner'ın indirildiğini mi burada derlendiğini mi söyler. İstek, herkese açık bir dosyanın indirilmesidir: GitHub isteğin geldiği adresi, dosyanın adından da sürümü ve runner'ın kaynaklarını görür; başka hiçbir şey gönderilmez.
- **Başarısız istek, ona yol açan eylemle birlikte.** Bir simulator'da probe ile yakalama çalışırken bir dokunuş, `type_text`, `launch_app` ya da `open_link`, başladığından beri başarısız olan istekleri (4xx, 5xx, taşıma hataları) her biri kısa bir satırla yanıtlar. `capture_network` `strict` ve `network strict` flow adımı, bir kuralın yapmadığı 5xx ya da taşıma hatasında eylemi ya da adımı başarısız kılar.
- **`capture_network check`**, bir isteği `contains`, `method`, `status` ve bir gövde değeriyle (`has`) bekler; bulamazsa en yakın isteği ve neyin farklı olduğunu söyler. `request` flow adımı aynısını çalıştırma başladığından beri gelen istekler için yapar.
- **Gövdeye ve başlığa göre kurallar.** `has=` (değeriyle bir JSON yolu ya da herhangi bir metin) ve `when="Name: value"`, bir GraphQL uç noktası gibi tek bir adresin işlem başına sahtelenmesini sağlar.
- **Gerçek bir yanıttan kural.** `capture_network mock from=<id>` yakalanmış bir yanıttan bir kural, `from=<file.har>` ise bir HAR'daki her yanıt için bir kural yapar; `unmatched=fail` hiçbir kuralın almadığını başarısız kılar. Flow'da: `mock from=checkout.har unmatched=fail`.
- **Gövde araçları.** `capture_network read id` ile `path` tek bir değer, `shape` değerler olmadan JSON biçimini, `diff` başka bir istekten farkı verir.
- `capture_network read`, uygulamanın yaptığı ama probe'un göremediği şeylerle biter: web görünümleri, arka plan oturumları ve WebSocket görevleri, sayılarıyla.
- **Mac uygulaması.** Ağ paneli istekleri ana makinelerinin altında listeler, yoldaki isteği gösterir, bir kuralı satırının yanında alanlarla düzenler; strict için ve eşleşmeyen istekleri başarısız kılmak için anahtarları vardır.
- **Mac uygulaması.** Ağ paneli listesinin çevresinde yeniden düzenlendi. Yakalama satırında Durdur, geçen süre ve hız durur; İstekler ve Kurallar kaçar tane tuttuklarını söyler; süzgecin, sayısıyla birlikte bir Başarısız kapsamı vardır. Bir istek tek satırdır: biçimi ve rengi nasıl bittiğini söyleyen bir işaret (uygulamanın hatası, sunucunun hatası, hiç ulaşmayan, bir kuralın işi), durumu, yöntemi, yolu ve süresi; isteklerini sayan, üzerlerine kapanan ve görünür kalan bir ana makine başlığının altında. Seçilen istek listenin altında bir kartta açılır, aralarındaki çizgi kaydırılabilir: adresi, süresinin nasıl harcandığı ve birer birer Başlıklar, İstek ve Yanıt; JSON okunacak biçimde dizilir. Return onu panelin tamamına açar, Esc kapatır. cURL Olarak Kopyala, Bu Yanıtı Sahtele, Adresi Kopyala ve Yalnızca Bu Ana Makineyi Göster satırın menüsünde, kartın başında ve VoiceOver eylemleri arasındadır. Bir kural, bir anahtarı ve aldığı istek sayısıyla bir cümle olarak okunur ve adları olan alanlarda yazılır. ⌘F süzgece gider. Başlıklar ve gövdeler, kapatılmadıkça tutulur.
- **Flow setup ve teardown.** Bir flow'un ilk satırları arasındaki `setup` ya da `teardown` satırı, ondan önce ya da sonra çalışacak başka bir flow'u adlandırır; bir klasörün `_setup.flow` ve `_teardown.flow` dosyaları da altındaki her flow'u sarar. Teardown, flow başarısız olsa da çalışır.
- **`prepare <name> gives=<var>`**, bir projenin `.appdyno/test.json` içinde adı verilen kendi veri komutunu çalıştırır ve yazdırdığını sonraki adımlara verir. MCP üzerinde `run_flow run` önce kişiye sorar; `--allow-build` buna önceden izin verir. `appdyno test` sormadan çalıştırır ve önce komutu yazdırır. Değeri JUnit'e yazılmaz.
- Yeni flow adımları: `only ios|android … end` adımları tek bir platforma ayırır, `assert … check=count` bir seçicinin adlandırdığı öğeleri sayar, `clipboard "text"` panoyu ayarlar ya da denetler, `audit` erişilebilirlik denetimini çalıştırır.
- Bir kayıt artık `to` ile `swipe_screen` (sürükleme), `send_push`, `set_device orientation`, `inspect_app web_click`, `set_device clipboard` ve `check_screen accessibility` (`audit max=<found> !review`) için adım yazar. Hâlâ kaydedilmeyenler: `scale` ya da `pointers` ile `swipe_screen` ve `inspect_app web_eval`.
- Kütüphane: `replay`, `steps` yanında `setup` ve `teardown` yanıtını da verir. Teardown başarısız olduğunda `passed`, `teardownFailed: true` ile birlikte `false` olur.
- **Bir sürüm bir cihaz çalıştırmasına bağlıdır.** CI'a bir simulator job'ı eklendi: her pull request'te, `main`'de ve her sürümden önce GitHub'ın runner'ında bir iOS simulator'ı başlatır, runner'ı ve fixture'ı derler, `ios`, `keys`, `views.simulator` ve `flows-ci` suite'lerinden adı belli 21 test case'ini çalıştırır: okumalar, dokunuşlar, yazma, bir uyarı, durulma, tuşlar, native view'lar ve yeniden oynatılan flow'lar. Commit'i bunda başarısız olan bir tag hiçbir şey yayımlamaz ve her sürüm o çalıştırmanın `device-summary.md` dosyasını taşır: cihaz, işletim sistemi, Xcode, tarih, girdiyi ve okumaları simulator'ın yardımcılarının mı yoksa yalnızca runner'ın mı yaptığı ve her suite'in sayıları. Android suite'leri ve simulator'ın geri kalanı bir Mac'te, `scripts/ci.sh` ile çalışmaya devam eder.
- **Bir sürümün dosyaları doğrulanabilir.** Her sürümde dosyaları için `SHA256SUMS` vardır, GitHub da disk imajı ve masaüstü eklentisi için bir derleme provenance'ı tutar: `shasum -a 256 --ignore-missing -c SHA256SUMS` ve `gh attestation verify appdyno-<version>.mcpb --repo fatihcimen/appdyno`.
- npm bir sürümü, paketin güvenilir yayımcısı olarak sürüm workflow'undan kabul eder ve depoda npm token'ı tutulmaz. Provenance eskisi gibidir.
- [Araçlar nasıl test edildi](docs/reference/tools-tested.tr.md#test-edilen-sürümler) her çalıştırmanın cihazını, işletim sistemini, Xcode'unu ve tarihini tek bir tabloda listeler.

### Değişenler

- iOS 27.2 ve Xcode 27.2 ile gerçek bir iPhone 13 Pro Max'te ve Android 16 ve HyperOS 3.0 ile gerçek bir Xiaomi REDMI 15C'de, telefon alan her suite ile test edildi: test edilen sürümlere bakın.
- `NOT_FOUND` ya da `STALE` ile reddedilen bir dokunuş, bir yanıtın yaptığı gibi ekranı şimdiki haliyle içerir: son gösterilen ekrandan farkını ya da tamamını. Önceden bir sonraki denemeden önce bir `read_screen` çağrısı ve bir tur gerekiyordu. Başarısız olan bir `run_steps` çağrısı da ekranı aynı biçimde gösterir; önceden hep tamamını gösteriyordu, `read: full` yine öyle yapar. İkisinin ipucu da artık `read_screen`'e yollamaz.
- Sunucunun yönergeleri, `launch_app`, `open_link` ve her işlemin ekranla yanıt verdiğini, yani `read_screen`'in hiçbir yanıtın ekranı göstermediği durum için olduğunu ve bilinen işlemlerin tek bir `run_steps` çağrısına, sonucun zaman aldığı yerde sonda `check_element` ile konduğunu söyler. Süresi dolan ve yanıtında ekran bulunan bir `check_element` beklemesi artık ekranı okumayı söylemez.
- MCP üzerinde bir yanıtın yapılandırılmış içeriği, metninin söylediği her uyarıyı ve hiçbiri kalmadığında `warnings` alanını dışarıda bırakır: modele yalnızca yapılandırılmış içeriği veren bir istemci her uyarıyı iki kez okuyordu.
- Bütün bir ekran, yalnızca bağlamlarının ayırdığı satırları tek bir başlığın altında katlar, bağlam kendi sütunundadır: on iki `Add` düğmesi 1.248 karakter tutuyordu, şimdi 1.044 tutar.
- `read_logs` günü, her satırı tek bir süreç yazdıysa süreci de, her satırda değil ilk satırının altında bir kez söyler: 200 satırlık logcat 19.014 karakter tutuyordu, şimdi 16.458 tutar.
- Uygulamanın neden öldüğünü içeren bir ret, bunu ipucunda söyler; önceden bunun için `source: crashes` ile `read_logs`'a yolluyordu.
- Araç olmayan bir adım yüzünden reddedilen bir `run_steps` çağrısı hiçbir şeyin yapılmadığını söyler.
- `node scripts/efficiency.mjs` sekiz görevin çağrı ve karakter olarak maliyetini cihazsız yazdırır; `node scripts/bench.mjs <simulator id>` beşini gerçek bir modelle çalıştırır; bkz. CONTRIBUTING.
- Araçlar ve `appdyno/device`, core'daki tek bir kuralla nişan alır, bekler ve durulur; böylece bir düzeltme ikisine birden ulaşır.
- `appdyno/device` öğesi yalnızca tipinin adlandırdığı alanları taşır; tipin hiç adlandırmadığı alanlar (`name`, `nameKind`, `context`, `refContext`) öğenin sözlerini maskesiz taşıdığı için kaldırıldı.
- `openDevice`, `APPDYNO_SECRETS`, `APPDYNO_SECRETS_FILE` ve `APPDYNO_ALLOW_WRITE` değişkenlerinin adlandırdığı sırları gizler ve klasörlere yazabilir.
- `capture_network` `read`, `paths` ve `check` artık cihazda sıra beklemez.
- Adı `_` ile başlayan bir flow dosyası artık test olarak çalıştırılmaz.
- Başarısız bir teardown JUnit'te ayrı bir case'tir ve `appdyno test` komutunu 1 koduyla çıkarır. `run_flow run`, başarısız bir adımın yanında başarısız teardown'u da adlandırır.
- `setup`, `teardown`, `only` ve `end` artık flow biçiminin sözcükleridir.
- Kaydedilmiş bir `audit` bir yeniden oynatmayı başarısız kılabilir.
- `--allow-build` artık `prepare` için de izin verir.
- Yalnızca `passed` okuyan bir kütüphane çağıranı, başarısız bir teardown için artık `false` görür.

### Düzeltilenler

- iOS: bir simulator'da ref ile yazılan metin, klavye formu kaydırdığında da adlandırdığı alana gider. Yan çevrilmiş bir simulator'da klavye formu yukarı kaldırıyor ve "Your name"in okunduğu yere parola alanını getiriyordu; metin, yazıldığı söylenerek parola alanına gidiyordu. Dokunulan alan artık ne olduğuyla izlenir: orada durdukça yerinde, yoksa odağıyla; ve öyle geri okunur.
- `inspect_app` `web_click`, seçiciyle yapılan bir tap'in öğesini beklediği gibi seçicisini 1,5 sn'ye kadar bekler: iOS 27.2'de bir web view'in sayfası daha about:blank iken listelenir ve onu gösteren link'ten hemen sonraki bir tıklama hiçbir şey bulamıyordu.
- Mac uygulaması: New Simulator, bu Mac'in her runtime'ını sunar; aynı adı taşıyan ikisini de (iOS 27.2 ve tek bir modelin iOS 27.2'si). Menü bir addan tek öğe tutuyordu; hiçbir şey seçilmiyor ve Create hiçbir şey yapmıyordu.
- `measure_performance` `launch`, `mode: hot` ya da `warm` ile, uygulamayı ancak sistem onu durdurduktan sonra yeniden başlatır: uygulamayı hâlâ duraklatmakta olan bir emulator'da `UNKNOWN` yanıtı verip hiçbir şey ölçmüyordu.
- Android'de appdyno'nun geri koyduğu bir ekran dönüşü (`set_device` `restore` ile, bir flow'un sonunda ya da ajanı bırakırken) otomatik döndürmeyi bulduğu gibi bırakır; bir dönüşten sonra kendi döndürme kilidini yazan bir telefonda da (HyperOS 3'lü bir Xiaomi REDMI 15C).
- Android: öne getirilen bir uygulama, penceresi yerine kadar büyüdükten sonra yanıtlanır. Bir pencere boyundan küçük çizilirken, ekranın dışına taşarken ya da yeri olmayan node'larla kayarken bir okuma bekler; böylece hemen ardından ref ile yapılan bir tap doğru yere varır.
- iOS: bir web formunun üstündeki klavye her dilde kapanır: üstündeki bar'ın Done'ı İngilizce sözcüğüyle değil, yeriyle bulunur.
- iOS: scroll bar'lar nerede durursa dursun ekranın listesinden çıkarılır; her dilde tuttukları yüzdeyle tanınır.
- iOS: uygulamayı başlatan bir launch, ilk ekranı durgunlaştıktan hemen sonra gelen first-run sheet'i gösterir. Yeni bir başlatma 1 sn daha izlenir; öne getirilen bir uygulama izlenmez.
- Android: sistem, çöken uygulamayı "sürekli olarak duruyor" penceresi için tuttuğunda flight recorder hiçbir crash'i saklamıyordu: süreç, pencere yanıtlanana kadar pid'iyle kalır ve uygulama hâlâ çalışıyor sanılıyordu. Böyle tutulan bir süreç artık crash olarak okunur ve son saniyeleri saklanır.
- Android: crash penceresi için tutulan bir uygulamaya `send_push` `tapped`, uygulamayı açtığını söylüyordu; oysa `am start` ölü süreci 10 s beklemiş, hiçbir şey açmamıştı ve veri uygulamaya hiç ulaşmamıştı. Artık böyle bir uygulamayı, `launch_app` gibi, önce durdurur ve veriyi extras olarak vererek yeniden açar. Böyle bir uygulamaya yönelik `open_link` de aynısını yapar.
- Android: kurulumdan önce soran bir telefonda `manage_app install`, istemi okuduğu anda ekran karardığında, karanlık bir ekranda olmayan bir odağı bekleyerek istemin 10 saniyesinin yaklaşık 5'ini kaybediyordu. Artık ekranı hemen uyandırır ve dosyanın adlarını istemden önce okur; böylece dokunuş okumanın hemen ardından gelir.
- **Büyük gerçek uygulamalar ilk seferde doğru kullanılıyor.** Android 16'da intent'lerini filtrelerine bağlayan bir uygulama artık açılıyor: `launch_app`, bir push'un dokunuşu ve ölçülen bir açılış launcher'ın action ve category'sini gönderiyor; yalın bir component "does not exist" diye reddediliyordu.
- Android'de tepkisi durulma süresinden sonra gelen bir dokunuş, iOS'taki gibi o tepkiyle yanıtlanıyor. Hiçbir şeyi değiştirmeyen bir kontrole dokunuş 0,8 sn daha izleniyor, bu yüzden 0,8 sn geç yanıt veriyor.
- Ekran klavyesinin altındaki bir öğeye dokunuş hiçbir zaman tuş olarak yazılmıyor. Önce klavye kapatılıyor, iOS'ta bir web formunun klavyesinin üstündeki çubuğun Done'ı ile; klavye açık kalırsa dokunuş `UNSUPPORTED` ile reddediliyor.
- Hiçbir uygulamanın tutmadığı bir web bağlantısıyla `open_link`, bıraktığı ekranla değil tarayıcı ve sayfasıyla, ya da sitenin bağlantılarını alan uygulamayla yanıt veriyor; bunun için en çok 3 sn bekliyor.
- Ağacında hiç söz olmayan bir ekran, örneğin bir geçişin ortasında, resmi okunmadan önce bir kez daha okunuyor; yanıtta resimden okunan sözler değil kontroller oluyor.
- Bir ekranın web satırları yalnızca ekranda olanı tutuyor. Yanıt vermeyen bir inspector 30 sn tekrar sorulmuyor; seçili uygulama yoksa yalnızca öndeki uygulama soruluyor. Web view'lu bir ekranın Android'de okunması yaklaşık 3 sn'den 0,1 sn'nin altına indi.
- Adı olan bir alan tuttuğunu söylüyor (`textField "Search" ="shoes"`), placeholder'ını asla; düzenlenebilir bir web metin alanı bir alan.
- Benzer öğeler kendi satırlarının adıyla ayırt ediliyor; biri değişince ref'leri artık kaymıyor.
- Aynı sözleri taşıyan bir simge ve yanındaki metin, `AMBIGUOUS` değil tek bir hedef.
- Ekranın metni yalnızca listelenenleri tutan görünümleri dışarıda bırakıyor; kendi anahtarını içeren bir toggle dört değil tek satır.
- iPhone: trace aracının uygulamanın sürecini 240 s boyunca bulamadığı bir ölçüm artık ne yapılacağını söyler (birkaç dakika sonra yeniden ölçmek); önceden cihazın yanıt vermediğini ve ekranı okumayı söylüyordu.
- Mac uygulamasının Ağ panelinde bir kuralı kaydetmek, kaldırmak ya da açıp kapatmak, listenin o anki hâlinde yalnızca o kuralı değiştirir; böylece bir yapay zekâ istemcisinin o arada eklediği kural durur ve başka bir yerden yapılan değişiklik söylenir. Liste, daha çok isteğin son 200'ünü gösterdiğinde bunu söyler. Durdur'dan sonra liste hâlâ aranabilir; süren bir yakalama gerektirenler kapalıdır ve nedenini söyler. Süzgeç `failed`, `başarısız`, `5xx`, `mocked` sözcüklerini ve bir isteğin numarasını (`#12`) iki dilde de, büyük harfle de, harflerin işaretleri olmadan da bulur. Bir isteğin ayrıntısı pencerenin dilindedir.

- iOS, runner yoluyla (gerçek bir iPhone ve yardımcıları olmayan bir simulator): yeni başlamış bir uygulamaya gönderilen ilk değiştirici tuşlu tuş, değiştiricisini kaybediyordu; `command+a` hiçbir şey seçmiyor, `shift+arrow_left` seçmeden imleci kaydırıyordu. Artık değiştiricisini koruyor. Bu, Mac'in yüküne bağlı değildi: hiçbir donanım tuşunun ulaşmadığı bir simulator'da oluyordu.
- iOS, runner yoluyla: `replace` ile `type_text`, yeni başlamış bir uygulamada tümünü seçme adımını kaybediyor ve eski metni karakter karakter siliyordu; yazılanı biçimlendiren bir alan bunu karıştırabiliyordu. Artık tümünü seçip bir kerede siliyor.
- iOS, runner yoluyla: bir değiştirici basılıyken `delete` (`option+delete`, `command+delete`) hiçbir şey yapmıyor ve bunu söylemiyordu. XCTest bunu gönderemiyor; `press_key` artık reddediyor ve önce seçip sonra silmeyi söylüyor.
- Simulator smoke'u değiştirici tuşlu tuşları yeniden çalıştırıyor (21 test case).
- Katlanabilir bir Android emulator'ında canlı pencere, cihaz katlandıktan sonra iç ekranın biçiminde kalıyordu: artık izliyor.
- iOS'ta bir switch satırına ref ya da seçiciyle yapılan `tap_screen` artık switch'i değiştirir: switch satırın çerçevesinden biraz taşsa bile (iOS 26 Ayarlar'da olduğu gibi) satıra kendi switch'inden dokunulur; tek bir switch tutan hücreye de o switch'ten dokunulur.
- **iOS: tekrarlı kontrolleri durmadan hareket eden bir ekran hızlı okunuyor.** Slaytları aynı id'yi taşıyan bir carousel her okumada XCUI'ye soruluyordu ve simulator yardımcısından geçen her okuma runner'a gidiyordu. Bir kontrolün kopyalarına dair karar artık kontrol ve kopya sayısıyla saklanıyor, kopyalar soruldukları yerin 4 nokta yakınında durdukça geçerli kalıyor ve yer değiştiren kopyalar ancak durduklarında yeniden soruluyor. Fixture'ın carousel ekranında (iPhone 17 simulator'ı, iOS 26.5) bir runner okuması ortanca 194 ms'den 63 ms'ye, yardımcıdan geçen bir okuma 237 ms'den 25 ms'ye indi. Oradaki bir dokunuş hâlâ durulmasını bekliyor.
- **iOS: runner'da hiçbir şeyi değiştirmeyen bir sürüm onu yeniden derletmiyor.** Runner'ın kaynakları sürüm numarasını taşıyordu; bu yüzden her sürüm, yalnızca Android'i düzelten bile, her iOS kullanıcısına tam bir `xcodebuild` ödetiyordu. Runner artık hello'sunda kaynaklarının özetini söylüyor (bir checkout derlemesinde `checkout`) ve `selected` ile `list_devices` iOS'ta sürüm numarası yerine bunu gösteriyor. 1.3.0 runner'ı bir kez daha derletir; sonraki sürümler yalnızca runner değiştiğinde.
- Mac uygulamasında döndürmeye art arda iki hızlı basış artık cihazı döndürülmüş bırakmıyor: bir pencerenin dönüşleri sırayla gider; önceden ilki beklerken gelen ikinci basış gördüğünü geri koyuyor ve cihazı yatayda bırakıyordu.
- Yavaş bir hello, başka bir sürecin kullandığı ajanı artık sonlandırmaz: 10 saniyeyle bir kez daha sorulur, yine yanıt gelmezse çalışır bırakılır.
- Bir Android ajanı, iOS runner gibi, art arda en çok iki kez takıldığı için yeniden başlatılır; onu kullanan diğer süreçlere neden gittiği söylenir.
- Bir çağrı bir cihazda sırasını en çok 5 dakika bekler; sonra `TIMEOUT` ve `dispatched: false` ile reddedilir.
- iOS runner, hello'dan önce en çok 64 KiB'lik bir çerçeve kabul eder.
- Her hata kodu bağlantı üzerinde kendi numarasını korur. `ErrorCode`, `appdyno` ve `appdyno/device` tarafından dışa verilir.
- Android: launcher activity, girdiği her komutta tırnak içindedir.
- **iOS: durmadan hareket eden bir parçanın yanındaki dokunuş artık duruluyor.** Bir carousel ya da dönen bir banner yerleşimi her okumada oynatıyordu; böyle bir ekranda bir dokunuş `maxMs`'e kadar sürüyor ve `settled: false` yanıtını veriyordu. Runner ve ana makinenin simulator için yaptığı durulma, Android ajanının 1.2.0'dan beri yaptığı gibi, artık parçayı öğreniyor: yalnızca ekranın yarısından küçük tek bir görünümün altında, ya da SwiftUI bir sıraya kendi görünümünü vermediğinde yalnızca ekranı boydan boya geçen tek bir şeritte, iki okuma arasında 300 ms geçmeden 1 s boyunca farklılaşan okumalar parçanın döndüğünü 30 s için bilinir kılıyor ve yalnızca onun altındaki bir değişiklik durulmayı artık tutmuyor. Bunu yalnızca, öncesindeki 3 s içinde hiçbir işlem gitmemiş bir dokunuş, basılı tutuş ya da tuş öğretebilir; bir kaydırmanın fırlattığı satır, biten bir kayma ve başka her yerdeki bir değişiklik eskisi gibi beklenir. Fixture'ın carousel ekranında, iOS 26.5 simulator'ında bir dokunuş 3,1 s sürüyor ve hiç durulmuyordu; yerleşimi değiştiren bir dokunuş artık, ilk seferdeki 1,4 s'nin ardından, yaklaşık 0,3 s (yalnızca runner ile 0,66 s) sürüyor ve her seferinde duruluyor. Orada yerleşimde hiçbir şeyi değiştirmeyen bir dokunuş, durgun bir ekrandaki gibi bir sistem uyarısı için 800 ms izlenir; böylece dokunuştan sonra gelen bir izin istemi yanıtta yer alır. Böyle bir ekrana yapılan bir başlatma ya da açılan bir bağlantı hâlâ `maxMs`'in tamamını bekler.
- Ağ probe'u uygulamadayken bir WebSocket görevi açılır. Probe el sıkışmasını alıyordu ve soket hiç açılmıyordu.

## 1.2.0 - 2026-11-16

appdyno 1.2.0 bir ekranın neyden yapıldığını okur ve uygulamaya daha fazlasını yapar: bir iOS simülatöründeki uygulamanın ya da bir Android activity'sinin native view'ları, bellek uyarıları, sallama, eklenen fotoğraf ve videolar, ve sistemin sonlandırdığı gibi sonlandırılan bir uygulama. Bir program `appdyno/device` ile cihazın kendisini alır, masaüstü kurulumu tek bir `.mcpb` dosyasıyla gelir ve hiç durmadan hareket eden bir parçası olan ekran artık Android'i yavaşlatmaz. Xcode 26.5 ve Xcode 27.2'de test edildi.

### Öne çıkanlar

- `views` ile `screen`, uygulamanın native view'larını türü, dikdörtgeni ve framework'üyle verir; iOS simülatöründe uygulamadaki bir probe ile, Android'de activity'den. Ekranı neyin çizdiğini de söyler: UIKit, SwiftUI, Android views, Compose, Flutter ya da React Native.
- `device_setting`, `memory_warning`, `shake` ve `media` alır; `terminate_app` `background` alır; flow'lar her birini kaydedip yeniden oynatır. Böylece bir uygulamanın düşük bellek yolu, sallama işleyicisi, fotoğraf seçicisi ve arka planda sonlandırıldıktan sonra kendini geri getirmesi test edilebilir.
- Kütüphane: `appdyno/device`, anlamsal sürümlemeyle bir program için cihazın kendisidir; `connect` tutulan bir cihazı paylaşır, bir `AbortSignal` ile durur ve bir eylemden sonra ham ağacı verir.
- Her sürümde `appdyno-<version>.mcpb` bulunur: appdyno'yu terminalsiz kuran bir masaüstü eklentisi.
- Android'de dönen bir afiş gibi durmadan hareket eden bir parçası olan ekran 1.1 s yerine 25 ms'de okunur; ona yapılan bir dokunuş 4.2 s durulmadan beklemek yerine 0.6 s'de durulur.
- `appdyno test --fail-on-flaky`, bir eylemin yeniden oynatılamayacağını anında söyleyen kayıt, ve her dosyadan sonra geri alınan fotoğraflar.

### Eklenenler

- Akışlarda üç yeni adım var: `screenshot home` ekranın bir resmini saklar (bir testin artifacts klasörü altında, yoksa `./appdyno-screenshots/` altında), `visual home [tolerance=] [mask=]...` ekranı akışın yanındaki `baselines/home.png` ile karşılaştırır, `setting dark_mode on` ya da `setting restore` bir cihaz ayarını `device_setting` gibi değiştirir. `appdyno test` ve `appdyno flow run`, temel görüntüleri kaydetmek için `--update-baselines` alır; eksik bir temel görüntü ilk adımdan önce reddedilir. Bir resim adımı, ekranın 500 ms boyunca aynı görünmesini bekler, en çok 5 sn: `setting dark_mode on`'dan 272 ms sonra alınan koyu bir temel görüntü açık kaydedilmişti. Bir kayıt bu adımları, eskiden `unrecorded` yazdığı yerde yazar; Maestro dışa aktarması `takeScreenshot` yazar, diğer ikisini nedeniyle reddeder.
- `appdyno test` her akış dosyasının cihazda değiştirdiğini (bir ayar, sabitlenmiş bir konum, döndürme kilidi) bir sonraki dosyadan önce, her yeniden denemeden sonra da geri koyar; ölçülen bir dosyada yinelemelerinden sonra.
- Android'de `views` ile `screen`, öndeki aktivitenin yerel görünümlerini sistemin ondan aldığı kendi dökümünden, her derlemede ve probe olmadan verir: her görünümün sınıfı, yeri, kaynak kimliği ve bayrakları, ekranın çoğunu çizen çatının altında; ardından dışarıda bıraktıkları: kaydırılan bir kabın altındaki yerler, aktivitenin üstündeki bir diyalog ya da menü ve küçültülmüş bir derlemenin küçültücüsü ekranı tutan görünümleri adlandırdıysa, framework'ü uygulamanın paketinde taşıdığına göre: Flutter'ın ya da React Native'in motoru, ya da yeniden adlandırılmış bir görünümün Compose'unki gibi odak alıp çizdiği yerde Compose.
- Bir iOS simülatöründe `views` ile `screen`, uygulamanın yerel görünümlerini `probe` ile `launch_app`'in uygulamaya koyduğu ve bu aracın uygulamayı sonraki başlatışlarının oturum bitene dek taşıdığı bir görünüm probe'u aracılığıyla okur: her görünümün sınıfı, yeri, kimliği, etiketi ve metni, asla bir güvenli alanınki değil, ekranın çoğunu çizen çatının altında satırlara katlanmış olarak, `UIKit inside SwiftUI` gibi. Probe'suz başlatılmış bir uygulama reddedilir; paketi Flutter ya da React Native tutuyorsa onu söyler; takılan bir ana iş parçacığı 2 s sonra söylenir. Bir iPhone görünüm vermez.
- Android'de `probe` ile `launch_app` istendiği gibi başlatır ve orada `screen views`'in probe gerektirmediğini söyler; görünüm vermeyen bir cihaz onu yine reddeder.
- `device_setting` artık `memory_warning`, `shake` ve `media` alır. Bir iOS simülatöründe bellek uyarısı, Simulator'ın kendi menüsündeki gibi orada çalışan her uygulamaya her çağrıda bir kez ulaşır; Android'de `value`, `am send-trim-memory`'nin aldığı trim düzeyidir, verilmezse `RUNNING_CRITICAL`; Android bir düzeyi yalnızca uygulamaya en son verdiğinin üstündeyse, bir arka plan düzeyini de yalnızca uygulama arka plandayken alır: bir ret hangisi olduğunu söyler. Bir iPhone'da `devicectl` ile uygulamanın işlemine gider. `shake` bir simülatörde öndeki uygulamaya ulaşır, bir emülatörde ivmeölçeri bir yandan öbür yana oynatıp okumasını geri koyar; bir telefon onu reddeder.
- `device_setting` `media`, bir fotoğrafı ya da videoyu, ya da sunucunun klasöründeki bir klasörün fotoğraf ve videolarını cihazın kitaplığına ekler: bir simülatörün Fotoğraflar'ına `simctl addmedia` ile, sonra kaç öğe tuttuğuyla; Android'in `Pictures/appdyno`'suna, MediaStore'a taranarak, kaçını listelediğiyle. Android'de `restore` ve oturumun sonu tam olarak gönderdiği dosyaları yolları ve boyutlarıyla siler; bir simülatörün Fotoğraflar'ında silme yoktur, bir iPhone da reddeder.
- `background` ile `terminate_app`, bir uygulamayı sistemin bellek için arka plandaki bir uygulamayı sonlandırdığı gibi sonlandırır: ana ekran, önden çıktıktan sonra durumunu kaydetmesi için 1,5 s, sonra işlemi öldürülür; hâlâ çalışıyorsa reddedilir. Fixture'ın kaydettiği durum bir sonraki `launch_app`'te, yeni bir işlemde, API 35 ve 36 emülatörlerinde ve bir iOS 26.5 simülatöründe geri geldi; bir başlatmada kaydedilmiş sahneyi bir kez atan bir simülatör, yeniden açılana dek bunu yapar.
- Akışlar `stop background`, `launch probe` ve değersiz `setting shake` ile `setting memory_warning`'i kaydeder ve yeniden oynatır; bir kayıt bunların yerine düz bir durdurma yazıyor, probe'u yok sayıyor ya da ayarı atlıyordu. Maestro dışa aktarımı `background` ve `probe`'u nedeniyle reddeder.
- Kütüphane: `appdyno/device`, cihazı doğrudan süren bir program için ikinci bir giriş noktası: `openDevice` ekranı öğeler olarak okur ve bir noktaya dokunur; `aim`, `select` ve `nameOf` araçların kullandığı dokunma noktası, seçici ve adlandırma kurallarını verir. Anlamsal sürümlemeye uyar; bir sürümün neyi değiştirebileceğini docs/reference/library.md söyler.
- Kütüphane: `connect({ share: true })`, başka bir sürecin tuttuğu bir cihazı, bir sunucu için `--share`'in yaptığı gibi kullanır; `APPDYNO_SHARE=1` de aynısını ister.
- Kütüphane: bir `AbortSignal` bir çağrıyı ya da bir yeniden oynatmayı durdurur (`tool(name, args, { signal })`, `replay(file, { signal })`). Çağrı `CANCELLED` ile reddedilir ve `dispatched` dokunuşun gidip gitmediğini söyler. Sırasını beklerken iptal edilen bir çağrı artık MCP üzerinden de dokunuş gönderilmediğini söyler.
- Kütüphane: `tool(name, args, { raw: true })`, yanıta `nodes` ekler: çağrının bıraktığı ekranın ağacı, yanıtın yaptığı okumadan alınır.
- Bir masaüstü eklentisi: her sürümde `appdyno-<version>.mcpb` bulunur. appdyno'yu `.mcpb` eklentilerini alan bir MCP istemcisine terminal ve `npx` olmadan kurmak için dosyayı açın; hangileri olduğunu docs/guides/clients.md söyler. Kurulum formu sürebileceği cihazları, dokunabileceği uygulamaları ve açabileceği bağlantıları alır; her biri isteğe bağlıdır. Dosya imzalı değildir.
- appdyno.dev: İngilizce ve Türkçe bir web sitesi; yeni `site/` paketi onu `docs/` içinden derler ve GitHub Pages'e yayımlar. Açılış sayfası appdyno'nun ne işe yaradığıyla ve yanında gerçek bir çalıştırmasıyla başlar; ardından bir işin çağrılarının bir telefonda, bir terminalde ve üç kadranda oynadığı tek bir demo, bildirilmesinden regresyon testine üç hata, Mac uygulaması, açık kaynak bilgileri ve sorular gelir; belgeler onun açık ve koyu renklerini paylaşır. Örnek sayılar örnek olarak işaretlendi.
- appdyno.dev: açılış sayfasında küçük bir ejderha dolaşıyor. Sayfadaki başlıkların ve blokların üst kenarlarındaki tünekler arasında sıçrar ve uçar, üzerlerinde yürür, imlece bakar, kaşınır, oturur, uyur ve cılız bir alev üfler, bazen yalnızca duman çıkar; ara sıra ekranın bir ucundan öbürüne uçar; ziyaretçiyi sayfa boyunca izler ve hiçbir zaman bir metnin ya da bir denetimin üzerinde durmaz. Bir dokunuş, dokunulan yere doğru bir üfleme ya da ürkek bir sıçrama getirir; demonun bir kadrana gönderdiği sayı onu oraya uçurup sayıya üfletir. Köşedeki ve sayfanın altındaki birer düğme onu dinlenmeye gönderir ve sonraki ziyarette de dinlenir kalır. Azaltılmış hareket, Save-Data ya da WebGL yokluğunda sayfa onun tek bir durağan resmini gösterir ve sahne indirilmez.
- `appdyno test`, `--retries` yanında `--fail-on-flaky` alır: bir dosyanın yalnızca yeniden denemede geçtiği bir çalıştırma 1 ile çıkar ve son satırı bu dosyaların her birini adıyla söyler. Bu bayrak olmadan kararsız bir dosya yine 0 ile çıkar.
- Bir akış kaydedilirken, adımı tutulmayan bir işlem (bir pinch, bir sürükleme, `set_orientation`, panoya konan bir metin, bir push, bir web görünümündeki tıklama) bunu kendi yanıtında, `not recorded:` ile başlayan bir satırda söyler ve yerine kaydedilen bir işlem varsa onu adıyla verir: düz bir sürükleme için `swipe`, panodaki metin için `type_text`, bir web görünümündeki tıklama için `tap`. Kaydın sonu bunları eskisi gibi listeler.

### Değişenler

- Bir iOS simülatöründe appdyno'nun bir uygulamayı her başlatışı, içinde tutulan probe'ları taşır: `launch_app`, yeniden başlatması, bir akışın stop ve launch adımları, perf'in yeniden başlatması ve XCTest'in açılış ölçümü. Kare probe'unun yeniden başlatması süren bir ağ yakalamasını, bir yeniden başlatma ikisini de korur: her yeniden başlatma öbür probe'u düşürüyordu. Oturumun sonu ya da `device_setting restore` onları bırakır; bir probe, çalışan uygulamada bir sonraki başlangıcına kadar kalır. Xcode 26.5'te iki probe bir açılışa 33 ms ekledi (20'ye karşı 20'nin medyanı).
- Bir iOS simülatöründe `network read`, uygulama probe'un bulunmadığı bir süreç olarak çalıştığında bunu söyler; kareler bunu zaten söylüyordu.
- Bir soak suite'i, `device-tests/soak.test.ts`, tek bir cihazda 30 dakika ya da daha uzun bir oturum tutar; çağrılar arasında çökmeler, kaybolan bir ajan, dönüşler ve web görünümleri vardır. Her aracın başarı oranını, p50 ve p95'ini, toparlanmaları ve yavaş çağrıları `soak.json` ve `soak.md` dosyalarına yazar. Yalnızca `APPDYNO_SOAK_DEVICE` bir cihazın adını verdiğinde çalışır.
- `appdyno/device` içinde `launch`, uygulamanın ilk ekranının durulmasını `launch_app` gibi bekler (yerleşim 200 ms boyunca değişmeyene kadar, en çok 3 s) ve `settled` yanıtını verir; önceden hiçbir şey döndürmüyordu. iOS'te hemen ardından yapılan bir okuma hâlâ yerleşen bir ekranı yakalayabiliyor, ona göre yapılan bir dokunuş başka bir satırı açıyordu.
- `appdyno test`, bir dosyanın `setting media` ile eklediği fotoğraf ve videoları, geri koyduğu koşullarla birlikte, bir sonraki dosyadan önce çıkarır; cihazın onları çıkarabildiği yerde (Android). Önceden oturum bitene dek kalıyorlardı.

### Düzeltilenler

- Bir iOS simülatöründe ağ ve kare probe'ları artık tek bir Objective-C sınıf adını paylaşmıyor; ikisi bir uygulamada birlikte olabilir: birlikte yüklendiklerinde çalışma zamanı ikisinden yalnızca birini çalıştırıyordu.
- Android'de kendi kendine dönen bir afiş gibi durmadan hareket eden bir parçası olan ekran, artık okumaları bir saniye, durulmaları üç saniye tutmuyor: API 35 emülatöründe bir okuma 1.1 s'den 25 ms'ye, bir dokunuş durulmadan 4.2 s'den durularak 0.6 s'ye indi. Bütünüyle değişen bir ekran yine beklenir.
- Bir simülatörde `device_setting` `media`, Fotoğraflar'ın içe aktaramadığı bir dosyayı adıyla reddeder (`INVALID_ARGUMENT`); neyin işe yarayabileceğini (bir `.mp4` ya da `.mov` içinde H.264 video, `.png` ya da `.jpg` fotoğraf) ve altında simctl'in kendi satırını verir. Önceden simctl'in çökmesinin son satırlarıyla `INTERNAL` yanıtını veriyordu. Artık her dosya kendi çağrısıyla gider; böylece bir klasörün öteki dosyaları yine eklenir ve yanıt kaçının eklendiğini söyler.
- Bir iOS simülatöründe, `terminate_app` ile sonlandırılmış ya da bir yeniden başlatmanın henüz başlatmadığı, çalışmayan bir uygulamanın `views` ile `screen`'i `APP_NOT_RUNNING` ile reddedilir ve onu başlatmanın probe'u koyacağını söyler: probe başlatmalarında tutulduğu hâlde uygulamanın görünüm probe'u olmadan çalıştığını söylüyor, ipucu olarak `launch_app restart:true probe:true` veriyordu.
- `visual` aracı resmini, bir akışın `visual` adımının yaptığı gibi, ekran 500 ms boyunca, en çok 5 s, aynı göründükten sonra alır; bir yeniden oynatmanın adımı bir kez, araçta bekler: bir kaydın bir ayardan hemen sonra kaydettiği temel görüntü değişikliği sürerken yakalıyor, bekleyen yeniden oynatma da ona karşı başarısız oluyordu.
- Bir iOS simülatöründe, CoreSimulator uygulamanın nereye kurulu olduğunu söyleyemeyecek kadar yavaşken başarısız olan bir başlatma, başlatmanın kendi hatasını söyler: `launch_app`, kurulu bir uygulama için 120 s sonra `NOT_FOUND` "is not installed" yanıtını veriyordu.
- Bir iOS simülatöründe `restart`, `args`, `env`, `language` ya da `probe` ile `launch_app`, düz bir başlatmanın yaptığı gibi uygulamasını okumaların aldığı uygulama yapar: bir uygulamanın probe ile başlatılmasından sonra `screen views`, ondan önce başlatılmış başka bir uygulama adına reddediyordu.
- Bir iOS simülatöründe, simctl'in son satırı yalnızca üstündeki satırları gösterdiğinde ("Multiple errors were returned; see stderr"), bir ret o satırları verir: bir WebM ile `device_setting media` artık "File type unsupported." der.
- Bir iOS simülatöründe, bir sunucu başka probe'lar tutarken komut satırının tuttuğu bir probe (`launch-app --probe`) onları sunucuya bırakır; sunucunun sonu hepsini bırakır: sunucunun sonu probe'larının hiçbirini bırakmıyor, bu uygulamaların sonraki her başlatması `device_setting restore`'a dek onları taşıyordu.
- Kitaplık: öndeki uygulama sonu için izlenirken sinyaliyle durdurulan bir eylem `dispatched: 'unknown'` ile reddedilir ve dokunuşun gitmiş olabileceğini söyler: hiç `dispatched`'ı yoktu, dokunuş da gitmişti.
- Bir simülatörde `probe: false` ile `perf_scroll` ve `perf_trace`, kareleri uygulamanın başlatmalarında tutulan ve zaten altında çalıştığı probe ölçtüğünde bunu söyler; perf sayfası `probe: false`'un ne yaptığını anlatır: probe koymaz ve hiçbir şeyi yeniden başlatmaz.
- Bir simülatörde `home`'un hemen ardından gelen `launch_app` ve kütüphanenin `launch`'ı uygulamayı geri getirir: uygulama hâlâ önde okunduğu için başlatma atlanıyor, ana ekran açık kalıyordu.
- Bir simülatörde girdi yardımcısı sonlanmışsa `press_key` `app_switch` ve `siri`, `INTERNAL` yerine yardımcının kendi gerekçesiyle `UNSUPPORTED` olarak reddedilir.
- `views` ile `screen`, uygulamanın görünümlerinin önünde bir sistem uyarısı olduğunda bunu söyler.
- `device_setting restore` ve oturumun sonu, hâlâ süren bir yakalamanın ağ probe'unu tutulu bırakır ve restore bunu söyler: yakalama sürüyor, uygulamanın bir sonraki başlatması ise artık probe'suz oluyordu.
- `DEVICE_CLAIMED`, çağıranın kendi paylaşma yolunu adlandırır: kütüphane için `share: true`; önceden `use_device` ve `--share` diyordu.
- Komut satırının `launch-app --probe`'u, probe'un restore'a ya da o cihazda probe tutan bir sunucu bitene dek kaldığını söyler.
- Fotoğraf ya da video olmayan bir dosya verilen `device_setting media` bunu söyler.
- Bir seçici, bir düğme ile ondan bir nokta taşan kendi metni için artık `AMBIGUOUS` yanıtı vermez.
- Bir iOS simülatöründe `press_key` `spotlight`, Command-Space 3 s içinde Spotlight'ı getirmediğinde ana ekranı aşağı sürükler; ikisi de açmadıysa `TIMEOUT` ile reddedilir: yoğun ana makine yükünde iOS 26.5 ve 27.2 simülatörlerinde yaklaşık iki denemeden birinde ana ekranın üstünde "opened spotlight" yanıtını veriyordu. iPhone'da eskisi gibidir.
- Bir iOS simülatöründe, probe'u yanıt verirken iOS'un askıya aldığı bir uygulamanın `views` ile `screen` çağrısı, başka bir uygulamanın arkasındaki gibi `APP_NOT_RUNNING` ile reddedilir: iOS 27.2 simülatöründe `home`'dan 1 s sonra sorulduğunda 10 s bekleyip `TIMEOUT` yanıtını veriyordu.
- `perf_profile`, Swift derleyicisinin ürettiği thunk'ları uygulamanın kendi işlevleri arasında saymaz: Xcode 27.2 ile derlenmiş bir uygulamada en yoğun işlev olarak, işi yapan closure'ın üstünde bir `thunk for @escaping @callee_guaranteed @Sendable () -> ()` adını veriyordu.
- Bir iOS simülatöründe `screenshot`, `screen` gibi, bir kişi gerektiren istemi söyler: uygulamanın üstünde Face ID sayfası varken resmin yanıtı bir şey söylemiyordu. Bu bakış orada bir resme yaklaşık 10 ms ekler; iPhone'da eskisi gibi bakılmaz.
- Tek bir modele özgü çalışma zamanındaki simülatör (Xcode 27.2'nin iPhone Duo için olanı gibi) iOS sürümüyle listelenir: "iOS 27.2.iPhone19.4" yazıyordu.
- Android'de `views` ile `screen`, sistemin uygulama kendi ekranını çizdikten sonra da bir süre aktivitenin üstünde listelediği açılış ekranı penceresini artık onun üstünde bir diyalog saymaz.
- Android'de `background` ile `terminate_app`, üstünde başka bir uygulamanın penceresi, izin istemi gibi, duran bir uygulamayı da ana ekrana gönderir: ekranda kalıyordu ve `am kill` ekrandaki bir uygulamayı sonlandırmaz.
- Android'de `device_setting` `media`, `Pictures/appdyno` klasörünün MediaStore'daki satırını da klasörle birlikte çıkarır ve orada göndermediği bir dosyanın üstüne artık yazmaz: o addaki bir fotoğraf yanına `photo-2.jpg` olarak gider.
- Android'de asistanın sayfası öndeyken `screen` ve `launch_app` artık öndeki uygulamanın yanıt vermediğini söylemiyor: asistanın sayfasının önde olduğunu, biraz sonra yeniden okumayı ve ana ekran tuşunun onu kapattığını söylüyor.
- Android'de izin isteminin arkasında sonlanan bir uygulamanın `launch_app`'i artık "the app died … no crash report" yanıtını vermiyor: bir başlatma yalnızca istemi öne getiriyor; ret öndeki uygulamayı adıyla söylüyor ve o pencere yanıtlanınca ya da kapanınca uygulamanın başladığını belirtiyor.
- `views` ile `screen` önce ekranı okur: Android'de hiçbir şey sormayan bir kilit, `screen`'in açtığı gibi açılır (yanıt "no view is drawn" idi); PIN, desen ya da parola arkasındaki bir kilit `DEVICE_LOCKED` ile reddedilir.
- Bir kayıt, dokunulan kontrolü tek başına bulan metni korur: bir kontrol ile içindeki kendi metni iki eşleşme sayılıyordu, bu yüzden `tap text="For you"`, `tap id=NiaNavItem index=0 !ambiguous` olarak kaydediliyordu; o id'nin eşleşmeleri değiştiğinde bu index başka bir öğeyi gösterir.
- `--update-baselines` ile `appdyno test` ve `flow run`, bir `visual` adımı index'iyle seçilmiş bir hedefe (`!ambiguous`) işlem yapan bir adımdan sonra gelen akışın temel görüntüsünü kaydetmez: akış ilk adımından önce, iki satırı da söyleyerek reddedilir; önceden başka bir öğenin götürdüğü ekranı kaydedip geçiyordu.

## 1.1.3 - 2026-11-15

appdyno 1.1.3, 1.1.2'nin Android'deki bir gerilemesini düzeltir: `since` verilmeyen `logs` en yeni mesajı dışarıda bırakabiliyordu.

### Düzeltilenler

- Android'de `since` verilmeyen `logs`, `maxLines`'ın istediği kadar en yeni mesajı verir: 1.1.2'den beri logcat istenen kadar satır verdiğinde en eski mesajı dışarıda bırakıyordu; bu yüzden `maxLines` 1 hiç satır vermiyordu, tek bir `E App: Checkout failed` için `[]` gibi, `maxLines` 3 de iki mesaj veriyordu. Artık sayının 200 satır ötesini okur; böylece sayının ortasında başladığı bir mesaj dışarıda kalırken bütün mesajlar korunur.

## 1.1.2 - 2026-11-15

appdyno 1.1.2, 1.1.1'den sonra iOS simülatörlerinde ve Android emülatörlerinde sürülen başka açık kaynak uygulamaların gösterdiklerini düzeltir. Düzeltmelerden ikisi güvenlikle ilgili: `screen raw` ve `find` bir öğenin kimliğindeki sırrı gizlemeden veriyordu, `record` da kendisine verilen her dosyanın üstüne yazıyordu.

### Güvenlik

- `screen` `raw` ve `find`, sunucuya söylenen bir sırrı bir öğenin kimliğinde de sözlerindeki gibi gizler: `raw`, `account-•••` okunan bir etiketin yanında `identifier: "account-user@example.test"` veriyordu.
- `record` `start`, `overwrite` istemedikçe orada duran bir dosyanın üstüne yazmaz, ve yalnızca cihazın kaydettiği türde bir video dosyasına yazar (`.mp4` ya da `.mov`): verilen her yolda, orada duran her türden dosyayı değiştiriyordu. Zaten bir `index.html` tutan bir `dir` ile `report`, o sayfanın üstüne yazmak yerine reddedilir.

### Düzeltilenler

#### iOS runner'ı ve simülatör

- Yeni bir bağlantıda bir okumayı yeniden yanıtlayan bir iOS runner'ı, kendi bağlantısında yanıtlayan gibi takılma sayacını sıfırlar: iki takılmalı yeniden başlatmanın ardından yeni bir bağlantıda yeniden denenen bir okuma yanıtlanmış, sonraki takılan çağrı ise ikisi art arda gelmiş gibi runner'ı çalışır halde bırakmıştı.
- Bir iOS simülatöründe başka bir uygulamayı öne getiren bir dokunuş, uygulamanın Safari'de açtığı bir bağlantı gibi, o uygulama öne gelince yanıtlar ve hangi uygulamanın öne geldiğini söyler; runner, test edilen uygulama olmayan bir uygulamanın kopyalarını sormaz: Ice Cubes'un "View in Browser"ı 25 sn sonra zaman aşımına uğruyor ve runner yeniden başlatılıyordu.
- Bir iOS simülatöründe XCTest'in geç, bir sonraki istek sırasında not ettiği uygulama çökmesi artık o isteği `INTERNAL "XCTest: <app> crashed in …"` ile düşürmez: başka bir sürecin başlattığı bir runner ile bir çökme ve yeniden başlatmanın ardından açılan bir bağlantı böyle reddediliyordu.
- Bir iOS simülatöründe `webview`, imzasız derlenmiş (`CODE_SIGNING_ALLOWED=NO`) bir uygulamanın sayfalarını bulur; inspector böyle bir uygulamayı çalıştırılabilir dosyasının adıyla (`process-Fixture`) adlandırır: sayfa orada olduğu halde incelenecek web sayfası yok diyordu.
- iOS'ta kayda başladığını 90 sn içinde söylemeyen bir trace aracı o an durdurulur ve `perf_profile`, Mac'in yüküne değinmeden, aracın başlamadığını söyler: 3 sn'lik bir profil, kaydetmeden önce takılmış bir `xctrace` için 213 sn bekliyordu.

#### Ekran, seçiciler ve dokunuşlar

- Bir seçiciyle yapılan dokunuş, ekran son okunduktan sonra kendiliğinden öne gelen bir pencerede, bir diyalogda ya da bir izin isteminde, seçici öğesini orada bulduğunda o pencereye dokunur: seçici yeni ekranda aranmış olsa da dokunuş önceki okunan ekrana yöneltilmiş sayılıp `STALE` ile reddediliyordu. Pencere gelmeden önce okunan bir ref ya da `x`,`y` yine reddedilir.
- Gizli ya da boyutsuz bir öğe artık listede yanındaki öğeleri adlandırmaz: bir galerinin ızgara hücrelerinin hepsi, hızlı kaydırıcısının 0×0 gizli tutamacının etiketiyle `— handleImage` okunuyordu.
- Bir seçicinin son eşleşmesinin ötesindeki `index`'i, kaç eşleşme olduğunu `NOT_FOUND` ile söyler: `1 elements match … index=1` diye `AMBIGUOUS` ile reddediliyordu. Kaydırıp sonra birden çok eşleşme bulan bir `scroll_to` kaydırmalarının gittiğini söyler: `no touch was sent` diyordu.
- `scroll_to`, kaydırmalarının yeni şeyleri getirdiği kenarın benzer komşularının gösterdiğinin yarısından azına kestiği bir öğe için bir kez daha kaydırır: yana doğru, 35 px'i görünen bir kart için found diyordu ve ona dokunuş sonra boşa gidiyordu.
- Ortası, başka sözcükleri olan daha küçük bir denetim olan bir denetime dokunuş, onun o denetimden uzak bir noktasına gider ve nereye gittiğini söyler: tam oynatıcıyı açan bir mini oynatıcıya dokunuş ortadaki Pause'a düşüp oynatmayı duraklatıyordu. Kendi anahtarını tutan bir anahtar satırına, SwiftUI'ın Toggle'ı gibi, o anahtardan dokunulur: satırın ortasına, etiketine dokunmak hiçbir şeyi değiştirmiyordu.
- Sözleri dokunuştan önce değişmiş bir ref'e dokunuş onu ikisiyle de adlandırır, dokunuştaki sözleriyle ve gösterildiği sözlerle: NewPipe'ın yanıtı öğeyi, o değişikliğin diff'inin yanında yeni sözleriyle adlandırıyordu, sanki dokunuş onu yeniden adlandırmış gibi.

#### Android

- Android'de `open_link`, seçili uygulamanın açmadığı bir web bağlantısını onu açan uygulamaya, çoğu zaman bir tarayıcıya gönderir ve uygulamanın onu açmadığını söyler; `--allow-apps` ile uygulamaya bağlı kalır. Açılmayan bir bağlantı sözcüklerle, ipucu olarak `open_link` `links` ile söylenir: `am`'in kendi satırıyla, `Error: Activity not started, unable to resolve Intent { … }`, ipucusuz başarısız oluyordu.
- Android'de `logs`, birkaç satırlık bir iletiyi bütün verir, bir yığının kareleri ilk satırına eklenir, ve `maxLines` hiçbirinin içinden başlamaz: NewPipe'ın yanıtı bir throwable'ın iki karesiyle başlıyordu.
- Android'de WMS'in ancak 5 sn'lik sınırında yanıtladığı bir pencere animasyonu, öndeki ya da arkadaki bir uygulamanın bitmeyen animasyonu, ilk işlemi bekletir, sonrakileri bekletmez, WMS yeniden daha erken yanıtlayana dek: arkada bir React Native dev client çalışırken her işlem 5 sn kadar uzun sürüyordu (okumasız bir kaydırma 0,6 sn'ye karşı 5,5 sn, bir dokunuş 8,2 sn).

#### Uygulamalar ve kütüphane

- `app install`, kurduğu uygulamayı dosyanın tuttuğu kimlikle adlandırır: yalnızca `installed <path>` diyordu.
- Uygulamadan çıkaran `press_key back` artık "if it crashed" uyarısı vermez: uygulamayı önden çıkaran bir back, home gibi, kişinin çıkışıdır.
- `react_native` `logs` ve runtime üzerinden bir `reload`, Metro'ya React Native 0.88'den beri bir hata ayıklayıcıdan istediği Origin'i (`http://localhost:<port>`) gönderir: Metro, Origin'i olmadığı için bağlantıyı reddediyordu ve ret cihazı ve ajanını suçluyordu. Metro'nun açmadığı bir runtime soketi, okunacak terminaliyle birlikte Metro'nunki olarak söylenir.
- Kütüphanenin `connect`'i, düzenli ifade olmayan bir `allowDevices`'ı ne aldığını söyleyerek `INVALID_ARGUMENT` ile reddeder: düz JavaScript'ten gelen bir dize her çağrıyı `TypeError: this.policy.devices.test is not a function` ile düşürüyordu.

## 1.1.1 - 2026-11-14

appdyno 1.1.1, beş açık kaynak uygulamanın yedi build'inin dört boyutta iOS simülatöründe ve telefon ile tablet Android emülatörlerinde uzun süre sürülmesinin gösterdiklerini düzeltir ve ekranın ağacının kendisine ihtiyaç duyan bir program için `screen raw` ekler.

### Öne çıkanlar

- iOS runner'ı hızlı ve ayakta kalır: iki kez çizilmiş bir kontrolün üstünde bir şeyin kıpırdadığı bir ekran bir okumayı artık 25 sn ve daha uzun sürdürmez, art arda iki kez takılmış diye yeniden başlatılan bir runner döngü içinde yeniden başlatılmak yerine çalışır halde bırakılır, bir iPad'de bir sayfadan sonra yatayda okunan bir uygulama da runner'ı artık sona erdirmez.
- `raw: true` ile `screen` bir programa ağacın her öğesini, dikdörtgeni ve üst öğesiyle verir; verdiği her ref `tap`'in aldığı bir ref'tir.
- Yatay ekran gösterdiği gibi okunur: bir sistem uyarısı döndürülmüş ekranın onu gösterdiği yerde okunur ve yanıtlanır, bir ekran görüntüsü ekranın durduğu gibi durur ve ölçeklenir, `set_orientation` da kendi duruşunda geniş bir tableti her adın söylediği biçime döndürür.
- Bir seçicinin metni, yalnızca listenin gösterdiği ilk 59 karaktere değil, bir öğenin bütün sözlerine ulaşır.
- Bir iOS simülatöründe `webview` `elements`, `eval` ve `click`, web denetçisine açılan tek bir bağlantı üzerinden cevap verir; bir Safari sayfasında 9 çağrıdan 0'ı geçiyordu.
- Performans sayıları neye dayandıklarını söyler: okunduktan sonra bittiği yazılan bir kare satırı dışarıda bırakılır, bir başlatma medyanı kaç başlangıca dayandığını söyler, bir çekirdek adresi uygulamanın en üst fonksiyonu diye anılmaz, zram'e takas edilen bellek de söylenir.

### Değişenler

- `screen` `raw: true` alır ve o zaman yapılandırılmış cevabında ağacın her öğesini de verir: ref'i, türü, sözleri, dikdörtgeni, bayrakları ve üst öğesinin sırası. Cihazı appdyno üzerinden süren ve bir modelin okuduğu katlanmış liste yerine ağacın kendisine ihtiyaç duyan bir program içindir. Sözleri listedekiler gibi temizlenir, şifre alanının metni verilmez.
- `logs` ve `crashes`, `since`'i ISO 8601 bir zamanın yanında ne kadar önce olduğu olarak da alır: `30s`, `5m` ya da `2h`. `since: "5m"` reddediliyordu.
- `perf_scroll`, kaydıracağı liste için `swipe` gibi `x` ve `y` ya da bir `selector` alır ve o listenin ortasından kaydırır: bir iPad'in bölünmüş görünümünde listenin yanındaki paneli kaydırıyor ve hiçbir şey kıpırdamamış gibi reddediliyordu. Hiçbir şeyi kıpırdatmayan kaydırmalar, başka bir yerde kaydırılabilir bir alanı olan bir ekranda nereye gittiklerini ve o alanın nerede olduğunu söyler.

### Düzeltilenler

#### iOS runner'ı

- Bir iOS simülatöründe ya da iPhone'da, iki kez çizilmiş bir kontrolü ve başka bir yerde kıpırdayan bir şeyi olan bir ekran (bir hücre ızgarasının üstünde dönen bir banner gibi) artık her okumada XCUI'ye her kopyayı yeniden sordurmuyor: bir dokunuşun hangi kopyaya ulaştığı ekranın bütün düzenine göre değil, kopyaların yerlerine ve üstlerindekine göre tutulur. Bir okuma birkaç gruba en çok yarım saniye daha sorar (her zaman en az birine), gerisini sonraki okumaya bırakır. Böyle bir ekranda bir okuma 25 sn'yi, yani bir okumanın 15 sn'lik süresini aşıyor, dokunuşlar 15 ile 27 sn sürüyordu.
- Hızlı bir çağrıya kendi TIMEOUT'uyla cevap veren bir runner (çağrı başlamak için geç kaldığında olduğu gibi) takılmış sayılıp yeniden başlatılmıyor: yalnızca hiç cevap vermemek takılmaktır.
- Arada hiçbir şey cevaplanmadan art arda iki kez takılmış diye yeniden başlatılan bir iOS runner'ı üçüncüsünde çalışır halde bırakılır: her yeni runner'ı bir öncekini tuttuğu gibi tutan bir ekran onları döngüye sokuyordu; bir oturumda 13 kez bir başlangıç ve ardından 15 sn hiçbir şey. Zaman aşımı runner'ın bırakıldığını ve nedenini söyler.
- Bir iPhone'da takılmış diye yeniden başlatılan bir runner'a artık önce kapanması söylenmiyor: bu istek takılmış hattı bekliyordu ve her yeniden başlatma onun için boşuna 6 sn harcıyordu.
- Bir simülatörde yardımcının yerine başlatılan runner, yardımcının neden kullanılmadığını bu bir ret, yan çevrilmiş bir ekran ya da ekran boyutunun gelmemesi olduğunda da söylüyor: neden boş kalıyordu ve başarısız bir başlangıcın mesajı "after the simulator's helper did not answer: " ile bitiyordu.
- iOS'ta, hiçbir alan odakta değilken ve klavye açık değilken `press_key` `delete` ya da `tab`, `type_text` gibi `NO_FOCUS` ile reddedilir: XCTest'in kendi yazması runner'ın testini başarısız sayıp onu sonlandırıyordu; çağrı da bir kez daha denemeyi söyleyen bir ipucuyla `AGENT_UNAVAILABLE` diyordu ve bu, sonraki runner'ı da aynı yolla sonlandırıyordu (3'te 3, Wonderous ve NetNewsWire'da). Odakta bir alan varken eskisi gibi yazarlar.
- Yeni bir iOS runner'ı, bir öncekinin günlüğünü durum klasöründe `ios-<udid>.log.1` olarak saklar; bir başka runner'ın öncekinin yerini aldığını söyleyen satır da, süreç biliyorsa öncekinin neden gitmiş sayıldığını söyler: bir iPad'de bu satırdan beşi nedenine dair hiçbir iz bırakmamıştı.
- Bir iPad'de, bir sayfa ya da uyarı ekranı kararttıktan sonra bir uygulamayı yatayda okuyan runner artık sona ermiyor: XCUI ekranın kenarındaki bir karartma katmanı kopyasına dokunulup dokunulamayacağını söyleyemiyordu ve bu hata, `continueAfterFailure` ne derse desin runner'ın testini bitiriyordu. NetNewsWire 9 çağrının 8'inde runner'ını değiştirtiyordu, her biri 7 ile 11 sn; XCUI'nin söyleyemediği bir kopya artık kopyası olmayan bir ekrandaki gibi gösterilir ve 30 okumanın 0'ı runner'ı değiştirdi.

#### Ekran, seçiciler ve ref'ler

- Bir seçicinin metni bir öğenin bütün sözlerine ulaşır: yalnızca listenin gösterdiği ilk 59 karakterle eşleşiyordu; bu yüzden `find`, `tap`, `wait_for`, `assert`, `scroll_to` ve akışlar bir paragrafın ilerisindeki bir sözcüğü bulamıyordu (Wonderous'un Petra tarihindeki "Nabataeans" `not found` okunuyordu, `scroll_to` da onu altı kez kaydırıp geçiyordu). Bir akışın tuttuğu kesik etiket yine eşleşir; etiketi sözleri gösteren bir öğe, onları ancak kesiminden sonra tutan bir öğeden, içindeki her satırla adlanan ve bir satıra yönelik dokunuşu alan bir panel gibi, önce gelir. Bir metindeki art arda boşluklar, yazılan tek boşlukla eşleşir.
- `screen raw`'ın verdiği her ref `tap`'in aldığı bir ref'tir: listenin dışarıda bıraktığı bir kap, gezinme çubuğu ya da pencere bayat diye reddediliyordu; artık ortasından dokunulur. Adlı bir kontrolün içinde, onun noktasındaki adsız bir kontrolün de, Now in Android'in onay kutuları gibi, artık bir ref'i vardır (77'nin 11'inde yoktu). Bir akış böyle bir dokunuşu o noktada ne varsa öyle kaydeder. Bayat bir ret her zaman ne yapılacağını söyler: ipucu boştu.
- `appdyno screen --raw`, ağacın öğelerini ekranın ardından, her biri bir JSON satırı olarak yazar: yalnızca katlanmış listeyi yazıyordu.
- Bir ekranın yanıtı bir web bağlantısını bir kez söyler, metni olarak bir daha söylemez (aynı noktada `tappable "Constantinople"` ve `text "Constantinople"`); bir dipnotu yalnızca `[b]` olarak, uygulamanın tek bir kutuda iki kez verdiği öğeyi (NetNewsWire'ın kaydırma çubuğu, bir iPad uyarısının metinleri) ve bir uyarının başlığını, başlığın yerinde, bir kez söyler. İçindeki sözlerle adlanan bir satır, aynısının hemen ardından gelen bir adı bir kez söyler: "Search Wikipedia Search Wikipedia Voice input search" artık "Search Wikipedia Voice input search", "Headlines Headlines" de "Headlines" okunur; harfsiz ya da tek karakterli bir değer, 3'e 3 biten bir skor gibi, olduğu gibi kalır.
- Süresi dolan bir `wait_for`, `steps`'teki gibi neyi beklediğini söyler. Metnini yalnızca bir paragrafın parçası olarak bulan bir dokunuş ya da `scroll_to` bunu söyler: `tap {"text":"Home"}`, "of over 15 million, it is home to 18% of the" metnine dokunuyor ve "Home"u tek başına okuyan bir şey olmadığını söylemiyordu.
- Hiçbir şeyi değiştirmeyen, ama farkında ekranın ondan önce geçirdiği bir değişikliği listeleyen bir işlem bunu söyler: bir `screen changed` listesinin üstünde `no change seen` diyordu.
- Hiçbir öğeyi değiştirmeyen bir pinch, yakınlaştırmanın yalnızca resmi değiştirmiş olabileceğini ve `screenshot`'ın bunu gösterdiğini söyler: yakınlaşan bir fotoğrafta yalnızca `no change seen` diyordu.
- Yana `scroll_to`, ekranın listelediği hiçbir şeyin parmağın çizgisinde durmadığı bir karuseli, bir iOS simülatöründe tek bir resim olarak çizilen ve adları altında duran Wonderous kartları gibi, bir sonraki kartın ötesine çevirir: listenin kıpırdadığını yalnızca o çizginin kestiği söylüyordu, bu yüzden her kaydırma kıpırdamamış okunuyor ve iki ila dört kart ötedeki bir kart `NOT_FOUND … the list did not move after 2 swipes` cevabını alıyordu (5'te 5), bir kez de en yakınları arasında o kartın kendisi varken. Çizgide listelenen bir şey yokken listenin kutusunda değişen söyler; çizgideki bir satır yine yalnızca kendisiyle değerlendirilir. Okuması hedefi tutan bir kaydırma `found` cevabını verir.

#### Yatay ekran ve ekran görüntüleri

- Bir ekran görüntüsünün dokunuş birimine ölçeği, `width` ve `points`, ve `device_info` ile `use_device`'ın verdiği ekran, ekranın cihaza sorulan şu anki duruşuna göredir: ajanın bağlantıda verdiği hello'daki ekrana göreydi. Yatay çevrilmiş, dokunuş biriminde 2400x1080 olan bir Android telefonda tam boyutlu bir resim pikselinin x × 0.450'de, 1333 px'lik görüntü x × 0.810'da dokunulduğunu söylüyordu, `width: 600` 1333 px genişliğinde bir görüntü veriyordu ve `device_info` `screen 1080x2400, rotation 0` diyordu. Ekrandan başka türlü duran bir resim ölçek almaz, yanıt onun yerine ekranın boyutunu verir.
- Bir iOS simülatöründe yatayda alınan bir resim öndeki uygulamanın durduğu gibi durur; ölçeği ve `device_info`'nun dönüşü ekranın şu anki duruşuna göredir: resim dikeydi ve içinde uygulama yan duruyordu, bir iPhone'da `x/3`, bir iPad'de `x/2` ile dokunulacağı söyleniyordu, yataydaki bir iPad de `rotation 0` diyordu.
- `file` ile `screenshot`, resmi `width`'in istediği genişlikte, `points` ile de bir pikseli bir dokunuş birimi olarak kaydeder: ne istenirse istensin tam boyutta kaydediyordu.
- `set_orientation`, kendi duruşunda geniş bir tableti, örneğin bir Pixel Tablet'i, Android'in kendi dikey ve yatayı gibi her adın söylediği biçime döndürür: iki yatay da onu dik, 1600x2560, çeviriyor, `portrait` geniş bırakıyordu. Pencerenin biçimini koruduğu notu yanıtın listelediği ekrana göre verilir: 3 sn'lik beklemeden yavaş bir dönüş için dik bir listenin üstünde pencerenin geniş kaldığı söyleniyordu.
- Test edilen uygulamadan başka bir uygulama, örneğin ana ekran öndeyken `set_orientation` bunu ve uygulamanın kendi dönüşüyle geri gelebileceğini söyler: yalnızca `orientation: portrait` diyordu.

#### Sistem uyarıları ve bağlantılar

- iOS'ta, `alert`'in bir uygulamanın üstündeki sistem uyarısına yanıtı ve böyle bir uyarıyı kapatan bir `tap`, `double_tap` ya da `long_press`, o uygulama yeniden öne gelince onu okur: uyarı giderken ana ekran uygulaması bir an önde durur ve yalnızca uygulamanın geçiş ekranındaki kartını gösterir; yanıt o kart oluyor ve uygulamanın önde olmadığını uyarıyordu (`alert` için 5'te 5, bir dokunuş için 3'te 3).
- Uygulamanın önde olmadığı uyarısı, öndekinin yanında beklenen uygulamayı da anar.
- Yatayda bir iOS simülatöründe ya da iPhone'da bir sistem uyarısı ekranın gösterdiği yerde okunur: ana ekran uygulaması pencerelerini dik tutar ve uyarının çerçeveleri orada durdukları gibi veriliyordu. Bir iPad'in bildirim isteminde Allow, resimde 664,465'teyken 356,664'te listeleniyor, bir iPhone'unkinde hiç listelenmiyordu; `alert` da uyarı yerinde dururken `answered the system alert: "Allow"` diyordu (3'te 3). `open_link` artık yatayda da bir bağlantının "Open in …?" sorusunu cevaplar; 16 ile 19 sn sonra `the system asks` diyordu.
- Runner'ın uygulaması ana ekran uygulaması olduğunda bir sistem uyarısı bir kez okunur: `find text=Open` aynı noktada `@4q51` ve `@4q51-2` veriyor, bir konum istemi 6 öğe için 12 öğe listeliyordu.
- Bir simülatörde, seçili uygulamanın kendi şemasındaki bir bağlantıyla `open_link`, uygulamanın "Open in …?" sorusunu yanıtlar ve bunu söyler. Simülatörün girdi yardımcısı girdi hizmetini bulamadığında soruyu yanıtlayan dokunuş hiçbir yere gitmiyor, çağrı 15 sn sonra `sent` diyordu (4'te 4); dokunuş artık runner ile gider ve runner Open'a dokunmadan önce soruyu kendisi okur, böylece soruyu dikeyde olduğu gibi yatayda da yanıtlar (bir iPhone'da iki yatayda da, komut satırından ve bir kütüphane oturumundan 12'de 12). Uygulama zaten öndeyken ilk bakış sorudan önce geliyordu; uygulama artık soru için bir saniye izlenir.
- Android'de `open_link` `links`, joker bir host'u `*`'ıyla yazar, `https://*.wikipedia.org/wiki/*`, her yolu da eşleştiği gibi: bir glob yazıldığı gibi, bir önek ardında, bir sonek önünde tek bir `*` ile. `http://.wikipedia.org/wiki/*` ve `/zh.**` yazıyor, `}` içeren bir glob'u dışarıda bırakıyordu.

#### Web görünümleri

- Bir iOS simülatöründe `webview` `elements`, `eval` ve `click` cevap verir: sayfaları simülatörün web denetçisine açılan bir bağlantıda okuyup betiği ikinci bir bağlantıda çalıştırıyorlardı; denetçi yeni bir bağlantıya ancak öncekinin kapanmasından 10 sn kadar sonra cevap verirken appdyno 5 sn bekliyordu, bir Safari sayfasında 9 çağrıdan 0'ı geçti. Artık tek bir bağlantı bir çağrıya ve ardından gelen bir dakikadaki çağrılara hizmet eder, yeni bir bağlantı da denetçi ne kadar sürerse, 15 sn'ye kadar ve bir kez de yeni bir bağlantıda beklenir. Her çağrının ayrı bir süreç olduğu komut satırında, öncekinden 10 sn içinde yapılan bir çağrı hâlâ bu 10 sn'ye kadar sürer. Zaman aşımı artık cihazın cevap vermediğini değil, denetçiyi anar ve yeniden sormayı söyler. `screen` bir web görünümünün sayfasını en çok 3 sn bekler, okumadan bıraktığında bunu söyler.
- Komut satırında web görünümü olan bir ekranda `screen` yanıt verir vermez biter: bir öncekinden sonraki 10 sn içinde yapılan bir çağrı 10,4–10,7 sn sürüyordu, çünkü süreç web denetçisinin artık hiçbir şeyin beklemediği bir bağlantıya hizmet etmesini bekliyordu. Böyle bir çağrı sayfayı yine okunmamış bırakır.
- Bir iOS simülatöründe `webview` `pages`, her sayfanın kendi belgesinin söylediğine göre yalnızca görünen sekmeyi `(showing)` diye işaretler, `webview` ve `screen` de onu okur: Safari'nin her sekmesi işaretleniyor, görünsün ya da görünmesin ilki okunuyordu.
- Denetlenecek sayfası olmayan `webview`, yüklenmekte olan bir sayfanın yüklenince listelendiğini ve yeniden sormayı söyler; listelenenlerden hiçbirine uymayan bir `page` için, başka bir sayfa yüklediyse yeni başlığı ve URL'siyle anıldığı söylenir.
- Android'de `webview` `pages` bir sayfayı bir kez listeler: sistem bir web görünümünün soketini ona açılan her bağlantı için bir kez daha listeler, appdyno'nun az önce kapanan kendi bağlantıları da aralarındadır, ve her biri ayrı soruluyordu; birkaç saniye arayla yapılan çağrılar tek bir sayfayı 1, 2, 4, sonra 17 kez listeliyor, her biri bir öncekinden yavaş. Sayfaların okunması, portu kaldırıldıktan sonra bağlantısını artık açık tutmaz.

#### Uygulamalar, çökmeler ve günlükler

- Başlarken sona eren bir uygulamanın `launch_app`'i, `read` ne olursa olsun ve hangi uygulama seçili olursa olsun, çökme raporunun nedeni ve uygulamanın son günlük satırlarıyla `APP_NOT_RUNNING` ile reddedilir: `read: none` ile ya da başka bir uygulama seçiliyken `started` diyordu (10'da 6, başlarken çöken Wikipedia), başlatma beklerken yazılan rapor da bulunmuyordu. Bir simülatörde böyle bir başlatma 15–25 sn değil, 6 sn kadarda yanıt verir.
- Başlarken sona eren bir uygulamanın `launch_app`'i ve uygulamanın altında öldüğü bir eylem, uygulamanın o anki kendi çökmesinin raporunu, raporun kendi verdiği zamana göre anar: dosyanın zamanına göre gidiyorlardı; macOS uygulamanın 25 raporunu tuttuktan sonra her yeni çökmede eski bir raporun dosya zamanını ileri alıyor, böylece Wikipedia'nın 16 başlatmasından 11'i üç saatlik bir raporu, 3'ü de widget uzantısınınkini andı. macOS uygulamanın başka raporunu tutmadığında yanıt bir rapor beklemek yerine bunu söyler. `crashes` `since` da her raporun kendi zamanına göre gider.
- Bir uygulamanın günlüğünde neden öldüğünü söyleyen satır bütün verilir, en çok 1.000 karakter: yakalanmamış bir istisnanın nedeni 200'de, asıl sözlerinden önce kesiliyordu.
- `crashes`, yakalanmamış bir istisnanın raporunu uygulamayı bitiren abort ile değil, istisnanın atıldığı yerle verir; bir iPhone'da istisnanın nedenini de sinyalin ardından verir.
- Android'de `app` `list`, iki başlatıcı etkinliği olan bir uygulamayı kendi etkinliğinin, `launch_app`'in başlattığı ilkinin adıyla anar: Wikipedia'nın debug build'i, LeakCanary'nin eklediği etkinliğin adıyla "Leaks" diye anılıyordu.

#### Performans

- `perf_snapshot` ve `perf_scroll`, okunduktan sonra bittiği yazılan bir kare satırını dışarıda bırakır ve kaç tane olduğunu söyler: bir emülatör bazı karelerin 2^56 ns sonra bittiğini yazıyor, Now in Android'in en kötü saniyesi `mean 3836934962.6 ms` okunuyordu (Wonderous'unki 14410861859.9 ms). Şimdi 163.3 ms okunur ve 2 kare dışarıda bırakılır. Böyle bir satır `perf_scroll`'da donmuş bir kare de sayılıyordu.
- `perf_launch`, sistem başlangıçların bir kısmını başka bir durumda ölçtüğünde medyanının kaç başlangıca dayandığını söyler: yüklü bir emülatörde soğuk bir çalıştırma `? ms (UNKNOWN), 9654 ms (COLD), 5428 ms (WARM)` ve `median: 9654 ms` diyor, bunun 3 başlangıçtan 1'ine dayandığını söylemiyordu. `launch.ttfd_ms` yalnızca bu başlangıçları saklar.
- Hiçbir şeyi değerlendiremeyen `perf_scroll`, uygulamanın kendi yüzeyinin bir turda kaç kare çizdiğini söyler: SurfaceFlinger'ın yaşı ne olursa olsun tuttuğu 127 kareyi veriyordu; yüzey saniyede 3-5 kare çizerken iyi çiziyormuş gibi okunuyordu. `perf_trace` de az kareli bir zaman çizelgesinde uygulamanın kendi yüzeyine çizdiğini söyler: bir Flutter uygulaması için yalnızca `0 frames` diyordu.
- `perf_snapshot`, uygulamanın belleğinin çoğu zram'e takas edildiğinde bunu ve Java ile native yığınların onu saymadığını söyler: yüklü bir emülatördeki Wikipedia `PSS 191.0 MB, Java 0.0 MB, native 0.6 MB` okunuyordu, 136.3 MB'ı takastaydı.
- `perf_scroll`, uygulamanın en üst fonksiyonu olarak çekirdek adresi olmayan ilkini adlandırır, `perf_profile` da böyle bir satırın ne olduğunu söyler: çekirdeğin adlarını gizleyen bir emülatörde %40-60'la `[kernel.kallsyms][+ffffffc07a5f3500]` uygulamanın en üst fonksiyonu deniyordu. Paylar `%59.91` değil `59.91%` yazılır.
- `perf_query`'nin her reddi nedenini ve ne verileceğini söyler; böyle bir trace'i olmayan bir cihazda `perf_trace` `what: hangs`, XCTest metrikleri, probe'u olmayan bir cihazda probe ve Android'de `dsym` da öyle: bazıları ipucusuz reddediliyordu, `table` ile sorulan bir Perfetto trace'i de `table`'ın bir Instruments trace'i için olduğu söylenmeden.
- Xcode'un iz aracının kaydını kendiliğinden bitirmediği, sonra da okuyamadığı bir iz, aracın bitirmediğini ve ne zaman durdurulduğunu söyler; daha sakin bir Mac'i yalnızca bu Mac'in yükü yüksekken ister: `perf_profile`, 4–8 yükte, takılan bir araçla geçen 244 sn'nin ardından suçu yüke atıyordu.
- Saklanan bir iz olmayan bir şey, bir ölçümün kimliği gibi, verilen `perf_query` `POLICY_DENIED` ile değil `INVALID_ARGUMENT` ile, sade bir ipucuyla reddedilir.

#### Kanıt ve ayarlar

- Uçuş kaydedicisi ve bir rapor birlikte açıkken `report` `stop` ikisini de bitirir ve raporu yazar: yalnızca `flight recorder off, 0 kept` diyordu, rapor ikinci bir `stop` istiyordu.
- `record` `stop`, dosyanın ne kadar oynadığını söyler: simülatör ekran dururken kare yazmaz ve yanıt karelerin süresini veriyordu: 9,9 sn oynayan bir dosya için 8,3 sn.
- `audit`, kuralı türünden fazlasını söylemeyen bir sorunun türünü bir kez söyler: `textClipped XCUIAccessibilityAuditType.textClipped` artık `textClipped` diye okunur.
- Bir uygulamayı hiçbir dilde tutmayan `locale`'i okuyan `device_setting` `none set` der, `device_setting restore` da önceden boş okunan bir koşulu yalnızca adıyla söyler: ikisi de arkasında hiçbir şey olmayan `locale: ` diyordu.

## 1.1.0 - 2026-11-13

appdyno 1.1.0, beş açık kaynak uygulamanın yedi build'ini sürmenin gösterdiklerini düzeltir, Android'de bir Flutter uygulaması gibi kendi yüzeyine çizen bir uygulamanın kaydırmasını ölçer ve bir ajanın üzerinde denenebileceği bir alışveriş örneği ekler.

### Değişenler

- README hızlı bir başlangıçla açılıyor: tek komut, tek istek ve gerçek bir yanıt.
- Bir alışveriş örneği, [`docs/examples/shop`](docs/examples/shop/README.tr.md): ödemesinde bırakılmış bir çökmesi olan küçük bir iOS uygulaması, onu bulan akış ve akışın geçtiği tek satırlık düzeltme. README'nin ilk çalıştırması ve hızlı başlangıcının yanıtı ondandır.
- README, appdyno'yu açık kaynak uygulamalarda gösteriyor: Wikipedia'nın debug build'iyle bir çalıştırma ve beş uygulamanın yedi build'inden ölçtükleri.
- Ölçülen bir akışın senaryosu artık yalnızca dosyanın adından değil, deposundaki yolundan adlandırılır: `flows/login.flow` için `journey-flows-login`. 1.0.0'ın `journey-login` altında sakladığı bir baseline'ın yeni adla yeniden saklanması gerekir.
- Kapı, ne baseline'ı ne bütçesi olan, yani hiçbir şeyin karar vermediği bir senaryo için 1 ile çıkar: geçiyordu ve yalnızca çıkış koduna bakan bir job hiçbir karşılaştırma yapılmadan yeşil oluyordu. Baseline'ı olan bir senaryoya eklenen bir adım `new` olarak geçmeye devam eder.
- Kendisi sanal makine olan bir Mac'te, bir CI runner'ında olduğu gibi, bir sayının yanında `host-load-unread` yazar ve Mac'in ne kadar meşgul olduğunu söylemeyen bir load average yüzünden artık `high-host-load` işaretlenmez: 3 çekirdekli bir GitHub runner'ı boştayken 115 ile 650 arası okudu ve her çalıştırmayı baseline olarak reddetti. `APPDYNO_HOST_VIRTUAL=0` onu yine de okutur. Örnek `perf-gate.yml` orada yük beklemez, başarısız bir adımın ekran görüntüsünü ve ağacını saklar, başarısız bir çalıştırmadan sonra job'ı bitirmek yerine tabanı yeniden ölçer ve süre sınırını aşan bir adım süre bırakmadığı için pull request'i yedi kez ölçer.
- Örnek `perf-gate.yml` olduğu gibi GitHub'ın `macos-latest` runner'ında çalıştı: hiç kod değiştirmeyen bir pull request geçti, bir adımı yavaşlatan bir pull request ise o adımda bir gerileme olarak başarısız oldu.

### Düzeltilenler

- `check: text` ve `expect: false` ile `assert`, öğe o metni okuduğunda başarısız olur: metin kontrolü `expect`'i dışarıda bıraktığı için geçiyordu.
- İki klasördeki aynı adlı iki akış, örneğin `login/smoke.flow` ve `checkout/smoke.flow`, artık bir hatanın ekran görüntüsünü ve ağacını, JUnit case'ini ya da performans senaryosunu paylaşmaz.
- Bir simülatörde, açılıştan hemen sonraki bir dokunuş, uygulamanın öne geldiğini runner gördüğünde de, yardımcının gördüğünde olduğu gibi, uygulamanın açılmasını bekler: runner'ın ilk başlangıcında, CI'da olduğu gibi, dokunuş açılış sırasında gidip kayboluyordu ve akışın sonraki adımı başarısız oluyordu.
- Bir iPhone'da ya da simülatörde bir uygulamayı durdurmak, yüklü bir Mac'te yeni açılmış runner, uygulamanın önden çekilip çekilmediği sorusunu yanıtlamadığında artık başarısız olmaz: uygulama durdurulmuştu ve bir CI runner'ının ilk `stop`'u bu yüzden 15 sn sonra başarısız oluyordu.
- Bir yolculuğun hiç durulmayan adımı da, yinelemesinin bütünü de, en az o kadar sürdükleri aracın süre sınırında sayılır: süre tutmuyordu, bu yüzden sınırı aşacak kadar yavaşlayan bir adım karar için çok az örnek bırakıyordu ve yanıt yalnızca `journey.unsettled`'ın arttığını söylüyordu. Artık o adımda, adıyla bir gerilemedir; bir pencere de böyle bir yolculuğu en az süresiyle söyler.
- Maestro YAML'a aktarılan bir akış bir tuşun sayısını korur: `press_key back count=3` bir değil üç basıştır.
- Android'de iki başlatıcı etkinliği olan bir uygulama, LeakCanary'li bir debug build gibi, açılır: sistem ikisini kendi seçicisine çözüyordu; `launch_app` uygulamanın yerine onu başlatıp uygulamayı ölmüş sayıyor, `perf_launch` da 0 ms'lik soğuk açılış ölçüyordu. Uygulamanın kendi etkinliklerinden manifestinde ilk adı geçen başlatılır.
- `perf_launch` yalnızca sistemin istenen durumda ölçtüğü açılışları saklar ve değerlendirir: sistemin `UNKNOWN` dediği 0 ms'lik bir açılış ya da soğuk bir seride `WARM` diye ölçülen biri, medyana girmese de çalıştırmanın sayılarına ve en uzun açılışına giriyordu.
- İki satıra bölünen bir web bağlantısına dokunuş, ilk satırının sonuna iner: kutusunun ortası satırlar arasındaki metindir; dokunuş indi deniyor ama hiçbir şey açılmıyordu.
- Aynı kutuyu paylaşan bir web bağlantısıyla kendi metnine uyan seçici, tek hedef sayılır, bağlantı: iki öğeye uyduğu için reddediliyordu.
- `perf_scroll`, Android'de bir Flutter uygulaması gibi kendi yüzeyine çizen bir uygulamanın turlarını o yüzeyden, her tur boyunca 500 ms'de bir okuyarak ölçer ve `perf_snapshot` gibi her turun `surface.p95_ms`'ini ve iki payını saklar: hiç kare sayamadığı bir kaydırma için eşiğin aşılmadığını söylüyordu. İkisi de yoksa hiçbir şeyi değerlendirmediğini söyler.
- `perf_scroll`, sonuna zaten gelmiş bir listeyi sonraki turlarda olduğu gibi ilk turda da geri getirir: üstünü açılır bir pencere örtmüş bir ekran gibi reddediliyordu.
- Sistemin uygulamanın toplamı olmadan yanıtladığı bir bellek okuması, bir kez uygulama yanıt vermezken görüldü, yeniden sorulacak bir `TIMEOUT` olur ve sistemin ne dediğini taşır: kodsuz çıplak bir hataydı.
- Komut satırında `--ref`, başına `@` yazılmadan verilen bir ref'i alır; liste alan bir bayrak da kelimeleri yazıldığı gibi alır, `--also surface,battery`, JSON'larını da.
- Açılışı süresini dolduran bir iOS runner'ı, açılmadığını, ne kadar sonra ve nereye kadar geldiğini söyler: onu bitiren öldürme önce geldiği için runner'ın durduğunu, `xcodebuild exit null` diyordu. Runner'ı başlatma aşamasına geçmiş bir açılışa o andan itibaren 90 sn daha verilir: orada öldürülen bir açılış sıfırdan yeniden başlatılıyordu. Açılışın nereye kadar geldiği runner'ın kendi ilk satırından okunur: xcodebuild'in sonuçlarını nereye yazdığını söyleyen ilk satırı, runner'ın başlatıldığı diye okunuyordu.
- Yardımcısı cevap vermeyen bir simülatörde ilerleme, runner'ın onun yerine başlatıldığını söyler; runner da açılmazsa hata yardımcının cevap vermediğini de söyler.
- Komut satırından verilen bir komut artık cevabının ardından simülatörün runner'ını başlatmaz; komut bitmeden onu iki dakikaya kadar bekliyordu. Runner, ona ihtiyaç duyan iş için açılır ve sonraki komut için kalır.
- `perf_scroll`, yüksek takılmada aldığı profil başarısız olursa ya da hiçbir fonksiyon adı vermezse bunu söyler ve profil aldığını da bildirir: bir iOS profili üç dakika sürmüş, cevap hiçbir ad vermemiş ve hiçbir şey söylememişti.
- iOS'ta `crashes`, uygulamanın kendi uzantılarının, bir widget da dahil, çökmelerini de tutar ve hangisi olduğunu söyler: yalnızca uygulamanın kendisininkileri tutuyordu.
- iOS'ta bir web sayfasının öğesi yalnızca bir alan olduğunda odaktadır: her biri `focused` diyordu.
- Android'de sistemin görüntüsünü vermediği bir ekran görüntüsü bir kez daha istenir ve yine gelmeyen öyle söylenir: bir sonraki denemede gelen bir ana ekran için güvenli işaretli bir pencere deniyordu.
- Bir yanıtla verilen ve açık bir sistem uyarısı olmayan `alert`, hiçbir düğmeye dokunulmadığını söyler.
- Adlı bir kontrolün içinde aynı noktada duran adsız bir kontrol, bir düğmenin ikonu gibi, onun yanında listelenmez: `button ""` parçası olduğu düğmenin yanında duruyordu.
- Ekranda olmayan bir ref, eskimiş sayılmadan önce bir seçici gibi bir an beklenir ve ret, ref'in taşıdığı sözcükleri ve onların yerine en yakın olanları söyler: yüklü bir cihazda, yanıt vermeyen bir uygulamanın okuması, ekranın az önce listelediği bir ref olmadan iki kez dönmüştü.
- Başarısız olan bir iOS runner açılışı, xcodebuild'inin başlatmakta olduğu runner uygulamasını da kapatır: simülatörde çalışır halde kalıyordu.
- Kaydırmaları ekrana hiç yeni satır getirmeyen `scroll_to`, listenin o yönde sonunda olabileceğini ve öbür yönün denenmesini söyler: bir listenin başında aşağı çekip yenileme satırları kaydırıyordu ve yanıt listenin hâlâ kayabileceğini ve `maxSwipes`'ın artırılmasını söylüyordu.
- Bir iOS simülatöründe bir dokunuşun yanıtı, bir sayfa itmesi eski sayfayı kaldırana kadar bekler: yük 17'deyken bir SwiftUI itmesi, eski sayfanın ekranın üçte biri kadar kenara kaymış öğeleri yeni sayfanınkilerin yanında dururken yanıt veriyordu.
- Uygulaması altında ölen bir eylem, cihazın dokunuştan sonraki kendi okuması önce başarısız olduğunda da bunu çökme raporu ve uygulamanın son log satırlarıyla söyler: runner'ı yeni başlamış bir iOS simülatöründe runner uygulamayı kaybettiği için yalnızca ekranın okunamadığını söylüyordu. Sistemin raporunu henüz yazmadığı bir ölüm, ki yüklü bir Mac'te bu bir dakikayı buldu, bunu ve `crashes`'ın raporu yazılınca okuyacağını söyler.
- Bir iOS profilinden gelen fonksiyon adı olduğu gibi okunur: bir C++ adı `__func&amp;lt;` diye okunuyor, uygulamanın kendi adları da kaçışlarını koruyordu.
- Android'de takıldığı için yeniden başlatılan agent, sistem yanıt vermeyen bir uygulamayı soruyorsa bunu söyler: o uygulamaya bir dokunuş agent'ı bekletmişti ve cevap yalnızca takıldığını söylüyordu.
- `perf_snapshot`, takılan kare payının sistemin saydığı biçimde son zamanına geç kalan kareler olduğunu söyler; Play'in 16 ms üstü kare payı onun yanında durur. Cihazın vermediği CPU baskısını, ısı durumunu ya da grafik belleğini yazmaz: `?` ve `0.0 MB` gösteriyordu.

## 1.0.0 - 2026-11-12

appdyno 1.0.0 ilk herkese açık sürümdür: simülatörlerde, emülatörlerde ve gerçek telefonlarda iOS ve Android uygulamalarını kullanan, test eden ve ölçen bir MCP sunucusu, bir komut satırı aracı ve bir Mac uygulaması. 48 aracının her biri aynı zamanda bir komut ve kütüphanede bir çağrıdır; 0.6.0'dan geçiyorsanız önce Değişenler'i okuyun.

### Eklenenler

- Mac uygulaması `Appdyno.app`, bir disk imajından ya da bir Homebrew cask'inden, imzalı ve noter onayından geçmiş olarak gelir: kendi Node'unu, Android ajanını, cihaz görüntüleyicisini ve Perfetto'nun trace processor'ını taşır, menü çubuğunda durur; açıldığında ve günde bir kez daha yeni bir sürüm arar, onu da ancak siz derseniz kurar. Google'ın koşulları adb'yi onun dışında tutar; onu `appdyno tools install adb --accept-license` indirir.
- `appdyno install` sunucuyu bu Mac'teki MCP istemcilerine ekler: bir yedek aldıktan sonra yalnızca kendi girdisini değiştirir, değişikliği görmek için `--dry-run`, onu geri almak için `--remove` alır. `appdyno path` uygulamanın komutunu her kabuğun PATH'ine koyar.
- `appdyno update` en son sürüme ancak o doğrulandıktan sonra geçer, paket için npm'in provenance kaydıyla, uygulama için imzalı bir appcast ile; `--check` hiçbir şeyi değiştirmez. `appdyno doctor` sürümü ve nasıl kurulduğunu söyler.
- `appdyno mcp --http 127.0.0.1:PORT`, bu Mac'te bir program başlatamayan bir istemci için aynı araçları Streamable HTTP üzerinden sunar: yalnızca bu Mac'in loopback'inde, bir token arkasında, bir seferde tek bir istemciye.
- `appdyno hub` bu Mac'in her cihazını başlatmak, durdurmak, oluşturmak ve izlemek için tek bir pencerede gösterir; bir telefonu kablosundan hazır hale getiren Telefon Bağla, her MCP istemcisini ekleyip test eden bir sayfa, Araçlar ve Yardım da onunla birlikte, Türkçe ve İngilizce.
- `appdyno mirror` bir simülatörün, bir emülatörün, bir Android telefonun ya da USB ile bağlı, iOS 27'deki bir iPhone'un canlı penceresini açar; bir MCP istemcisi aynı cihazı yönetirken pencere de fare, trackpad ve klavyeyle yönetilir. `appdyno pair` bir pencerenin bir telefona Wi-Fi ile ulaşmasını sağlar.
- Bir pencerenin Denetçi'sinde on panel vardır, Performans, Akışlar, Uygulamalar, Etkinlik, Loglar, Ağ, Erişilebilirlik, Cihaz, Bağlantılar ve Bildirim; araçların yaptığını elle yaparlar, canlı sayılar ile açılış ve kaydırma ölçümleri de aralarındadır.
- **Akışı Kayda Al**, bir kişinin bir pencerede yaptığını seçiciyle bir akış olarak yazar, bir parolayı da bir gizli değerin adı olarak tutar. **Bunun Yanında Göster** ya da iki `--device` ve `--pair` ile `appdyno mirror` iki cihazı yan yana koyar, bir dokunuş da ikisine birden gider.
- `mirror` aracı bir istemciden bir pencere açar ve kapatır, `hand_off` da bir aracın yapamadığını, Face ID gibi, kişiden yapmasını ister ve bekler. `--silent` onu sessiz tutar, CI ve paylaşılan bir Mac için.
- `push` bir uygulamaya yedi türde push bildirimi gönderir: bir simülatörde `simctl` ile, Android'de hiçbir Firebase projesi olmadan FCM'in kendi mesajıyla, bir kişi kimlik bilgilerini `appdyno push setup` ile sakladıktan sonra da APNs ya da FCM ile.
- `open_link` `settings` Ayarlar'ı adıyla verilen bir sayfada açar, `links` de kurulu bir uygulamanın açtığı şemaları ve alan adlarını listeler.
- `press_key` artık `control_center`, `notification_center`, `spotlight`, `escape`, `space`, ok tuşlarını, `mute` ve `siri`'yi, basılı tutulan tuşlarla bir harf ya da rakamı, `command+a` gibi, ve bir `count` alır.
- `screenshot` bir `file` kaydeder ve resmini `points` ya da `width` ile boyutlandırır, `watchMs` ile de ekranda neyin hareket ettiğini sözcüklerle söyler. `assert` `check: moves` bir şeyin hareket etmesini şart koşar.
- Ağacında hiç sözcük olmayan bir ekran, bir oyun ya da bir canvas gibi, resminden Mac'in kendi metin tanımasıyla okunur; `find`, `tap`, `wait_for` ve `assert` onun okuduğunu alır.
- `swipe` `exact` içeriği `distance` kadar kaydırıp durur, `gesture` `drag` hareket etmeden önce basılı tutmak için `holdMs` alır, `set_location` `clear` da sabitlenmiş bir konumu bitirir.
- `simulator` `create` yeni bir iOS simülatörü oluşturup başlatır. `app` bir `.ipa` kurar, `build_and_run` ile bir projeyi derleyip çalıştırır, `download_data` ve `replace_data` ile de bir uygulamanın verisini dışarı ve geri kopyalar.
- `device_setting` artık `increase_contrast`, `reduce_transparency`, `airplane`, `wifi`, `mobile_data`, `thermal` ve `keychain` alır. Android'de bir telefonun ağını da yavaşlatır, API 31'den itibaren bir cihazı katlar, API 33'ün altında bir dil ayarlar ve bir emülatöre parmak izi kaydeder.
- `list_devices` her cihazın önünde neyin durduğunu ve nasıl düzeltileceğini söyler, `use_device` de bir cihazı seri numarasıyla, bir simülatörün ya da bir AVD'nin adıyla ya da modeliyle alır.
- Bir iPhone'da `clipboard` runner olmadan çalışır, `inspector` da imzalama kimliği olmadan ekrandakileri listeler ve onlara basar.
- `crashes` `symbols` bir release build'inin yığınını iOS'ta dSYM'inden, Android'de sembollerini taşıyan kütüphanelerinden adlandırır.
- `appdyno perf why` ya da `perf_compare` `action: why` bir gerilemenin en olası nedenini, onu gösterenle birlikte bulur: bir fonksiyon, bir açılışın bir evresi, bir karenin nedeni ya da bir takılma. `perf reference`, `perf functions` ve `perf comment` de onunla birlikte gelir.
- Bir yolculuk ölçülür ve kapıyla denetlenir: `appdyno test --measure` ya da `iterations` ile `flow` `run` her adımın sayılarını tutar, `perf compare` da yavaşlayan adımı adlandırır. `perf_launch` `baseline` tek çağrıda bir baseline tutar, `perf_compare` `budget` da bir bütçe koyar.
- Android'de `perf_snapshot` `also`, `surface`, `startInfo`, `anonMemory` ve `battery` okur, sayılar Google Play'in tanımlarına göre konur, `perf_trace` yavaş karelerin neden yavaş olduğunu söyler, `perf_launch` `baselineProfile` da bir Baseline Profile'ı ölçer.
- Bir iPhone'da bir pencerenin sayıları runner olmadan her saniye gelir; `perf_trace` `what: hangs` da her takılmanın meşgul mü yoksa bekler halde mi olduğunu ve hangi fonksiyonda olduğunu söyler, o fonksiyonu `dsym` adlandırır.
- Tutulan trace'ler bir sınırın, varsayılan olarak 10 GB'ın (`--trace-limit-gb`) altında kalır, `appdyno perf prune` da neyin gideceğini listeler. Sabitlenmiş ve doğrulanmış Perfetto trace processor'ı, bir Android trace'i ona ilk kez ihtiyaç duyduğunda indirilir.
- `report` `timeline` (`appdyno timeline`) bir yolculuğun videosunu, dokunuşlarını, adımlarını, karelerini, isteklerini, logunu ve belleğini tek bir saatte, gönderilecek tek bir HTML dosyasında toplar. `report` `flight` (`appdyno flight`) açıldığında bir uygulamanın son 30 s'sini tutar ve bir çökmede ya da bir takılmada kaydeder.
- Akışlar `${NAME}` olarak parametre alır, `run` ile başka bir akışı çalıştırır ve etiket taşır; `appdyno test` de `--tag`, `--env-file` ve bir yeniden denemede geçen dosyayı kararsız (flaky) diye bildiren `--retries` alır. `flow` `export` `to` Maestro YAML'ı bir dosyaya yazar.

### Değişenler

- `app`'in `launch`'ı yoktur: `launch_app`, `restart`, `args` ve `env` alır ve uygulamayı bunlarla baştan başlatır, bir uygulamayı kimliğinin yanı sıra adıyla da alır ve uygulamayı başlattığını mı yoksa öne mi getirdiğini söyler.
- `find`, `wait_for` ve `assert`, hedeflerini her dokunuşun yaptığı gibi `selector`'da alır. Bir aracın ya da bir adımın en üstünde verilen seçici sözcükleri reddedilir, ipucunda çağrı o biçimde gösterilir.
- iOS'ta ekran klavyesi, Android'deki gibi tek bir öğedir, `@keyboard keyboard`, ona bir dokunuş da reddedilir. Hiçbir şey odakta değilken hedefsiz bir `type_text`, `NO_FOCUS` ile reddedilir.
- Her yanıtın `structuredContent`'i bütün metnini `text` olarak taşır, metin `done`'ı taşıdığında da onu dışarıda bırakır. Bir reddin metni koduyla başlar ve ipucuyla biter.
- `press_key` bir tuşun adını büyük küçük harf fark etmeksizin okur, `return`'ü de `enter` olarak; bir kısayoldaki harf küçük harftir.
- `logs`, `contains` alır, `since` verilmediğinde son işlemin başladığı andan okur, bir simülatörde de uygulamanın kendi satırlarına ve Apple'ın çerçevelerinin hatalarına bağlı kalır.
- Protokol 2: host her isteği bir cihaza ulaşmadan önce şemasına göre denetler, karanlık bir ekran `SCREEN_OFF` olur, `device_info` hiçbir yetenek listelemez, başka bir sürümün runner'ı ya da ajanı da ilk yanıtında reddedilir.
- `push`, `device_setting`'in dışında, kendi başına bir araçtır ve `alert`, `background`, `rich`, `live_activity`, `tapped`, `voip` ve `widgets` alır.
- `set_orientation`, `landscape`'in yerine `landscape_left`, `landscape_right` ve `upside_down` alır ve ekran döndükten sonra yanıt verir.
- `device_setting`, `changed`'i yalnızca cihaz değişiklikten sonra başka türlü okuduğunda söyler, `dark_mode` `on` ya da `off` okur, iOS'ta `text_size` da iOS'un kendi adlı boyutlarını alır.
- Bir simülatörde, bir uygulama verilmiş ya da seçilmişken `locale` o uygulamayı o dilde tutar ve simülatöre dokunmaz; simülatörün tamamını `app ""` ayarlar. iOS'ta `launch_app` `language` yalnızca o açılış içindir.
- Sunucuyu başlatmanın tek yolu `appdyno mcp`'dir, çünkü `appdyno-mcp` kalktı; `bench` `--driver` almaz, kütüphane de tek bir fonksiyon dışa aktarır, `connect`.
- Bir istemcinin işlem yapan çağrıları geldikleri sırayla birer birer çalışır ve beklerken `waiting its turn` der; yalnızca okuyan çağrılar onların yanında çalışır.
- Süresi dolan bir `wait_for`, `TIMEOUT` ile, uyarı yokken bir `alert` de `NOT_FOUND` ile reddedilir; bu yüzden komut satırında ikisi de 1 ile çıkar.
- Performans kapısı bir gerilemede olduğu gibi `noisy`, `few-samples` ve `refused`'da da başarısız olur, `perf baseline` de bir karşılaştırmanın gereksindiği 3 çalıştırmayı tutana kadar 1 ile çıkar.
- Birkaç sayı yeni baştan ölçülür, bu yüzden 0.6.0 ile tutulan bir baseline'ı yeniden alın: çıkış sayıları çalıştırma başınadır, her yüzdeliğin tek bir tanımı vardır, hiç durulmayan bir adım süre tutmaz, bir iOS adımı da runner'ın bir uyarıyı beklemesini dışarıda bırakır.
- `perf_scroll` bir tur okur, bir `scenario` altında üç tur. `perf_profile` ve `perf_compare` artık salt okunur olarak işaretlenmez, çünkü ikisi de kaydırabilir ya da uygulamayı yeniden başlatabilir.
- Komut satırı seçili cihazını çalışma dizini başına tutar, değiştirdiği bir koşul `restore`'a kadar kalır, indirilen araçlar da `~/Library/Caches/appdyno/tools`'ta tutulur.

### Düzeltilenler

- Bir yanıt artık olmayanı söylemez: alanı başka bir metin okunan bir yazma Enter'a basmaz ve `submitted: false` der, gitmiş olabilecek bir dokunuş da `TIMEOUT` ya da `dispatched: "unknown"` ile yanıtlanır ve asla iki kez yapılmaz.
- Uygulaması altında ölen bir işlem hemen `APP_NOT_RUNNING`, çökme raporunun nedeni ve uygulamanın son log satırlarıyla reddedilir; `steps`'te ve akışlarda da, Android'in çökme penceresinin arkasında da.
- Durulma artık yavaşça kayan ya da bir uyarının geç geldiği bir ekrana durgun, duran bir ilerleme çubuğu için de meşgul demez.
- Durdurulan ya da süresi dolan bir çağrı cihazda da durur: Android'de, bir simülatörde ya da bir iPhone'da ondan sonra hiçbir kaydırma, tuş ya da yazma gitmez.
- Koşullar, aralarında Android'in metin boyutu, dili, karanlık modu, kontrastı, döndürme kilidi ve Wi-Fi'ı, bir istemci sunucuyu öldürdüğünde de olduğu gibi geri gelir, `simulator` `shutdown` da önce onları geri koyar.
- Bir simülatörün ilk dokunuşu artık runner'ının başlamasını beklemez; `launch_app`, `open_link`, `type_text` ve `list_devices` daha çabuk yanıt verir.
- `logs` çöken bir Android uygulamasının ölürken yazdığını okur, `crashes` Android'in çıkışlarını cihazın kendi saatine göre, bir simülatörün raporlarını da yalnızca o simülatörünkiler olarak okur, Android ajanı da eski build'lerinin ve kayıtlarının cihazda bıraktığını temizler.
- Xcode'un araçları geride bir şey bırakmaz: bir runner'dan ya da bir kayıttan sonra `DTServiceHub`, geçici klasörde `instruments*.ktrace`, eski kaynaklardan bir runner build'i, bir kişinin kapattığı bir simülatörü yeniden başlatan bir şey kalmaz.
- `scroll_to` bir simülatörde artık satırını geçip gitmez, `perf_scroll` da bir liste hareket ettikçe yeni satırlara devam eder; önceden listenin sonunu geçen bir tur akıcı okunuyordu.
- Ölçümler daha çok cihazda doğru okunur: HyperOS'lu bir Xiaomi'nin kareleri bir kez sayılır, bir iPhone'un CPU payı da enstrümanın kendi okumasıdır.
- Bir Samsung'da düz metne bir dokunuş artık 3 s'sini beklemez, kenar paneli de artık bir uyarı sanılmaz.
- Android 17 önceki sürümler gibi yönetilir: öldürülen bir ajanın basılı bıraktığı bir parmak artık her dokunuşu engellemez, kimlik bilgisi istemi de bir parola olarak okunur.

### Güvenlik

- Sistemin güç, acil durum ya da silme denetimlerine bir girdi, herhangi bir araçtan, `steps`'ten ya da yeniden oynatılan bir akıştan, önce kişiye sorar: Android'in güç menüsü, her dilde iOS'un kapatma ekranı ve Denetim Merkezi, Ayarlar'ın sıfırlamaları ve güç tuşuna 5 s içinde üçüncü basış. Bunların sorulmadan gitmesine yalnızca `--allow-power virtual|all` izin verir, `--allow-data-loss` değil.
- Arama yapmak da sorar: bir `tel:`, `telprompt:`, `facetime:` ya da `facetime-audio:` bağlantısı, bir telefon uygulamasında ya da Android'in kendi varsayılan çeviricisinde bir dokunuş, tuş ya da metin, iOS'un bir uyarı ya da bir sheet olarak gösterdiği arama isteminin bir düğmesi.
- Koruma, ekranı değiştirmiş ya da yolda başarısız olmuş olabilecek bir girdiden sonra ve aynı cihaza başka bir istemcinin girdisinden sonra ekranı yeniden okur, değerlendiremediği hiçbir şeyi göndermez. Bir iPhone'un `inspector` `press`'i de ondan geçer: her basış sorar, `--allow-apps` ya da `--no-home` altında da reddedilir.
- Veri kaybettiren iş, istemcinin kendi sorusuyla, önce kişiye sorar: `app uninstall`, `clear`, `replace_data` ve `revoke`, bir iPhone'da `grant` ve `device_setting` `keychain`. Bir hayır hiçbir şey yaptırmaz, yanıt da bir kişinin reddettiğini asla söylemez, çünkü bir istemci kendi kendine yanıt verebilir.
- İstemcinin soramadığı yerde ve `--http` üzerinden her zaman, kişi sunucuyu `--allow-data-loss` ya da `--allow-power` ile başlatmadıysa bunlar reddedilir. Komut satırı kendi terminalinde sorar ya da `--yes` alır; hiçbir MCP reddi onu anmaz.
- `--allow-apps` yalnızca bir aracın argümanlarını değil, her girdiyi tutar: izin verilen bir uygulamanın dışına düşecek bir dokunuş, tuş ya da metin reddedilir, `open_link` ve `app install` de yalnızca izin verilen bir uygulamaya, Ayarlar'a da yalnızca kimliği listedeyken ulaşır.
- `--no-home` Ayarlar'ı her yoldan tutar, aralarında `open_link`, ona bir bağlantı, `launch_app` ve bir `perf_` ölçümü. Boş verilen ya da boş metne uyan bir izin listesi başlangıçta reddedilir, `--allow-devices` altında da `simulator` `create` kapalıdır.
- Loglar, istekler ve konsol satırları daha çok kimlik bilgisini gizler, aralarında bir sorgudaki bir token, bir `Authorization` ya da `Cookie` başlığının tamamı, bir JWT ve bir bağlantıdaki bir parola.
- Bir iPhone'da ya da bir simülatörde yazılan hiçbir dosyada kalmaz: XCTest'in sonuç paketleri her tuşu tutuyordu, bu yüzden eskilerini silin, `~/Library/Developer/Xcode/DerivedData/temporary-*`.
- `react_native` Metro'yu yalnızca bu Mac'te çağırır, `webview` bir sayfanın soketini yalnızca sorduğu DevTools portunda açar, ikisi de hiçbir yönlendirmeyi izlemez.
- Bir sunucudaki `flow run` sunucunun ortamından hiçbir değer almaz, `flow save` ve `flow export` yalnızca sunucunun klasörüne ya da durum klasörüne yazar, tutulan bir çalıştırmanın `compile`'ı da bir cihaza yalnızca `speed`, `speed-profile` ya da `verify` olarak ulaşır.
- Bir pencere, bir kişi içine tıklayana kadar bir cihaza hiçbir şey geçirmez.
- Bir güvenlik açığını [SECURITY.tr.md](SECURITY.tr.md) dosyasının söylediği gibi gizlice bildirin.

## 0.6.0

Dört cihaz türünün hepsinde birlikte çalıştırılan ilk sürüm: bir emülatör, bir simülatör, bir Android telefon ve bir iPhone.

Paralel dallar birlikte çalıştırıldığında bulunanlar:

- İki fixture da derlenmiyordu: iki dal da birer ağ ekranı eklemişti. Artık her birinde tek bir ekran var.
- Animasyonlar kapalıyken `moving` her yanıtta true okunuyordu, çünkü sistemin yanıtı yalnızca henüz gelmemişti.
- `--animations off` ile `device_setting animations` birbirinin üstüne geri yükleme yapabiliyordu: ölçeklerin eski değerini bir seferde yalnızca biri tutar. `reduce_motion` da varken önce en yenisi geri konur.
- Android'de `perf_snapshot` `also: energy` artık pil geçmişini sıfırlamıyor: bir aralık, son şarjdan bu yana tutulan sayımın ne kadar arttığıdır.
- iPhone: karanlık mod ve hareketi azaltma boş ya da bir nesne olarak okunuyordu, bu yüzden bir geri yükleme hiçbir şeyi geri koymuyordu; `crashes` her zaman reddediyordu, çünkü `devicectl` klasörü kopyalarken alamadığı bir dosyada (`19:24.spindump.txt`) durur; raporlar artık tek tek kopyalanır.
- iPhone: okunamayan bir imzalama profili iç hata vermez, okunamadığını söyler; `record` bu telefonun kayıt yeteneği olmadığını ve ne yapılacağını söyler.
- Kilitli bir simülatör kilit durumu üzerinden açılır: kilit altındaki bir okuma runner'ı 15 s bekletiyordu.
- Bir uygulama seçiliyken önde başka biri varsa yanıt 0 öğe değil, önde olanı gösterir.
- Xiaomi'nin kaybolan ilk dokunuşu bulundu: ekranı 60 s sonra kendiliğinden kapanır ve uyandırıldıktan sonra uygulama, dokunuş alabilmeden önce ekranda okunur (14 dokunuştan 6'sı kayboldu, uyanmadan 1,5 s sonrasına kadar). Host artık odağın sabit kalmasını bekler (15'te 0) ve ajan karanlık bir ekrandaki dokunuşu reddeder, böylece host önce ekranı uyandırır. Uzun bir ölçüm de telefonu uyandırır: karanlık bir telefon hiçbir uygulama başlatmaz ve `am start` `UNKNOWN (0)` okur.
- Bir simülatörün panosu Mac'ten ayarlanır: runner'ın kendi çağrısı onu zaman zaman 15 s bekletiyordu.
- Enerji, Android 16'nın, parçaları sonraki satırda gelen satırını okur.
- İçinde hiçbir şey olmayan bir paket trace'i "0 of 0" değil, bunu söyler: Android 16'lı bir Xiaomi'de kaynak hiçbir uygulama için hiçbir şey kaydetmez.
- Bir web sayfasında ağacın id'siyle tuttuğu bir öğe, ağaçta eksikmiş gibi yeniden listelenmez.
- `app install` telefonu uyandırır ve kimse yanıtlamadığında HyperOS'un ekrandaki sorusunu adlandırır.
- `app install`, başlattığı kurulum sırasında telefonun sorularını kendisi yanıtlar ve bunu yanıtında ve `report`'ta söyler: bir Xiaomi'nin USB kurulum sorusuna, dosyadaki uygulama için ve hatırla kutusuna dokunmadan evet; Play Protect'in uygulamayı Google'a gönderme sorusuna her zaman hayır. Sunucu `--accept-install-warnings` ile çalışmıyorsa bir Play Protect uyarısına dokunulmaz, aktarılır. `--no-install-consent` bunların hepsini kapatır. O soruya daha önce yapılan dokunuşlar kayboluyordu, çünkü soru, düğmeleri son yerlerinde zaten okunmuşken yukarı kayar: bir dokunuş hiçbir şey yapmadı ya da iletişim kutusunun üstüne düştü, bu da kurulumu iptal eder. Soru açılırken zaman aşımına uğrayan bir ekran da onu kaybettirdi. Önceki bir çağrıdan hâlâ açık olan bir soru sonraki kurulumu reddeder, çünkü ona yapılan bir dokunuş o önceki kurulumu yanıtlardı.
- Çekilen bir kayıt videonun yanında değil, durum klasöründe bekler.
- Yanıtlar: aynı sözcükleri taşıyan bir kontrol ve kendi metni tek bir hedeftir; bir başlatma ya da bulmuş bir kaydırma "no change seen" taşımaz; retlerde dolgu sözler ve hat metodunun adı yoktur; iOS'ta klavye yokken yazılan tuşlar Android'deki gibi reddedilir.

- Kanıt ve erişim, yeni bir bağımlılık olmadan. Her yanıt bir cihazın neyi yapamadığını ve nedenini söyler.
- `record`: Android'de (hiçbir bağımlılık olmadan birleştirilen `screenrecord` parçaları), simülatörlerde (`simctl`) ve iPhone'larda (`devicectl`, henüz birinde çalıştırılmadı) ekran videosu. Kendi sürecinden uzun yaşar, cihaz başına bir tane. `stop` dosyayı okur: oynatılamayan bir dosya bir rettir.
- `report`: `index.html` içeren bir klasör: adımlar, her birinden sonra ekran ve bir görüntü, video, loglar, çökmeler, ölçümler. Gizli değerler gizlenir, bir öğenin gizli bir değer tuttuğu yerde görüntülerin üstü boyanır, ağdan hiçbir şey yüklenmez.
- `network`: bir uygulamanın trafiğinin sınırlı bir listesi; sizin çalıştırdığınız bir proxy (Android'de `http_proxy`, geri konur; simülatörde Mac'inki; Proxyman'in dışa aktarımından ya da bir HAR dosyasından okunur), simülatörde enjekte edilen bir `NSURLProtocol`, Android'de `dumpsys netstats` ve Perfetto'nun paketleri üzerinden. `paths` her birinin neyi gördüğünü söyler ve hiçbir sertifika kurulmaz.
- `webview`: sayfalar, öğeler halinde DOM, tıklama ve betikler; Android'de DevTools, simülatörde Safari'nin inspector soketi üzerinden. `screen` bir web görünümünün öğelerini `web` olarak işaretler ve erişilebilirlik ağacının tutmadıklarını ekler.
- `react_native`: hedefler, JS konsolu ve yeniden yükleme, Metro üzerinden. Flutter'ın Dart VM servisi yapılmadı: burada onu deneyecek bir SDK yok; bkz. README.
- `visual`: bir baseline, tolerans ve maskelerle bir karşılaştırma, bir fark görüntüsü. PNG çözücüsü bir kodlayıcıyla birlikte `core`'a taşınır.
- `device_setting`: `proxy`, `battery` (geri konur), `fold`, `call`, `sms`.
- Katalog bir istemciye hiçbir şey söylemeyeni dışarıda bırakır: her aracın şema URL'sini ve görev ayarını, bir de sunucunun yine de uyguladığı uzunluk sınırlarını. 42 araç, 24.814 karakter.
- Bir cihazın retleri asenkrondur: bir telefonun `push`, `biometric`, `clear` ve `grant` retleri istemciye iç hata olarak ulaşıyordu.
- `action` alan bir işlem, komut satırında onu ilk sözcüğü olarak alır: `appdyno record stop`.

- Akışlar. `flow` bir oturumun yaptığını okunabilir bir dosyaya kaydeder (`start`, `stop`, `save`), onu model olmadan yeniden oynatır (`run`, `--from`, `--param`) ve Maestro YAML'ına aktarır; orada karşılığı olmayanı reddeder. `appdyno test` akışları her `--device` üzerinde sırayla çalıştırır: JUnit, bir başarısızlığın ekran görüntüsü ve ağacı, çıkış kodu 1. Hiç eşleşme olmaması ya da birden çok eşleşme, çalıştırmayı en yakın adaylarla, adımla ve dosyanın satırıyla durdurur; hiçbir şey tahmin edilmez. Parolalar ve `APPDYNO_SECRETS` adlandırılmış parametrelere dönüşür ve hiçbir dosyada yer almaz. Yeni paket: `flows`. `flowsFor(ctx).replay`, her adımı ölçmek için `onStep` alır.
- `scroll_to` liste durduktan sonra yanıt verir: bir simülatörde hemen ardından gelen bir dokunuş sık sık kayboluyordu, çünkü durulma süzülen bir listeyi görmez ve UIKit böyle bir listeye dokunuşu "dur" olarak alır. Ölçüldü: önceden 6'da 3'ü kayboluyordu.
- `ActionOut.settleMs`: işlemden durulmuş ekrana kadar geçen süre, cihazın ölçtüğü gibi.
- Bir retteki en yakın öğeler id'lerine göre de değerlendirilir, böylece yanlış yazılmış bir id komşusunu bulur.

- Cihazı yönetmek. Her işlem bir ref, koordinat ya da seçici alır; `steps` ekranlar boyunca `wait_for`,
  `assert` ve `scroll_to` ile çalışır; `scroll_to`, `assert`, `gesture` (çift dokunma, uzun basma, sürükleme, pinch, serbest plan), `keyboard`,
  `alert` (her sistem uyarısı), `press_key` içinde donanım düğmeleri, `app`, `simulator`, `device_setting`, `clipboard`.
- Paralel ajanlar için cihaz talepleri, daemon olmadan. Aracın değiştirdiği koşullar geri konur.
- Protokol 1.3: ajanın `wait`'i.
- `long_press` ve `pinch` artık `gesture`'ın türleri, `dismiss_alert` artık `alert`, `set_clipboard` da `clipboard`.

- Performans: `packages/perf` her ölçümü bağlamıyla saklar; baseline'lar ve bütçeler `.appdyno/perf/` altında; kapı olarak `perf_compare` ve `appdyno perf compare|baseline|budget`; saklanan bir trace üzerinde `perf_query`; Android'de duruma göre açılış, derleme denetimi ve bir başlangıç trace'iyle, kare istatistikleri, thread'ler, ağ, enerji, çıkışlar, boyut ve heap profilleri; iOS simülatörlerinde isteğe bağlı bir kare probe'u; bir iPhone'da kendi uygulamamızda takılmalar, donmalar ve açılış. Neyin nerede çalıştığı `docs/perf.md`'de.
- Belgeler: yeni kullanıcılar için bir README, CONTRIBUTING, SECURITY ve bir CI workflow'u (lint, tip denetimi, birim testleri, ajan birim testleri).
- iOS simülatörleri dokunuşlarını doğrudan alır ve okumalarını doğrudan yanıtlar: `SimHID` (simülatörün `dtuhidd`'si, Mac'ten) ve `SimAX` (erişilebilirlik anlık görüntüleri, simülatörün içinde); ikisi de ilk kullanımda derlenir ve runner'a karşı denetlenir, reddettikleri her şeyi runner yanıtlar. `docs/protocol.md`, `docs/perf.md`. `appdyno doctor --serial <simulator>` onları bildirir; `APPDYNO_SIM_DIRECT=off|read`.
- Simülatörlerde iki parmaklı hareketler.
- Runner'ın `hello`'su ve `visible` bayrağı artık ekran için `UIScreen`'in 320 x 480'ini almıyor: o çizginin altındaki her şey görünmez olarak işaretleniyordu.
- `launch`, çalışan bir uygulamayı olduğu gibi öne getirir, simülatörde de telefonda da; temiz bir başlangıç için önce onu durdurun.
- iPhone imzalaması kendiliğinden bulunur: telefonu adlandıran, wildcard uygulama kimlikli bir geliştirme profili ve kilidi açık giriş anahtar zincirindeki kimliği. `APPDYNO_IOS_PROFILE` yine önceliklidir; anahtar zinciri ve parola isteğe bağlıdır; `APPDYNO_IOS_TEAM` runner'ı Xcode'un hazırlamasını sağlar.
- iPhone ölçümleri: bellek ve CPU (Activity Monitor), CPU profili ve donmalar (Time Profiler), açılış süresi. Simülatörlerde `perf_profile` Time Profiler'ı kullanır: macOS 27 altında `sample` bir simülatör uygulamasının hiçbir meşgul örneğini görmez. `xctrace` kayıtları aracın kendi "started" bildirimini bekler ve durdurulmaları sınırlıdır.
- Bir telefondaki takılmalar, trace'te hiç kare yokken UNSUPPORTED yanıtını verir, asla "no hitches" değil (iOS 27.0.1'de Xcode 27.1).
- `Device.virtual`: bir iPhone'a artık sanal cihaz denmiyor.
- Başlamakta olan bir runner nereye kadar geldiğini stderr'de söyler.

- Android'de durulma: yalnızca bir şeye karar verilebildiğinde okur (iki ekran arasında ya da bir geçişin yeni penceresinden önce, WMS'in söylediğine göre, hiç okumaz; bir olay sonrakini öne çeker) ve API 34+'ta bir pencerenin kayması sırasında, her yer ve görünürlük durduğunda olacakları gibi bir yanıt (`settle.moving`); sonraki işlem ya da ekran görüntüsü kaymanın sonunu bekler. Bkz. `docs/protocol.md` "Durulma".
- İki ekran arasında yanıtlanan bir işlem ya da okuma artık "0 elements" demez: sonraki ekranı bekler, yoksa `NOT_FOUND` ile başarısız olur.
- Compose `testTag`, resource id'si olmayan bir düğümün id'sidir ve extras'ından okunur: uygulamada değişiklik gerekmez.
- `--animations off` (`APPDYNO_ANIMATIONS=off`): cihazın animasyon ölçekleri oturum boyunca kapalıdır; son host ayrıldığında ya da ajan ölürse bir izleyici süreçle geri gelir; performans ölçümleri için açılır; kapalı bırakılmışsa `doctor --serial` uyarır.
- Modüle göre paketler (`core`, `driver-android`, `driver-apple`, `ops`, `mcp`, `cli`, `appdyno`); import kurallarını bir test zorunlu kılar. Komutlar: `appdyno` (`appdyno mcp` ile) ve `appdyno-mcp`.
- İşlem başına tek tanım: her MCP aracı aynı zamanda bir komuttur (`appdyno screen`, `appdyno long-press --x 1 --y 2`, `--json`, `--out`).
- Cihaz portları ve ölçüm kaynakları: bir ölçümü olmayan cihaz hangisinin eksik olduğunu söyler. `perf_snapshot`, `pssKb` ve `footprintKb` yerine `memoryKb` ve `memoryKind` yanıtını verir.
- Açılırken başarısız olan bir cihaz istemciye iç hata olarak değil, nedeni ve ipucuyla ulaşır.
- iOS runner portunu ve token'ını yeniden okur (`TEST_RUNNER_APPDYNO_*`).
- Gezinme çubuğu soldayken yatay konumda `screen.window` bilinir, böylece oradaki kaydırmalar gerçek ekranı kullanır.
- Erişilebilirlik denetimi (`device.audit()`): iOS'ta runner üzerinden platformun denetimi (`audit`),
  Android'de ise host'un bir ağaç, bir ekran görüntüsü ve her metnin göstermediği karakterler üzerindeki denetimleri
  (düğümlerin gezinme ipuçlarını da getiren `a11y.read`): dokunma hedefleri, metin ve simge kontrastı, adlar, yinelenen adlar, kesilmiş metin.
- Android ağacında bayraklar: erişilebilirlik için önemli değil ve bir ekran okuyucunun tek birim olarak okuduğu.
- Bir simülatör runner olmadan açılır, okur ve dokunuş alır: bir sistem uyarısı, metin girişi, bir görüntü, bir denetim ya da farklı yerlerde bulunan bir kontrol için başlar.
- İlk `launch_app` uygulamayı ajanla ya da yardımcıyla birlikte başlatır. `am start`'ın `Status: timeout`'u bir başarısızlık değildir: 500 yükte hâlâ çizen bir uygulama başlamamış diye reddediliyordu.
- Bir ref'e son yanıtın gösterdiği yerde değil, ekranın onu o an gösterdiği yerde dokunulur: bir uygulama hiçbir işlem olmadan bir şeyleri yerinden oynatabilir.
- Bir yanıtın görüntüsü 60 kalitede 800 px'tir ve bir satırın yerinde onun adını taşıyan bir kontrol durduğunda yanıt o satırı bir kez söyler.
- Yeni bir Android ajanı, öldürülen bir ajanın gitmesini bekler; sistem onu yaklaşık 2 s boyunca UI otomasyonunun sahibi olarak tutar: o anda bir başlangıç `AGENT_CONFLICT` ile reddediliyordu.

Hâlâ açık olanlar:

- `simctl pbcopy` Xcode 27.1'de, yeni bir simülatörde bile hiçbir şey yazmaz, bu yüzden bir simülatörün panosu runner'a bağlıdır; runner'ın çağrısı yüklü bir Mac'te takılabilir: `clipboard` o zaman reddeder ve bunu söyler.
- Bir Xiaomi'de kapı baseline almaz: cihaz yükü 8 sınırının üstünde kalır.
- `network` `packets`, Android 16'lı bir Xiaomi'de hiçbir şey kaydetmez; nedenine bakılmadı. Yanıt bunu söyler.
- iOS 27.0.1'li bir iPhone 13 Pro Max'te `record`: `devicectl`'de böyle bir yetenek yok. Hiçbir telefonda çalıştığı görülmedi.
- HyperOS'un kurulum sorusu bir kişi gerektirir: bkz. "Bir telefona ulaşmak".

## 0.5.0

- Paketleme: `scripts/install.sh` MCP sunucusunu ve `appdyno` komutunu bu
  kopyadan kurar; paket önceden derlenmiş Android ajanını ve iOS runner'ın kaynaklarını taşır (build olmayan yerde
  ilk kullanımda bir kez derlenir). Her parça için tek sürüm, bir testle denetlenir.
- `appdyno doctor`: Android SDK ve adb, Xcode, runner build'leri, iPhone imzalaması ve
  bağlı cihazlar (adb, açık simülatörler, USB üzerinden iPhone'lar).
- iOS: durulma sırasında çıkan bir sistem uyarısı ya da sheet, animasyonla girerken meşgul sayılır; bu sayede
  XCTest'in olay sentezleyicisi üzerinden dokunuş varsayılandır (bir telefonda XCUI'nin dokunuşunun yaklaşık
  yarısı kadar sürer; `APPDYNO_FAST_TAP=0` onu kapatır).
- iOS runner simülatörde ve telefonda simgesiyle "appdyno" olarak görünür.
- adb istemcisi her kesintiden sonra adb sunucusunu yeniden başlatır (çağrılar arasında başka bir aracın `adb kill-server`'ı
  zararsızdır).

## 0.4.0 — gerçek iPhone

- USB üzerinden bir iPhone'da runner: bir geliştirme profili için yeniden imzalanır (bundle id'ler profilden,
  kimlik yalnızca kilidi açılmış bir anahtar zincirinden), telefonda o id altında başka bir build varsa
  kurulur, xcodebuild ile başlatılır, Mac'in USB çoklayıcısı üzerinden ona ulaşılır.
- Telefonda uygulamalar ve bağlantılar devicectl üzerinden; metin tuş olarak (runner orada panoya
  ulaşamaz).
- Telefonda animasyon takılmaları Xcode'un trace aracı üzerinden; simülatörde sızıntılarıyla birlikte bir bellek
  grafiği; MCP'deki perf_trace ve perf_heap iOS'ta yanıt verir.

## 0.3.0 — iOS simülatörü

- Runner: protokolü bir loopback portunda sunan bir UI testi; XCUI'nin boşta beklemeleri kapalıyken public
  anlık görüntüler (tek bir shim, public yedek); önce yapıştıran yazma; yalnızca okumalardan durulma.
- Mac'ten simülatör performansı: bellek, CPU, açılış, CPU profili (uygulamanın kendi fonksiyonları meşgul
  süreye göre sıralanır).
- MCP: simülatörler id ile listelenir ve yönetilir.

## 0.2.0 — Android, sağlamlaştırılmış

- Durulma: tepki veremeyen bir şeye dokunuş 80 ms sonra durulur; yüklü bir cihazda bekleme süresi uzar
  (yavaş okumalar, geç uyanmalar); durgunluk yalnızca bir okumanın başlangıcına kadar kanıtlanır.
- Doğruluk testleriyle performans araçları: kareler, kare zaman çizelgesi, bellek, CPU, açılış, CPU profili, heap dökümü.
- Her araçta çıktı şemaları ve annotation'lar; gecikme geçmişi ve gerileme kapısıyla yerel CI.
- Gerçek Android telefonlar: enjeksiyon izni, yazma, sahte konum (gps, network, fused), yeniden bağlanma,
  kapalı ekran ve kilit ekranı.

## 0.1.0 — Android emülatörü

- Cihazdaki ajan (shell kullanıcısı, UI otomasyonu), hat protokolü, host kütüphanesi ve işlem yapıp okuyan
  yanıtları ve yerel bir politikası olan MCP sunucusu.
