# appdyno/device: TypeScript'ten bir ekranı okumak ve ona dokunmak

[English](library-device.md)

Ekranı öğeler olarak okuyun, birini seçiciyle bulun ve bir noktaya dokunun; bir aracın yanıtını değil cihazı isteyen program için.

```ts
import { aim, nameOf, openDevice } from 'appdyno/device';

/** Ekranı okur, sözleriyle adlandırılan denetime kendi noktasından dokunur ve sonraki ekranın sözlerini verir. */
export async function tapByWords(serial: string, text: string, log: (line: string) => void) {
  const device = await openDevice(serial);
  try {
    const target = aim(await device.screen(), { text });
    const { settled } = await device.tap(target.point, { before: target.on });
    log(`tapped ${nameOf(target.element)} at ${target.point.x},${target.point.y}`);
    if (!settled) log('the screen still moves');
    return (await device.screen()).elements.map((e) => e.label);
  } finally {
    await device.close();
  }
}
```

`appdyno/device`, [kütüphanenin](library.tr.md) ikinci girişidir. `openDevice`, `select`, `aim` ve `nameOf` fonksiyonlarını, aldıkları ve verdikleri şeylerin tipleriyle birlikte dışa aktarır.

Araçlardan daha azını yapar. Bir dokunuştan önce kimseye sormaz, bir resimden söz okumaz ve `close`'da hiçbir şeyi geri koymaz. Bunlar için [`connect`](library.tr.md#connect) kullanın.

## openDevice

`openDevice(serial, options)` bir seri numarası ya da pool adı alır ve cihazı `close`'a kadar bu süreç için tutar.

| seçenek        | ne yapar                                                                              |
| -------------- | ------------------------------------------------------------------------------------- |
| `app`          | ekranın hangi uygulama için okunduğu ve `logs`'un hangisini okuduğu                   |
| `allowDevices` | kullanabileceği cihazlar, bir düzenli ifade. Başkası `POLICY_DENIED` ile reddedilir   |
| `waitMs`       | başka bir sürecin tuttuğu cihazın ne kadar bekleneceği                                |
| `share`        | `true`, başka bir sürecin tuttuğu cihazı kullanır ve kimseden alıkoymaz               |
| `policy`       | aşağıdaki sınırlar                                                                    |
| `signing`      | [bir iPhone'un runner'ını neyin imzaladığı](library.tr.md#iphone-runnerını-imzalamak) |

Başka bir sürecin tuttuğu cihaz `DEVICE_CLAIMED` ile reddedilir. Programınız bir cihazı iki kez açarsa ya da açtığı bir cihazda `runTests` çağırırsa, cihaz son `close`'a kadar tutulu kalır.

| `policy`  | neyi sınırlar                                                                                                   |
| --------- | --------------------------------------------------------------------------------------------------------------- |
| `secrets` | bir öğenin `label`, `whole` ve `id` alanlarında, log satırlarında ve bir denetimin sözlerinde gizlenir          |
| `apps`    | `launch`, `terminate`, `clearData` ve `logs`'un alabileceği, bir bağlantının açılabileceği uygulamaların tamamı |
| `urls`    | `openLink`'in açabileceği bağlantıların tamamı                                                                  |
| `write`   | programın klasörü ve appdyno'nun durum klasörü dışında `screenshot`'ın yazabileceği klasörler                   |

Bunların dışındaki bir çağrı `POLICY_DENIED` ile reddedilir. `APPDYNO_SECRETS`, `APPDYNO_SECRETS_FILE` ve `APPDYNO_ALLOW_WRITE` bunlara eklenir.

## Bir cihazda neler var

`serial`, `platform` ve `virtual`; bir iPhone'da ayrıca `drive`: `runner` ya da üzerine hiçbir şey kurulmadan sürülen bir telefon için `bare`. [Her platform neyi yapabilir](tools.tr.md#her-platform-neyi-yapabilir), `bare`'in neleri dışarıda bıraktığını söyler.

| çağrı                       | ne yapar                                                                          |
| --------------------------- | --------------------------------------------------------------------------------- |
| `screen`                    | [ekranı okur](#ekranı-okumak)                                                     |
| `aim`                       | [bir öğeyi ve dokunulacak noktayı bulur](#bir-öğeyi-ve-noktasını-bulmak)          |
| `tap`, `longPress`, `swipe` | bir noktaya dokunur ya da birinden öbürüne gider. Son ikisi bir `durationMs` alır |
| `key`                       | `back`, `home` ya da `enter` gibi bir tuşa basar                                  |
| `typeText`                  | odaktaki alana ya da `at` noktasındakine yazar. `replace` ve `submit` alır        |
| `launch`, `terminate`       | bir uygulamayı başlatıp ilk ekranını bekler ya da onu sonlandırır                 |
| `foreground`                | öndeki uygulama                                                                   |
| `openLink`                  | bir bağlantıyı, verirseniz `app` içinde açar                                      |
| `screenshot`                | bir resim; `data` olarak ya da `path` dosyasında                                  |
| `logs`                      | uygulamanın log satırları, en eskisi başta                                        |
| `crashes`                   | uygulamanın crash raporları, en yenisi başta                                      |
| `windows`                   | ekrandaki pencereler ve açıkken klavyenin yeri                                    |
| `setOrientation`            | `portrait`, `landscape_left`, `upside_down` ya da `landscape_right`               |
| `audit`                     | [erişilebilirlik bulguları](#denetim)                                             |
| `clearData`                 | bir uygulamanın verisini, yalnızca bir emulator'da ya da simulator'da siler       |
| `setClipboard`, `clipboard` | panoya yazar ya da gizli değerleri gizleyerek onu okur                            |
| `agentRunning`, `stopAgent` | [cihazdaki ajan](#cihazı-başka-bir-sürücüye-bırakmak)                             |
| `close`                     | cihazı bırakır, ajanını bir sonraki açan için çalışır halde bırakır               |

Bir nokta ekranın okunduğu birimdedir: iOS'ta point, Android'de piksel.

## Ekranın durulmasını beklemek

Her eylem ekranın durulmasını bekler. Durulup durulmadığını `settled`, bunun ne kadar sürdüğünü `ms` olarak verir. `typeText` buna `verified` ve `submitted` ekler.

| seçenek   | neyi belirler                                                  | verilmezse | en çok |
| --------- | -------------------------------------------------------------- | ---------- | ------ |
| `quietMs` | durulmuş sayılmak için yerleşimin ne kadar değişmeden kalacağı | 200        | 5000   |
| `maxMs`   | çağrının bunu en çok ne kadar bekleyeceği                      | 3000       | 15000  |

Daha büyük bir değer hiçbir şey gönderilmeden `INVALID_ARGUMENT` ile reddedilir. Dönen bir banner'ı olan ekran gibi hiç durmayan bir ekranda `quietMs: 120` ile `maxMs: 1500` beklemeyi daha erken bitirir.

`tree: true` verilirse yanıtta `tree`, yani eylemin bıraktığı ekran da bulunur. Cihaz onu çoğunlukla az önce yaptığı okumadan verir; böylece eylem ve ardındaki ekran tek çağrı olur.

## Ekranı okumak

`screen`, önde hangi pencere varsa onu her seferinde yeniden okur. `elements`, okumanın `hash`'i, `foreground` olarak öndeki uygulama ve `window` boyutunu verir.

| öğenin alanı                            | ne tutar                                                           |
| --------------------------------------- | ------------------------------------------------------------------ |
| `ref`                                   | bu okumadaki ve bir sonrakindeki adı                               |
| `role`, `id`                            | ne olduğu ve tanımlayıcısı                                         |
| `label`                                 | sözleri. Kısaltılmışsa tamamı `whole` içindedir                    |
| `rect`, `x`, `y`                        | çerçevesi ve ortası                                                |
| `flags`                                 | `clickable`, `checked`, `selected`, `focused` ya da `web`          |
| `parent`                                | kendisi de listede olan en yakın atasının `elements` içindeki yeri |
| `pkg`                                   | penceresinin uygulaması                                            |
| `order`                                 | ağacın bir ekran okuyucuya verdiği sıradaki, 0'dan başlayan yeri   |
| `notImportant`, `screenReaderFocusable` | Android'in bir ekran okuyucu için koyduğu işaretler                |

VoiceOver yine de başka bir yol izleyebilir, çünkü ekrandaki yere göre gider.

Üstüne bir şey çizilmiş bir öğe, açık bir player'ın altındaki liste gibi, `elements` içinde yer almaz. `covered` onu, örten şeyi `by` olarak vererek listeler.

`select(screen, selector)`, bir seçicinin `text`, `id`, `role` ve `index` ile adlandırdığı bütün öğeleri verir.

## Bir öğeyi ve noktasını bulmak

`aim(screen, target)` bir seçici ya da `ref` alır; adlandırdığı tek `element`'i ve ona yapılacak dokunuşun gideceği `point`'i verir. Araçlar da aynı kurala uyar. Nokta öğenin ortasıdır; `why`'ın adlandırdığı şunlar dışında:

| `why`     | nokta nerede                                                                                                                                                                                                                                                          |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `own`     | satırın kendi anahtarında                                                                                                                                                                                                                                             |
| `clear`   | ortada duran ve `other` olarak verilen başka bir denetimin dışında: mini player'ın Duraklat düğmesi ya da web sayfasının satırların üstünde tuttuğu bir çubuğun düğmesi. iPhone'da ayrıca ortanın üstünde duran sekme çubuğunun yukarısı; `other` en yakın sekmesidir |
| `covered` | `other` orada üstüne çizilmiş ya da hiçbir noktası açık değilse yine ortada. Dokunuşu `other` alabilir                                                                                                                                                                |

| ret         | ne zaman                                                     |
| ----------- | ------------------------------------------------------------ |
| `NOT_FOUND` | hiçbir şey eşleşmiyor ya da eşleşenin üstünü bir şey örtüyor |
| `AMBIGUOUS` | birbirinden ayrı duran birkaç eşleşme var                    |
| `STALE`     | `ref` bu okumada yok ya da öğesinin üstünü bir şey örtüyor   |

Cihazın kendi `device.aim(target)` çağrısı ekranı kendisi okur ve henüz orada olmayan bir öğeyi 1500 ms ya da `waitMs` kadar bekler.

### Başka bir ekrana dokunmamak

`aim` ayrıca `on`'u, yani kullandığı okumanın `hash`'ini verir. Onu `tap`, `longPress` ya da `swipe`'a `before` olarak verin. O zamandan beri öne başka bir şey geldiyse dokunuş `STALE` ile reddedilir ve hiçbir şey gönderilmez. Yeniden okuyun ve o okumada nişan alın: bir iletişim kutusu açıldıysa dokunuş artık ona gider.

Karşılaştırılan:

- Android, dokunuşu gönderirken cihazda, iki okumanın uygulama pencerelerine bakar.
- iOS'ta karşılaştırma bu Mac'te, dokunuştan hemen önceki bir okumayla yapılır. Öne geçen başka bir uygulamayı, gelen ya da giden bir sistem uyarısını, uygulamanın bir uyarısını ya da sayfasını görür.
- Yalnızca son 8 okuma karşılaştırılır. Daha eskisi geçirilir.

iOS'ta o okuma ile dokunuş arasında öne geleni ve uygulamanın çizdiği, uyarı ya da sayfa olmayan bir örtüyü kaçırır. Öne geçen başka bir uygulama bir simulator'da denendi, öbürleri yalnızca testlerle; hiçbiri henüz bir iPhone'da denenmedi.

`key` ve `typeText` önde ne varsa ona gider ve hiçbir zaman böyle reddedilmez. `launch` ve `openLink` için `before`, çağrının başladığı ekranı adlandırır; böylece yavaş bir uygulamanın eski ekranı yenisi sanılmaz.

## Bir öğeyi bir iletide adlandırmak

`nameOf(element)` ref'ini ve sözlerini verir: `@a1 "Close"`. Daha önceki bir okumadaki sözleri de verilirse, farklı olduklarında ikisini birden söyler: `@a1 "Close" (shown as "Play")`. Üçüncü argüman, sözlerin içinden geçtiği bir fonksiyon olan `clean`'i (gizli değerleri gizleyen biri gibi) ve parantez içini başka bir dilde yazan `shownAs`'i alır.

## Resimler, loglar ve bağlantılar

- `screenshot`; `format` (`png` ya da `jpeg`), `quality` ve `maxPx` alır. Yazabileceği klasörlerin dışındaki bir `path`, cihazdan hiçbir şey istenmeden reddedilir.
- `logs`; `app`, `since`, `level` ve `maxLines` alır: verilmezse 200, en çok 1000. Her satırın `text`'i, platform söylüyorsa `at` ve `level`'ı vardır. `note`, bir iPhone'da olduğu gibi, veremediğini söyler.
- `crashes`; `app`, `since` ve `limit` alır: verilmezse 5, en çok 20. Her raporda `at` ve `reason`, varsa `detail` ve `file` bulunur.
- `openLink`, dosyalara ya da koda ulaşan bir şemayı ve `policy.urls` adlandırmadıkça arama başlatan bir bağlantıyı reddeder. Bir araç tanımadığı şemayı sorar, o kimseye sormaz.
- `setClipboard`, gizli bir değer içeren metni `POLICY_DENIED` ile reddeder.
- `clearData` bir telefonda `UNSUPPORTED` ile reddedilir.
- `windows` her pencerenin `type`, `pkg`, `rect`, `layer`, `active` ve `focused` alanlarını, bir de `keyboard`'u verir.

## Denetim

`audit`; `types`, `maxIssues` ve verilmezse `wcag22-aa` olan `standard` alır ve ekranı `check_screen`'in kurallarıyla değerlendirir: [Erişilebilirlik denetimi](accessibility.tr.md).

| alan                             | ne tutar                                                 |
| -------------------------------- | -------------------------------------------------------- |
| `issues`                         | bulgular                                                 |
| `truncated`                      | daha fazlası olup olmadığı ya da sürenin dolup dolmadığı |
| `standard`, `tested`, `untested` | standart, bir kuralın çalıştığı ölçütleri ve geri kalanı |
| `elements`                       | denetimlerin üzerinde çalıştığı okuma                    |
| `order`                          | bir ekran okuyucunun geçtiği sırayla ref'ler             |

Android'de `order`, bir başkasından önce ya da sonra okunmak isteyen öğelere de uyar; `screen` uymaz.

| bulgunun alanı                             | ne tutar                                                             |
| ------------------------------------------ | -------------------------------------------------------------------- |
| `type`, `rule`, `message`, `label`, `rect` | ne bulunduğu ve nerede olduğu                                        |
| `id`                                       | sonraki denetimde de aynıdır                                         |
| `outcome`, `confidence`                    | `failed` ya da `cantTell` ve ne kadar emin olunduğu                  |
| `class`                                    | `wcag`, `platform` ya da `bestPractice`                              |
| `criteria`, `advisory`, `guidance`         | WCAG ölçütleri, ayrıca kaçırdığı AAA ölçütleri ve platformun önerisi |
| `measured`                                 | yuvarlanmadan, neyin ölçüldüğü                                       |
| `key`, `origin`, `fix`                     | [koda giden yol](accessibility.tr.md#bir-bulgudan-koda)              |

## Cihazı başka bir sürücüye bırakmak

`stopAgent` cihazdaki ajanı, yani iOS runner'ını ya da Android ajanını sonlandırır ve cihazı bırakır; böylece başka bir sürücü onu alabilir. Bu Mac'te başka bir süreç o ajanı kullanıyorsa, `force: true` vermedikçe `AGENT_CONFLICT` ile reddedilir.

`agentRunning`, son çağrıda bu nesnenin ajana bağlantısının açık olup olmadığını söyler. Cihaza hiçbir şey sormaz. Ajanı gerektiren ilk çağrıdan önce ve `stopAgent`'tan sonra `false`'tur.
