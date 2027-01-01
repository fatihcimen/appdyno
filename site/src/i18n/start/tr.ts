import type { StartWords } from './en.ts';

/** The getting-started page's words in Turkish, key for key with `en.ts`. */
export const tr: StartWords = {
  title: 'appdyno kurulumu: MCP sunucusu, komut satırı, Mac uygulaması',
  crumb: 'Başlayın',
  description:
    'appdyno’yu {names}, komut satırı, TypeScript ya da Mac uygulaması için kurun, sonra bir cihaz hazırlayın.',
  heading: 'Başlayın',
  sub: 'Üç adım, birkaç dakika. Node 22 ya da üzeri kurulu bir Mac (yalnızca Android için Linux da olur) ve bir cihaz gerekir.',
  other: 'Yapay zekâ istemcisi olmadan',
  otherSub: 'Aynı araçlar; terminalden, TypeScript’ten ya da bir pencereden.',
  ways: {
    cli: 'Komut satırından',
    library: 'TypeScript’ten',
    mac: 'Mac uygulamasıyla',
  },
  client: {
    steps: [
      'Bunu Mac’inizde çalıştırın. Oradaki MCP istemcilerini bulur, appdyno’yu hangilerine ekleyeceğini sorar ve bir ayarı olanların her araçtan önce sormasını kapatır.',
      'İstemciyi yeniden başlatın.',
      'Bir simulator ya da emulator başlatın veya bir telefon bağlayın ve sorun:',
    ],
    first: 'Bu cihazı ilk kez mi kullanıyorsunuz? Önce hazırlayın',
    dry: 'Hiçbir şeyi değiştirmeden ne yapacağını görmek için:',
    ask: 'Cihazları listele, sonra uygulamamı aç ve ekranda ne olduğunu söyle.',
    each: 'Ya da istemcinizi elle ayarlayın',
    works:
      '{every} ile denendi. {untried} ve diğerlerinin de çalışmasını bekliyoruz, ama henüz denemedik.',
    others: 'Başka bir istemci',
    any: 'Başka bir istemci: bunu sunucu listesine ekleyin.',
    guide: 'Her istemci için adımlar',
  },
  cli: {
    text: 'Her araç bir komut; flow’lar CI’da model olmadan çalışır.',
    link: 'Komut satırının tüm ayrıntıları',
  },
  library: {
    text: 'Her araca tipli çağrılar; kendi script’leriniz ve testleriniz için.',
    link: 'Kütüphanenin tüm ayrıntıları',
  },
  mac: {
    text: 'Her cihaz tek pencerede, terminal gerekmez. Seçtiğiniz yapay zekâ istemcilerini bağlar.',
    needs: 'Apple silicon ve macOS 13.5 ya da üzeri gerekir.',
    download: 'Ya da .dmg’yi indirin',
    link: 'Mac uygulamasını gezin',
  },
  device: {
    title: 'Bir cihaz hazırlayın',
    sub: 'Her türün gerektirdikleri ve rehberi.',
  },
  check: {
    title: 'Denetleyin',
    sub: 'Tek komut bu Mac’te ne olduğunu, neyin eksik olduğunu ve nasıl düzeltileceğini söyler.',
  },
  help: {
    title: 'Bir şey yolunda değilse',
    items: [
      [
        'Uygulama npx’i ya da adb’yi bulamıyor',
        '/docs/guides/clients/#uygulama-npxi-veya-adbyi-bulamıyor',
      ],
      ['appdyno’yu güncel tutmak', '/docs/guides/clients/#appdynoyu-güncel-tutmak'],
      ['Önceki bir sürümden yükseltmek', '/docs/guides/upgrade-1.8/'],
      ['Bir ajanın her aracı', '/docs/reference/tools/'],
    ],
  },
};
