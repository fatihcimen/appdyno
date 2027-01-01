# Flow'lar: ajanın yaptığını test olarak yeniden oynatmak

[English](flows.md)

Ajanınızın uygulamada yaptığını kayda alın ve test olarak yeniden çalıştırın: model olmadan, bu cihazda ya da başka birinde, CI'da da.

## Bir tane kayda alın

Ajanınızdan kendi sözlerinizle isteyin:

> Bir flow kayda al: com.example.app uygulamasını aç, ada olarak giriş yap, sepetin boş olduğunu denetle. `flows/login.flow` olarak sakla.

Ajan `run_flow` aracını `record` ile çağırır, işi yapar, istediğiniz şeyi denetler ve dosyanın adıyla `stop` çağırır. Komut satırında aynısı şöyledir:

```sh
appdyno run-flow record
appdyno tap-screen --selector '{"text":"Form"}'
appdyno run-flow stop flows/login.flow
```

`stop` flow'u yazdırır ve bakmanız gereken her adımı adlandırır.

Flow'u uygulamanın penceresinde kendiniz tıklayarak da [kaydedebilirsiniz](record-a-flow.tr.md). Maestro YAML olarak duran testlerinizi [içe aktarabilirsiniz](move-from-maestro.tr.md).

İki alışkanlık bir kaydı uzun ömürlü yapar:

- Uygulamanın ilk ekranından başlayın.
- Sonunda bir denetim isteyin. `assert` olmayan bir flow, hiçbir şey çökmediğinde geçer.

## Ne yazdığını okuyun

Bir flow, her satırında bir adım olan bir metin dosyasıdır:

```text
app dev.appdyno.fixture
param NAME
secret PASSWORD_INPUT

stop
launch
tap role=button text="Form"
type "${NAME}" id=name_input replace
type "${PASSWORD_INPUT}" id=password_input
tap id=submit
assert id=result check=text equals="Sent: ${NAME}"
```

Öğeleri id'leriyle ya da rolleri ve metinleriyle adlandırır. Bir parola dosyaya hiç ulaşmaz: kayıt onun yerine bir ad yazar, değeri çalıştırma verir.

`!ambiguous`, `!coordinates`, `!running` ya da `!review` ile biten bir adıma bakmak gerekir. Alışılmış çözüm uygulamaya bir id vermektir: `accessibilityIdentifier`, bir resource id ya da bir `testID`. Her adım ve işaret [Flow dosyaları](../reference/flow-files.tr.md) sayfasında.

## Yeniden çalıştırın

```sh
appdyno test flows/login.flow --device emulator-5554 --param NAME=Ada --env-file .env.test
```

`.env.test` bir `PASSWORD_INPUT=…` satırı tutar ve deponuzun dışında kalır. Bir klasör içindeki her flow'u, `--tag smoke` o etiketi taşıyanları çalıştırır.

Bir adım öğesini ve ekranın durulmasını bekler, bu yüzden bir flow'a bekleme satırı gerekmez. Bir adım başarısız olunca çalıştırma orada durur; hangi satır olduğunu, ekranda ne bulunduğunu ve en yakın neyin geldiğini söyler.

Üzerinde çalışırken birini ortasından çalıştırmak için:

```sh
appdyno run-flow run flows/login.flow --param NAME=Ada --env-file .env.test --from 3
```

## Her seferinde aynı olsun

| istediğiniz                                   | yazın                                                                         |
| --------------------------------------------- | ----------------------------------------------------------------------------- |
| her seferinde aynı başlangıç                  | ilk satırlara `fresh stop`, uygulamanın verisini de silmek için `fresh clear` |
| bir klasörün her flow'undan önce giriş yapmak | o klasöre `_setup.flow`                                                       |
| bir hatadan sonra da temizlemek               | `_teardown.flow`                                                              |
| sunucunuzda oluşturulan bir kullanıcı         | `prepare seed-user gives=USER_EMAIL`                                          |
| iOS ve Android için tek flow                  | farklı olan adımdan önce `only ios` ya da `only android`                      |
| hiç değişmeyen bir yanıt                      | `launch`'tan önce `mock api.example.com/v1/items* body=@items.json`           |

Ayrıntılar [Flow dosyaları](../reference/flow-files.tr.md#setup-ve-teardown) ve [Bir flow'un ağı](../reference/flow-network.tr.md) sayfalarında.

## Ekrandan fazlasını denetleyin

| satır                                      | ne zaman başarısız olur                                           |
| ------------------------------------------ | ----------------------------------------------------------------- |
| `visual home`                              | ekran saklanan resminden farklı göründüğünde                      |
| `audit`                                    | ekranda erişilebilirlik bulguları olduğunda                       |
| `network strict`                           | ekranın arkasında bir istek bozulduğunda                          |
| `request "/v1/orders" method=POST count=1` | uygulama o isteği hiç göndermediğinde ya da iki kez gönderdiğinde |

Bir adım yavaşladığında başarısız olmak için flow'u `--measure` ile çalıştırın: [Performansı ölçmek](performance.tr.md).

## Bir çalıştırmanın raporu

`appdyno test` bir klasör bırakır; `--artifacts` başka birini adlandırmadıkça `appdyno-artifacts`. İçindeki `index.html` sayfasını açın: karar, resmiyle her başarısız adım ve o dosyayı tek başına çalıştıran komut oradadır. `verdict.txt` dosyasının ilk satırı aynısını tek cümlede söyler:

```text
FAIL: 38 passed, 1 flaky, 1 failed on 2 devices in 6m12s
```

`junit.xml` ve `pr.md` CI'ınız içindir. [Bir çalıştırma ne bırakır](../reference/flow-runs.tr.md#bir-çalıştırma-ne-bırakır) her dosyayı listeler.

Klasörü birine göndermeden önce içinde ne olduğuna bakın. Parolalar resimlerinde boyanır, videolarında boyanmaz:

```sh
appdyno test share appdyno-artifacts
appdyno test share appdyno-artifacts --zip run.zip --without video
```

## Sırada ne var

- [GitHub Actions'ta mobil regresyon testleri](flows-ci.tr.md)
- [appdyno test komutu](../reference/flow-runs.tr.md): yeniden denemeler, parçalar, lane'ler ve cihaz havuzu
- [Uygulamanın ağını bilerek bozmak](network-faults.tr.md)
