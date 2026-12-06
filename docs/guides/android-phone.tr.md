# Bir yapay zekâ ajanıyla gerçek bir Android telefonu MCP üzerinden kullanmak

[English](android-phone.md)

appdyno, bir yapay zekâ ajanının gerçek bir Android telefonu kabloyla ya da Wi-Fi üzerinden kullanmasını sağlayan bir MCP sunucusudur: ekranı öğeler halinde okur, dokunur, yazar, kaydırır ve uygulamayı telefonun kendisinde ölçer. Bu sayfa bir telefonu hazırlar.

## Gerekenler

- Node 22 ya da daha yenisi kurulu bir Mac. Linux da Android'i kullanır, ama orada USB'deki bir telefon denenmedi.
- Android Studio'dan ya da Google'ın platform-tools paketinden gelen `adb`.
- Android 8.0 (API 26) ya da daha yenisini çalıştıran bir telefon ve veri taşıyan bir kablo.
- Claude Code ya da Cursor gibi bir MCP istemcisi: her biri [İstemci bağlamak](clients.tr.md) sayfasındadır.

## Kurmak

1. appdyno'yu MCP istemcinize ekleyin ve istemciyi yeniden başlatın:

   ```sh
   npx -y appdyno install
   ```

2. Telefonda geliştirici seçeneklerini açın: Ayarlar, Telefon hakkında, **Derleme numarası**na yedi kez dokunun. Xiaomi'de bu **OS sürümü**dür.
3. Ayarlar, Geliştirici seçenekleri altında **USB hata ayıklama**yı açın. Xiaomi'de **USB ile yükle** ve **USB hata ayıklama (Güvenlik ayarları)** da açılmalı.
4. Kabloyu takın. Telefonun kilidini açın, sorduğu soruya **İzin ver** deyin.
5. Kontrol: `appdyno devices` telefonu `device` olarak listeler. `unauthorized`, sorunun yanıtlanmadığı anlamına gelir: telefona bakın. Liste boşsa kablo büyük olasılıkla yalnızca şarj kablosudur.
6. Ajanınıza sorun:

   > Uygulamamı aç, ödeme adımlarından geç ve neyin bozulduğunu söyle.

appdyno ilk kullanımda cihaza kendi ajanını kurar. Xiaomi her yeni kurulumda ekranda sorar, appdyno da yalnızca kendi başlattığı kurulumda bu tek soruyu yanıtlar: [Bir telefona ulaşmak](../reference/tools.tr.md#bir-telefona-ulaşmak).

## Wi-Fi üzerinden

Telefonda Kablosuz hata ayıklama altında, eşleme koduyla cihaz eşleştirmeyi seçerek bir kez eşleştirin:

```sh
appdyno pair <address> <code>
```

## Telefonda farklı olanlar

- **Push.** Firebase Messaging içeren debuggable bir build, push'u gerçek bir FCM mesajı olarak alır; Firebase projesi de anahtarı da gerekmez. Başka her build yalnızca `tapped` alır ve yanıt gerisinin ne gerektirdiğini söyler: [Push bildirimleri](../reference/tools.tr.md#push-bildirimleri).
- **Cihaz koşulları.** Yavaş ağ, Android 13 ve sonrasında bir telefonun indirmeleri için geçerlidir. Parmak izi, gelen arama, SMS ve sensörler yalnızca emulator'a aittir.
- **Uygulama verisi.** `transfer_files` debuggable bir build'in verisini indirir ve değiştirir.
- **Reddedilenler.** Her biri nedeniyle birlikte reddedilir: [Her platform neyi yapabilir](../reference/tools.tr.md#her-platform-neyi-yapabilir).

## Sırada

- [Bir Android emulator'ı](android-emulator.tr.md): elinizde telefon yokken.
- [Performansı ölçmek](performance.tr.md): ilk sayıdan CI'daki bir kapıya.
- [Araçlar](../reference/tools.tr.md): her araç ve girdileri için.
