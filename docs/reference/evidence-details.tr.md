# Kanıt, web görünümleri ve tasarım denetimleri ayrıntılı: nasıl çalışırlar

[English](evidence-details.md)

Bir kaydı, raporu, web görünümü aracını ya da tasarım denetimini değiştirenler için: her biri nasıl çalışır, sınırları nereden gelir.

Kullanmak için [Kanıt](../guides/evidence.tr.md), [Bir ekranı karşılaştırma](../guides/compare-a-screen.tr.md) ya da [Web görünümleri](web-views.tr.md) sayfasını okuyun.

## Video

`record_session`, `kind` olarak `video` ve `action` olarak `start` (`file`, `maxSeconds`, varsayılan 1.800) ve `stop` alır; cihaz başına bir kayıt. Kayıt,
onu başlatan süreçten uzun yaşar; bu yüzden `appdyno record-session video start` ve `appdyno record-session video stop` iki ayrı komut olarak çalışır. Bir oturumun
sonu, oturumun çalışır bıraktığı bir kaydı durdurur. `appdyno test --video` bir çalıştırmanın her dosyasını kaydeder: bkz. [Bir çalıştırmanın raporu](flow-runs.tr.md#bir-çalıştırma-ne-bırakır).

Bir kayıt çalışırken gelen bir `start` `DEVICE_CLAIMED` ile reddedilir ve ipucu o kaydın nasıl bittiğini söyler. Kendiliğinden, `maxSeconds`'ında ya da kaydedicisi gidince biten bir kayıt hiçbir şeyi tutmaz: sonraki `start` onun dosyasını `stop`'un yapacağı gibi saklar ve yanıtı kaydın ne zaman bittiğini ve dosyanın nerede olduğunu söyler. Bir timeline'ın ya da flight recorder'ın başlangıcı da aynısını yapar; onlarınki ise onlar çalıştıkça reddedilir. `appdyno test --video` da böyle birini saklar, sonra denemelerini kaydeder; hâlâ çalışan birine dokunmaz ve hiçbirini kaydetmez.

`stop` dosyayı okur; oynatılamayan bir dosya nedenini söyleyen bir rettir (bitmeden öldürülen bir kaydedici hiç
index bırakmaz). Yanıt dosyanın ne kadar oynadığını, karelerini ve boyutunu verir. `stop`'a verilen bir `file` videonun gideceği yerdir; kayıt bitmeden önce `start`'taki gibi denetlenir.

|           | nasıl                                                      | bilinmesi gerekenler                                                                                                                                                                                                                                                    |
| --------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android   | cihazda `screenrecord`, çalıştırma başına 3 dakika, 4 Mbps | çalıştırmalar, kareleri kopyalanarak, hiçbir bağımlılık olmadan tek bir videoda birleştirilir; her birleşme noktasında bir an kaybolur. Bir kodlayıcı değişikliğinin birleştirilemez yaptığı çalıştırmalar `name-1.mp4`, `name-2.mp4` olarak kalır ve yanıt bunu söyler |
| simulator | `simctl io recordVideo --codec=h264`, bir QuickTime `.mov` | bir kare yalnızca ekran değiştiğinde yazılır, bu yüzden durgun bir ekran az kare verir; yanıtın verdiği süre, dosyanın son karesinin ötesine kadar ne kadar oynadığıdır                                                                                                 |
| iPhone    | kendi yayını, ikinci bir kodlama olmadan bir filme         | telefonun kendi boyutunda HEVC 4:4:4, bir anahtar kareden itibaren; yayını olmayan bir build `devicectl device capture screen-record` kullanır, bunu her telefon sunmaz                                                                                                 |

## Rapor

`record_session` `report` `start` (`dir`, henüz `index.html` tutmayan bir klasör) o andan itibaren her çağrıyı saklar: argümanlarını, yanıtını ve düz bir okuma olmayan her şeyden sonra
ekranı ve onun bir görüntüsünü (bir zaman çizelgesi çalışırken değil: onun videosu her ekranı tutar). `stop` o klasöre, bu arada kaydedilen videoyla, uygulamanın loguyla, crash'leriyle
ve alınan ölçümlerle birlikte `index.html` yazar. Bir oturumun sonu da yazar. `write` onu herhangi bir anda yazar; `start` olmadan ise ekranın
o anki halinin raporudur.

Probe ile bir yakalama çalışırken her adım, eylemlerinin başlattığı istekleri id, yöntem, host ve yolla ve her birinin nasıl bittiğiyle, adımı çalıştıran sunucunun sakladığı gibi listeler.

Sayfa hiçbir şey yüklemez: betiği yoktur, içerik politikası yalnızca dosyalardan resim ve videoya izin verir ve sayfa yalnızca kendi klasöründekileri adlandırır. Listelenen gizli değerler ve
kimlik bilgisine benzeyen her şey bütün metinlerde gizlenir. Yazılan metin ve bir şeyi adlandırdığı bilinmeyen her argüman uzunluğuyla gösterilir. Bir öğenin gizli bir değer tuttuğu ya da
parola alanı olduğu yerde görüntünün üstü boyanır; üstü boyanamıyorsa görüntü dışarıda bırakılır. Arkasında öğe olmadan çizilen metin ayırt edilemez ve bir videonun üstü boyanmaz.

Sayfanın başı, bir test çalıştırmasınınki gibi, klasörün ne tuttuğunu söyler; klasörü birine göndermeden önce onu okuyun: önce video,
çünkü üstü boyanmaz, sonra görüntüler ve kaçında bir şeyin üstünün boyandığı, gizli değerleri gizlenmiş metin olarak ekranlar, log ve crash
raporları, ve boyut. `write` ve `stop` yanıtı aynı sayıları `contents` içinde verir.

`repro.flow` tutan bir klasöre, Reproduce a bug hedefinin yaptığı gibi, yazılan rapor yeniden üretmenin sayfasıdır: ne olduğu tek satırda (klasör başladığından beri uygulamanın ilk crash'i ya da flight recorder'ın tuttuğu), `replay/` altındaki yeniden oynatmanın ne gösterdiği, cihaz ve build, onu yeniden çalıştıran komut, yeniden oynatmanın çalıştırdığı gibi adımlar, sırları yeniden oynatmanın gizlediği gibi gizli, listelenmiş olan da flow'un bildirdiği de, yeniden oynatmanın hiç varmadığı bir adım da metinleri gizli olarak, flight recorder'ın sayfaları, ve klasör başladığından beri log ve crash'ler. Yanındaki `run.json`, bütün klasör sayılmış olarak yeniden oynatmanın kaydıdır; böylece `appdyno test share` ve `appdyno test comment` klasörü bir çalıştırmanınki gibi alır. Her `write` onu yeniden yazar. Bir flight recorder çalışırken `dir` vermeyen bir `write` son saniyelerin bir sayfasını tutar, bir `dir` adlandıran `write` ise raporu oraya yazar. `record_session` `flight` `write` bu oturumun çalıştırdığı kaydedicinin bir sayfasını, adını verdiği `dir` içinde, yoksa `start`'ının koyduğu yerde tutar; burada çalışan yoksa, bir rapor yazmak yerine bunu ve başka bir sürecin çalıştırıp çalıştırmadığını söyler.

## Zaman çizelgesi

`record_session` `timeline` `start`, ardından yolculuk, ardından `record_session` `timeline` `stop`, raporun yanına `timeline.html` yazar: video, dokunuşlar, kareler, istekler, log ve bellek tek bir saatte, gönderilebilecek tek bir dosyada. `record_session` `flight` `start`, bir uygulamanın son saniyelerini tutar ve bir crash'te ya da takılmada kaydeder. Terminalden: `appdyno timeline` ve `appdyno flight`; `--dir` yazdıkları klasörü adlandırır. Bkz. performans başvurusunda [Tek bir zaman çizelgesi](perf.tr.md#tek-bir-zaman-çizelgesi); dosyayı göndermeden önce içinde ne olduğunu da orada söyler.

## Bir sorun raporu

`record_session` `kind: bug`, `action: write`, bir issue açmadan önce okunacak bir Markdown dosyası yazar: appdyno'nun ve Node'un sürümleri, host, cihazın modeli ve bir oturum onu açmışsa sistemi, cihazdaki son 20 çağrı aracıyla birlikte, her biri ne kadar sürdüğüyle ve başarısız olduysa hata kodu ve ipucuyla, cihazlara ne olduğunun son 40 satırı ve `appdyno doctor`'un satırları. Hiçbir çağrının argümanlarını ve hiçbir ekran metnini tutmaz: bir ipucunun tırnak içindeki sözcükleri çıkarılır, ekranı alıntılayabilen bir çağrı mesajı ise hiç tutulmaz. Sırlar bir log'daki gibi gizlenir, her cihazın seri numarası ve kimliği `<device>`, bir kişinin bir simulator'a verdiği ad `<name>` olarak okunur, bir ev klasörünün altındaki bir yol `~` ile başlar. Cihazlara ne olduğunu Mac uygulaması ve bir cihazın penceresi appdyno'nun durum klasöründeki `devices.log`'da tutar, en çok 600 KB: bir cihaz ne zaman listeye geldi, canlı oldu, bir kişiyi bekledi, yeniden denedi, neden durdu ve listeden ne zaman çıktı, bu Mac ne zaman uyudu ve uyandı. Raporda her cihaz bir numaradır. Rapor o klasördeki `bug-reports`'a ya da `dir`'e yazılır; yanıt dosyayı ve başlığı doldurulmuş yeni bir issue açan bir bağlantıyı verir. Hiçbir şey gönderilmez: hiçbir çağrı bağlantıyı açmaz ya da bir şey göndermez, issue'ya giren de sizin oraya yapıştırdığınızdır. Hiçbir cihaz seçilmemişken de yazılır. Terminalden: `appdyno record-session bug write`. Mac uygulamasında Yardım, Bir Sorun Bildir aynı raporu Kopyala ve GitHub'ı Aç ile gösterir.

## Dashboard

```sh
appdyno perf survey --app A [--device S]               # o cihazdaki her ölçüm sırayla, sonra sayfa
appdyno perf dashboard [--app A] [--out dir] [--open]  # yalnızca sayfa, saklananlardan
```

Bir uygulamanın bütün cihazlarınızdaki performansı tek sayfada: neyin dikkat gerektirdiği, Google Play'in yavaş ya da donmuş oturum sayacağı şey (burada tek bir oturum, kullanıcılar arasında bir oran değil), cihaza göre her ölçüm (en yeni değeri; bir tahminse ya da gürültü altında alındıysa işaretli, ya da o cihazın onu neden okuyamadığı) ve her birinin baseline bandı ve bütçesiyle eğilimi.

Bir emulator'ın ya da simulator'ın sayılarının bu Mac'e göre olduğunu ve gerçek kare hızlarının, donmuş karelerin, takılmaların ve enerjinin bir telefon gerektirdiğini söyler. Bir sayı bir cihazda başka bir şey anlatıyorsa neyi anlattığını söyler: bir simulator'ın kareleri ana thread'in temposudur, enerjisi de bu Mac'inkidir. Bir uygulama için hiçbir telefon ölçülmemişse bunun komutunu verir.

Sayfa `<measurements dir>/dashboard/index.html` dosyasıdır, saklanan her çalıştırmadan sonra yeniden yazılır ve açık bir sayfa kendini yeniden yükler. Sunucu yoktur: betiği olmayan, hiçbir şey yüklemeyen tek bir dosya. `action: dashboard` ile `compare_performance` de onu yazar, Mac uygulamasındaki **Gösterge Panelini Aç** da onu açar. Bkz. performans başvurusunda [Dashboard](perf.tr.md#dashboard).

Okunacak başka şeyler, her biri [performans başvurusunda](perf.tr.md):

- `measure_performance snapshot` `also: surface`, `gfxinfo`'nun hiç görmediği bir `SurfaceView`'un ya da bir oyunun karelerini Google Play'in yavaş oturumlarına karşı okur.
- `baselineProfile: true` ile `measure_performance launch`, bir Android release build'i için Baseline Profile'ının APK'da olup olmadığını, uygulanıp uygulanmadığını ve onunla ve onsuz cold launch'larda ne kazandırdığını söyler: [Bir Baseline Profile](perf.tr.md#bir-baseline-profile).
- `measure_performance snapshot` `also: battery`, bir Android uygulamasının pil sinyallerini verir: etikete göre wake lock'lar, uyanmalar ve job'lar; güç modeli olmadan.
- `measure_performance snapshot` `also: anonMemory`, belleğini Google Play'in değerlendirdiği haliyle verir: süreç durumuna göre anon RSS ve swap, bir de bitmap'ler.
- `measure_performance snapshot` `also: startInfo`, Android 15'ten itibaren uygulamanın en son neden başladığını söyler.
- `measure_performance frames`, yavaş karelerin ve donmaların neden yavaş olduğunu söyler.
- `compare_performance` `action: functions`, iki profil arasında hangi fonksiyonların değiştiğini söyler.

## Ağ

`capture_network` `paths`, her yolun bu cihazda neyi gördüğünü, görmüyorsa nedenini söyler. `start` uygulama için en iyisini ya da `via` ile adı verileni seçer; `read` ve `stop` sınırlı bir liste verir.

| yol       | nerede                                                                                                                                                                                                               | ne görür                                                                                                                                                                                                                                                                               | gövdeler                                                                                              |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `proxy`   | Android: `settings put global http_proxy`, bu Mac'teki bir proxy için `adb reverse` üzerinden; `stop`'ta ya da oturumun sonunda eski haline döner. Simulator: Mac'in proxy'sini izler ve bu araç bunu değiştirmez    | sistem proxy'sini kullanan bir uygulamanın her HTTP isteği; HTTPS için, proxy'niz şifresini çözmedikçe yalnızca host                                                                                                                                                                   | yalnızca proxy'nin dışa aktarımında, yalnızca şifresini çözdüğü yerde                                 |
| `probe`   | simulator: uygulamaya enjekte edilen bir `NSURLProtocol`; uygulama yeniden başlar. Android 14+, debuggable bir build: uygulama yeniden başlarken ona yüklenen, isteklerini appdyno'nun proxy'sine gönderen bir sınıf | URLSession istekleri: method, URL, durum, süre, boyut. Arka plan oturumları, `WKWebView` ya da `Network.framework` değil. Android: sistemin proxy'sine soran istemcilerin istekleri, `HttpURLConnection` ve OkHttp gibi                                                                | `bodies` ile: başlıklar ve metin gövdeleri, her biri 4 MB'a kadar                                     |
| `bytes`   | Android: `dumpsys netstats`                                                                                                                                                                                          | bir uygulamanın baytları ve paketleri; loopback değil                                                                                                                                                                                                                                  | hayır                                                                                                 |
| `packets` | Android 14+: Perfetto'nun `android.network_packets`'i                                                                                                                                                                | bir uygulamanın paketleri, uzak porta ve yöne göre, `stop`'ta okunur                                                                                                                                                                                                                   | hayır                                                                                                 |
| `trace`   | iPhone, geliştirme için imzalanmış bir uygulama (`get-task-allow`): Instruments'ın HTTP Traffic'i, uygulama kaydın altında yeniden açılır                                                                            | URLSession istekleri: method, URL, durum, süre, boyut ve kendi bağlantısının aşamaları; başarısız bir isteğin başarısız olduğu söylenir, nedeni değil. Bir web view'ınkiler ve `Network.framework`'ünkiler değil. `stop`'ta okunur; bu yaklaşık bir dakika sürer ve uygulamayı kapatır | `bodies` ile: başlıklar ve metin gövdeleri, her biri 4 MB'a kadar, `save`'in `stop`'ta yazdığı HAR'da |

`proxy` verilmeden, hiçbir proxy'de olmayan bir Android cihazında `start`, appdyno'nun kendi proxy'sini bu Mac'te çalıştırır ve cihazı `stop`'a kadar ona yöneltir: her uygulamanın HTTP'sini bütünüyle, HTTPS'i de uygulamanın yakalamanın kendi CA'sına güvendiği yerde bütünüyle, güvenmediği yerde, uygulamanın reddi bunu söylediğinde, o host'a ikinci bağlantısından itibaren host'uyla okur. `read`, `bodies`, `mock`, `throttle` ve `check`'i probe'unkilerdir, aynı kurallar aynı istekleri alır; `fail=`'in yedi sözcüğü de aynıdır. Her birinin ne yaptığı ve neyi görmediği için [appdyno'nun ağ proxy'si](network-sources.tr.md#appdynonun-ağ-proxysi), neyi okuyabildiği için [SECURITY.tr.md](../../SECURITY.tr.md) bölümüne bakın.

Aksi halde proxy sizin çalıştırdığınız bir proxy'dir. `read` onun gördüklerini bir dosyadan listeler: `har`, yani HAR olarak dışa aktarılmış,
her proxy uygulamasının yazdığı oturumu. Bir liste, `start`'tan bu yana herhangi bir istemciden proxy'den geçeni tutar. HTTPS'i
bir proxy üzerinden görmek için cihaz onun CA'sına güvenir: `set_device` `certificate` oraya bir tane koyar
ve geri alır ([Bir cihazın güvendiği CA](device-settings.tr.md#bir-cihazın-güvendiği-ca)). Bir iPhone'un proxy'si Wi-Fi ayarlarındadır: onda `har` ile `read` vardır, bir başlatma onu orada ayarlayınca, Mac uygulaması onu bir QR ile eşleştirince, ya da sunucu `--proxy-address` ve iPhone'un adresi olan `--proxy-client` ile başlatıldıysa ve bir kişi iPhone'u oraya yönelttiyse appdyno'nun kendi proxy'si de.

Probe listelemekten fazlasını yapar. Bütün isteklerinin bir `read` çağrısı katlanmış gelir: önce başarısız olanlar, her host bir kez, birkaç kez istenen bir yol tek satırda, görseller sayılmış olarak; `contains`, `method` ya da `status` her isteğe kendi satırını verir, `after` bir kimlikten sonra yeni olanı, `id` ise oturumun ölçtükleriyle birlikte tek bir isteğin tamamını. Başlamış ve bitmemiş bir istek listenin ardından `in flight` olarak durur. `save` yakalamayı, bir yanıt gibi temizlenmiş olarak HAR 1.2 biçiminde yazar. `mock`, eşleştikleri istekleri yanıtlayan, başarısız kılan, geciktiren ya da başka yere gönderen kurallar koyar ya da birini kimliğiyle değiştirir; `throttle` ise uygulamanın isteklerini yavaşlatır; ikisi de yakalamayla birlikte biter. `check`, bir flow'un `request` adımı gibi, uyan bir isteği bekler. Bir simulator'da probe içindeyken uygulamanın bir sunucunun sertifikasına ilişkin kendi denetimi (pinning) sorulmaz, bu yüzden uygulamanın reddedeceği bir sunucu geçirilir. Android'de uygulamanın kendi denetimleri kalır ve kendi bir pin'i isteği başarısız kılar: [Bir Android uygulamasında probe](network-sources.tr.md#bir-android-uygulamasında-probe), neye mal olduğunu ve neyi görmediğini söyler.

Bir cihazda aynı anda bir yakalama çalışır: biri çalışırken gelen bir `start` `DEVICE_CLAIMED` ile reddedilir ve onu `stop` bitirir. Bir paket trace'i 10 dakika sonra kendiliğinden biter ve gördüklerini `stop` için saklar: ondan sonra gelen bir `start` onu `stop`'un yapacağı gibi okur, gördüklerini yanıtında söyler ve yenisini başlatır.

## Web görünümleri

`inspect_app`: `web_pages`, `web_elements` (erişilebilirlik ağacının okuyamadığı yeri okumak için dokunma koordinatlarındaki DOM), `web_click` (bir CSS
seçicisi), `web_eval` (bir betik), `web_measure` (bir CSS seçicisi: adlandırdıkları, en çok 5). Android'de, hata ayıklanabilir bir uygulamanın `webview_devtools_remote_<pid>` soketiyle
`adb forward` üzerinden DevTools protokolünü konuşur. Simulator'da Safari'nin Web Inspector'ının kullandığı soketle konuşur; iOS 16.4'ten itibaren bir sayfa yalnızca uygulama
`isInspectable` ayarladıysa görünür. Bir iPhone'a bu yolla ulaşılmaz. Bir simulator'ın denetçisine açılan tek bir bağlantı bir çağrıya ve ardından gelen bir dakikadaki çağrılara hizmet eder, çünkü denetçi yeni bir bağlantıya ancak öncekinin kapanmasından 10 s kadar sonra hizmet eder; yeni bir bağlantı denetçi ne kadar sürerse, 15 s'ye kadar ve bir kez de yeni bir bağlantıda beklenir, zaman aşımı da denetçiyi anar. Komut satırında her çağrı ayrı bir süreçtir, bu yüzden öncekinden 10 s içinde yapılan bir çağrı bu 10 s'ye kadar sürebilir. Bir simulator'da `web_pages`, her sayfanın kendi belgesinin söylediğine göre görünen sekmeyi `(showing)` diye işaretler, `inspect_app` ve `read_screen` de onu okur; Android'de her sayfayı bir kez listeler. Denetlenecek sayfa yokken, yüklenmekte olan bir sayfanın yüklenince listelendiğini ve yeniden sormayı söyler.

`web_measure`, seçicinin adlandırdığı her öğe için kenar boşluğu (margin), kenarlık (border), dolgu (padding) ve içerik kutularını sayfanın CSS piksellerinde verir; web görünümü ekranda görünüyorsa dokunma birimlerinde de verir, böylece bir ölçümün ardından dokunulabilir. Öğenin yazıldığı haliyle `style` özniteliğini ve hesaplanmış stilinin bir satırını verir: `display`, `position`, `box-sizing`, `font-weight`, `line-height`, `background-color`, `opacity`, `z-index`, `overflow`, `transform` ve bir flex ya da grid kutusunun kendi özellikleri, her biri yalnızca varsayılanından farklıysa; `width`, `height`, `font-family`, `font-size` ve `color` her zaman, motorun çözümlenmiş verdiği haliyle; `margin`, `padding` ve `border` bir kenarı 0 değilse. Çizilmeyen bir öğenin, `display: none` olan gibi, kutusu yoktur. 5'ten fazlası için seçicinin kaç tane daha adlandırdığını söyler. Başka bir özellik bir `web_eval` uzaklıktadır, cevabın son satırının söylediği gibi. Hiçbir öğenin değerini okumaz. Dönüştürülmüş bir öğe, `transform`'u söylenerek çiziminin kutularını alır; iki satıra yayılan satır içi bir öğe onları kapsayan kutuyu alır.

`read_screen`, bir web görünümünün gösterdiğini `web` olarak işaretler ve sayfanın tutup erişilebilirlik ağacının tutmadığını koordinatlar ve
seçiciyle ekler; sayfayı en çok 3 s bekler ve okumadan bıraktığında bunu söyler. Hata ayıklanabilir olmayan bir uygulama da web görünümünün erişilebilirliğe söylediğini yine gösterir.

## Flutter

Bir Flutter uygulamasının semantiği erişilebilirlik ağacındadır, bu yüzden `read_screen`, seçiciler ve dokunuşlar onda çalışır, bir release
build'inde de. Bir debug build'in kendi widget'ları `read_screen` `views` ile gelir, Dart VM service'inden, her biri onu yapan dosya ve
satırla ve sözcüklerini gösteren öğeyle; Android'de ve bir simulator'da, hiçbir Flutter aracı çalışmadan: bkz.
[Bir Flutter uygulamasının widget'ları](screen.tr.md#bir-flutter-uygulamasının-widgetları).

## React Native

React Native için `inspect_app` bu Mac'teki Metro ile konuşur ve cihaz gerektirmez: `rn_targets`, `rn_logs` (Hermes çalışma zamanının DevTools
protokolü üzerinden JS konsolu, `ms` boyunca, gizli değerler gizlenmiş), `rn_reload` (o Metro'ya bağlı her uygulama, Metro'nun kendi yoluyla; `target` ile yalnız o uygulama, kendi çalışma zamanıyla) ve `rn_dev_menu`: debug bir derlemenin geliştirici menüsü. Kullanımdaki bir Android cihaza menü tuşu, bir simülatöre sallama gönderilir; bunlar yalnız ona ulaşır. Bir iPhone'a ya da kullanımda cihaz yokken Metro üzerinden, Metro'nun kendi d tuşunun yaptığı gibi ulaşılır ve menü o Metro'ya bağlı her uygulamada açılır. Kullanımda bir cihaz varsa cevap, menünün onun ekranına gelip gelmediğini söyler. Yalnızca Metro'nun yerine geçen bir taklide karşı test edildi, gerçek bir uygulamaya karşı değil. Dışarıda kalanlar:
bileşen ağacı ve JS profilleri. Android'de bir cihaz Metro'ya sizin kendi `adb reverse tcp:8081 tcp:8081` komutunuzla ulaşır. `metro`, `localhost`, `127.0.0.1` ya da `[::1]` ve bir porttur; böylece bu Mac başka bir sunucuyu aramaz; Metro'nun başka bir sunucuda ya da portta adlandırdığı bir çalışma zamanı soketi açılmaz.

## Bir bulgudan koda

`check_screen` `accessibility` her bulgu için kaynakta neyin aranacağını ve değiştirilecek API'yi söyler; böylece bir ajan bir bulgudan onu düzelten satıra başka bir çağrı olmadan gider. Bir bulgunun satırı anahtarıyla biter: bir Android kaynak kimliği `id/pay`, bir Compose test etiketi `tag/pay`, bir iOS erişilebilirlik tanımlayıcısı `#pay`, yoksa öğenin tırnak içindeki sözcükleri. Listelenen başarısız bulguların her kuralı için bir `fix` satırı, API'yi öğeyi çizen araç takımının sözcükleriyle adlandırır: `fix name: React Native accessibilityLabel` gibi; bu bilinmediğinde platformun iki araç takımını, her birini adıyla: `fix name: SwiftUI .accessibilityLabel(_:), or UIKit accessibilityLabel` gibi. Bir etiketin ne demesi gerektiğini hiçbir zaman söylemez: o sözcükler bir kişinindir.

Veride her bulgunun `key`, `origin` ve `fix` alanı vardır. `origin`, araç takımı `framework` ve bunu neyin söylediği `by`:

- `semantics-id`: Compose'un kendi düğümüne koyduğu işaret;
- `class`: öğede ya da üstünde bir motorun ya da bir web görünümünün sınıfı; Android'de Compose'un işaretlemediği bir düğüm, yani bir view'un, uygulamanın paketi bir motor göstermediğinde ya da okunamadığında;
- `view-probe`: view probe'u olan bir simülatörde öğenin altındaki view ve asıldığı kök (bir SwiftUI hosting view'u, bir uygulamanın representable'ının sahibi, Flutter'ın tek view'u, React Native'in kökü);
- `app`: uygulamanın paketinin ya da bundle'ının taşıdığı motor, Flutter'ınki ya da React Native'inki; ekranlarını yerel ekranlarla paylaşabilir;
- `screen`: öğesi olmayan bir bulgu için ekranın çoğunu çizen;
- `none`: `unknown`. Bir iPhone ve probe'u olmayan, bundle'ında motor bulunmayan bir simülatör uygulaması `unknown`'dur; hiçbir erişilebilirlik ağacı SwiftUI'yi UIKit'ten ayırmaz.

`fix` içinde `api`, onun `framework`'ü, `alt` (köken bilinmediğinde öbür araç takımınınki) ve `grep`, yani anahtarın kaynakta yazıldığı biçim vardır. Bir web görünümünün öğesinde yoktur. Cihaz bir şey gözlediyse, ve kuralları daha fazlasını bulan bir taramanın her ekranında, denetim kökeni söyleyeni bir kez okur: simülatörün view probe'unu ya da Android'de uygulamanın paketini, her uygulama için oturumda bir kez.

| Araç takımı   | Anahtar, `grep`'in yazdığı gibi              | API'lerden bazıları                                                                                                                                                 |
| ------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SwiftUI       | `.accessibilityIdentifier("pay")`            | `.accessibilityLabel(_:)`, `.accessibilityAddTraits(.isButton)`, `.frame(minWidth:minHeight:)`                                                                      |
| UIKit         | `accessibilityIdentifier = "pay"`            | `accessibilityLabel`, `accessibilityTraits`, `textColor`                                                                                                            |
| Compose       | `testTag("pay")`                             | `contentDescription`, `Modifier.semantics { role = Role.Button }`, `Modifier.minimumInteractiveComponentSize()`                                                     |
| Android views | `@+id/pay or R.id.pay`                       | `android:contentDescription`, `android:labelFor`, `android:minHeight`                                                                                               |
| React Native  | `testID="pay"`                               | `accessibilityLabel`, `accessibilityRole`, `accessibilityState`, stilde `minWidth` ve `minHeight`, `allowFontScaling`, `accessible`                                 |
| Flutter       | `Semantics(identifier: 'pay') or Key('pay')` | `Semantics(label:, button:)`, `MergeSemantics`, `ExcludeSemantics`, `InputDecoration(labelText:)`, `BoxConstraints(minWidth:, minHeight:)`, `MediaQuery.boldTextOf` |

Bir React Native `testID`'si cihaza öğenin kimliği olarak ulaşır: Android'de bir kaynak kimliği, iOS'ta erişilebilirlik tanımlayıcısı. `hitSlop` yalnız dokunmayı genişletir, denetimin ölçtüğü çerçeveyi değil; bu yüzden bir hedefin düzeltmesi `minWidth` ve `minHeight`'tır. Bir Flutter `Semantics(identifier:)` de cihaza aynı yoldan ulaşır; bir `Key` hiç ulaşmaz, bu yüzden `Key('pay')` yalnız bir uygulama ikisine aynı adı verdiğinde eşleşir. Android'de `pkg:id/` olmayan bir kimlik hiçbir layout dosyasından gelmez, Compose'unkiler de işaretli gelir; bu yüzden uygulamanın paketi okunmadığında React Native ile Flutter arasında `unknown`'dur.

Döngünün bir turu ilkinden sonra iki çağrı sürer: kaynakta bir değişiklik, `manage_app` `build_and_run` ve yeniden `check_screen` `accessibility`; onun `since the last scan of <app>` satırı hangi kimliklerin düzeldiğini, hâlâ başarısız olduğunu, yeni olduğunu ya da gittiğini söyler. Kaldırılan bir öğe `gone` okunur, hiçbir zaman `fixed` değil.

## Görsel karşılaştırma

`check_screen` `visual_baseline` ekranı `dir` altında `name` olarak kaydeder (varsayılan `./appdyno-baselines`, projenizle commit etmek için). `visual`,
`tolerance` aşılınca `CHECK_FAILED` ile reddeder (piksellerin yüzdesi, varsayılan 0,1; bir kanal 16'dan fazla farklıysa piksel sayılır) ve
`name.diff.png` (farklı olan kırmızı, maskeler mavi) ile `name.actual.png` yazar. `masks`, dokunma birimlerinde `x,y,w,h` ya da `text`, `id`, `role`'dür ve hiçbir öğeyi adlandırmazlarsa `NOT_FOUND` ile reddedilir; durum çubuğu her zaman dışarıda bırakılır.
Bir baseline tek bir ekran boyutu için geçerlidir ve ret bunu söyler.

## Bir tasarıma karşı

`check_screen` `design`, ekranı `design` içinde bir dosya olarak verilen bir tasarımın frame'iyle karşılaştırır: Figma'nın nodes JSON'ı (`GET /v1/files/:key/nodes?ids=`), Figma'nın `get_metadata` XML'i ya da appdyno'nun kendi frame JSON'ı. Dosya birden çok frame tutuyorsa `node`, `1:2` gibi kimliğiyle birini seçer. Bir token kaydedildikten sonra `design`, `https://www.figma.com/design/KEY/App?node-id=1-2` gibi bir Figma frame'inin bağlantısı da olabilir.

`appdyno figma token` bir kişisel erişim token'ını standart girdiden okur ya da bir terminalde görünmeden sorar ve onu yalnızca oturum Anahtar Zinciri'nde tutar: Figma › Settings › Security'de `file_content:read` ve `file_metadata:read` ile, Mac uygulamasının **Figma'da Yorum Yap…** düğmesi için de `file_comments:write` ile bir tane oluşturun; token'lar en çok 90 gün geçerlidir. Sunucu onu yalnızca `https://api.figma.com`'u çağırmak için okur: önce sürümü için dosyanın meta bilgisini, sonra o dosya, frame ve sürüm için saklanmış bir şey yoksa frame'in node'larını; bunlar durum klasöründe saklanır. Daha önce okunmuş bir frame yalnızca meta bilgisiyle yeniden okunur. Frame'in resmi ayrıca, yalnızca Figma'nın images çağrısıyla ve node'ları yeniden okunmadan, yalnızca bir denetim ona gerek duyduğunda ve saklanmış biri yoksa istenir: frame kendi renklerini vermediğinde ya da `dir` resimleri sakladığında. Cihazın ölçeğinde, en çok 4 katında çizilir ve node'ların yanında saklanır. Figma onu reddederse bu, yanıtta o reddin kendi sözcükleriyle söylenir (reddedilen bir token, bekleme süresiyle bir hız sınırı ya da Figma'ya ulaşılamaması) ve denetim resim olmadan sürer. Token hiçbir yanıtta, logda, raporda, kayıtta ya da dosyada yoktur ve bir log ona benzeyen her şeyi, `figd_…`, gizler.

Figma'nın reddettiği bir token reddedilmiş olarak, yenisinin nasıl oluşturulacağıyla birlikte söylenir ve hiçbir şey yeniden denenmez. Bir hız sınırı, bekleme süresi sözcüklerle söylenerek bildirilir; ayda yalnızca birkaç dosya okumasına izin veren bir koltukta, bir dosyanın (bir dışa aktarım ya da bir ajanın kendi Figma aracı) böyle bir sınırı olmadığı da söylenir; 10 saniyeden kısa bir bekleme bir kez beklenir. Kayıtlı token yokken bir bağlantı, birinin nasıl kaydedileceği söylenerek reddedilir; başka her bağlantı da reddedilir. `appdyno figma status` bir token'ın kayıtlı olup olmadığını, Figma'nın son yanıtını ve önbelleğin boyutunu söyler; `appdyno figma forget --cache` önbelleği boşaltır.

Frame ekranın genişliğine ölçeklenir ve ikisinin de gösterdiği metinlerin ortanca kaymasıyla ekranın üstüne taşınır. Her öğe bir node'la önce sözcükleriyle, sonra katman adıyla, sonra durduğu yerle eşlenir; rakamları değişmiş bir fiyat gibi. Her satır bir farkı söyler, iOS'ta pt, Android'de dp olarak:

```
Design "Login" 393×852 on iPhone 17 393×852 (×1, moved 0, +6 pt by 3 texts alike): 4 of 4 matched; 1 differ, 0 missing, 0 extra.
≠ "Sign in" button: 8 pt lower, 10 pt taller. Certain. node 1:4, ref e2
```

`≠` bir yer, bir boyut ya da ekran görüntüsünden okunup CIEDE2000'e göre 3'ten fazla ayrılan bir renktir, tasarım veriyorsa stilin adıyla; `−` tasarımda olup ekranda olmayan bir metin; `+` tasarımın çizmediği adı olan bir öğe. Her biri `Certain` (kesin), `Likely` (yerle eşlenmiş ya da piksellerden okunmuş bir renk) ya da `Needs a person`'dır (bir kişiye bırakılır). Durum çubuğu, ana ekran göstergesi, klavye ve `masks`'ın adlandırdıkları iki yanda da dışarıda kalır; yanıt, ekranın vermediği yazı boyutları gibi karşılaştıramadığını söyler. Frame kendi renklerini vermediğinde, `get_metadata`'nın XML'inin vermediği gibi, renkler resminden okunur: bir bağlantı için Figma'nınkinden, değilse dosyanın yanındaki aynı adlı bir `.png`'den, `login.xml`'in yanındaki `login.png` gibi.

`dir` üç dosya saklar: `overlay.png`, her farkın ekrandaki yeri kırmızıyla, tasarımdaki yeri maviyle çizilmiş ve `diff.json`'un sırasıyla numaralanmış ekran; `onion.png`, frame'in resmi, karşılaştırmanın koyduğu yere ölçeklenip kaydırılarak ekranın üstüne yarı saydam yerleştirilmiş; ve `diff.json`, her fark kutularıyla, pt ya da dp olarak. Frame'in resmi yoksa `onion.png` yazılmaz ve yanıt nedenini söyler.

Mac uygulamasında bir cihazın Denetçi › Ekran › Tasarım paneli aynı biçimde, hub'da karşılaştırır ve farklı olanı cihazın üstüne, frame'in resmini de üstüne ya da yanına çizer; hangisinin duracağını cihazın altındaki bir çubuk seçer. **Figma'da Yorum Yap…**, token'da `file_comments:write` varsa, bir kişinin bir fark için yazdığı yorumu node'una iliştirerek, yalnızca onun Gönder'iyle gönderir. Hiçbir araç yorum göndermez ([Tasarım](inspector.tr.md#tasarım)).

### Bir tasarımın erişilebilirliği

`check_screen` `accessibility`, `design` ile ekran yerine frame'i, bir ekran denetiminin kurallarıyla değerlendirir ve hiçbir ekranı denetlemez: her metnin altında duranın üstündeki kontrastı, frame'in bildirdiği renklerle, boyutunda ve kalınlığında (büyük metin WCAG2ICT'nin 18 pt'si ya da kalın 14 pt'sidir: frame'in pt ya da dp biriminde 24, kalınsa 18.662), ve bir kontrol olarak adlandırılmış her katmanın (`Button`, `Icon button`, `Link`, `Tab`, `Switch`, `Checkbox`, `Radio`, `Chip`, `Slider`; bir sekme çubuğu gibi onları tutan değil) boyutu ve aralığı. Boyutlar pt'dir; kullanılan cihaz, yoksa seçili olan, bir Android ise dp. İlk satır frame'i, her bulgu da node'unu adlandırır:

```
WCAG 2.2 AA, design frame "Sign up" 393×852 pt: 1 failed, 0 for a person; 2 of 55 criteria tested, 53 not. Not a conformance result.
F 1w4t 1.4.3 certain 2.6791:1 #9E9E9E on #FFFFFF node 1:3 "We never share your email"
also: platform 1 (under 44 pt: node 1:6)
not tested: 1.1.1 1.2.* 1.3.* 1.4.1-2,4-5,10-13 2.1.* 2.2.* 2.3.1 2.4.* 2.5.1-4,7 3.1.* 3.2.* 3.3.* 4.1.*
```

Bir frame'in söyleyemediği, geçti olarak değil sınanmadı olarak söylenir: bir ekran okuyucunun okuduğu ad, bir alanın etiketi, bir simgenin kontrastı, kesilen ya da büyüyen bir metin. Hiçbir şey başarısız olmadığında hedef boyutu bir kişiye kalır, çünkü bir kişinin neye dokunduğunu yalnızca bir katmanın adı söyler. Bir gradyanın, bir resmin ya da içinden görülen bir katmanın üstündeki metin ölçülmedi olarak sayılır. `settings`, `baseline` ve `dir` bir ekranındır ve `design` ile reddedilir.

## Bir erişilebilirlik baseline'ı

**Düzelmiş (fixed)**, bulgunun dosyada olduğu, öğesinin ekranda bulunduğu, kuralının çalıştığı ve şimdi bulunmadığı anlamına gelir. Dosya birçok ekran tutar, bu yüzden öğesi bu ekranda olmayan bir bulgu hiçbir şey söylemez. Cihazın yarıda kestiği bir tarama hiçbir şeye düzelmiş demez. Öğesi olmayan, `none:` ve kuralıyla bağlanan bir bulgu tek bir ekrana ait değildir, bu yüzden hiçbir çalıştırma ona düzelmiş demez: gittiğinde onu elle çıkarın. `--update-baselines` ile bir çalıştırma düzelmiş olanları dosyadan çıkarır ve pull request dosyanın küçüldüğünü gösterir.

Bir bulgu, kimliği ve kimliğin neyden yapıldığıdır: platform, uygulama, kural ve çapa (anchor). Çapa, öğenin uygulamanın kodunun koyduğu tanımlayıcısıdır (bir Android resource id'si ya da Compose test etiketi, bir iOS accessibility identifier'ı); yoksa bir tanımlayıcısı olan en yakın öğenin altında türü ve kendi türü arasındaki yeridir. Öğenin sözcüklerini, bir alanın tuttuğunu, öğenin nerede olduğunu, ölçüleni, cihazı ya da seri numarasını hiçbir zaman tutmaz: bir kişinin yazdığı bunlarda yaşar ve hiçbiri yazılmaz. Bir tanımlayıcı uygulamanın kendisinindir; bu yüzden onu bir kişinin yazdığından kuran bir uygulama, bir satırın kimliğini bir addan kurmak gibi, onu dosyaya koyar; diff'i inceleyin. Dosya bir tanımlayıcıda bir yanıttan fazlasını gizler, çünkü git onu sonsuza dek saklar: çalıştırmanın gizlediği bir sır (bir flow'un `secret`'ı, `APPDYNO_SECRETS` içindeki biri) ve içinde herhangi bir yerde geçen bir e-posta adresi ya da JWT `•••` olur, `#session_•••` gibi. Bir bearer token, bir API anahtarı ya da bir bağlantıdaki parola, tanımlayıcının bir sözcüğünü başlattığı yerde gizlenir; bir `_` ile önceki sözcüğe bağlandığı yerde gizlenmez. `#price_note` gibi bir tanımlayıcı olduğu gibi kalır.

Dosya sıralı, iki boşluk girintili, içinde zaman ve araç sürümü olmadan yazılır; böylece yeni bir şey bulmayan bir yazma hiçbir baytı değiştirmez, bulan da eklenen ya da giden her bulguyu tek bir blok olarak gösterir. Dosyanın bilmediği bir alan adıyla reddedilir, gün olmayan bir tarih de: `expires` yerine `expiry` yoksa tek söz söylemeden sonsuza dek muaf tutardı.

Bir bulgu kendi platformunda, uygulamasında ve standardında, kimliği, kuralı ve çapasıyla eşlenir. Aynı öğe sözcükleri değişince, döndürülünce ya da başka bir ekran yoğunluğunda kimliğini korur. Sonraki bir appdyno'da bulduğunu değiştiren bir kural düzelmiş ve yeni olarak görünür: `--update-baselines` ikisini de alır.

- **Dosya.** Projenin kökünde `.appdyno/a11y-baseline.json` (flow'un üstünde `.appdyno` ya da `.git` tutan en yakın klasör), ya da bir flow'un `audit baseline=`'inin veya `check_screen` `baseline`'ının adlandırdığı yol. JSON'dur: `version` 1, `findings` ve `waivers`; sıralı, iki boşluk, satırda bir alan; böylece bir pull request'in diff'i eklenen ya da giden bir bulguyu tek bir blok olarak gösterir. Zaman, araç sürümü, cihaz ve seri numarası tutmaz; böylece yeni bir şey olmayan bir yazma hiçbir baytı değiştirmez.
- **Bilinen bir bulgu** `id`, `platform`, `app`, `standard`, `rule`, `criteria`, `anchor` ve onu bir ayar bulduysa `dark=on` gibi `variant`'tır: denetlendiği değer, yazıldığı gibi tutulur. Kimlik bir özettir (hash), çapa da kimliğin neyden yapıldığıdır: öğenin uygulamanın kodunun koyduğu tanımlayıcısı, türü ve kendi türü arasındaki yeri. Etiketi, metni, değeri, ekrandaki yeri, mesaj, ölçülen ya da aranacak sözcükler hiçbir zaman: bir kişinin yazdığı bunlarda yaşar ve hiçbiri yazılmaz.
- **Bir muafiyet** `id`'dir, ya da isteğe bağlı bir `anchor` ile (`*` herhangi bir karakter dizisine uyar) `rule`; gerekli bir `reason`, isteğe bağlı bir `expires` (`YYYY-MM-DD`, UTC'ye göre, o gün dahil) ve isteğe bağlı bir `by`. Günü geçmiş bir muafiyet hiçbir şey saymaz ve yanıt onu adlandırır.
- **Bilinmeyen alanlar reddedilir**, alanın adıyla, gün olmayan bir tarih de. Daha yeni sürümde bir dosya yarım okunmaz, reddedilir.
- **Eşleme** benzerle benzerdir: aynı platform, uygulama ve standart, sonra kimliğin ilk dört karakteri, kural, çapa ve ayar; bir yeniden taramanın sonuncuyla karşılaştırdığı gibi. Ayar, değeriyle değil yalnızca adıyla eşlenir (`dark`, `text`, `contrast`, `bold`, `landscape`): açık temalı bir telefon karanlık modu `on`, karanlık temalı biri `off` olarak denetler; metin Android 14'te 2.0'da, öncesinde 1.3'te denetlenir. Bu yüzden birinde yazılan bir dosya ötekinde `known` okunur ve orada bir yazma dosyadaki değeri korur. Geçerli bir muafiyetin eşlediği bulgu `waived`'dır; değilse dosyadaki `known`'dır; değilse `new`'dur. Sonuç karşılaştırılmaz: aynı yerde bir kişinin bakacağı bulgudan başarısıza geçen bir bulgu aynı bulgudur.
- **Düzelmiş**, öğesi bu ekranda olan, kuralı çalışan ve şimdi bulunmayan, dosyadaki bir bulgudur. Öğesi burada olmayan hiçbir şey söylemez, çünkü dosya birçok ekran tutar. Cihazın yarıda kestiği bir tarama hiçbir şeye düzelmiş demez.
- **Kapı.** Baseline'lı bir flow `audit` adımı, `gate=`'ini geçen yalnızca `new` bulguları `max=`'e karşı sayar. Başarısızlığı yenileri adlandırır; baseline'lı her denetim adımın satırından sonra kaçının yeni, bilinen ve muaf olduğunu, hangilerinin düzeldiğini ve hangi muafiyetlerin günü geçtiğini söyler. Projenin dosyası bulunduğu yerde kullanılır; bir adımın adlandırdığı `baseline=` bulunmalıdır.
- **Yazmak.** Yalnızca istenince: `appdyno test --update-baselines` (ya da `run-flow run --update-baselines`) dosyası adlandırılmış ya da orada olan her audit adımından yazar; böylece yalnızca görsel baseline'ları yenileyen bir ekip istemediği bir dosya almaz. `baseline` ile `check_screen` `accessibility_baseline` tek bir ekrandan yazar. Bir yazma birleştirir: taramanın platformunda, uygulamasında ve standardında yeni olanı ekler, düzelmiş ya da artık muaf olanı çıkarır, öteki her bulguyu ve her muafiyetin sözcüklerini korur. Orada olup baseline olarak okunmayan bir dosya reddedilir, üzerine hiçbir zaman yazılmaz. Bir kapı çalıştırması hiçbir zaman yazmaz.
- **MCP.** `check_screen`'e `baseline` (bir yol) ve `check`'in `accessibility_baseline` değeri eklenir, başka bir şey değil. Dosya yalnızca sunucunun yazdığı klasörlerin içinde, `dir` gibi, okunur ve yazılır.
- **Bilerek dışarıda bırakılanlar:** her yeni bulgu için JUnit durumları ve `pr.md` satırları, kütüphanenin `audit`'inde bir baseline, yalnızca bir platform ya da uygulama için bir muafiyet (bir `id` zaten öyledir) ve dosyada kural sürümleri.
