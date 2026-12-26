/**
 * What a search result and a share say of a page of the docs whose own first paragraph, written for
 * a reader already on the page, says too little alone. By the page's path under docs/.
 */
export const SAID: Readonly<Record<string, string>> = {
  'README.md':
    'The appdyno docs: connect an MCP client, drive an iOS simulator, an Android emulator or a phone, replay flows in CI, and look up every tool and command.',
  'README.tr.md':
    'appdyno belgeleri: bir MCP istemcisi bağlayın, iOS simulator’ını, Android emulator’ını ya da telefonu kullanın, flow’ları CI’da çalıştırın, her araca bakın.',
  'guides/clients.md':
    'Install appdyno and add its MCP server to the MCP clients on your Mac, then get a simulator, an emulator or a phone ready, signing included.',
  'guides/clients.tr.md':
    'appdyno’yu kurun, MCP sunucusunu Mac’inizdeki MCP istemcilerine ekleyin; imzalama dahil bir simulator, emulator ya da telefon hazırlayın.',
  'guides/ios-simulator.md':
    'Let an AI agent drive an iOS simulator through MCP: set up appdyno with Xcode, then read the screen, tap, type, send a push and measure the app.',
  'guides/ios-simulator.tr.md':
    'Bir yapay zekâ ajanı iOS simulator’ını MCP ile kullansın: appdyno’yu Xcode ile kurun; ekranı okuyun, dokunun, yazın, push gönderin, uygulamayı ölçün.',
  'guides/android-emulator.md':
    'Let an AI agent drive an Android emulator through MCP: set up appdyno with adb on a Mac or Linux, then read the screen, tap, type and measure the app.',
  'guides/android-emulator.tr.md':
    'Bir yapay zekâ ajanı Android emulator’ını MCP ile kullansın: appdyno’yu Mac’te ya da Linux’ta adb ile kurun; ekranı okuyun, dokunun, yazın, ölçün.',
  'guides/iphone.md':
    'Let an AI agent drive a real iPhone through MCP: Trust, Developer Mode and, where it is needed, the signed runner, then what differs on a phone.',
  'guides/iphone.tr.md':
    'Bir yapay zekâ ajanı gerçek bir iPhone’u MCP ile kullansın: Güven, Geliştirici Modu ve gerektiğinde imzalı runner; sonra telefonda farklı olanlar.',
  'guides/android-phone.md':
    'Let an AI agent drive a real Android phone through MCP: USB debugging, a cable or Wi-Fi pairing, then what differs from an emulator.',
  'guides/android-phone.tr.md':
    'Bir yapay zekâ ajanı gerçek bir Android telefonu MCP ile kullansın: USB hata ayıklama, kablo ya da Wi-Fi eşleştirme; sonra emulator’dan farkları.',
  'reference/tools.md':
    'The 28 MCP tools of appdyno: read the screen, tap, type, send a push, capture the network, measure performance and check accessibility on iOS and Android.',
  'reference/tools.tr.md':
    'appdyno’nun 28 MCP aracı: iOS ve Android’de ekranı okuyun, dokunun, yazın, push gönderin, ağı yakalayın, performansı ölçün, erişilebilirliği denetleyin.',
  'reference/cli.md':
    'The appdyno command line: every MCP tool as a command, with install, doctor, hub, test and perf, and the server’s flags and environment variables.',
  'reference/cli.tr.md':
    'appdyno komut satırı: her MCP aracı bir komut olarak; install, doctor, hub, test ve perf ile sunucunun bayrakları ve ortam değişkenleri.',
  'reference/library.md':
    'Drive an iOS or Android device from TypeScript: connect() calls any appdyno tool with typed arguments and answers, and runTests() runs flows.',
  'reference/library.tr.md':
    'Bir iOS ya da Android cihazını TypeScript’ten kullanın: connect() her appdyno aracını tipli argüman ve yanıtlarla çağırır, runTests() flow’ları çalıştırır.',
  'reference/perf.md':
    'How appdyno measures launch time, frames, memory, CPU, network bytes and energy on iOS and Android, how the gate decides, and how fast each call is.',
  'reference/perf.tr.md':
    'appdyno iOS ve Android’de açılış süresini, kareleri, belleği, CPU’yu, ağ verisini ve enerjiyi nasıl ölçer, kapı nasıl karar verir, her çağrı ne kadar sürer.',
  'reference/mirror.md':
    'The live window and the hub of appdyno: every device on your Mac in one window, driven by mouse and keyboard while an agent drives it too.',
  'reference/mirror.tr.md':
    'appdyno’nun canlı penceresi ve hub’ı: Mac’inizdeki her cihaz tek pencerede; ajan kullanırken siz de fare ve klavyeyle kullanırsınız.',
  'reference/protocol.md':
    'The bytes between appdyno’s host library and the agent on an Android or iOS device: one byte stream, and what travels on it.',
  'reference/protocol.tr.md':
    'appdyno’nun host kütüphanesi ile Android ya da iOS cihazındaki ajan arasındaki baytlar: tek bir bayt akışı ve üzerinden geçenler.',
  'guides/updating.md':
    'Update appdyno in the Mac app, or with one command where npm or pnpm installed it: see what is new first, and have each release verified.',
  'guides/updating.tr.md':
    'appdyno’yu Mac uygulamasında ya da npm veya pnpm ile kurulduysa tek komutla güncelleyin: önce yenilikleri görün; her sürüm kurulmadan önce doğrulanır.',
  'examples/vitest/README.md':
    'Test an iOS or Android app from Vitest in TypeScript: a fixture opens the device, one file drives the app, and another runs your flow files.',
  'examples/vitest/README.tr.md':
    'Bir iOS ya da Android uygulamasını Vitest ve TypeScript ile test edin: bir fixture cihazı açar, bir dosya uygulamayı sürer, öteki flow dosyalarını çalıştırır.',
  'reference/tools-tested.md':
    'Which simulators, emulators and phones each appdyno tool was run on, with which iOS and Android versions, and what every run showed, faults included.',
  'reference/tools-tested.tr.md':
    'appdyno’nun her aracı hangi simulator, emulator ve telefonlarda, hangi iOS ve Android sürümleriyle çalıştırıldı, her çalıştırma ne gösterdi; hatalar dahil.',
};
