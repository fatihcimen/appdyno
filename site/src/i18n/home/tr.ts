import type { HomeWords } from './en.ts';

/** The home page's words in Turkish, key for key with `en.ts`. */
export const tr: HomeWords = {
  hero: {
    title: 'Yapay zekâ ajanınıza bir telefon verin.',
    sub: 'Örnek mağazadan üç paket kahve alır, çökmenin discount(forQuantity:) fonksiyonunda olduğunu bulur; hata düzeltilince siparişin geçtiğini kanıtlar: $41.33.',
    where:
      'Gerçek iOS ve Android uygulamalarını simulator’da, emulator’da ve gerçek telefonda, Mac’inizden kullanır. Açık kaynak.',
    broke: {
      what: 'Sepette üç paket, ardından Place order. Nedeni:',
      proof: 'discount(forQuantity:)',
    },
    fixed: {
      what: 'Düzeltmeden sonra aynı dokunuşlar, test olarak:',
      proof: 'Order placed: $41.33',
    },
    route: 'Yapay zekâ istemciniz için, bir terminalde:',
    mac: 'Mac için indirin',
    macNeeds: 'Apple silicon, macOS 13.5 ya da daha yenisi',
    demo: 'Çalıştırmayı izleyin',
    pause: 'Çalıştırmayı durdur',
    play: 'Çalıştırmayı oynat',
    shot: 'Gerçek bir çalıştırma: bir MCP istemcisi, appdyno hub’ındaki bir iPhone simulator’ında Shop örneğinin ödeme adımlarından geçiyor; sepete üç paket kahve çekirdeği koyup Place order’a geliyor ve uygulama çöküyor. Altında çağrılardan çizilen bir şerit her çağrıyı süresiyle ve son yanıtı gösteriyor: APP_NOT_RUNNING, Fatal error: Index out of range.',
    caption:
      'Gerçek bir çalıştırma, bir maket değil: bir MCP istemcisi Shop örneğini hub’da bir iPhone 17 Pro simulator’ında (iOS 27.2) kullanıyor. Her çağrının süresi, çalıştırmanın ölçtüğü süredir. Hub’ın dili İngilizce.',
    recorded: 'appdyno 1.6.0 ile kaydedildi.',
  },
  loop: {
    title: 'Tek bir istekten, hatayı dışarıda tutan bir teste.',
    sub: 'Shop örneğinin ödeme hatası, bir ajanın karşılaştığı gibi. Her satır gerçek çalıştırmadan ya da örneğin kendi dosyalarından.',
    play: 'Deneme alanında oynatın',
    example: 'Shop örneğini okuyun',
    steps: [
      { name: 'Aç', what: 'Siz sorarsınız; ajan uygulamayı simulator’da açar.' },
      { name: 'Kullan', what: 'Sepete üç paket. Her dokunuş, durulmuş ekranla yanıt verir.' },
      { name: 'Boz', what: 'Place order uygulamayı çökertir; aynı yanıt bunu söyler.' },
      { name: 'Kanıt', what: 'Uygulamanın son log satırları yanıtla gelir.' },
      { name: 'Neden', what: 'Crash raporu fonksiyonun adını verir.' },
      { name: 'Flow', what: 'Aynı dokunuşlar, commit ettiğiniz bir dosya olarak.' },
      { name: 'Yeniden oynat', what: 'Model olmadan yeniden çalışır; burada ya da CI’da.' },
      { name: 'Sonuç', what: 'Düzeltmeye kadar başarısız, sonra geçer.' },
    ],
    prompt: 'dev.appdyno.shop’u aç, üç paket kahve çekirdeği al ve neyin bozulduğunu söyle.',
    cause: 'discount(forQuantity:), total(of:) içinden çağrılıyor',
    fix: 'Düzeltme: discounts[min(quantity, discounts.count - 1)]',
    placed: 'Order placed: $41.33',
    times:
      'Çağrı süreleri, README’deki kaydın altındaki şeridin gösterdiği gibi: appdyno 1.6.0, iOS 27.2’de bir iPhone 17 Pro simulator’ı, 2026-12-18. O çalıştırmada ölçüldü, bu sayfada değil.',
  },
  outcomes: {
    title: 'Hata ayıklayın, test edin, ölçün, otomatikleştirin.',
    sub: 'Tek sunucu ve {tools} aracı: ajandan, komut satırından ve kütüphaneden aynı çağrılar.',
    debug: {
      name: 'Hata ayıklama',
      title: 'Neyin bozulduğunu, onu bozan yanıtta görün.',
      text: 'Uygulamayı çökerten bir dokunuş, crash’le ve son log satırlarıyla yanıt verir. Kanıtın geri kalanı tek çağrı uzakta.',
      points: [
        ['read_logs', 'uygulamanın logu ve crash raporları, kaynağa göre'],
        [
          'capture_network',
          'simulator’da, Android’de ve iPhone’da istekler: sahte yanıtlanır, tutulur, yeniden gönderilir ya da başarısız kılınır',
        ],
        [
          'read_screen views',
          'görünüm ağacı; başında SwiftUI, UIKit, Compose, Flutter, React Native ya da web view',
        ],
        [
          'inspect_app',
          'bir web view’in öğeleri ve hesaplanmış stili, bir React Native uygulamasının geliştirici menüsü',
        ],
      ],
      link: 'Kanıt',
    },
    test: {
      name: 'Test',
      title: 'Ajanın bir kez yaptığı iş, sakladığınız bir testtir.',
      text: 'Flow, adımlardan oluşan düz bir dosyadır. Model olmadan, başka bir cihazda ya da aynı anda birkaçında yeniden çalışır ve uygulamanın bozulduğu yerde başarısız olur.',
      notes: [
        ['stop, launch', 'her çalıştırmada temiz bir başlangıç'],
        ['tap text=', 'ajanın yaptığı dokunuşlar, ekranda yazana göre'],
        ['assert', 'geçmenin anlamı: sipariş, fiyatıyla verildi'],
        [
          'audit',
          'WCAG 2.2’ye göre değerlendirilen bir ekran; baseline, CI’ı yalnızca yeni bir bulguda durdurur',
        ],
      ],
      exports:
        'Her çalıştırma bir sonuç, okunacak bir sayfa, JUnit, bir pull request özeti ve başarısızlıkta ekranı, görünüm ağacını ve logu bırakır.',
      link: 'Flow’lar',
      a11y: 'Erişilebilirlik baseline’ı',
    },
    measure: {
      name: 'Ölçüm',
      title: 'Platformun kendi araçlarından sayılar, ham çıktılarıyla birlikte.',
      text: 'Açılış, kareler, bellek, CPU, ağ baytları ve enerji. Baseline depoda tutulur; bir kapı üç şeyden birini söyler.',
      gate: [
        ['PASS', 'çıkış 0', 'baseline’ından yavaş değil, bütçesinin içinde'],
        ['REGRESSION', 'çıkış 1', 'baseline’ından yavaş ya da bütçesinin üstünde'],
        ['INCONCLUSIVE', 'çıkış 3', 'karar veremedi; neyin karar verdireceğini söyler'],
      ],
      table: 'Açık kaynak uygulamalar, her biri kendi deposunun derlediği gibi',
      link: 'Performansı ölçmek',
      more: 'Her sayı ve nasıl ölçüldüğü',
    },
    automate: {
      name: 'Otomasyon',
      title: 'Aynı flow’lar CI’da, bir cihaz havuzunda.',
      text: 'appdyno test bir klasör dolusu flow’u şeritlerde çalıştırır, kararsız olanı yeniden dener ve bir pipeline’ın okuyacaklarını yazar.',
      outputs: [
        ['verdict.txt', 'ilk satırında sonuç ve sayılar'],
        ['index.html', 'çalıştırmanın tek sayfası, önce başarısızlar'],
        ['junit.xml', 'cihaz başına bir suite, dosya başına bir case'],
        ['pr.md', 'pull request için özet'],
      ],
      link: 'CI ve sürümler',
    },
  },
  devices: {
    title: 'Zaten elinizdeki cihazlarda.',
    sub: 'Her birinin gerektirdikleri ve onu hazırlayan bir rehber.',
    kinds: [
      ['iOS simulator’ı', 'Xcode. Hesap da imzalama da gerekmez.', '/docs/guides/ios-simulator/'],
      [
        'iPhone',
        'Xcode ve Geliştirici Modu. Ölçmek için ve iOS 26 ile öncesinde bir geliştirme imzası.',
        '/docs/guides/iphone/',
      ],
      [
        'Android emulator’ı',
        'Android Studio’dan ya da Google’ın platform-tools paketinden gelen adb.',
        '/docs/guides/android-emulator/',
      ],
      [
        'Android telefon',
        'adb ve USB hata ayıklama. Eşleştirildikten sonra Wi-Fi.',
        '/docs/guides/android-phone/',
      ],
    ],
    versions: 'iOS 17 ya da daha yenisi, Android 8.0 (API 26) ya da daha yenisi.',
    linux: 'Linux’ta sunucu, komut satırı ve kütüphane Android’i kullanır.',
    limits: 'Sınırlar, açıkça',
    limitItems: [
      'Bir iPhone’un canlı görüntüsü deneyseldir ve Apple’ın belgelenmemiş servislerine dayanır.',
      'Gerçek bir iPhone, APNs kurulana kadar push almaz; testlerde henüz hiçbir push Apple’ın ya da Google’ın kendi sunucularından geçmedi.',
      'iOS cihazları, canlı pencere ve Mac uygulaması bir Mac ister.',
    ],
  },
  mac: {
    title: 'Odadaki kişi için bir Mac uygulaması.',
    sub: 'Bu Mac’teki her cihaz tek pencerede; ajan kullanırken siz de dokunabilirsiniz.',
    points: [
      ['Her cihaz, canlı', 'Simulator’lar, emulator’lar ve telefonlar; fare ve klavyeyle.'],
      ['Anında performans', 'Kareler, CPU ve bellek, canlı okunur.'],
      [
        'Uygulamanın ağı',
        'Her istek başlıkları ve gövdesiyle; sahte yanıtlayın, tutun ya da yavaşlatın.',
      ],
      ['Yapay zekâ istemcileriniz', 'appdyno’yu bu Mac’teki her MCP istemcisine ekler.'],
    ],
    more: 'Mac uygulamasına bakın',
    shot: 'Hub karanlık görünümünde: bir yapay zekâ istemcisi kaydırırken alışveriş örneğinin listesinde canlı bir iPhone 17 Pro simulator’ı, araç çubuğunda Yapay zekâ yönetiyor; Performans paneli görüntüyü saniyede 46 karede, CPU’yu %39’da, belleği 56 MB’ta okuyor',
  },
  trust: {
    title: 'Ölçülmüş, yerel, açık.',
    measured: {
      name: 'Ölçülmüş',
      text: 'Her sayı neyde ve ne zaman çalıştırıldığını söyler.',
      link: 'Bütün ölçümler',
    },
    local: {
      name: 'Yerel',
      items: [
        'Mac’inizde çalışır: bulut yok, telemetri yok, varsayılan olarak ağ dinleyicisi yok.',
        'Hangi cihazlara, uygulamalara ve bağlantılara dokunabileceğine siz karar verirsiniz.',
        'Veri kaybettiren her işi bir kişi onaylar. Hiçbir araç bir cihazı silmez.',
      ],
      link: 'Güvenlik politikası',
    },
    open: {
      name: 'Açık',
      text: 'MIT lisanslı. Her sürüm her değişikliği listeler.',
      link: 'Değişiklikler',
    },
  },
  close: {
    title: 'İlk gerçek yanıta tek komut.',
    sub: 'İstemcinizi yeniden başlatın, bir simulator açın ya da bir telefon takın ve sorun.',
    ask: 'Uygulamamı aç, ödeme adımlarından geç ve neyin bozulduğunu söyle.',
  },
  faq: {
    title: 'Sorular',
    items: [
      {
        q: 'appdyno nedir?',
        a: 'Bir yapay zekâ ajanının iOS ve Android uygulamalarını simulator’da, emulator’da ve gerçek telefonda kullanmasını, test etmesini ve ölçmesini sağlayan açık kaynak bir MCP sunucusu, komut satırı, TypeScript kütüphanesi ve Mac uygulamasıdır.',
      },
      {
        q: 'Hangi yapay zekâ istemcileri kullanabilir?',
        a: 'Yerel bir sunucu başlatan her MCP istemcisi. {tested} tek tek bağlanıp test edildi; {untried} ve diğerleri çalışmalı, denenmedi. npx -y appdyno install Mac’inizdeki istemcileri bulur ve appdyno’yu seçtiklerinize ekler.',
      },
      {
        q: 'Çalıştırmak için ne gerekir?',
        a: 'Bir Mac ya da, yalnızca Android için, Linux; ve Node 22 ya da daha yenisi. Mac uygulaması kendi Node’unu taşır; Apple silicon üzerinde macOS 13.5 ya da daha yenisiyle çalışır. iOS için Xcode, Android için adb gerekir.',
      },
      {
        q: 'Yeniden çalışan bir test modele ihtiyaç duyar mı?',
        a: 'Hayır. Flow, adımlardan oluşan bir dosyadır: appdyno test onu model olmadan, her cihazda ve CI’da çalıştırır.',
      },
      {
        q: 'Erişilebilirliği denetler mi?',
        a: 'Evet. Bir ekranı WCAG 2.2’ye göre değerlendirir, her bulgunun ne kadar emin olduğunu ve neyin ölçüldüğünü söyler, değiştirilecek API’yi adlandırır. Depoda tutulan bir baseline, CI’ı yalnızca yeni bir bulguda başarısız kılar. Hiçbir yanıt uygunluk iddia etmez.',
      },
      {
        q: 'Ücretsiz mi, verilerim nereye gidiyor?',
        a: 'appdyno ücretsizdir ve MIT lisansıyla açık kaynaktır. Mac’inizde çalışır; bulut yok, telemetri yok.',
      },
      {
        q: 'Bir ajan telefonumu silebilir mi?',
        a: 'Hayır. Hiçbir araç bir cihazı silmez ya da sıfırlamaz; veri kaybettiren her işlemi, yapılmadan önce bir kişi onaylar.',
      },
    ],
  },
};
