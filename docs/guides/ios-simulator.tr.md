# Bir yapay zekâ ajanıyla iOS simulator'ını MCP üzerinden kullanmak

[English](ios-simulator.md)

Bir yapay zekâ ajanı bir iOS simulator'ındaki (simülatör) uygulamayı MCP üzerinden okusun, kullansın ve ölçsün. Bu sayfa onu sıfırdan kurar.

## Gerekenler

- Node 22 ya da daha yenisi kurulu bir Mac.
- Xcode ve iOS 17 ya da daha yenisini çalıştıran bir simulator. Hesap da imzalama da gerekmez.
- Bir MCP istemcisi: her biri [İstemci bağlamak](clients.tr.md) sayfasındadır.

## Kurmak

1. appdyno'yu MCP istemcinize ekleyin ve istemciyi yeniden başlatın:

   ```sh
   npx -y appdyno install
   ```

2. Xcode'un Simulator uygulamasından bir simulator açın ya da ajanınızdan açmasını isteyin: [Bir simulator ya da emulator başlatmak](../reference/virtual-devices.tr.md#bir-simulator-ya-da-emulator-başlatmak).
3. Ajanınıza sorun:

   > Uygulamamı aç, ödeme adımlarından geç ve neyin bozulduğunu söyle.

En uzun süren ilk işlemdir: appdyno simulator için yardımcısını, 1 MB'tan küçük, bir kez indirir. Bkz. [Yardımcı](#yardımcı).

## Kontrol etmek

```sh
appdyno doctor       # burada ne var, ne eksik, nasıl düzeltilir
appdyno devices      # neler bağlı
appdyno read-screen  # ekranda ne var
```

## Bir ajan simulator'da neler yapabilir

- **Görmek ve dokunmak.** `read_screen` ekranı öğeler halinde okur; `tap_screen`, `type_text` ve `swipe_screen` bir öğeyi metniyle, id'siyle ya da ref'iyle bulup işlem yapar. Her işlem, ekran durulduktan sonraki haliyle yanıt verir.
- **Native view'lar.** `read_screen` `views` görünüm ağacını, başında onu çizen framework'ün adıyla verir.
- **Push ve bağlantılar.** `send_push` bir alert'i `simctl` ile gönderir, bu da uygulamanın kendi koduna ulaşır; `open_link` bir deep link ya da universal link açar.
- **Cihaz koşulları.** `set_device` karanlık modu, yazı boyutunu, dili ve biyometriyi ayarlar; her biri oturum bitince eski haline döner.
- **Ağ.** `capture_network` uygulamanın isteklerini listeler; birini sahte yanıtlar, tutar ya da başarısız kılar.
- **Performans.** `measure_performance` açılış süresini, kareleri, belleği ve CPU'yu okur. Bir simulator'ın sayıları bu Mac'indir: bir çalıştırmayı bir sonrakiyle karşılaştırır, bir telefonun ne kadar hızlı olduğunu söylemez.
- **Flow'lar.** `run_flow` ajanın yaptığını kaydeder ve model olmadan yeniden çalıştırır: [Flow'lar](flows.tr.md).

## Bir simulator neleri yapamaz

Bir simulator Mac'in ağını kullanır; bu yüzden uçak modu, Wi-Fi ve mobil veri reddedilir, gelen arama ve pil düzeyi de. Her biri nedeniyle birlikte reddedilir; tablonun tamamı [Her platform neyi yapabilir](../reference/tools.tr.md#her-platform-neyi-yapabilir) bölümündedir.

## Yardımcı

appdyno bir simulator'ı küçük bir yardımcı uygulamayla, runner ile okur ve kullanır. Yardımcı, sürümün GitHub'daki sayfasından gelir ve yalnızca sha256'sı paketin taşıdığıyla aynıysa kullanılır. Önceden almak için:

```sh
appdyno ios build
```

Şu durumlarda appdyno yardımcıyı bunun yerine sizin Xcode'unuzla derler, bu ilk seferde birkaç dakika sürer, ve nedenini tek satırda söyler:

- indirme başarısız olur ya da sha256'sı farklıdır
- Mac Intel işlemcilidir
- Xcode'unuz sürümünkinden birden fazla ana sürüm uzaktadır
- indirilen yardımcı başlamaz

Ağdan hiçbir şey istememek için sunucuda ya da `appdyno ios build`'de `--no-fetch` kullanın ya da `APPDYNO_NO_FETCH=1` ayarlayın. `appdyno doctor` buradaki yardımcının indirildiğini mi derlendiğini mi söyler.

GitHub indirmenin geldiği adresi ve dosyanın adını görür. Sizden hiçbir şey gönderilmez.

## Sırada

- [Gerçek bir iPhone](iphone.tr.md): yalnızca bir telefonun gösterdikleri için.
- [Performansı ölçmek](performance.tr.md): ilk sayıdan CI'daki bir kapıya.
- [Araçlar](../reference/tools.tr.md): her araç ve girdileri için.
