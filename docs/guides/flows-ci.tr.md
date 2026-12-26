# GitHub Actions'ta mobil regresyon testleri: kaydet, oynat, raporla

[English](flows-ci.md)

Ajanınızın kaydettiği flow'ları her pull request'te bir Android emulator'ında ya da iOS simulator'ında çalıştırın, sonucu tek raporda okuyun.

Önce kendi makinenizde geçen bir flow gerekir: nasıl kaydedileceğini [Flow'lar](flows.tr.md) anlatır. Onu uygulamanın deposunda, örneğin `flows/` içinde tutun.

## Bir işin çalıştırdığı komut

```sh
npx -y appdyno test flows/ --device emulator-5554 --artifacts report
```

Her dosyayı sırayla çalıştırır, bir hatadan sonra devam eder ve `report/` içinde tek bir rapor bırakır:

| dosya         | ne işe yarar                                                                       |
| ------------- | ---------------------------------------------------------------------------------- |
| `verdict.txt` | karar, neyin başarısız olduğu ve başarısız her dosyayı tek başına çalıştıran komut |
| `index.html`  | bütün çalıştırma tek sayfada, resimleriyle                                         |
| `junit.xml`   | CI'ınızın kendi test görünümü                                                      |
| `pr.md`       | pull request'e yazılacak metin                                                     |

İşin sonucu çıkış kodudur:

| çıkış | anlamı                                                                            |
| ----- | --------------------------------------------------------------------------------- |
| 0     | bütün dosyalar geçti                                                              |
| 1     | bir dosya başarısız oldu ya da çalıştırılacak bir şey yoktu                       |
| 2     | komut ya da dosyaları okunamadı                                                   |
| 3     | `--measure` ile: hiçbir şey başarısız olmadı, performans kapısı da karar veremedi |

Bir GitHub Actions işinde başarısız her adım ayrıca, flow dosyasındaki satırında, annotation olarak yazdırılır.

## Android

Android emulator'ları GitHub'ın x86-64 Linux runner'ında çalışır. Bu workflow'u kopyalayın; kendi derleme adımınızı, APK'nızın yolunu ve flow klasörünüzü yazın:

```yaml
name: android-flows
on: [pull_request]
permissions:
  contents: read
jobs:
  flows:
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    env:
      IMAGE: system-images;android-34;default;x86_64
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version: 22
      # emulator için KVM ve QEMU'sunun onsuz açılmadığı PulseAudio kütüphanesi
      - run: |
          echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules
          sudo udevadm control --reload-rules
          sudo udevadm trigger --name-match=kvm
          sudo apt-get update -qq && sudo apt-get install -y -qq libpulse0
      # avdmanager ile emulator için tek bir AVD klasörü: ikisi de varsayılan olarak başka yerlere bakar
      - run: |
          for d in cmdline-tools/latest/bin platform-tools emulator; do echo "$ANDROID_HOME/$d" >>"$GITHUB_PATH"; done
          echo "ANDROID_AVD_HOME=$RUNNER_TEMP/avd" >>"$GITHUB_ENV"
          mkdir -p "$RUNNER_TEMP/avd"
      - run: |
          yes | sdkmanager --install emulator "$IMAGE" >/dev/null
          echo no | avdmanager create avd --name ci --package "$IMAGE" --device pixel_6
          nohup emulator -avd ci -port 5554 -no-window -no-audio -no-boot-anim -no-snapshot \
            -gpu swiftshader_indirect >"$RUNNER_TEMP/emulator.log" 2>&1 &
          until [ "$(timeout 10 adb -s emulator-5554 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do
            sleep 5
          done
      - run: adb -s emulator-5554 install -r -g app/build/outputs/apk/debug/app-debug.apk
      - run: npx -y appdyno test flows/ --device emulator-5554 --artifacts report
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        if: ${{ !cancelled() }}
        with:
          name: flows
          path: report
```

- Bunlar bu deponun kendi Android işinin adımlarıdır, onun uygulamasının yerinde sizinki vardır. Ubuntu 24.04 ve 26.04 üzerinde bir API 34 emulator'ı ile denendi, başka bir runner'da denenmedi.
- `macos-latest` arm64'tür ve Android emulator'ı çalıştıramaz.
- İmajda Google'ın hiçbir uygulaması yoktur. Bir flow birini istiyorsa `default` yerine `google_apis` yazın: onun arama uygulaması bir runner'da arka planda çökmüştü.
- Emulator başlamıyorsa `appdyno doctor --serial emulator-5554` makinede neyin eksik olduğunu söyler.
- Her action commit'iyle sabitlenmiştir, böylece yeri değişen bir tag çalışanı değiştiremez.

## iOS

iOS simulator'ları macOS runner'ı ister. [`perf-gate.yml`](../examples/perf-gate.yml) bütün bir iştir: bir simulator yapar, pull request'in tabanını ve ucunu derler, flow'u ikisinde de çalıştırır ve bir adım yavaşladıysa başarısız olur.

`macos-latest` üzerinde Xcode 26.6 ve iOS 26.5'teki bir iPhone 17 simulator'ı ile çalıştı. Değişmemiş bir pull request geçti, yavaşlamış olanı kaldı. Kapının çıkış kodunu okuyan iki adım sonradan eklendi ve henüz bir runner'da çalışmadı.

Gerçek telefonlarda, Linux runner'ından da çalıştırmak için [Buluttaki gerçek telefonlar](cloud-phones.tr.md#github-actionsta) sayfasını okuyun.

## Raporu saklayın

Klasörü, çalıştırma geçse de geçmese de yükleyin:

```yaml
- uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
  if: ${{ !cancelled() }}
  with:
    name: flows
    path: report
```

appdyno kendisi hiçbir şey göndermez ve yüklemez. `report/pr.md` metnini kendi adımınızla yazın. Fork'tan gelen bir pull request yorum yazamayan bir token alır; orada metin yalnızca artifact'te kalır.

GitHub'ın code scanning özelliği için `--sarif appdyno.sarif` ekleyin ve [o dosyayı yükleyin](../reference/flow-runs.tr.md#code-scanning).

## Kararlı olsun

| sorun                                          | çözüm                                                                                                                                                                |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| bir test öncekinin bıraktığına bağlı           | flow'da `fresh stop` ya da `fresh clear`: [Setup ve teardown](../reference/flow-files.tr.md#setup-ve-teardown)                                                       |
| CI'da olmayan bir sunucu                       | bir kez `--record-network`, sonra işte `--replay-network`: [kaydedilmiş ağ](../reference/flow-network.tr.md#bir-çalıştırmanın-ağı-kaydedilmiş-ve-yeniden-oynatılmış) |
| kötü bir ağda ayakta kalması gereken bir ekran | `--scenarios offline,slow` her dosyayı her birinde bir kez çalıştırır: [Senaryolar](../reference/flow-network.tr.md#senaryolar)                                      |
| ara sıra gelen bir hata                        | `--retries 1` onu flaky olarak işaretler, `--fail-on-flaky` onda başarısız olur: [Yeniden denemeler](../reference/flow-runs.tr.md#yeniden-denemeler)                 |
| açıklayamadığınız bir hata                     | `--video on-failure` onun videosunu saklar                                                                                                                           |

## Hızlı olsun

Dosyaları birkaç işe bölün, sonra klasörlerini tek bir kararda birleştirin:

```sh
appdyno test flows/ --shard 2/4 --artifacts part-2             # dört işin her birinde, kendi numarasıyla
appdyno test merge part-1 part-2 part-3 part-4 --out report    # son işte, dört klasör indirildikten sonra
```

Bir parça başarısızsa ya da eksikse son iş de başarısız olur. `report/timings.json` bırakır: onu sonraki çalıştırmanın işlerine `--timings timings.json` ile verin, parçalar birbirine yakın sürer. Kurallar [Bir çalıştırmayı bölmek](../reference/flow-runs.tr.md#bir-çalıştırmayı-ci-işlerine-bölmek) bölümünde.

Birkaç cihazlı bir makinede `--parallel` dosyaları aynı anda çalıştırır: [Lane'lerde çalıştırmak](../reference/flow-runs.tr.md#lanelerde-çalıştırmak).

## Sırada ne var

- [Performansı ölçmek](performance.tr.md): uygulamayı yavaşlatan bir pull request'i durdurun.
- [Erişilebilirlik baseline'ı](accessibility-baseline.tr.md): erişilebilirlik sorunu ekleyen birini durdurun.
- [Bir uygulamanın ağını bilerek bozmak](network-faults.tr.md): her flow'u başarısız bir istekle çalıştırın.
