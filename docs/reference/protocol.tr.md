# Mac ile cihazdaki ajan arasındaki protokol (v2)

[English](protocol.md)

Host'u ya da bir ajanı değiştirecek olan için: aralarındaki baytlar, metot metot.

Host kütüphanesi cihazdaki bir ajanla tek bir bayt akışı üzerinden konuşur:

- Android'de ajanın adb sunucusu üzerinden açılan abstract bir unix soketi (`localabstract:<name>`)
- iOS'ta bir TCP bağlantısı: simulator'ın loopback'i, kablosundaki bir telefona usbmux bağlantısı ya da Wi-Fi için eşleştirilmiş birine bir tünel

Mesaj biçimlerinin asıl kaynağı `packages/protocol/src/messages.ts`'tir; ekranın ağacı `tree.ts`'te, bir denetimin bulguları `audit.ts`'tedir. Host bir isteğin parametrelerini ona göre ayrıştırır. Bu yüzden oradaki bir varsayılan bağlantı üzerinden giden değerdir, ajanın kendi varsayılanı yoktur: eksik bir değer `INVALID_ARGUMENT` olur.

`packages/protocol/fixtures` her isteği, sonucu ve hatayı kanonik JSON olarak tutar. Protokolün testleri onu şemalara göre denetler, Android ajanının ve iOS runner'ının testleri de kendi kodlarıyla okur. `packages/protocol/test/native.test.ts` üçünün de yazdığı hata kodlarını, düğüm bayraklarını ve sürümü karşılaştırır.

## Çerçeveler

```text
[u32 BE payload length][u8 type][payload]
```

| tür | payload                                                                                                |
| --- | ------------------------------------------------------------------------------------------------------ |
| 0   | bir JSON-RPC 2.0 mesajı, UTF-8                                                                         |
| 1   | ikili bir ek: `[u32 BE request id][bytes]`, o id'yi taşıyan JSON yanıtından hemen önce gönderilir      |
| 2   | bir video karesi, yalnızca cihazdan host'a: `[u64 BE capture us][u64 BE sent ns][u32 BE flags][bytes]` |

64 MiB'den büyük bir çerçeve, bilinmeyen bir tür ya da ayrıştırılamayan bir JSON çerçevesi bağlantıyı sonlandırır. iOS runner, `hello` kabul edilene kadar bir çerçeveyi 64 KiB ile sınırlar.

## El sıkışma

Bir bağlantıdaki ilk istek, ajanın açılışta aldığı başlatma token'ını taşıyan bir `hello` olmalıdır
(Android'de yalnızca shell kullanıcısının okuyabildiği, ajanın okuyunca sildiği `--token-file` dosyasından, iOS'ta runner'ın başlatma ortamından; en az 16 karakter, sabit sürede karşılaştırılır). Başka her şey bağlantıyı kapatır.

```json
{ "jsonrpc": "2.0", "id": 1, "method": "hello", "params": { "token": "…", "protocol": 2 } }
```

Sonuç ajanın build'ini, protokol sürümünü (`major` host'unkine eşit olmalıdır), platformu, işletim sistemini,
modeli ve ekranı (cihaz pikseli cinsinden `w` ve `h`, `density`, `rotation`) bildirir. `protocol`'ünde ayrıca bir `minor` vardır: ajanın o major içinde aldığı ve bir host'un dayandığı şeyler; hiç olmaması 0 demektir. iOS runner'ınınki
bir sistem uyarısını `answer_alert`'e bıraktığından beri 2'dir; daha eski bir runner'da XCTest, uygulamanın üstündeki bir
uyarıyı bir girdiden önce kendiliğinden yanıtlardı; `tree.get` `pkg` aldığından beri 1'di. Android ajanınınki bir tree'nin
düğümü `z` aldığından beri 2'dir, o olmadan bir panelin örttüğü görünüyor diye okunur; `text.set` `secret` aldığından
beri 1'di, daha eski bir ajan onu yapıştırırdı. Bir host yalnızca kendi build'inin ajanını başlatır; bulduğu başka bir build'in ajanı aşağıdaki gibi paylaşılır,
ancak o ajanın `minor`'ı host'unkinden küçükse değil: böyle bir ajan, onu kim kullanırsa kullansın değiştirilir,
çünkü daha yeni bir ajan daha eski bir host'a hizmet eder, daha eski bir ajan ise daha yenisine etmez.

## Süre sınırları ve iptal

Her istek `params._deadlineMs` taşır; bu değer olmadan cihaz işine giden bir istek iOS runner'ında bağlantıyı sonlandırır, Android ajanı ise ona `INVALID_ARGUMENT` yanıtını verir. İş daha uzun sürerse ajan `TIMEOUT` yanıtını verir ve
işe durmasını söyler (uzun döngüler bir iptal bayrağını yoklar; framework içinde takılan bir çağrı da
framework vazgeçtiğinde yine döner). Host süre sınırından bir saniye fazla bekler, sonra çağrıyı
kendisi başarısız sayar ve `cancel {id}` gönderir. Cihaz işi tek bir thread'de geliş sırasıyla çalışır; `hello`, `ping` ve
`cancel` hemen yanıtlanır. Bir cihaz komutu, kendi süresi ve 15 s fazlasıyla süre sınırı olarak gönderilir; bağlantının kendi çağrıları yalnızca kendi süreleriyle kalır (`hello`, `shutdown`, bir saatin `ping`'i, yeni bir runner'a okuyacağı uygulamanın söylenmesi ve aşağıdaki hızlı çağrı): kendi süresi ve bir saniye dolunca host `ping` sorar ve yanıt veren bir ajan bu 15 s boyunca daha beklenir: barındırılan bir Mac'te yeni açılmış bir uygulamanın okunması 15 s'sini geçip yanıtsız kaldı, ardından gelen hızlı çağrı da onun arkasında bekledi, bu yüzden runner takılmış sayılıp yeniden başlatıldı; orada bir başlatma 40 ile 70 s sürüyordu. Yanıt o zaman cihazın yavaş olduğunu, çağrıyı ve ne kadar sürdüğünü söyler; stderr'e bir satır da aynısını söyler. Oturum birden çok cihaz tutuyorsa yanıttaki satır cihazın adıyla başlar: `android: the device was slow: …` gibi. `ping`'e 4 s içinde yanıt vermeyen bir ajan o anda bırakılır; ona `UNSUPPORTED` ile yanıt veren de öyle, appdyno'nun kendi sürecinde çalışan bir ajan gibi: böyle bir ajan, çağrısı ne yapıyor olursa olsun `ping`'i hemen reddeder ve bu yüzden o çağrı hakkında hiçbir şey söylemez. 15 s'den sonra da yanıtlanmamış bir çağrı eskisi gibi bırakılır: hiç gelmeyen bir okuma 16 s yerine 31 s sonra bırakılır, takılmış bir runner da çağrıdan 21 s değil yaklaşık 36 s sonra yeniden başlatılır. Süresi dolan bir çağrının ardından aynı hattan hızlı bir çağrı, `app.foreground`, 3 s'lik bir süreyle gönderilir: hiç yanıt gelmemesi ajanın takıldığı demektir; ajan yeniden başlatılır ve çağrının `TIMEOUT`'u bunu söyler. Herhangi bir yanıt, başlamak için geç kalan bir çağrıya ajanın kendi verdiği `TIMEOUT` da, hattın ilerlediğini söyler ve hiçbir şey yeniden başlatılmaz. Arada hiçbir şey yanıtlanmadan art arda iki kez takılmış diye yeniden başlatılan bir Android ajanı ya da iOS runner'ı üçüncüsünde çalışır halde bırakılır, çünkü her yeni runner'ı bir öncekini tuttuğu gibi tutan bir ekran başlangıçları döngüye sokuyordu; `TIMEOUT` runner'ın bırakıldığını ve nedenini söyler. Takılmış diye yeniden başlatılan bir runner'a önce `shutdown` gönderilmez, çünkü bu, takılmış hattın bir işidir.

## Metotlar

| metot                             | parametreler                                                                                                                                     | sonuç                                                                                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `hello`                           | `token`, `protocol`                                                                                                                              | ajan ve cihaz açıklaması                                                                                                                       |
| `ping`                            | –                                                                                                                                                | `uptimeMs`, `atMs` (cihazın duvar saati)                                                                                                       |
| `tree.get`                        | `maxDepth` (128), `maxNodes` (5000), `pkg?` (iOS)                                                                                                | `Tree`                                                                                                                                         |
| `act`                             | `action`, `settle?`, `read` (`none`/`hash`/`tree`), `before?`, `pidOf?`                                                                          | `settle?`, `animationWaitMs?` (iOS), `hash?`, `tree?`, `pid?`                                                                                  |
| `text.set`                        | `text`, `replace`, `submit`, `secret?` (hiçbir zaman panodan geçmez), `at?`, `focusTimeoutMs` (5000; iOS sürücüsü 2000 ister), `settle?`, `read` | `act`'e ek olarak `mode` (`setText`/`paste`/`keys`), `verified?`, `submitted?`, `focusMs`                                                      |
| `text.keys` (iOS)                 | `text`, `into?`, `focusTimeoutMs` (6000)                                                                                                         | `focusMs`                                                                                                                                      |
| `screenshot`                      | `format` (`jpeg`/`png`), `quality` (80), `maxPx?`                                                                                                | `w`, `h`, `format`, `bytes`, ayrıca görüntüyü taşıyan bir ek                                                                                   |
| `app.foreground`                  | –                                                                                                                                                | `pkg?`                                                                                                                                         |
| `permission.reset` (iOS)          | `pkg`, `service`                                                                                                                                 | –                                                                                                                                              |
| `app.target` (iOS)                | `pkg` (bundle id)                                                                                                                                | –                                                                                                                                              |
| `app.labels` (Android)            | –                                                                                                                                                | `apps`: bir launcher'ın gösterdiği her uygulamanın `id`, `name`'i                                                                              |
| `clipboard.set` / `clipboard.get` | `text` / –                                                                                                                                       | – / `text?`                                                                                                                                    |
| `animations.wait` (iOS)           | `x`, `y`                                                                                                                                         | `ms?`                                                                                                                                          |
| `orientation.set`                 | `rotation` 0–3 (sabitlenir), `kept?`                                                                                                             | –                                                                                                                                              |
| `animations.set` (Android)        | `off`                                                                                                                                            | –                                                                                                                                              |
| `locales` (Android)               | `set?`                                                                                                                                           | `tags`                                                                                                                                         |
| `rest.wait` (Android)             | –                                                                                                                                                | –                                                                                                                                              |
| `audit` (iOS)                     | `types?`, `maxIssues` (50)                                                                                                                       | `issues`, `truncated`, `elapsedMs`                                                                                                             |
| `a11y.read` (Android)             | `maxNodes` (60)                                                                                                                                  | `tree`, `clips` (`n`, `chars`, `hidden`), `traversal` (`n`, `before?`, `after?`), `rendering?` (`n`, `px?`, `unit?`, `text?`, `bg?`, `alpha?`) |
| `touch` (Android)                 | `p` (0 basma, 1 hareket, 2 bırakma), `x`, `y`, `x2?`, `y2?`: ekranın kesirleri, durulma yok                                                      | –                                                                                                                                              |
| `stream.start` (Android)          | `codec` (`h264`/`hevc`), `quality`, `maxSize?`, `failFirst?`, `startSize?`, `roomMs?`                                                            | –, ardından bağlantı bitene kadar bu bağlantıda video kareleri                                                                                 |
| `stream.clock` (Android)          | –                                                                                                                                                | `now` (ns)                                                                                                                                     |
| `stream.sync` (Android)           | –                                                                                                                                                | –                                                                                                                                              |
| `stream.status` (Android)         | –                                                                                                                                                | `active`, `on`, `w`, `h`, `rotation`, `modes`, `dropped`, `behind?`                                                                            |
| `person.here` (Android)           | –                                                                                                                                                | –                                                                                                                                              |
| `keyboard.hide` (Android)         | –                                                                                                                                                | `told`                                                                                                                                         |
| `wait`                            | `since?`, `timeoutMs`, `minMs` (300)                                                                                                             | `sig`, `changed`, `reads`, `elapsedMs`, `tree?`                                                                                                |
| `cancel`                          | `id`                                                                                                                                             | –                                                                                                                                              |
| `shutdown`                        | –                                                                                                                                                | – (ajan kapanır)                                                                                                                               |

`action` şunlardan biridir: `tap {x,y}`, `doubleTap {x,y}`, `longPress {x,y,durationMs}`, `swipe {from,to,durationMs}`,
`gesture {pointers}` (1–5 parmak, her biri `{x,y,t}` örneklerinden bir liste; parmaklar ilk örneklerinde birlikte iner,
son örneklerinde birlikte kalkar) ve `key {key, modifiers?}` (`back`, `home`, `enter`, `delete`, `tab`,
`appSwitch`, `volumeUp`, `volumeDown`, `power`, `lock`, `escape`, `space`, `arrowUp`, `arrowDown`, `arrowLeft`,
`arrowRight`, `mute`, `siri` ya da bir harf veya rakam; `modifiers` içindeki `command`, `control`, `option`, `shift` tuş boyunca basılı tutulur, Android'de
`command`, metin alanlarının kabul ettiği Ctrl'dir). Koordinatlar cihaz pikselidir.

`act` ve `text.set` üzerindeki `pidOf` (Android), yanıtın işlem bittiğinde `pid` içinde sürecini verdiği bir uygulamayı
adlandırır, uygulamanın çalışan bir süreci yoksa 0: bir host onu işlemden önceki süreçle karşılaştırır, çünkü sistemin
hemen yeniden başlattığı bir crash başka hiçbir şeyde görünmez. Söyleyemeyen bir ajan, eski bir ajanın yaptığı gibi, `pid`'i dışarıda bırakır ve host `pidof`'a sorar.

### Bekleme

`wait` ekranı durulmanın okuduğu gibi her 80 ms'de okur ve özeti `sig` (her düğümün
sınıfı, id'si, metni, açıklaması, sınırları ve bayrakları ile pencereler) `since`'ten farklı olduğunda, en erken
`minMs` sonra, `tree` ile yanıt verir. `since` yoksa ilk okumadan sonra yanıt verir. `timeoutMs` dolunca
ağaç olmadan `changed: false` yanıtını verir. Host gelen yanıt üzerinde eşleştirme yapar, bu yüzden tek bir eşleştirici her
seçiciye, ref'e ve denetime hizmet eder ve durgun bir ekran tek bir yanıta mal olur. Sonsuz bir animasyon her `minMs`'te yanıt verir,
bu da yoklamadan kötü değildir. Runner'ı açık olmayan bir simulator her 300 ms'de `tree.get` ile yoklanır;
`wait`'i başarısız olan bir ajan da öyle.

### iOS

Runner, loopback'te tek bir TCP portu sunan bir UI testidir (`ios/Runner`); simulator Mac'in loopback'ini
paylaşır. Koordinatlar point'tir (`screen.density` ölçektir). Runner,
`app.target` uygulaması öndeyken onu, değilse ana ekranı okur ve üzerinde işlem yapar; uygulamanın üstündeki bir sistem uyarısı
ikinci bir penceredir (tür 3, `com.apple.springboard`). Geri tuşu yoktur. iOS bir teste erişilebilirlik olayı göndermez,
bu yüzden durulma kararını yalnızca okumalara göre verir. Ekranın boyutu ana ekran uygulamasının çerçevesinden gelir:
başlatma ekranı olmayan bir runner'a daha büyük bir ekranda `UIScreen` 320 x 480 der, bu da onun
altındaki her şeyi görünmez olarak işaretliyordu. Açık tutulan bir iPhone Duo'da bu çerçeve yine kapağınkidir; bu
yüzden orada boyut gösterilen pencereden alınır. iOS o telefonun ana ekranındaki bazı simgeleri kendi sayfalarının
uzayında bildirir ve onlara ne okuma ne de XCTest dokunabilir: bunlar okumaya alınmaz, `launch_app` ise onları açar.

#### Simulator'lar: doğrudan girdi ve okumalar

Bir simulator'ın dokunuşları ve okumaları, iki küçük yardımcının (`ios/SimHelper`, ilk kullanımda clang ile
derlenir, özel API) kendini kanıtladığı yerde runner'ı atlar. Runner kalır: hello, metin, ekran görüntüleri,
pano ve aşağıdaki her durum için. `APPDYNO_SIM_DIRECT=off` ikisini de kapatır, `read` girdiyi runner'a bırakır.
`appdyno doctor --serial <simulator>` ikisinin de yanıt verip vermediğini söyler.

`text.set` iOS'ta tuş olarak girer (`mode: keys`): kullanıcının yapmadığı bir yapıştırma, onu bekleten "Allow Paste" uyarısını açar. `at` noktasındaki dokunuş odak süresi içinde hiçbir alana odak vermediyse ve klavye de açılmadıysa, oradaki metin alanına bir kez daha dokunulur ve yeniden beklenir: iOS bir dokunuşu iptal edebilir; dokunuşu geç işleyen barındırılan bir Mac'te öyle oldu. Başka bir denetime yalnızca bir kez dokunulur, çünkü ikisinde de iş yapabilir. Runner alanı, metni değişmeye devam ettiği sürece, 1,5 s boyunca sabit kalana kadar, ya da tutması gereken şey biliniyorsa (tamamı değiştirilmişse ya da alan boşsa) yarım saniye boyunca sabit kalana kadar, en çok 10 s geri okur. Böyle bir alanın başka bir metin olarak geri okuduğu metin silinir ve bir kez daha, her tuş alan bir öncekini gösterdikten sonra olmak üzere tek tek yazılır: yazılanı biçimlendiren bir alan, kendini yeniden yazarken gelen bir tuşu düşürür ve barındırılan bir Mac'te bunu saniyede 15 tuşta da yaptı. Alanın 1,5 s içinde göstermediği bir tuş, kalanını bir kerede gönderir. Geri okunduğunda nokta gösteren bir güvenli alan hiçbir zaman yeniden yazılmaz; Return'ü bir formu göndermiş olabilecek satır sonu içeren metin de. Alan silinmeden önce ve yeniden yazılmadan önce runner onun klavye odağını tuttuğundan emin olur; odağı bırakmışsa ona bir kez dokunur ve odak süresi içinde bekler: XCUI'nin odağı olmayan bir alana yazması runner'ın testini başarısız kılıp bitirir, barındırılan bir Mac'te de öyle oldu. Tanımlayıcısı olmayan bir alan, odağı tutan alan onun bulunduğu yerle örtüşüyorsa ya da onun sözcüklerini taşıyorsa odağı hâlâ tutuyor sayılır: bir arama alanı odağı alırken yer değiştirir, Ayarlar'ınki iOS 26 ve sonrasında klavyeyle birlikte yukarı çıkar ve odağı bırakmış bir alan gibi okunuyordu. Tuşlar ve silmeler XCTest'in olay sentezleyicisiyle gider; sentezleyicinin olmadığı yerde XCUI'nin yazması yalnızca odağı tutan bir alana gider. Odağı geri almayan bir alan, metnin hiçbir tuşundan önce `NO_FOCUS`, ilk yazma girmişse `verified: false` yanıtını verir.
`text.keys`, bir kişinin bir pencerede yazdığıdır: XCTest'in olay sentezleyicisine bir string; hiçbir öğe aranmaz ve hiçbir şey geri okunmaz. `into`, bir dokunuşun düştüğü alanın bir noktasıdır: harfler o alanın odağı almasını bekler ve süre sınırında `NO_FOCUS` yanıtını verir; hiçbir şeye dokunulmaz.
`clipboard.get` yalnızca runner'ın kendi yazdığını yanıtlar, çünkü başka bir uygulamanın metnini okurken kullanıcıya sorulur; bir simulator'ınki onun yerine
`simctl pbpaste` ile okunur, bir iPhone'unki de iki yönde de `devicectl device pasteboard` ile gider, çünkü runner panoya yalnızca öndeyken erişebilir. `simctl pbcopy`'nin hiçbir şey yazmadığı yerde (yeni bir iOS 26.5 simulator'ında Xcode 27.1) panoyu runner ayarlar ve okur. Bu bilinen bir sınırdır: yük altındaki bir Mac'te runner'ın çağrısı da takılabilir (yük 138'deyken iki kez) ve `set_device clipboard` o zaman yaklaşık 35 s içinde `UNSUPPORTED` ile ve nedenini söyleyerek reddeder, runner da yeniden başlatılır.

iOS'ta klavyeyi kapatacak ya da uygulama değiştiriciyi açacak bir tuş yoktur. `dismissKeyboard`, klavye bir gizleme tuşu gösteriyorsa ona,
yoksa klavyenin hemen üstündeki bir çubuğun Done'ına (Safari'nin bir web formunun üstüne koyduğu Previous, Next, Done; formun alanlarının
yanına bir dokunuş klavyeyi açık bırakır: başka bir dilde, bir web sayfasının alanı odaktayken, çubuğun bir ucunda yan yana iki düğmeden
ayrı duran düğme), o da yoksa kontrol olmayan bir yere dokunur; host sonra klavyenin gidip gitmediğini okur ve gitmediyse reddeder. `appSwitch` bir simulator'da
iki kez basılan Home'dur, bir pencerenin kontrolüyle aynı girdi; ikinci basıştan yarım saniye sonra yanıt verir,
çünkü iOS daha erken gelen bir basışı o ikisinin parçası sayar; bir telefonda ana ekran göstergesinin yukarı doğru yavaş sürüklenmesidir. Denetim Merkezi ve Bildirim Merkezi, bir simulator'da bir pencerenin kontrollerinin yansıtmanın
girdisiyle gönderdiği sürüklemelerdir: `act`, altlarındaki uygulamanın dokunuşu bildirmesini beklerdi, bildirmeyince onu kayıp sayıp
yeniden yapardı. Spotlight, ana ekrandan Command-Space'tir; simulator'da bu 3 s içinde getirmezse ana ekranda aşağı sürükleme, ikisi de açmadıysa ret (`TIMEOUT`). Her biri ana ekran uygulamasına aittir, bu yüzden onu
`home` kapatana kadar okunan odur. Ses, kilit ve güç tuşları bir simulator'da doğrudan girdiyle, bir telefonda
`XCUIDevice` ile gider; orada kilit ve güç özel `pressLockButton`'u kullanır.

- **Girdi**, Mac'te `SimHID`: simulator'ın `dtuhidd`'sine XPC (`com.apple.coredevice.feature.remote.hid.digitizer`).
  Dokunma, uzun basma, kaydırma, tek ve iki parmaklı hareketler ve bir HID kullanımı olan tuşlar, bunlar boyunca basılı tutulanlarla birlikte. Son olaydan
  sonraki bir bariyer bir daemon'un onları aldığını kanıtlar; metin Unicode için runner'da kalır. Hiçbir şeyi değiştirmemiş ve
  uygulamanın bittiğini (`TouchEventsCompleted`) durulmadan sonraki 4 s içinde bildirmediği bir dokunuş oraya hiç
  ulaşmamıştır (Resize Mode'daki bir Device Hub dokunuşları yutar ve başarı bildirir): runner onu yeniden yapar ve oturum boyunca
  işi devralır. Döndürülmüş bir ekranda bir dokunuş, bir pencerenin dokunuşunun orada izlediği yolu izler.
- **Ayarlar**, `simctl spawn` ile simulator'ın içinde `SimOpen`: `prefs:` ve `settings-navigation:` özeldir ve `simctl openurl` bunlar için reddedilir (LaunchServices hatası 115). Onları, bir simulator'ın okuduğu `__entitlements` bölümü olarak içine bağlanmış `com.apple.springboard.opensensitiveurl` ile açar, çünkü bu entitlement'ı imzasında taşıyan bir ikili başlamaz. XCUI'nin `open`'ı da sayfaya ulaştı, sonra runner'ı iki dakika bekletti. Bir iPhone bağlantıyı Ayarlar'a `devicectl`'in `--payload-url`'i olarak alır. Bir uygulamanın kendi sayfasının bağlantısı yoktur: Uygulamalar'daki satıra dokunulur.
- **Trafik**, `DYLD_INSERT_LIBRARIES` ile uygulamaya enjekte edilen `NetProbe`: `APPDYNO_NET_DIR`'in gösterdiği klasörde çalışan bir `NSURLProtocol`. Bir istek başlarken ve biterken `log.jsonl` dosyasına tek bir numarayla birer JSON satırı yazar, ikincisinde oturumun o istek için ölçtükleri de bulunur; gövdeler tutuluyorsa her isteğin başlıklarını ve metin gövdelerini `bodies` altındaki bir dosyaya yazar. `control.json` her değiştiğinde onu yeniden okur: gövdelerin tutulup tutulmayacağını, bir isteği yanıtlayan, başarısız kılan, geciktiren ya da başka yere gönderen kuralları ve ağın ne kadar yavaş olacağını. `control.json` silindikten sonra o süreçte başka hiçbir şey yapmaz. Her isteği uygulamanınki olmayan, kendi tek oturumundan gönderir: uygulamanın oturum yapılandırmasının eklediği başlıklar ve vazgeçme süresi geçerli kalır; uygulamanın oturum temsilcisine ise bir sunucunun sertifikası ya da bir kimlik sorgusu sorulmaz. Bir simulator'ın uygulaması Mac'in dosyalarına doğrudan yazar. Sunucu yanında appdyno'nun proxy'sini çalıştırıyorsa `APPDYNO_NET_PROXY` o proxy'nin loopback'teki port'unu, `APPDYNO_NET_CA` da yakalamanın DER biçimindeki CA'sını adlandırır: her web view'ın veri deposu, web view yapılırken konan ayarla proxy'den geçer ve zinciri o CA'da biten bir sunucu güveni sorusu evet ile yanıtlanır; uygulama web içeriği için App Transport Security'yi kapatmışsa bu yeter, açık tutuyorsa WebKit CA'yı yalnızca simulator ona güvendiğinde kabul eder.
- **Görünümler**, `launch_app` onu `probe` ile istediğinde `DYLD_INSERT_LIBRARIES` ile uygulamaya enjekte edilen ve bu aracın uygulamayı sonraki başlatışlarında oturum bitene dek taşınan `ViewProbe`; komut satırının koyduğu ise `set_device restore` çağrılana ya da o simulator'da probe tutan bir sunucu bitene dek kalır. Durum klasöründeki bir Unix soketini 0600 kipiyle dinler ve `dump`'a iki JSON satırıyla yanıt verir: hemen, içinde bulunduğu uygulama ve süreç; sonra uygulamanın ekrandaki sahnelerinin görünümleri, arkadakinden başlayarak pencere pencere, her biri sınıfıyla (çalışma zamanının kendi `swift_demangle`'ıyla çözülmüş bir Swift adı; bu olmadığında karışık hâliyle kalır), ekran noktası cinsinden yeriyle, erişilebilirlik kimliği ve etiketiyle, metniyle (bir etiketin, bir alanın, bir düğmenin başlığı; asla bir güvenli alanınki ya da onun içindeki herhangi bir şeyinki değil), gizli olup olmadığıyla, alfasıyla ve görünümü kendisine ait olan görünüm denetleyicisiyle. Gezinti ana iş parçacığında yapılır; ana iş parçacığı onu 2 s içinde ele almamışsa yanıt bunu söyler. Bir okuma, okumaların aldığı uygulamaya, başlatışları probe'u taşıyan her uygulamaya ve ekrana bir bakışın adını verdiği uygulamaya aynı anda sorar ve görünümleri ekranda olarak ilk yanıt vereni alır: iOS başka bir uygulamanın arkasındaki bir uygulamayı, probe'uyla birlikte askıya alır ve ilk satırı 2 s içinde gelmemiş bir probe arkadaki biri sayılır. Bir okuma yalnızca sorar: uygulamayı asla yeniden başlatmaz.
- **Web sayfaları**, `simctl getenv <udid> RWI_LISTEN_SOCKET`'in gösterdiği soket: her biri 4 baytlık uzunluğundan sonra gelen ikili property list'ler. `_rpc_reportIdentifier:` uygulamaları, `_rpc_forwardGetListing:` bir sayfa listesini, `_rpc_forwardSocketSetup:` bir `Target.targetCreated` getirir; `Target.sendMessageToTarget` de sayfaya gideni sarar. Bir bağlantı bir çağrı ve ardından gelen bir dakika için açık tutulur, çünkü denetçi yeni bir bağlantıya ancak öncekinin kapanmasından 10 s kadar sonra hizmet eder.
- **Okumalar**, `simctl spawn` ile simulator'ın içinde `SimAX`: bir ağaç tek bir `XCTAccessibilityFramework`
  `userTestingSnapshotForElement:options:error:` isteğidir; bir derinlik reddedilirse yarı derinlikle yeniden istenir,
  derinliğin kenarında çocukları olmadan dönen her düğümden de yeniden istenir. Modal görünümleri XCUI gibi dikkate alır, böylece bir sheet'in örttüğü şey yanıtta yer almaz: bunu yapmadan önce bir listenin üstündeki bir sheet, alttaki liste de içinde 215
  düğüm olarak okunuyordu, runner ise 49 düğüm okuyordu. Düğümler, runner'ın kurduğu gibi, iki suite'in de `packages/driver-apple/test/fixtures/runner-rules.json`'dan okuduğu kurallarla kurulur ve bir test tür tablolarını karşılaştırır; böylece ref'ler, hash'ler ve diff'ler kimin okuduğuna
  bağlı olmaz. Bir dokunuşun bir kontrolün hangi kopyasına ulaştığını yalnızca XCUI söyler: iki ya da üç farklı yerde bulunan
  bir kontrolü olan bir yerleşim bir kez runner'a gider ve onun kararı yerleşimin özeti altında değil, kontrol ve kopyalarının sayısı altında saklanır; her kopya, yeri ve boyutuyla, sorulduğu yerin 4 point yakınında durduğu sürece geçerlidir: başka bir yerde ya da kopyaların üstünde dönen bir banner hiçbir şeyi yeniden sordurmaz. Yer değiştiren kopyalar ve üstündeki şey değişen, ulaşılamayan bir kopya, durduklarında yeniden sorulur: 300 ms önceki bir okumanın onları bulduğu yerde ya da bir durulmanın ekranı bulduğu gibi. O zamana kadar karar kopyaların sırasına göre geçerli kalır; böylece slaytları aynı id'yi taşıyan ve hiç durmayan bir carousel her okumada değil, bir kez sorulur. Runner ve yardımcının okumaları buna aynı kurallarla, aynı dosyadan karar verir. Runner XCUI'nin kendi denetimini okumanın zaten tuttuğu öğeler üzerinde yapar: bir iPhone 13 Pro Max'te bu kopya başına 11 ms sürer, `isHittable` ise önce bütün uygulamayı yeniden okur ve 423 ms sürüyordu. Bir okumada birkaç kopya grubuna, en çok yarım saniye daha ve her zaman en az birine sorar; kısa kestiği bir okuma karar bırakmaz, böylece sonraki okuma gerisini sorar. XCUI'nin dokunulabilirliğini söyleyemediği bir kopya gösterilmeye devam eder ve runner'ın testini bitiren bu hata yakalanır. Diğer her yerleşim runner'a
  ihtiyaç duymaz. Runner başka bir şey için açıldığında, henüz görülmemiş bir yerleşim onun okumasıyla da karşılaştırılır (yaklaşık 100 ms, yerleşim başına
  bir kez): farklı oldukları yerde yanıt runner'ınkidir ve ilk uyuşmadan önceki üç fark yardımcıyı oturum boyunca
  kapatır. XCTest'in kendi çalışması için açtığı anahtarlar kapalıyken bir uygulama erişilebilirlik sunucusuna hiçbir şey söylemez
  ve XCTest bunları sonunda kapatır; bu yüzden yardımcı, sorulduğu sürece `no-foreground` yanıtını verdi:
  yardımcı bunları açar (`_AXSApplicationAccessibilitySetEnabled`, `_AXSSetAutomationEnabled`) ve açan kendisiyse
  ve hiçbir runner kalmıyorsa, ayrılırken ya da girdisi bittiğinde, kapanan bir pencerede ve öldürülen bir host'ta olduğu gibi, yeniden kapatır. `IgnoreAXServerEntitlements` gerekmedi.
- **Hello**, aynı yardımcıdan: model, işletim sistemi sürümü, ekran ve ölçek, aynı biçimde. `agentVersion`, bir runner
  başlayıp kendi sürümünü söyleyene kadar `helper`'dır: runner'ın söylediği, derlendiği kaynakların özetinin ilk 16 karakteridir, yani derlemesinin durum klasöründeki `ios-build` altında saklandığı ad; bir checkout'un kendi derlemesinde ise `checkout`. Bir sürümün numarası değildir; böylece runner'da hiçbir şeyi değiştirmeyen bir sürüm onu yeniden derletmez. Başka bir protokolün runner'ı hello'sundaki `protocol` ile reddedilir, başka bir derlemenin runner'ı ikili dosyasının özetiyle, host'tan daha eski olanı ise `protocol.minor`'ıyla, onu kim kullanırsa kullansın değiştirilir. Runner,
  yalnızca kendisinin yaptığı ilk işte başlar: bir uyarı, bir sistem sorusu, metin girişi, bir görüntü, bir denetim ya da farklı yerlerde
  bulunan bir kontrolün okunması. Uygulamanın üstünde bir sheet aramak bunların hiçbiri değildir: uygulama öndeyse yardımcı bunu
  hemen söyler; önde olmayan bir uygulamanın okunması ise runner'ı getiren şeydir.
- **Bir okumayı runner yanıtlar**: adı verilen uygulama birincil uygulama olmadığında (üstünde bir sistem uyarısı, ana
  ekran, uygulamanın açılışı), uygulama bir uyarı gösterdiğinde, başka bir sürecin içeriği ekrana ulaştığında
  (`AXRemoteElement`: bir web sayfası, bir extension), pencere ekranı doldurmadığında, ekran yatayken, çünkü yardımcı ekranı yalnızca dik okur, ya da yardımcı başarısız olduğunda. Yatay bir ekrandan yardımcı yalnızca bir sistem uyarısının düğmelerini, ekranın onları gösterdiği yerde, bir bağlantının "Open in …?" sorusu için verir.
- **Host'ta durulma:** aşağıdaki gibi, her 20 ms'de ve adlandırılabilen ya da üzerinde işlem yapılabilen şeyleri herhangi bir sırayla karşılaştırarak, sistemin
  adsız görünümlerini değil: iOS 26'da bir cam çubuk ve kaydırma kenarı efektleri bir geçişten sonra 200 ms boyunca
  gelip gider. Doğrudan bir dokunuş 50 ms'de biter, XCTest'inki ise 300-600 ms sürüyordu; bu sürede uygulama, bekleme süresi başlamadan
  tepki vermişti: hiçbir şey tepki vermemişken bekleme süresi 500 ms'dir (ekranda bir uyarı varken: 1 s), bir şey tepki
  verdikten sonra 150 ms (120 ms, bir push'un bir anlığına bıraktığı bir arama çubuğuyla yanıt verdi; 150 ve 200 ms vermedi). Ekranın kenarından
  yeni taşmaya başlamış düğümler meşgul sayılır (en çok 1,2 s): bir push eski sayfayı, gidene kadar ağaçta hiçbir değişiklik
  olmadan orada bırakır. Kaybolan bir uyarı 600 ms, beliren bir uyarı da
  450 ms boyunca meşgul sayılır. Uygulamanın erişilebilirlik bildirimleri bir durulma sinyali değildir: `RunLoopIsIdle` ve `AnimationsNonActive`
  bir push sırasında ikisi de 3 ms içinde yanıt verir. Bunların hiçbirini oynatmayan bir dokunuştan sonra bir sistem uyarısı 800 ms daha beklenir,
  çünkü izin isteyen bir uygulama kendisi bir şey göstermez. Bir sözcük değiştiyse, bir anahtarın değeri dışında, 800 ms
  durulmanın sonundan değil, o sözcüğü ilk gösteren okumadan sayılır.
- **Bir dokunuştan önce** yardımcı uygulamaya en çok 1 s boyunca `AnimationsNonActive`'i sorar: UIKit bir görünüm
  animasyondayken dokunuş almaz ve ağaç onu daha baştan, bittiği yerde gösterir. Bir dokunuştan hemen sonra istenen bir bildirim,
  o dokunuşun başlattığı animasyondan önce gelir ve eskiden sonraki dokunuşu kaybettiriyordu (fixture'da 3'te 1), bu yüzden yalnızca uygulama
  o dokunuşu işlediğini bildirdikten sonra istenir (`TouchEventsCompleted`, bir dokunuşa iki tane, en çok 300 ms: dokunulanı başka bir süreç
  çiziyor olabilir). Durulma olmadan istenen bir okuma da aynı bildirimi bekler. Hiçbir bildirim bir push'u ya da pop'u kapsamaz: ağaç son halindedir
  ve bildirimler, UIKit yeniden dokunuş almadan çok önce her şeyin durgun olduğunu söyler; geri götüren dokunuştan sonraki 560 ms içinde
  yapılan bir dokunuş, uygulama onu işlediğini bildirdiği halde 30'da 7 kez kayboldu. Bu yüzden bir dokunuş, ekranı değiştiren dokunuştan 650 ms sonrasına kadar
  bekler; bir yanıt beklemez.
- **`launch`** çalışan bir uygulamayı olduğu gibi öne getirir (`simctl launch`; simulator'ın içinden `LSApplicationWorkspace`
  yaklaşık 180'e karşı 800 ms sürdü) ve uygulama öndeyse hiçbir şey yapmaz; temiz bir başlangıç için önce onu sonlandırın.
  Uygulama birincil uygulama olunca döner. Bir açılış sırasında hiçbir uygulama birincil değildir, yük altındaki bir Mac'te saniyelerce; ana ekranın
  3 s boyunca öyle kalması uygulamanın üstünde bir sistem uyarısı demektir, bunu yalnızca runner söyleyebilir. Bir uygulama bundan sonra içerik ekleyebilir: yanıttaki bir ref
  yine de öğesine ulaşır, çünkü bir dokunuş hedefini en çok 150 ms önceki bir okumaya göre belirler.

### Ağaç

`windows[]`: `type` (erişilebilirlik pencere türü: 1 uygulama, 2 giriş yöntemi, 3 sistem, 4 overlay),
`pkg`, `layer`, `b` (`[left, top, right, bottom]`), `active`, `focused`. `overlay` hiçbir ajan göndermez: host'un kendisi onu
uygulamaların üstüne gelip giden bir sistem penceresinde, bir bildirimde, bir panelde ya da bir sistem iletişim kutusunda, cihazın platformunun söylediği gibi koyar.

`nodes[]` genişlik öncelikli sırayla: `p` (ebeveyn indeksi, bir pencere kökü için −1), `w` (pencere indeksi), `c`
(sınıf), `id` (kaynak id'si; Android'de, düğümün id'si yoksa extra'larından bir Compose `testTag`, uygulamada
değişiklik gerekmez), `t` (metin; bir alan ipucunu gösterirken yoktur), `d` (içerik
açıklaması), `h` (ipucu), `b` (ekrandaki sınırlar), `f` (bayraklar: visible 1, clickable 2, focusable 4,
focused 8, enabled 16, checked 32, selected 64, editable 128, scrollable 256, password 512, checkable
1024, long-clickable 2048).

`dark`, ekran kapalıyken true olur; bir ekran uyuklarken olduğu gibi uygulamanın pencereleri yine de listelenebilir. `moving`, bir pencere hâlâ yerine kayarken true olur; verilen yerler, pencerenin duracağı yerlerdir.

Android 4096 bayrağını (erişilebilirlik için önemli değil: bir ekran okuyucu düğümü atlar), 8192'yi (bir
ekran okuyucu düğümü çocuklarıyla birlikte tek bir birim olarak okur, Android 9+), 16384'ü (bir başlık, bir web
sayfasının h1'den h6'ya başlıkları ve bir tablonun başlık hücresi gibi, Android 9+) ve 32768'i (Compose'un yaptığı bir düğüm, listelediği `androidx.compose.ui.semantics.id` ek veri anahtarıyla, Android 8+) ekler; hepsi düğümün yerel alanlarıdır.
`z`'yi de ekler: düğümün ebeveyninin çiziminde 1'den başlayan yeri (`getDrawingOrder`, elevation sayılarak); daha yüksek
olanı olan bir kardeş onun üstüne çizilir, eşit olanlar bir şey söylemez. 0 olduğu yerde gönderilmez: bir pencerenin kökü, bir web view'in düğümleri ve 0'dan sayan bir Compose düğümünün ilk çocuğu.

`truncated`, bir sınır (derinlik, düğüm, 8 s) ya da okunamayan bir düğüm dolaşmayı yarıda kestiğinde true'dur; `left` (Android),
yalnızca bir sınır kestiğinde, bilinen ama okunmayan düğümlerin sayısıdır; her birinin altında başkaları olabilir, bu yüzden daha fazlası olabilir;
`elapsedMs` ajanın kendi süresidir; `hash` yerleşim özetidir (uygulamanın ve sistem iletişim kutularının pencerelerindeki görünür
düğümlerin sınıfı, id'si ve sınırları; metin hariç, düz bir metin düğümü yalnızca dikey olarak).

Bir test eden için hiç sözcüğü olmayan bir ağaç host'ta görüntüden okunur: ekranın bir PNG'si ilk kullanımda derlenen `mac/TextScan/TextScan.m`'ye
gider, o da Vision'ın satırlarını görüntünün kesirleri olarak yanıtlar: 3 s içinde accurate düzeyinkileri, yoksa fast düzeyinkileri; accurate tarama o görüntüye bir sonraki bakış için kendi sürecinde bitmeye bırakılır, sözcükleri okunur okunmaz ve her halükârda 5 dakika sonra silinen `0600` izinli bir dosyadadır; satırlar ağaca uygulamanın penceresinde `PictureText` sınıfı düğümler olarak
katılır. `hash` ajanınki olarak kalır. Bir cihazın `wait`'i bunların hiçbirini görmez, bu yüzden `timeoutMs` ile `check_element` o zaman görüntüyü yoklar. Kendine ait
herhangi bir sözcüğü olan bir ekran asla bu yolla okunmaz: etiketli bir düğmenin yanındaki bir canvas üzerindeki sözcükler dışarıda kalır.

### Ne hareket ediyor

Önce ağaç, sonra `take_screenshot` `watchMs`, sonra bir video: bir ağaç orada ne olduğunu söyler, tek bir görüntü de yanlış akan bir kayan yazıyı gösteremez.

`watchMs`, cihazın tek yayınının viewer'ına `{op: "watch", id, ms, strip}` ile sorar, o da `{op: "watched", id, summary, strip?}` ile yanıt verir. Başka bir sürecin penceresi isteği durum klasöründeki bir dosyayla alır; penceresi olmayan bir cihaz da o izleme için penceresiz, kendine ait bir viewer alır. Kareler, viewer'ın bir pencere için çözdükleridir; bir kez griye çevrilip 360 örnek genişliğine getirilir ve `mac/Viewer/Motion.m` içinde okunur: 24 örneklik karolar her eksen boyunca saniyenin onda biri sonra aranır, aynı yöne kayan ve birbirine değen karolar bir bölgedir ve her adımdaki kaymalarının ortası, bölgenin nasıl hareket ettiğidir. Zamanlar, bir yayının onları taşıdığı yerde cihazın yakalama zamanlarıdır, çünkü kareler yolda yığılır. Bir adım kendi uzunluğunun vermesi gerekene göre değerlendirilir, bu yüzden geç bir kare sıçrama sayılmaz.

| Söylediği            | Anlamı                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------- |
| `moves left at 80/s` | bütün izleme boyunca, bir `tap_screen`'in birimleriyle sabit hız                             |
| `smoothly`           | saniyenin onda biri ölçeğinde hiçbir şey onu bozmadı                                         |
| `jumped 40 at 1.2 s` | bir adım, süresinin vermesi gerekenden o kadar ileri gitti                                   |
| `ran backwards`      | olağan yönünün tersine gitti                                                                 |
| `stopped`            | hareket eden adımların arasında, içinde hiçbir şey hareket etmedi                            |
| `cut at x 240`       | devam edecek kadar yol almış olsa da orada, ekranın içinde biter                             |
| `changes`            | bir karenin izleyebileceği bir yönü olmadan değişir, dönen bir gösterge ya da bir solma gibi |

Sınırları önemli oldukları yerde söylenir: niyeti değil hareketi okur; bir video ya da oyun gibi ekranın büyük kısmının aynı anda değişmesine gürültü denir; saniyede 15 karenin altında hızlar ve sıçramalar tahmindir; saniyede yaklaşık 650 point'ten hızlı bir fırlatma kaybolur; bir bölge de bir karodan, bir telefonda yaklaşık 27 point'ten daha ince olamaz. Yayını olmayan bir cihaz neyin eksik olduğunu söyleyerek reddeder.

Maliyet, hiçbir pencere açık değilken bir iOS 27.2 simulator'ında ve bir API 34 emulator'ında: 3 s'lik bir izleme simulator'da 4,1 s'de, bir yayının başlayıp durulması gereken emulator'da 7,0 s'de, 10 ile 40 arası yükte yanıt verdi. Bir iPhone 13 Pro Max'te 3 s'lik bir izleme, saniyede 61 ile 62 kare arası bir yayınla, 4,5 ile 5,2 s'de yanıt verdi ve `device-tests/watch.test.ts` 7'de 7 geçti. Hiçbir pencere açık değilken bir Samsung A52'de 3 s'lik bir izleme, saniyede 82 ile 85 kare arası bir yayınla, 10 ile 20 arası yükte 7,2 s'de yanıt verdi ve `device-tests/watch.test.ts` 7'de 7 geçti, her hata adıyla söylendi. Bir Xiaomi 25078RA3EY'de aynı izleme, saniyede 60 ile 61 kare arası bir yayınla, yük 9'dayken 4,2 ile 4,3 s'de yanıt verdi ve aynı 7'de 7 geçti. Viewer, simulator'ın izlemeleri boyunca, saniyede 120 karede, bir çekirdeğin medyan %14'ünü ve en çok %30'unu aldı. Bir yanıt, bir görüntüye karşı yaklaşık 100 karakterdir.

`strip`, izleme boyunca eşit aralıklı, yan yana en çok 8 kareden oluşan gri bir PNG ekler; zamanları yanıttadır. Dosyası okunur okunmaz silinir.

### Durulma

`settle {quietMs (200), maxMs (3000)}` ile ajan, işlemden sonra ekran
`quietMs` boyunca durgun kaldığında onu durulmuş sayar:

- her okuma yalnızca bir öncekinin değil, son değişikliğin yerleşimini gösterir; böylece yavaş bir hareket birikir
  ("aynı yerleşim": aynı görünür düğümler, sınıf ve id, aynı sırada, her biri yerinin 8 piksel yakınında; düz bir
  metin düğümü yalnızca dikey olarak);
- `quietMs` boyunca yerleşimi oynatan erişilebilirlik olayı yok (odak ve yalnızca metin olayları sayılmaz; olaylar
  tek başlarına durulmayı en çok `quietMs`'in iki katı kadar tutar, çünkü sonsuz bir animasyon hiç sessizleşmez);
- meşgul bir şey yok: bir ekran var (iki ekran arasında 100 ile 500 ms boyunca yalnızca durum çubuğu vardır), görünür
  ve ilerleme göstermeyen bir ilerleme çubuğu yok (bir döner simge, bir yükleme çubuğu, aralığı olmayan ya da
  Android 16'dan itibaren belirsiz türde aralığı olan: sayılardan bir aralığı olan biri yerinde
  durabilir) ve duracağı yer bilinmeyen, ekran dışında bir uygulama penceresi yok.

Okumalar uygulamaya yük bindirir, bu yüzden bir okuma ancak bir şeye karar verebildiğinde yapılır. Android'de: ekran yokken
ya da bir pencere geçişi sürüp yeni penceresini henüz göstermemişken hiç yapılmaz (geçiş WMS'ten gelir,
`syncInputTransactions(true)`, API 31+, bir okumadan önce ve durulmayı bitirecek bir okumadan sonra yeniden sorulur, çünkü
bir okuma, uygulamanın meşgul olduğu bir tıklamadan sonra onun UI thread'inde çalışır; bu, henüz olayı olmayan eski bir pencerenin
durgun bir ekran sayılmasını önler); bir değişiklik gören bir okumadan 40 ms sonra bir tane daha, çünkü olaysız bir hareket
yalnızca okumalarda görünür; değilse bekleme süresinin biteceği anda ya da yerleşimi oynatan bir olay gelirse daha erken.
`before` biliniyorsa ilk okuma bekleme süresinin sonundadır; bir bekletmenin ardından hemen gelir, yeni bir pencerenin
ondan sonra gelen ilk yerleşim geçişleri bir sonrakinde görünür. Bir pencerenin yalnızca sınırlarını değiştirmesi,
API 34+'ta yerleşimi oynatan bir olay değildir. WMS ekrandaki her animasyonu, öndekinin arkasındaki bir uygulamanınkini de, en çok
5 sn bekler: ancak bu sınırda yanıtladığı biri bitmez, bu yüzden daha erken bir yanıt gelene dek ne dokunuş ne okuma onu bekler.

**Kayma sırasında yanıtlar.** API 34+'ta ekran boyutundaki bir uygulama penceresi ekranı dolduracak şekilde
durur, bu yüzden düğümlerinin yerleri, pencere o an nerede olursa olsun `getBoundsInWindow`'dan verilir: yanıtın
içeriği ve yerleri durmuş ekranınkilerdir. Görünürlüğü de durmuş halinkidir: üstteki bir pencerenin altındaki
bir düğüm görünmez, kaymanın kestiği bir düğüm ise onu tutan görünüyorsa görünür sayılır. Kesilen, ekranın değil pencerenin bölgesinin
bütünüyle dışında kalandır: bir Xiaomi'de bölge ekranın tam bir genişlik yanında duruyor ve saydam bırakılmış bir çekmece dahil
her düğümü, uygulamanın her biri için söylediğiyle birlikte tutuyordu. `settled` anlamını
korur (içerik bekleme süresi boyunca durgun kalmıştır). `settle.moving` (ve bir ağaçta `moving`) bir geçişin
hâlâ sürdüğünü söyler. Her işlem ve ekran görüntüsü, süren bir geçişin bitmesini cihazda bekler. Başka her pencere biçimi, kayan pencerede
görünür sanal bir düğüm (Compose, bir web görünümü: pencerede yeri yok) ve API 33 ile altı
böyle bir yanıt almaz: ajan kaymanın sonunu, sonra bekleme süresini bekler.

**Büyüyen bir pencere.** Öne getirilen bir uygulama başlatıcıdan büyüyerek gelir, bir diyalog da büyüyerek ya da ekranın
kenarının ötesinden gelebilir; platformun bu sırada onlardan okuduğu yarı yoldadır ve bir Flutter uygulamasının düğümlerinin
pencerede verecek yeri yoktur. API 34+'ta kökü penceredeki boyutundan küçük, iki yönde aynı oranda çizilen bir pencere
büyümektedir; böyle biri, ekranın dışına taşan bir uygulama penceresi ya da kayan bir pencerenin yeri olmayan düğümleri
varken bir okuma cihazda bekler, bir öncekinden 40 ms sonra bir okuma, en çok 1 sn; bir işlemden sonraki bekleme de meşgul
bir ekrandaki gibi bekler. WMS'in kendi yanıtı yol göstermez: yerler hâlâ yarı yoldayken geçişin bittiğini söyler. Süresi
dolan bir beklemenin tamamında yerinden kıpırdamayan bir pencere, sistemin sığdırmak için ölçeklediği bir uygulama gibi,
okumalar onu öyle buldukça yeniden beklenmez. Durgun bir ekranda bir okumanın fazladan hiçbir maliyeti yoktur. Bir API 36 emulator'ında
ayarlar sayfasındaki bir Flutter uygulaması ana ekrandan `launch_app` ile geri getirildiğinde 19 açılışın 18'inde alt çubuğu
2211 üzerinden y 1968 ile 2049 arasında yanıtlanıyordu, hemen ardından ref ile bir dokunuş 10'da 10 üstündeki satıra gidiyordu;
şimdi 12'de 12 durmuş haliyle, aynı makine yükünde 441 ile 457 ms yerine 677 ile 728 ms'de yanıtlanır, dokunuş 6'da 6 hedefine
varır, animasyonlar 5 kat yavaşken de 3'te 3. Başka bir uygulamanın açılışının üstündeki bir giriş sheet'i 6'da 6 ekranın sağ
kenarının ötesinde okunuyordu (düğmesi 1080 genişlikteki bir ekranda x 1869 ile 1892 arasında); şimdi 3'te 3, 0,4 ile 0,8 sn
sonra, durmuş haliyle okunur. API 34'ün altında hiçbir pencerenin büyüdüğü bilinmez.

Yük altındaki bir cihazda bekleme süresi (en çok 4×), ajanın kendi okumalarının okunan düğüm başına yakın geçmişteki en iyilerinden
ne kadar yavaş olduğuna göre uzar: yavaş bir cihaz tepkisine de daha geç başlar.

**Durmadan hareket eden bir parça.** Kendi kendine dönen bir afiş yerleşimi sürekli oynatır ve uygulamanın olaylarını hiç kesmez: bir durulma `maxMs`'e kadar sürüyor, bir okuma da uygulamaya sessizleşmesi için tanıdığı saniyeyi bekliyordu. Yalnızca tek bir görünümün altında farklılaşan iki okuma, o görünüm ikisinde de yerindeyse ve ekranın yarısından küçükse, orada bir hareket görmüştür. Okumalar aynı görünümün altında, aralarında 300 ms geçmeden, 1 s boyunca hareket görmeyi sürdürdüğünde, ki bu bir sayfanın ya da bir sheet'in kaymasından uzundur, görünümün döndüğü bilinir. Yalnızca kendi kendine hareket eden sayılır: işlem başlarken olaylar geliyordu ve ondan önceki 3 s içinde hiçbir işlem gitmemişti; bir kaydırmanın fırlattığı bir satır bu sürede durur. O andan sonra yalnızca onun altındaki bir değişiklik durulma için değişiklik sayılmaz, bir yanıtın taşıdığı özet görünümün tuttuklarını dışarıda bırakır ve olaylar gelirken istenen bir okuma, ekranın geri kalanını son yanıttaki gibi gösteriyorsa hemen yanıtlanır. Başka her yerdeki bir değişiklik eskisi gibi değişikliktir: bütünüyle değişen bir ekran durulmuş sayılmaz ve biten bir kayma beklenir. Ardından durulma gelmeyen bir işlemden sonraki 1 s içinde bir okuma olayları eskisi gibi bekler. Bir okumanın bütün beklemesi boyunca hiç kesilmeyen olaylar da görünümü adlandırır; arkalarında hiçbir yerleşim değişikliği yoksa, dolan bir çubuk gibi, aynı yerleşimin durgun olduğunu söyler. 30 s boyunca hareket ettiği görülmeyen bir görünüm artık bilinmez. Fixture'ın `banner` ekranında, API 35 emulator'ında, host yükü 10 ile 25 arasındayken, `read_screen` bundan önce ortanca 1131 ile 1181 ms sürüyordu, şimdi 23 ile 25 ms sürüyor; bir düğmeye dokunuş 4163 ile 4325 ms sürüyor ve hiç durulmuyordu, şimdi 562 ile 658 ms sürüyor ve 10 seferin 10'unda duruluyor; ona açılan bir bağlantı 5.3 s sürüyordu, şimdi 1.3 s, ilk seferinde 2.5 s sürüyor. Durgun bir ekranda bir okuma 12 ile 13 ms, bir dokunuş 296 ile 396 ms sürüyor; önce 14 ile 27 ms ve 399 ms idi. Afişin ekranında başka bir ekran açan bir dokunuş 20 seferin 20'sinde o ekranla yanıtlandı; `showcase` ekranının bir satırını fırlatan bir kaydırma da 16 seferin 16'sında satır durmuşken yanıtlandı. iOS 26.5 simulator'ında bir okuma fixture'ın `ticker`, `copies_banner` ve `marquee` ekranlarında ortanca 25 ile 29 ms, ana ekranında 21 ms sürdü.

**Durmadan hareket eden bir parça, iOS'ta.** iOS olay göndermez, bu yüzden bir durulmanın okumaları tek başına karar verir; runner'da ve host'un bir simulator için yaptığı durulmada tek bir kuralla, ikisi de `runner-rules.json` içindeki durumlara bağlıdır. İki okumanın altında farklılaştığı parça, yer değiştiren, gelen ya da giden her düğümü tutan en alttaki görünümdür; kendisi ikisinde de yerindedir ve ekranın yarısından küçüktür. O görünüm ekranın kendisiyse, SwiftUI bir slayt sırasına kendi görünümünü vermediği için, parça o düğümlerin içinde durduğu, ekranı boydan boya geçen şerittir; ekranın yüksekliğinin yarısından kısadır ve düğümlerin türleri ve kimlikleriyle adlandırılır, böylece şeridin içine gelen başka bir düğüm ona ait sayılmaz. Okumalar aynı parçanın altında, bir okumanın bitişiyle sonrakinin başlangıcı arasında 300 ms geçmeden, 1 s boyunca farklılaşmayı sürdürdüğünde parçanın döndüğü bilinir ve o andan sonra yalnızca onun altındaki bir değişiklik durulmayı tutmaz; 30 s boyunca hareket ettiği görülmeyene kadar. Bunu yalnızca bir dokunuşun, bir basılı tutuşun ya da bir tuşun ardından gelen durulma öğrenir, o da ondan önceki 3 s içinde hiçbir işlem gitmemişse: bir kaydırmanın ya da bir hareketin oynattığı şey, ne kadar sürerse sürsün beklenir. Başka her yerdeki bir değişiklik eskisi gibi değişikliktir. Bir simulator'da host parçayı, kenardan kayan bir sayfa saydığı şeyin ve dokunuşun ekranı oynatıp oynatmadığının da dışında bırakır. Sistem uyarısı için bekleyiş de ikisinde de onu dışarıda bırakır: parçanın altından başka hiçbir şeyi değiştirmeyen bir dokunuş, durgun bir ekrandaki gibi 800 ms izlenir; önceden parçanın kendi hareketi dokunuşun sayılıyor ve hiçbir uyarı beklenmiyordu. Özet ve bir okuma olduğu gibidir. Bir başlatmanın ya da bir bağlantının ardından, host'taki okumalarla gelen durulma da bir parçayı öğrenir, her biri için yeniden ve yalnızca kendisi için: parça bilinince `settled` yanıtı verir ve onu `moving:` ardından adlandırır; önceden `maxMs`'e kadar sürüyordu. Bir spinner onu, bir işleminkini tuttuğu gibi tutar. `copies_carousel` ekranında, fixture onunla başlatılmışken, host yükü 5 ile 8 arasındayken, bu durulma 1269 ile 1381 ms sürdü, 20 seferin 20'sinde. Fixture'ın `copies_carousel` ekranında, iOS 26.5'li bir iPhone 17 simulator'ında, host yükü önce 85 ile 116, sonra 7 ile 30 arasındayken, bir düğmeye dokunuş host'un kendi dokunuşuyla ortanca 3098 ms, yalnızca runner ile 3355 ms sürüyor ve ikisinde de 8 seferin 0'ında duruluyordu. Bir satır ekleyen bir dokunuş ilk seferinde, slaytlar öğrenilirken, 1378 ile 1399 ms ve 1655 ms, ondan sonra ortanca 322 ile 328 ms ve 663 ms sürüyor, 16 seferin 16'sında ve 8 seferin 8'inde duruluyor; yalnızca bir metni değiştiren, bu yüzden de bir uyarı için izlenen bir dokunuş ortanca 1528 ile 1540 ms ve 1650 ms sürüyordu, host bu izlemeyi sözcükten saymaya başlamadan önce. Adımları 300 ms arayla gelen ve durulmaya penceresini bırakan `copies_banner` ekranında bir dokunuş ortanca 552 ve 646 ms sürüyordu, şimdi 567 ile 579 ve 641 ms sürüyor; durgun bir ekranda 363 ve 640 ms sürüyordu, şimdi 366 ile 376 ve 641 ms sürüyor. Slaytlar bilinirken geri düğmesine bir dokunuş 24 seferin 24'ünde önceki ekranla yanıtlandı, `late` ekranında bir dokunuştan 0 ile 700 ms sonra gelen bir satır 120 seferin 119'unda yanıttaydı, karuselin ekranının bir dokunuştan 500 ms sonra istediği bir konum izni de host'un dokunuşuyla 26 seferin 26'sında, runner ile 18 seferin 18'inde yanıttaydı; bekleyiş parçayı dışarıda bırakmazken 10 seferin 1'inde ve 10 seferin 0'ında.

Bir yanıt asla boş bir ekran göstermez: iki ekran arasında istenen bir okuma sonrakini bekler (açık bir ekranda 2 s),
yoksa istek, bir işlemden sonra da, `NOT_FOUND` ile başarısız olur.

Bekleme süresi işlemin başından değil sonundan sayılır: iOS'ta sentezlenmiş bir dokunuş tek başına
300–600 ms sürer ve başından sayılan bir bekleme süresi uygulama dokunuşu almadan tükeniyordu (300 ms
geç tepkiler 10 seferin 10'unda kaçırıldı). İlk okuma, `before` ajanın yakın zamanda gönderdiği bir yerleşimi adlandırdığında onunla karşılaştırılır
(değilse ilk okuma bir değişiklik sayılır), bu yüzden hiçbir şeyi değiştirmeyen bir işlem döndükten
`quietMs` sonra biter. iOS'ta hiçbir şeyi değiştirmeyen, işlem yapılabilir bir dokunuş sonra en çok 0,8 s boyunca bir
sistem uyarısı gelip gelmediğini izler ve ekran bu izlemeden sonra yeniden okunur: bu bekleme ajanın kendisinindir, ayrı tutulup `idleMs` olarak söylenir
ve hiçbir `ms`'e girmez, böylece bir adım iki platformda da aynı okunur; bir dokunuşun yanıtı da hiçbir uyarı gelmediğini söyler. Ajanın böyle bir izleme
yapmadığı yerde, Android'deki gibi, yanıt geldikten sonra aynısını host yapar: ekranı değişmemiş bulduğu işlem yapılabilir bir dokunuş 0,8 s izlenir ve bir
değişiklikten itibaren yeniden durulanır;
klavyesi kapanınca hareket eden bir uygulama dokunuştan 300 ms kadar sonra değişmiş ve "no change seen" ile yanıtlanmıştı. Bir kontrolün kopyası olan
bir ekran, `before` gönderildiği gibi, gizli kopyaları dışarıda bırakılarak karşılaştırılır. Durulma işlemden sonra
`maxMs` dolunca durur; sonuç `settled`'ı, süreyi, okuma sayısını ve kullanılan bekleme süresini söyler.

Noktası, `before`'un adlandırdığı ekranda tepki verebilecek hiçbir şeye denk gelmeyen bir dokunuş (düz metin, bir görsel,
boş alan; tıklanabilir, uzun tıklanabilir, düzenlenebilir ya da işaretlenebilir bir düğüm ya da onların içindeki bir şey değil, bir
web, harita ya da surface görünümü değil, klavyenin ya da başka bir pencerenin üstündeki bir nokta değil) 80 ms'lik bir bekleme süresi kullanır.

Bekleme süresinin yakaladıkları, fixture'ın geç tepki ekranında ölçüldü (emulator, host yükü yaklaşık 10; 200 ms
satırı bugünkü durulmayla gecikme başına 15 dokunuşla, diğerleri önceki durulmayla 50 ile; yük altındaki bir host'ta bekleme süresi
uzar):

| bekleme süresi      | yakalanan tepkiler          | kaçan           |
| ------------------- | --------------------------- | --------------- |
| 200 ms (varsayılan) | 250 ms'ye kadar her gecikme | 300 ms'de 15/15 |
| 250 ms              | 250 ms'ye kadar             | 300 ms'de 10/50 |
| 300 ms              | 300 ms'ye kadar             | 350 ms'de 49/50 |

Bunu yeniden çalıştırmak için `node packages/appdyno/scripts/settle-proof.mjs <serial>` (bekleme süresini `QUIET` ayarlar) ya da
bir simulator için yanındaki `ios-settle-proof.mjs <simulator id>` çalıştırın. Önce derleyin, sakin bir Mac'te.

Bekleme süresinden geç başlayan bir tepki (bir ağ yanıtı, bir zamanlayıcı) beklenmez: onun yerine öğeyi
bekleyin. Tıklanabilir olarak işaretlenmemiş bir görünümdeki dokunma dinleyicisi tepkisiz sayılır;
80 ms içinde tepki veren bir dinleyici yakalanır (30 ms'de 0/50 kaçırıldı), daha yavaşı yakalanmaz.

### Animasyonlar

`animations.set {off}` (host: `--animations off`, `APPDYNO_ANIMATIONS=off`,
`AndroidDevice`'ın `animations` seçeneği) üç sistem animasyon ölçeğini 0'a ayarlar. Bunu isteyen son bağlantı gittiğinde
ölçekler eski hallerine döner; ajan önce ölürse onu izleyen ayrı bir shell süreci onları geri getirir
(bir saniye içinde). Bir oturumun ilk performans ölçümü onları oturumun geri kalanı için
geri koyar, çünkü bir ölçüm bir kullanıcının gördüğünü görmelidir. `doctor --serial` 0'da bırakılmış ölçekler hakkında uyarır (bir oturum
sırasında yeniden başlatma onları öyle bırakır).

`set_device` `animations` ve `reduce_motion` (Android: aynı üç ölçek) da onları değiştirir. Eski değeri bir seferde
yalnızca biri tutar: önce seçenek bırakır, ajan ölçekleri geri koyar ve eski değer ancak ondan sonra
okunup not edilir, böylece hiçbiri diğerinin üstüne geri yükleme yapmaz.

### Yön

`orientation.set {rotation}` ekranı o dönüşte sabitler, bu da döndürme kilidini etkinleştirir. Bir host bulduğu kilidi
ve kullanıcı dönüşünü (`accelerometer_rotation`, `user_rotation`) bir koşul olarak not eder; bunlar
`set_device restore` ile ve oturum sonunda, komut satırınınki yalnızca restore ile geri konur. Ajan UI automation'ı
bırakırken bağlantı, bağlandığında bulduğu dönüşü geri koyardı; bu yüzden ajan ona host'un not ettiği, `kept` ile
gelen dönüşü bıraktırır ve ardından o dönüşü yazar; başka biri, bir penceredeki kişinin dönüşü gibi, önceki haline döner,
ajan UI automation'ı bırakmadan önce, bir telefonunki oturum sonunda olduğu gibi, sona erdiğinde de: kendine ait bir
shell onun bitmesini bekler ve o dönüşü geri koyar.

Bir kişinin dönüşünün üstüne bir host ekranı döndürdüyse, kişinin dönüşü o host kendininkini geri koyunca eski haline döner. Bunu
ayarlar tek başına söylemez: SystemUI, kilitli bir ekran dik konuma geldikten az sonra, arada yazılanın da üzerine 0
dönüşünü yazar. Bu yüzden geri koyma kendini cihazda, aynı komutta bildirir: `debug.appdyno.turn_back` özelliği geri konan kullanıcı
dönüşünü ve kilidi `1 0` biçiminde tutar. Ajan, bir host ekranı bir kişinin dönüşünün üstüne döndürürken onu boşaltır; onu yazmayan
bir host için ayarlara bakar. Yeniden başlatma onu siler.

`orientation.get` (iOS), cihazın dönüşünü `orientation.set`'in aldığı biçimde `{rotation}` olarak yanıtlar; düz yatan bir
cihaz için 0. Döndürme kilidi olmayan bir simulator'da host bir dönüşten önce bu dönüşü not eder ve Android'de kilidi
nasıl geri koyuyorsa onu da `orientation.set` ile geri koyar.

### Erişilebilirlik denetimi

`audit` (host API'si `device.audit()`) ekranın erişilebilirlik sorunlarını yanıtlar; her birinde `type`, motorun
`rule`'u, bir `message`, öğenin dokunma birimlerindeki kutusu `b` ve öğenin kendisi (`c`, `id`, `d`, `t`) vardır:

- iOS: platformun öndeki uygulama için kendi denetimi (`performAccessibilityAudit`, Xcode 15+), türler
  `contrast`, `elementDetection`, `hitRegion`, `sufficientElementDescription`, `dynamicType`,
  `textClipped`, `trait` (`types` bazılarını seçer). Runner her sorunu kendisi alır, böylece hiçbiri bir
  test hatasına dönüşmez. Platformun çalıştıramadığı bir denetim `UNSUPPORTED` yanıtını verir.
  `types` `contrast`'ı dışarıda bırakmadıkça host ardından runner'ın ağacını ve bir PNG ekran görüntüsünü okur ve her `StaticText`'in etiketini ve her alanın sözcüklerini aşağıdaki gibi ölçer (bir anahtarın değeri durumudur, çizdiği sözcükler değil): Apple'ın `contrast` sorunu kutusundaki öğe için host'un `measured`'ını taşır ve yalnızca host'un kendi bulgusu orada 1.4.3'ü karşılamadığında ikinci bir bulgu değildir, başka yerde bir kişiye kalır; `alsoRan` `text-contrast`'ı adlandırır.
- Android: host'un tek bir `a11y.read` (ağaç; her metin düğümü için kaç karakterin
  görünür bir yeri olmadığı: çerçeveyle kesilmiş ya da üç noktayla değiştirilmiş, düğüm başına uygulamaya bir çağrı, en çok 1,5 s;
  düğümlerin gezinme ipuçları, dolaşmadan sonra çözülür, en çok 300 ms) ve bir PNG ekran görüntüsü üzerindeki denetimleri: `hitRegion` (48×48 dp'nin altında bir kontrol), `contrast` (ekran görüntüsünün piksellerinden,
  7:1'in altındaki metin), `imageContrast` (dokunulan ya da
  adlandırılan, 12–96 dp, 3:1'in altında bir simge), `sufficientElementDescription` (bir ekran okuyucunun
  adlandıramadığı bir kontrol, alan ya da simge), `duplicateLabel` (aynı şekilde okunan kontroller), `textClipped`. Bunlardan biri olmayan bir tür istenirse yanıt `UNSUPPORTED` olur. Ekranın ya da kayan bir
  kapsayıcının kenarıyla kesilen öğeler ölçülmez; erişilebilirlik için önemli olmayan düğümler
  atlanır. Renkler bir metnin yüksekliğinin orta yarısından, kenarlarından 6 dp içeriden okunur (bir
  düğmenin saydam iç boşluğu onun rengi değildir) ve bir simgenin iç %70'inden. Sonuç, ekran okuyucunun
  okuma sırasını çıkaran bir çağıran için o okumayı (`read`: ağaç ve gezinme ipuçları)
  taşır. Her sorun bir hüküm değil, bir gözlemdir: kuralının kimliğini `rule` olarak
  (`target-size`, `name`, `field-label`, `text-contrast`, `nontext-contrast`, `duplicate-name`,
  `text-clipped`), `source: appdyno`'yu ve `measured` içinde ölçüleni yuvarlanmadan taşır: bir
  kontrastın oranı ve renkleri, bir hedefin dp cinsinden boyutu, bir metnin kesilen karakterleri.
  Core'daki kurallar (`evaluate`) onları bir WCAG standardına göre değerlendirir; 4.5:1 ya da üstündeki bir metin, ya da 3:1'deki büyük bir metin, orada bir bulgu değildir.
  API 30'dan itibaren okuma her metin düğümünün `rendering`'ini verir: px cinsinden boyutunu ve `unit`'ini, API 37'den itibaren de renklerini, `0xAARRGGBB` olarak `text` ve `bg`'yi, ve `alpha`'sını; düğüm başına uygulamaya bir çağrı, toplamda en çok 1 s.
- Kontrast, ikisinde de: bir görüntünün renkleri, parçalarına göre (cICP, iCCP, sonra sRGB) profilinin renkleridir. Hiçbiri olmayan `untagged`'dır ve WCAG 2.2'nin dediği gibi sRGB okunur, meğer ki bir gAMA ya da cHRM parçası sRGB'ninkinden başkasını desin; bu ve bu host'un okumadığı bir profil `unknown`'dır, öğeleri de `colours-unknown` sayılır. Display P3, matrisiyle sRGB'ye çevrilir ve 16 bitlik örnekler bütün okunur.
  Bir metnin arka planı, çerçevesinin 2 px içindeki halkanın en sık rengidir; ikisi uyuştuğunda ya da bölgenin yarısını doldurduğunda (bir düğmenin dolgusu) bölgenin kendi en sık rengi. Rengi, ondan en uzak %10 pikselinin ortancasıdır. Rengine ulaşamayacak kadar ince bir çizgi `lowerBound` verir. Geri kalanın %80'inden azı arka planın parlaklığının %2'si (artı 0.05) içinde olduğunda `bgRange`, 5. ve 95. yüzdeliklerine karşı oranları verir; tek bir arka plan üzerinde ikinci bir mürekkep (başka bir renk tonu, başka bir koyuluk ya da arka planın öbür yanında bir renk) düşük oranı verir, ana mürekkebinki `other`'dadır; ana mürekkep de başarısız olmadıkça bir kişiye kalır.
  Bir uygulamanın bildirdiği renkler (Android 37: kendi opak arka planı üzerinde opak bir metin, üstünde hiçbir şey soluklaştırılmamış) ölçünün kendisidir, piksellerin verdiği de `pixels`'tadır; ikisi uyuştuğunda ancak `certain`'dır, pikseller onlardan 3:1'in ya da 4.5:1'in öbür yanındaysa bir kişiye kalır. sp cinsinden bildirilen bir boyut yalnızca varsayılan metin ölçeğinde alınır, birimi olmayan hiç alınmaz; daha küçük bir ölçekte bir metnin çerçevesi hiçbir şeyi sınırlamaz ve bir çerçevenin 3:1 ya da üstünde sınırladığı bir başarısızlık ancak `likely`'dir.
  Ölçülmeyen, `notMeasured` içinde kurala ve nedenine göre sayılır: `cut`, `covered` (başka bir pencere, klavye, bir çubuk ya da bir uyarının veya bir sayfanın perdesiyle), `off-screen`, `secure`, `colours-altered` (bir simulator'ın renk filtresi), `colours-unknown` (okunmayan bir profil ya da okunamayan bir filtre), `too-small` ve `unread` (arka plandan ayrı mürekkep yok ya da bir resim olan bir simge).
- Sınırlar: Compose'un üç noktayla kısaltılmış metni bulunmaz (Compose karakterlerinin yerlerini başka bir
  ölçekte ve hepsini metnin içinde bildirir);
  bir görüntü ya da gradyan üzerindeki bir metin arka planlarının aralığıyla değerlendirilir, aralık eşiği kapsadığında karar bir kişiye kalır; birden çok renk üzerindeki bir simge `unread` sayılır.

### Bir yayın (Android)

`stream.start` isteyen bir bağlantı bitene kadar video kareleri (tür 2) alır; nasıl biterse bitsin, ekran ve
codec onunla birlikte serbest bırakılır. Her bağlantı gibi aynı token ile gelir ve ajanın boşta kapanması için de bir bağlantı
sayılır. `touch`, `stream.clock`, `stream.sync`, `stream.status` ve `person.here`, cihaz işinin tek hattında değil bağlantının kendi
thread'inde yanıtlanır: bir kişinin parmağı hiçbir durulmayı beklemez.

- `stream.info {w, h, codec, mode, crop?, keepsSending?}` ajanın kendi mesajıdır, id'si yoktur ve her kodlayıcının ilk
  karesinden önce gelir: boyutu ve `mode` içinde kodlayıcı ile merdivenin basamağı. `crop` bir telefonunkidir: görüntü
  ekrandan büyüktür, ekran onun sol üstünde durur. `keepsSending` de bir telefonunkidir: durgun bir ekran gelmeyi sürdürür,
  her kare aynı birkaç bayta kodlanır; viewer her birini çözer ve biri daha fazlasına kodlanana kadar saniyede dördünü gösterir.
- `stream.end {why}` devam etmeyeceğini söyler: merdivenin her basamağı başarısız oldu.
- `stream.counters {...}` ve `stream.turns {turns}` bir telefonunkidir: yayınının şimdiye kadar adıyla saydıkları ve
  görüntüyü dik duruma getiren çeyrek dönüşler, çünkü o yayındaki hiçbir şey bunu söylemez. Viewer'a aynı pipe üzerinden ulaşırlar.
- Bayraklar: 1 bir keyframe, 2 parametre kümeleri. Yakalama zamanı ekranın kendisinindir, `System.nanoTime`'ın saatinde;
  `stream.clock` bunu, host'un farkı en kısa gidiş-dönüşüyle bulması için `now` içinde yanıtlar.

Viewer bunların hepsini ajanla, aralarında host olmadan, kendisi konuşur; bu yüzden bu adlar ve alanlar
`METHODS` ve `NOTIFICATIONS` içinde, `packages/protocol/src/messages.ts`'te kendi fixture'larıyla durur ve
`packages/protocol/test/native.test.ts` bunlar için viewer'ı ve iki ajanı da okur.

**Merdiven**, bir kodlayıcı başarısız olduğunda: aynı basamak 500 ms arayla üç kez daha; şu boyutlardan her biri aşağı doğru:
`{2560, 1920, 1600, 1280, 1024, 800}`; her boyutta diğer codec; her boyutta ilk codec'in yazılımsal bir kodlayıcısı.
10 s çalışıp sonra başarısız olan bir kodlayıcı basamağını korur. `failFirst: n` bir test için sonraki n tanesini başarısız yapar.

**Geri basınç**: en çok üç kare bekler. Soket doluyken bir kare atılır ve bir sonraki keyframe'e kadar her kare de;
o keyframe istenir: görüntü bir an donar ve asla yanlış olmaz.

**Hareketsiz bir ekranın keyframe'i**, `stream.sync` ile ya da bir kare atılınca istendiğinde, yeni bir kodlayıcının ilk karesidir.
İstek, kodlayıcıya verilen sonraki kareyi işaretler; hareketsiz ekran ona kare vermez: 300 ms boyunca kare gelmezse ajan yeni bir
kodlayıcı başlatır ve keyframe bir emulator'da 445-489 ms sonra gelir; önceden 5 s içinde gelmiyordu.

Bir emulator'ın konuk kodlayıcısı bunun gibi çalışır ve saniyelerce geride kalır: bkz. [mirror.md](mirror.tr.md).

### Bir telefonun ekranı kapanır

Karanlık bir ekrandaki dokunuş hiçbir pencereye ulaşmaz ve hiçbir şey bunu söylemez: ajan onu önce `SCREEN_OFF` ile reddeder, host da telefonu
uyandırıp yeniden dener. Uyandıktan sonra uygulama, dokunuş alabilmeden önce ekranda olur. Bir Xiaomi'de (HyperOS, Android 16), onu uyandıran okumadan 0 ile 4 s
sonraki dokunuşlarda 14'ün 6'sı kayboldu; kayıplar 1,5 s sonrasına kadardı, 4 s'de hiç yoktu; odak zaman zaman hiçbir şeyde ya da launcher'ındaydı; 10 turda daha
düğme hiç görünmedi. Host odağın 600 ms boyunca sabit kalmasını beklediğinde 15'in 15'i uygulamaya ulaştı ve her turda düğmesi vardı. Bunlar
küçük sayılar. Uzun bir ölçüm de onu uyandırır: karanlık bir telefon hiçbir uygulama başlatmaz ve `am start` `UNKNOWN (0)` okur. Ekranı
açık bir telefonda bir ölçüm ve canlı bir görüntü, ekranın zaman aşımını `person.here` ile yeniden başlatır: bir okuma, bir uygulamanın
başlatılması ve `KEYCODE_WAKEUP` bunu yapmaz ve 60 s'si dolmak üzere olan bir telefon işin ortasında kararıyordu. Bunu bir tuş yapmaz: tuş, yanıt
vermeyen bir uygulamayı bekler, bunu gösteren testte 12 s, ve sistem o uygulamayı yanıt vermiyor sayar.

Yalnızca kararmış bir ekran uyanıktır ve orada hiçbir ret bir dokunuşu durdurmaz. Yine de o Xiaomi'de, son dokunuştan 42 s sonra, `dumpsys display` `policy=DIM` okurken, ekranı aydınlatan dokunuş hiçbir pencereye ulaşmadı: ajan bir dokunuş bildirdiği halde 3'ün 3'ü kayboldu, 25 s'lik sessizlikte ise hiçbiri kaybolmadı. Sistemin odağı uygulamadaydı ve telefon uyanıktı, bu yüzden yol üzerindeki hiçbir şey bunu söylemedi. Ajan artık herhangi bir parmak inmeden hemen önce sisteme bir kişinin burada olduğunu söyler ve aynı 3 dokunuş da uygulamaya ulaştı. Yalnızca sessiz bir aradan sonra başarısız olan bir test genellikle budur: biri dosyasının sırasında 4'te 4 başarısız oldu ve tek başına geçti.

### Bir telefonun kurulum soruları

`manage_app install`, `adb install` çalışırken telefonun odaklı penceresini düz bir `dumpsys` ile izler ve iki pencereden biri odağı alana kadar
başka hiçbir şey yapmaz, böylece soru gelmeyen yerde hiçbir ajan başlatmaz ve bekleme eklemez. Yalnızca o çağrı sırasında, o cihazda ve yalnızca dosyadaki uygulama için: adları
`.apk`'den okunur, başka birini adlandıran bir soruya dokunulmaz. `--allow-apps` ile `manage_app install` yalnızca listenin adlandırdığı bir uygulamayı, dosyanın taşıdığı kimlikle (bir `.apk`'nın paketi, bir `.app`'in `CFBundleIdentifier`'ı), cihaza bir şey ulaşmadan önce okuyarak kurar; başkasını adını söyleyerek `POLICY_DENIED` olarak reddeder. İki seçenek de bir
araç argümanı değildir: onları yalnızca sunucuyu çalıştıran kişi ayarlar. Bir Xiaomi 25078RA3EY'de görüldü (HyperOS 3, Android 16, tr-TR, Play Store 53.8):

| pencere                                                                     | ne olduğu                             | ne okunur                                                                            | yanıt                                               |
| --------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------- |
| `com.miui.securitycenter/...permcenter.install.AdbInstallActivity`          | "install over USB?", 10 s sonra hayır | id'ler: `android:id/button2` kabul eder, `android:id/button1` reddeder ve geri sayar | `button2`; asla `do_not_ask_checkbox`               |
| `com.android.vending/...protectdialogs.activity.PlayProtectDialogsActivity` | "send app for a security check?"      | id yok: "Send this time" ve "Always send unknown apps" yanında "Don't send"          | "Don't send", herhangi bir bayrakla ya da bayraksız |
| aynı pencere                                                                | "unsafe app blocked"                  | id yok: "More details", sonra son satırı "Install anyway" olan bir metin             | dokunulmaz; `--accept-install-warnings` onu geçer   |

Xiaomi'nin sorusu her dilde tanınır. Play Protect'in iletişim kutularının id'si yoktur, bu yüzden düğmeleri yalnızca sözcükleriyle ayırt edilebilir ve yanlış bir tahmin
özel bir build'i Google'a gönderebilir. Buradaki sözcükler Play Store'un kendi kaynaklarından, İngilizce ve Türkçe olarak alındı; yalnızca Türkçeleri bir ekranda görüldü. Başka
bir dildeki bir iletişim kutusu ya da o pencerenin başka herhangi bir iletişim kutusu alıntılanır ve bir kişiye bırakılır. Yani örneğin Almanca bir telefonda bir kurulum, o soru
geldiğinde orada durur ve bunu söyler.

Uyarı, `targetSdk` 24 için derlenmiş bir uygulamada görüldü (fixture'da `-PoldTarget`); zararsız bir uygulamayla bu telefonda gösterilebilen tek uyarı buydu ve
host onu kurulmuş bir uygulamaya kadar geçirdi (`device-tests/install-consent.test.ts`). "harmful app blocked" ya da "app scan recommended" gibi diğerleri o kaynaklarda vardır, görülmedi ve
onlardaki "Install without scanning" seçilmez. Başka herhangi bir üreticinin USB kurulum sorusuna dokunulmaz: kurulum o zaman kendi kendine nasıl bitiyorsa öyle biter.

Bir Samsung SM-A525F'in (One UI 6.1, Android 14, en-US) kendine ait bir USB kurulum sorusu yoktur: `persist.security.adbinstall`'u boştur ve kurulumlar ekranda hiçbir şey olmadan 1,1 s sürdü. Play Protect onlara yalnızca "Verify apps over USB" açıkken baktı (`verifier_verify_adb_installs`, bu telefonda bulunduğu haliyle 0). O açıkken iletişim kutuları, aynı pencerede, İngilizce olarak Xiaomi'ninkilerdi: uyarı, "More details" ve "Install anyway" seçenekle geçildi, seçenek olmadan dokunulmadı; "Send app for a security check?" da `device-tests/install-consent.test.ts` ile, 3'te 3, host'un kendisi tarafından "Don't send" ile yanıtlandı.

Başında kimse olmadan, her turda fixture kaldırılıp kurularak, 14 turun 14'ünü aldı; açık bir rapor, soğuk bir ajan ya da soru açılırken uyutulan bir ekranla 6'da 6 daha
ve derlenmiş komut satırı ve sunucu üzerinden 3'te 3. Bunlar tek bir telefonda küçük sayılar.

O telefonda gerekenler:

- Soru 0,3 ile 0,7 s arasında yukarı kayar, düğmesi son yerinde zaten okunmuştur. Bir dokunuş o zaman pencereye ulaştı ve hiçbir şey yapmadı, soru da 10 s
  sonra hayır dedi. İletişim kutusunun üstüne, kayma sırasında bir okumanın yerinin düşebileceği yere yapılan bir dokunuş kurulumu hemen iptal eder. Odak sabitlendikten sonra pencereler, 200 ms
  arayla, iki kez aynı okunmalıdır.
- Reddetme düğmesi geri sayar, ama kabul en baştan bir dokunuş alır. `persist.security.adbinput`'un 1 okunduğu bu telefonda enjekte edilen dokunuşlar engellenmez. Engellendikleri
  yerde yanıt bunu söyler ve bu aracın asla değiştirmediği "USB debugging (Security settings)" ayarının adını verir. O durum görülmedi.
- `KEYCODE_WAKEUP` bir ekranın zaman aşımını yeniden başlatmaz: telefon, soru açılırken ondan 5 s sonra uyudu ve sonra karanlıkta hayır dedi. İzleyici, kurulum beklerken
  telefon her karardığında onu yeniden uyandırır.
- "Install anyway", denendiği tek seferde anlık bir dokunuşu almadı, o zamandan beri her seferinde 150 ms basılı tutulan bir dokunuşu aldı, bu yüzden bu dokunuşların hepsi basılı tutulur. Kendine ait
  bir düğümü yoktur: dokunuş metninin son satırına gider.
- Play Protect her zaman göndermeyi sormaz. Fixture'ın ve eski hedefli build'inin her birinin ilk iki kurulumunda sordu, her seferinde hayır dendi ve o zamandan beri yaklaşık 50
  kurulumda, yeni paket adları için de sormadı (logunda `upload_requested=false`). Yani o telefonda host'un o soruya kendi yanıtı yalnızca
  kaydedilmiş ağaçlar üzerinde çalıştı. Telefonda ajanın dokunuşu da elle basılı tutulan bir dokunuş da işe yaradı. 3 dakikada zaman aşımına uğramadı.
- Bir kişinin yanıt vermesi gerektiğinde host `adb install`'u bitirir ve hemen yanıt verir. Soru telefonda kalır ve bir kişinin yanıtı uygulamayı yine kurar (bir kez görüldü).
- Önceki bir çağrıdan hâlâ açık olan bir soru, sonraki kurulumu başlamadan reddeder. Ona yapılan bir dokunuş önceki kurulumu yanıtlar, doğrulayıcı da onu geçirir,
  ve yeni kurulumun kendi sorusunu geri tutar: bir çalıştırmada o yeni kurulum, doğrulayıcı onu reddedene kadar 77 s bekledi.

## Hatalar

```json
{ "code": -32008, "message": "…", "data": { "code": "NOT_FOUND", "hint": "…" } }
```

`data.code` şunlardan biridir: `TIMEOUT`, `CANCELLED`, `DEVICE_GONE`, `AGENT_UNAVAILABLE`, `AGENT_CONFLICT`,
`AGENT_VERSION_MISMATCH`, `UNSUPPORTED`, `PERMISSION_REQUIRED`, `NOT_FOUND`, `NO_FOCUS`,
`APP_NOT_RUNNING`, `POLICY_DENIED`, `INVALID_ARGUMENT`, `STALE`, `SCREEN_OFF`, `INTERNAL`; her birinin kendine ait bir JSON-RPC kodu vardır: bu sırayla `TIMEOUT` için −32000'den `INTERNAL` için −32015'e kadar. Bu kodlar değişmez: sonradan eklenen bir kod sıradaki sayıyı alır, hiçbiri yer değiştirmez. Bilinmeyen bir metot iki platformda da `UNSUPPORTED` yanıtını verir. `AMBIGUOUS`, `CHECK_FAILED`, `BUILD_FAILED`, `DEVICE_CLAIMED`, `DEVICE_LOCKED`, `OFFLINE` ve `APP_STOPPED` bunlardan sonra gelir ve host'un kendisinindir, asla bağlantı üzerinden gitmez. `TIMEOUT`, `DEVICE_GONE` ve `AGENT_UNAVAILABLE` bir kez yeniden denemeye değer; host
salt okunur istekleri yeni bir bağlantıda kendisi bir kez yeniden dener, bir işlemi ise asla (gerçekleşmiş olabilir).

## Android ajanının yaşam döngüsü

Host ajan APK'sını cihaza gönderir (`/data/local/tmp/appdyno/agent-<sha256 prefix>.apk`, yalnızca o
build orada değilse) ve onu shell kullanıcısı olarak başlatır:

```sh
CLASSPATH=<apk> app_process / dev.appdyno.agent.Main \
  --socket appdyno_<random> --token-file /data/local/tmp/appdyno/appdyno_<random>.token
```

Soket adı ve token yalnızca kullanıcının okuyabildiği bir durum dosyasında tutulur
(`~/Library/Caches/appdyno/android-<serial>.json`, Linux'ta `~/.local/state/appdyno` altında, ya da `APPDYNO_STATE_DIR`), böylece sonraki host
süreci tek bir gidiş-dönüşte yeniden bağlanır. Cihazdaki farklı bir build durdurulur (süreç kimliğiyle,
yalnızca komut satırı ajanınkiyse) ve değiştirilir; ancak bu Mac'in başka bir canlı süreci onu kullanıyorsa değiştirilmez. Bir cihazın
host'ları tek bir ajanı paylaşır, çünkü bir cihazın verebileceği tek bir UI automation bağlantısı vardır ve birbirinin ajanını değiştiren
iki build, ikisi çalıştığı sürece cihazı birbirinden alırdı; bir güncellemenin bıraktığı da budur: zaten yeni sürüme geçmiş bir istemcinin
yanında açık bir hub. Bu yüzden ajan kalır, daha yeni host da onu kullanır ve bu kendisine, onunla karşılaşan çağrının yanıtında, o ajanın sürümü ve onu kullanan pid ile söylenir, çünkü hello'sundaki `agentVersion` o build'inkidir; bu, ajanın son host'u
gidene kadar sürer; durum klasöründeki `agent-hosts/<serial>.json` onları listeler ve bir sürecin bitişi onu listeden çıkarır. Başlayan bir ajan, bağlı hiçbir host olmadan dinleyen ve 60 s çalışmış, yani bir host'un yeni bir ajana yanıt için verdiği süreyi doldurmuş diğer her ajanımızı sonlandırır, çünkü başka bir durum klasöründen gelen bir host geride bir tane bırakır; shell soket tablosunu okuyamadığında hiçbirini sonlandırmaz. O ajanın
protokolünü konuşamayan bir host, onu kullananın pid'iyle reddedilir. Bir iOS runner'ı da aynı
kurala uyar; yalnızca hello'sundaki `minor` host'unkinden küçük olan, onu kim kullanırsa kullansın değiştirilir, çünkü
`tree.get` `pkg` almadan önce derlenmiş biri, ana ekran uygulaması istendiğinde öndeki uygulamayı okudu ve güç koruması
hiçbir dokunuş göndermedi; onu kullanan host'lar yerinde yenisini bulur ve bunu söyleyen satır nedenini de söyler. Ayrıca onu bir seferde tek bir host, durum klasöründeki `ios-<udid>.starting` ile başlatır: bir cihaz tek bir runner'a hizmet eder ve
runner'ın durumu ancak yanıt verdiğinde yazılır; bu yüzden iki host'un aynı anda başlattığı iki runner telefonu birbirinden aldı ve kaybeden
3 dakika boyunca hiçbir şey duymadı. Bir iPhone 13 Pro Max'te bir istemcinin ilk çağrısı o zaman 16 denemede 1 ile 6,3 s arasında sürdü, önce hub ya da önce
istemci. Bir runner durum klasörüne `ios-<udid>.log` yazar ve bir başlatma bir öncekininkini `ios-<udid>.log.1` olarak saklar; elindeki
runner'ı gitmiş sayıp bir başkasını başlatan bir host bunu tek satırda, bildiği yerde nedeniyle söyler: bağlantısı kapandı ya da takıldığı
için yeniden başlatıldı. Bir simulator'ın runner'ı, bir emulator'ün ajanı gibi, bir oturumdan sonra kalır; böylece sonraki oturum tek gidiş dönüşte başlar: istek gelmeyen 15 dakikadan sonra, simulator'ı `manage_simulator`, pool ya da bir kişi tarafından kapatıldığında, böylece bir kişinin kapattığı bir simulator'ı yeniden açmaz, kütüphanenin `stopAgent`'ında ya da başka bir build onun yerini aldığında biter.

Bir telefonda bir oturumun sonu appdyno'dan hiçbir şey bırakmaz: değiştirdiği geri konulduktan sonra ajan durdurulur, `/data/local/tmp/appdyno` ve appdyno'nun `/data/local/tmp/appdyno-*` adını taşıyan her dosyası silinir. Bu Mac'in canlı başka bir süreci o ajanı kullanıyorsa ya da hub'ın canlı penceresi gibi başka bir host ona bağlıysa silinmez. Geri koymayı, kendisi gittikten sonra kendine ait bir sürece bırakan bir sunucu bunu da aynı sürece bırakır. Bir dönüş geri konduysa `debug.appdyno.turn_back` yeniden başlatmaya kadar kalır. Hiçbir paket kurulmaz, bu yüzden hiçbiri kaldırılmaz: ajan APK'sından `app_process` ile çalışır. appdyno'nun yaptığı bir forward ya da reverse, onu yapan şeyle, bir yakalama ya da bir web view okumasıyla, oturumun sonundan önce biter. Bir emulator ajanını tutar, bir komut satırının oturumu da hiç bitmez; böylece sonraki komut tek gidiş dönüşte başlar. Bir telefondan kaldırılan ajan, sonraki oturumun ilk çağrısında yeniden başlatılır; bu HyperOS'ta yaklaşık 6 s daha uzun sürdü: HyperOS 3'lü bir Xiaomi'de 5,1 s yerine 11,6 s. `APPDYNO_KEEP_AGENT=1` hız için bir telefonun ajanını da tutar: sonraki oturumun ilk çağrısı onu yeniden göndermez ve başlatmaz. Ajan bağlantısız geçen 30 dakikadan sonra
kapanır. stderr'de `AGENT_CONFLICT` ile çıkış kodu 3: başka bir UI automation istemcisi cihazı tutuyor
(bir cihazda tam olarak bir tane vardır). Ajan bunu 4 s denedikten sonra söyler, çünkü sistem UI automation'ı öldürülmüş bir sahip için
tutar: bir emulator'da süreci gittikten 1,3 s sonra hâlâ tutuluyordu, 2,3 s'de boştu; düz bir `kill`'den sonra ise hemen boştu.
Başka bir nedenle başarısız olan bir açılış, yüklü bir cihazda 5 s'sini aşan bir bağlanma gibi, açtığı bağlantıyı
bırakır; sistem onu yine de almıştı: tutulsaydı, o ajanın sonraki her açılışı `AGENT_CONFLICT` ile reddedilirdi ve
cihazı ajanın kendisi tutardı. Ajanın bırakamadığı bir bağlantı `AGENT_UNAVAILABLE` ile söylenir ve ajan cevap verince
sona erer: sistem onu süreçle birlikte bırakır, sonraki çağrı da başka bir ajan başlatır.
Sistemin kurulurken elinden aldığı bir bağlantı, UI automation'ı tutan bir ajanı az önce sonlandırmış bir ajanı
kaydettikten 9 ms sonra yaptığı gibi, aynı 4 s içinde yeniden kurulur: tutulsaydı hiçbir pencere okumaz, her okuma öndeki
uygulamanın yanıt vermediğini söylerdi. Sistemin elinden almayı sürdürdüğü bir bağlantı da `AGENT_UNAVAILABLE` ile söylenir.
Böyle bir bağlantı, sonu ajana başlangıcından önce ulaştıysa hâlâ var olduğunu söyleyebilir: hiç pencere görmeyen bir
bağlantı `dumpsys accessibility` içinde aranır, bir emulator'da yaklaşık 15 ms, çünkü kapalı bir ekran da pencere göstermez.

Bu durum klasörünün hiçbir şey bilmediği bize ait bir ajan bir kez değiştirilir, çünkü temizlenmiş bir önbellek geride bir tane bırakır; ancak
`/proc/net/unix` ona bağlı bir host gösteriyorsa değiştirilmez: bu, kendine ait bir durum klasörü olan bir host'tur ve başlatma
`AGENT_CONFLICT` ile reddedilir. Bir telefon o tabloyu bir shell'den gizliyorsa ajan değiştirilir. Bir Samsung SM-A525F
(Android 14) ve bir Xiaomi 25078RA3EY (Android 16) ikisi de bu tabloyu verir: ajanın dinleme satırı `St 01` ve yolunda her bağlantı için bir `St 03`;
Samsung da diğer host'un çağrıları hâlâ yanıtlanırken böyle bir başlatmayı reddetti.
