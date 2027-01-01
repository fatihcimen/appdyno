# Kanıt: olan bitenin videosunu, raporunu ya da zaman çizelgesini saklayın

[English](evidence.md)

Bir insanın bakabileceği bir şey bırakın: bir video, her adımın raporu, bir zaman çizelgesi ya da bir sorun raporu.

| göstermek istediğiniz                        | alacağınız                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------ |
| ekran, hareket ettiği gibi                   | [bir video](#video)                                                            |
| bir oturumun her adımı, ekranıyla            | [bir rapor](#rapor)                                                            |
| neyin yavaş olduğu, neyin ne zaman istendiği | [bir zaman çizelgesi](#zaman-çizelgesi)                                        |
| bir crash'ten önceki saniyeler               | [flight recorder](#zaman-çizelgesi)                                            |
| appdyno'nun kendisindeki bir sorun           | [bir sorun raporu](#bir-sorun-raporu)                                          |
| bir flow'un çalıştırmasında olanlar          | [çalıştırmanın raporu](../reference/flow-runs.tr.md#bir-çalıştırma-ne-bırakır) |
| bir ekranda neyin değiştiği                  | [bir karşılaştırma](compare-a-screen.tr.md)                                    |

Bir ajan her birini `record_session` ile, `kind` ve `action` vererek alır.

## Video

```sh
appdyno record-session video start --file checkout.mp4
appdyno record-session video stop
```

```text
checkout.mp4: 7.4 s, 2 frames, 1080x2400, avc1
```

İki komutun arasında dakikalar olabilir: ilki bittikten sonra da kayıt sürer. 1.800 s sonra ya da verdiğiniz `maxSeconds` dolunca kendiliğinden durur. Biten bir oturum, çalışır bıraktığı kaydı durdurur.

Bir cihaz aynı anda tek video kaydeder. İkinci bir `start`, `DEVICE_CLAIMED` ile reddedilir ve ipucu çalışan kaydın nasıl biteceğini söyler. Sonuncusu kendiliğinden durduysa, sonraki `start` onun dosyasını saklar ve nerede olduğunu söyler.

`stop` yanıt vermeden önce dosyayı okur. Oynatılamayan bir video, nedeniyle birlikte reddedilir.

| cihaz     | bilinmesi gereken                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------------------- |
| Android   | 3'er dakikalık parçalar halinde kaydedilir ve tek dosyada birleştirilir; her birleşme yerinde bir an kaybolur |
| simulator | bir `.mov`; yeni bir kare yalnızca ekran değişince yazılır, bu yüzden durgun bir ekran az kare verir          |
| iPhone    | telefonun kendi boyutunda, HEVC olarak kaydedilir                                                             |

Mac uygulaması iPhone'u gösterirken videoyu o pencere çeker: kayıtta olduğunu gösterir, oradaki **Kaydı Durdur** da kaydı bitirir.

Bir Android videosunun parçaları birleştirilemezse `name-1.mp4` ve `name-2.mp4` olarak kalır ve yanıt bunu söyler.

Bir videonun üstü boyanmaz: düz bir alana yazılan parola içinde görünebilir.

## Rapor

Rapor, bir oturumun bütün çağrılarını tek sayfada toplar: argümanları, yanıtı ve her eylemden sonra ekranın bir görüntüsü.

```json
{ "kind": "report", "action": "start", "dir": "checkout-report" }
```

Adımları yapın, sonra `stop` çağırın. O klasöre `index.html` yazar; içinde bu arada kaydedilen video, uygulamanın logu, crash'leri ve alınan ölçümler olur. Oturumun sonu da onu yazar. `write` onu istediğiniz anda yazar. Öncesinde `start` yoksa sayfa, ekranı o anki haliyle gösterir.

Probe ile bir [ağ yakalaması](network.tr.md) çalışırken her adım, başlattığı istekleri ve her birinin nasıl bittiğini listeler.

### Göndermeden önce

Sayfanın başı klasörde ne olduğunu söyler, `stop` yanıtı da aynı sayıları `contents` içinde verir. Önce onları okuyun:

- Metin: listelenen gizli değerler ve kimlik bilgisine benzeyen her şey gizlidir. Yazılan metin uzunluğuyla gösterilir.
- Görüntüler: üstleri, bir öğenin gizli bir değer tuttuğu ya da parola alanı olduğu yerde boyanır. Arkasında öğe olmadan çizilen metin ayırt edilemez ve kalır.
- Videolar: üstleri boyanmaz.

Sayfanın betiği yoktur ve klasörünün dışından hiçbir şey yüklemez.

### Yeniden üretilen bir hatanın sayfası

`reproduce_bug` [hedefi](goals.tr.md), içinde bir `repro.flow` olan bir klasör bırakır. Oraya yazılan rapor o hatanın sayfası olur: tek satırda ne olduğu, yeniden oynatmanın ne gösterdiği, cihaz ve build, bir de onu yeniden çalıştıran komut. `appdyno test share` ve `appdyno test comment` bu klasörü bir çalıştırmanınki gibi alır.

## Zaman çizelgesi

Video, dokunuşlar, kareler, istekler, log ve bellek tek bir saatte, tek bir dosyada:

```sh
appdyno timeline --app com.example.app --seconds 30
```

Bir ajan `record_session`'ı `kind: timeline` ile, `start` ve `stop` vererek çağırır. [Tek bir zaman çizelgesi](../reference/perf.tr.md#tek-bir-zaman-çizelgesi), her cihazın ne verdiğini ve göndermeden önce neye bakacağınızı söyler.

Flight recorder da bir uygulamanın son saniyelerini aynı biçimde tutar; uygulama çöktüğünde ya da takıldığında onları kaydeder:

```sh
appdyno flight --app com.example.app
```

[Bir hatanın nedenini bulmak](debugging.tr.md) onu iş başında gösterir.

## Bir sorun raporu

appdyno'nun kendisi hakkında bir issue için:

```sh
appdyno record-session bug write
```

appdyno'nun durum klasöründeki `bug-reports` içine ya da `dir`'e bir Markdown dosyası yazar. Dosyayı okuyun, sonra yanıttaki bağlantının açtığı issue'ya yapıştırın. Sizin yerinize hiçbir şey gönderilmez.

| dosyada olan                                            | dosyada olmayan                              |
| ------------------------------------------------------- | -------------------------------------------- |
| appdyno'nun ve Node'un sürümleri, bir de host           | hiçbir çağrının argümanları                  |
| cihazın modeli ve sistemi                               | seri numarası ya da kimlik; `<device>` yazar |
| son 20 çağrı: aracı, süresi, hata kodu ve ipucu         | ekrandaki hiçbir metin                       |
| her cihaza ne olduğu, zamanı ve nedeni, en çok 40 satır |                                              |
| `appdyno doctor`'un söyledikleri                        | ev klasörünüzün adı; `~` yazar               |

Mac uygulamasında Yardım, Bir Sorun Bildir aynı raporu gösterir.
