# React Native uygulaması test etmek: testID, JS konsolu ve flow'lar

[English](react-native.md)

iOS ve Android'deki bir React Native uygulamasını testID'leriyle kullanın, JavaScript konsolunu okuyun, yeniden yükleyin, yaptığınızı test olarak saklayın.

Bir cihaz (en hızlısı [iOS simulator'ı](ios-simulator.tr.md) ya da [Android emulator'ı](android-emulator.tr.md)) ve üzerinde kurulu uygulamanız gerekir. Ekranı okumak, dokunmak ve flow'lar her build'de çalışır. Konsol, yeniden yükleme ve dev menu için bir debug build ve bu Mac'te çalışan Metro gerekir.

## Öğeleri testID ile bulun

Bir `testID` cihaza öğenin id'si olarak ulaşır: Android'de resource id, iOS'ta accessibility identifier. Bu yüzden tek bir seçici ikisinde de çalışır:

```jsx
<Pressable testID="add" accessibilityRole="button" accessibilityLabel="Add one" onPress={add} />
```

```sh
appdyno tap-screen --selector '{"id":"add"}'
```

`testID`'si olmayan bir öğe sözcükleriyle bulunur, `{"text":"Add one"}`. İkisi de yoksa, yalın bir ikon gibi, adsız listelenir: ona, ekran okuyucunun da gerek duyduğu bir `accessibilityLabel` verin.

## JavaScript konsolunu okuyun

Metro çalışırken ona bağlı uygulamaları listeleyin, sonra dinleyin:

```sh
appdyno inspect-app rn_targets
appdyno inspect-app rn_logs --ms 5000
```

`rn_logs` uygulamanın yazdıklarını, dinlemeye başlamadan öncekileri de yazar. Gizli bilgiler gizlenir. Birden çok uygulama varsa `--target`, `rn_targets`'tan bir id alır.

`--metro` başka bir şey söylemedikçe Metro `localhost:8081` adresindedir ve her zaman bu Mac'tedir. Bir Android cihaz ona sizin açtığınız bir porttan ulaşır:

```sh
adb reverse tcp:8081 tcp:8081
```

## Yeniden yükleyin, dev menu'yü açın

```sh
appdyno inspect-app rn_reload
appdyno inspect-app rn_dev_menu
```

`--target` verilmezse `rn_reload` o Metro'ya bağlı her uygulamayı yeniden yükler. `rn_dev_menu` seçili Android cihaza menü tuşuyla, bir simulator'a sallamayla ulaşır. iPhone'da Metro üzerinden gider ve bağlı her uygulamada açılır. Yanıt, menünün gelip gelmediğini söyler.

## İsteklerini görün

Bir simulator'da `fetch` URLSession ile gider, bu yüzden `via: probe` ile bir yakalama onu listeler. React Native'in WebSocket'i orada görülmez. Android 14 ya da sonrasında debuggable bir build kullanın. İkisi de [Ağ hatalarını ayıklamak](network.tr.md) sayfasında.

## Test olarak saklayın

Ajanınızdan yaptığını kaydedip saklamasını isteyin. Bir flow iki platformda da aynı id'leri kullanır:

```text
app com.example.app
launch
tap id=add
assert id=taps check=text equals="Taps: 1"
type "Ada" id=name submit
assert id=greeting check=text equals="Hello, Ada"
```

Bir açılış uygulamanın ilk içeriğini bekler, bu yüzden paket yüklenirken flow'a bir bekleme gerekmez. Her adım [Flow'lar](flows.tr.md) sayfasında; [GitHub Actions'ta mobil testler](flows-ci.tr.md) onları bir pull request'te çalıştırır.

## Sınırlar

- Metro araçları (`rn_targets`, `rn_logs`, `rn_reload`, `rn_dev_menu`) React Native 0.89.1'in bir debug derlemesinde, bir Android emulator'ında ve bir iOS simulator'ında denendi; bir telefonda denenmedi.
- Bileşen ağacı ve JavaScript profilleri yapılmadı. `read_screen`, `views` ile native view'ları verir.
- `hitSlop` dokunuşu genişletir, çerçeveyi değil; bu yüzden bir erişilebilirlik denetimi yine küçük kutuyu ölçer. `minWidth` ve `minHeight` verin.
