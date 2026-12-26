import type { HomeWords } from './en.ts';

/** The home page's words in Turkish, key for key with `en.ts`. */
export const tr: HomeWords = {
  hero: {
    title: 'Yapay zekâ ajanınıza bir telefon verin.',
    sub: 'iOS ya da Android uygulamanızı denemesini isteyin. Simulator’da ya da gerçek telefonda adım adım gezer, neyin neden bozulduğunu gösterir, geriye bir test bırakır.',
    route: '{names} kullanıyorsanız bunu terminale yapıştırın:',
    mac: 'Mac uygulamasını indirin',
    macNeeds:
      'Ücretsiz ve açık kaynak. Mac uygulaması Apple silicon ve macOS 13.5 ya da daha yenisini ister.',
  },
  shop: {
    name: 'Denemeniz için örnek mağaza',
    back: 'Geri',
    open: 'Shop’u yeniden aç',
    slips: {
      start: ['Hadi, bozun.', 'Sepete üç paket kahve çekirdeği koyup siparişi verin.'],
      cart: ['Sepette {count} ürün var.', 'Aynı üründen üç tane olunca iş ilginçleşiyor.'],
      ready: ['Üç oldu. Harika.', 'Şimdi sepeti açın, ödemeye geçin ve siparişi verin.'],
      placed: ['{price}. Bu sorunsuz geçti.', 'Şimdi aynı üründen üç paket deneyin.'],
      dead: ['Bozdunuz!', 'İndirim listesi aynı üründen üç tane beklemiyordu, uygulama çöktü.'],
      fixed: ['{price} ve hâlâ ayakta.', 'Aynı üç paket, bu kez düzeltmeyle.'],
    },
    watch: 'Şimdi bir ajan bulsun, izleyin',
    model: 'Örnek uygulamamızın bir modeli; fiyatları, indirimleri ve hatası gerçek.',
  },
  loop: {
    title: 'Elle yedi dokunuş. Ajanla tek cümle.',
    sub: 'Aynı hatayı bu kez bir ajan buluyor. iPhone simulator’ında kaydedilmiş gerçek bir çalıştırma, her çağrı süresiyle.',
    prompt: 'dev.appdyno.shop’u aç, üç paket kahve çekirdeği al ve neyin bozulduğunu söyle.',
    asked: 'Siz istediniz',
    did: 'O yaptı',
    sum: '{calls} çağrı',
    notes: {
      ask: [
        'Kendi cümlenizle söyleyin',
        'Yazacağınız bir script yok. Ajan ekranı okur, nereye dokunacağını kendisi bulur.',
      ],
      act: [
        'Dokunur, sonra bakar',
        'Her dokunuş, açtığı ekranla yanıt verir. Sıradaki adım tahmine kalmaz.',
      ],
      died: [
        'Bozan dokunuş bunu kendisi söyler',
        'Çökme aynı yanıtta gelir, yanında logun son satırlarıyla.',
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
      'appdyno 1.6.0 ile, iOS 27.2 yüklü bir iPhone 17 Pro simulator’ında, 2026-12-18’de kaydedildi.',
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
        link: ['Kanıt toplamak', '/docs/guides/evidence/'],
      },
      {
        ask: 'Ödeme başarısız oldu. Sunucu ne dedi?',
        answer:
          'Uygulamanın isteklerini kaydeder, önceki denemeden beri neyin değiştiğini gösterir. İsterseniz sunucunun yerine geçer: 500 döner, geç yanıt verir ya da boş liste yollar.',
        tools: ['capture_network'],
        link: ['Kanıt toplamak', '/docs/guides/evidence/'],
      },
      {
        ask: 'Açılış yavaşladı mı?',
        answer:
          'Açılışı, kaydırmayı, belleği ve enerjiyi Apple’ın ve Google’ın kendi araçlarıyla ölçer, sakladığınız baseline’la karşılaştırır. Eldeki örnekler karar vermeye yetmiyorsa bunu da söyler.',
        tools: ['measure_performance', 'compare_performance'],
        link: ['Performansı ölçmek', '/docs/guides/performance/'],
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
    title: 'Siz de izleyin, istediğiniz an devralın.',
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
    shot: 'Hub karanlık görünümünde: bir yapay zekâ istemcisi kaydırırken alışveriş örneğinin listesinde canlı bir iPhone 17 Pro simulator’ı, araç çubuğunda Yapay zekâ yönetiyor; Performans paneli görüntüyü saniyede 46 karede, CPU’yu %39’da, belleği 56 MB’ta okuyor',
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
    versions: 'iOS 17 ya da daha yenisi, Android 8.0 (API 26) ya da daha yenisi.',
    linux: 'Linux’ta sunucu, komut satırı ve kütüphane Android’i kullanır.',
    limits: 'Sınırlar, açıkça',
    limitItems: [
      'Bir iPhone’un canlı görüntüsü deneyseldir ve Apple’ın belgelenmemiş servislerine dayanır.',
      'Gerçek bir iPhone, APNs kurulana kadar push almaz; testlerde henüz hiçbir push Apple’ın ya da Google’ın kendi sunucularından geçmedi.',
      'iOS cihazları, canlı pencere ve Mac uygulaması bir Mac ister.',
    ],
  },
  trust: {
    title: 'appdyno verilerinizi hiçbir yere göndermez.',
    items: [
      'Bulut yok, hesap yok, telemetri yok. Ajanın okudukları, ona gösterdiğiniz her şey gibi, kullandığınız yapay zekâ uygulamasına gider.',
      'Hangi cihaza, uygulamaya ve bağlantıya dokunabileceğine siz karar verirsiniz.',
      'Veri kaybettiren her işi bir kişi onaylar. Hiçbir araç bir cihazı silmez.',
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
        a: 'MCP, yapay zekâ uygulamalarının bilgisayarınızdaki araçlara ulaşmak için kullandığı açık standarttır. Yerel bir MCP sunucusu başlatabilen her uygulama appdyno’yu kullanabilir. {tested} tek tek bağlanıp test edildi; {untried} ve diğerleri çalışmalı, denenmedi. npx -y appdyno install Mac’inizdekileri bulur ve appdyno’yu seçtiklerinize ekler.',
      },
      {
        q: 'Çalıştırmak için ne gerekir?',
        a: 'Bir Mac ya da, yalnızca Android için, Linux; ve Node 22 ya da daha yenisi. Mac uygulamasıyla Node birlikte gelir; uygulama Apple silicon üzerinde macOS 13.5 ya da daha yenisiyle çalışır. iOS için Xcode, Android için adb gerekir.',
      },
      {
        q: 'Uygulamamı değiştirmem gerekir mi?',
        a: 'Hayır. appdyno uygulamayı kurulu olduğu gibi, ekranda yazanlara bakarak kullanır. Bir Android uygulamasının isteklerini uygulamanın içinden okumak gibi birkaç iş debuggable bir build ister.',
      },
      {
        q: 'Kayıtlı bir test yapay zekâya ihtiyaç duyar mı?',
        a: 'Hayır. Flow, adımlardan oluşan bir dosyadır: appdyno test onu model olmadan, her cihazda ve CI’da çalıştırır.',
      },
      {
        q: 'Erişilebilirliği denetler mi?',
        a: 'Evet. Bir ekranı WCAG 2.2’ye göre değerlendirir, her bulgunun ne kadar kesin olduğunu ve neyin ölçüldüğünü söyler, değiştirilecek API’yi adlandırır. Depoda tutulan bir baseline, CI’ı yalnızca yeni bir bulguda başarısız kılar. Hiçbir yanıt uygunluk iddia etmez.',
      },
      {
        q: 'Ücretsiz mi, verilerim nereye gidiyor?',
        a: 'appdyno ücretsizdir ve MIT lisansıyla açık kaynaktır. Mac’inizde çalışır, verilerinizi kendisi hiçbir yere göndermez. Ajanın okudukları, örneğin ekrandaki yazılar ya da bir log, ona gösterdiğiniz her şey gibi kullandığınız yapay zekâ uygulamasına gider.',
      },
      {
        q: 'Bir ajan telefonumu silebilir mi?',
        a: 'Hayır. Hiçbir araç bir cihazı silmez ya da sıfırlamaz; veri kaybettiren her işlemi, yapılmadan önce bir kişi onaylar.',
      },
    ],
  },
};
