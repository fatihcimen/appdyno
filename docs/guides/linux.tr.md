# Bir Android uygulamasını Linux'tan test etmek

[English](linux.md)

appdyno'yu Linux'ta bir Android emulator'ını kullanmak için kurun: MCP sunucusu, komut satırı ve TypeScript kütüphanesi.

iOS cihazları, canlı pencere, hub ve Mac uygulaması bir Mac ister. Linux'ta her biri tek satırla reddedilir, örneğin `iOS devices need a Mac; this host is Linux`. [Buluttaki bir iPhone](cloud-phones.tr.md) ise Mac istemez.

## Kurun

1. Node 22 ya da üstünü, sonra appdyno'yu kurun:

   ```sh
   npm install -g appdyno
   ```

2. Android SDK'yı kurun ve `ANDROID_HOME` değerini klasörüne ayarlayın. O yoksa appdyno, Android Studio'nun `~/Android/Sdk` klasörüne bakar. Yalnızca `adb` isterseniz bu komut onu indirir, yalnızca x86-64'te:

   ```sh
   appdyno tools install adb --accept-license
   ```

3. Bir emulator için üç şeye daha bakın:
   - **KVM.** `/dev/kvm` sizin okuyup yazabileceğiniz bir dosya olmalı. Firmware'de sanallaştırmayı açın, kendinizi `/dev/kvm` dosyasının sahibi olan gruba, çoğunlukla `kvm`, ekleyin ve yeniden oturum açın.
   - **PulseAudio'nun kütüphanesi.** Emulator `libpulse.so.0` olmadan, `-no-audio` ile bile, hemen kapanır. Ubuntu'da: `sudo apt-get install libpulse0`.
   - **Tek bir AVD klasörü.** `avdmanager` bir AVD'yi emulator'ın bakmadığı bir yerde yapabilir. İkisi için de `ANDROID_AVD_HOME` ayarlayın, AVD'yi yapın ve `emulator -list-avds` onu listeliyor mu bakın.

4. Neyin eksik kaldığını appdyno'ya sorun:

   ```sh
   appdyno doctor
   ```

Sonra sunucuyu kodlama ajanınıza Mac'teki gibi ekleyin: [İstemci bağlamak](clients.tr.md). GitHub Actions için [GitHub Actions'ta mobil regresyon testleri](flows-ci.tr.md) sayfasını izleyin.

## Neyi nerede tutar

| ne           | klasör                    | o yoksa                  |
| ------------ | ------------------------- | ------------------------ |
| durum        | `$XDG_STATE_HOME/appdyno` | `~/.local/state/appdyno` |
| indirdikleri | `$XDG_CACHE_HOME/appdyno` | `~/.cache/appdyno`       |

Sisteminizin üç programını kullanır. `unzip` indirileni açar ve bir APK'nın kimliğini okur, `zip` paylaşılacak bir test çalıştırmasını paketler, `xdg-open` da `--open` için bir sayfayı açar. `ask_person` aracının sorduğu, terminalde bir satırdır.

## Neyle denendi

GitHub'ın Ubuntu 24.04 ve 26.04 runner'ları, x86-64 üzerinde, her birinde KVM altında bir API 34 emulator'ı ile. Başka bir dağıtım ya da işlemci denenmedi, USB'ye bağlı bir telefon da denenmedi. [Linux'un reddettikleri](../reference/tools.tr.md#linux-hostta) her aracı listeler.
