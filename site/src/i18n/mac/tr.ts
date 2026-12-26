import type { MacWords } from './en.ts';

/** The Mac app page's words in Turkish, key for key with `en.ts`. */
export const tr: MacWords = {
  title: 'appdyno Mac uygulaması: her cihaz tek pencerede, performansı ve ağıyla',
  crumb: 'Mac uygulaması',
  description:
    'Mac’inizdeki her simulator’ı, emulator’ı ve telefonu tek pencerede, canlı, performansı ve ağıyla yan yana gösteren bir Mac uygulaması; bir yapay zekâ ajanı onu kullanırken. Homebrew ya da .dmg ile kurulur.',
  heading: 'Mac uygulaması',
  sub: 'Bu Mac’teki her cihaz tek pencerede; ajan kullanırken siz de dokunabilirsiniz, performansı ve ağı yanında.',
  get: 'Edinin',
  brew: 'Ya da Homebrew ile:',
  dmg: 'Son sürümün .dmg dosyası: uygulamayı Applications’a sürükleyin.',
  download: 'Mac için indirin',
  needs: 'Apple silicon, macOS 13.5 ya da daha yenisi. Kendi Node’unu taşır.',
  clients:
    'Tek başına da çalışır. Cihazlarınızı bir yapay zekâ istemcisi de kullansın isterseniz kenar çubuğundaki Yapay Zekâ İstemcileri’ni açın, kullandığınız istemcinin yanındaki Ekle’yi seçin ve o istemciyi yeniden başlatın.',
  hub: 'Hub karanlık görünümünde: bir yapay zekâ istemcisi kaydırırken alışveriş örneğinin listesinde canlı bir iPhone 17 Pro simulator’ı, araç çubuğunda Yapay zekâ yönetiyor; Performans paneli görüntüyü saniyede 46 karede, CPU’yu %39’da, belleği 56 MB’ta okuyor.',
  hubSource: 'README’nin gösterdiği hub, canlı bir simulator’da alındı.',
  network: {
    title: 'Uygulamanın ağı, istek istek',
    text: 'Her istek başlıkları, gövdesi ve süresinin nasıl geçtiğiyle. Seçtiğiniz biri kendi penceresinde açılır, bir başkasıyla karşılaştırılır, cURL, fetch ya da URLSession olarak kopyalanır, sahte bir yanıtla yanıtlanır ya da olduğu gibi veya düzenlenerek yeniden gönderilir.',
    shot: 'Ağ penceresi: example.test sunucularına dört istek, biri seçili, JSON gövdesi gösteriliyor ve eylem menüsü açık: Adresi Kopyala, cURL Olarak Kopyala, Yalnızca Bu Host’u Göster, Yinele, Düzenle ve Yinele, Bu Yanıtı Sahtele, Bunun Gibi İstekleri Duraklat ve dahası.',
  },
  rules: {
    title: 'Yanıtlayan, başarısız kılan, duraklatan ya da yavaşlatan kurallar',
    text: 'Bir kural istekleri yöntemine, sunucusuna, yoluna ve başka neye uymaları gerektiğine göre alır; sonra bir durum ve gövdeyle yanıtlar, seçtiğiniz bir biçimde başarısız kılar, başka yere gönderir ya da düzenlemeniz için duraklatır. Bir ajanın kurduğu kuralların aynısıdır; hız menüsünde de ajanın adını verdiği kısıtlamalar vardır.',
    shot: 'Ağ penceresinin Kuralları: pay.example.test’e bir POST’u 503 ile yanıtlayan, bir ajanın kurduğu kural düzenleyicisinde açık; bir feed isteğini çevrimdışı bırakan kural kapalı.',
  },
  selfTest:
    'Uygulamanın kendi öz testinden; example.test sunucularına yapılmış örnek isteklerle çizildi: gerçek trafik yok.',
  more: {
    title: 'Ayrıca',
    items: [
      [
        'Kullanan ajan, görünür',
        'Cihazın üstündeki bir kapsül bir yapay zekâ istemcisinin onu kullandığını söyler; siz de aynı anda dokunabilirsiniz.',
      ],
      [
        'Anında performans',
        'Kare hızı, CPU ve bellek canlı okunur; Açılışı Ölç, Kaydırmayı Ölç ve Akışı Ölç bir tık uzakta.',
      ],
      [
        'Seçtiğiniz yapay zekâ istemcileri',
        'Yapay Zekâ İstemcileri bu Mac’teki MCP istemcilerini listeler: appdyno’yu istediklerinize tek tek ekleyin ve her birini test edin.',
      ],
    ],
  },
  docs: 'Pencere ve hub, eksiksiz',
};
