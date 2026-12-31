# TypeScript kütüphanesi: bir cihazı ve flow'ları koddan kullanmak

[English](library.md)

Her aracı çağırın, flow'ları yeniden oynatın ve cihaz testlerini TypeScript ile yazın.

```sh
npm install --save-dev appdyno
```

Tipler kendi başına yeter: zod dahil başka hiçbir şey kurmanız gerekmez.

| yapmak istediğiniz                                                                        | kullanacağınız                               |
| ----------------------------------------------------------------------------------------- | -------------------------------------------- |
| ajanın çağırdığı araçları çağırmak, bir flow'u oynatmak                                   | [`connect`](#connect)                        |
| bir klasör dolusu flow'u `appdyno test` gibi çalıştırmak                                  | [`runTests`](#test-çalıştırmaları)           |
| bir klasör dolusu Maestro testinden flow yapmak                                           | [`importMaestro`](#maestro-testleri)         |
| pool'da hangi cihazın boş olduğunu görmek                                                 | [`poolStatus`](#poolun-durumu)               |
| hafif bir simulator'da ya da emulator'da nelerin kapalı olduğunu okumak ya da değiştirmek | [`deviceFeatures`](#bir-cihazın-özellikleri) |
| ekranı kendiniz okuyup dokunmak, arada bir araç olmadan                                   | [`appdyno/device`](library-device.tr.md)     |

## İlk program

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

`tool` bir aracın adını ve bir ajandan aldığı argümanları alır. Argümanlar da yanıt da aracın kendi şemasından tiplenir. Hepsi [Araçlar](tools.tr.md) sayfasında.

Bir yanıtta ajanın okuyacağı sözler olan `text`, `images` ve aynı bilgiyi alanlar halinde veren `data` bulunur.

## connect

İlk çağrıya kadar hiçbir şey açılmaz.

| seçenek        | ne yapar                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `device`       | bir seri numarası ya da pool adı. Verilmezse bağlı tek cihaz                                                                                     |
| `devices`      | her biri kısa bir adla [birkaç cihaz](#birkaç-cihaz)                                                                                             |
| `app`          | bir çağrı uygulama belirtmediğinde araçların kullandığı uygulama                                                                                 |
| `waitMs`       | başka bir sürecin tuttuğu cihazın ne kadar bekleneceği                                                                                           |
| `share`        | `true`, cihazı onu tutan sürecin yanında kullanır ve kimseye karşı tutmaz                                                                        |
| `secrets`      | hiçbir yanıtın geri göstermediği metinler                                                                                                        |
| `allowDevices` | kullanabileceği cihazlar, bir düzenli ifade                                                                                                      |
| `allowUrls`    | `open_link`'in açtığı bağlantılar, bir düzenli ifade                                                                                             |
| `allowWrite`   | bir aracın dosya yazabileceği başka klasörler                                                                                                    |
| `allowBuild`   | yalnızca `APPDYNO_ASK=1` varken gerekir: `true`, bir projenin derlenmesine ve bir simulator'ın uygulamasında çalıştırılacak ifadelere izin verir |
| `policy`       | [sınırlar tek bir nesnede](#policy-nesnesi)                                                                                                      |
| `signing`      | [bir iPhone'un runner'ını neyin imzaladığı](#iphone-runnerını-imzalamak)                                                                         |

### Hangi cihaz

`pool:ios`, `pool:android` ve `pool`, [pool'dan](flow-runs.tr.md#pool) boş bir cihaz kiralar. Hepsi tutuluyorsa çağrı 5 dakika ya da `waitMs` kadar bekler, sonra `DEVICE_CLAIMED` ile reddedilir.

Seri numarasıyla adlandırılan bir cihaz, `waitMs` vermezseniz beklenmez. `APPDYNO_SHARE=1`, `share` vermeyen bir program için `share: true`'nun yaptığını yapar.

`browserstack:Google Pixel 9-16.0` [buluttaki bir telefonu](../guides/cloud-phones.tr.md) adlandırır. `manage_app` `install` çağrısından `close` çağrısına kadar ücretlenir ve bir program onun için seçenek vermez.

### Neler yapabilir

| ne                                                       | seçenek verilmezse                                                 | yoksa ret             |
| -------------------------------------------------------- | ------------------------------------------------------------------ | --------------------- |
| bir bağlantı açmak                                       | telefonda arama yapan dışında her deep link                        | `POLICY_DENIED`       |
| dosya yazmak                                             | programın çalıştığı klasöre ve appdyno'nun durum klasörüne         | `POLICY_DENIED`       |
| `manage_app build_and_run`, bir flow'un `prepare` komutu | evet, yukarıdaki klasörlerdeki bir proje için                      | `POLICY_DENIED`       |
| `debug_app evaluate` ve `when` ile `break`               | evet. Bir simulator'ın uygulamasında kod bu Mac'te çalışır         | hiçbiri               |
| veri kaybettirmek                                        | evet, telefonda da                                                 | hiçbiri               |
| sistemin güç denetimlerine dokunmak, arama yapmak        | simulator'da ve emulator'da. Telefonda hiçbir seçenek izin vermez  | `POLICY_DENIED`       |
| Android emulator'ı ya da system image'ı indirmek         | hayır. Google'ın koşullarını bir kişi Mac uygulamasında kabul eder | `PERMISSION_REQUIRED` |

Yanıt neyin geri alınamayacağını söyler. Veri kaybettirmemesi, derlememesi ya da ifade çalıştırmaması gereken bir program, ortamında `APPDYNO_ASK=1` ile çalışır. Soracağı bir kişi olmadığı için her biri o zaman `PERMISSION_REQUIRED` ile reddedilir; yalnızca `allowBuild` ve `allowUrls`'in izin verdikleri yapılır: [`--ask`'ın sordukları](approvals.tr.md#önce-size-sorulsun).

Programın çalıştığı klasör diskin kökü ya da ev klasörünüzse sayılmaz. `APPDYNO_ALLOW_WRITE`, `PATH` gibi, başka klasörler sayar.

`APPDYNO_SECRETS` ve `APPDYNO_SECRETS_FILE`'ın gösterdiği dosya `secrets`'a eklenir. Bunlar metinde gizlenir, bir ekran görüntüsünde ya da videoda değil.

### policy nesnesi

`policy` aynı sınırları tek bir nesnede tutar; [`openDevice`](library-device.tr.md#opendevice) da onu alır:

| alan       | `connect` içinde ne yapar                                                       |
| ---------- | ------------------------------------------------------------------------------- |
| `secrets`  | `secrets`'a eklenir                                                             |
| `write`    | `allowWrite`'a eklenir                                                          |
| `urls`     | `allowUrls`'ün yerine geçer                                                     |
| `apps`     | araçların başlatıp durdurabileceği uygulamaların tamamı                         |
| `passcode` | `false`, hiçbir cihaz parolasını kaydetmez ve kayıtlı bir parolayla cihaz açmaz |

### iPhone runner'ını imzalamak

`signing` yalnız bu cihaz içindir; böylece her biri ayrı profilli telefonlar, her süreç için ayrı bir ortam gerektirmez. İkisinden birini verin:

- `{ profile, keychain, keychainPassword }`: bir geliştirme provisioning profilinin yolu ve kimliği ayrı bir anahtar zincirindeyse o anahtar zinciri. `APPDYNO_IOS_PROFILE`, `APPDYNO_IOS_KEYCHAIN` ve `APPDYNO_IOS_KEYCHAIN_PASSWORD` yerine geçer.
- `{ team }`: `APPDYNO_IOS_TEAM` yerine, Xcode hesaplarındaki bir ekibin 10 karakterlik kimliği. Profili Xcode yapar ve bir günden az süresi kaldığında yeniden yapar.

Parola ne yazdırılır ne saklanır. Onu kaynak koddan değil, sırlarınızı tuttuğunuz yerden okuyun.

## Reddedilen bir çağrı

Bir `Refusal` fırlatır; bu, üç alanı daha olan bir `Error`'dır:

| alan         | ne söyler                                                                |
| ------------ | ------------------------------------------------------------------------ |
| `code`       | `ErrorCode` tipinden bir değer: [Ret kodları](answers.tr.md#ret-kodları) |
| `hint`       | ne yapılacağı                                                            |
| `dispatched` | dokunuşunun yola çıkıp çıkmadığı: `true`, `false` ya da `'unknown'`      |

`'unknown'`'dan sonra, yeniden denemeden önce ekranı okuyun.

## Bir çağrıyı durdurmak

Bir `AbortSignal` çağrıyı, cihazın kendi beklemesine kadar inerek durdurur: `device.tool(name, args, { signal })`. `replay`, `signal`'ı seçenekleri arasında alır. Çağrı `CANCELLED` koduyla reddedilir.

| `dispatched` | bir çağrı                                                     | bir `replay`                                 |
| ------------ | ------------------------------------------------------------- | -------------------------------------------- |
| `false`      | başlamadan ya da kendinden önceki eylemi beklerken durduruldu | ilk adımından önce durduruldu                |
| `true`       | hiçbir zaman                                                  | bir adım, setup'ınki de olabilir, tamamlandı |
| `'unknown'`  | eylemi cihaza doğru yola çıkmıştı                             | bir adım başlamıştı                          |

Tipler `CallOptions` ve `StopSignal`'dır. `AbortSignal`'ı tanımlayan bir kütüphane gerektirmezler.

## Bir flow'u oynatmak

`device.replay(file, options)` şunları alır:

| seçenek    | ne yapar                                                    |
| ---------- | ----------------------------------------------------------- |
| `params`   | flow'un parametrelerinin değerleri                          |
| `from`     | başlanacak adım                                             |
| `onStep`   | her adımdan önce ve sonra çağrılır                          |
| `evidence` | bir hatanın ekran görüntüsüyle ağacının yazılacağı klasör   |
| `devices`  | flow'u aynı anda [birkaç cihazda](#birkaç-cihaz) çalıştırır |
| `signal`   | [onu durdurur](#bir-çağrıyı-durdurmak)                      |

Yanıtı:

| alan                | ne tutar                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `passed`            | teardown dahil hepsinin geçip geçmediği                                                                             |
| `steps`             | yapılan her adım: `n`, `step`, `ms`, `settledMs` ve öbür platformunki için `skipped`                                |
| `failure`           | onu bitiren adım: `n`, `step`, `message`, `code`, `hint` ve `phase`                                                 |
| `setup`, `teardown` | flow'da [varsa](flow-files.tr.md#setup-ve-teardown) onların adımları. Başarısız olanları `teardown.failed` listeler |
| `teardownFailed`    | teardown başarısızsa `true`. Bütün adımlar geçtiyse o zaman `failure` yoktur                                        |
| `cleanup`           | flow'un eklediği mock kurallarının neden çıkarılamadığı. O zaman `passed` `false` olur                              |

İyi gidip gitmediğini anlamak için `failure`'a değil `passed`'a bakın. Bir adımın `step`'i dosyadaki satırıdır, hiçbir zaman bir değer değildir. Hata flow'un kendisinin değilse `phase`, `setup` ya da `teardown` olur.

## Birkaç cihaz

```ts
const device = connect({ devices: { ios: '<udid>', android: 'emulator-5554' } });
await device.tool('tap_screen', { selector: { text: 'Send' }, device: 'android' });
await device.other('android').replay('answer.flow');
const both = await device.replay('login.flow', { devices: ['ios', 'android'] });
```

Her biri bir seri numarası ya da pool adıdır ve ilk çağrıda tutulur. Cihaz belirtmeyen bir çağrı için varsayılan, ilkidir. Listede olmayan bağlı bir cihaz seri numarasıyla adlandırılabilir ve o andan sonra tutulur. Başka her ad, tutulanların adlarıyla birlikte `NOT_FOUND` ile reddedilir.

`devices` ile `replay`, flow'u hepsinde aynı anda çalıştırır. Yanıtında `devices` her birinin çalıştırmasını adıyla verir, hepsi geçtiyse `passed` doğrudur, `failure` ise ilk başarısız olanınkidir ve cihazının adıyla başlar.

## Ekranın her öğesi

`read_screen`, ajanın okuduğu katlanmış listeyle yanıt verir. Ağacın tamamı için `raw: true` ile sorun: o zaman `data.nodes` her öğeyi, her biri `type`, sözleri, `rect`, `flags` ve `parent`'ının sırasıyla bir `ScreenNode` olarak tutar.

Bir eylemden sonra `device.tool(name, args, { raw: true })` aynı listeyi yanıta `nodes` olarak, fazladan bir okuma yapmadan ekler. Yalnızca `read: 'none'` ile yapılan bir çağrıdan sonra bir okumaya mal olur.

Dokunulabilen bir öğenin `ref`'i vardır ve `tap_screen` onu alır. Şunlarda yoktur:

- klavye ve sistemin çubukları
- görünmez diye işaretlenen, boyutu olmayan ya da yarısından azı ekranda olan öğeler
- iOS'ta durum çubuğunun ya da üstteki bir gezinme çubuğunun altında kalanlar
- bir listenin henüz yerleştirmediği, tek bir noktaya yığılmış satırlar

## Kapatmak

`close`, araçların cihazda değiştirdiklerini geri koyar ve cihazı bırakır. `{ cleanup }` ile yanıt verir: geri koyamadığı her şey için bir satır; aynı satırlar stderr'e de yazılır. Bunlar için reddetmez, bu yüzden bir `finally` içinde güvenle kullanılır.

## Test çalıştırmaları

`runTests` flow dosyalarını cihazlarda çalıştırır ve `appdyno test`'in bıraktığı klasörü bırakır: [Bir çalıştırmanın raporu](flow-runs.tr.md#bir-çalıştırma-ne-bırakır).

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

Bir `RunRecord` ile yanıt verir: `verdict` ve `why`; her vaka için de `outcome`, her hatanın adımı ve dosyalarıyla `attempts` ve o dosyayı tek başına çalıştıran komut olan `rerun`. Başarısız bir çalıştırma, `verdict`'i `FAIL` olan bir kayıttır. Yalnızca başlayamadığında, örneğin içinde flow olmayan bir klasör için hata fırlatır.

`files`'ı, `device` dışında `connect`'in seçeneklerini ve `appdyno test`'in [seçenekleri](cli.tr.md#appdyno-test-seçenekleri) olan şunları alır: `devices`, `artifacts`, `tags`, `excludeTags`, `params`, `envFile`, `retries`, `failOnFlaky`, `shard` ve `timings`. `log`, komutun yazacağı her satırı alır.

Komut gibi, bir flow'un `prepare` komutlarını ve projenin `cleanup` komutunu çalıştırır, `fresh clear` ya da bir `clear` adımı için uygulamanın verisini siler ve hiçbir şey sormaz.

[Vitest örneği](../examples/vitest/README.tr.md) onu, cihazı bir fixture'da açan testlerin yanında çalıştırır.

### Maestro testleri

`importMaestro`, `appdyno run-flow import` komutunun yaptığını cihazsız yapar: [Maestro'dan geçmek](../guides/move-from-maestro.tr.md).

```ts
import { importMaestro } from 'appdyno';

/** Writes a folder's Maestro tests as flows, and says each command that has no step. */
export function move(folder: string, to: string, log: (line: string) => void) {
  const { flows, notes } = importMaestro({ file: folder, to });
  for (const n of notes)
    if (n.kind === 'none') log(`${n.file}:${n.line} ${n.command}: ${n.instead ?? n.why}`);
  return flows.length;
}
```

`file`, yani bir `.yaml` dosyası ya da bir klasör, ve `to`, yani yazılacak klasör, alır. `to` verilmezse hiçbir şey yazmaz. `overwrite` orada olanı değiştirir, `secrets` hiçbir flow'un tutamayacağı metinlerdir.

Yanıtı `flows`, her birinin `text` alanıyla, ve `notes`, aynı olmayan her komut için bir satırdır. `counts` kaçının `same`, kaçının `differs`, kaçının `none` olduğunu söyler. `refused` okuyamadığı dosyaları tutar. Maestro flow'u olmayan yerde ve bir dosya yolun üstündeyse hata fırlatır.

### Pool'un durumu

`poolStatus`, `appdyno pool status --json` komutunun yazdığını yanıt olarak verir: [pool'un](flow-runs.tr.md#pool) her cihazı, çalışıp çalışmadığı ve kimin tuttuğu, sırada kimin beklediği, bir de bu Mac'in boş belleği, yükü ve çekirdekleri.

### Bir cihazın özellikleri

`deviceFeatures`, bir simulator'ın ya da emulator'ın [nelerden vazgeçebileceğini](virtual-devices.tr.md#özellikleri-tek-tek-açmak-ya-da-kapatmak) ve her özelliğin onda nasıl olduğunu söyler; `setDeviceFeatures` onları değiştirir. Cihazı kimliğiyle, seri numarasıyla ya da adıyla verin.

```ts
import { deviceFeatures, setDeviceFeatures } from 'appdyno';

const { features } = await deviceFeatures('iPhone 17 Pro');
const off = features.filter((f) => f.state === 'off').map((f) => f.id);
await setDeviceFeatures('iPhone 17 Pro', { on: ['widgets'], off: ['siri'] });
```

`{ keep: ['widgets'] }` bunlar dışında hepsini kapatır, `{ undo: true }` hepsini açar. `waits`, çalışan bir cihazda bir sonraki başlatmaya kadar öbür hâliyle kalan özelliği işaretler.

## Bir sürüm neyi değiştirebilir

İki giriş de, `appdyno` ve `appdyno/device`, anlamsal sürümlemeye uyar. Sayılan şeyler dışa aktardıkları fonksiyonlar, cihazın üyeleri ve tiplerin alanlarıdır.

| bir minor ya da patch sürümü şunu yapabilir                                       | şunu yalnızca bir major sürüm yapabilir                                       |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| bir fonksiyon, üye, isteğe bağlı seçenek ya da isteğe bağlı alan eklemek          | birini kaldırmak, yeniden adlandırmak ya da tipini değiştirmek                |
| bir aracın argümanının tipini genişletmek                                         | onu daraltmak ya da isteğe bağlı bir argümanı zorunlu yapmak                  |
| bir aracın `data`'sına alan eklemek                                               | ondan bir alan çıkarmak ya da alanın tipini değiştirmek                       |
| `role`, `flags`, `why`, `type` ya da bir reddin `code`'una yeni bir değer eklemek | bir `ref`'in, bir `hash`'in ya da bir noktanın biriminin anlamını değiştirmek |

Bir minor ya da patch sürümü, bir dokunuş yanlış yere gidiyorsa `aim`'in verdiği noktayı ya da bir seçicinin adlandırdığı öğeyi de değiştirebilir. Değişiklik günlüğü bunu söyler.

Bu yüzden her `code`'u ya da `role`'ü ayrı ele alan bir programda bir varsayılan bulunmalıdır.

Her build iki girişi de 1.3.1'in yayımladığı, `packages/appdyno/published/1.3.1` içinde tutulan tiplere karşı denetler ve 1.3.1 için yazılmış bir programın eskisi gibi kullanamayacağı her şeyde başarısız olur.

Girişlerin dışa aktarmadığı her şey herhangi bir sürümde değişebilir: sürücüler, bir cihazın gönderdiği ağaç, araç katmanı ve `dist` altındaki öbür dosyalar.
