import type { PlaygroundWords } from './en.ts';

/** The playground's words in Turkish, key for key with `en.ts`. */
export const tr: PlaygroundWords = {
  title: 'Deneme alanı: bir ajanın appdyno ile yaptığı sekiz iş',
  crumb: 'Deneme alanı',
  description:
    'Bir ajanın işini adım adım izleyin: Shop örneğinde kaydedilmiş bir çökme, onu dışarıda tutan test, düzeltmeden sonra yeniden çalıştırma ve beş temsilî iş; her biri açık bir sonuçla biter.',
  heading: 'Deneme alanı',
  sub: 'Bir iş seçin ve Oynat’a basın. Her biri bir sonuçla biter, asla “bitti” ile değil.',
  jobs: 'İşler',
  controls: {
    label: 'Oynatma',
    play: 'Oynat',
    pause: 'Duraklat',
    resume: 'Sürdür',
    step: 'Sonraki adım',
    again: 'Baştan başla',
    replay: 'Yeniden oynat',
    copy: 'İsteği kopyala',
    copied: 'Kopyalandı',
    test: 'Testi göster',
  },
  stages: {
    label: 'İş nerede',
    open: 'Aç',
    act: 'Kullan',
    break: 'Sorun',
    evidence: 'Kanıt',
    cause: 'Neden',
    flow: 'Flow',
    replay: 'Yeniden',
    verdict: 'Sonuç',
  },
  transcript: 'Ajanın gönderdikleri ve gelen yanıtlar',
  phone: 'Cihazın ekranı',
  prompt: 'İstek',
  kinds: {
    recording: 'Kayıt',
    example: 'Örneğin dosyalarından',
    illustrative: 'Temsilî',
  },
  sources: {
    recording:
      'Bir kayıt. Çağrı süreleri, docs/images/checkout.webp’deki terminalin gösterdiği gibidir; karelerinden okundu, bu sayfada ölçülmedi: appdyno 1.2 (araçların adı o zaman screen ve tap idi), iOS 27.2’de bir iPhone 17 Pro simulator’ı, 2026-11-13.',
    example:
      'Shop örneğinin kendi dosyalarından oynatılır: flow’u, düzeltmesi ve flow’un denetlediği toplam. Kayıt değildir, süre gösterilmez.',
    illustrative:
      'Temsilî. Shop örneğinin kendi linki, push’u ve ağı olmadığından yerine sizin bir uygulamanız durur. Çağrılar appdyno’nundur, yanıtlar belgelerden kısaltıldı, süre gösterilmez.',
  },
  legend: 'Bir işin varabileceği sonuçlar',
  meaning: {
    running: 'sürüyor: henüz sonuç yok',
    passed: 'her denetim tuttu',
    crash: 'uygulama adımların dediği yerde çöktü ve kanıt da geldi',
    expected: 'bir test hatanın olduğu yerde başarısız oldu; düzeltmeye kadar böyle olmalı',
    regression: 'deponun tuttuğu baseline’dan kötü',
    inconclusive: 'karar veremedi; neyin karar verdireceğini söyler',
    unsupported: 'cihaz ya da uygulama bunu yapamaz; yanıt neyin gerektiğini söyler',
  },
  next: 'Sıradaki',
  shop: { title: 'Shop', cart: 'Cart', checkout: 'Checkout', deliver: 'Deliver to' },
  yours: {
    app: 'Uygulamanız',
    product: 'Ürün 7',
    list: 'Öğeler',
    item: 'Öğe',
    failed: 'Liste yüklenemedi.',
    retry: 'Tekrar dene',
    banner: { title: 'Siparişiniz', body: 'Yolda' },
    now: 'şimdi',
  },
  jobsOf: {
    checkout: {
      name: 'Ödemede çökme',
      prompt: 'dev.appdyno.shop’u aç, üç paket kahve çekirdeği al ve neyin bozulduğunu söyle.',
      why: 'Place order’a dokunuş uygulamayı çökertti; crash raporu fonksiyonun adını veriyor.',
    },
    record: {
      name: 'Testi kaydet',
      prompt: 'Yaptıklarını bir flow olarak sakla ve bu build’de çalıştır.',
      kept: 'flows/checkout.flow aynı dokunuşları ve geçmenin ne demek olduğunu tutar',
      fails: '“Place order” dokunuşunda başarısız: uygulama çöktü; düzeltmeye kadar böyle olmalı',
      why: 'Flow hatanın olduğu yerde başarısız oluyor. Bu build’de olması gereken bu.',
    },
    replay: {
      name: 'Düzeltmeden sonra yeniden',
      prompt: 'İndirimi düzelttim. Ödeme flow’unu yeniden çalıştır.',
      why: 'Model olmadan aynı dokunuşlar siparişe varıyor; toplam, flow’un denetlediği toplam.',
    },
    link: {
      name: 'Deep link',
      prompt: 'Ürün 7’nin linkini aç ve sayfasının göründüğünü denetle.',
      opened: 'açıldı; linkten sonraki ekranla birlikte',
      found: 'tutuyor: “Ürün 7” ekranda',
      why: 'Link adını verdiği sayfaya ulaştı.',
    },
    push: {
      name: 'Push',
      prompt: 'Uygulamaya bir push gönder ve göründüğünü denetle.',
      sent: 'simctl push ile gönderildi; ardından gelen ekranla',
      found: 'tutuyor: “Yolda” ekranda',
      why: 'Push, uygulamanın kendi adıyla geldi.',
    },
    launch: {
      name: 'Soğuk açılış',
      prompt: 'Soğuk açılışı ölç ve baseline’a karşı kapıdan geçir.',
      kept: 'üç soğuk açılış, tek bir çalıştırma olarak saklandı',
      rule: 'kapı, bir tarafta 5 örnekten azıyla hiçbir şeye karar vermez',
      why: 'Üç açılış, daha yavaş ya da değil demek için az; kapı tahmin etmek yerine bunu söylüyor.',
    },
    network: {
      name: 'Ağ hatası',
      prompt: 'Liste isteği bir kez zaman aşımına uğrasın; uygulamanın toparlandığını denetle.',
      kept: 'flows/list.flow: bir zaman aşımı, sonra istek geçer',
      why: 'İstek bir kez başarısız oldu, uygulama yeniden denemeyi önerdi ve liste geldi.',
    },
    a11y: {
      name: 'Erişilebilirlik denetimi',
      prompt: 'Bu ekranı erişilebilirlik baseline’ımıza göre denetle.',
      why: 'Bir bulgu, deponun tuttuğu baseline’a göre yeni. CI onda başarısız olur; ekibin zaten kabul ettiği hiçbir şeyde değil.',
    },
  },
};
