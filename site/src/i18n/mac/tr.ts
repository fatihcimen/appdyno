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
  hub: 'Hub karanlık görünümünde: bir yapay zekâ istemcisi kaydırırken alışveriş örneğinin listesinde canlı bir iPhone 17 Pro simulator’ı, araç çubuğunda Yapay zekâ yönetiyor; Performans paneli görüntüyü saniyede 46 karede, CPU’yu %39’da, belleği 56 MB’ta okuyor.',
  hubSource: 'appdyno 1.6.0 ile, canlı bir simulator’da, 2026-12-19’da alındı.',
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
    title: 'Her isteği okuyun',
    text: 'Başlıkları, gövdesi ve süresinin nereye gittiği. İkisini karşılaştırın, cURL olarak kopyalayın ya da değiştirip yeniden gönderin.',
    shot: 'Ağ penceresi: example.test sunucularına dört istek, biri seçili, JSON gövdesi gösteriliyor ve eylem menüsü açık: Adresi Kopyala, cURL Olarak Kopyala, Yalnızca Bu Host’u Göster, Yinele, Düzenle ve Yinele, Bu Yanıtı Sahtele, Bunun Gibi İstekleri Duraklat ve dahası.',
  },
  rules: {
    title: 'Sunucunun ne yanıtlayacağına siz karar verin',
    text: '500 döndürün, bağlantıyı koparın, 3G hızına düşürün ya da isteği durdurup elle düzenleyin. Ajan da aynı kuralları kurar, siz burada görürsünüz.',
    shot: 'Ağ penceresinin Kuralları: pay.example.test’e bir POST’u 503 ile yanıtlayan, bir ajanın kurduğu kural düzenleyicisinde açık; bir feed isteğini çevrimdışı bırakan kural kapalı.',
  },
  selfTest:
    'Uygulamanın kendi testinde, example.test sunucularına yapılmış örnek istekler: gerçek trafik yok.',
  docs: 'Pencerenin tüm ayrıntıları',
  end: {
    title: 'Mac’inize bir raf dolusu telefon koyun.',
    sub: 'Ücretsiz ve açık kaynak. Güncellemeleri kendisi denetler.',
  },
};
