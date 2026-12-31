# Ağ yakalama istekleri nerede görür: probe, proxy ve trace

[English](network-sources.md)

Hangi yakalama yolu bir simulator'da, bir iPhone'da ve Android'de hangi istekleri görür ve her biri neyi kaçırır.

## Hangi yolu seçmeli

| uygulamanız                                 | `via`              | ne alırsınız                                                                                                  | cihazda ne değişir                            |
| ------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| bir simulator'da                            | `probe`            | her URLSession isteği, bütünüyle. Mock, tutma ve throttle                                                     | uygulama yeniden başlar                       |
| Android 14 ve sonrası, debuggable bir build | `probe`            | `HttpURLConnection` ve OkHttp istekleri, bütünüyle. Mock, tutma ve throttle                                   | uygulama yeniden başlar                       |
| başka her Android uygulaması                | `proxy`            | HTTP bütünüyle. HTTPS yalnızca uygulama yakalamanın sertifikasına güveniyorsa bütünüyle, yoksa yalnızca hostu | cihazın proxy'si; sonunda geri konur          |
| bir iPhone'da, geliştirme için imzalanmış   | `trace`            | URLSession istekleri, `stop` anında listelenir. Mock yok                                                      | uygulama yeniden başlar ve `stop` ile kapanır |
| proxy'si elle ayarlanmış bir iPhone'da      | `proxy`            | Android'deki gibi                                                                                             | telefonun Wi-Fi ayarları; siz yaparsınız      |
| bir Flutter debug ya da profile build'i     | `dart`             | `dart:io` istekleri, bütünüyle. Mock yok                                                                      | hiçbir şey                                    |
| her Android uygulaması                      | `bytes`, `packets` | ne kadar gönderip aldığı; istek listelenmez                                                                   | hiçbir şey                                    |

`via` verilmeyen `start`, [bunlardan uygulama için en iyisini](network.tr.md#bir-yakalama-başlatmak) seçer. `action` `paths` ile `capture_network`, kullanılan cihazda bunlardan hangilerinin olduğunu söyler, o yolu `best here` ile işaretler ve ötekilerin neden reddedildiğini de söyler.

Android'de probe ve proxy sunucunun sürecinde çalışır. Onları bir ajandan, Mac uygulamasından ya da bir flow'dan başlatın: bir terminal komutu onları kendisiyle birlikte bitirirdi ve reddedilir.

## Simulator'da web görünümleri

Bir web görünümünün istekleri uygulamanın dışında yapılır; bu yüzden probe tek başına onları göremez. Yakalamayı bir sunucu başlattığında appdyno, probe'un yanında proxy'sini çalıştırır ve uygulamanın web görünümlerini ondan geçirir.

HTTP bütünüyle okunur. HTTPS iki durumda bütünüyle okunur:

- uygulama web içeriği için App Transport Security'yi `NSAllowsArbitraryLoads` ya da `NSAllowsArbitraryLoadsInWebContent` ile kapatıyorsa
- simulator yakalamanın sertifikasına güveniyorsa: `set_device certificate appdyno` onu koyar. Bunu web görünümü hosta ulaşmadan yapın

Değilse yalnızca host listelenir.

## Bir yakalamanın görmedikleri

| görülmeyen                                                    | nerede                               |
| ------------------------------------------------------------- | ------------------------------------ |
| arka plan oturumları, Network.framework, AVPlayer'ın medyası  | simulator, iPhone                    |
| HTTP/2 üzerinden gRPC                                         | simulator                            |
| kendi proxy'sini adlandıran ya da hiç kullanmayan bir istemci | Android                              |
| Flutter'ın `dart:io`'su                                       | probe ve proxy. `via: dart` kullanın |
| bir gövdenin 4 MB'tan sonrası                                 | her yerde. Boyutu yine verilir       |

`read`, uygulamanın yapıp da probe'un göremediğiyle biter: `not seen here: 1 web view, 1 background session`. Probe bir uygulamanın isteklerini kendi oturumundan geçirir; bu yüzden HTTP/3 ve önbellek onsuz olduğundan farklı davranabilir. Kurallar ve throttle bir simulator'ın WebSocket'ine ulaşmaz.

## appdyno'nun ağ proxy'si

`via: proxy` ile `start`, bu Mac'te bir HTTP proxy çalıştırır ve Android cihazı ona yöneltir. Cihazın kendi ayarı `stop` ile ve oturum sonunda geri konur. Kendi proxy uygulamanızı kullanmak için `proxy: host:port` verin: `read` o zaman uygulamanın dışa aktardığı HAR dosyasını alır.

Yalnızca sizinkini değil, cihazda sistemin proxy'sini kullanan her uygulamayı görür.

| bir satır şunu derse                                                    | anlamı                                                                                                     |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| bütün bir istek                                                         | HTTP ya da yakalamanın sertifikasına güvenen bir uygulamadan HTTPS                                         |
| `[host only: the app takes no certificate of the capture]`              | uygulama sertifikayı reddetti. İlk bağlantısı başarısız oldu, sonrakiler okunmadan geçer                   |
| "the app ended the connection after its TLS handshake, with no request" | çoğunlukla uygulamanın kodunda sabitlenmiş bir sertifika. Yakalama sürerken o hosta HTTPS'i başarısız olur |

Bir uygulamanın HTTPS'ini okumak için debug build'inin ağ güvenliği yapılandırmasında kullanıcı sertifikalarına güvenmesini sağlayın ve `set_device certificate appdyno`'yu çağırın. Debuggable bir build `via: probe` ile ikisini de istemez.

Uygulama zaten çalışıyorduysa onu `launch_app` `restart: true` ile yeniden başlatın, çünkü açık bağlantıları proxy'nin dışında kalır. Yalnızca hostu okunan bir host için kural onu ancak düşürebilir, geciktirebilir ya da başka yere gönderebilir.

### Bir istek nasıl başarısız olur: `fail=`

| sözcük    | uygulama ne alır                              |
| --------- | --------------------------------------------- |
| `offline` | yanıtsız kapanan bir bağlantı                 |
| `timeout` | vazgeçene kadar hiçbir yanıt                  |
| `reset`   | sıfırlanan bir bağlantı                       |
| `dns`     | bulunamayan bir host. Proxy üzerinden bir 502 |
| `tls`     | başka bir host için bir sertifika             |
| `stall`   | durum ve başlıklar, sonra hiçbir şey          |
| `cut`     | gövdenin yarısı, sonra kapanan bir bağlantı   |

Proxy çalışırken bir telefonun kendi `localhost`'una isteği 502 ile yanıtlanır; bu yüzden `adb reverse` ile ulaştığı bir sunucuya ulaşılamaz. Bir emulator'ınki bu Mac'e gider.

Sunucu ölürse cihaz artık olmayan bir proxy'de kalır ve ağını kaybeder. O cihazdaki bir sonraki oturum ayarı geri koyar; `set_device restore` bunu hemen yapar.

### Wi-Fi üzerinden bir iPhone

Aynı proxy bir iPhone'un isteklerini de, kurallarıyla birlikte alır. Ajanınızdan telefonu bağlamasını isteyin ya da bunu Mac uygulamasıyla kendiniz yapın.

#### Ajanınız yapar

Telefon, appdyno'nun sürdüğü ve bu Mac'le aynı Wi-Fi'da olan bir telefondur.

1. `capture_network` `start` `via: proxy` telefonun Ayarlar'ında Wi-Fi proxy'sini ayarlar.
2. `set_device` `certificate` `appdyno` sertifikayı orada yükler ve ona güveni açar.

O andan yakalama durana kadar telefonun bütün trafiği, HTTPS de, bu Mac'ten geçer. `--ask` ile ilk adım ikisi için size bir kez sorar.

İkisi yaklaşık bir dakika sürer. `stop`, `set_device` `restore` ve oturumun sonu proxy'yi bulunduğu hale getirir ve sertifikayı kaldırır. Sunucu ölürse bunu telefondaki bir sonraki oturum yapar.

Telefon parolasını isterse onu telefonda siz yazarsınız. Bu sırada çıkan bir uyarıyı da siz yanıtlarsınız. Ajan orada durur ve siz yanıtlayınca sürdürür.

Telefonun Ayarlar'ı appdyno'nun bildiği gibi değilse yanıtta sunucu, port, sertifika için bir adres ve adımlar bulunur. Ajanınız kendi olağan araçlarıyla sürdürür ya da siz sürdürürsünüz. Böyle ayarlanan bir proxy'yi `stop` geri almaz: onu önce aynı yerden geri alın, yoksa telefonun ağı olmaz.

#### Siz yaparsınız

1. Mac uygulamasında telefonun Ağ penceresini açın ve iPhone'u Bağla'yı seçin.
2. Telefonda: Wi-Fi, ⓘ, Proxy'yi Ayarla, Elle. Pencerenin gösterdiği Sunucu ve Kapı değerlerini yazın ve Kaydet'e dokunun.
3. Yanlarındaki QR'ı kamerayla okutun ve Safari'de indirmeye izin verin. Yakalama başlar.
4. Ayarlar, Genel, VPN ve Aygıt Yönetimi, profil, Yükle.
5. Ayarlar, Genel, Hakkında, Sertifika Güven Ayarları; ona tam güveni açın.

QR bir kez, 10 dakika boyunca geçerlidir. Mac yalnızca eşleşen telefonun bağlantılarını kabul eder ve Kapat'ı seçtiğinizde dinlemeyi bırakır. Telefonda geri almak için Proxy'yi Ayarla'yı Kapalı yapın, Kaydet'e dokunun ve profili silin.

iOS 27.2.1'li bir iPhone 13 Pro Max iki yoldan da 27 ve 28 Aralık 2026'da baştan sona geçti.

## Bir Android uygulamasında probe

`via: probe` ile `start`, Android 14 ve sonrasında, `android:debuggable` ayarlayan bir build'de çalışır. Uygulamayı içinde bir probe'la yeniden başlatır; probe o uygulamanın isteklerini appdyno'nun proxy'sinden geçirir. Cihazın ayarlarına, sertifikalarına ve öteki uygulamalara dokunulmaz; `stop` probe'u çıkarır.

Yakalama sürerken uygulamayı `launch_app` ile başlatın. Onu başka bir şey başlatırsa probe içinde olmaz ve `read` bunu söyler.

Uygulamanın açılışına 0,1 ile 0,3 s ekler; bu yüzden onunla bir açılışı ölçmeyin.

`HttpURLConnection` ve OkHttp, WebSocket'leri ve olay akışlarıyla denendi. HTTPS, uygulamanın kendisinin sabitlediği ya da yapılandırdığı bir host dışında bütünüyle okunur: uygulamanın kodunda sabitlenmiş bir sertifika o isteği düşürür ve liste bunu söyler.

## Bir iPhone uygulamasının istekleri

`via: trace` ile `start`, bir uygulamayı Instruments ile kaydeder. Uygulama, Xcode'dan çalıştırdığınız gibi geliştirme için imzalanmış olmalıdır ve yeniden başlatılır. App Store'dan bir uygulama reddedilir.

- İstekler `stop` anında listelenir; bu, uygulamayı kapatır ve yaklaşık bir dakika sürer. Çağrı `TIMEOUT` ile biterse `stop`'u yeniden çağırın: hiçbir şey kaybolmaz.
- Kaydederken `read`, `check`, `mock` ve `throttle` reddedilir.
- Başarısız bir istek `failed: failure` der, nedenini söylemez.
- `bodies` ile, başlıkları ve gövdeleri bir HAR dosyasında saklamak için `stop`'a `save` verin.
- Bir kayıt 10 dakika sonra kendiliğinden biter.

## Bir Flutter uygulamasının istekleri

`via: dart` ile `start`, bir Flutter debug ya da profile build'ine kendi isteklerini sorar; Android'de ve bir simulator'da. Hiçbir şey yeniden başlamaz ve sertifika gerekmez. `id` ile `read` bir isteği bütünüyle, yakalama `bodies` ile başlatıldıysa gövdeleriyle verir.

- `dart:io`'nun `HttpClient`'ını ve `package:http` ile Dio gibi onun üzerine kurulanları görür.
- Başlangıçtan önce ya da başka bir isolate'te yapılan bir isteği görmez.
- `mock` ve `throttle` almaz. Android'de, onlardan geçen bir uygulama için probe'u ya da proxy'yi kullanın.
- Bir release build reddedilir, çünkü sorulacak bir Dart VM'i yoktur.
