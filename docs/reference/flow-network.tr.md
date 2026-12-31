# Bir flow'un ağı: sahte yanıt kuralları, kayıtlar, senaryolar ve hatalar

[English](flow-network.md)

Bir flow çalışırken uygulamanın isteklerini yanıtlayan, kaydeden, denetleyen ya da bozan her satır ve bayrak.

Adım adım yapmak için [Ağ hatalarını ayıklamak](../guides/network.tr.md) ve [Uygulamanın ağını bilerek bozmak](../guides/network-faults.tr.md) sayfalarını okuyun. Bir yakalamanın her tür cihazda ne gördüğü [Araçlar](network.tr.md#simulatorda-ağ) sayfasındadır.

## Sahte yanıt kuralları

Bir `mock` satırı uygulamanın isteklerini sunucusunun yerine yanıtlar:

```
mock api.example.com/v1/items* status=200 body=@items.json
mock api.example.com/v1/pay method=POST fail=timeout
mock "*.example.com" regex="/v\\d+/profile" query="lang=tr" status=404 body="{}" header="X-Test: 1"
mock cdn.example.com to=http://127.0.0.1:8080 delayMs=300
mock api.example.com/v1/me set="data.user.plan=premium" set="request X-Debug: 1"
launch
```

`mock` satırlarını `launch`'tan önce yazın. Çalışan bir yakalama yoksa ilki bir tane başlatır, bu da uygulamayı yeniden başlatır. Bir isteği alan ilk kural geçerlidir ve aynı anda en çok 50 kural durur.

Bir simulator'da, Android 14 ve sonrasında da debuggable bir build'de çalışır. Bir iPhone, daha eski bir Android ve debuggable olmayan bir build bu adımı reddeder; `appdyno test` nedenini `FAIL` satırının altında yazar.

### Bir kural hangi istekleri alır

Verilenlerin hepsi tutmalıdır.

| parça                       | aldığı                                                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `api.example.com/v1/items*` | bir host ve bir yol; `*` herhangi bir karakter dizisidir, tek başına `*` her isteği alır                                    |
| `regex=`                    | yolun yerine, yolun tamamı için bir kalıp                                                                                   |
| `method=`                   | tek bir yöntem                                                                                                              |
| `query="lang=tr&page=2"`    | sorgusunda bu çiftler olan istekler; tek başına bir ad reddedilir                                                           |
| `has=operationName=Cart`    | JSON gövdede yoluyla bir değer, `has=variables.items[0].id=7` gibi, ya da gövdedeki herhangi bir metin; yeniden verilebilir |
| `when="Name: value"`        | isteğin taşıdığı bir başlık, değerinde `*` olabilir; yeniden verilebilir                                                    |
| `op=Cart`                   | tek bir GraphQL işlemi; `method=GET` ile sorguda aranır                                                                     |

Böylece tek bir GraphQL adresi her işlemi ayrı yanıtlayabilir: `mock api.example.com/graphql op=Cart body=@cart.json`.

Gövdeye 4 MB'a kadar bütün olarak bakılır; sıkıştırılmış gönderildiyse önce açılır. Böyle okunamayan bir gövdeyi hangi kuralın atladığını isteğin satırı söyler.

### Bir kural ne yapar

Şu beşinden birini:

| parça                                  | yaptığı                                                                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status=`, `type=`, `header=`, `body=` | kendisi yanıtlar: `status=` başka bir şey demedikçe 200, her başlık için bir `header=`; `body=@file` flow'un yanındaki bir dosyadır               |
| `fail=`                                | başarısız kılar: `offline`, `timeout`, `reset`, `dns`, `tls`, `stall` ya da `cut`; [Araçlar](network-sources.tr.md#appdynonun-ağ-proxysi) açıklar |
| `to=`                                  | başka bir host'a gönderir                                                                                                                         |
| `set=`                                 | sunucusuna bırakır ve yolda bir değeri ya da başlığı değiştirir: [Araçlar](network.tr.md#mock-kuralları)                                          |
| `hold`, `hold=answer`                  | isteği ya da yanıtını, biri bırakana kadar ya da `holdMs=` dolana kadar (30 s) tutar: [Bir isteği tutmak](network.tr.md#bir-isteği-tutmak)        |

Bunların her biriyle birlikte üç parça daha verilebilir:

| parça      | yaptığı                                           |
| ---------- | ------------------------------------------------- |
| `delayMs=` | önce bekler; tek başına, gerçek isteği geciktirir |
| `times=`   | kural o kadar istek alır, sonra hiç almaz         |
| `off`      | kuralı etkisiz tutar                              |

`to=` ile gönderilen bir istek çerezlerini ve token'larını taşır. Bu yüzden host bu Mac'te ya da onun kendi ağında olmalıdır: `127.0.0.1`, `10.…`, `192.168.…` ya da `name.local`. Başka biri için sunucunun onu adlandıran `--allow-urls` ile başlatılması gerekir. Yalın bir `to=localhost:8080`, `http://127.0.0.1:8080` demektir.

### Sık kullanılan iki kural

Uygulamanın yeniden denediğini görmek için, bir kez başarısız olup sonra çalışan bir istek:

```
mock api.example.com/v1/pay fail=timeout times=1
```

Bu Mac'ten hiçbir şey çıkmasın: hiçbir kuralın almadığı her istek ağ yokmuş gibi başarısız olur ve liste onu `[failed: no rule took it]` diye işaretler:

```
mock unmatched=fail
```

### Kaydedilmiş bir yakalamadan kurallar

`mock from=checkout.har`, flow'un klasöründen bulunan bir HAR dosyasındaki her yanıttan bir kural yapar. Böyle bir dosyayı `save` ile `capture_network` `read` yazar, `--record-network` de öyle.

- Sırayla farklı yanıtlar almış bir istek onları o sırayla alır, sonra hep sonuncuyu. Adımın yanıtı bu istekleri adıyla söyler.
- Bir adrese giden, farklı yanıtlanmış istekler [kaydedilmiş bir çalıştırmadaki](#bir-çalıştırmanın-ağı-kaydedilmiş-ve-yeniden-oynatılmış) gibi ayrılır.
- `mock from=checkout.har unmatched=fail` flow'u sunucusuz çalıştırır ve uygulama kayıtta olmayan bir şey istediğinde onu başarısız kılar. Sırayla verilen yanıtların her biri o zaman bir kez verilir.
- `unmatched=fail` yoksa kayıtta olmayan bir gövde adresindeki en son yanıtı alır; adımın yanıtı bunu söyler.
- Dosyanın yalnızca bir kısmını tuttuğu bir yanıt öyle, hiç tutmadığı bir yanıt ise gövdesiz verilir. Adımın yanıtı ikisini de adıyla söyler.
- Kaydedilmiş bir HAR'da kimlik bilgileri gizlidir (`•••`) ve kural bununla yanıt verir. Çalışan bir token döndürmesi gereken bir girişin kendi kuralı olmalıdır.

Gövdeler `appdyno-network/` içine, HAR'ın yoluyla adlandırılan bir klasöre yazılır: `flows/checkout.har` için `appdyno-network/flows-checkout/`. HAR'dan yeniden yapıldığı için onu git'in dışında tutun.

### Bir kural ne kadar sürer, neye ulaşır

Bir flow'un kuralı, dosyası bitince, geçse de geçmese de kaldırılır. Çalıştırmadan önce bir ajanın ya da Mac uygulamasının koyduğu kural kalır. Yakalama, `capture_network` `stop` çağrısına ya da oturumun sonuna kadar sürer.

Bir simulator'da kurallar uygulamanın kendi URLSession isteklerine, bir web görünümününkilere de [yakalamanın onları okuduğu yerde](network-sources.tr.md#simulatorda-web-görünümleri) ulaşır; arka plan oturumununkilere ve bir WebSocket'inkilere ulaşmaz. Android'de, [Araçlar](network-sources.tr.md#bir-android-uygulamasında-probe)'ın dediği gibi, sistemin proxy'sini soran bir istemciye ulaşır.

## Yavaş ya da kayıplı bir ağ

`network throttle` uygulamanın isteklerini bir adla ya da parçalarıyla yavaşlatır:

```
network throttle lossy
network throttle delayMs=300 loss=5
network throttle full
```

| ad                                     | yaptığı                                                            |
| -------------------------------------- | ------------------------------------------------------------------ |
| `lossy`                                | her istekten önce 50 ile 500 ms arası bekler, onda birini kaybeder |
| `flaky`                                | tam hız, beşte birini kaybeder                                     |
| `slow`, `edge`, `3g`, `lte`, `offline` | öbürleriyle birlikte [Araçlar](network.tr.md#yavaşlatma) listeler  |
| `full`                                 | yavaşlatmayı bitirir                                               |

Kaybolan bir istek, bir bağlantının kopmasındaki gibi sıfırlanır. Hangilerinin kaybolacağı her istek için çekilir, bu yüzden birine güvenen bir denetim yazmayın.

Dosyası bitene kadar sürer, sonra dosyadan önceki yavaşlatma geri konur. Çalışan bir yakalama yoksa bir tane başlatır, bu da uygulamayı yeniden başlatır: onu `launch`'tan önce yazın.

Yalnızca bu uygulamayı yavaşlatır. `setting network 3g`, cihazın yapabildiği kadarıyla bütün cihazı yavaşlatır: bkz. [Yavaş bir ağ](device-settings.tr.md#yavaş-bir-ağ). Onu `setting restore` geri koyar.

## İstekleri denetlemek

Ağ probe'uyla bir yakalama çalışırken, bir adımın uyarıları eyleminin başlattığı istekleri id'leriyle ve aralarındaki sorunları adlandırır:

```
requests: ids 41–43; 1 problem: POST api.example.com/v1/pay 500 (id 42)
```

Sorun; 4xx, 5xx, hiç gelmeyen yanıt ya da, yakalama gövdeleri saklıyorsa, bir GraphQL yanıtındaki hatalardır. Bir `mock` kuralının ya da yavaşlatmanın yaptığı ayrı söylenir: `1 by a rule or the throttle`. Bozulan ve adımın eyleminin başlatmadığı bir istek kendi satırını alır:

```
network: POST api.example.com/v1/pay 500 (id 44, before this action)
```

### Bozulan bir istekte başarısız olmak: `network strict`

`network strict` bunu bir hataya çevirir. O satırdan sonra, bir istek 5xx aldığında ya da yolda başarısız olduğunda, bunu bir kural yapmadıysa adım başarısız olur. Böylece bir flow, arkasındaki bir çağrı bozulmuşken yalnızca ekrana bakıp geçmez.

4xx yanıtları ile bir `mock` kuralının verdiği yanıtlar ve hatalar uyarı olarak kalır. `network strict off` bunu bitirir, dosyanın sonu da öyle.

Çalışan bir yakalama yoksa probe'la bir yakalama başlatır ve bu, uygulamayı yeniden başlatır; bu yüzden onu `launch` satırından önce yazın. Bir isteğe, altında gerçekleştiği adım bittiğinde bakılır: daha sonra başarısız olan istek bir sonraki adımı başarısız kılar ve ondan önce geldiğini söyler.

### Bir isteği beklemek: `request`

`request`, uygulama uyan bir istek yaptıysa geçer; henüz gelmemiş bir isteği de bekler, `timeoutMs=` başka bir süre vermedikçe 10 sn: `request "/v1/profile" method=PUT status=2xx has="name=Grace"`.

İlk sözcük adresin bir parçasıdır; `status=` tek bir durum kodu, bir kod sınıfı (`2xx`), ters giden her şey için `problem` ya da yanıt gelmemesi için `failed` olur; `has=` isteğin gövdesinde bulunması gerekendir: JSON bir gövdede yoluyla verilen bir değer (`user.name=Grace`, `items[0].id=7`) ya da gövdenin herhangi bir metni; `has="response: ok=true"` ise aynısını yanıtın gövdesi için, `has="header: X-Trace-Id=abc"` iki tarafın başlıkları için sorar.

`has=`, gövdeleri saklayan bir yakalama ister; bir GraphQL yanıtının hataları için `status=problem` de öyle: aynı akışın bir `mock` ya da `network strict` adımının başlattığı yakalama onları saklar, zaten çalışan bir yakalama da böyle bir adım çalıştıktan sonra saklar, `network` `start` ile başlatılan bir yakalama ise `bodies` ile saklar.

Yalnızca çalıştırma başladıktan sonraki istekler sayılır; böylece ondan önceki bir istek adımı geçiremez. Yakalaması başlarken okunamayan bir çalıştırma reddedilir. Yakalama daha sonra okunamazsa bu adımlar reddedilir, `network strict` altındaki bir adım da başarısız olur.

Bulunamadığında, en yakın isteği ve onun neyinin farklı olduğunu söyler: `nearest: PUT api.example.com/v1/profile 409 (id 52): 409, not 2xx`.

### Hiç gelmediği ya da kaç tane geldiği: `none` ve `count=`

`none` bunu tersine çevirir: `request none "/v1/pay" method=POST` süresinin tamamını bekler, `timeoutMs=` başka bir süre vermedikçe 10 sn, ve yalnızca böyle bir istek gelmediyse geçer, çevrimdışı bir uygulamanın hiçbir ödeme göndermemesi gerektiği gibi; gelen ilki adımı, adını vererek başarısız kılar: `1 request POST /v1/pay after id 41 came, where none may: POST api.example.com/v1/pay 200 (id 44)`.

`count=1` beklemenin tamamında tam o kadar istek gelirse geçer, bir uygulamanın bir kez göndermesi gereken bir olay gibi; bir fazlasında hemen, sonunda daha azında gördüklerini adlandırarak başarısız olur.

Sayılacak bir istek görülmeyenlerin arasında olabiliyorsa ikisi de başarısız olur:

- adresi ve yöntemiyle uyan, sonunda hâlâ sürmekte olan bir istek
- `has=` için tamamına bakılamayan bir istek: 4 MB'ı aşan, metin olmayan ya da tutulmamış bir gövde, ya da adıyla veya hiçbir başlığın adını vermeyen bir metinle aranan, `Authorization` gibi gizli bir başlık
- uygulamanın probe'un içinde olmadığı bir süreç olarak çalışması gibi, bir isteğin eksik olabileceği bir yakalama

Bir kayıt, `absent` içeren bir `check`'i `none` olarak, `count`'unu da `count=` olarak yazar.

## Biçimi değişen yanıtlar

Ekranda geçen bir flow, sunucunun yanıtlarının altında değiştiğini yine de kaçırabilir: bir alan gitmiştir, bir sayı artık bir metindir. Proje `.appdyno/network-baseline.json` dosyasını tuttuğunda `appdyno test`, sunucunun bir dosyaya verdiği her JSON yanıtın biçimini okur ve birinin dosyanın tuttuğu gibi olmadığı yeri söyler. Boş bir dosyayla başlayın, onu bir çalıştırmadan yazın ve flow'larla birlikte commit edin:

```sh
mkdir -p .appdyno && echo '{"version": 1}' > .appdyno/network-baseline.json
appdyno test flows --update-baselines
git add .appdyno/network-baseline.json
```

### Hangi yanıtlar sayılır

Yanıtlar, flow'un kendi `mock` ya da `network` adımlarının başlattığı ya da çalışır bulduğu yakalamadan gelir; dosya oradayken bu adımlar, bir `request` adımının `has=` değerinin yaptığı gibi, yakalamanın gövdeleri saklamasını sağlar. Onlar için hiçbir şey bir yakalama başlatmaz; bu yüzden böyle bir adımı olmayan ve çalışan bir yakalaması da bulunmayan bir dosya hiçbir şeyle karşılaştırılmaz.

Bir denemenin yanıtları, deneme başladığından itibaren sayılır: biten ve JSON gövdeli bir `2xx` olan, hiçbir kuralın yapmadığı, değiştirmediği ya da tutmadığı ve resim olmayan her yanıt. Yakalamanın sınırında kesilen bir gövde JSON değildir ve hiçbir şey saymaz.

Her yanıt, değeri olmadan, yolları ve türleri olarak okunur: `response.items[].price: number`; bir listenin öğeleri `[]` altında tek olarak, yanıtların bazılarında olmayan bir alanın yanında da `absent`.

Bir endpoint; yöntem, host ve sorgusunun adlarıyla yoldur: `GET api.example.com/v1/orders/{id}?page`. Yolun bir sayı, bir UUID ya da uzun bir onaltılık sayı olan parçası `{id}` diye yazılır, kimliklerle anahtarlanmış bir haritanın anahtarı da öyle. Her flow'un dosyada, projenin kökünden yoluyla, kendi endpoint'leri vardır.

### Bir değişiklik ne söyler

Dosyanın onun için listelemediği bir tür tutan bir yol, `absent` de dahil, bir satırdır: `DRIFT emulator-5554 cart.flow: GET api.example.com/v1/cart: response.total was number, now string`.

Giden bir alan bir kez söylenir, altındaki her alan için değil. Yeni bir endpoint ya da yeni bir alan hiçbir şey söyletmez, boş gelen bir listenin ya da `null` gelen bir değerin altındakiler de; 10 satırdan sonra bir dosyanın geri kalanı sayılır.

Bu bir uyarıdır: karar ve çıkış kodu adımların yaptığı gibi kalır. Satırlar çıktıda, `verdict.txt` ve `pr.md` içinde kararın ardından gelir; sayfa dosyayı dosyalar ve cihazlar arasında `drift` diye işaretler, JUnit her birini vakanın `system-out` alanına bir `drift:` satırı olarak ekler ve `run.json` onları vakanın `drift` alanı olarak tutar.

### Dosyayı güncellemek

`--update-baselines` ile geçen bir deneme, karşılaştırmak yerine her endpoint'te gördüğünü yazar: her yolu, orada daha önce tuttuğu her türle birlikte; böylece bazen `null` olan ya da bazen bulunmayan bir alan her çalıştırmada değil, bir kez uyarır. Denemenin çağırmadığı bir endpoint olduğu gibi kalır; baştan başlaması gereken biri dosyadan elle çıkarılır.

Ölçülen bir dosya hiçbir biçim okumaz, çünkü gövdeleri saklamak sayılarına karışırdı. Bu biçimde olmayan bir baseline dosyası, daha yeni bir appdyno'nun yazdığı biri gibi, projenin her flow dosyasını ilk adımından önce başarısız kılar ve neyi tuttuğunu söyler.

## Bir çalıştırmanın ağı, kaydedilmiş ve yeniden oynatılmış

`appdyno test --record-network` her dosyayı sunucusuna karşı çalıştırır ve sunucunun yanıtlarını dosyanın yanındaki bir HAR'a yazar: `login.flow` için `login.har`.

Sonra `appdyno test --replay-network` her dosyayı sunucu olmadan kendi kaydında çalıştırır, dosyanın başındaki `mock from=login.har unmatched=fail` satırının yapacağı gibi. Kaydın tutmadığı bir istek ağ yokmuş gibi başarısız olur ve olduğu adımın altında adıyla söylenir. Böylece bir pull request'in işi sunucu gerektirmez ve uygulamanın istediğindeki bir değişiklik orada başarısız olur.

```sh
appdyno test flows/ --record-network     # sunucuya karşı, bir kez ve API değiştiğinde yeniden
git add flows/*.har
appdyno test flows/ --replay-network     # her işte, sunucu olmadan
```

### Bir kayıtta ne vardır

Bir kayıt, dosyanın ilk adımından önce gövdeleri tutan bir probe yakalaması başlatır; hiçbiri çalışmıyorsa bu, dosyanın başındaki bir `mock` satırı gibi uygulamayı yeniden başlatır. Yalnızca geçen bir deneme, oradaki kaydın yerine yazılır; başarısız olan bir deneme hiçbir şey yazmaz ve bunu söyler. Sunucunun kendi, sona ermiş yanıtlarını tutar: bir kuralın yaptığı, değiştirdiği, tuttuğu ya da başka yere gönderdiği hiçbirini, yolda başarısız olan bir isteği, bir akışı ya da bir soketi tutmaz.

Kaydedilmiş bir HAR gibi temizlenirler, kimlik bilgisi adı taşıyanlar gizlidir (`•••`); bu yüzden çalışan bir token döndürmesi gereken bir girişin kendi kuralı olmalıdır. Sunucunun testin hesabına verdiği öteki her şey olduğu gibi oradadır; bu yüzden bir kaydı commit etmeden önce gözden geçirin.

Yakalamanın yalnızca bir kısmını tuttuğu bir yanıt öyle, metin olmayan ya da hiç tutulmayan bir yanıt ise gövdesiz oynatılır; çalıştırmanın satırı her birinden kaç tane olduğunu söyler. Hiç istek yapmamış bir dosyanın kaydı boştur ve bir yeniden oynatma onun yaptığı her isteği başarısız kılar. Bir yeniden oynatmanın tuttuğu 50 kuraldan fazlasını, dosyanın kendi `mock` satırları da dahil, gerektirecek bir kayıt yazılmaz.

Bir kayıt tek bir cihazda tek bir denemenindir: `--record-network`, `--parallel`, `--each-device` ve ikinci bir `--device` ile birlikte kullanılmaz.

### Bir yeniden oynatma yanıtı nasıl seçer

Bir yeniden oynatma bir adrese giden istekleri birbirinden ayırır; böylece iki kimlik için yapılan aynı çağrının her biri yanıtlandığı gibi yanıtlanır. Bir GraphQL isteği önce gövdesinin adlandırdığı işlemle eşleşir; sonra farklı yanıtlanmış istekler, `has=`'ın bir gövdeyi okuduğu gibi, her birinin gövdesinde başka hiçbirinin tutmadığı değerlerle, en çok üçüyle, ve birkaç yanıtın bir adresi paylaştığı yerde sorgularının çiftleriyle.

Kayıtta olmayan bir gövde yanıt almaz ve istek başarısız olur: `attempt` 1 `401`, 2 ise `201` aldıysa üçüncü denemeye başarı yanıtı verilmez. Bütün değerleri başka gövdelerde de bulunan bir kayıt, bu değerleri taşıyan her gövdeyi karşılar. Bir adrese giden bütün gövdeler aynı yanıtı aldıysa her gövde o yanıtı alır.

Hiçbir kural her istekte değişen bir değeri sormaz: bir saat ya da tarih, bir nonce, rastgele ya da bir kez kullanılan bir sözcük, bir isteğin kendi kimliği ya da imzası. Böyle bir değer adından (`timestamp`, `nonce`, `requestId`, `_` ve benzerleri) ya da biçiminden (bir ISO saati, 1970'ten bu yana saniye ya da milisaniye) bilinir.

Gizlenmiş ya da temizlemenin gizleyeceği bir değeri de sormaz, çünkü canlı istek gerçeğini taşır. Bir yolun gizlenmiş bir parçası herhangi biri (`*`) olarak alınır.

Her yanıt, içindeki zamanlarla birlikte kaydedildiği gibi verilir: sunucunun gönderdiği bir tarihi denetleyen bir adım kaydedileni görür.

### Sırayla verilen yanıtlar

Sırayla farklı yanıtlar almış bir istek bunları aynı sırayla, her birini bir kez alır: önce `401`, sonra `500`, sonra `201` almış bir ödeme isteği yeniden oynatmada da böyle yanıtlanır; uygulama arada yeniden başlatılmış olsa da. Bütün adımları geçen bir dosya, uygulama bu sıraya uymadıysa son adımında yine de başarısız olur ve ne olduğunu söyler:

- **Bir yanıt istenmedi.** Kayıtta üçüncü bir deneme var, uygulama ikincide durdu.
- **Kayıttakinden bir fazlası istendi.** O istek yanıt almaz.
- **Bir deneme sırasından önce geldi**; kayıtta ardından geldiği başarısız denemeden önce. Buna yalnızca başarısız bir isteğin ardından yeniden gönderilen istekte bakılır, aynı anda süren isteklerde bakılmaz.

Yalnızca saati ya da istek kimliği farklı olan yanıtlar aynı sayılır ve istendikleri kadar verilir. Belirli aralıklarla istek gönderen bir ekran, kayıttakinden daha çok ya da daha az istek gönderebilir. Böyle bir dosyaya o isteğin `mock` satırıyla başlayın; bu satır kayda üstün gelir: `mock api.example.com/v1/status method=GET status=200`.

### Bir yeniden oynatma ne zaman reddeder

Farklı gövdelerin ya da sorguların farklı yanıtlar aldığı ve bunları hiçbir değerin ayırmadığı bir kayıt yeniden oynatılmaz. Kesirli bir sayı, bir `null`, 100 karakterden uzun ya da birkaç satıra yayılan bir metin ve ne JSON ne de form olan bir gövde hiçbir şeyi ayırt etmez. Dosya ilk adımından önce başarısız olur, bu istekler adıyla yazılır ve sunucuya hiçbir şey gitmez. Böyle bir kayıt dosyaya da yazılmaz. Dosyanın başındaki bir `mock` satırı böyle bir isteği de yanıtlar.

Bir dosyanın kendi `mock` satırları kaydın kurallarından önce gelir; böylece flow'un kendi kuralı kaydedilene üstün gelir. İki bayrak da `--measure` ile birlikte kullanılmaz. Bir yeniden oynatmanın sayfasından yeniden çalıştırılan bir dosya da kendi kaydında çalışır.

## Senaryolar

Bir senaryo bir kurallar dosyasıdır, `.rules`: her satırda bir kural, bir `mock` adımının `mock`'tan sonraki sözcükleri gibi; boş bir satır ya da `#` ile başlayan bir satır atlanır ve bir kuralın yanıt verdiği bir dosya (`body=@file`) senaryonun klasöründen bulunur. `appdyno-network/` içinde tutulan bir senaryo adıyla anılır:

```
# appdyno-network/offline.rules: katalog çalışmıyor, profil yavaş
api.example.com/v1/items* fail=offline
api.example.com/v1/me delayMs=3000
```

`appdyno test flows/ --scenarios offline,slow` her dosyayı her senaryoda bir kez çalıştırır. Senaryonun kuralları dosyanın ilk adımından önce, oradaki bir `mock from=offline.rules` satırının yapacağı gibi konur ve dosyanın sonunda kaldırılır.

- Her çift kendi başına bir durumdur ve çıktıda, sayfada, `run.json`'da ve JUnit'te `login.flow@offline` diye adlandırılır. Sayfadan yeniden çalıştırılınca kendi senaryosunda çalışır.
- Başka bir yerdeki senaryoyu bir yol adlandırır: `--scenarios flows/net/offline.rules`. Senaryo dosyasının adıyla anılır; aynı adı taşıyan iki senaryo reddedilir.
- `--scenarios`; `--record-network`, `--replay-network` ya da `--measure` ile birlikte kullanılmaz.

Bir dosyada `mock from=slow.rules`, flow'un bulunduğu yerde bir senaryo getirir; dosya flow'un klasöründe, orada yoksa `appdyno-network/` içinde aranır: oradaki senaryonun kuralları, çalıştırmanın kendi senaryosununkiler de dahil, kaldırılır ve dosyanın koyduğu öteki her şey kalır. Bir dosyanın kendi `mock` satırları bir senaryonun kurallarından önce gelir; böylece flow'un kendi kuralı ona üstün gelir. `from` ile `capture_network` `mock` da bir `.rules` dosyası alır.

## Hata taraması

`appdyno test flows/ --faults` her dosyaya, sunucusu hata verdiğinde uygulamanın ne yaptığını sorar. Her dosya önce bir kez temiz çalışır; bunu, gövdeleri tutan ve çalışmıyorsa uygulamayı yeniden başlatan ağ probe'unun bir kaydı altında yapar. Temiz çalışması başarısız olan bir dosya taranmaz.

### Hangi uç noktalar denenir

Ardından temiz çalışmanın çağırdığı uç noktalar, ilk çağrıldıkları sırayla alınır: sunucunun kendi verdiği ve sona eren yanıtlar; bir kuralın verdiği, değiştirdiği ya da tuttuğu hiçbiri, resim, akış ya da soket değil. Bir uç nokta bir yöntem, bir host ve bir yoldur; yolun bir sayı, bir UUID ya da uzun bir onaltılık olan parçası herhangi biri olarak alınır, [Biçimi değişen yanıtlar](#biçimi-değişen-yanıtlar)'ın adlandırdığı gibi: `GET api.example.com/v1/items/{id}`.

Her dosyanın ilk 3 uç noktası taranır, `--fault-budget N` ile 50'ye kadar. Son sırada çağrılan bir ödeme isteği gibi bütçenin dışında kalan bir uç nokta, bütçe ona yetene dek sınanmaz.

İlk denemeden önce çalıştırma her dosyadan aldığı uç noktaları ve bıraktıklarını nedeniyle adlandırır: bütçeyi aşan, resim, akış ya da soket, bir kuralın yanıtladığı, hâlâ açık ya da temiz çalışmada başarısız olan. İstekleri okunamayan bir dosya başarısız olur, çünkü üzerinde hiçbir şey denenmemiştir.

### Dört hata

Her uç nokta, her biri bir hatayla dört kez daha çalışır; kuralı, bir senaryonunki gibi dosyanın ilk adımından önce konur. Temiz olan da dahil her deneme, kuralları konmadan önce uygulamayı durdurur ve ardından probe'un başlatışı gibi başlatır; böylece hiçbir deneme bir öncekinin bıraktığı yerden başlamaz: bir ekranın durumu, bir ekran yığını, bellekte tutulan bir yanıt. Bir dosyanın `fresh clear`'ı yine önce uygulamanın verisini siler. Hatalar:

- `500`: sunucunun hatası, gövdesiz.
- `offline`: ağ yokmuş gibi.
- `timeout`: yanıt yok, önce 2 sn tutulur. iOS'ta ardından zaman aşımıyla başarısız olur; Android'de uygulama vazgeçene kadar tutulur.
- `cut-json`: temiz çalışmanın durumu ve `Content-Type`'ı, kısa kesilmiş bir JSON gövdesiyle; uygulama onu her zamanki gibi ayrıştırır.

### Ne kadar sürer

Çalıştırma ilk denemeden önce planını en az ne kadar süreceğiyle, ilkinden sonra ne kaldığını, sonunda da ne kadar sürdüğünü söyler:

```
sweeping 1 file: 2 endpoints × 4 faults, 8 more goes, at least 1m17s at the clean go's pace
about 2m05s more for the 7 goes left, at the first go's pace
swept 8 goes in 2m20s
```

Başarısız olan bir deneme temiz olandan uzun sürer, çünkü başarısız olan adımı bekler ve bıraktığını okur.

### Her deneme neyle sonuçlanır

Ardından her deneme temiz olanla karşılaştırılır; ilk tutan sonuç geçerlidir:

- **crash**: uygulama öldü.
- **stuck**: uç noktayı ilk çağıran adımdan itibaren bir adımın ekranı, temiz çalışmadakinin oturduğu yerde oturmadı.
- **held**: flow geçti ve hatanın kuralı o denemede bir isteğe yanıt verdi. Uygulama, örneğin temiz çalışmanın yanıtını sakladığı için hiç istek yapmadıysa hata da yaşanmamıştır: deneme nedeniyle birlikte **not run** sayılır ve hiçbir şeyi başarısız kılmaz. Tablo bunları ayrı sayar.
- **blank**: hatanın bıraktığı ekran hiçbir şey listelemiyor.
- **handled**: ekran hatayı bunlardan biriyle gösteriyor. Temiz çalışmanın ekranlarında da duran bir satır sayılmaz.
  - Sözcükleri ne olursa olsun, iOS'ta bir uyarı ya da sayfa, Android'de bir iletişim kutusu. İletişim kutusu penceresinden anlaşılır: ekrandan dar ya da uygulamanın başka bir penceresinden küçüktür.
  - Uygulamanın dili ne olursa olsun, kimliği bir hatayı ya da yeniden denemeyi adlandıran bir satır, `cartErrorText` ya da `retry_button` gibi.
  - Bir hata sözcüğünü bütün olarak taşıyan bir satır; büyük küçük harf fark etmez. İngilizcede: `error`, `couldn't`, `try again`, `offline`, `no connection`, `timed out`. Türkçede: "hata", "yüklenemedi", "tekrar dene", "çevrimdışı", "bağlantı yok", "zaman aşımı".
  - Yeniden denemeyi sunan bir düğme hatanın yanında adıyla söylenir: `No connection, with "Try again" to try again`.
- **unchanged**: ekranda hatayı gösteren bir şey yok ve uç noktayı ilk çağıran adım, temiz çalışmadakinin değiştirdiği ekranda hiçbir şeyi değiştirmedi. Uygulamanın ancak o adım oturduktan sonra gösterdiği bir hata, örneğin öncesinde dönen bir gösterge olmayan bir zaman aşımınınki, adım hiçbir şeyi değiştirmemiş olsa da handled sayılır.
- **no error shown**: flow başarısız oldu ve ekranda hata olduğu bilinen bir şey yoktu. Bir uygulamanın kendi sözcükleri ya da başka bir dil bu sözcüklerin hiçbirini söylemeyebilir; bu yüzden bu bir uyarıdır ve temiz çalışmanın ekranlarında hiç görülmemiş olanı, bir insan okusun diye, adıyla söyler: `new on the screen: "Brak połączenia"`. Tablo bunları ayrı sayar: hiçbir şeyin bozulmaması, kullanıcıya hatanın söylendiği anlamına gelmez.

### Sonuç nerede

Bir crash, stuck, blank ya da unchanged ekran denemenin durumunu ve çalıştırmayı başarısız kılar. Her deneme kendi başına bir durumdur ve çıktıda, sayfada, `run.json`'da ve JUnit'te `list.flow@500 GET api.example.com/v1/items/{id}` diye adlandırılır.

- `run.json` uç noktayı, hatayı, kuralı, sonucu ve adımını durumun `fault` alanı olarak tutar. JUnit'te `system-out` bunlarla başlar.
- Kural, durumun klasöründeki `fault.rules` dosyasında, neyle yanıt verdiğini söyleyen bir satırın altındadır. Sayfadan yeniden çalıştırılan bir deneme, `--scenarios`'ın yaptığı gibi onunla çalışır.

Kararın ardından bir tablo her denemeye bir satır ayırır ve bozulan her birinin resmini verir:

```
faults: 8 goes on 1 file, 4 broken
  list.flow  GET api.example.com/v1/items  500      handled at step 6: Couldn't load the list. Try again
  list.flow  GET api.example.com/v1/promo  500      CRASH at step 7, emulator-5554/list.flow_500_GET_api.example.com_v1_promo/screen.jpg
```

Bir hatayla yapılan deneme bir kez çalışır: `--retries` temiz çalışmanındır. `--faults` tek bir cihazda tarar ve `--parallel`, `--each-device`, `--scenarios`, `--record-network`, `--replay-network` ve `--measure` ile birlikte kullanılmaz.
