# Uygulamanın ağını bilerek bozmak: hatalar, zaman aşımları, bağlantı kesintisi

[English](network-faults.md)

Sunucusu hata verdiğinde iOS ya da Android uygulamanızın ne yaptığını görün: tek bir istekte, yavaş bir bağlantıda ya da sırayla her uç noktada.

Kurallar uygulamaya appdyno'nun ağ probe'uyla girer: iOS simulator'ındaki bir uygulama ya da Android 14 ve sonrasında debuggable bir build. Başka bir Android uygulamasında `capture_network` `start`, `via: proxy` ile aynı kuralları alır; HTTPS için uygulamanın appdyno'nun sertifikasına güvenmesi gerekir. Sizinkine hangi yolun uyduğunu [Ağ hatalarını ayıklamak](network.tr.md) söyler.

## Tek bir isteği bozun

Ajanınızdan isteyin:

> POST /v1/pay isteğini bir kez zaman aşımına uğrat, Place order'a bas ve uygulamanın ne gösterdiğini söyle.

Ya da bir flow'a yazın; ilk kural uygulamayı yeniden başlattığı için `launch`'tan önceye:

```text
app com.example.app
mock api.example.com/v1/pay method=POST fail=timeout times=1
launch
tap text="Place order"
assert text="Try again" timeoutMs=15000
```

`times=1` ikinci denemeyi geçirir, böylece bu flow uygulamanızın yeniden denemesini sınar. Başarısız kılmanın diğer yolları:

| `fail=`   | uygulama ne görür                 |
| --------- | --------------------------------- |
| `offline` | ağ yok                            |
| `timeout` | yanıt yok                         |
| `reset`   | bağlantı kopar                    |
| `dns`     | host bulunamaz                    |
| `tls`     | güvenli bağlantı kurulamaz        |
| `stall`   | başlıklar gelir, sonra hiçbir şey |
| `cut`     | gövdenin yarısı gelir             |

Sunucudan gelen bir hata için bir durum koduyla yanıtlayın: `status=503 body="{}"`.

## Her şeyi yavaşlatın

```text
network throttle 3g
launch
```

Diğer adlar `slow`, `edge`, `lte`, `offline`, `lossy` (on istekten biri kaybolur) ve `flaky` (beşte biri). Yavaşlatma flow'un dosyasıyla biter. Bir ajan aynısını `capture_network` `throttle` ile ayarlar.

## Her uç noktayı deneyin

`--faults` geçen bir flow'u alır, hangi uç noktaları çağırdığına bakar ve onu her biri dört biçimde bozulmuş olarak yeniden çalıştırır: 500, ağ yok, zaman aşımı ve yarım kalmış bir JSON gövdesi.

```sh
appdyno test flows/list.flow --faults
```

```text
faults: 8 goes on 1 file, 4 broken
  list.flow  GET api.example.com/v1/items  500      handled at step 6: Couldn't load the list. Try again
  list.flow  GET api.example.com/v1/promo  500      CRASH at step 7, emulator-5554/list.flow_500_GET_api.example.com_v1_promo/screen.jpg
```

| sonuç          | nedeni                                                    | çalıştırmayı düşürür mü |
| -------------- | --------------------------------------------------------- | ----------------------- |
| handled        | ekran bir hata, bir uyarı ya da yeniden deneme gösteriyor | hayır                   |
| crash          | uygulama kapandı                                          | evet                    |
| stuck          | ekran hiç durulmadı                                       | evet                    |
| blank          | ekranda listelenecek bir şey yok                          | evet                    |
| unchanged      | ekranda bir şeyin ters gittiğini söyleyen hiçbir şey yok  | evet                    |
| no error shown | flow başarısız oldu ve bilinen bir hata sözcüğü yoktu     | hayır, bir uyarı        |

Her flow'un ilk 3 uç noktasını alır; `--fault-budget 10` daha fazlasını. Çalıştırma başlamadan planını söyler ve neyi dışarıda bıraktığını adlandırır. En son çağrılan bir ödeme daha büyük bir bütçe isteyebilir.

## Bir hata kümesini saklayın

Ekibin paylaştığı kuralları bir dosyaya, her satıra bir kural yazın:

```text
# appdyno-network/offline.rules: katalog kapalı, profil yavaş
api.example.com/v1/items* fail=offline
api.example.com/v1/me delayMs=3000
```

```sh
appdyno test flows/ --scenarios offline
```

Her flow her senaryoda bir kez, ayrı bir vaka olarak çalışır: `login.flow@offline`.

## Hiç sunucu olmadan çalıştırın

Sunucunun yanıtlarını bir kez kaydedin, sonra her işte yeniden oynatın:

```sh
appdyno test flows/ --record-network     # sunucuya karşı; login.flow'un yanına login.har yazar
appdyno test flows/ --replay-network     # sunucu olmadan
```

Kayıtta olmayan istek başarısız olur; böylece uygulamanın istediğindeki bir değişiklik ortaya çıkar. Kayıtta kimlik bilgileri gizlenir: çalışan bir token dönmesi gereken bir girişin kendi `mock` satırı olmalı. Bir kaydı commit etmeden önce gözden geçirin.

## Sınırlar

- Bir iPhone probe ile kural almaz. Bütün ağı yavaşlatılabilir: `set_device` `network`.
- Simulator'da yalnızca URLSession istekleri alınır. Android'de, sistemin proxy'sini soran bir istemcininkiler.
- `--faults`, `--scenarios` ve `--replay-network` birlikte kullanılmaz, `--measure` ile de.

Her kuralı, her hatanın nasıl değerlendirildiğini ve bir yeniden oynatmanın iki isteği nasıl ayırt ettiğini [Flow'lar ve ağ](../reference/flow-network.tr.md) anlatır.
