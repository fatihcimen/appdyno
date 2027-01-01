import type { HomeWords } from './en.ts';

/** The home page's words in Turkish, key for key with `en.ts`. */
export const tr: HomeWords = {
  hero: {
    title: 'Uygulamayı bozan dokunuşa geri dönün.',
    sub: 'iOS ya da Android uygulamanızı simulator’da veya gerçek telefonda çalıştırın. Sizin dokunuşlarınız da ajanınızınkiler de, her istek ve log satırı da tek bir zaman çizgisine düşer.',
    route: '{names} kullanıyorsanız bunu terminale yapıştırın:',
    mac: 'Mac uygulamasını indirin',
    needs:
      'Hangi yapay zekâ uygulamalarınıza ekleneceğini sorar. Mac ve Node 22 ya da üzeri gerekir.',
    macNeeds: 'Ücretsiz ve açık kaynak. Apple silicon, macOS 13.5 ya da üzeri.',
  },
  clock: {
    name: 'Örnek mağazanın bir çalıştırması, tek bir zaman çizgisinde',
    phone: 'Örnek mağazanın telefonu',
    back: 'Geri',
    open: 'Shop’u yeniden aç',
    play: 'Oynat',
    pause: 'Duraklat',
    prev: 'Önceki adım',
    next: 'Sonraki adım',
    crash: 'Çökmeye git',
    take: 'Telefonu siz alın',
    live: 'Canlı: telefon sizde',
    moment: 'Gösterilen an',
    who: { agent: 'Ajan', you: 'Siz' },
    requests: 'Ağ',
    log: 'Log',
    read: 'Ekranı okudu',
    tapped: 'Dokundu: {name}',
    died: 'Uygulama çöktü',
    request: 'İstek',
    noRequest: 'Hiç istek çıkmadı',
    quiet: 'Yeni satır yok',
    slips: {
      past: ['Çizgiyi sürükleyin.', 'Telefon, istek ve log da onunla birlikte geri gider.'],
      start: ['Hadi, bozun.', 'Sepete üç paket kahve çekirdeği koyup siparişi verin.'],
      cart: ['Sepette {count} ürün var.', 'Aynı üründen üç tane olunca iş ilginçleşiyor.'],
      ready: ['Üç oldu.', 'Şimdi sepeti açın, ödemeye geçin ve siparişi verin.'],
      placed: ['{price}. Bu sorunsuz geçti.', 'Şimdi aynı üründen üç paket deneyin.'],
      dead: ['Bozdunuz!', 'Çizgiyi geri çekin, hemen öncesinde ne yaptığınıza bakın.'],
      mended: [
        'Düzeldi. Bir daha deneyin.',
        'Aynı üç paket kahve çekirdeğini alıp siparişi verin.',
      ],
      fixed: ['{price} ve hâlâ ayakta.', 'Aynı üç paket, bu kez düzeltmeyle.'],
    },
    source:
      'Ajanın çağrıları, süreleri ve çökme, kaydedilmiş gerçek bir çalıştırmadan: appdyno 1.8.0, iPhone 17 Pro simulator’ı, iOS 27.2, 2027-01-01. Çağrıların arasındaki beklemeler çıkarıldı. İstekler örnek olsun diye çizildi, çünkü örnek mağazanın sunucusu yok.',
  },
  both: {
    title: 'Bir el sizin, bir\u00a0el ajanınızın.',
    you: [
      'Elinizle, Mac uygulamasında',
      'Bütün simulator’lar, emulator’lar ve telefonlar tek pencerede. Orada tıklar, yazar, kaydırırsınız; zaman çizgisinde geri gidip ekranın o anki hâlini görürsünüz.',
    ],
    agent: [
      'Tek cümleyle, yapay zekâ uygulamanızda',
      'Script yazmazsınız. Ajan ekranı okur, nereye dokunacağını kendisi bulur; her yanıtla birlikte açılan ekran da gelir.',
    ],
    prompt: 'dev.appdyno.shop’u aç, üç paket kahve çekirdeği al ve neyin bozulduğunu söyle.',
    asked: 'Sizin isteğiniz',
    did: 'Ajanın yaptıkları',
    sum: 'Çökmeye kadar {calls} çağrı',
    found: 'Bulduğu',
    cause: 'discount(forQuantity:), total(of:) içinden çağrılıyor',
    after:
      'Çökme, ona yol açan dokunuşun yanıtında gelir; rapor da fonksiyonun adını verir. Ajanın kodunuzu açıp düzeltmesi için bu kadarı yeter.',
    more: 'Mac uygulamasını gezin',
    shot: 'Karanlık görünümüyle hub: alışveriş örneğinin ödeme ekranı bir iPhone 17 Pro simulator’ında, bir yapay zekâ istemcisinin Place order’a dokunduğu andaki hâliyle. Altındaki şerit istemciyi ve bu adımı söylüyor; zaman çizgisinde istemcinin adımları, crash, işlemci ve bellek alt alta duruyor. Sağdaki Olaylar şöyle başlıyor: Shop çöktü, Fatal error: Index out of range',
  },
  network: {
    title: 'Uygulama ne istedi, karşılığında ne geldi?',
    sub: 'Ağ penceresi bütün istekleri, her birini hemen önceki dokunuşla birlikte listeler. İşinize yarayanları ayırın, birini açın, değiştirip yeniden gönderin.',
    show: 'Göster',
    filters: ['Hepsi', 'Sorunlular', '500 ms’den yavaşlar', 'Ödeme'],
    left: 'Her isteğin çıktığı an',
    columns: ['İstek', 'Durum', 'Süre'],
    unanswered: 'yok',
    worked: 'Başarılı ödemeden farkı',
    nothing: 'yok',
    copy: 'Şu biçimde kopyala',
    example:
      'Bu, depomuzdaki örnek yakalama: iki kez başarısız olup sonra geçen bir ödeme. Rehber onu tek komutla, cihaz gerekmeden listeleyip karşılaştırır.',
    more: 'Bir ağ hatasını bulmak',
    also: [
      [
        'Sunucunun yerine geçin',
        'Kendi kuralınızla 500 dönün, boş liste yollayın ya da yanıtı geciktirin.',
      ],
      [
        'Saklanan koşullar',
        'Host, durum, süre, boyut, bir başlık ya da JSON’daki bir değer. Hepsini bir adla saklayın.',
      ],
      ['Kendi sütunlarınız', 'Her isteğin yanına bir başlığı ya da bir JSON değerini koyun.'],
      ['Renk ve not', 'Bir isteği işaretleyin. Kaydettiğiniz HAR’a ikisi de onunla gider.'],
      ['cURL ile başlayın', 'Yapıştırın; değiştirip gönderebileceğiniz bir istek olarak açılır.'],
      [
        'Üst üste birkaç kez gönderin',
        'Yanıtların nerede ayrıldığını ve her birinin ne kadar sürdüğünü görün.',
      ],
      ['Okunur gövdeler', 'JSON ağaç olarak, XML ve HTML düzenli, kalanı bayt bayt.'],
      [
        'OpenAPI dosyası',
        'Endpoint’leri seçin: gerçek yanıtlarının türleri dosyaya yazılır, değerleri yazılmaz.',
      ],
    ],
    hidden: 'Token’lar ve parolalar, siz bakarken bile ajandan gizlidir.',
  },
  keep: {
    title: 'Ajanın bir kez yaptığı, sizde test olarak kalır.',
    sub: 'Aynı dokunuşlar deponuzda bir metin dosyası olur. Mac’inizde ya da CI’da yapay zekâ olmadan yeniden çalışır, hata düzelene kadar da başarısız olur.',
    switch: 'Düzeltmeyi uygula',
    fix: 'Düzeltme: discounts[min(quantity, discounts.count - 1)]',
    placed: 'Order placed: $41.33',
    before: 'Uygulama Place order’da hâlâ çöküyor. Test de işini yapıyor.',
    after: 'Üç paket, $41.33. Hata bir gün geri gelirse size bunu bu test söyler.',
    again: 'Düzeltilmiş uygulamada yine üç paket alın',
    more: 'Flow’lar nasıl çalışır',
  },
  asks: {
    title: 'Siz olsanız ne sorardınız?',
    sub: 'Hepsi bugün çalışıyor. Birini kopyalayıp kendi uygulamanızda deneyin.',
    items: [
      {
        ask: 'Neden çöktü?',
        answer:
          'Çökmeyi, etrafındaki log satırlarını ve çökmenin olduğu fonksiyonun adını alırsınız.',
        tools: ['read_logs', 'read_screen'],
        link: ['Kanıt toplama', '/docs/guides/evidence/'],
      },
      {
        ask: 'Ödeme başarısız oldu. Sunucu ne dedi?',
        answer:
          'Uygulamanın isteklerini kaydeder, önceki denemeden beri neyin değiştiğini gösterir. İsterseniz sunucunun yerine geçer: 500 döner, geç yanıt verir ya da boş liste yollar.',
        tools: ['capture_network'],
        link: ['Kanıt toplama', '/docs/guides/evidence/'],
      },
      {
        ask: 'Bu toplam neden yanlış?',
        answer:
          'iOS simulator’ında ya da geliştirme build’i kurulu bir iPhone’da uygulamayı kodunuzdaki satırda durdurur, oradaki değişkenleri okur ve uygulamayı sürdürür. Android’de henüz breakpoint yok, yalnızca her thread’in ne yaptığını söyler.',
        tools: ['debug_app'],
        link: ['Hata ayıklayıcı', '/docs/reference/debugger/'],
      },
      {
        ask: 'Açılış yavaşladı mı?',
        answer:
          'Açılışı, kaydırmayı, belleği ve enerjiyi Apple’ın ve Google’ın kendi araçlarıyla ölçer, sakladığınız baseline’la karşılaştırır. Örnekler karar vermeye yetmiyorsa tahmin yürütmez, “Karar verilemedi” der.',
        tools: ['measure_performance', 'compare_performance'],
        link: ['Performans ölçümü', '/docs/guides/performance/'],
      },
      {
        ask: 'VoiceOver kullanan biri bunu satın alabilir mi?',
        answer: 'Ekranı WCAG 2.2’ye göre inceler, öğeyi gösterir, değiştirilecek API’yi söyler.',
        tools: ['check_screen'],
        link: ['Erişilebilirlik baseline’ı', '/docs/guides/accessibility-baseline/'],
      },
      {
        ask: 'Ödeme testini elimdeki bütün cihazlarda çalıştır.',
        answer:
          'Kayıtlı testler yapay zekâ olmadan yan yana çalışır. Elinize başarısızların en üstte olduğu tek bir sayfa, JUnit dosyası ve pull request özeti geçer.',
        tools: ['appdyno test'],
        link: ['CI ve sürümler', '/docs/reference/ci/'],
      },
    ],
    all: '{tools} aracın hepsine bakın',
  },
  devices: {
    title: 'Elinizdeki cihazlarda çalışır.',
    sub: 'Her ad, o cihazı hazırlayan rehbere götürür.',
    read: 'Ekranı okuma',
    tap: 'Dokunma',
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
    versions: 'iOS 17 ve üzeri, Android 8.0 (API 26) ve üzeri.',
    linux: 'Linux’ta sunucu, komut satırı ve kütüphane Android’i kullanır.',
    cloud: {
      title: 'Elinizde olmayan bir telefon mu?',
      text: 'Kendi hesabınızla, flow’lar ve ajan BrowserStack’in ve TestMu’nun gerçek telefonlarında da çalışır.',
      more: 'Buluttaki telefonlar',
      guide: '/docs/guides/cloud-phones/',
    },
    benchmarks: 'Bütün ölçümler',
    limits: 'Henüz yapamadıkları',
    limitItems: [
      'Bir iPhone’un canlı görüntüsü deneyseldir ve Apple’ın belgelenmemiş servislerine dayanır.',
      'Gerçek bir iPhone, APNs kurulana kadar push almaz; testlerde henüz hiçbir push Apple’ın ya da Google’ın kendi sunucularından geçmedi.',
      'iOS cihazları, canlı pencere ve Mac uygulaması için bir Mac gerekir.',
    ],
  },
  trust: {
    title: 'appdyno verilerinizi kendiliğinden hiçbir yere göndermez.',
    items: [
      'Kendi bulutu yok, hesap yok, telemetri yok. Ajanın okudukları, ona gösterdiğiniz her şey gibi, kullandığınız yapay zekâ uygulamasına gider.',
      'Yalnızca BrowserStack’i ya da TestMu’yu kendiniz ayarlar ve bir telefonunu seçerseniz build’iniz o şirkete gider.',
      'Hangi cihaza, uygulamaya ve bağlantıya dokunabileceğine siz karar verirsiniz.',
      'İstediğinizi durup size sormadan yapar. Gerçek bir telefonda silmeyi, yeniden başlatmayı ve aramayı size bırakır.',
    ],
    security: 'Güvenlik politikası',
    news: 'Yenilikler',
    changelog: 'Değişiklikler',
  },
  close: {
    title: 'Sıra sizde.',
    sub: 'Bunu yapıştırın, yapay zekâ uygulamanızı yeniden başlatın, bir simulator açın ya da telefonunuzu takın ve sorun:',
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
        q: 'MCP nedir, hangi yapay zekâ uygulamaları appdyno’yu kullanabilir?',
        a: 'MCP, yapay zekâ uygulamalarının bilgisayarınızdaki araçlara ulaşmak için kullandığı açık standarttır. Yerel bir MCP sunucusu başlatabilen her uygulama appdyno’yu kullanabilir. {tested} tek tek bağlanıp test edildi; {untried} ve diğerlerinin de çalışmasını bekliyoruz, ama henüz denemedik. npx -y appdyno install Mac’inizdekileri bulur ve appdyno’yu seçtiklerinize ekler.',
      },
      {
        q: 'Çalıştırmak için ne gerekir?',
        a: 'Bir Mac ve Node 22 ya da üzeri; yalnızca Android için Linux da olur. Mac uygulaması Node’u kendisi getirir, Apple silicon ve macOS 13.5 ya da üzeri gerekir. iOS için Xcode, Android için adb gerekir.',
      },
      {
        q: 'Uygulamamı değiştirmem gerekir mi?',
        a: 'Hayır. appdyno uygulamayı kurulu olduğu gibi, ekranda yazanlara bakarak kullanır. Bir Android uygulamasının isteklerini uygulamanın içinden okumak gibi birkaç iş için debuggable bir build gerekir.',
      },
      {
        q: 'Kayıtlı bir test yapay zekâya ihtiyaç duyar mı?',
        a: 'Hayır. Flow, adımlardan oluşan bir dosyadır: appdyno test onu model olmadan, her cihazda ve CI’da çalıştırır.',
      },
      {
        q: 'Başka bir aracın YAML’ıyla yazılmış testlerimiz var. Baştan mı yazacağız?',
        a: 'Hayır. appdyno run-flow import bunların bulunduğu klasörü okur ve her test için bir flow yazar; aldığı biçimin adı dokümanlardadır. Burada karşılığı olmayan bir komut, çalıştırmanın durduğu ve oraya ne yazılacağını söyleyen bir satır olur; hiçbir şey sessizce atlanmaz.',
      },
      {
        q: 'Erişilebilirliği denetler mi?',
        a: 'Evet. Bir ekranı WCAG 2.2’ye göre değerlendirir, her bulgunun ne kadar kesin olduğunu ve neyin ölçüldüğünü söyler, değiştirilecek API’yi adlandırır. Depoda tutulan bir baseline, CI’ı yalnızca yeni bir bulguda başarısız kılar. Hiçbir yanıt uygunluk iddia etmez.',
      },
      {
        q: 'Ücretsiz mi, verilerim nereye gidiyor?',
        a: 'appdyno ücretsizdir ve MIT lisansıyla açık kaynaktır. Mac’inizde çalışır, verilerinizi kendiliğinden hiçbir yere göndermez. Ajanın okudukları, örneğin ekrandaki yazılar ya da bir log, ona gösterdiğiniz her şey gibi kullandığınız yapay zekâ uygulamasına gider. BrowserStack’in ya da TestMu’nun bir telefonunda çalıştırmayı seçerseniz build’iniz o şirkete gider.',
      },
      {
        q: 'Bir ajan telefonumu silebilir mi?',
        a: 'Hiçbir araç bir cihazı silmez ya da sıfırlamaz. Gerçek bir telefonda, telefonun kendi silme düğmesine bir dokunuş, sunucuyu başlatırken izin vermediyseniz reddedilir. Dili İngilizce ya da Türkçe olmayan bir iPhone’da appdyno o düğmeyi tanımayabilir. Bir ajan size sormadan bir uygulamanın verisini silebilir ya da uygulamayı kaldırabilir; yanıt bunu söyler.',
      },
    ],
  },
};
