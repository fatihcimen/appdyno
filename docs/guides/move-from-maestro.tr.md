# Maestro'dan geçmek: YAML testlerinizi flow olarak içe aktarın

[English](move-from-maestro.md)

Bir klasör dolusu Maestro testini içe aktarın, hangi komutların burada adımı olmadığını görün, gerisini appdyno ile çalıştırın.

İçe aktarma cihaz istemez ve YAML'ınıza dokunmaz.

## Bir klasörü içe aktarın

1. Önce bakın. Bu komut yapacağı flow'ları yazdırır, hiçbir dosya yazmaz:

   ```sh
   appdyno run-flow import .maestro
   ```

2. Flow'ları kendi klasörlerine yazın. Her flow YAML'ının yanında dursun isterseniz yine `.maestro` adını verin:

   ```sh
   appdyno run-flow import .maestro --to flows
   ```

3. Bir cihazda çalıştırın:

   ```sh
   appdyno test flows
   ```

Yerinde zaten bir flow varsa içe aktarma hiçbir şey yazmadan durur. `--overwrite` onu, o günden beri içinde değiştirdiklerinizle birlikte, yenisiyle değiştirir.

Tek bir dosya da olur, çalıştırdığı dosyalarla birlikte: `appdyno run-flow import .maestro/login.yaml`. Ajanınız aynısını `run_flow` ile `import` kullanarak, bir program da [`importMaestro`](../reference/library.tr.md#maestro-testleri) ile yapar.

Mac uygulamasında, bir cihaz seçiliyken, Dosya › Aç… bir Maestro dosyasını da alır. Flow'u dosyanın yanına yazar ve adımlarını Flow Kaydı'nda gösterir. Yeniden açtığınızda, flow'u sizin değiştirdiğiniz haliyle gösterir.

## Ne dediğini okuyun

```text
2 flows, 14 steps, written to …/flows
  login.flow: 11 steps
  parts/_sign-out.flow: 3 steps

commands: 11 the same, 1 nearly, 1 with no step

no step: an `unrecorded` line stands there, and a run fails at it until it is replaced or deleted
  tapOn: a flow has no point in percents. Instead: the id or text of what is there; or x= y= !coordinates, for one screen size
    login.yaml:19
```

| bir komut         | flow'da                                                                   | yapacağınız                      |
| ----------------- | ------------------------------------------------------------------------- | -------------------------------- |
| aynıysa           | adımları                                                                  | hiçbir şey                       |
| neredeyse aynıysa | nasıl ayrıldığını söyleyen bir yorumun altında adımları                   | yorumu okuyun                    |
| adımı yoksa       | yerine ne konacağını söyleyen bir yorumun altında bir `unrecorded` satırı | adımı kendiniz yazın ya da silin |

Bir çalıştırma `unrecorded` satırında başarısız olur. Böylece hiçbir test bir parçası eksikken geçmez, o satırdan önceki adımlar da bugünden çalıştırılabilir.

Okunamayan bir dosyanın adı söylenir, ötekiler yazılır ve komut 1 ile çıkar.

## Her komut neye dönüşür

| Maestro                                                             | flow                                                                                     |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `launchApp`                                                         | `stop`, sonra `launch`; `clearState: true` ile `clear` ve `launch`                       |
| `stopApp: false` ile `launchApp`                                    | `launch`                                                                                 |
| `arguments` ile `launchApp`                                         | her platformun aldığı biçimde `only ios launch arg=` ve `only android launch arg=`       |
| `stopApp`, `killApp`, `clearState`, `clearKeychain`                 | `stop`, `stop background`, `clear`, `setting keychain reset`                             |
| `tapOn`, `doubleTapOn`, `longPressOn`                               | `tap`, `double_tap`, `long_press`                                                        |
| bir hedefte `index: 2`                                              | `index=2 !ambiguous`                                                                     |
| bir hedefte `enabled`, `checked`, `selected`, `focused`             | adımdan önce `check=` taşıyan bir `assert`                                               |
| `assertVisible`, `assertNotVisible`                                 | `assert`, `check=absent` ile `assert`                                                    |
| `extendedWaitUntil`                                                 | `wait_for`, `notVisible` için `gone` ile; en çok 10 dakika                               |
| `inputText`, `eraseText`                                            | `type`, `press_key delete count=50`                                                      |
| `pressKey`, `back`, `hideKeyboard`                                  | `press_key`, `press_key back`, `hide_keyboard`                                           |
| `scroll`, `direction` ile `swipe`                                   | `swipe up`, o yönde `swipe`                                                              |
| `scrollUntilVisible`                                                | parmağın gittiği yöne göre `scroll_to`: oradaki `UP` burada `direction=down` olur        |
| `openLink`, `takeScreenshot`, `assertScreenshot`                    | `open_link`, `screenshot`, `visual`                                                      |
| `setLocation`                                                       | `set_location`                                                                           |
| `setOrientation`, `setAirplaneMode`, `setDarkMode`, `addMedia`      | `setting`                                                                                |
| `copyTextFrom`, ardından `maestro.copiedText` için bir `assertTrue` | `check=text equals=` ile `assert`                                                        |
| bir dosyayla `runFlow`                                              | o dosyanın flow'u için `run`; `env` ile ya da başka bir uygulama içinse adımları o yerde |
| `when: platform` ile `runFlow`                                      | `only ios`, `only android`                                                               |
| `times` ile `repeat`                                                | adımları, o kadar kez alt alta, en çok 200 satır                                         |
| `retry`                                                             | adımları bir kez: `appdyno test --retries 1` başarısız bir dosyayı yeniden çalıştırır    |
| `waitForAnimationToEnd`                                             | bir yorum: her adım ekranın durulmasını bekler                                           |
| `startRecording`, `stopRecording`                                   | bir yorum: `appdyno test --video always` her dosyanın videosunu saklar                   |

Yalnızca uçları kalıp olan bir metin, örneğin `"Total.*"`, `text="Total"` olur: bir flow'un metni etiketin bir parçasıyla da eşleşir. `"Are you sure?"` gibi düz sözlerdeki soru işareti ve parantezler olduğu gibi kalır. Bir metnin gittiğini söyleyen denetimde `"Error$"` ve `"(Error)"`, `Error` olur; `"colou?r"` için adım yoktur: işaretlerin kendisini arayan bir denetim, metin görünürken geçerdi. `optional: true` taşıyan bir adımın burada geçmesi gerekir; bir yorum bunu söyler.

## Neyin adımı yok

| Maestro                                                              | yerine yazın                                                                                |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `when: visible` ya da `notVisible` ile `runFlow`                     | her seferinde aynı ekranlar gelsin diye `fresh clear`, sistemin sorusu için `alert allow`   |
| `while` ile `repeat`                                                 | gerektiği kadar yinelenmiş adımlar ya da `scroll_to`                                        |
| `point: "50%,50%"`, noktadan noktaya `swipe`                         | öğenin `id=` ya da `text=` değeri; `swipe up id=list`                                       |
| `below`, `childOf` ve bir öğeyi başka bir öğeyle adlandıran ötekiler | öğenin kendi `id=` ya da `text=` değeri, birkaç öğede varsa `index=` ile                    |
| bir kalıp, `"Buy\|Get"` ya da `row_.*`                               | ekrandaki sözler; platformlarda ayrılıyorlarsa iki satır, `only ios` ve `only android`      |
| `runScript`, `evalScript`, `assertTrue` ve öteki JavaScript          | veri için [`prepare`](../reference/flow-files.tr.md#veri-hazırlamak), denetim için `assert` |
| `inputRandomEmail` ve benzerleri                                     | `param EMAIL` ve `type "${EMAIL}"`, `--param EMAIL=…` ile                                   |
| izin vermeyen `permissions`                                          | uygulamanın sorduğu yerde `alert deny`                                                      |
| `travel`                                                             | `setting location route.gpx`                                                                |
| `assertWithAI` ve benzerleri                                         | görülecek sözlerle `assert`, erişilebilirlik için `audit`                                   |

Bir koşulun altındaki adımları içe aktarma yorum olarak bırakır, `#   tap text="Allow"`. Testinizin gereksindiklerini geri alın.

Bir flow'da koşul ve betik [bilerek](../reference/flow-files.tr.md#i̇ki-platform-için-tek-dosya) yoktur: her seferinde başka bir yoldan giden bir test, hiçbir şeyi sınamadan geçebilir.

## Her flow'da ne ayrılır

İçe aktarma bunları bir kez söyler, çünkü her dosya için geçerlidir:

- **Metin.** `text=` etiketi tam o sözler olan öğeyi, öylesi yoksa etiketinde o sözler geçeni alır. Maestro yalnızca etiketin tamamına bakar.
- **Birkaç eşleşme.** Birkaç öğeye uyan bir hedef reddedilir. Maestro ilkini alır. Hedefi daha açık adlandırın ya da `index=` ekleyin.
- **Bekleme.** Bir adım öğesini 10 saniye bekler, Maestro 17 saniye. Yavaş bir ekran `timeoutMs=` taşıyan bir `wait_for` ister.
- **İzinler.** Bir açılış izin vermez, Maestro hepsini verir. Her soruyu `alert allow` yanıtlar.

## Dosyalar, adlar ve ayarlar

- **Dosyalar.** Flow'lar klasörlerini korur. Yalnızca başka dosyaların çalıştırdığı bir dosyanın adı `_` ile başlar, böylece `appdyno test` onu tek başına çalıştırmaz. Hangi dosyaların test olduğuna, Maestro'da olduğu gibi, `config.yaml` karar verir.
- **Sabitler.** `env` içindeki bir değer adımlara yazılır. Değeri olmayan `${NAME}` bir `param` olur; `--param NAME=…` ile verilir.
- **Varsayılanlar.** `${STORE || "test"}`, `test` olarak yazılır. Onu çalıştırırken vermek için `param STORE` bildirin ve yerine `${STORE}` yazın.
- **Gizli değerler.** `PASSWORD` ya da `API_TOKEN` gibi bir ad `secret` olur, değeri flow'a yazılmaz. İçe aktarma YAML'ınızda nerede durduğunu söyler: onu bir [env dosyasına](../reference/flow-files.tr.md#değerler-ve-gizli-değerler) koyun.
- **Önce ve sonra.** `onFlowStart` ilk adımlar, `onFlowComplete` bir [teardown](../reference/flow-files.tr.md#setup-ve-teardown) olur.
- **Etiketler.** `tags`, `tag` olur; iki sözcüklü bir etiket `-` ile birleşir. `config.yaml` içindeki etiketler komutundur: `appdyno test --tag smoke`.

## YAML'a dönmek

`appdyno run-flow export flows/login.flow --to login.yaml` bir flow'u Maestro YAML olarak yazar. Yeniden içe aktarıldığında aynı flow'dur: [Dışa aktarma](../reference/flow-files.tr.md#dışa-aktarma).
