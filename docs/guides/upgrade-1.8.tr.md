# 1.7'den 1.8'e geçiş: appdyno artık önce sormuyor

[English](upgrade-1.8.md)

appdyno, 1.8.0'dan itibaren ajanınızın istediğini size sormadan yapar. Bu sayfa neyin değiştiğini ve soruların nasıl geri geleceğini anlatır.

**appdyno artık bir şey yapmadan önce sormuyor.** 1.7'ye kadar bir uygulamanın verisini silmeden, bir projeyi derlemeden, bir iPhone'u proxy'ye bağlamadan ya da bir isteği yeniden göndermeden önce size sorardı. 1.8.0'dan itibaren ajanınızın istediğini yapar; yanıtı neyin silindiğini ya da değiştiğini söyler.

- **Soruları geri istiyorsanız** Mac uygulamasında **Ayarlar › Genel**'deki **Veri silmeden ya da derlemeden önce bana sor**'u açın; o Mac'teki her sunucu için geçerlidir. Ya da tek bir sunucuyu `--ask` ile başlatın veya `APPDYNO_ASK=1` ayarlayın.
- **Gerçek telefonda dört şey hâlâ size kalır** ve sorulmadan reddedilir: silme ya da sıfırlama, kapatma ya da yeniden başlatma, acil arama ve arama yapma. `--allow-power all` bunlara izin verir.
- **Bayraklarınızın anlamı aynı.** `--allow-data-loss virtual` ile telefonun verisine yine dokunulmaz.
- **CI'da** soracak kimse olmadığı için reddedilenler artık yapılır. Sunucuyu `--locked` ya da `--allow-data-loss virtual` ile başlatın.
- **`--http` için hiçbir şey değişmez.** Bir bayrağın izin vermediği reddedilir.
- **`appdyno install` artık istemcinizin kendi sorusunu da kapatır,** yani her araçtan önce sorduğunu; istemcinin [bunun için bir ayarı](clients.tr.md#i̇stemci-her-araçtan-önce-sormasın) varsa. Daha önce eklediğiniz bir istemci için bir kez daha çalıştırın. `--ask-each-tool` soruyu bırakır ya da geri getirir.

Test telefonu ve test hesapları kullanın. Bir uygulamanın ya da sayfanın gösterdiği şey ajanı yanıltabilir ve artık önünde bir soru yok.

## 1.7'nin sorduğu, şimdi yapılanlar

- Bir uygulamayı kaldırmak, verisini silmek ya da değiştirmek, bir izni geri almak, bir tercihi kaldırmak ve anahtar zincirini boşaltmak.
- `manage_app` `build_and_run` ve bir flow'un `prepare` adımı. İkisi de projenin kendi betiklerini bu Mac'te çalıştırır.
- `debug_app` `evaluate` ve `when` ile `break`. Bir simulator'da bu kod bu Mac'te çalışır.
- Her yöntemle `capture_network` `send` ve bir iPhone'da `via: proxy` ile `start`.
- `set_device` `certificate` ve bütün cihaz için İngilizce ve Türkçe dışında bir dil.
- Uygulama kuran ya da kısayol çalıştıran bir bağlantı.
- Bir iOS runtime'ını ve ilk `.aab` ya da `.apks`'te bundletool'u indirmek.
- Telefonun kişiler ve mesajlar uygulamalarında, arama yapan bir düğmeye olanlar dışında her dokunuş.
- Bir simulator'ın ve bir emulator'ın güç denetimleri ve oradaki aramalar.

## 1.7'nin sorduğu, şimdi reddedilenler

- **Telefonda** yukarıdaki dört şey. Kodları `POLICY_DENIED`.
- **Telefonun verisini kaybettirenler,** sunucu `--allow-data-loss virtual` ile başlatıldıysa.
- **Bir Android emulator'ı ya da system image'ı indirmek,** siz bu Mac'te Google'ın koşullarını kabul edene dek. Bir kez yeter: Mac uygulamasında [**Yeni Emulator**](../reference/mirror.tr.md#yeni-simulator-yeni-emulator) ile ya da `appdyno tools accept-license` ile. Android Studio'da kabul edilen koşullar da sayılır.
- **Bir uygulamanın verisinin kopyalandığı klasörden derlemek** ve oradaki bir sertifikaya güvenmek. İçindekini cihazdaki bir uygulama yazmıştır.
- **`--locked` altında güç denetimleri,** simulator'da ve emulator'da da.
- **Bir başlatmanın `env`'inde adı geçen bir kütüphane,** `DYLD_INSERT_LIBRARIES` ya da benzeriyle. 1.7 onu sormadan yüklüyordu ve bir simulator'da bu Mac'te çalışır. `--allow-build` buna izin verir.

Her işlem ve onu değiştiren bayraklar [Hemen yapılanlar](../reference/approvals.tr.md) sayfasındadır.

## Terminalde ve koddan

- 1.7'de bir komut kendi terminalinde sorardı. Şimdi söylediğini hemen yapar. `APPDYNO_ASK=1` ile yine sorar ve `--yes` yanıtlar.
- `--yes` ve `--allow-build` yerinde kalabilir. Yalnızca bir sorunun çıkacağı yerde işe yararlar, `--allow-build` bir de `--http` üzerinden.
- 1.7'de kütüphanenin [`connect`](../reference/library.tr.md#neler-yapabilir)'i veri kaybettireni, `allowBuild` olmadan da bir derlemeyi ya da bir ifadeyi reddederdi. Artık bunları yapar. Yapmaması gereken bir program, ortamında `APPDYNO_ASK=1` ile çalışır ve her biri yine reddedilir.

## Aynı kalanlar

- Araçların adları, komutları ve argümanları.
- `.flow` dosyaları ve önceden de hiçbir şey sormayan `appdyno test`.
- `--allow-devices`, `--allow-apps`, `--allow-urls`, `--no-other-apps` ve bir aracın yazabildiği klasörler.
- Bir ajanın sizin ellerinizi istediği `ask_person`.
- Mac uygulamasının gerçek bir telefondan bir uygulamayı ya da havuzun cihazlarını kaldırmadan önceki sorusu.
