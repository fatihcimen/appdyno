import type { HomeWords } from './en.ts';

/** The home page's words in Turkish, key for key with `en.ts`. */
export const tr: HomeWords = {
  hero: {
    title: 'Yapay zekâ ajanınıza bir telefon verin.',
    sub: 'iOS ya da Android uygulamanızı denemesini isteyin. Simulator’da ya da gerçek telefonda adım adım gezer, neyin neden bozulduğunu gösterir, size de bir test bırakır.',
    route: '{names} kullanıyorsanız bunu terminale yapıştırın:',
    mac: 'Mac uygulamasını indirin',
    macNeeds:
      'Ücretsiz ve açık kaynak. Mac uygulaması için Apple silicon ve macOS 13.5 ya da üzeri gerekir.',
  },
  shop: {
    name: 'Denemeniz için örnek mağaza',
    back: 'Geri',
    open: 'Shop’u yeniden aç',
    slips: {
      start: ['Hadi, bozun.', 'Sepete üç paket kahve çekirdeği koyup siparişi verin.'],
      cart: ['Sepette {count} ürün var.', 'Aynı üründen üç tane olunca iş ilginçleşiyor.'],
      ready: ['Üç oldu.', 'Şimdi sepeti açın, ödemeye geçin ve siparişi verin.'],
      placed: ['{price}. Bu sorunsuz geçti.', 'Şimdi aynı üründen üç paket deneyin.'],
      dead: ['Bozdunuz!', 'İndirim listesi aynı üründen üç tane beklemiyordu, uygulama çöktü.'],
      mended: [
        'Düzeldi. Bir daha deneyin.',
        'Aynı üç paket kahve çekirdeğini alıp siparişi verin.',
      ],
      fixed: ['{price} ve hâlâ ayakta.', 'Aynı üç paket, bu kez düzeltmeyle.'],
    },
    watch: 'Şimdi bir ajan bulsun, izleyin',
    model: 'Örnek uygulamamızın bir modeli; fiyatları, indirimleri ve hatası gerçek.',
  },
  loop: {
    title: 'Elle yedi dokunuş. Ajanla tek cümle.',
    sub: 'Aynı hatayı bu kez bir ajan buluyor. iPhone simulator’ında kaydedilmiş gerçek bir çalıştırma, her çağrı süresiyle.',
    prompt: 'dev.appdyno.shop’u aç, üç paket kahve çekirdeği al ve neyin bozulduğunu söyle.',
    asked: 'Sizin isteğiniz',
    did: 'Ajanın yaptıkları',
    sum: 'Çökmeye kadar {calls} çağrı',
    notes: {
      ask: [
        'Kendi cümlenizle söyleyin',
        'Yazacağınız bir script yok. Ajan ekranı okur, nereye dokunacağını kendisi bulur.',
      ],
      act: [
        'Dokunur, sonra bakar',
        'Her dokunuşun yanıtında açılan ekran da gelir. Ajan sonraki adımı tahmin etmez.',
      ],
      died: [
        'Çökme, dokunuşun yanıtında gelir',
        'Ayrıca aramazsınız: log’un son satırları da aynı yanıttadır.',
      ],
      cause: [
        'Çökme raporu fonksiyonun adını verir',
        'Ajanın kodunuzu açıp düzeltmesi için bu kadarı yeter.',
      ],
    },
    cause: 'discount(forQuantity:), total(of:) içinden çağrılıyor',
    recording: 'Kaydı oynat',
    stop: 'Kaydı durdur',
    shot: 'Gerçek bir çalıştırma: bir MCP istemcisi, appdyno hub’ındaki bir iPhone simulator’ında Shop örneğinin ödeme adımlarından geçiyor; sepete üç paket kahve çekirdeği koyup Place order’a geliyor ve uygulama çöküyor. Altında çağrılardan çizilen bir şerit her çağrıyı süresiyle ve son yanıtı gösteriyor: APP_NOT_RUNNING, Fatal error: Index out of range.',
    times:
      'appdyno 1.7.0 ile, iOS 27.2 yüklü bir iPhone 17 Pro simulator’ında, 2026-12-27’de kaydedildi.',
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
  mac: {
    title: 'Omzunun üstünden izleyin.',
    sub: 'Mac uygulaması bütün simulator’ları, emulator’ları ve telefonları tek pencerede gösterir. Ajan çalışırken siz de aynı pencerede tıklayabilir, yazabilir, kaydırabilirsiniz.',
    points: [
      ['Uygulama ne yapıyor, görün', 'Kareler, CPU ve bellek anında karşınızda.'],
      [
        'Her isteği okuyun',
        'Başlıkları ve gövdesiyle. Yanıtı değiştirin, bekletin ya da yavaşlatın.',
      ],
      [
        'Yapay zekâ uygulamalarınızı bağlayın',
        'Mac’inizdekileri bulur, ayarlarını sizin için yapar.',
      ],
    ],
    more: 'Mac uygulamasını gezin',
    shot: 'Hub karanlık görünümünde: bir yapay zekâ istemcisi kaydırırken alışveriş örneğinin listesinde canlı bir iPhone 17 Pro simulator’ı, araç çubuğunda Yapay zekâ yönetiyor; Performans paneli görüntüyü saniyede 73 karede, CPU’yu %44’te, belleği 61 MB’ta okuyor',
  },
  devices: {
    title: 'Elinizdeki cihazlarda çalışır.',
    sub: 'Her birini hazırlayan bir rehber var.',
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
    speed: 'Bir çağrı ne kadar sürer',
    benchmarks: 'Bütün ölçümler',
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
