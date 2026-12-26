import type { StartWords } from './en.ts';

/** The getting-started page's words in Turkish, key for key with `en.ts`. */
export const tr: StartWords = {
  title: 'appdyno kurulumu: MCP sunucusu, komut satırı, Mac uygulaması',
  crumb: 'Başlayın',
  description:
    'appdyno’yu {names} için, komut satırı, TypeScript kütüphanesi ya da Mac uygulaması olarak kurun ve bir cihaz hazırlayın.',
  heading: 'Başlayın',
  sub: 'Üç adım, birkaç dakika. Node 22 ya da daha yenisi olan bir Mac (yalnızca Android için Linux da olur) ve kullanılacak bir cihaz gerekir.',
  other: 'Yapay zekâ istemcisi olmadan',
  otherSub: 'Aynı araçlar; terminalden, TypeScript’ten ya da bir pencereden.',
  ways: {
    cli: 'Komut satırından',
    library: 'TypeScript’ten',
    mac: 'Mac uygulamasıyla',
  },
  client: {
    steps: [
      'Bunu Mac’inizde çalıştırın. Oradaki MCP istemcilerini bulur ve appdyno’yu hangilerine ekleyeceğini sorar.',
      'İstemciyi yeniden başlatın.',
      'Bir simulator ya da emulator başlatın veya bir telefon bağlayın ve sorun:',
    ],
    first: 'Bu cihazı ilk kez mi kullanıyorsunuz? Önce hazırlayın',
    dry: 'Değişiklik önce gösterilir, hiçbir yere yazılmaz:',
    ask: 'Cihazları listele, sonra uygulamamı aç ve ekranda ne olduğunu söyle.',
    each: 'Ya da istemcinizi elle ayarlayın',
    works: '{every} ile denendi. {untried} ve diğerleri çalışmalı, denenmedi.',
    any: 'Başka bir istemci: bunu sunucu listesine ekleyin.',
    guide: 'Her istemci, adım adım',
  },
  cli: {
    text: 'Her araç bir komut; flow’lar CI’da model olmadan çalışır.',
    link: 'Komut satırının tüm ayrıntıları',
  },
  library: {
    text: 'Her araca tipli çağrılar; kendi betikleriniz ve testleriniz için.',
    link: 'Kütüphanenin tüm ayrıntıları',
  },
  mac: {
    text: 'Her cihaz tek pencerede, terminal gerekmez. Yapay zekâ istemcilerinizi menü çubuğundan bağlar.',
    needs: 'Apple silicon, macOS 13.5 ya da daha yenisi.',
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
      ['Önceki bir sürümden yükseltmek', '/docs/guides/upgrade-1.5/'],
      ['Bir ajanın her aracı', '/docs/reference/tools/'],
    ],
  },
};
