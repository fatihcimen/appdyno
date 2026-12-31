# Elle flow kaydetmek: uygulamanızda gezinin, test olarak kalsın

[English](record-a-flow.md)

Uygulamanızı cihazın penceresinde kullanın; appdyno her tıklamayı, yeniden oynatıp CI'da çalıştırabileceğiniz bir flow'un adımı olarak yazar.

Cihaz [Mac uygulamasında](mac-app.tr.md) ya da `appdyno mirror` ile bir pencerede açık olmalı. Kaydı ajanınıza yaptırmak için bkz. [Flow'lar](flows.tr.md).

## Kaydetmek

1. Uygulamanızı testin başladığı ekrana getirin; en iyisi ilk ekranıdır.
2. ⌥⇧⌘R'ye basın ya da Diğer Denetimler'den Flow'u Kayda Al'ı seçin. Flow Kaydı paneli açılır ve her adımı yazıldıkça listeler.
3. Cihazda bir kullanıcı gibi tıklayın, yazın ve kaydırın.
4. Sona bir doğrulama ekleyin. Panelde **Tıklayınca** seçimini **Göründüğünü Denetle** yapın, sonra işin olduğunu gösteren öğeye tıklayın. Sürdürmek için yeniden **Dokun** yapın.
5. Yeniden ⌥⇧⌘R'ye basın. Flow Masaüstüne `<device> <date>.flow` olarak kaydedilir.

Kayıt sürerken panel imlecin altındakini ve oraya tıklayınca yazılacak adımı gösterir. Kimliği ve sözü olmayan bir öğe yeriyle, `!coordinates` işaretiyle yazılır: uygulamada ona bir kimlik verin ve o adımı yeniden kaydedin.

Flow bir metin dosyasıdır. Bir adımı çıkarmak için satırını silin. Bütün adımlar [Flow dosyaları](../reference/flow-files.tr.md) sayfasındadır.

## Yeniden oynatmak

**Yeniden Oynat** flow'u uygulamanın başından çalıştırır; her adımın sonucu ve süresi satırında durur. Başarısız olan bir adımda **Ayrıntılar** ekranda ne olduğunu ve en yakın neyin geldiğini söyler. **5. Adımdan Oynat** oradan, ekran nasılsa öyle sürer.

## CI'da çalıştırmak

Dışa Aktar menüsündeki **CI Komutunu Kopyala**, pipeline'ınız için satırı kopyalar:

```sh
npx -y appdyno test flows/login.flow --artifacts report
```

İşin gerisi [CI'da flow'lar](flows-ci.tr.md) sayfasındadır. Aynı menü flow'u Maestro YAML olarak da yazar.

## Her hareket neye dönüşür

| pencerede                                                 | dosyada                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------ |
| bir tıklama                                               | `tap id=submit`                                                          |
| çift tıklama                                              | `double_tap id=submit`                                                   |
| basılı tutma, sağ tıklama                                 | `long_press id=submit`                                                   |
| sürükleme, tekerlek, iki parmak                           | `swipe up`; sonra tıkladığınızı görünür kıldıysa `scroll_to`             |
| yazma, yapıştırma                                         | `type "Ada"`; alan boşsa `replace` ile, Return ile bittiyse `submit` ile |
| parola alanına yazma                                      | `type "${PASSWORD_INPUT}"`. Parola ne dosyaya ne diske ulaşır            |
| alan görülmeyen bir yere yazma                            | `type "${TYPED}"`, çünkü bir parola alanı olabilir                       |
| Doğrular açıkken bir tıklama                              | `assert id=result check=text equals="Sent: Ada"`                         |
| Ana Ekran, Geri, başka bir düğme ya da tuş                | `press_key home`                                                         |
| Uygulamalar panelinde Aç ve Kapat                         | `launch`, `stop`                                                         |
| Sola Döndür, Sağa Döndür                                  | `setting orientation landscape_left`                                     |
| basılı tuttuktan sonra sürükleme                          | `drag id=card to="540,1700"`, geçerli olduğu ekran boyutuyla             |
| bildirim, bağlantı ya da Ayarlar panelinde bir değişiklik | `push alert title="Order 42"`, `open_link`, `setting`                    |

Kaydırma yönünü saklar, uzunluğunu saklamaz: yeniden oynatmada ekranın %40'ı kadar kayar.

Kıstırmanın, Hızlı Ayarlar'ın ve uygulama kaldırmanın adımı yoktur. Pencere bunu o anda söyler ve `unrecorded` yazar; yeniden oynatma onsuz sürmek yerine orada durur.

## Ölçmek için bir adıma ad vermek

Listede bir adıma tıklayıp `checkout.submit` gibi bir ad yazın. Dosyada o satırda `as=checkout.submit` olur ve ölçüm, adım yer değiştirse de süresini bu adla saklar. Bkz. [Ölçülen ve kapıyla denetlenen bir yolculuk](../reference/flow-runs.tr.md#ölçülen-ve-kapıyla-denetlenen-bir-yolculuk).

## Ajanınızın yaptığını saklamak

Denetçi'nin Flow sekmesindeki İstemcinin Adımları'nın altında duran **Flow'u Kayda Al**, ajanınızın bundan sonra yaptıkları için aynı kaydı başlatır. Çağrıları ve tıklamalarınız geldikleri sırayla yazılır, **Durdur** flow'u kaydeder.

Kaydı ajan başlamadan başlatın: bitmiş bir çalıştırmadan flow yapılamaz.

## Tek bir seçici kopyalamak

**Öğe Seç** (⇧⌘I) tıkladığınız sonraki öğenin seçicisini kopyalar, hiçbir şeye dokunmaz. Esc onu bitirir.
