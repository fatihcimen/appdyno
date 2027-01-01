# Ekipte kullanın: herkeste aynı sürüm, aynı testler, aynı sınırlar

[English](team.md)

appdyno'yu uygulamanızın deposuna bir kez koyun. Depoyu açan herkes kendi istemcisinde aynı sürümü, aynı testleri ve aynı sınırları bulur.

## Depoya ekleyin

Deponun içinde çalıştırın:

```sh
npx -y appdyno@latest install --project --dry-run  # ne yazacağını gösterir
npx -y appdyno@latest install --project            # önce sorar; --yes hepsini alır
```

Sonunda, yazdığı dosyalar için `git add` satırını verir: o satırı çalıştırın ve commit edin. Bunlar ekibinizin istemcilerinin okuduğu dosyalardır; deponun kökünde dururlar, her birinde çalıştırdığınız sürüm yazar:

| dosya                   | kim okur                                             | ne zaman sunulur |
| ----------------------- | ---------------------------------------------------- | ---------------- |
| `.mcp.json`             | Claude Code, VS Code, GitHub Copilot'un komut satırı | her zaman        |
| `.cursor/mcp.json`      | Cursor                                               | \*               |
| `.codex/config.toml`    | Codex, güvendiğiniz bir klasörde                     | \*               |
| `.gemini/settings.json` | Gemini CLI, güvendiğiniz bir klasörde                | \*               |
| `opencode.json`         | opencode                                             | \*               |

\* Depoda o dosya ya da klasörü zaten varsa, ya da istemci Mac'inizdeyse.

Claude Desktop, Zed, Antigravity, Devin Desktop ve Cline herkesin kendisine kalır: [`npx -y appdyno install`](clients.tr.md#appdynoyu-istemcinize-eklemek).

- **Herkesi yeni bir sürüme geçirmek için** aynı komutu o sürümle çalıştırıp commit edin. Ekibinizin girdiye yazdığı seçenekler ve değişkenler kalır. Başka bir kopyayı ya da başka yerdeki bir sunucuyu çalıştıran girdi olduğu gibi kalır, komut neyi değiştireceğinizi söyler.
- **Çıkarmak için** `--remove` ekleyin.
- **appdyno'yu kendisi için de eklemiş olan** ikisini de tutar. Claude Code projenin girdisini kullanır. VS Code iki sunucuyu da başlatır ve her aracı bir kez listeler.

## Ekipteki herkes bir kez ne yapar

1. Node 22 ya da yenisi ile Xcode ya da Android'in platform araçları kurulu olsun. Neyin eksik olduğunu ve nasıl edinileceğini `npx -y appdyno doctor` söyler.
2. Depoyu istemcide açın. Projeye ve sunucusuna güvenip güvenmediğinizi sorar: evet deyin.
3. Şunu deyin: "cihazları listele".

Paylaşılan dosya, istemcinin her araçtan önce sorduğu kendi sorusunu kapatmaz, çünkü buna herkes kendisi karar verir. `npx -y appdyno install` onu çalıştıran kişi için kapatır. Claude Code'da herkes için bunu `.claude/settings.json` olarak commit edin; kişi klasöre güvendikten sonra geçerli olur:

```json
{ "permissions": { "allow": ["mcp__appdyno"] } }
```

## Testleri ve sınırlarını kodun yanında tutun

| commit edin                      | ne tutar                                                                | nasıl yapılır                                                  |
| -------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------- |
| `flows/`                         | bir ajanın ya da bir kişinin yaptıkları, test olarak                    | [Flow'lar](flows.tr.md), [Elle kaydetmek](record-a-flow.tr.md) |
| `appdyno-baselines/`             | bir ekranın karşılaştırıldığı resimler                                  | [Bir ekranı karşılaştırma](compare-a-screen.tr.md)             |
| `.appdyno/perf/`                 | uygulamanın ne kadar hızlı olduğu ve bütçeleriniz                       | [Performansı ölçmek](performance.tr.md)                        |
| `.appdyno/a11y-baseline.json`    | kabul ettiğiniz erişilebilirlik bulguları                               | [Erişilebilirlik baseline'ı](accessibility-baseline.tr.md)     |
| `.appdyno/network-baseline.json` | sunucunuzun yanıtlarının biçimi                                         | [Bir flow'un ağı](../reference/flow-network.tr.md)             |
| `.appdyno/redact`                | API'nizin kendi gizli alanları, her yanıtta gizlenir                    | [Ağ kaydı](../reference/network.tr.md)                         |
| `.appdyno/test.json`             | bir flow'un verisini hazırlayan komutlar ve uygulamayı nasıl başlattığı | [Flow dosyaları](../reference/flow-files.tr.md)                |

Bir raporu, bir videoyu ya da saklanan bir ağ kaydını commit etmeyin: ekranda ne olduğunu ve sunucunun ne dediğini gösterirler.

## Herkes için aynı sınırları koyun

Paylaşılan girdide `args`'ın sonuna yazılan seçenekler onu kullanan herkes için geçerlidir. Bu girdi, ajanı uygulamanızda ve test sunucunuzun bağlantılarında tutar:

```json
{
  "mcpServers": {
    "appdyno": {
      "type": "stdio",
      "command": "npx",
      "args": [
        "-y",
        "appdyno@1.8.0",
        "mcp",
        "--allow-apps",
        "com.example.app",
        "--allow-urls",
        "^https://staging\\.example\\.com/"
      ],
      "tools": ["*"]
    }
  }
}
```

- `--ask`, geri alınamayan bir işten önce bir kişiye sordurur. Bunların neler olduğunu [Hemen yapılanlar](../reference/approvals.tr.md) listeler.
- `--allow-devices` ad da alır, `'^Test '` gibi: ajan o zaman yalnızca adını böyle koyduğunuz cihazları kullanır.
- Herkes yine kendisine ait bir girdi ekleyebilir. Kimsenin kaldıramayacağı bir sınır, [`--locked` ile başlatılan bir sunucuya](clients.tr.md#cida-ya-da-paylaşılan-bir-macte) konur.

Gerisi [Sunucu seçenekleri](../reference/cli.tr.md#sunucu-seçenekleri) bölümündedir.

## Aynı testleri her pull request'te çalıştırın

- [GitHub Actions'ta testler](flows-ci.tr.md) `flows/` klasörünü çalıştırır ve tek bir rapor bırakır.
- [CI'da performans kapısı](performance-ci.tr.md) uygulamayı yavaşlatan bir pull request'i durdurur.
- [Buluttaki telefonlar](cloud-phones.tr.md), elinde telefon olmayan bir ekip arkadaşına gerçek bir telefon verir.
