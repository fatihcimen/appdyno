import type { StartWords } from './en.ts';

/** The getting-started page's words in Turkish, key for key with `en.ts`. */
export const tr: StartWords = {
  title: 'appdyno ile başlayın: yapay zekâ istemcisi, komut satırı, kütüphane ya da Mac uygulaması',
  crumb: 'Başlayın',
  description:
    'appdyno’yu {tested} ya da herhangi bir MCP istemcisi için, komut satırı için, TypeScript kütüphanesi olarak ya da Mac uygulaması olarak kurun; sonra bir cihaz hazırlayıp denetleyin.',
  heading: 'Başlayın',
  sub: 'Nasıl kullanacağınızı seçin. Her yol bir Mac ister (yalnızca Android için Linux da olur) ve kullanılacak bir cihaz.',
  choose: 'appdyno’yu nasıl kullanacaksınız?',
  ways: {
    client: {
      name: 'Bir yapay zekâ istemcisinde',
      hint: '{tested} ya da herhangi bir MCP istemcisi',
    },
    cli: { name: 'Komut satırından', hint: 'appdyno doctor, test, perf ve dahası' },
    library: { name: 'Kütüphane olarak', hint: 'bir TypeScript projesinde' },
    mac: { name: 'Mac uygulamasıyla', hint: 'her cihaz tek pencerede, terminal gerekmez' },
  },
  client: {
    steps: [
      'Bunu Mac’inizde çalıştırın. Oradaki MCP istemcilerini bulur ve appdyno’yu hangilerine ekleyeceğini sorar.',
      'İstemciyi yeniden başlatın.',
      'Bir simulator ya da emulator başlatın veya bir telefon bağlayın ve sorun:',
    ],
    dry: 'Değişiklik önce gösterilir, hiçbir yere yazılmaz:',
    ask: 'Cihazları listele, sonra uygulamamı aç ve ekranda ne olduğunu söyle.',
    each: 'İstemci istemci',
    any: 'Başka bir istemci: bunu sunucu listesine ekleyin.',
    clients: 'Hangi istemciler ve neler denendi',
    guide: 'Her istemci, adım adım',
  },
  cli: {
    install: 'appdyno komutunu kurar:',
    then: 'Sonra, bir cihazda:',
    lines: [
      ['appdyno doctor', 'neyin olduğunu, neyin eksik olduğunu ve nasıl düzeltileceğini söyler'],
      ['appdyno devices', 'neyin bağlı olduğunu'],
      ['appdyno read-screen', 'ekranda ne olduğunu'],
      ['appdyno test flows/', 'bir klasördeki her flow, tek bir sonuca'],
    ],
    link: 'Komut satırı, eksiksiz',
  },
  library: {
    install: 'Bir TypeScript projesinde:',
    link: 'Kütüphane, eksiksiz',
  },
  mac: {
    brew: 'Homebrew ile:',
    dmg: 'Ya da terminal olmadan: sürümlerden .dmg dosyasını indirip Applications’a sürükleyin.',
    needs: 'Apple silicon, macOS 13.5 ya da daha yenisi. Kendi Node’unu taşır.',
    then: 'Sonra kenar çubuğundaki Yapay Zekâ İstemcileri’ni açın, kullandığınız istemcinin yanındaki Ekle’yi seçin ve o istemciyi yeniden başlatın. Menü çubuğundaki PATH’e Ekle, terminalinize appdyno komutunu verir.',
    download: 'Son sürümü indirin',
    link: 'Mac uygulaması, eksiksiz',
  },
  device: {
    title: 'Bir cihaz hazırlayın',
    sub: 'Her türün gerektirdikleri ve rehberi.',
  },
  check: {
    title: 'Denetleyin',
    sub: 'Tek komut bu Mac’te ne olduğunu, neyin eksik olduğunu ve nasıl düzeltileceğini söyler.',
  },
  journeys: {
    title: 'Sonra, ne yaptığınıza göre',
    items: [
      [
        'iOS geliştiricisi',
        [
          ['iOS simulator’ı', '/docs/guides/ios-simulator/'],
          ['Gerçek bir iPhone', '/docs/guides/iphone/'],
          ['Kanıt', '/docs/guides/evidence/'],
        ],
      ],
      [
        'Android geliştiricisi',
        [
          ['Android emulator’ı', '/docs/guides/android-emulator/'],
          ['Gerçek bir Android telefon', '/docs/guides/android-phone/'],
          ['Kanıt', '/docs/guides/evidence/'],
        ],
      ],
      [
        'QA',
        [
          ['Flow’lar', '/docs/guides/flows/'],
          ['Erişilebilirlik baseline’ı', '/docs/guides/accessibility-baseline/'],
          ['Shop örneği', '/docs/examples/shop/'],
        ],
      ],
      [
        'Performans',
        [
          ['Performansı ölçmek', '/docs/guides/performance/'],
          ['Performans, eksiksiz', '/docs/reference/perf/'],
          ['Ölçümler', '/benchmarks/'],
        ],
      ],
      [
        'CI',
        [
          ['CI ve sürümler', '/docs/reference/ci/'],
          ['CI’da flow’lar', '/docs/guides/flows/'],
          ['Komut satırı', '/docs/reference/cli/'],
        ],
      ],
      [
        'MCP kullanıcısı',
        [
          ['İstemci bağlamak', '/docs/guides/clients/'],
          ['Araçlar', '/docs/reference/tools/'],
          ['Deneme alanı', '/playground/'],
        ],
      ],
    ],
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
