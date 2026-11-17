# Kütüphane

[English](library.md)

`appdyno` iki fonksiyon dışa aktarır: `connect` ve `runTests`; ikinci bir giriş noktası olan `appdyno/device` ise cihazın kendisini verir ve bu sayfanın sonunda anlatılır. `connect` fonksiyonunun verdiği nesne her aracı adıyla çağırır, argümanları ve yanıtı aracın kendi şemasından tiplenir; flow'ları da yeniden oynatır. Reddedilen bir çağrı `code`, `hint` ve `dispatched` ile birlikte hata fırlatır. Tipler kendi başına yeter: bir projenin zod dahil başka hiçbir şey kurması gerekmez.

`connect` şunları alır: `device` (seri numarası; verilmezse bağlı tek cihaz), `app` (bir çağrı uygulama belirtmediğinde araçların kullandığı uygulama), `allowDevices` (kullanabileceği cihazları belirleyen bir düzenli ifade), `allowBuild`, `allowUrls`, `allowWrite`, `secrets` ve `share`. `allowBuild: true`, `manage_app build_and_run`'ın, yazdığı klasörlerin içindeki bir projenin kendi derleme betiklerini bu Mac'te çalıştırmasına izin verir; verilmezse bu çağrı `PERMISSION_REQUIRED` ile reddedilir. `allowUrls`, bir sunucu için `--allow-urls` gibi, `open_link`'in açtığı bağlantıları belirleyen bir düzenli ifadedir: verilmezse bir web bağlantısını ve seçili uygulamanın açtığını söylediği bir şemayı açar, başka her bağlantıyı `PERMISSION_REQUIRED` ile reddeder. `secrets`, bir sunucu için `APPDYNO_SECRETS`'ın yaptığı gibi, hiçbir yanıtın geri göstermediği metinleri sayar; `connect` o değişkeni ve `APPDYNO_SECRETS_FILE`'ı da okur. Bunlar metinde gizlenir, bir ekran görüntüsünde ya da videoda değil. Bir araç, `take_screenshot` `file` ya da `record_session` `dir` gibi bir çağrının söylediği yere yalnızca programın çalıştığı klasörün, appdyno'nun durum dizininin ya da `allowWrite`'ın saydığı bir klasörün içinde dosya yazar (`APPDYNO_ALLOW_WRITE`, `PATH` gibi, başka klasörler de sayar); başka bir yerdeki yol `POLICY_DENIED` ile reddedilir. Başka bir sürecin tuttuğu bir cihaz `DEVICE_CLAIMED` ile reddedilir; `share: true` ile program onu o sürecin yanında kullanır ve kimseye karşı tutmaz, tıpkı bir sunucu için `use_device`'ın `share: true` ile yaptığı gibi; `APPDYNO_SHARE=1` de `share` vermeyen bir program için aynısını ister. `replay`; `from` (başlanacak adım), `params`, `onStep` ve bir hatanın ekran görüntüsüyle ağacının yazılacağı klasör olan `evidence` alır. `dispatched`, reddedilen çağrının dokunuşunun cihaza gidip gitmediğini söyler. Bir reddin `code` değeri, iki giriş noktasının da dışa verdiği `ErrorCode` türündendir. Veri kaybettiren ya da sistemin güç denetimlerine dokunacak bir araç `PERMISSION_REQUIRED` ile reddedilir: bir programın soracağı bir kişi yoktur ve `connect` buna önceden izin veren bir seçenek almaz.

`connect` ayrıca `policy` ve `signing` alır; `openDevice` de aynı ikisini alır. `policy`; `secrets`, `apps`, `urls` ve `write` alanları olan tek bir nesnedir. `connect` içinde `secrets` alanı `secrets` seçeneğine, `write` alanı `allowWrite` seçeneğine eklenir, `urls` alanı `allowUrls` yerine geçer, `apps` alanı da, bir sunucu için `--allow-apps` gibi, araçların başlatıp durdurabileceği uygulamaların tamamını sayar. `signing`, bir iPhone için runner'ı neyin imzalayacağını yalnız bu cihaz için belirtir: `profile`, bir geliştirme provisioning profilinin yoludur; kimliği kendi anahtar zincirindeyse `keychain` ve `keychainPassword` da verilir. `APPDYNO_IOS_PROFILE`, `APPDYNO_IOS_KEYCHAIN` ve `APPDYNO_IOS_KEYCHAIN_PASSWORD` değişkenlerinin yerine geçer; böylece her biri ayrı profilli telefonlardan oluşan bir havuz, her süreç için ayrı bir ortam gerektirmez. Parola ne yazdırılır ne saklanır: onu kaynak koddan değil, sırların tutulduğu yerden okuyun.

```ts
import { connect, type Refusal } from 'appdyno';

/** Bir uygulamada ekranındaki sözcüklerle dokunarak ilerler, bir flow'u yeniden oynatır ve her adımın ne kadar sürdüğünü söyler. */
export async function drive(flow: string, log: (line: string) => void) {
  const device = connect({ app: 'dev.appdyno.fixture' });
  try {
    await device.tool('launch_app', {});
    const form = await device.tool('tap_screen', { selector: { text: 'Form' } });
    log(form.text);
    const run = await device.replay(flow, {
      onStep: (e) => {
        if (e.phase === 'after') log(`${e.result.step}: ${e.result.ms} ms`);
      },
    });
    await device
      .tool('tap_screen', { selector: { text: 'Not on this screen' } })
      .catch((e: unknown) => {
        const { code, hint } = e as Refusal;
        log(`${code}: ${hint ?? ''}`);
      });
    return run.passed;
  } finally {
    await device.close();
  }
}
```

`close`, araçların cihazda değiştirdiklerini bir oturumun sonunun yaptığı gibi eski haline getirir.

`replay`; `passed`, `steps` ve onları bitiren `failure` ile yanıt verir. [Kurulumu ya da temizliği](../guides/flows.tr.md#kurulum-ve-temizlik) olan bir flow'da `setup` ve `teardown` da bulunur; ikincisi temizliğin `steps` adımlarını ve `failed` olan her adımını taşır. Temizlik başarısız olduğunda, flow'un her adımı geçmiş olsa bile `passed` `false` olur, çünkü `appdyno test` bunun için 1 ile çıkar: o zaman `teardownFailed` `true` olur ve `failure` yoktur; bu yüzden `passed` değerine bakın, ikisini ayırt etmek için de `teardownFailed` değerini okuyun.

Bir `AbortSignal` bir çağrıyı durdurur: `tool` üçüncü argümanı olarak `CallOptions` tipinde `{ signal }` alır, `replay` de seçenekleri arasında `signal` alır. `signal`, bir çağrının bir `AbortSignal`'dan istediği kadarı olan `StopSignal` tipindedir; böylece tipler, onu tanımlayan bir kütüphane gerektirmez. Bir sunucunun, istemcisi bir çağrıyı iptal ettiğinde yaptığı şey burada da olur; cihazın kendi beklemesine kadar iner. Durdurulan çağrı `CANCELLED` koduyla reddedilir. Çağrı başlamadan ya da kendinden önceki eylemi beklerken durdurulduysa `dispatched` değeri `false` olur, yani cihaza hiçbir şey ulaşmamıştır; eylemi cihaza doğru yola çıktıysa `'unknown'` olur, çünkü cihaz dokunuşu yapmış olabilir: yeniden denemeden önce ekranı okuyun. Durdurulan bir `replay` de aynı şekilde reddedilir; bir adım tamamlandıysa `dispatched` değeri `true` olur.

Bir modelin okuduğu katlanmış liste yerine ağacın kendisine ihtiyaç duyan bir program `read_screen`'i `raw: true` ile çağırır: cevabının `data.nodes` alanı ağacın her öğesini, her biri bir `ScreenNode` olarak, `type`, sözleri, `rect`, `flags` ve `parent` sırasıyla tutar. Bir eylemden sonra ikinci bir çağrı gerekmez: üçüncü argümanı `{ raw: true }` olan `tool`, cevaba `nodes` ekler; bu, eylemin bıraktığı ekran için aynı listedir, cevabın yaptığı okumadan alınır ve aynı şekilde temizlenir. `read: 'none'` ile yapılan bir eylem gibi hiçbir şey okumayan bir çağrıdan sonra bir okumaya mal olur. Ekranın gösterdiği her öğenin bir `ref`'i vardır ve `tap_screen` onu alır; listenin adlandırmadığı bir öğeye ortasından dokunur. Bir öğenin ref'i yoksa ya uygulamanın değildir (klavye ve sistemin çubukları gibi), ya görünmez olarak işaretlenmiştir, ya boyutu yoktur, ya yarısından azı ekrandadır, ya iOS'te durum çubuğunun ya da üstteki bir gezinme çubuğunun altındadır, ya da bir listenin henüz yerleştirmediği, tek bir noktaya yığılmış satırlarındandır.

Bir araç burada MCP üzerinden ve komut satırında aldığı argümanların aynısını alır: `device.tool('manage_app', { action: 'install', files: ['app.apk', 'app.dm'] })` bir Android uygulamasının APK'sını `.dm` dosyaları ya da split APK'larıyla birlikte kurar ve telefonun sorularını tek bir dosyada olduğu gibi yanıtlar.

## Test çalıştırmaları

`runTests`, flow dosyalarını cihazlarda `appdyno test` gibi çalıştırır ve aynı klasörü bırakır; `artifacts` başka birini adlandırmadıkça bu `appdyno-artifacts` klasörüdür: `run.json`, `verdict.txt`, `index.html`, `junit.xml`, `pr.md` ve her hatanın bıraktıkları, [Bir çalıştırmanın raporu](../guides/flows.tr.md#bir-çalıştırmanın-raporu) bölümünün söylediği gibi. Kaydı, `RunRecord` tipinde yanıt olarak verir: `verdict` ve `why`, her vaka için de `outcome`, her hatanın adımı ve dosyalarıyla `attempts` ve o dosyayı tek başına çalıştıran komut olan `rerun`. Başarısız olan bir çalıştırma, `verdict` değeri `FAIL` olan bir kayıtla yanıt verir; yalnızca başlayamadığında hata fırlatır, örneğin hiç flow tutmayan bir klasör için. Bir flow'un `prepare` komutlarını ve projenin `cleanup` komutunu hiçbir şey sormadan çalıştırır ve bir `fresh clear` için uygulamanın verisini siler, `appdyno test` gibi; çünkü onu çağıran program kişinin kendisinindir. `device` dışında `connect` seçeneklerini, bir de `appdyno test` komutunun `--device`, `--tag` ve öteki seçenekleri aldığı gibi `devices`, `tags`, `excludeTags`, `params`, `envFile`, `retries`, `failOnFlaky`, `shard` ve `timings` alır; `log`, komutun yazacağı her satırı alır. [Vitest örneği](../examples/vitest/README.tr.md) onu, cihazı bir fixture'da açan testlerin yanında çalıştırır.

```ts
import { runTests, type RunRecord } from 'appdyno';

/** Runs a folder of flows, a failed file once more, and says each that did not pass and how to run it alone. */
export async function check(folder: string, artifacts: string, log: (line: string) => void) {
  const run: RunRecord = await runTests({ files: [folder], artifacts, retries: 1 });
  for (const c of run.cases)
    if (c.outcome !== 'passed') log(`${c.outcome} ${c.device} ${c.label}: ${c.rerun}`);
  return run.verdict === 'PASS';
}
```

## Cihazın kendisi

`appdyno/device` ikinci bir giriş noktasıdır; bir aracın yanıtını değil cihazın kendisini isteyen program içindir: ekranı öğeler olarak okur, bir seçiciyle ya da bir ref ile nişan alır ve bir noktaya dokunur. `openDevice`, `select`, `aim` ve `nameOf` fonksiyonlarını, bunların aldığı ve verdiği şeylerin tipleriyle birlikte dışa aktarır; tipler ana girişinkiler gibi kendi başına yeter.

`openDevice` bir seri numarası alır ve cihazı, `connect` gibi, onu üstlenen sürücüyle açar. `allowDevices` aynı listedir: listenin dışındaki bir seri numarası `POLICY_DENIED` ile reddedilir. Cihaz `close` çağrılana kadar bu süreç için tutulur; bu yüzden başka bir sürecin tuttuğu cihaz `DEVICE_CLAIMED` ile reddedilir. `share` verilirse cihaz yine de sürülür ve kimseden alıkonmaz. Onu tutan her nesne kendisi için tutar: bir program bir cihazı iki kez açtığında ya da açtığı bir cihazda `runTests` çalıştırdığında, ilk `close` cihazı sonuncusuna kadar tutulu bırakır. `app`, ekranın hangi uygulama için okunduğunu ve `logs` çağrısının hangi uygulamayı okuduğunu belirtir. `policy`, `connect` fonksiyonunun aldığı nesnedir: `secrets` alanındakiler bir öğenin `label`, `whole` ve `id` alanlarında, log satırlarında ve bir denetimin sözlerinde gizlenir; `apps` alanı `launch`, `terminate`, `clearData` ve `logs` çağrılarının alabileceği, bir bağlantının da açılabileceği uygulamaların tamamını sayar; `urls` alanı `openLink` çağrısının açabileceği bağlantıların tamamını; `write` alanı da `screenshot` çağrısının, programın çalıştığı klasör ile appdyno'nun durum dizini yanında, dosya yazabileceği klasörleri sayar. Bunların dışındaki bir çağrı `POLICY_DENIED` ile reddedilir. Ortamın adlandırdığı sırlar ve klasörler de, `connect` içinde olduğu gibi eklenir: `APPDYNO_SECRETS`, `APPDYNO_SECRETS_FILE` ve `APPDYNO_ALLOW_WRITE`. `signing`, `connect` fonksiyonunun aldığı gibidir.

Cihazın `serial`, `platform` ve `virtual` alanları ile `screen`, `aim`, `tap`, `longPress`, `swipe`, `key`, `typeText`, `launch`, `terminate`, `foreground`, `openLink`, `screenshot`, `logs`, `windows`, `setOrientation`, `audit`, `clearData`, `crashes`, `setClipboard`, `clipboard`, `agentRunning`, `stopAgent` ve `close` çağrıları vardır. Bir dokunuş ekranın durulmasını bekler; `settled` ile birlikte, bunun cihazın saydığı süresi olan `ms` yanıtını verir; `typeText` buna `verified` ile `submitted` ekler. `launch` da uygulamanın ilk ekranı için, `launch_app` aracının yaptığı gibi, aynı şekilde bekler: yerleşim 200 ms boyunca değişmeyene kadar, en çok 3 sn; o da `settled` yanıtını verir, böylece hemen ardından yapılan okuma yerleşimi bitmiş bir ekranı okur. Bir nokta ekranın okunduğu birimdedir: iOS'te nokta, Android'de piksel.

`tap`, `longPress`, `swipe`, `key`, `typeText`, `launch` ve `openLink`; yerleşimin durulmuş sayılması için ne kadar değişmeden kalması gerektiğini söyleyen `quietMs` ile çağrının bunu en çok ne kadar bekleyeceğini söyleyen `maxMs` seçeneklerini alır: verilmezse 200 ve 3000, en çok 5000 ve 15000; bunları aşan bir değer hiçbir şey gönderilmeden `INVALID_ARGUMENT` ile reddedilir. Dönen bir banner'ı olan ekran gibi hiç durmayan bir ekranda `quietMs: 120` ile `maxMs: 1500` beklemeyi daha erken bitirir. `tree: true` verilirse yanıt ayrıca `tree` alanını, yani çağrının bıraktığı ekranı, `screen` çağrısının verdiği biçimde taşır. Cihaz veriyorsa durulmanın yaptığı okumadan alınır; böylece bir eylem ve ardındaki ekran tek çağrı olur. Bunu istemeyen bir çağrı fazladan hiçbir şey okumaz.

`screen` her seferinde, önde hangi pencere varsa onun yeni bir okumasıdır: `elements`, okumanın `hash` değeri, `foreground` içindeki öndeki uygulama ve `window` boyutu. Bir öğenin `ref`, `role`, `label` (etiket kısaltılmışsa bir de `whole`), `id`, `rect`, ortası olarak `x` ile `y` ve `flags` alanları vardır. Bir seçici, bir aracın seçicisi gibi, öğeyi `text`, `id`, `role` ve `index` ile adlandırır; `select` de seçicinin adlandırdığı bütün öğeleri verir. Her öğenin ayrıca şu alanları vardır: `parent`, kendisi de listede olan en yakın atasının `elements` içindeki yeri; `pkg`, penceresinin uygulaması; Android'in işaretlediği yerde `notImportant` ve `screenReaderFocusable`; ve `order`, ağacın bir ekran okuyucuya verdiği sıradaki, 0 ile başlayan yeri: önce öğenin kendisi, sonra içindekiler. Bir ekran okuyucu yine de başka bir yol izleyebilir; VoiceOver ekrandaki konuma göre gider. Bir öğe bu alanları taşır, başkasını taşımaz.

Araçların uyguladığı üç kural burada birer fonksiyondur; böylece bir program onları yeniden yazmaz:

- **Denetimin kendi dokunma noktası.** `aim`, bir seçicinin ya da bir `ref` değerinin bir okumada adlandırdığı tek öğeyi ve ona yapılacak dokunuşun gideceği `point` değerini verir. Bu nokta öğenin ortasıdır; ancak bir anahtar satırına kendi anahtarından dokunulur (`why` değeri `own` olur), ortasında başka sözler taşıyan daha küçük bir denetim bulunan bir denetime ise (küçük bir oynatıcının Duraklat düğmesi gibi) o küçük denetimin dışında kalan bir noktadan dokunulur (`clear`; o denetim `other` olarak verilir). `covered`, öğenin hiçbir noktasının açıkta kalmadığını ya da ortasını tutan `other`'ın onun üstünde çizildiğini söyler: ağacın sırasında (`order`) ondan sonra gelen ve onun içinde olmayan bir denetim ya da alan, altına kaydırılmış bir satırın üstündeki bir sekme çubuğu gibi. Dokunuş yine ortaya gider ve onu `other` alabilir. Eşleşme yoksa `NOT_FOUND`, birbirinden ayrı duran birden çok eşleşme varsa `AMBIGUOUS`, ref okumada yoksa `STALE` fırlatılır. Cihazın kendi `aim` çağrısı aynı hedefi alır, ekranı kendisi okur ve henüz orada olmayan bir öğeyi, bir aracın yaptığı gibi bekler: `waitMs` başka bir şey söylemedikçe 1500 ms. İkisi de araçların uyduğu, tek yerde duran kurala uyar; böylece o kurala yapılan bir düzeltme üçüne birden ulaşır.
- **Öndeki ekranda bir seçici.** `aim` ayrıca `on` değerini, yani nişan aldığı okumanın `hash` değerini verir; bir dokunuş bunu `before` olarak alır. Bir iletişim kutusu kendiliğinden açıldıktan sonra ekranı yeniden okuyun ve o okumada nişan alın: dokunuş iletişim kutusuna gider. `before` değeri, önünde artık o zamanki şey bulunmayan bir okuma olan dokunuş, o okuma son 8 okuma arasındaysa, hiçbir şey gönderilmeden `STALE` ile reddedilir: daha eski bir okuma karşılaştırılmaz. Android bunu cihazda, dokunuşu gönderirken, iki okumanın uygulama pencerelerine bakarak karşılaştırır. iOS bu Mac'te, dokunuştan hemen önce yapılan bir okumayla, bu cihaz nesnesinin verdiği okumalar için karşılaştırır: öne geçen başka bir uygulama, gelen ya da giden bir sistem uyarısı, uygulamanın açılan ya da kapanan bir uyarısı ya da sayfası. iOS'te o okuma ile dokunuş arasında öne gelen şey yakalanmaz, uygulamanın çizdiği ama uyarı ya da sayfa olmayan bir örtü de öyle görülmez; bunlardan öne geçen başka bir uygulama bir simulator'da denendi, ötekiler yalnız testlerle; hiçbiri henüz bir iPhone'da denenmedi. Karşılaştırılan dokunuşlar `tap`, `longPress` ve `swipe` çağrılarıdır: `key` ile `typeText` önde ne varsa ona gider ve hiçbir zaman böyle reddedilmez. `launch` ve `openLink` çağrılarında `before`, çağrının başladığı ekranı adlandırır; o ekran ne kadar değişmeden kalırsa kalsın durulma sayılmaz. O verilmezse, bir bağlantının uygulaması gibi geç gelen bir ekran yerine çağrının başladığı ekran yanıtlanır.
- **Sözleri değişmiş bir öğe.** `nameOf` bir öğeyi ref'i ve sözleriyle adlandırır (`@a1 "Close"`); öğenin daha önceki bir okumada gösterildiği sözler de verilirse ve bunlar farklıysa ikisini birden söyler: `@a1 "Close" (shown as "Play")`. Üçüncü argümanı; sözlerinin içinden geçtiği bir fonksiyon olan `clean` (bir programın sırlarını gizleyen fonksiyon gibi) ile parantez içindeki kısmı başka bir dil için yazan `shownAs` alır.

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

`screenshot` resmin `data` alanını `format`, `width` ve `height` ile birlikte verir; `path` verilirse dosyayı oraya yazar ve `path` verir; bu yol programın yazabildiği klasörlerin içinde olmalıdır, başka yerdeki bir yol cihazdan hiçbir şey istenmeden reddedilir. `logs` uygulamanın satırlarını veri olarak, en eskisi başta verir; her satırın `text` alanı, platform söylüyorsa `at` ile `level` alanları vardır. `app`, `since`, `level` ve `maxLines` alır; sonuncusu verilmezse 200, en çok 1000 olur; `note` alanı da, bir iPhone'da olduğu gibi, platformun veremediğini söyler. `crashes`, platformun uygulama için tuttuğu crash raporlarını en yenisi başta verir; her birinin `at` ve `reason` alanları, varsa `detail` ve `file` alanları vardır. `app`, `since` ve `limit` alır; sonuncusu verilmezse 5, en çok 20 olur; `reason` ve `detail` içindeki gizli değerleri gizler. `openLink` bir bağlantıyı, verilmişse `app` içinde, bir aracın bağlantısının geçtiği denetimlerden geçirerek açar: dosyalara ya da koda ulaşan bir şema reddedilir, arama başlatan bir bağlantı da `policy.urls` onu adlandırmadıkça reddedilir. Kimseye bir şey sormaz; bir araç ise tanımadığı bir şemayı bir kişiye sorar. `windows` cihazın pencerelerini, her birini `type`, `pkg`, `rect`, `layer`, `active` ve `focused` ile listeler; ekran klavyesi açıkken nerede olduğunu da `keyboard` olarak verir. `setOrientation`; `portrait`, `landscape_left`, `upside_down` ya da `landscape_right` alır. `audit` ekranın erişilebilirlik sorunlarını `issues` olarak, denetimlerin üzerinde çalıştığı okumayı `elements` olarak, bir ekran okuyucunun onları geçtiği sırayla ref'lerini de `order` olarak verir; Android'de bu sıra, bir başkasından önce ya da sonra okunmak istediğini söyleyen öğelere de uyar; `screen` ile yapılan bir okumada bu bilgi yoktur. `clearData` bir uygulamanın verisini bir emulator'da ya da simulator'da temizler; bir telefonda `UNSUPPORTED` ile reddedilir. `setClipboard` cihazın panosuna bir metin koyar ve gizli bir değer içereni, bir aracın yaptığı gibi, `POLICY_DENIED` ile reddeder; `clipboard` oradaki metni gizli değerleri gizlenmiş olarak verir, pano boşsa hiçbir şey vermez. `agentRunning`, bu nesnenin cihazın ajanına bağlantısının, son çağrının bıraktığı haliyle açık olup olmadığını söyler ve cihaza hiçbir şey sormaz: ajanı gerektiren bir çağrıdan önce, bir simulator'ın yardımcılarıyla okuduğu gibi, ve `stopAgent`'tan sonra `false` olur. `stopAgent` cihazın ajanını, yani iOS runner'ını ya da Android ajanını sonlandırır ve cihazı bırakır; böylece başka bir sürücü onu alabilir. Bu Mac'te canlı bir başka süreç o ajanı kullanıyorsa, `force: true` verilmedikçe `AGENT_CONFLICT` ile reddedilir. `close` cihazı bırakır ve ajanı, onu bir sonraki açan için çalışır halde bırakır.

Araçların bunların üstüne eklediği şeyler `connect` tarafında kalır: sistemin güç denetimlerine yapılacak bir dokunuştan ya da veri kaybettiren bir çağrıdan önce sorulan soru, sözü olmayan bir ekranın resminden okunan sözler ve bir oturumun sonunda yapılan geri alma. Burada açılan bir cihaz kendisine verilen her dokunuşu yapar; `setOrientation` ile yapılan bir döndürme ve bir emulator'da ya da simulator'da `clearData` da bunlardandır; `close` hiçbir şeyi geri almaz.

### Bir sürüm neyi değiştirebilir

`appdyno/device`, onu ilk içeren sürümden başlayarak anlamsal sürümlemeye uyar. Yüzeyi; dışa aktardığı fonksiyonlar, cihazın üyeleri ve dışa aktardığı tiplerin alanlarıdır.

Bir minor ya da yama sürümü bir fonksiyon, bir üye, isteğe bağlı bir seçenek ya da isteğe bağlı bir alan ekleyebilir; `role`, `flags`, `why`, bir pencerenin ya da bir sorunun `type` alanına ve bir reddin `code` alanına yeni bir değer ekleyebilir; yanlış yere giden bir dokunuşu düzelttiği durumda `aim` fonksiyonunun verdiği noktayı ya da bir seçicinin adlandırdığı öğeyi değiştirebilir ve bunu değişiklik günlüğünde söyler. Bir fonksiyonu, bir üyeyi ya da bir alanı kaldıramaz ya da yeniden adlandıramaz, birinin tipini değiştiremez, isteğe bağlı olanı zorunlu yapamaz, bir `ref` değerinin, bir `hash` değerinin ve bir noktanın biriminin ne anlama geldiğini değiştiremez: bunlar bir major sürümü bekler.

Ana girişin tipleri de aynı biçimde tutulur; bir aracın cevabı ise bir cevap olarak. Bir aracın `args` alanı bir programın verdiğidir: bir minor sürüm bir seçeneği yalnızca isteğe bağlı olarak ekleyebilir, bir tipi genişletebilir, asla daraltamaz. Bir aracın `data` alanı bir programın okuduğudur: hiçbir alanı gitmez ya da tipini değiştirmez; yeni bir alan her cevabın taşıdığı bir alan olabilir, çünkü onu hiç istemeyen bir program bundan etkilenmez.

Her build iki girişi de 1.3.0'ın yayımladığı, npm'deki halleriyle `packages/appdyno/published/1.3.0` içinde tutulan tiplere bağlı tutar: kendi build ettikleriyle karşılaştırarak onları tip denetiminden geçirir ve 1.3.0 için yazılmış bir programın eskisi gibi kullanamayacağı bir export, alan, üye, seçenek ya da bir aracın cevabındaki bir alan için başarısız olur.

Girişin dışa aktarmadığı her şey herhangi bir sürümde değişebilir: sürücüler, bir cihazın gönderdiği ağaç, araç katmanı ve `dist` altındaki diğer dosyalar.
