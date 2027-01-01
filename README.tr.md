<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo.dark.svg">
    <img src="docs/images/logo.svg" width="320" alt="appdyno">
  </picture>
</h1>

<p align="center">
  <b>Bir yapay zekâ ajanı iOS ve Android uygulamanızı kullansın, test etsin ve ölçsün.</b><br>
  Bir mobil hatayı yeniden üretin, nedenini ölçümlerle bulun ve aynı flow'u yeniden çalışan bir teste dönüştürün.<br>
  Açık kaynak bir MCP sunucusu, komut satırı aracı, TypeScript kütüphanesi ve Mac uygulaması: simulator'da, emulator'da ve gerçek telefonda.
</p>

<div align="center">

[English](README.md) · **Türkçe**

[![npm](https://img.shields.io/npm/v/appdyno)](https://www.npmjs.com/package/appdyno)
[![CI](https://github.com/fatihcimen/appdyno/actions/workflows/ci.yml/badge.svg)](https://github.com/fatihcimen/appdyno/actions/workflows/ci.yml)
[![Lisans: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![fatihcimen/appdyno MCP server](https://glama.ai/mcp/servers/fatihcimen/appdyno/badges/score.svg)](https://glama.ai/mcp/servers/fatihcimen/appdyno)

</div>

```sh
npx -y appdyno install     # appdyno'yu bu Mac'teki MCP istemcilerine ekler, hangilerine olduğunu sorar
```

Belgeler: **[appdyno.dev](https://appdyno.dev/tr/)**. [Hızlı başlangıç](https://appdyno.dev/tr/docs/quick-start/) ile başlayın ya da terminal gerektirmeyen [Mac uygulamasını](https://appdyno.dev/tr/docs/guides/mac-app/) kurun.

![Gerçek bir çalıştırma: bir MCP istemcisi, appdyno hub'ındaki bir iPhone simulator'ında alışveriş örneğinin ödemesinden geçiyor; sepete üç paket kahve çekirdeği koyup Place order'a geliyor, bu da uygulamayı çökertiyor. Her adım yapıldıkça hub'ın zaman çizgisinde yerini alıyor. Hub'ın altında çağrılardan çizilen bir şerit her çağrıyı sürdüğü süreyle sıralıyor ve yanıt uygulamanın öldüğünü son log satırıyla söylüyor: Fatal error: Index out of range](docs/images/checkout.webp)

<p align="center"><sub>Gerçek bir çalıştırma: çağrıları bir MCP istemcisi yapıyor, hub telefonu gösteriyor. Alttaki şerit o çağrılardan çiziliyor, her biri aldığı süreyle.</sub></p>

appdyno, yapay zekâ ile mobil uygulama testi için açık kaynak bir araçtır. Ajan ekranı öğeler halinde okur, dokunur, yazar ve kaydırır; her yanıt, ardından gelen ekranı gösterir. Her şey Mac'inizde çalışır; kendi bulutu da telemetrisi de yoktur.

## Hızlı başlangıç

Node 22 ya da daha yenisi kurulu bir Mac, iOS için Xcode, Android için `adb` gerekir. Android [Linux'tan da](https://appdyno.dev/tr/docs/guides/linux/) kullanılır.

1. Yukarıdaki komutu çalıştırın ve istemcinizi yeniden başlatın. Bunun için bir ayarı olan istemci, bu komuttan sonra appdyno'nun araçlarını her birinden önce size sormadan çalıştırır; `--ask-each-tool` sorusunu açık bırakır.
2. Bir simulator ya da emulator başlatın ya da bir telefon bağlayın.
3. Ajanınıza sorun:

   > Uygulamamı aç, ödeme adımlarından geç ve neyin bozulduğunu söyle.

Elinizde bir uygulama yok mu? `npx -y appdyno demo`, içinde bir hata bırakılmış küçük bir mağazayı simulator'ınıza ya da emulator'ınıza kurar ve ne soracağınızı yazar.

Bir dokunuş uygulamayı düşürdüğünde bunu o dokunuşun yanıtı söyler. Bu yanıt [alışveriş örneğinden](https://appdyno.dev/tr/docs/examples/shop/):

```text
APP_NOT_RUNNING: tapped @7rwa "Place order"; the app died: EXC_BREAKPOINT SIGTRAP Trace/BPT trap: 5 (/Users/you/Library/Logs/DiagnosticReports/Shop-2027-01-01-221640.ips)
its last log lines:
2027-01-01 22:16:38.316 Df Shop[76753:66ee185] (libswiftCore.dylib) Swift/ContiguousArrayBuffer.swift:695: Fatal error: Index out of range
hint: launch_app starts it again; why it died is above, with its last log lines, and read_logs with source crashes has the whole report
```

Bir engel mi var? `npx -y appdyno doctor` bu Mac'te neyin eksik olduğunu, [Sorun giderme](https://appdyno.dev/tr/docs/guides/troubleshooting/) ekranınızdaki hatanın çözümünü söyler.

## Onunla ne yapabilirsiniz

| istediğiniz                                                                     | okuyun                                                                                                                   |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| uygulamanın neden kapandığını, donduğunu ya da bozulduğunu bulmak               | [Bir hatanın nedenini bulmak](https://appdyno.dev/tr/docs/guides/debugging/)                                             |
| uygulamayı bir satırda durdurup değişkenlerini okumak                           | [Hata ayıklayıcı](https://appdyno.dev/tr/docs/reference/debugger/)                                                       |
| başarısız bir isteği yakalamak, ikisini karşılaştırmak, bir yanıtı taklit etmek | [Ağ hatalarını ayıklamak](https://appdyno.dev/tr/docs/guides/network/)                                                   |
| sunucusu hata verdiğinde uygulamanın ne yaptığını görmek                        | [Ağı bilerek bozmak](https://appdyno.dev/tr/docs/guides/network-faults/)                                                 |
| ajanın yaptığını test olarak yeniden oynatmak                                   | [Flow'lar](https://appdyno.dev/tr/docs/guides/flows/)                                                                    |
| o testleri her pull request'te çalıştırmak                                      | [GitHub Actions'ta testler](https://appdyno.dev/tr/docs/guides/flows-ci/)                                                |
| uygulamanın yavaşlayıp yavaşlamadığını bilmek                                   | [Performansı ölçmek](https://appdyno.dev/tr/docs/guides/performance/)                                                    |
| erişilebilirliği WCAG'ye göre denetlemek                                        | [CI'da erişilebilirlik](https://appdyno.dev/tr/docs/guides/accessibility-baseline/)                                      |
| bir React Native ya da Flutter uygulamasını test etmek                          | [React Native](https://appdyno.dev/tr/docs/guides/react-native/), [Flutter](https://appdyno.dev/tr/docs/guides/flutter/) |

Push bildirimi de gönderir, deep link açar; karanlık modu, yazı boyutunu, dili ya da yavaş bir ağı ayarlar ve ardından her birini geri koyar.

29 aracın hepsi [araç başvurusunda](https://appdyno.dev/tr/docs/reference/tools/). Her biri aynı zamanda bir [komut](https://appdyno.dev/tr/docs/reference/cli/) ve [TypeScript kütüphanesinde](https://appdyno.dev/tr/docs/reference/library/) bir çağrıdır.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/one-call.tr.dark.svg">
  <img src="docs/images/one-call.tr.svg" alt="Bir yapay zekâ ajanı Dark seçeneğine dokunmak ister. appdyno öğeyi yeni bir okumayla bulur, cihazda ona dokunur, ekran 200 ms boyunca, en çok 3 saniye içinde durgunlaşana kadar bekler ve durulmuş ekranla neyin değiştiğini döndürür">
</picture>

<img src="docs/images/hub.tr.webp" width="100%" alt="Karanlık görünümüyle hub: alışveriş örneğinin ödeme ekranı bir iPhone 17 Pro simulator'ında, bir yapay zekâ istemcisinin Place order'a dokunduğu andaki hâliyle. Altındaki şerit istemciyi ve bu adımı söylüyor; zaman çizgisinde istemcinin adımları, crash, işlemci ve bellek alt alta duruyor. Sağdaki Olaylar şöyle başlıyor: Shop çöktü, Fatal error: Index out of range">

`appdyno hub` bütün cihazları tek pencerede açar. Sizin ve ajanınızın yaptıkları cihazın altındaki zaman çizgisinde durur: bir işarete tıklayın, ekran o ana döner. Cihazı ajandan istediğiniz an devralabilirsiniz: [Pencere ve hub](https://appdyno.dev/tr/docs/reference/mirror/).

## Hangi cihazda ne çalışır

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/devices.tr.dark.svg">
  <img src="docs/images/devices.tr.svg" alt="Her cihazda ne çalışır: iOS simulator'ı, iPhone, Android emulator'ı ve Android telefon, ekranı okumaktan biyometriye ve ağa kadar satır satır">
</picture>

| cihaz                                                                      | gerekenler                                                                                            |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [iOS simulator'ı](https://appdyno.dev/tr/docs/guides/ios-simulator/)       | Xcode. Hesap da imzalama da gerekmez                                                                  |
| [iPhone](https://appdyno.dev/tr/docs/guides/iphone/)                       | Xcode ve Geliştirici Modu. Ölçmek için ve iOS 26 ile öncesinde bir geliştirme imzası da               |
| [Android emulator'ı](https://appdyno.dev/tr/docs/guides/android-emulator/) | `adb`                                                                                                 |
| [Android telefon](https://appdyno.dev/tr/docs/guides/android-phone/)       | `adb` ve USB hata ayıklama. Bir kez eşleştirildikten sonra Wi-Fi                                      |
| [Buluttaki bir telefon](https://appdyno.dev/tr/docs/guides/cloud-phones/)  | BrowserStack'te ya da TestMu'da bir hesap. Okumak, dokunmak ve flow çalıştırmak için: ölçüm ve ağ yok |

iPhone'un canlı görüntüsü deneyseldir: Apple'ın belgelenmemiş, değişebilecek servislerine dayanır.

## MCP istemcileri

Yerel bir sunucu başlatabilen her MCP istemcisiyle çalışır. Her birinin durumu:

|                               | istemciler                                                                      | ne yapıldı                                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Test edildi**               | Claude Code, Gemini CLI, opencode, Codex, Cursor, VS Code                       | 2027-01-01 günü, model çağrılmadan appdyno 1.8.0 sürümüne bağlandı: Claude Code 2.1.358, Gemini CLI 0.74.1, opencode 1.19.6, Codex CLI 0.180.0, Cursor CLI 2026.12.29-c9d2c23, VS Code 1.139.1 |
| **Kuruldu, henüz bağlanmadı** | Cline, GitHub Copilot                                                           | Cline CLI 3.0.77 ve GitHub Copilot CLI 1.0.129 dosyalarını okudu ve appdyno'yu listeledi; ancak giriş yapıldıktan sonra bağlanırlar                                                            |
| **Çalışması beklenir**        | Claude Desktop, ChatGPT, Devin Desktop (eski adıyla Windsurf), Antigravity, Zed | denenmedi: her biri bir hesap, bir lisans ya da bir pencere ister                                                                                                                              |

Her birinin adımları ve neyin çalıştırıldığı [İstemci bağlamak](https://appdyno.dev/tr/docs/guides/clients/) sayfasında.

## Kurulum

| istediğiniz              | yapın                                                                                                                                   |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| MCP istemcinizde appdyno | `npx -y appdyno install`                                                                                                                |
| `appdyno` komutu         | `npm install -g appdyno`                                                                                                                |
| Mac uygulaması           | `brew install --cask fatihcimen/appdyno/appdyno`, ya da [son sürümün](https://github.com/fatihcimen/appdyno/releases/latest) disk imajı |
| TypeScript kütüphanesi   | `npm install appdyno`                                                                                                                   |

Her birinin nasıl güncel kaldığını [Güncellemek](https://appdyno.dev/tr/docs/guides/updating/), neyin yeni olduğunu [değişiklik günlüğü](CHANGELOG.tr.md) söyler.

## Gerçek uygulamalarda

Bir Android emulator'ında Wikipedia uygulaması: ajan arar, bir makale açar, bir bağlantıyı izler ve onu ölçer. Her çağrının yanında aldığı süre yazar. Makale ve resmi Wikipedia'nındır, kendi lisanslarıyla.

![Gerçek bir çalıştırma: bir MCP istemcisi, appdyno hub'ında bir Android emulator'ında Wikipedia uygulamasını kullanıyor; Istanbul'u arıyor, makaleyi açıyor, Constantinople bağlantısına dokunuyor, makalesini okuyor ve uygulamayı ölçüyor; cihazın altındaki zaman çizgisi de her adımı, logdaki uyarıları, CPU'yu ve belleği gösteriyor](docs/images/wikipedia.webp)

Beş açık kaynak uygulamanın yedi debug build'i, bir Android emulator'ında (API 34) ve bir iOS simulator'ında (iOS 27.2), bir M5 Pro'da, 2026-11-13'te:

| uygulama           | ne ile yazılmış                                      | cold launch | bellek | kaydırma                          |
| ------------------ | ---------------------------------------------------- | ----------- | ------ | --------------------------------- |
| Wikipedia, Android | Kotlin, view'lar, makaleler bir web view'da          | 2.098 ms    | 197 MB | %4,4 takılan, p95 30 ms           |
| Now in Android     | Kotlin, Jetpack Compose                              | 1.912 ms    | 179 MB | %3,3 takılan, p95 32 ms           |
| AntennaPod         | Java, view'lar                                       | 1.451 ms    | 107 MB | %1 takılan, p95 31 ms             |
| Wonderous, Android | Flutter                                              | 1.345 ms    | 188 MB | kendi yüzeyi: 60 fps, p95 16,7 ms |
| Wikipedia, iOS     | Swift, Objective-C, UIKit, makaleler bir web view'da | 3.191 ms    | 230 MB | %6,4 takılan, p95 32 ms           |
| NetNewsWire        | Swift, UIKit                                         | 2.492 ms    | 57 MB  | %2,1 takılan, p95 16,7 ms         |
| Wonderous, iOS     | Flutter                                              | 3.519 ms    | 298 MB | %2,1 takılan, p95 16,7 ms         |

Bu sayılar o Mac'indir. Bir çalıştırmayı sonrakiyle karşılaştırmaya yarar, bir telefonun ne kadar hızlı olduğunu söylemez. [Nasıl okundular](https://appdyno.dev/tr/docs/reference/perf-evidence/#gerçek-uygulamalar).

## Hız

MCP üzerinden 5 çalıştırmanın medyanı; 1.6.0'da, bir M1 Pro'da, 2026-12-19'da. iPhone bir 13 Pro Max, Android telefon Android 16'lı bir Xiaomi 25078RA3EY:

| çağrı                | iOS simulator'ı | Android emulator'ı | iPhone   | Android telefon |
| -------------------- | --------------- | ------------------ | -------- | --------------- |
| ekranı okumak        | 26 ms           | 20 ms              | 205 ms   | 79 ms           |
| koordinatla dokunmak | 1.026 ms        | 501 ms             | 1.067 ms | 856 ms          |
| seçiciyle dokunmak   | 1.043 ms        | 680 ms             | 1.215 ms | 883 ms          |
| bir alana yazmak     | 1.513 ms        | 709 ms             | 2.358 ms | 1.196 ms        |
| ekran görüntüsü      | 136 ms          | 38 ms              | 198 ms   | 315 ms          |

Bir dokunuş ekran 200 ms durgun kalana kadar bekler, bu yüzden süresinin çoğu uygulamanındır. [Her çağrı](https://appdyno.dev/tr/docs/reference/perf/#hız) ve süresinin nereye gittiği.

## Güvenlik

Yalnızca yereldir: varsayılan olarak ağdan bağlantı dinlemez, telemetri yoktur. appdyno ajanınızın istediğini durup size sormadan yapar; gerçek bir telefonda silmeyi, yeniden başlatmayı ve aramayı size bırakır. Hangi cihazlara, uygulamalara ve bağlantılara dokunabileceğini siz seçersiniz, `--ask` ile önce size sorar. Bir test cihazı ve test hesapları kullanın. Sınırları [SECURITY.tr.md](SECURITY.tr.md) anlatır.

## Katkıda bulunmak

Bkz. [CONTRIBUTING.tr.md](CONTRIBUTING.tr.md) ve [Davranış Kuralları](CODE_OF_CONDUCT.tr.md).

## Lisans

MIT. Bkz. [LICENSE](LICENSE).
