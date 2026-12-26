# Flutter uygulaması test etmek: semantics, widget'lar ve flow'lar

[English](flutter.md)

iOS ve Android'deki bir Flutter uygulamasını hiç değiştirmeden kullanın, bir öğeyi hangi widget'ın ve satırın çizdiğini görün, yaptığınızı test olarak saklayın.

Her build okunur, kullanılır ve test edilir: bir Flutter uygulamasının semantics'i platformun erişilebilirlik ağacındadır. Debug build widget'larını da verir.

## Öğeleri bulun

Sözcükler hemen çalışır: `appdyno tap-screen --selector '{"text":"Send"}'`. Değişmeyen bir id için widget'ı semantics'te adlandırın:

```dart
Semantics(identifier: 'pay', child: ElevatedButton(onPressed: pay, child: Text('Pay')))
```

```sh
appdyno tap-screen --selector '{"id":"pay"}'
```

Bir `Key` cihaza hiç ulaşmaz, bu yüzden `Key('pay')` hiçbir şey bulmaz.

Uygulamanızın semantics olmadan çizdiği bir öğe, örneğin bir `CustomPaint`, listede yer almaz. Onu ekran okuyucunun da gerek duyduğu `Semantics(label: …)` ile sarın.

## Bir öğeden kaynak satırına

Bir debug build'de `views`, uygulamanın kendi widget'larını ekler; her biri dosyası, satırı ve sözcüklerini gösteren öğenin ref'iyle:

```sh
appdyno read-screen --views
```

```text
Flutter widgets the app made, as built, a covered page's too (type file:line, :line in the file before it, "text" @ref of the element that shows it):
FixtureApp main.dart:13 > MaterialApp :20 > HomePage :20 > Scaffold :57
 Column main.dart:59
  Wrap main.dart:68
   ElevatedButton main.dart:71 > Text :73 "Send" @xzbf
```

Bunu, hiçbir Flutter aracı çalışmadan, uygulamanın Dart VM servisinden okur. `flutter run` ya da `flutter build apk --debug` ile derleyin: `flutter build ios --debug` dosyayı ve satırı koymaz, yanıt da bunu söyler.

## İsteklerini görün

Bir debug ya da profile build'de `via: dart`, `dart:io` isteklerini proxy'siz ve yeniden başlatmadan listeler. Ajanınızdan isteyin ya da `capture_network` aracını çağırın:

```json
{ "action": "start", "via": "dart", "app": "com.example.app", "bodies": true }
```

Bu yol mock ve yavaşlatma almaz. Diğer yollar [Ağ hatalarını ayıklamak](network.tr.md) sayfasında.

## Test olarak saklayın

```text
app com.example.app
launch
tap id=pay
assert text="Thank you" timeoutMs=10000
```

Her adım [Flow'lar](flows.tr.md) sayfasında; [GitHub Actions'ta mobil testler](flows-ci.tr.md) onları bir pull request'te çalıştırır.

## Ölçün

Açılış süresi, bellek ve CPU her uygulamadaki gibi okunur. Android'de bir Flutter uygulaması kendi yüzeyine, sistemin saydığı karelerin dışına çizebilir: o yüzeyi `also: surface` ile isteyin. Bkz. [Performansı ölçmek](performance.tr.md).

## Sınırlar

- Widget'lar debug build ister. Bir release build'de VM servisi, bir profile build'de widget denetçisi yoktur.
- Sayfalar üst üsteyken en üstteki sayfanın widget'ları kalır ve yanıt kaçını dışarıda bıraktığını söyler.
- `compute`'un yaptığı gibi başka bir isolate'te yapılan istek listelenmez. `cupertino_http` ve `cronet_http` denenmedi.
- Widget'lar appdyno'nun Flutter 3.50.1 ile derlenmiş kendi fixture'ında ve açık kaynak bir uygulama olan Wonderous'ta, bir Android emulator'ında ve bir iOS simulator'ında okundu.
