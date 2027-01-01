import type { MacWords } from './en.ts';

/** The Mac app page's words in Turkish, key for key with `en.ts`. */
export const tr: MacWords = {
  title: 'Mac için appdyno: her simulator ve telefon tek pencerede',
  crumb: 'Mac uygulaması',
  description:
    'Her simulator, emulator ve telefon tek pencerede canlı, performansı ve ağı yanında; bir yapay zekâ ajanı kullanırken. Homebrew ya da .dmg ile kurulur.',
  heading: 'Her simulator ve telefon tek Mac penceresinde',
  sub: 'Bir ajan cihazı kullanırken siz de dokunun. Altındaki zaman çizgisi olan biteni tutar: her dokunuş, istek ve log satırı, yanında uygulamanın CPU’su ve belleği.',
  get: 'Edinin',
  brew: 'Ya da Homebrew ile:',
  dmg: 'Dosyayı açıp uygulamayı Applications’a sürükleyin.',
  download: 'Mac için indirin',
  needs: 'Apple silicon ve macOS 13.5 ya da üzeri gerekir. Node uygulamayla birlikte gelir.',
  clients:
    'Cihazlarınızı bir yapay zekâ uygulaması da kullansın isterseniz kenar çubuğunda Yapay Zekâ İstemcileri’ni açın, kullandığınızı ekleyin ve onu yeniden başlatın.',
  line: {
    name: 'Zaman çizgisi ve olaylarıyla bir cihaz, çizim',
    past: 'Geçmiş ekran: {time}',
    open: 'Zaman Çizgisini Göster',
    events: 'Olaylar',
    chips: ['Tümü', 'Sorunlar'],
    lanes: ['Adımlar', 'Ağ', 'Loglar', 'CPU', 'Bellek'],
    none: 'yanıt yok',
    source: 'Örnek veriyle bir çizim: istekler depomuzdaki örnek yakalamadan, gerisi uydurma.',
  },
  moment: {
    title: 'Bir ana tıklayın, ekran o ana dönsün.',
    rows: [
      [
        'Tıklama',
        'Ekranın o anki hâlini görün',
        'Cihaz geçmiş ekranını gösterir. Bir dokunuş ya da tuş onu canlıya döndürür.',
      ],
      [
        '⇧⌘Y',
        'Çizgiyi şeritlere açın',
        'Sizin ve ajanın yaptıkları, ağ, log’lar, CPU ve bellek alt alta. Bıraktığınız yükseklikte kalır, yer gerektiğinde kapanır.',
      ],
      ['← →', 'Olaydan olaya gidin', 'Shift’i basılı tutarsanız sorundan soruna.'],
    ],
    kept: 'Geçmiş ekranlar bellekte durur. Diske hiç yazılmaz, hiçbir ajana verilmez, pencereyi kapattığınızda da gider.',
  },
  hub: 'Karanlık görünümüyle hub: alışveriş örneğinin ödeme ekranı bir iPhone 17 Pro simulator’ında, bir yapay zekâ istemcisinin Place order’a dokunduğu andaki hâliyle. Altındaki şerit istemciyi ve bu adımı söylüyor; zaman çizgisinde istemcinin adımları, crash, işlemci ve bellek alt alta duruyor. Sağdaki Olaylar şöyle başlıyor: Shop çöktü, Fatal error: Index out of range.',
  hubSource: 'appdyno 1.8.0 ile, canlı bir simulator’da, 2027-01-01’de alındı.',
  tour: {
    title: 'Pencerede neler var',
    ask: 'Yakından bakmak için bir bölüm seçin',
    whole: [
      'Pencerenin tamamı',
      'Solda cihazlar, ortada seçtiğiniz cihaz ile zaman çizgisi, sağda olanlar.',
    ],
    parts: [
      [
        'Bu Mac’teki her cihaz',
        'Simulator’lar, emulator’lar ve telefonlar, her birinin ne yaptığıyla. Buradan başlatın ya da yenisini oluşturun.',
      ],
      [
        'Cihazın kendisi',
        'Telefonda olduğu gibi tıklayın, yazın ve kaydırın. Burada, dokunulduğu andaki ekranını gösteriyor.',
      ],
      [
        'Kim kullanıyor',
        'Ajanın adı ve son adımı. Devral’a bastığınızda siz cihazı kullanırken ajan bekler.',
      ],
      [
        'Zaman çizgisi',
        'Adımlar, ağ, log’lar, işlemci ve bellek alt alta. Bir işarete tıklayın, ekran o ana döner.',
      ],
      [
        'Olanlar, sırasıyla',
        'Her adım, istek ve çökme adıyla, en yenisi üstte. Ağ, log’lar ve uygulamanın verisi bir sekme ötede.',
      ],
    ],
  },
  traffic: {
    title: 'Trafiği okuyun, sonra değiştirin.',
    ask: 'Ağ penceresinde neye bakacağınızı seçin',
    also: [
      [
        'Koşullar',
        'Adres, host, yol, yöntem, durum, tür, süre, boyut, bir başlık, gövde ya da bir JSON değeri. Hepsi birden ya da herhangi biri; bir adla saklanır.',
      ],
      [
        'Yoğun saniyeler',
        'Listenin üstündeki çizgi ne zaman kaç istek çıktığını gösterir, sorunlular kırmızıdır. Üstünde bir aralık çizin, liste ona uysun.',
      ],
      ['Kendi sütunlarınız', 'Her isteğin yanında bir başlık ya da bir JSON değeri.'],
      ['Renk ve not', 'Sonra döneceğiniz istek için. Kaydettiğiniz HAR ikisini de saklar.'],
      ['cURL’den yeni istek', 'Komutu yapıştırın, değiştirin, gönderin.'],
      ['Kod olarak kopyalama', 'cURL, fetch, URLSession, Kotlin ya da Python.'],
      [
        'Okunur gövdeler',
        'JSON ağaç olarak, XML ve HTML düzenli, kalan her şey bayt bayt. Bir değeri JSON yoluyla bulun.',
      ],
      [
        'Çerezler ve token’lar',
        'Çerezler adlarıyla durur. Değerleri görünür yaptığınızda bir token’ın bölümleri de okunur.',
      ],
      [
        'Üst üste birkaç kez gönderme',
        'Yanıtların nerede ayrıldığı ve her birinin ne kadar sürdüğü.',
      ],
      ['OpenAPI dosyası', 'Seçtiğiniz endpoint’lerden yazılır.'],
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
