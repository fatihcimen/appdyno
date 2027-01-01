# Mac uygulaması: cihazlarınız bir pencerede, yapay zekâ istemcileriniz bir listede

[English](mac-app.md)

Uygulamayı kurun, yapay zekâ istemcinize tek tıklamayla ekleyin ve cihazlarınızı ajanınızın yanında, bir pencerede kullanın. Terminal de Node da gerekmez.

Apple silicon işlemcili, macOS 13.5 ya da üstü bir Mac gerekir. iOS simulator'ı ve iPhone için ayrıca Xcode, Android için de `adb` gerekir; onu 3. adım indirir.

## Kurun

```sh
brew install --cask fatihcimen/appdyno/appdyno
```

Homebrew kullanmıyorsanız `Appdyno-<version>-arm64.dmg` dosyasını [sürümler](https://github.com/fatihcimen/appdyno/releases) sayfasından indirin, açın ve Appdyno'yu Applications klasörüne sürükleyin.

1. Appdyno'yu açın. macOS internetten gelen bir uygulamayı açmak isteyip istemediğinizi bir kez sorar: Open'a tıklayın. Hub açılır, menü çubuğunda cihazlarınızı ve her birinin şu an kimde olduğunu gösteren bir simge kalır.
2. Kenar çubuğunda Yapay Zekâ İstemcileri'ni açın ve kullandığınızın yanındaki Ekle'yi seçin. Hemen eklenir, Geri Al onu geri alır. O istemciyi yeniden başlatın, sonra ondan bir şey isteyin: aynı sayfada kopyalayabileceğiniz istekler var.
3. Android Studio kurulu değilse, Android için hub'da Telefon Bağla'yı açın ve Kabul Et ve adb'yi Al'ı seçin. Google'ın koşullarını kabul ettiğinizde Google'ın platform-tools paketini (16 MB) indirir ve sabit bir hash ile doğrular.
4. Kenar çubuğundan bir cihaz seçin. Ekranı açılır; üzerinde tıklayabilir, yazabilir, kaydırabilirsiniz.

Uygulama bir yapay zekâ istemcisi olmadan da çalışır. Hub'daki karşılama aynı adımları tek sayfada yaptırır; Yardım → Hoş geldiniz onu yeniden gösterir.

<p>
  <img src="../images/window.tr.webp" width="40.8%" alt="Bir iPhone simulator'ının kendi penceresi, açık görünümüyle; az önce gönderdiği push ana ekranda: Order 42 shipped, Arriving today">
  <img src="../images/window-push.tr.webp" width="58.2%" alt="Bir iPhone simulator'ının kendi penceresi, koyu görünümüyle, içinde bir test uygulaması; yanında Gönder paneli Bildirim'de: uygulama, Uyarı türü ve ne olduğu, simulator'ın yalnızca Apple'ın sunucularından aldığı türler, doldurulmuş başlık, metin ve veri">
</p>

<p align="center"><sub>Bir cihazın kendi penceresi, açık ve koyu görünümüyle. Gönder paneli, bir ajanın yaptığı gibi <code>send_push</code> ile push gönderir; bu cihazın kabul ettiği türlerle.</sub></p>

## Telefon bağlayın

Kenar çubuğunun üstündeki + menüsünü açın ve Telefon Bağla'yı seçin. Bir iPhone'un ya da bir Android telefonun bütün adımlarını baştan listeler, sonra telefonun kendi söylediğine göre tek tek ilerler ve yalnızca bu telefonun gerektirdiğini sorar.

Her telefonun neye ihtiyacı olduğu kendi sayfasında da yazar: [iPhone](iphone.tr.md), [Android telefon](android-phone.tr.md).

## Bir istemci bağlı mı, bakın

Yapay Zekâ İstemcileri bu Mac'teki her istemciyi listeler:

| ne yazar                                         | anlamı                                                                 |
| ------------------------------------------------ | ---------------------------------------------------------------------- |
| Son çağrı, ne zaman olduğuyla                    | istemci gerçekten bir araç çağırdı. Şu an çalışıp çalışmadığı bilinmez |
| Eklendi, yeniden başlatın                        | girdisi yerinde, henüz çağrı gelmedi                                   |
| Eklenmedi                                        | istemci burada, appdyno için bir girdisi yok                           |
| Ayar dosyası düzenlenemiyor                      | appdyno okuyamadığı bir dosyaya dokunmaz, nedenini söyler              |
| Bu Mac'te kurulu değil                           | istemcinin burada dosyası ya da klasörü yok: bir kez açın              |
| Tarayıcıda çalışır: burada eklenecek bir şey yok | bkz. [Tarayıcıdaki istemciler](clients.tr.md#tarayıcıdaki-istemciler)  |

Kaldır girdiyi çıkarır, Geri Al az önce değiştirdiğiniz girdiyi eski haline döndürür. Yalnızca appdyno'nun kendi girdisi ve Ekle'nin onunla birlikte yazdığı, [istemcinin araçları size sormadan çalıştırmasını sağlayan ayar](clients.tr.md#i̇stemci-her-araçtan-önce-sormasın) değişir. Her dosyanın yanında bir yedek kalır.

Test Et bağlantının nerede koptuğunu bulur. Dört şeyi sırayla denetler; hangisinin başarısız olduğunu ve sırada ne yapılacağını söyler:

1. İstemcinin ayar dosyasında Appdyno'nun adı var.
2. Girdinin çalıştırdığı şey başlıyor ve araçlarını listeliyor.
3. İstemci bir araç çağırmış.
4. Okuyabileceği boşta bir cihaz var.

Ardından o cihazın yanındaki Ekranını Oku, ekranı bir kez istemcinin kendi sunucusuna okutur. En son seçtiğiniz cihazı ya da çalışan ve kimsenin tutmadığı bir simulator'ı veya emulator'ı alır. Seçmediğiniz bir telefonu asla almaz.

O ekran okunamazsa test başarısız olur ve nedenini söyler. Cihaz bağlı olmayabilir, onu başka bir oturum kullanıyor olabilir ya da cihaz kilitli olabilir. Sunucunun kendi adımı olduğu gibi kalır; aynı düğme yeniden dener.

Test Et, Dock'tan açılan bir istemciyi Dock'un ona verdiği kısa `PATH` ile dener. Orada çalışmayacak bir girdinin yanında, tam yolları yazan Güncelle durur: bkz. [Uygulama npx'i veya adb'yi bulamıyor](clients.tr.md#uygulama-npxi-veya-adbyi-bulamıyor).

Yapay zekâ cihazdaki her uygulamaya ve ana ekrana dokunabilir. Onu yalnızca açtığı uygulamayla sınırlamak için **Ayarlar › Genel**'deki **Diğer uygulamaları kullan**'ı kapatın. İstemcinin kaydında `--allow-apps` varsa o liste geçerlidir, anahtarın bir etkisi olmaz. Yapay zekâ her ekranı yine okuyabilir, sizin pencereniz de sınırlanmaz.

Bir ajan, istediğiniz işi sormadan yapar ve ne yaptığını söyler. Veri kaybettirmeden ya da bir derleme çalıştırmadan önce size sorsun isterseniz, aynı yerde **Veri silmeden ya da derlemeden önce bana sor**'u açın: bkz. [Önce size sorulsun](../reference/approvals.tr.md#önce-size-sorulsun).

## Terminalden kullanın

**Ayarlar › Bu Mac**'teki PATH'e Ekle, `appdyno` komutunu her terminalde çalışır hale getirir. `/usr/local/bin/appdyno` konumuna bir bağlantı koyar; macOS parolanızı sorabilir.

Eklenmeyi bekleyen birden fazla istemci varsa Tümüne Ekle, `appdyno install` ile aynı işi yapar. Eklediğiniz bir istemcinin altındaki Değişen Satırlar, neyin nereye yazıldığını gösterir.

Uygulamayı taşırsanız istemcileriniz ve bağlantı, onu bir sonraki açışınızda yeni yerini izler.

## Güncelleyin

Appdyno menüsünden Güncellemeleri Denetle'yi seçin. Uygulama açıldığında, sonra da günde bir kez kendisi de bakar; siz Kur ve Yeniden Başlat'a tıklamadan hiçbir şey kurmaz. Bakmasını istemiyorsanız Ayarlar › Genel'deki Güncellemeleri kendiliğinden denetle'yi kapatın.

[Güncellemek](updating.tr.md), her sürümün kopyanızın yerine geçmeden önce nasıl denetlendiğini anlatır.

## macOS açmıyorsa

Bir sürüm çift tıklamayla açılır. Apple'ın noter onayından geçmemiş bir derleme, örneğin başka bir Mac'ten kopyalanan, açılmaz:

- macOS 15 ve üstü: Done'a tıklayın, System Settings, Privacy & Security bölümünde aşağı inip Open Anyway'e tıklayın ve parolanızı girin.
- macOS 13 ve 14: uygulamaya Control ile tıklayıp Open'ı seçin ve onaylayın.

macOS bunu bir kez sorar.

## Sonra

- [Pencere ve hub](../reference/mirror.tr.md) her kısayolu ve hareketi, [Denetçi](../reference/inspector.tr.md) her paneli anlatır.
- [Faresiz ve VoiceOver ile](../reference/mirror-details.tr.md#faresiz-ve-voiceover-ile): Tab nereye ulaşır, ne sesli söylenir.
- [Elle flow kaydı](record-a-flow.tr.md): uygulamanızda gezinin, test olarak kalsın.
- Hub'ın Ağ panelinde [başarısız olan bir isteği yakalayın](network.tr.md).
- Yapay Zekâ İstemcileri'nde ajanınız için, en son önünüzde olan cihaz ve uygulamayla doldurulmuş, kopyalayabileceğiniz istekler var.
