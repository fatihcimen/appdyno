# 1.3'ten 1.4'e geçiş: kapının çıkış kodu ve yeni sorular

[English](upgrade-1.4.md)

Sürüm 1.4.0 hiçbir şeyin adını değiştirmez. 1.3 ile kurulmuş bir düzenin karşılaşabilecekleri, sırasıyla burada.

28 araç adlarını, komutlarını ve argümanlarını korur, yeni olan hiçbir şey zorunlu değildir. Farklı olan, kapının 3 ile çıkışı, reddedilen ya da başka türlü yanıtlanan birkaç çağrı, birkaç yeni soru ve daha büyük bir katalogdur.

## Kısaca

| elinizde olan                                               | yapılacak                                                                 |
| ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| kapının çıkış kodunu `1` için sınayan bir CI adımı          | [`3`'ü de okuyun](#kapı-3-ile-çıkar)                                      |
| CI'da `appdyno test --measure`                              | [kapının çıkış kodunu bekleyin](#kapı-3-ile-çıkar)                        |
| bir web sayfasının başlığını `role=text` ile bulan bir flow | [onu metniyle ya da `role=heading` ile bulun](#başka-türlü-bulan-flowlar) |
| bir alanı içine yazılanla bulan bir flow                    | [içinde ne olduğunu denetleyin](#başka-türlü-bulan-flowlar)               |
| Android'de ya da iOS'ta bir panelin örttüğüne dokunan flow  | [paneli kapatın ya da içinde işlem yapın](#başka-türlü-bulan-flowlar)     |
| 4'ten çok cihaz açan bir oturum                             | [en çok 4 tanesini tutun](#artık-reddedilenler)                           |
| birden çok ekibin iPhone profilleri                         | [ekibi adlandırın](#artık-reddedilenler)                                  |
| projesinin kökünün altında başlatılan bir sunucu            | [onu kökte başlatın](#artık-reddedilenler)                                |
| listelenmiş bir sır tutan, dışa aktarılan bir flow          | [onu `${SECRET_1}` olarak yazın](#artık-reddedilenler)                    |
| kimsenin soru yanıtlamadığı bir sunucu                      | [artık neyin sorduğuna bakın](#yeni-sorular)                              |
| token'larını sayan bir istemci                              | [katalog daha büyük](#katalog)                                            |
| `.flow` dosyaları, kütüphane, araçların adları              | [hiçbir şey](#aynı-kalanlar)                                              |

## Kapı 3 ile çıkar

Performans kapısının üçüncü bir sonucu var. Karar veremediği bir değişiklik (`noisy`, `few-samples`, `refused`, `steps-changed` ya da ne baseline ne bütçe) 3 ile çıkar; `appdyno perf compare` ve `perf why` önceden 1 ile çıkıyordu. Bir gerileme ya da aşılan bir bütçe yine 1, gerileme yoksa 0 ile çıkar; herhangi bir yerdeki gerileme kazanır.

- `appdyno test --measure`, kapı ne derse desin 0 ile çıkmak yerine kapıya göre çıkar: yavaş dediği bir dosya için 1, karar veremediği biri için 3. Baseline'ından önceki ilk ölçülen çalıştırma 3 ile çıkar. `appdyno test merge` de aynı biçimde çıkar.
- Meşgul bir host'un ölçülmesini engellediği, ölçülecek bir dosya çalıştırılmaz ve 3 ile çıkar.
- `perf budget`, adsız adımları baseline'ından bu yana yer değiştiren bir flow için 3 ile çıkar; `appdyno measure --gate` kapı nasıl çıkıyorsa öyle çıkar.
- JUnit, karar verilemeyen bir dosyayı `<skipped message="inconclusive: …">` olarak yazar; kapının geçirmediği ölçülen bir dosyanın kendine ait bir vakası olur: `<file> (measure)`.

`!= 0` denetimi çalışmayı sürdürür. `== 1` denetimi ise karar verilemeyen bir değişikliği kaçırır: `3`'ü de sınayın ya da kapıya, 3 ile çıkacağı yerde 1 ile çıkan `--inconclusive fail`'i veya 0 ile çıkan `--inconclusive pass`'i verin. Bu seçenek yalnızca çıkış kodunu değiştirir, kapının metnini asla. [Kapı nasıl karar verir](performance.tr.md#kapı-nasıl-karar-verir), her sonucun ne demek olduğunu ve neyin karar verdireceğini söyler.

## Başka türlü bulan flow'lar

- Safari'de ya da Chrome'da bir web sayfasının başlığı artık `heading`'dir, önceden `text`'ti: birini `role=text` ile bulan bir flow onu artık bulamaz. Onu yalnızca metniyle ya da `role=heading` ile bulun.
- Yalnızca yer tutucusuyla adlanan bir alan dolunca da o adı korur; bu yüzden bir seçicinin `text`'i onu o adla bulur, içine yazılanla artık bulmaz: içinde ne olduğunu `check_element` `check: text`, `equals` ile okur.
- Android'de, uygulamanın üstüne çizilmiş bir view'inin altında tamamen kalan bir öğe, arama sonuçlarının üstünde açık tutulan bir player gibi, artık okunmaz ve bulunmaz: bir flow'un ona dokunuşu o view'e gidiyordu, artık neyin örttüğü söylenerek reddedilir. View'i kapatın ya da içinde işlem yapın. Cihazdaki ajan, daha eski bir protokolünki gibi ilk çağrıda değiştirilir.
- 1.4.1'den beri iOS'ta da, uygulamanın üstünde tutulan bir panelin altında kalan ve resimde hiçbir şeyi görünmeyen bir satır artık okunmaz ve bulunmaz; bir flow'un ona dokunuşu da aynı biçimde reddedilir. Panelin kendi sözcüklerinin altındaki bir satır yine okunur.

## Artık reddedilenler

- Bir oturum en çok 4 cihaz tutar: beşinci bir `use_device`, tutulanlar sayılarak `INVALID_ARGUMENT` ile reddedilir; 1.3 istendiği kadar cihaz açıyordu.
- Xcode birden çok ekibin profillerini tuttuğunda iPhone runner'ı artık aralarından seçilen biriyle imzalanmaz: ekibi `signing: { team }` ile, `APPDYNO_IOS_TEAM` ile ya da onu saklayan `appdyno ios team <id>` ile adlandırın. Adımlar [Bir ekiple imzalamak](iphone.tr.md#bir-ekiple-imzalamak) bölümünde.
- Ayrıştırılamayan bir `budgets.json` ölçülen bir flow'u başarısız kılar.
- `run_flow` `export`, listelenmiş bir sırrı olduğu gibi tutan bir flow'u, adımını ve `SECRET_1`'i söyleyerek reddeder: onu `secret SECRET_1` ile `${SECRET_1}` olarak yazın.
- `transfer_files` `push`, `manage_app` `install`, `read_logs` `symbols` ve bir `dsym` yalnızca bir aracın okuduğu yerden ya da `~/Library/Developer/Xcode`'dan, bir paket ise `~/Downloads`'dan da okur: başka bir klasördeki bir paket `POLICY_DENIED` ile reddedilir; onu projeye taşıyın ya da klasörünü `--allow-write` ile verin. `compare_performance`, yol olan bir `app`, `scenario` ya da `deviceClass`'ı reddeder.
- Bir araç çağrısının `run_flow`'u bir flow'u ve onun getirdiği her dosyayı yalnızca bir aracın okuduğu klasörlerde, gerçek yoluyla okur: sunucunun çalıştığı klasör, durum klasöründe araçların yaptıkları için ayrılmış klasörler ve `--allow-write` klasörleri. `.git`'i ya da `.appdyno`'su kendisinden yukarıda olan bir projenin alt klasöründe başlatılan bir sunucu, projenin `.appdyno/test.json`'u ya da bir `_setup.flow` o alt klasörün yukarısındaysa flow'larını `POLICY_DENIED` ile reddeder: onu projenin kökünde başlatın ya da kökü `--allow-write` ile verin. Bir komut satırı, `runTests`, `replay` ve Mac uygulamasının Measure Journey'si, eskisi gibi adlandırdıkları yerden okur.
- Kapı bir flow'un ölçülen adımlarını baseline'ınınkilerle karşılaştırır. `as=` ile adlandırılmış, eylemi değişen ya da artık olmayan bir adım adıyla reddedilir. Yer değiştiren adsız adımlar flow için bir kez söylenir: `steps-changed`, 3 ile çıkar. `perf baseline`, adımlarını sürdürmeyeceği bir çalıştırmayı eklemez. 1.4.0'dan önce tutulmuş bir baseline denetlenmez.
- Bir sistem uyarısı açıkken uyarının altına bir dokunuş, yazma ve cihazın kendi düğmeleri dışındaki her tuş, hiçbir şey gönderilmeden, uyarının metni ve düğmeleri söylenerek `NOT_FOUND` ile reddedilir; önceden iOS'ta XCTest önce uyarının iptal ya da varsayılan düğmesine dokunuyordu. Uyarıyı önce `answer_alert` ile ya da uyarının kendisine dokunarak yanıtlayın; bir flow onu `alert allow` ya da `alert deny` ile yanıtlar. iOS runner'ı, daha eski bir protokolünki gibi ilk çağrıda değiştirilir.

## Artık başka türlü yanıtlananlar

- Safari'de ya da Chrome'da bir web sayfası paragraflar olarak okunur: bir bloğun metinleri ve bağlantıları tek satırdır, her bağlantı ref'iyle.
- `capture_network` `stop`, okumalarının verdiği bütün listeyle yanıt vermek yerine neyin bittiğini, yakalamanın kaç istek gördüğünü ve listesinin nereye gittiğini, hâlâ sürenlerle birlikte söyler. Yalnızca stop'ta okunan bir trace ve bir paket trace'i onları yine orada listeler.
- Açılmayan bir cihaz dosyalarını başarısız değil, çalışmamış bırakır: satır `NOT RUN` okunur, sayılar `, 2 not run` ile biter, karar `because: 2 not run` ile FAIL olur.
- Bir Android telefon bir oturumdan sonra appdyno'dan hiçbir şey tutmaz: başka bir host kullanmıyorsa ajanı durdurulur ve `/data/local/tmp/appdyno` silinir. Sonraki oturumun ilk çağrısı HyperOS'ta yaklaşık 6 s daha uzun sürer. `APPDYNO_KEEP_AGENT=1` onu tutar; emulator'lar zaten tutar.
- Android 13 ve sonrasındaki bir emulator'da `set_device` `network` `slow`, bir telefondaki gibi Android'in kendi indirme sınırıdır, 30 kB/s; gecikme eklemez, yüklemeler tam hızda kalır: emulator 36.5'ten beri konsolun hızı yalnızca mobil ağa ulaşıyordu, Wi-Fi'ye asla.
- `{lane}` ya da `{serial}` tutan bir `--param` veya `--env-file` değerinde bunlar her çalıştırmada yerine konur; paralel bir çalıştırmanın dışında `{lane}` 1'dir.
- Bir araç çağrısının okuyamayacağı bir dosya, orada olsun ya da olmasın `POLICY_DENIED` ile reddedilir; önceden orada olmayan bir dosya `NOT_FOUND` idi.
- Bir çağrının kendisinin verdiği, bir seçicinin metni ya da bir bağlantı gibi listelenmiş bir sır, yanıtında ve reddinde `•••` olur.

## Yeni sorular

Bunlar önce kişiye sorar; soruyu pencere, istemci ya da Mac uygulaması sorar. Kimseye sorulamayan yerde reddedilirler. `--locked` ile başlatılmış bir sunucu her birini sormadan reddeder.

- `set_device` `certificate`, her seferinde.
- `manage_app` `reset_permission` ve `fresh: true` ile `manage_app install`, `manage_app uninstall`'ın sorduğu gibi.
- `value: null` ile bir anahtarı silen `transfer_files` `prefs`.
- GET, HEAD ya da OPTIONS dışında bir yöntemle `capture_network` `send`; `--allow-urls` adresini tutmuyorsa.
- `manage_simulator` `download` ve önce indirdiği yerde `name: android` ile `create`; Google'dan neyin geleceğini, boyutunu ve Google'ın Android SDK License Agreement'ını adlandırarak.
- Bir `.aab` ya da `.apks` ile ilk `manage_app install`, bundletool'u indirmeden önce.
- MCP üzerinden bir flow'un `fresh clear`'ı.

Bu Mac'te stdio üzerinden başlatılan ve elicitation bildirmeyen bir istemci artık hemen reddedilmez: soruyu cihazın canlı penceresi gösterir ve çağrı 45 s içinde yanıt verir. Hepsi [Önce kişiye sorulanlar](../reference/tools.tr.md#önce-kişiye-sorulanlar) bölümünde; `--locked` [Sunucu seçenekleri](../reference/cli.tr.md#sunucu-seçenekleri) bölümünde, [CI'da ya da paylaşılan bir Mac'te](clients.tr.md#cida-ya-da-paylaşılan-bir-macte) bölümü de onu orada önerir.

## Katalog

Bir istemcinin her oturumda okuduğu katalog 36.846 karakterdir, 1.3.10'da 26.838 idi: 1.4 hiçbir araç eklemedi. Yer yukarıdaki parametreler ve eylemlerin; 1.4.2'den beri her araç ortak argümanlarının, 1.6.2'den beri de her argümanın ne olduğunu söyler. Aynısını daha az sözle söyleyen ve `debug_app`'i ekleyen 1.7.0'dan önce 46.690'dı. Token'larını sayan bir istemci yalnızca kullandığı grupları listeletebilir, örneğin `appdyno mcp --toolsets core,network,perf`: her grubun boyutu [Yalnızca bazı araçları listelemek](../reference/tools.tr.md#yalnızca-bazı-araçları-listelemek) bölümünde.

## Aynı kalanlar

- Araçların adları, komutları ve 1.3'te olan her argüman.
- `.flow` dosyaları: 1.3 ile kaydedilmiş bir flow, `role=text` ile bulunan bir web başlığı ve içine yazılanla bulunan bir alan dışında 1.4'te de oynatılır.
- `appdyno test`, seçenekleri ve raporu; yalnızca ölçülen bir çalıştırmanın çıkış kodu kapıya uyar.
- Kütüphane: `appdyno/device` ve `connect` yalnızca çağrılar, seçenekler ve tipler kazandı.
- Cihazlar, Mac uygulaması ve durum klasörü: yeniden kurulacak bir şey yok.
