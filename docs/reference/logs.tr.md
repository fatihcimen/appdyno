# Uygulama logları, crash'ler ve bildirimler

[English](logs.md)

`read_logs` her cihazda ne döndürür, nasıl süzülür ve bir release build'in crash'ine adlar nasıl konur.

```sh
appdyno read-logs
appdyno read-logs --contains "checkout" --since 5m --level warn
appdyno read-logs --source crashes
```

`since` verilmezse son işlemin başladığı andan okur; bu yüzden bir dokunuşun tetiklediği de içindedir. Sırlar gizlenir.

## Loglar ve crash'ler

### Hangi log okunur

| cihaz     | ne okur                                                                                                                                            |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android   | uygulamanın sürecinin ve en son ölen sürecin logcat'i                                                                                              |
| simulator | simulator'ın logu. `debug` altında uygulamanın kendi satırları, Apple'ın çatılarının ise yalnızca hataları                                         |
| iPhone    | oturumun ilk `launch_app` ya da `read_logs` çağrısından itibaren uygulamanın satırları. Uygulamanın public işaretlemediği metin `<private>` okunur |

Bir iPhone'da log izlenmeye başlamadan öncesi okunamaz. Bir uygulamanın ilk satırlarını almak için onu `launch_app` ile başlatın.

Orada info ve debug satırları başta izlenmez, çünkü bunlar için izlenen bir uygulama birkaç kat yavaş çalışır. Onları o andan itibaren almak için `--level debug` ile okuyun: uygulama, bir akış koşana ya da böyle son okumadan iki dakika sonrasına kadar yavaştır ve yanıt bunu söyler. Varsayılan düzeydeki satırlar, `NSLog` satırları, error'lar ve fault'lar her zaman oradadır.

### Satırlar nasıl gösterilir

Gün ve süreç gibi her satırın yinelediği, ilk satırın altında bir kez söylenir. Logun aynı etiket, düzey ve sözcüklerle yinelediği bir satır, ilk geldiği yerde, sayısı ve son geldiği zamanla bir kez yazılır. Bir yığın izi (stack trace) hiç katlanmaz.

```
12:31:10.703 4250 E MESA: Failed to open rendernode: No such file or directory ×84, last 12:33:38.542
```

`limit` gösterilen satırları sayar; bu yüzden bu 84 satır tek satırdır ve en son gelenler tutulur. Birkaç satırlık bir mesaj bütün tutulur; `limit` hiçbirini ortasından kesmez.

Satırların hepsi sığmıyorsa uygulamanın kendi satırları kalır, önce bir iPhone'un ağ kütüphanesi ya da bir Android telefonun grafikleri gibi sistem kütüphanelerinin satırları çıkar. İlk satır ikisini de sayar: `3 older lines and 11 lines of the system's libraries left out`. `contains` ve daha büyük bir `limit` onları geri getirir.

### Süzme: `contains` ve `since`

`contains`, büyük küçük harfe bakmadan sözcüklerini içeren satırları tutar. `since` bir zaman ya da ne kadar önce olduğudur: `30s`, `5m`, `2h`.

### Crash'ler

`source: crashes` uygulamanın crash'lerini listeler: en yenisini yığınının başı ve bütün raporunun yoluyla, daha eskilerin her birini de dosyasıyla birlikte bir satırda. Bir raporun dosyası yalnızca o crash'i tutar. Android'deki bir crash için onu appdyno bir kez yapar ve bir uygulamanın her cihazdan en yeni 20'sini saklar.

| cihaz     | ne okur                                                                                                         |
| --------- | --------------------------------------------------------------------------------------------------------------- |
| Android   | crash'ler, ANR'ler ve nedeniyle her çıkış, `SIGNALED status 9` gibi. Sonlandırılan bir uygulama çökmüş değildir |
| simulator | o simulator için bu Mac'in DiagnosticReports'u                                                                  |
| iPhone    | o uygulama için telefonun crash raporları ve bellek yüzünden sonlandırılıp sonlandırılmadığı                    |

macOS bir uygulamanın aynı crash'inden günde yaklaşık 25 rapor saklar, sonrasını yazmaz. Bir simulator uygulamasının bu sınırdan sonraki crash'i de zamanı ve nedeniyle burada yer alır: appdyno bunları bu Mac'in logundan okur. Dosyası ve stack'i yoktur.

Bellek yüzünden sonlandırılan bir iPhone uygulaması crash raporu bırakmaz. iOS kendi raporunu yazdıysa yanıt bunu söyler: `killed for memory: per-process-limit, 3072 MB, in front`. iOS bunu her seferinde yazmaz.

### Bir release build için semboller

Bir release build'in yığınında adların yerinde adresler vardır. `symbols` adları geri koyar:

| platform | `symbols` ile verin                                                                              |
| -------- | ------------------------------------------------------------------------------------------------ |
| iOS      | `.dSYM`'i ya da onu tutan bir klasörü                                                            |
| Android  | sembolleri duran kitaplıkların klasörünü, build'in `merged_native_libs/.../out/lib` klasörü gibi |

Aynı build olmalıdır. Değilse yanıt hangi build kimliğini istediğini ve hangisini bulduğunu söyler.

Android, art arda gelen crash'lerden az rapor saklar. Bir crash rapor bırakmadıysa yanıt bunu söyler.

### Bildirimler

`source: notifications`, Android'de uygulamanın gönderdiği ve hâlâ gösterdiği bildirimleri listeler: zaman, kanal, önem, başlık ve metin. `contains` ve `limit` daraltır. Yalnızca test edilen uygulamanınkiler okunur.

```
1 notification of dev.appdyno.fixture from the notification manager's dump
dismissed ones are not kept: Android keeps them only with notification history on, a setting of the person
shown 2026-11-21T16:55:42.402Z fixture_orders importance 3: "Order shipped" Box #42 arrives tomorrow
```

Bir simulator'da ve bir iPhone'da okunacak böyle bir liste yoktur. Bir flow'da `notification contains=` adımı birini bekler: [Flow dosyaları](flow-files.tr.md#bakan-ve-bekleyen-adımlar).
