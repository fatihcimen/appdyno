# Bir yapay zekâ ajanıyla gerçek bir iPhone'u MCP üzerinden kullanmak

[English](iphone.md)

appdyno, bir yapay zekâ ajanının kabloyla bağlı gerçek bir iPhone'u kullanmasını sağlayan bir MCP sunucusudur: ekranı okur, dokunur, yazar, kaydırır ve uygulamayı telefonun kendisinde ölçer. Bu sayfa bir telefonu hazırlar.

## Gerekenler

- Node 22 ya da daha yenisi ve Xcode kurulu bir Mac.
- iOS 17 ya da daha yenisini çalıştıran bir iPhone ve kablosu.
- Claude Code ya da Cursor gibi bir MCP istemcisi: her biri [İstemci bağlamak](clients.tr.md) sayfasındadır.

## Kurmak

1. appdyno'yu MCP istemcinize ekleyin ve istemciyi yeniden başlatın:

   ```sh
   npx -y appdyno install
   ```

2. Telefonu kabloyla bağlayın, kilidini açın, sorduğu soruya **Güven** deyin.
3. Telefonda: Ayarlar, Gizlilik ve Güvenlik, **Geliştirici Modu**, açın. Telefon yeniden başlar ve onay ister. Bu anahtar, telefon Xcode'a bir kez bağlandıktan sonra görünür.

iOS 27 ve sonrasında bu kadarı yeter. Kendisi için imzalanmış bir runner yoksa telefon, üzerine hiçbir şey kurulmadan kullanılır: ekranı resminden okunur, telefonun kendi giriş hizmetleriyle dokunulur ve ilk yanıt bunu söyler. Bir okuma, runner'ın 0,1 s'sine karşı yaklaşık 1,5 s sürer; ölçüm için runner gerekir.

## Runner

Runner için, ve iOS 26 ile öncesinde, telefon yalnızca o telefon için imzalanmış kodu çalıştırır:

1. Xcode'da: Settings, Accounts, +, Apple kimliğinizle giriş yapın. Parolayı Xcode saklar; appdyno onu hiç görmez.
2. `appdyno ios build`. Runner'ı derler ve kabloya bağlı her iPhone için Xcode'un tuttuğu ekiple imzalar, hangisi olduğunu da söyler.
3. İstemcinizden ekranı okumasını isteyin. İlk seferde telefonun kilidi açık kalsın. Geliştiriciye güvenilmediğini söylerse: telefonda Ayarlar, Genel, VPN ve Aygıt Yönetimi, geliştirici, **Güven**.
4. Kontrol: `appdyno doctor` telefonu uyarısız listeler.

İmzalamayı, ekip ve profil dahil, [iPhone veya simulator](clients.tr.md#iphone-veya-simulator) adım adım anlatır.

## Telefonda farklı olanlar

- **Push.** APNs kurulana kadar gerçek bir iPhone push almaz; yanıt bunu söyler. Onu bir kişi `appdyno push setup apns` ile kurar: [Push bildirimleri](../reference/tools.tr.md#push-bildirimleri).
- **Ayarlar.** Runner; Web Denetçisi'ni, Otomatik Kilit'i, AssistiveTouch'ı ve telefonun dilini Ayarlar uygulamasında bir insanın yaptığı gibi ayarlar ve her birini eski haline döndürür.
- **Kilitli bir telefon.** Kaydedilmiş bir parola kilitli bir cihazı açar. Yalnızca yazılarak kaydedilir, cihazın kendi kilit ekranında girilir ve hiçbir şey onu geri okumaz.
- **Reddedilenler.** Native view'lar, biyometri, uçak modu ve anahtar zinciri nedeniyle birlikte reddedilir: [Her platform neyi yapabilir](../reference/tools.tr.md#her-platform-neyi-yapabilir).
- **Canlı görüntü.** iPhone'un canlı görüntüsü deneyseldir; Apple'ın belgelenmemiş, değişebilecek servislerine dayanır.

## Sırada

- [Bir iOS simulator'ı](ios-simulator.tr.md): hesap da imzalama da gerektirmez.
- [Performansı ölçmek](performance.tr.md): ilk sayıdan CI'daki bir kapıya.
- [Araçlar](../reference/tools.tr.md): her araç ve girdileri için.
