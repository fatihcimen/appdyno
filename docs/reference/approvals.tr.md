# Önce kişiye sorulanlar ve nasıl önceden izin verileceği

[English](approvals.md)

Hangi çağrılar bir kişinin evet demesini bekler, soru ona nasıl ulaşır ve hangi bayraklar bunu önceden yanıtlar.

## Neler sorulur

| çağrı                                                                                                         | neden sorar                                                                     | önceden izin veren bayrak    |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------- |
| bir uygulamayı kaldırmak, verisini silmek ya da değiştirmek, bir izni geri almak, anahtar zincirini boşaltmak | veri kaybettirir. [Listenin tamamı](tools.tr.md#önce-kişiye-sorulanlar)         | `--allow-data-loss`          |
| cihazın kendi güç, acil durum ve silme kontrolleri                                                            | cihazın kendisine etki ederler                                                  | `--allow-power`              |
| arama yapmak ve bir telefon uygulamasında yazmak                                                              | para tutar ya da bir kişiye ulaşır                                              | `--allow-power`              |
| bütün cihaz için İngilizce ve Türkçe dışında bir dil                                                          | yukarıdaki kontroller artık sözcükleriyle tanınamaz                             | `--allow-power`              |
| bir iPhone'da `inspect_app` `ax_press`                                                                        | ekranda bir yeri olmadan, yalnızca sözcüklerle basar                            | `--allow-power all`          |
| bir iPhone'da `debug_app` `evaluate` ve `when` ile `break`                                                    | uygulamanın içinde kod çalıştırır; her hata ayıklayıcı için bir kez sorar       | `--allow-data-loss all`      |
| aynısı bir simulator'da                                                                                       | uygulaması bu Mac'in bir programıdır, kod buradaki dosyaları okur ve değiştirir | `--allow-build`              |
| `manage_app` `build_and_run`, bir flow'un `prepare` adımı                                                     | bir projenin kendi betiklerini bu Mac'te çalıştırır                             | `--allow-build`              |
| seçili uygulamanın almadığı şemada bir bağlantı                                                               | herhangi bir şeyi açabilir                                                      | `--allow-urls`               |
| GET, HEAD ve OPTIONS dışında `capture_network` `send`                                                         | bir sunucu işi iki kez yapabilir                                                | `--allow-urls`               |
| bir iPhone'da `capture_network` `start` `via: proxy`                                                          | yakalama durana kadar telefonun bütün trafiği, HTTPS de, bu Mac'ten geçer       | yok: her yakalama için sorar |
| `set_device` `certificate`                                                                                    | anahtarını tutan herkes uygulamaların gönderdiğini okuyabilir                   | yok: her seferinde sorar     |

Bu bayrakları bir kişi, sunucunun kaydedildiği yerde verir. Bir aracın hiçbir argümanı, adımı ya da dosyası evet yerine geçmez.

[BrowserStack'in ya da TestMu'nun](../guides/cloud-phones.tr.md) bir telefonu dakikayla para tutar. Onun için soru sorulmaz: `--allow-cloud` olmadan başlatılan bir sunucu onu reddeder.

## Cihazın kendi kontrolleri

Bunlardan birine inen her girdi, hangi araçtan, `run_steps`'ten ya da flow'dan gelirse gelsin sorar:

- Android'de: güç menüsü (Kapat, Yeniden başlat, Acil durum) ya da hızlı ayarlardaki düğmesi, bir kilit ekranının acil araması, Ayarlar'ın sıfırlamaları ve tüm verileri silme ekranı, bir de sistemin sunduğu bir yeniden başlatma ya da sistem güncellemesi (Şimdi yeniden başlat, Şimdi güncelle)
- iOS'ta: Vazgeç'i dışındaki kapatma ekranı, güç düğmesinin kendine ait bir işareti olmayan Denetim Merkezi'nin herhangi bir yeri, bir de Ayarlar'ın Sıfırla ve Tüm İçerikleri ve Ayarları Sil'i
- ikisinde de: güç ya da yan tuşa 5 saniye içinde üçüncü basış; bu birçok telefonda yardım çağırır

appdyno bir cihazı hiçbir zaman yeniden başlatmaz, sıfırlamaz ya da silmez. Yalnızca bir simulator'ı ya da emulator'ı, `manage_simulator` `shutdown` ile kapatır.

## Aramalar, diller ve sözcükle basış

Arama yapan bir bağlantı (`tel:`, `telprompt:`, `facetime:`, `facetime-audio:`) sorar; bir çeviricide, bir arama ekranında, kişiler ya da mesajlar uygulamasında bir dokunuş ya da tuş da öyle. appdyno kendiliğinden arama yapmaz.

`--allow-apps` ya da `--no-home` altında `inspect_app` `ax_press` sorulmaz, reddedilir.

## Soru nasıl sorulur

Soru, MCP elicitation ile istemcinizin kendi penceresinde çıkar. Cihazı, uygulamayı ve neyin kaybolacağını söyler. Onu model yanıtlayamaz.

Bir hayır, kapatılan bir pencere ya da yanıtsız geçen 5 dakika hiçbir şey yaptırmaz. Çağrı o zaman `PERMISSION_REQUIRED` ile reddedilir ve ipucunda buna önceden izin veren bayrak vardır.

## İstemci soramıyorsa

İstemciniz soramıyorsa bunu Mac uygulaması yapar: cihazın canlı penceresindeki bir sayfa hangi istemcinin ne istediğini, Bir Kez İzin Ver ve Reddet düğmeleriyle söyler. Açık bir pencere yoksa bir tane açılır. Yanıtsız geçen 2 dakika hayır sayılır.

Siz yanıtlamadan çağrı biterse yeniden yapın: aynı soruyu bekler. `--silent` ile çalışan bir sunucu pencere açmaz ve zaten açık bir pencere yoksa çağrı reddedilir.

## Sorulacak kimse yoksa

`--http` üzerinden, terminali olmayan bir komut satırında ve kütüphanenin `connect`'inde soracak kimse yoktur. Böyle her çağrı, bir bayrak önceden izin vermiyorsa `PERMISSION_REQUIRED` ile reddedilir.

## Önceden izin vermek

`--allow-data-loss` ve `--allow-power`, simulator ve emulator'lar için `virtual`, telefonlar da içinde olsun diye `all` alır:

```sh
appdyno mcp --allow-data-loss virtual
```

Bir komut kendi terminalinde sorar ve yanıt olarak `--yes` alır.

## Soran bağlantılar

`open_link` üç tür bağlantıyı sormadan açar: bir web bağlantısı, Ayarlar'a giden bir bağlantı ve seçili uygulamanın açtığını söylediği bir bağlantı. Başkası sorar: `itms-services:`, `shortcuts:` ya da seçili uygulama yokken `sms:` ve `mailto:`.
