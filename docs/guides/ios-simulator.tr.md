# Bir yapay zekâ ajanıyla iOS simulator'ını MCP üzerinden kullanmak

[English](ios-simulator.md)

appdyno, bir yapay zekâ ajanının iOS simulator'ını kullanmasını sağlayan bir MCP sunucusudur: ekranı öğeler halinde okur, dokunur, yazar, kaydırır ve uygulamayı ölçer. Bu sayfa onu sıfırdan kurar.

## Gerekenler

- Node 22 ya da daha yenisi kurulu bir Mac.
- Xcode ve iOS 17 ya da daha yenisini çalıştıran bir simulator. Hesap da imzalama da gerekmez.
- Claude Code ya da Cursor gibi bir MCP istemcisi: her biri [İstemci bağlamak](clients.tr.md) sayfasındadır.

## Kurmak

1. appdyno'yu MCP istemcinize ekleyin ve istemciyi yeniden başlatın:

   ```sh
   npx -y appdyno install
   ```

2. Xcode'un Simulator uygulamasından bir simulator açın ya da ajanınızdan açmasını isteyin: [Bir simulator ya da emulator başlatmak](../reference/tools.tr.md#bir-simulator-ya-da-emulator-başlatmak).
3. Ajanınıza sorun:

   > Uygulamamı aç, ödeme adımlarından geç ve neyin bozulduğunu söyle.

appdyno'nun yardımcısını gerektiren ilk işlem, sürümün derlediği yardımcıyı, 1 MB'tan küçük, sürümün GitHub'daki sayfasından indirir ve yalnızca sha256'sı paketin taşıdığıyla aynıysa kullanır. Kullanamazsa bir tane derler; bu birkaç dakika sürer. `appdyno ios build` bunu önceden yapar.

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

Bir simulator Mac'in ağını kullanır; bu yüzden uçak modu, Wi-Fi ve mobil veri reddedilir, yavaş ağ, gelen arama ve pil düzeyi de. Her biri nedeniyle birlikte reddedilir; tablonun tamamı [Her platform neyi yapabilir](../reference/tools.tr.md#her-platform-neyi-yapabilir) bölümündedir.

## Sırada

- [Gerçek bir iPhone](iphone.tr.md): yalnızca bir telefonun gösterdikleri için.
- [Performansı ölçmek](performance.tr.md): ilk sayıdan CI'daki bir kapıya.
- [Araçlar](../reference/tools.tr.md): her araç ve girdileri için.
