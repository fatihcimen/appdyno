# Ağ yakalama: istekleri okumak, taklit etmek, yavaşlatmak, tutmak ve yeniden göndermek

[English](network.md)

`capture_network` aracının her işlemi: bir liste ve tek bir istek neyi gösterir, hangi kurallar bir isteği yanıtlar, düşürür ya da geciktirir.

Yeni misiniz? [Ağ hatalarını ayıklamak](../guides/network.tr.md) kılavuzu olağan yolu beş dakikada gösterir. Bu sayfada her işlem var:

| `action`   | ne yapar                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------- |
| `paths`    | bu cihazda hangi yakalama yollarının olduğunu, uygulamanız için en iyisi başta olmak üzere söyler |
| `start`    | bir yakalama başlatır. Yalnızca ondan sonra yapılan istekler listelenir                           |
| `read`     | istekleri listeler ya da birini bütünüyle verir. `har` ile bir dosyayı okur                       |
| `check`    | uyan bir isteği bekler, gelmezse başarısız olur                                                   |
| `mock`     | bir isteği yanıtlayan, değiştiren, düşüren ya da geciktiren kurallar koyar                        |
| `throttle` | uygulamanın isteklerini yavaşlatır ya da bazılarını kaybettirir                                   |
| `release`  | bir kuralın tuttuğu isteği bırakır                                                                |
| `send`     | bir isteği bu Mac'ten yeniden gönderir                                                            |
| `stop`     | yakalamayı, kuralları ve throttle'ıyla birlikte bitirir                                           |

## Simulator'da ağ

Bir simulator'da yakalama, uygulamanın içindeki bir probe'la çalışır; `start` uygulamayı yeniden başlatır. Android'in ve bir iPhone'un başka yolları vardır ve her biri başka şeyler görür: [Bir yakalama istekleri nerede görür](network-sources.tr.md).

### Bir yakalama başlatmak

`via` verilmezse `start`, adı verilen, seçili ya da öndeki uygulama için en iyi yolu seçer. Yanıtı hangisini, neden seçtiğini ve uygulamaya ne yaptığını söyler:

```text
capturing by probe, as com.example.app is a debug build: it was restarted with it
```

1. Debug ya da profile build'i çalışan bir Flutter uygulaması `dart` ile yakalanır. Hiçbir şey yeniden başlamaz.
2. Android 14 ve sonrasında başka her debug build ve bir simulator'daki her uygulama `probe` ile. Uygulama yeniden başlar.
3. Bir iPhone'un uygulaması `trace` ile. Uygulama yeniden başlar.
4. Bir emulator'daki başka her uygulama `proxy` ile. Bu, emulator'ın proxy ayarını değiştirir ve `stop` onu geri koyar.

Bir telefonda `start`, siz `via: proxy` vermedikçe proxy'yi hiç değiştirmez: ne yapılacağını söyleyerek reddedilir. Sizin bir proxy'nizi kullanan bir emulator'da da öyledir.

`probe` ya da `dart` ile yapılan bir yakalama başlıkları ve metin gövdelerini saklar, her birini 4 MB'a kadar; `bodies: false` hiçbirini saklamaz. Her uygulamayı gören proxy ile bir trace onları `bodies: true` ile saklar; `probe` ya da proxy ile sürmekte olan bir yakalama da bunu alır ve o andan sonra saklar. Bir yakalamada uzun istek gövdelerine 20 MB, uzun yanıtlara 40 MB yer vardır; dolunca her biri 64 kB'a kadar saklanır. Yalnızca sizin kullanıcınızın okuyabildiği bir klasörde kalır ve `stop` ile silinirler. Onlar olmadan adresi, durumu, süreyi ve boyutu alırsınız. Bir ajan bir resmin türünü ve boyutunu alır, piksellerini asla.

### İstekleri okumak

Başka bir şey verilmeyen `read` bir özettir: önce yanıt almayan ya da 4xx veya 5xx alan istekler, sonra yollarıyla her host; yinelenenler sayıları ve medyan süreleriyle tek satırdadır. Her istek için bir satır almak üzere daraltın:

| girdi              | neyi tutar                                                            |
| ------------------ | --------------------------------------------------------------------- |
| `contains`         | bu sözcükleri içeren adresler                                         |
| `method`, `status` | `POST`; `404`, `4xx`, `problem`, `failed`                             |
| `has`              | başlıklarda, gövdelerde ve mesajlarda bir metin ya da bir JSON değeri |
| `after`            | bu id'den sonra başlayanlar. Her yanıt son id'yi verir                |
| `ids`              | yalnızca bunlar                                                       |

`problem`, Mac uygulamasının **Sorunlar**'da saydığı gibi ters giden her şeydir: 4xx, 5xx, hiç gelmeyen yanıt ya da bir GraphQL yanıtındaki hatalar; bu sonuncuyu yalnızca gövdeleri saklayan bir yakalama bilir. Bir kuralın ya da yavaşlatmanın yaptığı sorun sayılmaz. `failed` daha dardır: hiç yanıt gelmemiştir.

Bitmemiş bir istek listeden sonra `in flight` olarak durur. Bir GraphQL işleminin adıyla kendi satırı vardır: `POST /graphql · GetCart ×3 200 median 84 ms (ids 4 to 19)`.

### İçine bakmak: `has`

| `has`                           | nereye bakar                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------ |
| `Grace`                         | başlıklarda, gövdelerde ve mesajlarda, büyük küçük harfe bakmadan herhangi bir metin |
| `user.name=Grace`               | bir JSON gövdesinde yoluyla bir değer                                                |
| `response: error.code=sold_out` | yalnızca yanıtın gövdesi. `request:` isteğinkidir                                    |
| `header: X-Trace-Id=abc`        | yalnızca başlıklar                                                                   |

Gövdeleri saklayan bir yakalama ister. Her satır sözcüklerin nerede olduğunu söyler: `[in its response headers]`. Birkaç değer verilmiş bir başlık, her birini taşır. Yanıtların gizlediği bir değer başlıkta bulunmaz.

### WebSocket'ler ve olay akışları

Bir WebSocket'in ya da sunucu olayları akışının, mesajları sayılmış tek bir satırı vardır: `GET wss://live.example.com/orders open 720 s, 340 in, 2 out, last message 4 min ago`. `read`, `id`'siyle son 10 mesajı, `limit` ile en çok 50'sini, `contains` ile bir metni içerenleri verir.

### Protobuf ve gRPC-Web

Bir protobuf gövdesi alan numarasıyla gösterilir, çünkü hiçbir şema okunmaz: `1:"abc" 2{1:5} 3:<0a1b>`. Bir simulator'ın probe'u yalnızca boyutunu verir; HTTP/2 üzerinden gRPC ise böyle okunmaz.

### Tek istek, tek değer, iki istek

| `read` ve     | ne verir                                                                     |
| ------------- | ---------------------------------------------------------------------------- |
| `id`          | bir isteği bütünüyle: başlıkları, gövdeleri ve her aşamanın ne kadar sürdüğü |
| `id`, `path`  | yanıt gövdesinin tek bir değeri. Yolun önündeki `request:` isteğinkidir      |
| `id`, `shape` | gövdenin anahtarları ve türleri, değerleri olmadan                           |
| `id`, `diff`  | başka bir istekten farkı                                                     |

Yakalamada olmayan bir id `NOT_FOUND` ile reddedilir.

### Bir HAR dosyası

`har` ile `read` ve `check`, bir tarayıcının, bir proxy uygulamasının ya da appdyno'nun kaydettiği bir dosyayı cihaz olmadan okur. Bir isteğin id'si dosyadaki sırasıdır, 0'dan başlar. Yarıda kesilmiş bir dosya gittiği yere kadar okunur ve yanıt bunu söyler.

`read` ya da `stop` ile `save`, sırları gizleyerek HAR 1.2 yazar. Klasörsüz bir ad `appdyno-network/` içine gider. Metin olmayan bir gövde yazılmaz ve sayılır.

### Neler gizlenir

Her yanıt, kaydettiği her HAR ve Mac uygulamasının Ağ paneli şunları gizler:

- adıyla: `Authorization`, `Cookie` ve `Set-Cookie`, ayrıca adı bir kimlik bilgisi sözcüğüyle biten bir başlık ya da alan, `access_token`, `X-Api-Key` ya da `client_secret` gibi, ya da köşeli parantez içinde böyle bir sözcük taşıyan, `user[password]` gibi, bir de adı böyle olan bir XML öğesinin metni. Bir JSON gövdesinde böyle bir alanın tuttuğu her şey gizlenir, bir nesne ya da liste de, gövdedeki bir metnin içinde duran JSON'da da. Parçalı gönderilen bir formda (`multipart/form-data`) böyle bir alanın değerinin tamamı gizlenir, bir sorgunun ya da form alanının yüzde kodlamasıyla taşıdığı JSON da sunucunun okuduğu gibi okunur; dört kereden çok kodlanan ya da bir gövdede bunların ilk 2 MB'ından sonra gelen bir değer tümüyle gizlenir
- değeriyle, adı ne olursa olsun: bir `Bearer` token'ı, bir JWT, bir ödeme kartının numarası ve bir e-posta adresi

Bir sipariş numarası, bir zaman damgası ve bir telefon numarası kalır. Değere göre kurallar yalnızca bir ağ yakalaması içindir: `read_logs` ve `read_screen` bir e-posta adresini yine gösterir.

### Daha çok ad gizleyin

Kendi API'nizin başlıklarını ve alanlarını projenizin en üstündeki `.appdyno/redact` dosyasına, her satıra bir ad olarak yazın:

```
# API'nin bir kişiye verdiği ad
X-User
device_id   # telefonun
```

Bir ad bütünüyle ve büyük küçük harfe bakılmadan eşleşir: `x-user`, `x-user-agent` değildir. Dosya sunucu başlarken okunur; değiştirdikten sonra sunucuyu yeniden başlatın.

### Gerçek değerleri görmek

Bunu yalnızca bir kişi, Mac uygulamasında yapabilir: Gerçek Değerleri Göster ya da gerçek değerlerle cURL, fetch, URLSession, Kotlin veya Python olarak kopyalama.

### Mock kuralları

Bir kural tek satırdır: önce hangi istek, sonra ona ne olacağı.

```text
api.example.com/v1/pay method=POST status=402 body={"code":"CARD_DECLINED"}
```

Hangi istek:

| sözcük                       | neyi alır                                                    |
| ---------------------------- | ------------------------------------------------------------ |
| `host/path`                  | bir adres; `*` herhangi bir parçadır. `regex=` yolla eşleşir |
| `method=`, `query=`          | bir yöntem, bir sorgu                                        |
| `has=`, `when="Name: value"` | gövdesinde olan, taşıdığı bir başlık                         |
| `op=GetCart`                 | adıyla bir GraphQL işlemi                                    |

Ne olacağı:

| sözcük                                 | ne yapar                                                         |
| -------------------------------------- | ---------------------------------------------------------------- |
| `status=`, `type=`, `header=`, `body=` | bununla yanıtlar. `body=@file` bir dosyayı okur                  |
| `set=`                                 | gitmesine izin verir ve gerçek yanıtı değiştirir                 |
| `fail=`                                | `offline`, `timeout`, `reset`, `dns`, `tls`, `stall` ya da `cut` |
| `to=`                                  | bu Mac'teki ya da ağındaki bir hosta gönderir                    |
| `hold`, `hold=answer`                  | siz bırakana kadar durdurur                                      |
| `delayMs=`                             | önce bekler. Bunların her biriyle ya da tek başına kullanılır    |
| `times=`                               | kaç istek alacağı. Sonra kural tükenir                           |
| `off`                                  | kuralı kapalı olarak tutar                                       |

`rules` listenin yerine geçer, `add` ona ekler, `[]` onu temizler. İkisi de yoksa `mock` kuralları, her birini id'si ve ne aldığıyla listeler: `rule 2fe178: "api.example.com/pay" status=503 (2 taken)`. `unmatched: fail`, hiçbir kuralın almadığı her isteği düşürür.

### Gerçek yanıtı değiştirmek: `set=`

| `set=`                         | neyi değiştirir                             |
| ------------------------------ | ------------------------------------------- |
| `set="data.user.plan=premium"` | yanıtın JSON gövdesinde, yoluyla bir değeri |
| `set="Name: value"`            | yanıtın bir başlığını                       |
| `set="request Name: value"`    | isteğin gönderildiği bir başlığı            |

Bir kuralda birkaç tane olabilir. Yanlarında `body=`, `type=`, `fail=` ya da `to=` almaz; `status=` ve `header=` ise gerçek yanıtınkileri değiştirir. Değiştirilemeyen şey geldiği gibi gider ve satırı nedenini söyler: `[changed by a rule; not set: its body is not JSON]`. 4 MB'ı aşan bir yanıt, bir WebSocket ve bir akış bunların arasındadır.

### Tek bir kuralı değiştirmek ya da kapatmak

`rule` ile id'sini, `rules` ile bir ya da birkaç satır verin: onun yerine geçerler. Aynı satır `off` ile onu kapatır, `rules: []` ise çıkarır.

### Bir yakalamadan kurallar

`from`, yakalanandan kurallar yapar: id'siyle bir istekten, bir `.har`'ın her yanıtından ya da bir `.rules` dosyasından. İçlerindeki kimlik bilgileri gizli kalır. Sırayla farklı yanıtlar almış bir istek onları o sırayla verir. Yolun tamamı: [Bir çalıştırmanın ağı, kaydedilip yeniden oynatılan](flow-network.tr.md#bir-çalıştırmanın-ağı-kaydedilmiş-ve-yeniden-oynatılmış).

### Yavaşlatma

| `throttle`                                                  | ne yapar                                                             |
| ----------------------------------------------------------- | -------------------------------------------------------------------- |
| `slow`, `gsm`, `gprs`, `edge`, `umts`, `3g`, `hsdpa`, `lte` | o ağın hızı ve gecikmesi                                             |
| bir sayı                                                    | saniyede o kadar bayt indirme                                        |
| `delayMs= down= up= loss=`                                  | kendi karışımınız                                                    |
| `lossy`                                                     | her istekten önce 50 ile 500 ms arası bekler ve onda birini kaybeder |
| `flaky`                                                     | tam hızdadır ve beşte birini kaybeder                                |
| `offline`                                                   | ağ yok                                                               |
| `full`                                                      | bitirir                                                              |

Kaybolan bir istek, kopan bir bağlantı gibi sıfırlanır. Hangilerinin kaybolacağı her seferinde yeniden çekilir; bu yüzden iki çalıştırma farklı olur. Bütün cihaz için `set_device` `network` kullanın: [Yavaş bir ağ](device-settings.tr.md#yavaş-bir-ağ).

### Mock ve throttle'ın ulaştıkları

İkisi de çalışan bir yakalama yoksa bir probe yakalaması başlatır, bu da uygulamayı yeniden başlatır; ikisi de `stop` ile biter. Uygulamanın kendi isteklerine ulaşırlar, arka plan oturumlarına ve Network.framework'e ulaşmazlar. Probe içerideyken uygulamanın bir sunucunun sertifikasını kendi denetimi (pinning) sorulmaz.

### Bir eylemin başlattığı istekler

Bir probe yakalaması sürerken her işlemin yanıtı başlattığı istekleri ve aralarındaki sorunları adlandırır:

```text
requests: ids 41–43; 1 problem: POST api.example.com/v1/pay 500 (id 42)
requests: ids 41–44; GET /v1/cart ×3
network: POST api.example.com/v1/pay 500 (id 44, before this action)
```

İkinci satır, aynı isteği üç kez yapan bir işlemi gösterir. Üçüncüsü daha önceki bir işlemin geç gelen başarısızlığıdır. Uygulamanın düzenli aralıklarla yinelediği istek hiçbir işlemin değildir; bir işlemin bitiminden on saniyeden uzun süre sonra başlayan istek de öyle.

`start`, `mock` ya da `throttle` ile `strict: true`, isteklerinden biri 5xx aldığında ya da yanıt almadığında, bunu bir kural yapmadıysa, işlemin kendisini `CHECK_FAILED` ile başarısız kılar.

appdyno'nun proxy'si üzerinden bir yakalama işlemde istek adlandırmaz, çünkü her uygulamanınkini taşır. Yakalama okunamazsa yanıt bunu söyler: hiç istek yokmuş gibi sayılmaz.

### Bir eylem uygulamanın isteklerini bekler

Probe'la ya da proxy'yle bir yakalama sürerken bir işlem başlattığı istekleri de en çok 5 s bekler; böylece yanıtı geri geleni gösterir:

```text
network: waited 1.4 s for the app's requests: GET api.example.com/v1/items
network: still in flight past 5 s, not waited for: …
```

Bir WebSocket, bir olay akışı ve bir kuralın tuttuğu istek beklenmez. `read: none` bu beklemeyi atlar.

### Bir isteği beklemek

`check`, `contains`, `method`, `status` ve `has`'e uyan bitmiş bir isteği `timeoutMs` kadar, verilmezse 5 s bekler.

| bilmek istediğiniz         | `check`'e verin                       |
| -------------------------- | ------------------------------------- |
| bir isteğin geldiği        | `contains`, `method`, `status`, `has` |
| işleminizden sonra geldiği | `after` ile gördüğünüz son id         |
| hiç gelmediği              | `absent: true`                        |
| tam iki tane geldiği       | `count: 2`                            |

Bulamazsa `CHECK_FAILED` ile, en yakın isteği ve neyin farklı olduğunu söyler. `absent` ve `count` bütün bekleme boyunca izler; onlara kısa bir süre verin.

`absent` ve `count`, yakalama bir isteği kaçırmış olabileceğinde de başarısız olur: uygulama probe olmadan yeniden başlatıldıysa ya da bir host'un yalnızca adı okunabildiyse ve aranan adres onun olabilecekse. Adresin tamamı, `https://api.example.com/v1/pay`, öteki host'ları dışarıda bırakır. `packets` ve `bytes` istek listelemez; bu yüzden onların denetimi reddedilir.

### Bir isteği tutmak

`hold` ile bir kural isteği gitmeden, `hold=answer` ise yanıtı uygulamaya ulaşmadan durdurur. 30 s ya da en çok 600.000 olmak üzere `holdMs=` kadar tutar, sonra olduğu gibi bırakır. `read` tutulanları kalan saniyeleriyle listeler.

`release`, isteğin `id`'siyle onu bırakır. `edit` önce değiştirir:

| `edit`                                            | neyi değiştirir                        |
| ------------------------------------------------- | -------------------------------------- |
| `method=PUT`, `path=/v2/pay?try=2`, `query=try=2` | isteği, kendi hostunda                 |
| `status=503`                                      | bir yanıtı                             |
| `body=text`, `body=@file`                         | gövdenin tamamını                      |
| `data.amount=7`                                   | bir JSON gövdesinin tek değerini       |
| `"Name: value"`, `"Name:"`                        | bir başlığı koyar, birini çıkarır      |
| `fail=timeout`                                    | bir kuralın `fail=` sözcüğüyle düşürür |

Kimlik bilgileri, ajan görmeden uygulamanın gönderdiği gibi gider. Bir WebSocket, bir olay akışı ve 4 MB'ı aşan bir yanıt tutulamaz.

### Bir isteği yeniden göndermek

`send`, bir isteği `id`'siyle, yakalamanın sakladığı başlıklar, gövde ve kimlik bilgileriyle cihazdan değil bu Mac'ten yeniden gönderir. `edit` onu, tutulan bir istek gibi değiştirir. Gövdeleri saklayan bir yakalama ister. Yeni isteğin kendi satırı olur: `sent again from this Mac, not the device: 12 POST https://api.example.com/v1/cart 201 140 ms 52 B [sent again from this Mac, of request 4]`. Kurallar ve throttle ona dokunmaz.

`id` olmadan `send`, yalnızca `edit`'ten yeni bir istek yapar: `["url=https://api.example.com/v2/cart", "X-Debug: 1"]`. Hostu, uygulamanın bu yakalamada çağırdığı ya da `--allow-urls`'in adlandırdığı bir host olmalıdır. Başkası `POLICY_DENIED` ile reddedilir.

İstek hemen gider ve GET, HEAD ve OPTIONS dışındaki her şey bir siparişi iki kez verebilir. `--ask` ile böyle bir istek, `--allow-urls`'in adlandırdığı bir adrese gitmiyorsa önce kişiye sorar; `--locked` ise onu reddeder.

### Gövdeye ve başlığa göre, bir de yakalamadan kurallar

Bir kuraldaki `op=GetCart` tek bir GraphQL işlemini, `has=` isteğin gövdesindeki bir değeri, `when="Name: value"` ise değerinde `*` olabilen bir başlığı alır. Böylece tek bir adres her işlemi ayrı yanıtlayabilir.

### Tek değer, biçim, fark

`diff`, `Date` gibi her zaman farklı olan bir başlığı saymadan adlandırır. Aynı okunup türü farklı olan iki değer bunu söyler: `response.n: "2" → 2 (string → number)`.
