# Bir yapay zekâ ajanıyla gerçek bir Android telefonu MCP üzerinden kullanmak

[English](android-phone.md)

Bir yapay zekâ ajanı gerçek bir Android telefondaki uygulamayı kabloyla ya da Wi-Fi üzerinden okusun, kullansın ve ölçsün. Bu sayfa telefonu hazırlar.

## Gerekenler

- Node 22 ya da daha yenisi kurulu bir Mac. Linux da Android'i kullanır, ama orada USB'deki bir telefon denenmedi.
- Android Studio'dan ya da Google'ın platform-tools paketinden gelen `adb`.
- Android 8.0 (API 26) ya da daha yenisini çalıştıran bir telefon ve veri taşıyan bir kablo.
- Bir MCP istemcisi: her biri [İstemci bağlamak](clients.tr.md) sayfasındadır.

## Kurmak

1. appdyno'yu MCP istemcinize ekleyin ve istemciyi yeniden başlatın:

   ```sh
   npx -y appdyno install
   ```

2. Telefonda geliştirici seçeneklerini açın: Ayarlar, Telefon hakkında, **Derleme numarası**na yedi kez dokunun. Xiaomi'de bu **OS sürümü**dür.
3. Ayarlar, Geliştirici seçenekleri altında **USB hata ayıklama**yı açın. Xiaomi'de **USB ile yükle** ve **USB hata ayıklama (Güvenlik ayarları)** da açılmalı.
4. Kabloyu takın. Telefonun kilidini açın, sorduğu soruya **İzin ver** deyin.
5. Kontrol: `appdyno devices` telefonu `device` olarak listeler. `unauthorized`, sorunun yanıtlanmadığı anlamına gelir: telefona bakın. `debugging-off`, Mac'in telefonu USB'de gördüğü ama adb'nin görmediği anlamına gelir: 3. adım kalmıştır. Telefon listede hiç yoksa kablo büyük olasılıkla yalnızca şarj kablosudur.
6. Ajanınıza sorun:

   > Uygulamamı aç, ödeme adımlarından geç ve neyin bozulduğunu söyle.

appdyno ilk kullanımda cihaza kendi ajanını kurar.

## Wi-Fi üzerinden

Bir kez eşleştirin. Telefonda Kablosuz hata ayıklamayı, sonra eşleme koduyla cihaz eşleştirmeyi açın ve gösterdiğini yazın:

```sh
appdyno pair <address> <code>
```

adb 37 ve Android 17'den başlayarak eşleştirilmiş bir telefon güvendiği bir ağda kendiliğinden bağlanır. Daha eskilerde `appdyno doctor`, yakında olup bağlı olmayan her eşleştirilmiş telefonu, onu bağlayan `adb connect` komutuyla listeler.

## Telefonun kurulumda sorduğu sorular

| telefon                                                          | ne olur                                                                                                                                                                        |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Xiaomi, Redmi, POCO                                              | her yeni kurulumdan önce sorar ve 10 s sonra kendiliğinden hayır der. appdyno yalnızca kendi başlattığı bir kurulumda evet'e dokunur; `--no-install-consent` bunu size bırakır |
| aynıları, **USB ile yükle** kapalıyken                           | hemen reddeder, `PERMISSION_REQUIRED`. Anahtarı açın; HyperOS önce bir Mi hesabı isteyebilir                                                                                   |
| Samsung                                                          | kendine ait bir soru sormaz                                                                                                                                                    |
| herhangi biri, Play Protect uygulamayı Google'a göndermeyi sorar | appdyno hayır der: özel bir build gönderilmez                                                                                                                                  |
| herhangi biri, bir Play Protect uyarısı                          | sunucu `--accept-install-warnings` ile çalışmıyorsa appdyno uyarıyı size bırakır ve aktarır                                                                                    |

## Telefonda farklı olanlar

- **Push.** Firebase Messaging içeren debuggable bir build, push'u gerçek bir FCM mesajı olarak alır; Firebase projesi de anahtarı da gerekmez. Başka her build yalnızca `tapped` alır ve yanıt gerisinin ne gerektirdiğini söyler: [Push bildirimleri](../reference/push-and-links.tr.md#push-bildirimleri).
- **Cihaz koşulları.** Yavaş ağ, Android 13 ve sonrasında bir telefonun indirmeleri için geçerlidir. Parmak izi, gelen arama, SMS ve sensörler yalnızca emulator'a aittir.
- **Uygulama verisi.** `transfer_files` debuggable bir build'in verisini indirir ve değiştirir.
- **Size kalanlar.** Telefonu silmek, kapatmak ya da yeniden başlatmak, acil arama ve arama yapmak sorulmadan reddedilir: [Gerçek bir telefonun reddettikleri](../reference/approvals.tr.md#gerçek-bir-telefonun-reddettikleri).
- **Reddedilenler.** Her biri nedeniyle birlikte reddedilir: [Her platform neyi yapabilir](../reference/tools.tr.md#her-platform-neyi-yapabilir).

## Sırada

- [Bir Android emulator'ı](android-emulator.tr.md): elinizde telefon yokken.
- [Performansı ölçmek](performance.tr.md): ilk sayıdan CI'daki bir kapıya.
- [Araçlar](../reference/tools.tr.md): her araç ve girdileri için.
