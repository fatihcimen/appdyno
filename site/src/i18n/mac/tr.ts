import type { MacWords } from './en.ts';

/** The Mac app page's words in Turkish, key for key with `en.ts`. */
export const tr: MacWords = {
  title: 'Mac için appdyno: her simulator ve telefon tek pencerede',
  crumb: 'Mac uygulaması',
  description:
    'Her simulator, emulator ve telefon tek pencerede canlı, performansı ve ağı yanında; bir yapay zekâ ajanı kullanırken. Homebrew ya da .dmg ile kurulur.',
  heading: 'Her simulator ve telefon tek Mac penceresinde',
  sub: 'Bir ajan cihazı kullanırken siz de dokunun. Uygulamanızın çalışırken ne kadar kaynak harcadığını ve yaptığı her isteği görün.',
  get: 'Edinin',
  brew: 'Ya da Homebrew ile:',
  dmg: 'Dosyayı açıp uygulamayı Applications’a sürükleyin.',
  download: 'Mac için indirin',
  needs: 'Apple silicon ve macOS 13.5 ya da üzeri gerekir. Node uygulamayla birlikte gelir.',
  clients:
    'Cihazlarınızı bir yapay zekâ uygulaması da kullansın isterseniz kenar çubuğunda Yapay Zekâ İstemcileri’ni açın, kullandığınızı ekleyin ve onu yeniden başlatın.',
  hub: 'Hub karanlık görünümünde: bir yapay zekâ istemcisi kaydırırken alışveriş örneğinin listesinde canlı bir iPhone 17 Pro simulator’ı, araç çubuğunda Yapay zekâ yönetiyor; Performans paneli görüntüyü saniyede 73 karede, CPU’yu %44’te, belleği 61 MB’ta okuyor.',
  hubSource: 'appdyno 1.7.0 ile, canlı bir simulator’da, 2026-12-27’de alındı.',
  tour: {
    title: 'Pencerede neler var',
    ask: 'Yakından bakmak için bir bölüm seçin',
    whole: ['Pencerenin tamamı', 'Solda cihazlar, ortada seçtiğiniz cihaz, sağda ne yaptığı.'],
    parts: [
      [
        'Bu Mac’teki her cihaz',
        'Simulator’lar, emulator’lar ve telefonlar, her birinin ne yaptığıyla. Buradan başlatın ya da yenisini oluşturun.',
      ],
      [
        'Kim kullanıyor',
        'Bir yapay zekâ istemcisi çalışırken araç çubuğunda görünür. Ne o sizi bekler ne siz onu.',
      ],
      ['Cihazın kendisi', 'Telefonda olduğu gibi tıklayın, yazın ve kaydırın.'],
      [
        'Uygulama ne yapıyor',
        'Kare hızı, CPU ve bellek anında. Ağ, log’lar ve uygulamanın verisi bir sekme ötede.',
      ],
    ],
  },
  network: {
    title: 'Her isteğin hangi dokunuştan geldiğini görün',
    text: 'Her istek, hemen öncesinde sizin ya da bir ajanın yaptığı işin altında durur. Düzenli aralıklarla gelenler ayrı yerdedir. Kayıt sürerken başlıklarda ve gövdelerde arayabilirsiniz.',
    shot: 'Eyleme göre gruplanmış Ağ penceresi: Test Client’ın Show more recommendations öğesine dokunuşunun altında iki feed isteği, Düzenli Aralıklarla’nın altında bağlantısı kopan bir video, Kendiliğinden’in altında internet bulamayan bir resim; her birinin başlangıcı, süresi ve boyutuyla; kenar çubuğunda da çağrılan host’lar.',
  },
  changes: {
    title: 'Son denemeden beri neyin değiştiğini görün',
    text: 'İki istek yan yana, değer değer: sorgu, başlıklar ve gövde. Tarih ya da isteğin kendi kimliği her seferinde değişir, o yüzden sayılmaz. Sonra birini düzenleyip yeniden gönderin.',
    shot: 'Ağ penceresinde seçili iki feed isteği ve yanlarında açık Farklar: page, sorguda ve yanıt gövdesinde 2’den 3’e geçmiş, gizli bir değer de farklı.',
  },
  rules: {
    title: 'Sunucunun ne yanıtlayacağına siz karar verin',
    text: '500 döndürün, bağlantıyı koparın, 3G hızına düşürün ya da isteği durdurup elle düzenleyin. Ajan da aynı kuralları kurar, siz burada görürsünüz.',
    shot: 'Bir ajanın kurduğu kuralın formu, istek listesinin yanında: pay.example.test/v1/pay adresine giden bir POST her seferinde 503 Service Unavailable ile yanıtlanıyor.',
  },
  selfTest:
    'Uygulamanın kendi testinde, example.test sunucularına yapılmış örnek istekler: gerçek trafik yok.',
  docs: 'Pencerenin tüm ayrıntıları',
  end: {
    title: 'Mac’inize bir raf dolusu telefon koyun.',
    sub: 'Ücretsiz ve açık kaynak. Güncellemeleri kendisi denetler.',
  },
};
