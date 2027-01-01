# appdyno'yu kod ajanınıza bağlamak: istemci istemci

[English](clients.md)

appdyno'yu ajanınızla konuştuğunuz uygulamaya ekleyin, Claude Code ya da Cursor gibi. Uygulama onu sonra MCP üzerinden kendisi başlatır.

| istemci                                                     | appdyno'ya nasıl ulaşır                                         | nereden başlanır                                                              |
| ----------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Claude Code, Claude Desktop                                 | Mac'inizde çalıştırır                                           | [Claude Code](#claude-code), [Claude Desktop](#claude-desktop)                |
| Codex, ChatGPT masaüstü uygulaması                          | Mac'inizde çalıştırır                                           | [Codex ve ChatGPT masaüstü uygulaması](#codex-ve-chatgpt-masaüstü-uygulaması) |
| Cursor, VS Code, GitHub Copilot, Devin Desktop, Antigravity | Mac'inizde çalıştırır                                           | [İstemci istemci](#i̇stemci-istemci)                                           |
| Gemini CLI, Zed, opencode, Cline                            | Mac'inizde çalıştırır                                           | [İstemci istemci](#i̇stemci-istemci)                                           |
| Tarayıcıda ChatGPT                                          | sizin çalıştırdığınız bir tünelle, Business, Enterprise, Edu'da | [Tarayıcıda ChatGPT](#tarayıcıda-chatgpt)                                     |
| Tarayıcıda, telefonda, Cowork'te Claude                     | sizin çalıştırdığınız bir tünelle                               | [Tarayıcıda Claude](#tarayıcıda-claude)                                       |

Ardından bir cihaz hazırlayın: [iOS simulator'ı](ios-simulator.tr.md), [Android emulator'ı](android-emulator.tr.md), [iPhone](iphone.tr.md) ya da [Android telefon](android-phone.tr.md).

Her istemcinin menüleri, kendi belgelerinin 2026-11-04'te adlandırdığı gibidir. Bir menü yer değiştirdiyse istemcinin kendi sayfasına güvenin.

## appdyno'yu istemcinize eklemek

```sh
npx -y appdyno install --dry-run  # neyi değiştireceğini gösterir
npx -y appdyno install            # önce sorar; --yes hepsini seçer
```

Bu Mac'teki istemcileri listeler ve `Add to all of these? [Y/n, or numbers]` diye sorar. Return appdyno'yu hepsine, `1 3` birinciyle üçüncüye ekler, `n` hiçbir şeyi değiştirmez. Yalnızca appdyno'nun kendi girdisini ve [aşağıdaki ayarı](#i̇stemci-her-araçtan-önce-sormasın) değiştirir, her dosyanın yanında bir yedek bırakır. Bir istemci için söylediği:

```text
Gemini CLI: added to /Users/you/.gemini/settings.json
Gemini CLI: runs appdyno's tools without asking you. appdyno install --ask-each-tool has it ask again

Added to Gemini CLI.
1. Quit and reopen it.
2. iPhone 17 Pro is running. Ask:
   On iPhone 17 Pro, open my app, go through its main screens and tell me what breaks.
   On iPhone 17 Pro, sign in and watch the requests of my app. If one fails, tell me what the server said.
   Record what you just did as a test, and run it once.
   No app at hand? npx -y appdyno demo installs a small shop with a bug left in, and says what to ask.
See it happen: npx -y appdyno hub
```

İstemciyi kapatıp yeniden açın: çoğu listesini yalnızca açılırken okur. Sonra üçünden birini, `my app` yerine uygulamanızın adıyla yapıştırın. Türkçeleri: "Cihazımda uygulamamı aç, ana ekranlarını gez ve neyin bozulduğunu söyle", "Cihazımda giriş yap ve bu sırada uygulamamın isteklerini izle. Biri başarısız olursa sunucunun ne dediğini söyle" ve "Az önce yaptığını test olarak kayda al ve bir kez çalıştır". İstemler o anda çalışan cihaza göredir; çalışan yoksa aynı satır birinin nasıl başlatılacağını söyler.

`npx -y appdyno install --remove` girdiyi ve onunla birlikte aşağıdaki ayarı çıkarır. Bulamadığı bir istemci klasörünü henüz oluşturmamıştır: bir kez açın ya da girdiyi aşağıdaki gibi elle ekleyin.

`npx -y appdyno install --project` ise onu bulunduğunuz depoya, orada çalışan herkes için ekler: bkz. [Ekipte kullanın](team.tr.md).

Node 22 ya da üstü gerekir. Node yoksa kendi Node'unu taşıyan ve istemcileri tek tıklamayla ekleyen [Mac uygulamasını](mac-app.tr.md) kullanın.

### İstemci her araçtan önce sormasın

Birçok istemci bir aracı çalıştırmadan önce size sorar. Bu soru başka bir programındır ve `appdyno install` onu appdyno'nun araçları için kapatır: istemcinin bunun için olan kendi ayarını yazar ve bunu her istemci için söyler. 1.8.0'dan önce eklediğiniz bir istemci için bir kez daha çalıştırın.

İstemcinin yeniden sorması ya da ayarın baştan hiç yazılmaması için:

```sh
npx -y appdyno install --ask-each-tool
```

Bu soru kapalıyken bir çağrıya çalışmadan önce kimse bakmaz. Test cihazı ve test hesapları kullanın.

| istemci                                  | ne yazar                                                                                                                      |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Claude Code                              | `~/.claude/settings.json` dosyasının `permissions.allow` alanına `mcp__appdyno`                                               |
| Codex ve ChatGPT'nin masaüstü uygulaması | appdyno'nun girdisine `default_tools_approval_mode = "approve"`                                                               |
| Gemini CLI                               | appdyno'nun girdisine `"trust": true`; güvendiğiniz bir klasörde geçerlidir                                                   |
| Zed                                      | `agent.tool_permissions.tools` altına her araç için `mcp:appdyno:tap_screen` gibi bir anahtar, `"default": "allow"` değeriyle |
| Antigravity'nin komut satırı             | `~/.gemini/antigravity-cli/settings.json` dosyasının `permissions.allow` alanına `mcp(appdyno/*)`, yalnızca o dosya varsa     |
| Cursor                                   | `~/.cursor/permissions.json` dosyasının `mcpAllowlist` listesine `appdyno:*`, yalnızca o liste varsa                          |
| opencode, Cline CLI                      | hiçbir şey: siz sormaya ayarlamadıkça bir aracı sormadan çalıştırırlar                                                        |

Kalanlar için, sizin yapacağınız tek adımı yazar:

| istemci                          | ne yaparsınız                                                                                                                                              |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| böyle bir listesi olmayan Cursor | `~/.cursor/permissions.json` dosyasına `"mcpAllowlist": ["appdyno:*"]` yazın. Bu liste Cursor'ın penceresindekinin yerine geçer, oradakileri de buna yazın |
| Antigravity'nin uygulaması       | Settings, Permissions, Tool permissions, MCP tools bölümünü açın ve `appdyno/*` değerini Allow ile ekleyin                                                 |
| VS Code                          | Command Palette'ten Chat: Manage Tool Approval komutunu çalıştırın ve appdyno'ya without approval ile izin verin                                           |
| GitHub Copilot'un komut satırı   | onu `copilot --allow-tool=appdyno` ile başlatın                                                                                                            |
| Devin Desktop                    | ilk sorduğunda sunucunun bütün araçlarına kalıcı olarak izin verin                                                                                         |
| Claude Desktop                   | sorduğunda Always allow seçin ya da hepsi için Customize, Connectors, appdyno, Tool permissions bölümünü kullanın                                          |

- Öteki kurallarınız, yorumları ve sıralarıyla olduğu gibi kalır; her dosyanın yanında bir yedek durur.
- Kendi yazdığınız bir değer de kalır, örneğin `default_tools_approval_mode = "prompt"`, ve yanıt onu adıyla söyler. `appdyno install` komutunu kim çalıştırırsa çalıştırsın istemcinin hep sorması böyle sağlanır: `--ask-each-tool` yalnızca o çalıştırma için geçerlidir.
- Zed'de bir sunucunun bütün araçlarını birden anlatan bir yazım yoktur. Yeni bir araç getiren bir güncellemeden sonra `appdyno install` komutunu bir kez daha çalıştırın.
- `appdyno update` bu ayarların hiçbirini değiştirmez. Hangi istemcilerin hâlâ sorabileceğini tek satırda söyler.
- 1.8.0'dan önceki `--always-allow` hâlâ kabul edilir. `appdyno install` artık onun yaptığını kendiliğinden yapar.

appdyno, onu `--ask` ile başlatmadıysanız, kendisi hiçbir şey sormaz: [hemen yapılanlar](../reference/approvals.tr.md).

## Çalıştığını doğrulayın

```sh
npx -y appdyno install --check              # her istemcinin çalıştırdığını başlatır
npx -y appdyno install --check --serial S   # ve o cihazı onun üzerinden okutur
```

Hiçbir ayarı değiştirmez. appdyno'nun ekli olduğu her istemci için, o istemcinin kendi girdisini istemcinin yapacağı gibi çalıştırır ve araçlarını ister. `--serial` ile ardından yalnızca o cihazın ekranını gerçek bir çağrıyla okutur:

```text
ok   Gemini CLI: its server started, lists 29 tools and read the screen of iPhone 17 Pro
```

- Bir sunucu başlamadıysa ya da adını verdiğiniz cihaz okunamadıysa 1 ile çıkar ve nedenini söyler.
- `--serial` olmadan hiçbir cihazı çağırmaz, okunabilecek birinin adını verir. `appdyno devices` hepsini listeler.
- İstemcinin kendisi adına konuşmaz: onu yine yeniden başlatmanız gerekir, sunucuyu kendi listesinde o gösterir.

[Mac uygulamasında](mac-app.tr.md) **Yapay Zekâ İstemcileri** içindeki **Test Et** aynısını yapar, bir cihazın yanındaki **Ekranını Oku** da o cihazı okutur.

## appdyno'yu güncel tutmak

`npx -y appdyno` ile bir istemci her açılışta npm'e son sürümü sorar. Ne zaman değişeceğini kendiniz seçmek için appdyno'yu bir kez kurun; istemci artık o kurulumu çalıştırır:

```sh
npm install -g appdyno
appdyno update             # önce doğrulayarak son sürüme geçer
```

Gerisi [Güncellemek](updating.tr.md) sayfasındadır.

## İstemci istemci

Hepsi aynı komutu çalıştırır:

```json
{ "command": "npx", "args": ["-y", "appdyno", "mcp"] }
```

Seçenekler `args`'ın sonuna yazılır, `"--device", "emulator-5554"` ya da `"--allow-apps", "com.example.app"` gibi: bkz. [Sunucu seçenekleri](../reference/cli.tr.md#sunucu-seçenekleri).

### Claude Code

1. `appdyno install` çalıştırın ya da elle ekleyin: `claude mcp add --scope user --transport stdio appdyno -- npx -y appdyno mcp`
2. Kontrol: `claude mcp list` çıktısında `appdyno: ... ✔ Connected` görünmeli. Güvenmediğiniz bir klasörde `Not checked` der: orada bir kez `claude` başlatıp klasöre güvenin. Oturum içinde `/mcp` yazın.
3. Deneyin: "cihazları listele" deyin.

`--scope user` sunucuyu bütün projelerde kullanılabilir kılar. Bu seçenek olmadan sunucu yalnızca bulunduğunuz klasöre eklenir.

Bir araç için 1.3.0'dan önceki bir adla kaydedilmiş bir izin, örneğin `mcp__appdyno__screen`, artık hiçbir araçla eşleşmez: bunun yerine `appdyno install` ile bütün sunucuya izin verin ya da elle `mcp__appdyno` yazın, `~/.claude/settings.json` dosyasının ya da bir projenin `.claude/settings.json` dosyasının `permissions.allow` alanına: bkz. [1.2'den geçiş](upgrade-1.3.tr.md#kaydedilmiş-izinler).

### Claude Desktop

Masaüstü uygulamasındaki sohbet içindir. Claude Code'un listesini okumaz, Claude Code da bunu okumaz.

1. `appdyno install` çalıştırın. Elle yapmak için: Settings, Developer, Edit Config, `~/Library/Application Support/Claude/claude_desktop_config.json` dosyasını açar. Şunu ekleyip kaydedin:

   ```json
   {
     "mcpServers": {
       "appdyno": { "command": "npx", "args": ["-y", "appdyno", "mcp"] }
     }
   }
   ```

2. Uygulamadan tamamen çıkın (Cmd-Q) ve yeniden açın. Pencereyi kapatmak yetmez.
3. Kontrol: sohbet kutusunun altındaki +, sonra Connectors. appdyno araçlarıyla birlikte listelenir.

"spawn npx ENOENT" hatası alıyorsanız ya da sunucu bağlanmıyorsa ilk bakılacak yer burasıdır: bkz. [Uygulama npx'i veya adb'yi bulamıyor](#uygulama-npxi-veya-adbyi-bulamıyor). Üretici burada bir çağrıya 3-4 dakika kadar süre tanır, bu yüzden iOS'ta ilk kullanımdan önce `appdyno ios build` çalıştırın.

Ya da tek bir dosyadan, bir masaüstü eklentisinden kurun. Her sürümde `appdyno-<version>.mcpb` bulunur; sunucuyu, ajanlarını ve bir simgeyi içerir, bu yüzden uygulama ile appdyno arasında `npx` yoktur.

1. Dosyayı [son sürümden](https://github.com/fatihcimen/appdyno/releases/latest) indirip uygulamayla açın; uygulama bir kurulum penceresi gösterir.
2. Formu doldurun ya da boş bırakın. 5 alanı vardır: kullanabileceği cihazlar, dokunabileceği uygulamalar, açabileceği bağlantılar, yazabileceği klasörler ve listelediği araç grupları. Bunlar [Sunucu seçenekleri](../reference/cli.tr.md#sunucu-seçenekleri) bölümündeki `--allow-devices`, `--allow-apps`, `--allow-urls`, `--allow-write` ve `--toolsets` seçenekleridir; boş bir alan, o seçeneği hiç vermemekle aynıdır.
3. Yukarıdaki gibi kontrol edin: appdyno araçlarıyla birlikte listelenir.

Dosya imzalı değildir. npm paketi gibi Node 22 ya da üstünü ister. Dosyayı ya da yukarıdaki girdiyi kullanın, ikisini birden değil, çünkü her biri kendi sunucusunu başlatır.

Dosya bir `appdyno` komutu ve düzenlenecek bir girdi getirmez. `adb`'yi önce `ANDROID_HOME` içinde, sonra Android Studio'nun SDK'sında, `~/Library/Android/sdk`, sonra `appdyno tools install adb` ile indirilmiş olanda, sonra `PATH` üzerinde bulur. iOS'ta ilk kullanımdan önce `npx -y appdyno ios build`, ikisi aynı sürümse, yardımcıları onun için de derler: bir derleme onu yapan kopyaya göre değil, yapıldığı kaynaklara göre tutulur.

### Codex ve ChatGPT masaüstü uygulaması

Codex komut satırı, editör eklentisi ve ChatGPT masaüstü uygulaması tek dosyayı paylaşır: `~/.codex/config.toml`. Yani tek girdi üçüne de ulaşır. appdyno Mac'inizde, yerel çalışan konuşmalarda çalışır.

1. `appdyno install` çalıştırın. Çıktıda `Codex and ChatGPT desktop` yazar. Elle yapmak için dosyaya şunu ekleyin:

   ```toml
   [mcp_servers.appdyno]
   command = "npx"
   args = ["-y", "appdyno", "mcp"]
   startup_timeout_sec = 120
   tool_timeout_sec = 1800
   ```

   Uygulamadan yapmak için: Settings, MCP servers, Add server, STDIO, sonra Restart. Ardından iki süreyi dosyaya ekleyin.

2. Kontrol: `codex mcp list` çıktısında `enabled` görünür. Oturumda ya da uygulamanın yazma kutusunda `/mcp` yazarak nelerin bağlı olduğunu görün.

Bu iki süre önemlidir. Varsayılanları 10 ve 60 saniyedir, oysa ilk çalıştırma ya da ilk runner derlemesi dakikalar sürer: istemci her seferinde vazgeçip baştan başlar. `appdyno install` bu değerleri yazar, sizin elle verdiklerinize dokunmaz.

### Cursor

1. `appdyno install` çalıştırın ya da `~/.cursor/mcp.json` dosyasına şunu ekleyin:

   ```json
   {
     "mcpServers": {
       "appdyno": { "command": "npx", "args": ["-y", "appdyno", "mcp"] }
     }
   }
   ```

2. Kontrol: Cursor'ın Output panelinde (Cmd-Shift-U) MCP Logs'u seçin. Terminalde `cursor-agent mcp enable appdyno` ona bir kez izin verir, `cursor-agent mcp list` de `ready` der.

### VS Code

1. `appdyno install` çalıştırın. Elle yapmak için komut paletinden "MCP: Open User Configuration" açın; bu, `~/Library/Application Support/Code/User/mcp.json` dosyasını açar. Şunu ekleyin. Burada anahtar `servers`, ayrıca `type` da gerekir:

   ```json
   {
     "servers": {
       "appdyno": { "type": "stdio", "command": "npx", "args": ["-y", "appdyno", "mcp"] }
     }
   }
   ```

2. Sunucuya güvenip güvenmediğinizi soran uyarıyı onaylayın.
3. Kontrol: komut paletinde `MCP: List Servers`, ya da Chat: Open Customizations, sonra MCP Servers.

VS Code, açtığınız klasörün kökündeki bir `.mcp.json` dosyasının sunucularını da başlatır. Sohbetinde Copilot seçiliyken [GitHub Copilot](#github-copilot) dosyasına bakar.

### GitHub Copilot

Komut satırı ile VS Code'un Copilot seçili sohbeti tek bir dosyayı paylaşır: `~/.copilot/mcp-config.json`.

1. `appdyno install` ya da `copilot mcp add appdyno -- npx -y appdyno mcp` çalıştırın.
2. Kontrol: `copilot mcp list` çıktısında appdyno görünür.

### Devin Desktop (eski adıyla Windsurf)

1. `appdyno install` çalıştırın. Çıktıda `Windsurf` yazar. `~/.config/devin/mcp_config.json` dosyasına, sizde eskisi varsa `~/.codeium/windsurf/mcp_config.json` dosyasına yazar. Anahtar `mcpServers`.
2. Kontrol: Customize, MCPs, This computer.

### Antigravity

Antigravity, Haziran 2026'da Gemini CLI'ın yerini aldı.

1. `appdyno install` çalıştırın ya da girdiyi `~/.gemini/config/mcp_config.json` dosyasında `mcpServers` altına ekleyin.
2. Yeniden başlatın, sonra `/mcp` ile kontrol edin.

### Gemini CLI

1. `appdyno install` çalıştırın ya da `gemini mcp add -s user appdyno npx -y appdyno mcp` yazın. Girdi `~/.gemini/settings.json` dosyasında tutulur.
2. Kontrol: `gemini mcp list`. Güvenmediğiniz bir klasörde `Disabled` der: orada bir kez `gemini` başlatıp klasöre güvenin.

### Zed

1. `appdyno install` çalıştırın ya da `~/.config/zed/settings.json` dosyasına şunu ekleyin:

   ```json
   {
     "context_servers": {
       "appdyno": { "command": "npx", "args": ["-y", "appdyno", "mcp"], "env": {} }
     }
   }
   ```

2. Kontrol: Settings, AI, MCP Servers. appdyno'nun yanındaki nokta yeşile döner.

### opencode

1. `appdyno install` çalıştırın ya da `~/.config/opencode/opencode.json` dosyasına şunu ekleyin:

   ```json
   {
     "mcp": {
       "appdyno": { "type": "local", "command": ["npx", "-y", "appdyno", "mcp"], "enabled": true }
     }
   }
   ```

2. Kontrol: `opencode mcp list` çıktısında `connected` yazar.

### Cline

1. Komut satırı için `appdyno install` çalıştırın, `~/.cline/data/settings/cline_mcp_settings.json` dosyasına yazar. Editör eklentisinde: MCP Servers simgesi, Configure, Configure MCP Servers, sonra girdiyi `mcpServers` altına ekleyin.
2. Kontrol: `cline config mcp`.

### Başka bir istemci

Ayarlarında "MCP" kelimesini arayın. Bir komut istiyorsa yukarıdakini verin. Çoğu şu biçimi kabul eder, birkaçı `mcpServers` yerine başka bir kelime kullanır:

```json
{
  "mcpServers": {
    "appdyno": { "command": "npx", "args": ["-y", "appdyno", "mcp"] }
  }
}
```

## CI'da ya da paylaşılan bir Mac'te

Kimsenin izlemediği bir sunucuyu `--locked` ile başlatın: bir CI job'ında ya da birkaç kişinin kullandığı bir Mac'te.

- Yalnızca üç izin listesiyle, `--allow-devices`, `--allow-apps` ve `--allow-urls` ile, ve daha fazlasının sorulmadan yapılmasına izin veren seçeneklerin hiçbiri olmadan başlar.
- Veri kaybettiren işlemi, derlemeyi, bir flow'un `prepare`'ini, projenin `cleanup`'ını, `inspect_app` `web_eval`'i ve `set_device` `certificate`'ı reddeder.
- Kimseye sormaz, çünkü orada bir istemci bir soruyu kendi kendine yanıtlayabilir.

Her parçanın neyi tuttuğunu [SECURITY](../../SECURITY.tr.md#--locked) söyler.

```sh
appdyno mcp --locked --allow-devices '^emulator-5554$' --allow-apps com.example.app --allow-urls '^example:'
```

Bir uygulamanın verisinin temizlenmesini ya da uygulamanın derlenmesini gerektiren bir çalıştırma bunu sunucu başlamadan önce, platformun kendi araçlarıyla yapar. `appdyno test` bir kişinin kendi komutudur ve bir CI dosyasının adlandırdığı flow'ları o dosyanın dediği gibi çalıştırır.

## Tarayıcıdaki istemciler

Bunlar üreticisinin bulutunda çalışır. Mac'inizde bir program başlatamaz, `127.0.0.1` adresini de göremezler. appdyno'ya ulaşmaları için bir giriş kapısı gerekir ve appdyno bunu kendiliğinden açmaz: arada bize ait bir servis yoktur, tüneli siz çalıştırır, siz kapatırsınız.

**Önce bunu okuyun. Adresi ve token'ı bilen herkes cihazlarınızı kullanabilir.** Yalnızca tek bir uygulamayı değil: ekranda görünen her şeyi okuyabilir, yazı yazabilir, uygulama kurup kaldırabilir, bağlantı açabilir, ayarları değiştirebilir ve bir aracın yol aldığı yerlerde bu Mac'te dosya okuyup yazabilir (`record_session`, `check_screen`, `run_flow`, `manage_app install`). Araçların döndürdüğünü istemcinin üreticisi de görür, yani ekranı gördüğünü varsayın.

Tünel açmadan önce:

- Test cihazı ve test hesapları kullanın, cihazda gerçek bir veri olmasın.
- Sunucuyu sınırlayın: `--allow-devices`, `--allow-apps`, `--allow-urls`.
- İşiniz bitince tüneli kapatın.
- Adres ya da token dışarı sızdıysa sunucuyu durdurun ve yeni bir token ile başlatın.

### HTTP sunucusu

Hub bunların hepsini Yapay Zekâ İstemcileri'nde, Tarayıcıdan Bağlan bölümünde yapar. Sunucuyu Başlat aynı komutu 8765 numaralı porttan ya da sonraki boş porttan çalıştırır ve adresi söyler. Sunucu hub ile birlikte kapanır.

Token siz istemedikçe gizli kalır. Durum klasöründe 0600 izniyle saklanır, böylece kayıtlı bir bağlayıcı çalışmaya devam eder. Dışarı sızdıysa Yeni Token yerine yenisini koyar.

Elle, `appdyno mcp --http` aynı araçları MCP'nin Streamable HTTP taşıması üzerinden sunar. Siz istemedikçe kapalıdır ve yalnızca bu Mac'te dinler:

```sh
export APPDYNO_HTTP_TOKEN=$(openssl rand -hex 32)
appdyno mcp --http 127.0.0.1:8765 --allow-devices '^EXAMPLE0SERIAL$'
```

Adresi ve neyin gönderileceğini yazdırır. `APPDYNO_HTTP_TOKEN` yoksa kendisi üretip yazdırır, bir sonraki başlatmada başkasını üretir ve kayıtlı bağlayıcı artık eşleşmez. Kendi token'ınızı parola yöneticisinde saklayın. Token için bir seçenek yok, çünkü komut satırı seçeneği `ps` çıktısında görünürdü.

Token iki yolla gönderilebilir, istemci hangisini kullanabiliyorsa onu kullanır:

- başlık olarak: `http://127.0.0.1:8765/mcp` adresine `Authorization: Bearer <token>`
- adresin içinde: `http://127.0.0.1:8765/mcp/<token>`, başlık için alanı olmayan istemciler için

Token'ın adreste durması daha zayıftır: tünelin loglarına ve istemcinin kayıtlı ayarlarına geçer. ChatGPT ve Claude hesaplarının çoğu başka yol bırakmıyor.

Tünelden önce bir kontrol:

```sh
curl -i -X POST http://127.0.0.1:8765/mcp      # 401: sunucu orada ve token istiyor
npx @modelcontextprotocol/inspector --cli "http://127.0.0.1:8765/mcp/$APPDYNO_HTTP_TOKEN" \
  --transport http --method tools/list          # araçları listeler
```

Sonra `http://127.0.0.1:8765` adresine seçtiğiniz bir tünel açın ve size verdiği HTTPS adresini kullanın. Tünel, akış halindeki bir yanıtı geldikçe iletmelidir: bazı hızlı, adsız tüneller onu sonuna kadar tutar; adlandırılmış bir tünel kullanın.

**Aynı anda tek istemci.** Bir istemci araç çağırdığı andan itibaren sunucuyu tutar, son çağrısından 10 dakika sonrasına kadar. Başka bir istemcinin çağrısı, sunucuyu tutanın adını söyleyen 409 ile reddedilir. Yalnızca araçları listelemiş bir istemci hiçbir şey tutmaz, yani sağlık kontrolü kimseyi engellemez.

10 dakika dolunca ya da sunucuyu durdurunca, istemcinin cihazda değiştirdiği her şey eski haline döner. Aynı istemcinin ikinci penceresi aynı bağlamı paylaşır. İki istemciyle iki cihaz kullanmak için iki portta iki sunucu çalıştırın.

Bir çağrı sürerken bağlantı koparsa, çağrı cihazda da durur.

### Tarayıcıda ChatGPT

Tarayıcıdaki ChatGPT yalnızca uzak sunuculara ulaşır. Plugins altından bağlanır ve token gönderemez: formu OAuth, No authentication ya da ikisini birden sunar.

| plan            | ne elde edersiniz                                                                                                                                                                                                           |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Business        | her şey. Sunucuyu yalnızca yönetici ya da sahip ekleyebilir                                                                                                                                                                 |
| Enterprise, Edu | her şey. Kimin ekleyebileceğine yönetici karar verir                                                                                                                                                                        |
| Pro             | yalnızca salt okunur işaretli araçlar: `list_devices`, `read_screen`, `check_element` ve `read_logs`. `tap_screen` yok, yazı yazma yok, `use_device` de yok: sunucuyu `--device` ile ya da tek cihaza izin vererek başlatın |
| Plus, Free      | OpenAI'ın sayfaları bir şey söylemiyor. Yokmuş gibi düşünün ve masaüstü uygulamasını kullanın                                                                                                                               |

Masaüstü uygulamasında bunların hiçbiri yoktur: appdyno'yu Mac'inizde çalıştırır. Mümkünse [onu kullanın](#codex-ve-chatgpt-masaüstü-uygulaması).

**Önerdiğimiz yol: OpenAI'ın Secure MCP Tunnel'ı.** Port açmaz, herkese açık bir adres istemez ve appdyno'yu stdio üzerinden taşır, yani HTTP sunucusu devreye girmez. Bir OpenAI Platform organizasyonu gerekir, kişisel ya da şirketin olabilir.

1. [Platform tünel ayarlarında](https://platform.openai.com/settings/organization/tunnels) bir tünel oluşturun, `tunnel_id` değerini not edin. Bir runtime API anahtarı oluşturun. Tüneli ChatGPT çalışma alanınıza bağlayın, yoksa orada görünmez.
2. Mac'inizde:

   ```sh
   brew install openai/tools/tunnel-client
   export CONTROL_PLANE_API_KEY="sk-..."
   tunnel-client init --sample sample_mcp_stdio_local --profile local-stdio \
     --tunnel-id tunnel_0123456789abcdef0123456789abcdef \
     --mcp-command "npx -y appdyno mcp --allow-devices '^EXAMPLE0SERIAL$'"
   tunnel-client doctor --profile local-stdio --explain
   tunnel-client run --profile local-stdio
   ```

3. Çalışır halde bırakın. [ChatGPT Plugins](https://chatgpt.com/plugins) sayfasında: + düğmesi, Add custom MCP server, bir ad, Connection: Tunnel, tüneliniz, Authentication: No authentication. Uyarıyı kabul edin, sonra Create as a plugin.
4. Eklentiyi kurun. Yeni bir konuşmada `@` yazın, appdyno'yu seçin ve cihazları listelemesini isteyin.

Her isteğin **120 saniyesi vardır, ne kadar ilerleme bildirirse bildirsin**, boyut sınırı da 10 MiB'dir. Uzun ölçümler ve ilk runner derlemesi buna sığmaz: önce `appdyno ios build` çalıştırın.

**Kendi tünelinizle.** [HTTP sunucusunu](#http-sunucusu) ve bir tüneli başlatın, sonra özel sunucuyu Server URL olarak `https://<your tunnel>/mcp/<token>` ve No authentication ile ekleyin. Bu adrese sahip olan herkes içeridedir, onu parola gibi saklayın.

ChatGPT her yazma işleminde varsayılan olarak onay ister. Bir telefonun araçları için bunu değiştirmek sizin kararınızdır. Bir kullanıcı bildirimine göre ChatGPT bir aracın görselini boş gösteriyor: `take_screenshot` boş dönerse `read_screen` kullanın.

### Tarayıcıda Claude

Bu bölüm Claude'un web, telefon ve Cowork sürümlerini ve masaüstü uygulamasındaki bağlayıcıları kapsar. Özel bağlayıcılar her planda vardır (Free'de bir tane), ancak Claude cihazınızdan değil kendi bulutundan bağlanır. Yani sunucunun internetten erişilebilir olması gerekir, bunu da sizin tüneliniz sağlar. `claude_desktop_config.json` gibi yerel dosyalar burada geçmez. [Masaüstü uygulaması](#claude-desktop) appdyno'yu Mac'inizde tünelsiz çalıştırır: mümkünse onu kullanın.

1. [HTTP sunucusunu](#http-sunucusu) ve bir tüneli başlatın.
2. Customize, Connectors, +, Add custom connector.
3. Bir ad ve `https://<your tunnel>/mcp/<token>` adresini girin.
4. Authentication: **No sign-in**. Ekleyin.
5. Sohbette: +, Connectors, açın ve cihazları listelemesini isteyin.

Team ve Enterprise'da bağlayıcıyı bir Owner, Organization settings, Connectors altından ekler.

Claude'un sayfaları bir konuda çelişiyor. Yardım makalesi sabit token için bir **Request headers** alanı gösteriyor, geliştirici sayfaları ise bu alanın yalnızca sınırlı sayıda kuruluşa açık bir beta olduğunu söylüyor. Bu alanı görüyorsanız düz `https://<your tunnel>/mcp` adresini ve `Authorization: Bearer <token>` başlığını kullanın, böylece token adreste durmaz.

Bir araç çağrısının yaklaşık 240 saniyesi, bir yanıtın yaklaşık 150.000 karakteri vardır. Claude'un kendi MCP tünelleri, sunucuda OAuth isteyen bir Enterprise önizlemesidir, dolayısıyla appdyno için bir yol değildir.

## Çalışmıyorsa

Bir cihazla, telefonla ya da araçla ilgili bir ileti [Sorun giderme](troubleshooting.tr.md) sayfasındadır. Bir istemcinin appdyno'ya ulaşmasını engelleyenler buradadır.

### Uygulama npx'i veya adb'yi bulamıyor

Dock'tan açılan bir uygulama kabuğunuzun ayarlarını okumaz. Kısa bir `PATH` ile çalışır; bir paket yöneticisinin ya da sürüm yöneticisinin kurduğu Node ve adb burada bulunmaz. Sonuç: `spawn npx ENOENT`, bağlanmayan bir sunucu ya da `adb: not found`.

Terminalde nerede olduklarına bakın:

```sh
command -v npx node adb
```

Yapay Zekâ İstemcileri'ndeki Ekle ve Güncelle bunu Dock'tan açılan bir istemci için, terminalinizin `PATH`'inden yapar. Elle yapmak için girdiye `npx` için tam yolu ve `node` ile `adb`'yi de içeren bir `PATH` yazın. Yalnızca tam yol yetmez, çünkü `npx`'in kendisi de `node`'u bulmak zorundadır:

```json
{
  "mcpServers": {
    "appdyno": {
      "command": "/usr/local/bin/npx",
      "args": ["-y", "appdyno", "mcp"],
      "env": { "PATH": "/usr/local/bin:/usr/bin:/bin" }
    }
  }
}
```

`ANDROID_HOME`, `APPDYNO_IOS_TEAM` ve diğerleri de aynı şekilde `env` altına yazılır. Sonra uygulamayı tamamen yeniden başlatın. `appdyno install` bu eklemelere dokunmaz.

### Diğer durumlar

| gördüğünüz                                                | anlamı ve yapılacak                                                                                                                      |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| istemci araç göstermiyor, hata da vermiyor                | yeniden başlatın, çoğu listeyi bir kez okur. Sonra loguna bakın ve `appdyno doctor` çalıştırın                                           |
| iOS'ta ilk çağrı hata veriyor ya da zaman aşımına uğruyor | runner hâlâ derleniyor, istemci vazgeçti: `appdyno ios build` çalıştırıp yeniden deneyin                                                 |
| Codex'te çağrı 60 saniyede kesiliyor                      | [girdiye](#codex-ve-chatgpt-masaüstü-uygulaması) `tool_timeout_sec` ekleyin                                                              |
| ChatGPT'de çağrı 120 saniyede kesiliyor                   | Secure MCP Tunnel'ın sınırı, artırılamaz: daha kısa bir işlem seçin ya da masaüstü uygulamasını kullanın                                 |
| Claude'da çağrı 4 dakika civarında kesiliyor              | barındırılan sürümün sınırı. Daha kısa bir işlem seçin ya da Claude Code kullanın                                                        |
| HTTP sunucusunda `401`                                    | token yok ya da yanlış. Token gönderemeyen istemcide token adreste olmalı                                                                |
| `403 requests from ... are not accepted`                  | bir web sayfası ya da bu sunucuya ait olmayan `Origin` başlığı gönderen bir istemci. Değeri sunucunun logunda yazar                      |
| `409 this server serves one client at a time`             | iletide adı geçen başka bir istemci tutuyor. Son çağrısından 10 dakika bekleyin ya da sunucuyu yeniden başlatın                          |
| `address already in use`                                  | port dolu: başka bir port seçin                                                                                                          |
| bağlayıcı eklenmiyor ya da araç görmüyor                  | `curl -i -X POST https://<your tunnel>/mcp` 401 vermeli. Başka bir yanıt, tünelin sunucuya ulaşmadığını gösterir                         |
| bağlayıcı çalışıyordu, artık çalışmıyor                   | sunucu üretilmiş bir token ile yeniden başladı ya da tünelin adresi değişti. `APPDYNO_HTTP_TOKEN` saklayın, adlandırılmış tünel kullanın |

## Neyle denendi

macOS'ta, geçici bir ev klasörüyle, npm ile kurulan appdyno 1.8.0 ile, istemciler de onun yanına kurulup hiçbir hesaba giriş yapılmadan, bütün cihazlar `--allow-devices` ile dışarıda bırakılarak, 2027-01-01 günü:

| denenen                                                                               | sonuç                                                                                                                     |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| listedeki her istemci için `appdyno install`                                          | her dosya yazıldı; ikinci kez: hepsi "already right"                                                                      |
| Claude Code 2.1.358, stdio ve HTTP, `claude mcp list` ile                             | iki yoldan da bağlandı; yanlış token 401 ile, ikinci istemci 409 ile reddedildi                                           |
| Gemini CLI 0.74.1, opencode 1.19.6, kendi `mcp list` komutlarıyla                     | bağlandı; Gemini CLI, klasörüne güvenildikten sonra                                                                       |
| Codex CLI 0.180.0, `codex mcp list` ve uygulama sunucusuyla                           | dosyasını okuyup appdyno'yu listeledi; uygulama sunucusunun `mcpServerStatus/list` çağrısı bağlandı ve 29 aracı listeledi |
| Cline CLI 3.0.77, `cline config --json` ile                                           | dosyasını okuyup appdyno'yu listeledi; bağlanmadı, çünkü giriş yapılmadan oturum başlatmıyor                              |
| Cursor CLI 2026.12.29-c9d2c23, `cursor-agent mcp list-tools` ile                      | `cursor-agent mcp enable` ona izin verdikten sonra bağlandı ve 29 aracı listeledi                                         |
| VS Code 1.139.1, kendi uygulaması, ayrı ayarlarla, bir deneme eklentisinin sormasıyla | onu kendi dosyasından başlattı, 29 aracı listeledi ve `list_devices` çağırdı                                              |
| GitHub Copilot CLI 1.0.129, `copilot mcp get` ile                                     | dosyasını okuyup appdyno'yu listeledi; bağlanmadı, çünkü giriş yapılmadan oturum başlatmıyor                              |
| MCP Inspector 2.21.0 komut satırı, stdio ve token adreste olmak üzere HTTP            | iki yoldan da 29 aracı listeledi, HTTP üzerinden `list_devices` çağırdı                                                   |

Yeni bir kurulum ilk ekranını sunucusu başladıktan sonra okudu: iPhone 17 Pro simulator (iOS 27.2) 1,4 sn, sonraki okuma 44 ms; API 37 emulator 1,3 sn, sonraki okuma 16 ms.

Bunların hiçbirinde bir model çağrılmadı. Claude Code, Gemini CLI ve opencode kendi `mcp list` komutlarıyla soruldu; bu komut Connected der, araç sayısı vermez. Codex CLI'ın, yardım metninde deneysel denen uygulama sunucusuna ise bir betik, hesap olmadan, sunucunun kendi JSON-RPC'siyle sordu; bu, Codex CLI 0.166.0'ın dosyasını okuduğu ve daha ileri gidilmediği 2026-11-04'te denenmemişti. Bir Codex, Cline, Cursor ya da Copilot oturumu giriş ister; hiçbiri başlatılmadı.

`appdyno install --project` dosyaları 2027-01-01'de aynı biçimde, kendilerine ait bir depoda okundu: Claude Code, klasörüne güvenilip sunucuya izin verildikten sonra; Cursor CLI, sunucuya izin verildikten sonra; VS Code ise `.vscode/mcp.json` olmadan, yalnızca `.mcp.json` ile bağlandı. GitHub Copilot CLI onu, güvenmesi söylenen bir klasörde listeledi.

Yapay Zekâ İstemcileri'nin bir istemcinin çağırdığını bilmesini sağlayan `clientInfo` adı, 2026-12-07'de HTTP sunucusunun her istemcinin isteği için tuttuğu kendi kaydından okundu: Claude Code 2.1.333 `claude-code`, opencode 1.19.6 `opencode`, Codex CLI 0.174.0 `codex-mcp-client`, MCP Inspector 2.18.0 komut satırı da `inspector-cli` diyor. Gemini CLI 0.72.0'ın `mcp list` komutu, o denetimin adı olan `mcp-test-client` diyor; bir oturumunun ne dediği burada görülmedi. VS Code, 2027-01-01'de kendi yaptığı bir çağrıda görüldüğü gibi, `Visual Studio Code` diyor. Diğer istemciler için `packages/cli/src/clients.ts` içindeki kalıp, gönderdiği bilinen addan gelir ve burada görülmedi. Biri yanlışsa o istemci verdiği adla kendi satırında görünür, başkasının yerine asla Bağlı denmez.

Claude Code 2.1.319 bir aracın yapılandırılmış yanıtını görselleriyle birlikte bütünüyle, bir reddi de kodu ve ipucuyla gösterir. Bu, 2026-11-08 ve 2026-11-09'da arayüzsüz akışından (`claude -p`), iOS 27.2'li bir iPhone 17 Pro simulator'ında ve bir API 34 emulator'ında okundu.

Hesap, lisans ya da pencere gerektirdiği için denenmeyenler: ChatGPT uygulaması ve web sürümü, Claude Desktop ve web'deki Claude, Secure MCP Tunnel, herkese açık herhangi bir tünel, bir Codex, Cline, Cursor ya da Copilot oturumu, Devin Desktop, Antigravity ve Zed'den bağlantı. Buradaki adımlar kendi belgelerinden alındı. `scripts/check-mcpb.mjs` masaüstü eklentisini açar ve sunucusunu manifest dosyasının dediği gibi stdio üzerinden, form boşken ve doluyken çalıştırır; dosyayı uygulamada açmak, formu ve uygulamadan ilk çağrı denenmedi. Ücretsiz Apple kimliğiyle imzalama da denenmedi.
