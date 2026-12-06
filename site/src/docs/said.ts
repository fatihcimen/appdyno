/**
 * What a search result and a share say of a page of the docs whose own first paragraph, written for
 * a reader already on the page, says too little alone. By the page's path under docs/, in each language.
 */
export const SAID: Readonly<Record<string, string>> = {
  'README.md':
    'The appdyno docs: connect an MCP client, drive an iOS simulator, an Android emulator or a phone, replay flows in CI, and look up every tool and command.',
  'README.tr.md':
    'appdyno belgeleri: bir MCP istemcisi bağlayın, iOS simulator’ını, Android emulator’ını ya da telefonu kullanın, flow’ları CI’da çalıştırın, her araca bakın.',
  'guides/clients.md':
    'Install appdyno and add its MCP server to Claude Code, Cursor, VS Code, Gemini CLI and other clients, then get a simulator, an emulator or a phone ready.',
  'guides/clients.tr.md':
    'appdyno’yu kurun, MCP sunucusunu Claude Code, Cursor, VS Code, Gemini CLI ve başka istemcilere ekleyin; bir simulator, emulator ya da telefon hazırlayın.',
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
    'The live window and the hub of appdyno’s Mac app: every device on your Mac in one window, driven by mouse and keyboard while an agent drives it too.',
  'reference/mirror.tr.md':
    'appdyno Mac uygulamasının canlı penceresi ve hub’ı: Mac’inizdeki her cihaz tek pencerede; ajan kullanırken siz de fare ve klavyeyle kullanırsınız.',
  'reference/protocol.md':
    'The bytes between appdyno’s host library and the agent on an Android or iOS device: one byte stream, and what travels on it.',
  'reference/protocol.tr.md':
    'appdyno’nun host kütüphanesi ile Android ya da iOS cihazındaki ajan arasındaki baytlar: tek bir bayt akışı ve üzerinden geçenler.',
};
