# Web görünümleri: uygulama içindeki bir sayfayı okuma, dokunma ve ölçme

[English](web-views.md)

Bir web görünümünün sayfasına `inspect_app` ile nasıl ve hangi cihazlarda ulaşılır, hiçbir sayfa listelenmezse ne yapılır.

## Hangi web görünümlerine ulaşılır

| cihaz     | sayfa ne zaman görünür                                                      |
| --------- | --------------------------------------------------------------------------- |
| Android   | uygulama hata ayıklanabilirse                                               |
| simulator | iOS 16.4'ten itibaren, uygulama web görünümünde `isInspectable` ayarladıysa |
| iPhone    | hiçbir zaman                                                                |

Öbür durumlarda da `read_screen`, web görünümünün erişilebilirliğe söylediklerini `web` diye işaretleyerek listeler. Sayfaya ulaşabildiği yerde, sayfada olup erişilebilirlikte olmayanları da ekler. Bunun için en çok 3 s bekler ve sayfayı okumadan bıraktığında bunu söyler.

## Eylemler

| `action`       | ne yapar                                                                      |
| -------------- | ----------------------------------------------------------------------------- |
| `web_pages`    | sayfaları listeler. Simulator'da ekrandaki sayfanın yanında `(showing)` yazar |
| `web_elements` | sayfanın öğeleri, dokunabileceğiniz koordinatlarla                            |
| `web_click`    | bir CSS `selector`'ının adlandırdığına tıklar                                 |
| `web_eval`     | `js` ile verilen betiği çalıştırır ve değeriyle yanıt verir                   |
| `web_measure`  | bir `selector`'ın adlandırdığı en çok 5 öğenin kutuları ve stili              |

```json
{ "action": "web_click", "selector": "#pay" }
```

```text
clicked button "Pay"
```

Ekrandaki sayfa üzerinde çalışırlar. `page`, kimliğiyle ya da başlığının veya adresinin bir parçasıyla başka bir sayfayı seçer. `web_eval`, `--locked` ile başlatılmış bir sunucuda reddedilir.

## Bir öğeyi ölçme

`web_measure` bir öğenin kenar boşluğu, kenarlık, dolgu ve içerik kutularını CSS pikselleriyle verir. Web görünümü ekrandaysa dokunma birimleriyle de verir; böylece ardından dokunulabilir.

Stil satırında `width`, `height`, `font-family`, `font-size` ve `color` her zaman bulunur. `margin`, `padding` ve `border`, bir kenarı 0 değilse yazılır. `display`, `position`, `opacity`, `z-index` ve `transform` gibi öbürleri yalnızca varsayılandan farklıysa yazılır. Başka bir özellik için `web_eval` kullanın.

- `display: none` olan gibi çizilmeyen bir öğenin kutusu yoktur.
- İki satıra yayılan bir öğe, ikisini de kapsayan kutuyu alır.
- Hiçbir öğenin değeri okunmaz; bu yüzden yazılmış bir parola yanıtta yer almaz.

## Hiçbir sayfa listelenmiyor

- Sayfa hâlâ yükleniyor olabilir. Yüklendikten sonra yeniden sorun.
- Yukarıdaki tabloya bakın: Android'de bir release build hata ayıklanabilir değildir, bir iOS uygulamasının ise buna izin vermesi gerekir.
- Simulator'da sayfaya yeni bir bağlantı 15 s'ye kadar sürebilir. Bir ajanın oturumu onu her çağrıdan sonra bir dakika açık tutar. Terminalde her komut yeniden bağlanır; bu yüzden iki komut arasında 10 s bekleyin.
