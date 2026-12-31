# Hızlı başlangıç: beş dakikada ajanınız iOS simulator'ını kullansın

[English](quick-start.md)

Kod ajanınız beş dakika sonra bir iOS simulator'ında (simülatör) bir uygulamayı kullanıyor olacak.

Node 22 ya da daha yenisi kurulu bir Mac, Xcode ve bir MCP istemcisi, yani ajanınızla konuştuğunuz uygulama gerekir.

Başka bir cihaz için [Android emulator'ından](guides/android-emulator.tr.md), [iPhone'dan](guides/iphone.tr.md) ya da [Android telefondan](guides/android-phone.tr.md) başlayın.

## 1. appdyno'yu istemcinize ekleyin

```sh
npx -y appdyno install
```

Bu Mac'te bulduğu istemcileri listeler ve kendini eklemeden önce sorar: hepsi için Return'e basın. Ardından istemciyi kapatıp yeniden açın: çoğu, sunucu listesini yalnızca açılırken okur.

## 2. Bir simulator açın

Xcode'un Simulator uygulamasını açın, ana ekranı bekleyin ve appdyno'nun onu gördüğüne bakın:

```sh
npx -y appdyno devices
```

Çalışan bir simulator'ın satırında kimliği, `booted` sözcüğü ve adı yazar.

## 3. Bir şey isteyin

İstemcinizde:

> Simulator'da Ayarlar'ı aç, Genel'e, sonra Hakkında'ya dokun ve iOS sürümünü söyle.

En uzun süren ilk çağrıdır, çünkü appdyno simulator için yardımcısını indirir: 1 MB'tan küçüktür ve bir kez iner.

Ajanınız artık appdyno'nun araçlarını çağırıyor. Her dokunuş, açtığı ekranla yanıt verir; ajan ne yaptığını yeniden sormadan görür. Bu gerçek bir yanıttır, bir Android emulator'ındaki Wikipedia'dan:

```text
tapped @ui1z "Skip"
foreground: org.wikipedia
30 elements: ref role "label" x,y flags; 12 folded in, by selector
@dhzr tappable "Home" 100,2232 selected
@bi2r tappable "Saved" 321,2232 clickable
@p9j6 tappable "Search" 541,2232 clickable
```

## 4. Kendi uygulamanızda deneyin

Uygulamanızı simulator'a her zamanki gibi kurun, sonra isteyin:

> com.example.app uygulamasını aç, ödeme adımlarından geç ve neyin bozulduğunu söyle.

Elinizde bir uygulama yoksa `npx -y appdyno demo` [alışveriş örneğini](examples/shop/README.tr.md) kurar: ödemesinde, ajanın bulması için bir crash var.

## Çalışmazsa

```sh
npx -y appdyno doctor
```

Bu Mac'te neyin eksik olduğunu ve her birinin nasıl düzeltileceğini söyler. [Sorun giderme](guides/troubleshooting.tr.md) ekranınızdaki iletiye göre ilerler.

## Sonra

- [Ajanın yaptığını kaydedin](guides/flows.tr.md) ve model olmadan yeniden oynatın.
- [Başarısız olan bir isteği yakalayın](guides/network.tr.md) ya da onu kendiniz yanıtlayın.
- [Uygulamanız yavaşladı mı, öğrenin](guides/performance.tr.md).
