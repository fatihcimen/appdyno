# Push bildirimleri, deep link'ler ve sistem uyarıları

[English](push-and-links.md)

Her cihazın hangi push türlerini kabul ettiği, bir bağlantının nasıl açılıp denetlendiği ve bir sistem uyarısının nasıl yanıtlandığı.

## Push bildirimleri

![Gerçek bir çalıştırma: bir MCP istemcisi, hub'daki bir iPhone simulator'ında bir test uygulamasının açtığı bağlantıları listeliyor, deep link'ini açıyor, uygulamanın kendi kodunun gösterdiği bir push gönderiyor, ardından ana ekrana bir tane daha; altta her çağrının gerçek süresi ve yanıtının ilk satırı](../images/push-and-link.webp)

<p align="center"><sub>Bir simulator'da, MCP üzerinden gerçek bir çalıştırma; süreler, yükü yüksek bir Mac'te ölçüldüğü gibi.</sub></p>

Başlığı ve metni olan bir tane gönderin:

```sh
appdyno send-push --type alert --title "Order 42 shipped" --body "Arriving today"
```

`send_push` onu seçili uygulamaya gönderir ve ardından gelen ekranla yanıt verir. Sözcükler alanlardan (`title`, `body`, `image`, `data`) ya da platformun kendi JSON'u olan `payload`'dan gelir: iOS'ta APNs'inki, Android'de bir FCM mesajı. İkisi birlikte reddedilir.

Cihazın neyi kabul ettiğinden emin değil misiniz? Tür ve başka hiçbir şey vermeden çağırın. Yanıt her türü, gittiği yolu, alanlarını ve bir şablonu ya da neden gidemediğini listeler.

### Hangi cihaz hangi push'u alır

| tür             | Android                                           | simulator                           | iPhone                                  |
| --------------- | ------------------------------------------------- | ----------------------------------- | --------------------------------------- |
| `alert`         | evet, Firebase Messaging ile                      | evet                                | APNs kurulunca                          |
| `rich`          | evet, görseli bir bağlantıyla                     | APNs kurulunca                      | APNs kurulunca                          |
| `background`    | evet, yalnızca veri olarak                        | APNs kurulunca                      | APNs kurulunca                          |
| `live_activity` | veri olarak, uygulamanın kendi Live Update'i için | APNs kurulunca                      | APNs kurulunca                          |
| `voip`          | hayır, bir iOS push'u                             | APNs kurulunca                      | APNs kurulunca                          |
| `widgets`       | hayır, bir iOS push'u                             | APNs kurulunca, iOS 26'dan itibaren | APNs kurulunca, iOS 26'dan itibaren     |
| `tapped`        | evet, her build'de                                | hayır                               | hayır, yalnızca bir kişinin dokunuşuyla |

Gidemeyen bir tür nedeniyle reddedilir ve ipucu gidebilenleri adlandırır.

`tapped` hiçbir şey göstermez. Uygulamayı dokunulmuş bir bildirimin açtığı gibi, veriyi intent'in ekleri olarak vererek açar; [Firebase'in belgelediği](https://firebase.google.com/docs/cloud-messaging/android/receive) gibi.

### Bir simulator'da uygulamanın koduna ne ulaşır

Yanıt uygulamanın koduna neyin ulaştığını söyler. Uygulama öndeyse push'u kodu alır. Arka plandaysa ya da çalışmıyorsa push gösterilir ve kod onu banner'a dokunulunca alır. Uygulamaya hiç bildirim izni verilmediyse hiçbiri gösterilmez ve ret nasıl izin verileceğini söyler.

### Android'de FCM'in kendi mesajı, proje ve anahtar olmadan

Firebase Messaging içeren bir Android uygulaması bu push'ları Firebase projesi ve anahtar olmadan alır. `send_push` uygulamaya, Google Play hizmetlerinin vereceği mesajı verir; gerisini Firebase SDK'sı yapar: bir veri mesajı `onMessageReceived`'a gider, bir bildirim ise uygulama önde değilken uygulamanın kendi adıyla çizilir.

Bunun için debuggable bir build ya da çoğu emulator'daki gibi adb'si root olarak çalışan bir cihaz gerekir. Bir telefondaki release build, FCM'in kurulmasını ister. Firebase Messaging içermeyen bir uygulama yalnızca `tapped` alır.

Burada Google'ın sunucuları hiçbir şey taşımaz; bu yüzden gecikmeleri, bir TTL ve bir token'ın geçerliliği denenmez. `from`, `appdyno` okur; onu gönderici kimliğiyle karşılaştıran bir uygulama mesajı geri çevirir.

Bir inbox, messaging ya da media stilini uygulama kendi verisinden çizer: ona bir `background` push'u gönderin.

### Apple ve Google üzerinden bir telefona ve bir simulator'a push

Bir kişi kimlik bilgilerini bir kez, bu Mac'in terminalinde kurar:

```sh
appdyno push setup apns   # the .p8 key, its key ID, the team ID
appdyno push setup fcm    # a Firebase service account's JSON file
```

Bu Mac'te, yalnızca sizin kullanıcınızın okuyabileceği biçimde kalırlar. `--forget` onları siler. Bir ajana yalnızca kurulu olup olmadıkları söylenir.

Sonra uygulamanız token'ını loguna yazmalıdır; appdyno onu oradan okur. iOS'ta public işaretli `os_log` ile, Android'de `getToken` ya da `onNewToken`'dan yazın. Bir etkinliği, VoIP'yi ya da bir widget'ı adlandıran satır o tür token'ı verir. Bir kişi pencerenin Bildirim panelinde de bir token yazabilir.

| ne     | sınır                                                                                                            |
| ------ | ---------------------------------------------------------------------------------------------------------------- |
| boyut  | 4 KB, VoIP için 5 KB                                                                                             |
| hız    | bir cihaza dakikada 10 push                                                                                      |
| ortam  | sandbox. Production yalnızca appdyno'nun kurduğu bir dağıtım build'i için ve yalnızca kurulumda izin verdiyseniz |
| iPhone | kablosunda. Token henüz logda değilse uygulama bir kez yeniden açılır ve yanıt bunu söyler                       |

Bir ret, Apple'ın ya da Google'ın gerekçesini sözcüklerle verir: `BadDeviceToken` gibi. Hiçbir yanıtta ya da logda anahtar ya da token yoktur.

Denemelerde henüz Apple'ın ya da Google'ın sunucularından geçen bir push gönderilmedi. İstekler kaydedilmiş isteklerle, Apple'a gönderim yerel bir sunucuyla sınanır: [Araçlar nasıl test edildi](tools-tested.tr.md#push-bildirimleri).

## Bağlantılar

```sh
appdyno open-link --url "shop://orders/42"
appdyno open-link --links dev.example.shop
```

`open_link`, seçili uygulamada bir deep link, universal link ya da App Link açar ve vardığı ekranla yanıt verir. `links`, kurulu bir uygulamanın neyi açtığını listeler: simulator'da URL şemalarını ve alan adlarını, Android'de her filtreyi ve App Link alan adını, Android'in onu nasıl doğruladığıyla. Bir iPhone'da kurulu bir uygulamadan bunlar okunamaz.

| girdi           | ne yapar                                                                                             |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| `restart: true` | önce uygulamayı kapatır; böylece bağlantı onu, bir bildirimin yapacağı gibi sıfırdan açar            |
| `verify: true`  | Android'de cihaza uygulamanın App Link'lerini en çok 20 s boyunca yeniden denetletir, sonra listeler |

### Bağlantıyı hangi uygulama alır

| cihaz     | seçili uygulama | uygulamanın açmadığı bir web bağlantısı |
| --------- | --------------- | --------------------------------------- |
| simulator | bağlantıyı alır | Safari                                  |
| iPhone    | bağlantıyı alır | Safari, yalnızca seçili uygulama yokken |
| Android   | bağlantıyı alır | bir tarayıcı; yanıt bunu söyler         |

`--allow-apps` altında bir bağlantı yalnızca listedeki bir uygulamaya gider. Seçili uygulaması olmayan bir iPhone'da web bağlantısı olmayan bir bağlantı reddedilir.

Android'de, uygulamayı başlatan bağlantıyla aynı olan bir bağlantı uygulamayı yalnızca öne getirir. Yanıt bunu söyler; `restart: true` onu yeni bir açılışa gönderir.

### Bir bağlantı ne zaman açılmış sayılır

| yanıtın dediği | anlamı                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------ |
| `opened`       | uygulama, bağlantının vardığı ekranı gösteriyor                                                              |
| `sent`         | bağlantı gönderildi ve bir değişiklik görülmedi ya da bir uyarı hâlâ açık. Uygulamaya hiç ulaşmamış olabilir |

Bir simulator, bir uygulamanın şeması ilk kez açılırken "Open in …?" diye sorar. `open_link` bunu seçili uygulama için, başka bir uygulama seçiliyse ya da hiçbiri seçili değilse bağlantının şemasını açan uygulama için kendisi yanıtlar ve söyler. Başka her istem `answer_alert`'e bırakılır. `read: none` ile bağlantıdan sonra hiçbir şey okunmaz ve yanıt `opened` der.

## Sistem uyarıları

Ekranı okuyan her yanıt, üzerindeki bir sistem uyarısını, örneğin bir izin istemini ya da bir uygulamanın çökme penceresini, sözcükleri ve düğmeleriyle söyler. Onu şöyle yanıtlayın:

```sh
appdyno answer-alert --answer allow
```

`answer`, her dilde `allow` ya da `deny` ya da bir düğmenin kendi etiketidir. `allow`, izin veren en az olanı seçer: bir kez, o yoksa uygulama kullanılırken, o da yoksa izin ver. Yalnızca bir seçici açan düğme atlanır; ona basmak için etiketini verin.

Açık bir uyarı yoksa `NOT_FOUND` ile reddedilir. Birden çok düğmeyle eşleşen bir etiket `AMBIGUOUS`'tur.

Uygulamanın üstünde bir uyarı dururken altına dokunmak, yazmak ve tuşlar, uyarı adlandırılarak `NOT_FOUND` ile reddedilir. Hiçbir şey bir uyarıyı kendiliğinden yanıtlamaz.

## Ayarlar sayfaları

`open_link` `settings`, Ayarlar uygulamasını bir sayfasında ya da bir uygulamanın kendi sayfasında açar. Bu cihazda olmayan bir sayfa, olanlar söylenerek reddedilir.

`--allow-apps` altında bunun için Ayarlar'ın kendi kimliği listede olmalıdır, iOS'ta `com.apple.Preferences`, Android'de `com.android.settings`; çünkü oradan her yere gidilebilir. Değilse `POLICY_DENIED` ile reddedilir. `App-prefs:` gibi Ayarlar'ı açan bir bağlantı da aynı kurala bağlıdır.
