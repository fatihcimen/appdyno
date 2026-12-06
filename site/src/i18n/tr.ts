import type { Words } from './en.ts';

/** Every word of the site in Turkish, key for key with `en.ts`. */
export const tr: Words = {
  meta: {
    title: 'appdyno: iOS simulator’ı, Android emulator’ı ve telefonlar için MCP sunucusu',
    description:
      'Bir yapay zekâ ajanı uygulamanızı iOS simulator’ında, Android emulator’ında ve gerçek telefonda kullansın, test etsin, ölçsün: açık kaynak MCP sunucusu, CLI ve Mac uygulaması.',
    locale: 'tr_TR',
    other: 'English',
  },
  share: {
    landing: {
      kind: '',
      lines: [
        'Bir yapay zekâ ajanı iOS ve',
        'Android uygulamanızı kullansın,',
        'test etsin, ölçsün.',
      ],
      alt: 'appdyno ejderhası ve adı, yanında hub: Ayarlar’da canlı bir iPhone simulator’ı; Performans paneli kareleri, CPU’yu ve belleği okuyor',
    },
    guides: {
      kind: 'Rehberler',
      lines: ['İstemci bağlayın, cihazı kullanın,', 'flow çalıştırın, CI’da denetleyin.'],
      alt: 'appdyno ejderhası ve adı, altında Rehberler sözü, yanında hub: Ayarlar’da canlı bir iPhone simulator’ı; Performans paneli kareleri, CPU’yu ve belleği okuyor',
    },
    reference: {
      kind: 'Başvuru',
      lines: ['Her araç, komut ve çağrı;', 'her cihazın neler yapabildiği.'],
      alt: 'appdyno ejderhası ve adı, altında Başvuru sözü, yanında hub: Ayarlar’da canlı bir iPhone simulator’ı; Performans paneli kareleri, CPU’yu ve belleği okuyor',
    },
  },
  nav: {
    label: 'Site',
    skip: 'İçeriğe geç',
    agent: 'Neler yapar',
    console: 'Deneyin',
    mac: 'Mac uygulaması',
    docs: 'Belgeler',
    github: 'GitHub',
  },
  hero: {
    kicker: 'Açık kaynak MCP sunucusu, CLI ve Mac uygulaması',
    title: 'Bir yapay zekâ ajanı iOS ve Android uygulamanızı kullansın, test etsin, ölçsün.',
    sub: 'Bir mobil hatayı yeniden üretin, nedenini ölçümlerle bulun ve aynı flow’u yeniden çalışan bir teste dönüştürün. Simulator’da, emulator’da ve gerçek telefonda; Mac’inizden.',
    copy: 'Kopyala',
    copied: 'Kopyalandı',
    needs:
      'Node 22 ya da daha yenisi kurulu bir Mac’te. appdyno’yu bu Mac’teki MCP istemcilerine ekler, hangilerine olduğunu sorar.',
    start: 'Başlayın',
    clients:
      'Yerel bir sunucu başlatabilen her MCP istemcisiyle çalışır. Claude Code, Gemini CLI ve opencode ile test edildi.',
    shot: 'Gerçek bir çalıştırma: bir terminaldeki MCP araç çağrıları, appdyno hub’ındaki bir iPhone simulator’ında Shop örneğinin ödemesinden geçiyor; sepete üç paket kahve çekirdeği koyup Place order’a geliyor, bu da uygulamayı çökertiyor ve yanıt öldüğünü son log satırıyla söylüyor: Fatal error: Index out of range',
  },
  mascot: {
    picture: 'Lacivert gövdeli, camgöbeği karınlı, macenta kanatlı küçük bir ejderha',
    tap: 'Ejderha. Küçük bir alev üflemesi için basın.',
    rest: 'Ejderhayı dinlendir',
    wake: 'Ejderhayı uyandır',
  },
  console: {
    title: 'Sorun. Nasıl kullandığını izleyin.',
    sub: 'Bir iş seçin. Ajan aynı çağrıları sizin simulator’ınızda, emulator’ınızda ya da telefonunuzda yapar.',
    jobs: 'Denenecek işler',
    phone: 'Bir iPhone simulator’ında örnek bir kahve dükkânı uygulaması',
    client: 'ajan → appdyno',
    ready: 'hazır',
    running: 'çalışıyor',
    done: 'bitti',
    idle: 'Yukarıdan bir iş seçin. Çağrılar ve yanıtlar burada görünür.',
    you: 'siz',
    tools: '28 aracın tümünü görün',
    example: 'Örnek bir oturum: sayılar örnektir.',
    app: {
      name: 'Beans',
      cart: 'Sepet',
      add: 'Ekle',
      place: 'Siparişi ver',
      products: ['Ethiopia Guji', 'Colombia Huila', 'Kenya Nyeri'],
      prices: ['250 g · €14', '250 g · €12', '250 g · €15'],
      pushBody: 'Siparişiniz yola çıktı. Perşembe günü elinizde.',
      stopped: 'Beans durdu',
      stoppedAt: 'Uygulama Siparişi ver’de sonlandı.',
    },
    checkout: {
      chip: 'Ödemeyi test et',
      ask: 'ödemeyi üç paketle test et',
      tapped: '"Ekle"ye dokunuldu',
      ended: 'uygulama bu dokunuşta sonlandı',
      crashed: 'Beans 09:41:07’de crash oldu:',
    },
    push: {
      chip: 'Push gönder',
      ask: 'bir kargo push’u gönder',
      sent: 'simctl push ile gönderildi · bildirim ekranda görünüyor',
    },
    link: {
      chip: 'Deep link aç',
      ask: 'Kenya ürün sayfasını deep link’iyle aç',
      opened: 'dev.beans içinde açıldı',
      header: 'başlık',
    },
    perf: {
      chip: 'Cold launch’ı ölç',
      ask: 'cold launch ne kadar sürüyor?',
      launch: 'cold launch, 5 çalıştırma: p50',
      scroll: '59 FPS p50, 300 karede 2 yavaş kare · bellek 182 MB, artış yok',
    },
    views: {
      chip: 'Bu ekranı ne çiziyor?',
      ask: 'bu ekranı ne çiziyor?',
      framework: 'framework:',
    },
    flow: {
      chip: 'Test olarak yeniden çalıştır',
      ask: 'ödemeyi flow olarak kaydet ve yeniden çalıştır',
      saved: '4 adım flows/checkout.flow olarak kaydedildi',
      replayed: '4 adım, model yok · yine Siparişi ver’de başarısız',
    },
  },
  agent: {
    title: 'Bir ajan neler yapabilir',
    sub: 'Her işlem, ekran durulduktan sonraki haliyle yanıt verir: ajan yaptığı işin sonucunu aynı çağrıda görür.',
    items: {
      act: {
        name: 'Görmek ve dokunmak',
        text: 'Ekranı öğeler halinde okur; bir öğeyi metniyle, id’siyle ya da ref’iyle bulur: dokunur, yazar, kaydırır, öğeyi bulana kadar kaydırır, uzun basar, sürükler, pinch yapar. Tek çağrıda 30 adıma kadar.',
        tools: ['read_screen', 'tap_screen', 'type_text', 'swipe_screen', 'run_steps'],
      },
      inside: {
        name: 'Uygulamanın içi',
        text: 'Simulator’da ve Android’de görünüm ağacı, başında onu çizen framework’ün adıyla: SwiftUI, UIKit, Compose, Flutter, React Native ya da bir web view. Bir web view’ın sayfaları ve öğeleri; bir uygulamanın dosyaları, tercihleri ve veritabanları.',
        tools: ['read_screen', 'inspect_app', 'transfer_files'],
      },
      push: {
        name: 'Push ve bağlantılar',
        text: 'Cihazın kabul ettiği her türde push gönderir; deep link, universal link ya da App Link açar.',
        tools: ['send_push', 'open_link'],
      },
      conditions: {
        name: 'Cihaz koşulları',
        text: 'Karanlık mod, yazı boyutu, dil, yavaş ağ, uçak modu ve biyometri; her biri oturum bitince eski haline döner. Konum ya da bir GPX rotası da.',
        tools: ['set_device'],
      },
      perf: {
        name: 'Performans',
        text: 'Açılış süresi, kareler, bellek, CPU, ağ verisi ve enerji; platformun kendi araçlarından okunur. Performans kapısı, uygulamayı yavaşlatan bir değişikliği başarısız kılar.',
        tools: ['measure_performance', 'compare_performance'],
      },
      network: {
        name: 'Ağ',
        text: 'Bir uygulamanın HTTP trafiği; simulator’da, Android’de ve iPhone’da. İstekler sahte yanıtlanır, tutulur, yeniden gönderilir ya da başarısız kılınır.',
        tools: ['capture_network'],
      },
      a11y: {
        name: 'Erişilebilirlik',
        text: 'Bir ekran WCAG 2.2’ye göre değerlendirilir. Her bulgu karşılamadığı ölçütü, ne kadar emin olduğunu ve neyin ölçüldüğünü söyler; hiçbir yanıt uygunluk iddia etmez.',
        tools: ['check_screen'],
      },
      evidence: {
        name: 'Kanıt',
        text: 'Video, her adımın raporu, uygulamanın logları ve crash kayıtları, kayıtlı bir görüntüyle görsel karşılaştırma.',
        tools: ['record_session', 'read_logs', 'check_screen'],
      },
      flows: {
        name: 'Flow’lar',
        text: 'Ajanın bir kez yaptığı iş, model olmadan, başka bir cihazda, aynı anda birkaç cihazda ve CI’da yeniden çalışır.',
        tools: ['run_flow'],
      },
    },
    cli: 'Komut satırı',
    library: 'TypeScript kütüphanesi',
  },
  devices: {
    title: 'iOS simulator’ında, Android emulator’ında ve gerçek telefonda',
    sub: 'Her birinin gerektirdikleri ve onu hazırlayan bir rehber:',
    items: {
      simulator: { name: 'iOS simulator’ı', needs: 'Xcode. Hesap da imzalama da gerekmez.' },
      iphone: {
        name: 'iPhone',
        needs:
          'Xcode ve Geliştirici Modu. Ölçmek için ve iOS 26 ile öncesinde bir geliştirme imzası ve ona ait bir profil.',
      },
      emulator: {
        name: 'Android emulator’ı',
        needs: 'Android Studio’dan ya da Google’ın platform-tools paketinden gelen adb.',
      },
      phone: {
        name: 'Android telefon',
        needs: 'adb ve USB hata ayıklama. Bir kez eşleştirildikten sonra Wi-Fi.',
      },
    },
    versions: 'iOS 17 ya da daha yenisi ve Android 8.0 ya da daha yenisi.',
    stepsTitle: 'Üç adımda başlayın',
    steps: [
      'Node 22 ya da daha yenisi kurulu bir Mac’te <code>npx -y appdyno install</code> çalıştırın ve MCP istemcinizi yeniden başlatın.',
      'Bir simulator ya da emulator açın veya bir telefon bağlayın.',
      'Ajanınıza sorun: “Uygulamamı aç, ödeme adımlarından geç ve neyin bozulduğunu söyle.”',
    ],
  },
  cases: {
    title: 'Üç hata: hata raporundan regression test’e',
    problem: 'Sorun',
    evidence: 'Kanıt',
    test: 'Regression test',
    note: 'Sayılar örnektir.',
    items: [
      {
        name: 'Yavaşlayan bir liste',
        problem: 'Ürün listesi kayarken kareler düşüyor.',
        evidence: '<code>measure_performance scroll</code>: düzeltmeden önce 41 FPS, sonra 59.',
        test: '<code>compare_performance</code> kapısı olan bir flow.',
      },
      {
        name: 'Ödemede bir crash',
        problem: 'Uygulama Siparişi ver’de crash oluyor.',
        evidence: 'Son log satırı ve <code>read_logs</code> ile gelen stack.',
        test: 'Düzeltilene kadar CI’da başarısız olan bir flow.',
      },
      {
        name: 'Web view’da kaybolan bir değer',
        problem: 'Native ekrandan web view’a geçerken bir değer kayboluyor.',
        evidence: '<code>inspect_app</code>, web view’ın içindeki sayfayı okur.',
        test: 'Geçişe kadar bir flow; sonra değeri <code>inspect_app</code> okur.',
      },
    ],
  },
  mac: {
    title: 'Cihazın başındaki insan için bir Mac uygulaması',
    sub: 'Ajanın ne yaptığını izleyin; o kullanırken aynı cihazı siz de kullanın.',
    points: [
      {
        name: 'Bütün cihazlar tek pencerede',
        text: '<code>appdyno hub</code> her birini canlı gösterir; fare ve klavyeyle kullanılır.',
      },
      {
        name: 'Anlık performans',
        text: 'Kareler, CPU ve bellek canlı okunur.',
      },
      {
        name: 'Yapay zekâ istemcileriniz',
        text: 'appdyno’yu bu Mac’teki her MCP istemcisine ekler.',
      },
      {
        name: 'Uygulamanın ağı',
        text: 'Her istek, başlıkları ve gövdesiyle. Bir yanıtı sahtesiyle değiştirin, bir isteği tutun ya da ağı yavaşlatın.',
      },
      {
        name: 'WCAG’e göre erişilebilirlik',
        text: 'Her bulgu ekranda işaretlenir; karşılamadığı ölçüt ve ölçülen değerle birlikte.',
      },
    ],
    download: 'Mac uygulamasını indirin',
    after:
      'Apple silicon, macOS 13.5 ya da üstü: sürümdeki .dmg dosyası. Uygulama, siz onaylayınca kendini günceller.',
    shot: 'Karanlık görünümüyle hub: bir yapay zekâ istemcisi kaydırırken Ayarlar’da canlı bir iPhone simulator’ı; Performans paneli görüntüyü 89 FPS olarak, CPU’yu ve belleği okuyor',
  },
  source: {
    title: 'Açık kaynak',
    local: 'appdyno telemetri göndermez ve bulut gerektirmez: Mac’inizde çalışır.',
    license: 'MIT lisansı',
    star: 'GitHub’da yıldız verin',
    registry: 'MCP registry’sindeki adı:',
    contribute: 'Katkıda bulunun',
  },
  faq: {
    title: 'Sorular',
    items: [
      {
        q: 'appdyno nedir?',
        a: 'Bir yapay zekâ ajanının iOS ve Android uygulamalarını simulator’da, emulator’da ve gerçek telefonda kullanmasını, test etmesini ve ölçmesini sağlayan açık kaynak bir MCP sunucusu, CLI, TypeScript kütüphanesi ve Mac uygulamasıdır.',
      },
      {
        q: 'Hangi cihazlarla çalışır?',
        a: 'Xcode üzerinden iOS 17 ya da daha yenisini çalıştıran iOS simulator’ları ve iPhone’larla, adb üzerinden Android 8.0 ya da daha yenisini çalıştıran Android emulator’ları ve telefonlarıyla.',
      },
      {
        q: 'Hangi yapay zekâ istemcileri kullanabilir?',
        a: 'Yerel bir sunucu başlatan her MCP istemcisi; tarayıcıdaki bir istemci de sizin çalıştırdığınız bir tünelle. Tek bir komut, npx -y appdyno install, Mac’inizdeki istemcileri bulur ve appdyno’yu seçtiklerinize ekler.',
      },
      {
        q: 'Çalıştırmak için ne gerekir?',
        a: 'Bir Mac ya da, yalnızca Android için, Linux; ve Node 22 ya da daha yenisi. Mac uygulaması kendi Node’unu taşır; Apple silicon üzerinde macOS 13.5 ya da daha yenisiyle çalışır. iOS için Xcode, Android için adb gerekir.',
      },
      {
        q: 'Erişilebilirliği denetler mi?',
        a: 'Evet. Bir ekranı WCAG 2.2’ye göre değerlendirir, her bulgunun ne kadar emin olduğunu ve neyin ölçüldüğünü söyler, değiştirilecek API’yi adlandırır. Depoda tutulan bir baseline, CI’ı yalnızca yeni bir bulguda başarısız kılar. Hiçbir yanıt uygunluk iddia etmez.',
      },
      {
        q: 'Uygulamamın ağını okuyabilir mi?',
        a: 'Evet. Bir uygulamanın isteklerini simulator’da, Android cihazda ve iPhone’da listeler. Kendi proxy’si ya da probe’u üzerinden bir isteği sahte bir yanıtla yanıtlar, birini tutar ve ağı yavaşlatır.',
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
  footer: {
    npm: 'npm',
    github: 'GitHub',
    changelog: 'Değişiklikler',
    docs: 'Belgeler',
    start: 'Başlangıç',
    reference: 'Başvuru',
    project: 'Proje',
    clients: 'İstemci bağlamak',
    flows: 'Flow’lar',
    performance: 'Performansı ölçmek',
    accessibility: 'Erişilebilirlik baseline’ı',
    example: 'Shop örneği',
    tools: 'Araçlar',
    cli: 'Komut satırı',
    library: 'Kütüphane',
    hub: 'Pencere ve hub',
    security: 'Güvenlik',
    analytics: 'Bu site ziyaretleri çerez kullanmadan Cloudflare Web Analytics ile sayar.',
  },
  notFound: {
    title: 'Sayfa bulunamadı',
    text: 'Bu adreste bir sayfa yok.',
    home: 'Ana sayfa',
    docs: 'Belgeler',
  },
  docs: {
    guides: 'Rehberler',
    reference: 'Başvuru',
    examples: 'Örnekler',
    architecture: 'Nasıl çalışır',
  },
};
