# CI'da performans kapısı: uygulamayı yavaşlatan pull request'i durdurun

[English](performance-ci.md)

Bir flow'u hem eski hem yeni kodda ölçen ve bir adım yavaşladığında başarısız olan tek bir GitHub Actions işini kopyalayın.

Başlamadan önce Mac'inizde geçen bir flow gerekir: bkz. [Flow'lar](flows.tr.md).

## Kurmak

1. [`perf-gate.yml`](../examples/perf-gate.yml) dosyasını `.github/workflows/perf-gate.yml` konumuna kopyalayın.
2. `env` altındaki değerleri ayarlayın: uygulama, flow, simulator ve uygulamanın nasıl derlendiği.
3. Bir pull request açın.

Flow'unuz bir bağlantı açıyorsa yeni bir simulator, bağlantının uygulamayı açıp açamayacağını bir kez sorar ve flow orada durur. İlk ölçülen çalıştırmadan önce yanıtlayın ya da ekrana düğmeleriyle ulaşın.

## İş ne yapar

İki build'i tek bir işte ölçer, çünkü başka bir makineden gelen baseline karşılaştırılamaz.

1. Eski kodu derler, baseline'da üç çalıştırma olana kadar flow'u ölçer ve bir [referans](../reference/perf.tr.md#neden-kötüleşti) saklar.
2. Pull request'i derler ve flow'u ölçer.
3. `appdyno perf why` karar verir ve bir gerilemenin nedenini arar.
4. `appdyno perf comment` yanıtı bir dosyaya yazar, iş de onu deponun kendi token'ıyla pull request'e gönderir.
5. İş bir gerilemede 1, karar veremediğinde 3 çıkış koduyla başarısız olur. Hangisi olduğunu yorum söyler.

Bir fork'tan gelen pull request yorum yazamayan bir token alır. Yorum o zaman işin artifact'lerindedir.

appdyno'nun kendisinin servisi ve token'ı yoktur, hiçbir şey göndermez.

## Bir runner'dan ne beklenir

- Sayılar o runner'a görelidir. İki build arasındaki değişikliği gösterirler, telefon hakkında bir şey söylemezler.
- Kiralık bir Mac runner'ı sanal makinedir ve appdyno yükünü okumaz. Sayılarda `host-load-unread` yazar, gürültüye kapı örneklerden karar verir.
- Kendi Mac'inizde yük altında görülen bir değişiklik `noisy` olur ve 3 ile çıkar: işi yeniden çalıştırın. Yeni bir simulator 3 dakika kadar meşgul olduğundan iş, ölçmeden önce yükün düşmesini bekler.
- Android için x86-64 emulator'lı bir Linux runner'ı kullanın. GitHub'ın arm64 Mac runner'ları emulator çalıştıramaz. Bkz. [GitHub'ın Linux runner'ında bir Android emulator'ı](../reference/ci.tr.md#githubın-linux-runnerında-bir-android-emulatorı).

## Neler çalıştı

İş GitHub'ın `macos-latest` runner'ında, Xcode 26.6 ve iOS 26.5'li bir iPhone 17 simulator'ıyla çalıştı. Kod değiştirmeyen bir pull request geçti, bir adımı yavaşlatan ise adımın adıyla başarısız oldu.

O zamandan beri son adımlar değişti: kapının çıkış kodunu saklıyor ve flow'un geçtiğini denetliyorlar. Bunlar bir Mac'te çalıştı; kodu okuyan iki adım henüz çalışmadı. İş sizde başarısız olursa lütfen bildirin.

## Başka yollar

- Yalnızca geçti ve kaldı bilen bir pipeline için `--inconclusive fail` 3'ü 1, `--inconclusive pass` 0 yapar.
- Bir sürüm için `--min-samples 5`, geçmek için sakin bir makinede yeterince örnek ister.
