# Bir yapay zekâ ajanıyla gerçek bir iPhone'u MCP üzerinden kullanmak

[English](iphone.md)

Bir yapay zekâ ajanı kabloyla bağlı gerçek bir iPhone'daki uygulamayı okusun, kullansın ve ölçsün. Bu sayfa telefonu, imzalama dahil, hazırlar.

## Gerekenler

- Node 22 ya da daha yenisi ve Xcode kurulu bir Mac.
- iOS 17 ya da daha yenisini çalıştıran bir iPhone ve kablosu.
- Bir MCP istemcisi: her biri [İstemci bağlamak](clients.tr.md) sayfasındadır.

## Kurmak

1. appdyno'yu MCP istemcinize ekleyin ve istemciyi yeniden başlatın:

   ```sh
   npx -y appdyno install
   ```

2. Telefonu kabloyla bağlayın, kilidini açın, sorduğu soruya **Güven** deyin.
3. Telefonda: Ayarlar, Gizlilik ve Güvenlik, **Geliştirici Modu**, açın. Telefon yeniden başlar ve onay ister. Bu anahtar, telefon Xcode'a bir kez bağlandıktan sonra görünür.

4. Ajanınızdan ekranı okumasını isteyin.

iOS 27 ve sonrasında bu kadarı yeter; telefona hiçbir şey kurulmaz. appdyno ekranı resminden okur ve telefonun kendi giriş hizmetleriyle dokunur. Böyle bir okuma yaklaşık 1,5 s sürer ve ölçüm reddedilir: ikisi için de [runner'ı](#runner) ekleyin.

## Runner

Runner, appdyno'nun telefondaki kendi küçük uygulamasıdır. Onunla bir okuma yaklaşık 0,1 s sürer ve ölçüm çalışır. iOS 26 ve öncesi onu her zaman ister. Telefon yalnızca kendisi için imzalanmış kodu çalıştırır:

1. Xcode'da: Settings, Accounts, +, Apple kimliğinizle giriş yapın. Parolayı Xcode saklar; appdyno onu hiç görmez.
2. `appdyno ios build`. Runner'ı derler, kabloya bağlı her iPhone için Xcode'un tuttuğu ekiple imzalar ve hangisi olduğunu söyler. Birden çok ekip varsa [seçmenizi](#bir-ekiple-imzalamak) ister.
3. İstemcinizden ekranı okumasını isteyin. İlk seferde telefonun kilidi açık kalsın. Geliştiriciye güvenilmediğini söylerse: telefonda Ayarlar, Genel, VPN ve Aygıt Yönetimi, geliştirici, Güven.
4. Kontrol: `appdyno doctor` telefonu uyarısız listeler.

### İmzalama ne demek

appdyno telefona küçük bir test uygulaması, yani runner yükler. iOS onu ancak Apple'dan gelen iki şeyle çalıştırır:

- kimlik: geliştirme sertifikanız ve giriş anahtar zincirindeki özel anahtarı
- provisioning profile: kimliği, bu telefonu ve uygulama kimliğini adıyla yazan bir dosya

appdyno kurulu bir profili ya da Xcode'un onun için daha önce yaptığı bir profili bulur. Uyan yoksa, telefon için bir uygulama derlediğinizde olduğu gibi, Xcode'dan bir tane yapmasını ister. İptal edilmiş ya da süresi dolmuş bir kimlik de süresi dolmuş bir profil de atlanır; yanıt atladığı her birini adıyla söyler.

`appdyno doctor` yalnızca okur: ilk oturumun ne yapacağını söyler, hiçbir şey yapmaz.

### Bir ekiple imzalamak

Xcode'un hesaplarında tek ekip varsa appdyno onu kullanır, bunu bir kez söyler ve saklar. Birden çok ekip varsa asla tahmin etmez: yanıt kimliklerini listeler, siz seçersiniz:

```sh
appdyno ios team             # saklanan ekip ve Xcode'un tuttuğu ekipler, kimlikleriyle
appdyno ios team ABCDE12345  # bundan sonra bununla imzala
appdyno ios team --forget
```

Ekip `APPDYNO_IOS_TEAM` ile de, bir programdan da (`signing: { team }`) gelebilir; programınki önce gelir. İstemci kabuğunuzun değişkenlerini görmez, bu yüzden değişkeni girdisinin `env` alanına yazın.

Profili Xcode yapar ve telefonu ekibe kaydeder. Ücretsiz bir Personal Team'in profili 7 gün, ücretli bir ekibinki bir yıl sürer. Bir oturum telefonu bir günden az süre kala açarsa appdyno, Xcode'dan yenisini ister ve runner'ı yeniden imzalar. Xcode vermezse hâlâ imzalayan profille devam eder ve nedenini söyler.

- Geliştiriciye güvenilmiyorsa: ücretsiz bir ekibin runner'ı ilk kez çalışıyordur. Telefonda Ayarlar, Genel, VPN ve Aygıt Yönetimi, geliştirici, Güven.
- Xcode'un kendi sınırları, örneğin ücretsiz bir ekibin 7 günde 10 yeni uygulama kimliği, yanıtta ne anlama geldiğiyle birlikte aktarılır.

Ücretli bir ekiple imzalamak ve yenilemek iOS 27.2'deki bir iPhone'da çalıştırıldı. Ücretsiz bir Apple kimliği henüz denenmedi, süresinin gerçekten sonuna yaklaşmış bir profil de.

### Ücretli Apple Developer hesabıyla, wildcard profil

Xcode'da hesap gerektirmeyen yol budur.

1. Xcode, Settings, Accounts, ekibiniz, Manage Certificates, +, **Apple Development**.
2. [developer.apple.com](https://developer.apple.com/account/resources/devices/list) adresinde Devices altına telefonun kimliğini ekleyin.
3. Identifiers altına **Wildcard** türünde, `*` değerli bir App ID ekleyin.
4. Profiles altına **iOS App Development** ekleyin, wildcard kimliği, sertifikanızı ve telefonu seçin. İndirip çift tıklayın.
5. Kontrol: `appdyno doctor`.

Telefona birden çok ekibin profili uyuyorsa, ekibini `appdyno ios team` ile belirtene kadar hiçbiri alınmaz.

### Profili kendiniz belirtmek

Derleme makinesi ya da birden çok profil olan bir Mac için:

```sh
export APPDYNO_IOS_PROFILE=/path/to/runner.mobileprovision
export APPDYNO_IOS_KEYCHAIN=/path/to/build.keychain-db
export APPDYNO_IOS_KEYCHAIN_PASSWORD=...
```

Böyle belirtilen bir profil olduğu gibi kullanılır, hiç yeniden yapılmaz: bir saatten az süresi kaldığında hiçbir şey imzalamaz ve yanıt bunu söyler.

## Telefonda farklı olanlar

- **"Automation Running".** iOS, runner telefonu kullanırken ekranda bu sözleri gösterir. Apple'ın kendi yazısıdır, hiçbir uygulama kapatamaz ve oturum bitince kaybolur. Yazının dediği gibi iki ses tuşunu birden basılı tutmak runner'ı durdurur.
- **Push.** APNs kurulana kadar gerçek bir iPhone push almaz; yanıt bunu söyler. Onu bir kişi `appdyno push setup apns` ile kurar: [Push bildirimleri](../reference/push-and-links.tr.md#push-bildirimleri).
- **Ayarlar.** Runner; Web Denetçisi'ni, Otomatik Kilit'i, AssistiveTouch'ı ve telefonun dilini Ayarlar uygulamasında bir insanın yaptığı gibi ayarlar ve her birini eski haline döndürür.
- **Kilitli bir telefon.** Kaydedilmiş bir parola kilitli bir cihazı açar. Yalnızca yazılarak kaydedilir, cihazın kendi kilit ekranında girilir ve hiçbir şey onu geri okumaz.
- **Size kalanlar.** Telefonu silmek, kapatmak ya da yeniden başlatmak, acil arama ve arama yapmak sorulmadan reddedilir: [Gerçek bir telefonun reddettikleri](../reference/approvals.tr.md#gerçek-bir-telefonun-reddettikleri).
- **Reddedilenler.** Native view'lar, biyometri, uçak modu ve anahtar zinciri nedeniyle birlikte reddedilir: [Her platform neyi yapabilir](../reference/tools.tr.md#her-platform-neyi-yapabilir).
- **Canlı görüntü.** iPhone'un canlı görüntüsü deneyseldir; Apple'ın belgelenmemiş, değişebilecek servislerine dayanır.

## Sırada

- [Bir iOS simulator'ı](ios-simulator.tr.md): hesap da imzalama da gerektirmez.
- [Performansı ölçmek](performance.tr.md): ilk sayıdan CI'daki bir kapıya.
- [Araçlar](../reference/tools.tr.md): her araç ve girdileri için.
