# Ağ hatalarını ayıklamak: başarısız isteği bulmak, karşılaştırmak, yanıtını taklit etmek

[English](network.md)

Bir iOS ya da Android uygulamasının isteklerini yakalayın, başarısız olanı bulun, çalışandan farkını görün ve onu kendiniz yanıtlayın.

## Şimdi deneyin, cihaz gerekmez

Bu depoda, ödemesi iki kez başarısız olup sonra geçen bir mağazanın [örnek bir kaydı](../../packages/testing/src/fixtures/shop.har) var. Onu `shop.har` olarak indirin ve ödemelerini listeleyin:

```sh
appdyno capture-network read --har shop.har --contains checkout
```

```text
3 of 3 that match, of 16 from shop.har; last id 9
bodies: 3 of 3 in the file; read with har and id gives one request whole
7 POST https://api.shop.test/v1/checkout 401 96 ms 55 B
8 POST https://api.shop.test/v1/checkout 500 2367 ms 75 B
9 POST https://api.shop.test/v1/checkout 201 96 ms 34 B
```

Satırın başındaki sayı isteğin kimliğidir. Başarısız olanı çalışanla karşılaştırın:

```sh
appdyno capture-network read --har shop.har --id 8 --diff 9
```

```text
8 POST https://api.shop.test/v1/checkout 500 2367 ms 75 B
9 → 8: 7 differ
status: 201 → 500
request.attempt: 3 → 2
response.orderId: "test-42" → none
response.amount: 380 → none
response.code: none → "CARD_DECLINED_DEMO"
response.message: none → "Ödeme başarısız. Tekrar dene."
request header X-Fixture: fx-10 → fx-09
1 header that always differs: X-Request-Id
```

Bir tarayıcının ya da bir proxy uygulamasının HAR dosyası da aynı biçimde çalışır.

## Kendi uygulamanızı yakalayın

Ajanınızdan isteyin:

> com.example.app uygulamasının ağını gövdeleriyle yakala, ödeme adımlarından geç ve neyin başarısız olduğunu göster.

`capture_network` aracını çağırır:

```json
{ "action": "start", "app": "com.example.app", "bodies": true }
```

Bir yakalama yalnızca başladıktan sonra gelenleri listeler. Uygulamanız için en iyi yolu seçer ve yanıt hangisi olduğunu söyler. Başka birini seçmek için onu `via` ile verin:

| uygulamanız nerede çalışıyor                      | `via`   | ne görürsünüz                                                                                    |
| ------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------ |
| iOS simulator'ında                                | `probe` | her URLSession isteğini, bütünüyle. Uygulama yeniden başlar                                      |
| Android 14 ya da sonrasında, debuggable bir build | `probe` | `HttpURLConnection` ve OkHttp isteklerini, bütünüyle. Uygulama yeniden başlar                    |
| başka bir Android uygulaması                      | `proxy` | HTTP'yi bütünüyle; HTTPS'yi yalnızca uygulama appdyno'nun sertifikasına güveniyorsa              |
| iPhone'da, geliştirme için imzalı bir uygulama    | `trace` | istekleri, yakalama durunca listelenmiş olarak. Kural yok                                        |
| debug ya da profile bir Flutter build'i           | `dart`  | `dart:io` isteklerini, bütünüyle. Kural yok. Bkz. [Flutter uygulaması test etmek](flutter.tr.md) |

Cihazınızda bunlardan hangilerinin olduğunu, uygulamanız için en iyisi başta olmak üzere, diğerinin neden reddedildiğini de `paths` söyler:

```sh
appdyno capture-network paths
```

Android'de probe da proxy de sunucunun sürecinde yaşar. Onları ajanınızdan, Mac uygulamasından ya da bir flow'dan başlatın: bir terminal komutu bittiğinde onları da bitirirdi, bu yüzden reddedilir.

## Başarısız isteği bulun

Yakalama sürerken her işlem başlattığı istekleri ve aralarındaki sorunları söyler:

```text
requests: ids 41–43; 1 problem: POST api.example.com/v1/pay 500 (id 42)
```

Gerisini `read` ile okuyun:

| istediğiniz              | `read`'e verin                                     |
| ------------------------ | -------------------------------------------------- |
| ters giden her şey       | `status: "problem"`, ya da `"4xx"`, `"500"`        |
| tek bir uç nokta         | `contains: "checkout"`                             |
| bir değeri taşıyanlar    | `has: "user.name=Grace"`, ya da herhangi bir metin |
| bir isteğin tamamı       | `id: 42`                                           |
| başka bir istekten farkı | `id: 42, diff: 41`                                 |
| o zamandan beri gelenler | `after: 43`                                        |

Token'lar, çerezler, kart numaraları ve e-posta adresleri her yanıtta gizlenir. Kuralları ve kendi adlarınızı nasıl ekleyeceğinizi [Ne gizlenir](../reference/network.tr.md#neler-gizlenir) anlatır.

## Yanıtı taklit edin

Bir kural önce hangi istek olduğunu, sonra ne alacağını söyler. Ajanınızdan ödemeyi bir retle yanıtlamasını isteyin ya da çağırın:

```json
{
  "action": "mock",
  "rules": ["api.example.com/v1/pay method=POST status=402 body={\"code\":\"CARD_DECLINED\"}"]
}
```

Sonra ödeme adımlarından yeniden geçin ve uygulamanın ne gösterdiğine bakın. Başka kurallar:

| kural                                           | ne yapar                                                                   |
| ----------------------------------------------- | -------------------------------------------------------------------------- |
| `api.example.com/v1/me status=500`              | bir hatayla yanıtlar                                                       |
| `api.example.com/v1/me fail=offline`            | ağ yokmuş gibi başarısız kılar                                             |
| `api.example.com/v1/me delayMs=3000`            | 3 s bekler, sonra sunucuya gider                                           |
| `api.example.com/v1/me set="user.plan=premium"` | gönderir ve gerçek yanıtın bir değerini değiştirir                         |
| `api.example.com/v1/pay hold`                   | siz ya da ajanınız, değiştirerek ya da değiştirmeden, bırakana kadar tutar |
| `*.example.com to=http://127.0.0.1:8080`        | Mac'inizdeki bir sunucuya gönderir                                         |

Yeni kurallar eski listenin yerine geçer. `add` listeyi korur, boş bir liste onu temizler. `stop` kuralları yakalamayla birlikte bitirir. Bir kuralın bütün sözcükleri [Mock kuralları](../reference/network.tr.md#mock-kuralları) bölümünde.

Birçok hatayı birden denemek için bkz. [Uygulamanın ağını bilerek bozmak](network-faults.tr.md).

## Bir isteği yeniden gönderin

`send`, verdiğiniz kimlikteki isteği Mac'inizden, kimlik bilgileriyle ve istediğiniz değişiklikle yineler:

```json
{ "action": "send", "id": 42, "edit": ["body={\"amount\":10}"] }
```

Hemen gider, POST gibi sunucuda bir şeyi değiştirebilecek bir metotla da. Önce size sorulması için sunucuyu `--ask` ile başlatın.

## Bulduğunuzu saklayın

Dururken yakalamayı bir HAR dosyası olarak kaydedin. Kimlik bilgileri onda gizlenir:

```json
{ "action": "stop", "save": "checkout.har" }
```

Aynı istekleri her pull request'te denetlemek için onları bir [flow'a](flows.tr.md) koyun:

```text
network strict
launch
tap text="Place order"
request "/v1/checkout" method=POST status=2xx
```

`network strict`, ekran doğru görünse de arkasındaki bir istek bozulduğunda adımı başarısız kılar.

## Mac uygulamasında

Cihazın yanındaki Ağ panelini açın ve Başlat'ı seçin. İstekleri geldikçe listeler, seçtiğiniz ikisini karşılaştırır ve herhangi birinden bir kural yapar. ⌘O, hiç cihaz olmadan bir HAR dosyası açar. Gerisi [Ağ penceresi](../reference/network-window.tr.md) sayfasında.

## Neyi görmez

- Bir simulator'da web view, Network.framework ya da arka plan oturumu isteklerini; bir web view'ınkileri, uygulama ya da simulator appdyno'nun sertifikasını kabul ediyorsa görür.
- Sertifikasını sabitleyen bir Android uygulamasının ya da sizinkine güvenmeyen bir release build'in HTTPS'sini: host'u, süreyi ve baytları görürsünüz.
- Simulator'da probe içerideyken sertifika sabitlemesine bakılmaz; uygulamanızın reddedeceği bir sunucu geçer.

Her yolun sınırları [Simulator'da ağ](../reference/network.tr.md#simulatorda-ağ) bölümünde ve ondan sonrakilerde.
