# Performansı ölçmek: uygulamanız yavaşladı mı, görün

[English](performance.md)

Açılış süresini, kareleri, belleği ve CPU'yu cihazdan okuyun, saklayın ve bir değişikliğin uygulamayı yavaşlatıp yavaşlatmadığını görün.

Simulator'ın ve emulator'ın sayıları Mac'inize görelidir. Tek makinede iki build'i karşılaştırmak için iyidirler. Gerçek kare hızı, donmuş kareler, takılmalar ve enerji için telefon gerekir.

## İlk sayı

Ajanınıza sorun: "com.example.app ne kadar sürede açılıyor? 6 kez ölç." Komut satırında, `A` yerine uygulamanızın kimliğiyle:

```sh
appdyno measure-performance launch --app A --mode cold --repeats 6
```

Bir komut daha, bu cihazdaki bütün ölçümleri çalıştırır ve sonuçlardan bir sayfa yazar:

```sh
appdyno perf survey --app A
appdyno perf dashboard --open
```

Mac'inizden hiçbir şey çıkmaz. Hangi cihazda hangi ölçümlerin olduğu [Ne nerede çalışır](../reference/perf.tr.md#ne-nerede-çalışır) bölümündedir.

## Değişikliğim yavaşlattı mı?

Önce bir baseline saklayın. Üç çalıştırma ister, çünkü kapı uygulamanızın kendi kendine ne kadar oynadığını bilmelidir:

```sh
appdyno measure-performance launch --app A --mode cold --repeats 6   # üç kez
appdyno perf baseline --app A --scenario launch-cold --last 3
```

Sonra değişikliğinizi yapın, yeni build'i kurun, bir kez ölçüp karşılaştırın:

```sh
appdyno measure-performance launch --app A --mode cold --repeats 6
appdyno perf compare --app A --scenario launch-cold
```

Yanıtın ilk satırı karardır:

| karar          | çıkış | ne yapmalı                                                                                     |
| -------------- | ----- | ---------------------------------------------------------------------------------------------- |
| `PASS`         | 0     | hiçbir şey                                                                                     |
| `REGRESSION`   | 1     | nedenini sorun: `appdyno perf why --app A`                                                     |
| `INCONCLUSIVE` | 3     | satırın dediğini yapın; çoğu zaman daha sakin bir Mac'te ya da daha çok tekrarla yeniden ölçün |

Ajan bunu iki çağrıda yapar: `baseline: true` ile `measure_performance launch` üç çalıştırmayı ölçüp saklar, `compare_performance` karşılaştırır. Ya da `check_slowdown` hedefini isteyin: bkz. [Hedefler](goals.tr.md).

Baseline `.appdyno/perf/baselines/` içindedir. Ekibiniz aynısıyla karşılaştırsın diye commit edin.

Mac uygulamasında, Testler'deki **Uygulama Yavaşladı mı?** hepsini iki derlemenin dosyalarından yapar: bkz. [Hub'daki testler](../reference/mirror.tr.md#testler).

## Kapı nasıl karar verir

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/perf-gate.tr.dark.svg">
  <img src="../images/perf-gate.tr.svg" alt="Kapı nasıl karar verir: sırayla yedi soru, her biri bir kararla biter: new, refused, ok, few-samples, improvement, noisy ya da regression">
</picture>

Karar veremeyen bir kapı geçmiş sayılmaz, gerileme de değildir. Kurallar ve bütün nedenler [Kapı](../reference/perf.tr.md#kapı) bölümündedir.

## Nedenini bulmak

`appdyno perf why --app A`, `compare` gibi değerlendirir. Bir gerilemede cihazda yeniden ölçer ve uzayan açılış evresini, adımı ya da fonksiyonu söyler.

Eski build'i de görebilirse daha çoğunu söyler: o build kuruluyken, değişikliğinizden önce `appdyno perf reference --app A` çalıştırın. Bkz. [Neden kötüleşti](../reference/perf.tr.md#neden-kötüleşti).

## Uygulamadaki bir yolu ölçmek

Bir [flow](flows.tr.md) kaydedin ve her adımını ölçün:

```sh
appdyno test flows/login.flow --measure --device <id>   # üç kez, her biri 3 ile çıkar: henüz baseline yok
appdyno perf baseline --app A --scenario journey-flows-login --last 3
appdyno test flows/login.flow --measure --device <id>   # yavaşlamışsa 1 ile çıkar, adımı söyler
```

Senaryo, `journey-` ile flow'un yoludur; her `/` yerine `-` konur. Ayrıntısı [Ölçülen ve kapıyla denetlenen bir yolculuk](../reference/flow-runs.tr.md#ölçülen-ve-kapıyla-denetlenen-bir-yolculuk) bölümündedir.

## Kendi sınırınızı koymak

Bütçe baseline istemez. `.appdyno/perf/budgets.json` içinde:

```json
[{ "kind": "launch.ttid_ms", "max": 2000 }]
```

Ya da ajanınıza "cold launch'ı 200 ms'nin altında tut" deyin. Adı Android'de `launch.ttid_ms`, iPhone'da ve simulator'da `launch.until_ms`'tir.

## Bir seferde bir ölçüm

Bir Mac'te iki ölçüm birbirine yük olur, bu yüzden ikincisi birinciyi bekler: ajanda iki dakika, komut satırında 5 dakika ya da `--wait` ne verirse. Sonra yük altında okumak yerine `inconclusive: host busy` ile reddedilir.

Güvenebileceğiniz sayılar için Mac'teki meşgul işleri kapatın, telefonun soğumasını bekleyin ve her seferinde aynı cihazı kullanın.

## Sırada

- [Uygulamayı yavaşlatan bir pull request'i başarısız kılmak](performance-ci.tr.md)
- [Elinizdeki arayüz testlerini ölçmek](measure-your-tests.tr.md)
- [Performans başvurusu](../reference/perf.tr.md): her cihazda her ölçüm
