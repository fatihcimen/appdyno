# Bir yapay zekâ ajanıyla Android emulator'ını MCP üzerinden kullanmak

[English](android-emulator.md)

appdyno, bir yapay zekâ ajanının Android emulator'ını kullanmasını sağlayan bir MCP sunucusudur: ekranı öğeler halinde okur, dokunur, yazar, kaydırır ve uygulamayı ölçer. Bu sayfa onu sıfırdan kurar.

## Gerekenler

- Node 22 ya da daha yenisi kurulu bir Mac ya da Linux.
- Android Studio'dan ya da Google'ın platform-tools paketinden gelen `adb` ve Android 8.0 (API 26) ya da daha yenisini çalıştıran bir emulator.
- Claude Code ya da Cursor gibi bir MCP istemcisi: her biri [İstemci bağlamak](clients.tr.md) sayfasındadır.

## Kurmak

1. appdyno'yu MCP istemcinize ekleyin ve istemciyi yeniden başlatın:

   ```sh
   npx -y appdyno install
   ```

2. Android Studio'nun Device Manager'ında sanal bir cihaz oluşturup başlatın. `appdyno devices` onu `emulator-5554` olarak listeler.
3. Ajanınıza sorun:

   > Uygulamamı aç, ödeme adımlarından geç ve neyin bozulduğunu söyle.

Makinede `adb` yoksa `appdyno tools install adb --accept-license` Google'ın platform-tools paketini indirir ve Google'ın koşullarını kabul ettiğinizi söyler. Android SDK'sı olmayan Apple silicon'lu bir Mac'te ajanınızdan bir emulator oluşturmasını isteyin: appdyno önce size sorar, sonra Google'ın emulator'ını ve bir Android 16 image'ını, 2,3 GB, sha256'larıyla doğrulayarak indirir; Java ve Android Studio gerekmez. Gerisi [Bir simulator ya da emulator başlatmak](../reference/tools.tr.md#bir-simulator-ya-da-emulator-başlatmak) bölümündedir.

appdyno ilk kullanımda cihaza kendi ajanını kurar.

## Kontrol etmek

```sh
appdyno doctor       # burada ne var, ne eksik, nasıl düzeltilir
appdyno devices      # neler bağlı
appdyno read-screen  # ekranda ne var
```

## Bir ajan emulator'da neler yapabilir

- **Görmek ve dokunmak.** `read_screen` ekranı öğeler halinde okur; `tap_screen`, `type_text` ve `swipe_screen` bir öğeyi metniyle, id'siyle ya da ref'iyle bulup işlem yapar. Her işlem, ekran durulduktan sonraki haliyle yanıt verir.
- **Native view'lar.** `read_screen` `views` görünüm ağacını sistemin dökümünden, başında onu çizen framework'ün adıyla verir.
- **Push ve bağlantılar.** `send_push` her zaman uygulamanın kendisine gider: Firebase Messaging içeren debuggable bir build, push'u gerçek bir FCM mesajı olarak alır; Firebase projesi de anahtarı da gerekmez. `open_link` bir deep link ya da App Link açar.
- **Cihaz koşulları.** `set_device` karanlık modu, yazı boyutunu, dili, uçak modunu ve yavaş ağı ayarlar; her biri oturum bitince eski haline döner. Bir emulator parmak izi, gelen arama, SMS ve pil düzeyi de alır.
- **Ağ.** `capture_network` uygulamanın isteklerini listeler; birini sahte yanıtlar, tutar ya da başarısız kılar.
- **Performans.** `measure_performance` açılış süresini, kareleri, belleği ve CPU'yu okur. Bir emulator'ın sayıları bu Mac'indir: bir çalıştırmayı bir sonrakiyle karşılaştırır, bir telefonun ne kadar hızlı olduğunu söylemez.
- **Flow'lar.** `run_flow` ajanın yaptığını kaydeder ve model olmadan yeniden çalıştırır: [Flow'lar](flows.tr.md).

## Linux'ta

MCP sunucusu, komut satırı ve kütüphane Android'i Linux'tan da kullanır. Orada bir emulator KVM ister: her adım [Linux'ta](../../README.tr.md#linuxta) bölümündedir.

## Sırada

- [Gerçek bir Android telefon](android-phone.tr.md): yalnızca bir telefonun gösterdikleri için.
- [Performansı ölçmek](performance.tr.md): ilk sayıdan CI'daki bir kapıya.
- [Araçlar](../reference/tools.tr.md): her araç ve girdileri için.
