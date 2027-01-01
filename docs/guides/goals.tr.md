# Hedefler: çağrıları appdyno sıralasın

[English](goals.md)

Bir hedef, bütün bir işin gerektirdiği çağrıları ajanınıza sırasıyla, cihazınız ve uygulamanız için doldurulmuş olarak verir. Üç hedef var:

| hedef                  | sonunda elinizde ne olur                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| `reproduce_bug`        | hatayı yeniden üreten bir flow ve kanıtlarıyla paylaşılacak bir sayfa                     |
| `check_slowdown`       | bir değişikliğin açılışı, kaydırmayı ya da bir flow'u yavaşlatıp yavaşlatmadığının kararı |
| `make_regression_test` | son değiştiğinden beri iki kez geçmiş bir flow ve CI için komutu                          |

## Birini isteyin

MCP prompt'larını gösteren bir istemcide hedefi appdyno altından seçin. Başka bir istemcide aynı metni yazdırıp ajanınıza yapıştırın:

```sh
appdyno goal reproduce_bug --device emulator-5554
appdyno goal check_slowdown --measure launch --app com.example.shop
appdyno goal make_regression_test --flow flows/checkout.flow
```

`check_slowdown` `measure` ister: `launch`, `scroll` ya da bir `.flow` dosyası. `make_regression_test` `flow` ister. `device` verilmezse hedef, kullanılan cihazda açılır.

Mac uygulamasında Testler'i açın: [Hub'daki testler](../reference/mirror.tr.md#testler). Orada `check_slowdown`, dosyalarını verdiğiniz iki derlemeyi de kendisi kurar.

## Devam edin ya da yeniden başlayın

Aynı hedefi yeniden isterseniz kaldığı yerden sürer: biten adımları işaretlidir. Bir cihazda aynı anda bir hedef açıktır; başka birini istemek hangisinin açık olduğunu söyler. Açık olanı kapatıp yenisini başlatmak için `new`'i `yes` yapın, komut satırında `--new` verin. Mac uygulamasında bütün adımları biten bir hedef, yeniden açtığınızda baştan başlar.

Bir adım, bıraktığı şey gerçekten orada olduğunda biter: çalışan bir flight recorder, flow olarak okunan bir `repro.flow`, flow son değiştiğinden beri iki geçiş. Yalnızca bir kişiye ait olan adım, örneğin CI komutunu almak, onun sözüyle biter.

## Sonuçlar nerede

Projenizde, hedefin başladığı zamanın adıyla: `appdyno-repro`, `appdyno-perf` ya da `appdyno-test`. Sunucu projeye yazamıyorsa durum klasöründedir.

`reproduce_bug` bir rapor sayfası ve onun `run.json`'uyla biter: bkz. [Kanıt](evidence.tr.md). `check_slowdown` projenin `.appdyno/perf` klasöründeki ya da `APPDYNO_PERF_DIR`'in gösterdiği yerdeki baseline'larla karşılaştırır.

## Daha az araçlı bir sunucuda

`--toolsets` ile başlatılan bir sunucu, bir hedefi yalnızca araçları varsa sunar:

- `reproduce_bug`: `core`, `device`, `evidence`, `network`
- `check_slowdown`: `device`, `evidence`, `perf`
- `make_regression_test`: `core`, `device`, `evidence`

Bir adım, sizin cihaz türünüzde kaydedilmiş bir çalıştırması yoksa bunu söyler: "supported, not yet run on an iPhone". Çalıştırmalar [Araçlar nasıl test edildi](../reference/tools-tested.tr.md) sayfasındadır.
