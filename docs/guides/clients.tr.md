# İstemci bağlamak

[English](clients.md)

appdyno, Mac'inizde, kullandığı telefonun ya da simulator'ın yanında çalışır. İstemci ise sizin konuştuğunuz uygulamadır, örneğin Claude Code ya da Cursor; appdyno'ya MCP, yani Model Context Protocol ile ulaşır. Bu sayfa ikisini nasıl bağlayacağınızı istemci istemci anlatır, ayrıca hiçbir şey kurulu değilken bir telefonu nasıl hazırlayacağınızı gösterir. Her istemcinin neler sunduğu 2026-11-04'te kendi belgelerinden okundu. Bunlar sık değişir: bir menünün yeri değiştiyse istemcinin kendi sayfasına güvenin. Telefon ayarları stok Android ve iOS'taki adlarıyla anılır; bir üretici ya da bir sürüm onlara başka adlar verebilir.

İstemcilerin çoğu appdyno'yu Mac'inizde kendisi başlatır ve appdyno kurulduktan sonra bunun için ağ gerekmez. Tek istisna: Mac uygulaması olmadan, ilk Android trace'i kendi trace processor'ını bir kez indirir. Tarayıcıda çalışan bir istemci ise Mac'inizde hiçbir şey başlatamaz. Zor olan durum budur.

| istemci                                     | appdyno'ya nasıl ulaşır                                    | başlangıç noktası                                |
| ------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------ |
| Claude Code, Claude Desktop                 | Mac'inizde çalıştırır                                      | [Bu Mac'teki istemciler](#bu-macteki-istemciler) |
| Codex, ChatGPT masaüstü uygulaması          | Mac'inizde çalıştırır                                      | [Bu Mac'teki istemciler](#bu-macteki-istemciler) |
| Cursor, VS Code, Devin Desktop, Antigravity | Mac'inizde çalıştırır                                      | [Bu Mac'teki istemciler](#bu-macteki-istemciler) |
| Gemini CLI, Zed, opencode, Cline            | Mac'inizde çalıştırır                                      | [Bu Mac'teki istemciler](#bu-macteki-istemciler) |
| Tarayıcıda ChatGPT                          | sizin çalıştırdığınız bir tünel; Business, Enterprise, Edu | [Tarayıcıda ChatGPT](#tarayıcıda-chatgpt)        |
| Tarayıcıda, telefonda, Cowork'te Claude     | sizin çalıştırdığınız bir tünel                            | [Tarayıcıda Claude](#tarayıcıda-claude)          |

Sonra cihazınızı hazırlayın: [Android](#android-telefon-veya-emulator), [iPhone veya simulator](#iphone-veya-simulator). Bir şey ters giderse [Çalışmıyorsa](#çalışmıyorsa) bölümüne bakın.

## appdyno'yu kurmak

Çoğu kişi için Mac uygulaması yeterlidir, terminal gerektirmez. npm paketi CI ve geliştiriciler içindir. İkisi de aynı kodu çalıştırır.

### Mac uygulaması

Apple silicon işlemcili, macOS 13.5 ya da üstü bir Mac gerekir. Node gerekmez, uygulamanın kendisi de Xcode istemez: kendi Node'unu, Android ajanını ve penceresini içinde taşır. Bir iOS simulator'ı ya da bir iPhone yine de Xcode, Android de adb ister; ikisi de aşağıda.

```sh
brew install --cask fatihcimen/appdyno/appdyno
```

Ya da terminal olmadan, `Appdyno-<version>-arm64.dmg` dosyasını [sürümler](https://github.com/fatihcimen/appdyno/releases) sayfasından indirip açın ve Appdyno'yu Applications klasörüne sürükleyin. Ardından:

1. Appdyno'yu açın. Hub açılır, menü çubuğunda cihazlarınızla birlikte bir simge kalır. Dock'ta Appdyno yalnızca bir pencere açıkken görünür. İlk açılışta hub'ın odası ilk üç adımla bir karşılama gösterir, her biri onu yapan düğmeyle; nerede yaparsanız yapın, yapılınca işaretlenir: bir cihaz çalıştırın, yapay zekâ istemcinizi bağlayın, bir istem deneyin. Atla onu kaldırır, Yardım → Hoş geldiniz yeniden gösterir.
2. Cihazlarınızı bir yapay zekâ istemcisi kullansın istiyorsanız kenar çubuğunda Yapay Zekâ İstemcileri'ni açın ve kullandığınızın yanındaki Ekle'yi seçin. O istemciyi yeniden başlatın ve ondan cihazları listelemesini isteyin. Uygulama istemci olmadan da çalışır.

**İlk açılış.** Bir sürüm Developer ID ile imzalıdır ve Apple'ın noter onayından geçmiştir, bu yüzden çift tıklamayla açılır. macOS internetten gelen bir uygulamayı açmak isteyip istemediğinizi bir kez sorar: Open'a tıklayın.

**Noter onayından geçmemiş bir derleme**, örneğin bir kaynak kopyasından yapılıp başka bir Mac'e taşınmış olan, çift tıklamayla açılmaz. macOS 15 ve üstünde macOS uygulamayı doğrulayamadığını söyler: Done'a tıklayın, ardından System Settings, Privacy & Security bölümünde aşağı inip Open Anyway'e tıklayın ve parolanızı girin. macOS 13 ve 14'te uygulamaya Control ile tıklayıp Open'ı seçin ve onaylayın. İkisi de yalnızca bir kez sorulur.

**Android** için adb gerekir ve uygulama onu içinde taşımaz: Google'ın koşulları buna izin vermez ve içinde LGPL kod vardır. Menü çubuğundaki Android için adb'yi Edinin, Google'ın koşullarını kabul ettiğinizde Google'ın kendi platform-tools paketini (16 MB) indirir ve sabit bir hash ile doğrular. Android Studio ya da `ANDROID_HOME` size zaten adb sağlıyorsa uygulama onu kullanır ve bu öğe görünmez.

**Menü çubuğunda**, PATH'e Ekle `/usr/local/bin/appdyno` konumuna bir bağlantı koyarak `appdyno` komutunun her terminalde çalışmasını sağlar, macOS parolanızı sorabilir. Tüm Yapay Zekâ İstemcilerine Ekle neyi değiştireceğini gösterir ve `appdyno install` ile aynı işi yapar. Uygulamayı taşırsanız istemcileriniz ve bağlantı bir sonraki açılışta onu izler.

### npm paketi

Bir Mac ya da yalnızca Android için Linux (bkz. [Linux'ta](../../README.tr.md#linuxta)) ve Node 22 ya da üstü gerekir. `node --version` ile bakın; "command not found" derse [nodejs.org](https://nodejs.org/) adresinden LTS sürümünü kurun.

```sh
npm install -g appdyno     # appdyno komutunu kurar
appdyno doctor             # nelerin kurulu olduğunu, neyin eksik olduğunu söyler
```

`npx -y appdyno install`, önce hiçbir şey kurmadan appdyno'yu istemcilerinize ekler; ama o zaman her istemci her açılışta npm'e son sürümü sorar ve onu doğrulamadan alır: bkz. [appdyno'yu güncel tutmak](#appdynoyu-güncel-tutmak). appdyno'yu kaynak koddan derlemek için bkz. [CONTRIBUTING.tr.md](../../CONTRIBUTING.tr.md).

## appdyno'yu güncel tutmak

Yeni bir sürüme `appdyno update` ile geçilir. Komut satırı ve MCP sunucusu kendiliğinden sürüm aramaz, çünkü arama bir ağ çağrısıdır ve appdyno telemetri içermez. Mac uygulaması arar, aşağıda anlatıldığı gibi.

```sh
appdyno update --check     # kurulu sürüm, son sürüm, ne olacağı; hiçbir şeyi değiştirmez
appdyno update             # son sürümü doğrular, sonra ona geçer
```

Mac'inizde bir şey değişmeden önce doğrulama yapılır ve bunu atlayan bir seçenek yoktur. Tam sürüm geçici bir klasöre kurulur, betiklerinin hiçbiri çalıştırılmaz ve `npm audit signatures` onu orada denetler. npm'in, yalnızca bir bağımlılık için değil o sürümün kendisi için bir provenance attestation doğrulamış olması ve bu attestation'ın sürümün appdyno'nun kendi deposundan derlendiğini söylemesi gerekir. Aksi halde sürüm bir kod ve bir ipucuyla reddedilir, sizin sürümünüz yerinde kalır.

Bunun için npm 11.12 ya da üstü gerekir, appdyno'yu pnpm kurmuş olsa bile: eski sürümler hangi paketi doğruladığını söylemez. Node 22 daha eski bir npm ile gelir, bu yüzden önce `npm install -g npm@latest` çalıştırın.

Ardından appdyno'yu hangi araç kurduysa onunla yükseltir. npm doğruladığı tarball'ı kendi önbelleğinden kurar; pnpm'e tam o sürüm ve npm'in kendi registry'si (`npm config get registry`) söylenir; pnpm'in kendi ayarlarındaki bir mirror'a sorulmaz. Hangisi olduğunu, sürümü ve klasörüyle birlikte `appdyno doctor` gösterir.

| neyle kuruldu                | `appdyno update`                                                  |
| ---------------------------- | ----------------------------------------------------------------- |
| `npm install -g`, her prefix | npm ile, o prefix içinde, az önce doğruladığı kopyadan yükseltir  |
| `pnpm add -g`                | pnpm ile, tam o sürüme yükseltir; pnpm onu yeniden indirir        |
| Mac uygulaması               | uygulamayı değiştirir: aşağıya bakın                              |
| başka bir paket yöneticisi   | reddeder: o yöneticiyle yükseltin                                 |
| tek seferlik `npx`           | reddeder: aşağıya bakın                                           |
| kaynak kod                   | reddeder: `git pull`, ardından `pnpm install && pnpm build`       |
| başka bir şey                | reddeder: kuran araçla yükseltin ya da `npm install -g` ile kurun |

Başarısız bir kurulum eski sürümü çalışır halde bırakır. `update` hiçbir zaman daha eski bir sürüme geçmez, npm registry'sindeki `latest` bir ön sürümü gösterse bile ön sürüme de geçmez.

**Mac uygulaması** kendini aynı güvenceyle günceller: penceresinin Appdyno menüsündeki ya da menü çubuğundaki simgesinin Güncellemeleri Denetle komutuyla veya `appdyno update` ile. Açıldığında, sonra saate göre günde bir kez yeni sürüm arar; bir gün geçtikten en geç bir saat sonra ya da Mac uyandığında. Daha yeni bir sürümü penceresinde bir kez önerir: siz Kur ve Yeniden Başlat'a tıklamadan hiçbir şey kurulmaz. Elle sorulduğunda güncel olduğunuzu ve disk imajından çalışan bir kopyanın neden güncellenemediğini de söyler. Ayarlar › Genel'deki Güncellemeleri kendiliğinden denetle aramayı kapatır. Appdyno Hakkında, sürümü ve kopyanın nasıl güncellendiğini gösterir. Arama yalnızca birazdan anlatılan küçük, imzalı dosyayı okur ve sizden hiçbir şey göndermez. Her sürüm, appcast denen küçük bir dosya yayımlar. Bu dosya, açık yarısı uygulamanızda bulunan bir anahtarla imzalıdır ve uygulama başka hiçbir şeye inanmaz: dosyanın gösterdiği disk imajını indirir, hash'ini ve boyutunu denetler, uygulamanın yanına açar, kod imzasını, aynı imzacıdan gelen aynı program olduğunu ve imzalanan sürüm olduğunu denetler. İkisini ancak bundan sonra değiştirir. Bunlardan biri başarısız olursa uygulamanız olduğu gibi kalır, güncelleme anahtarı olmadan yapılmış bir build ise güncellemeyi hiç kabul etmez. Ardından uygulamayı yeniden açın.

**`npx -y appdyno mcp` çalıştıran bir istemci.** npx her açılışta npm registry'sine sorar ve yukarıdaki denetimlerin hiçbiri olmadan son sürüme kendiliğinden geçer. appdyno global olarak kuruluysa npx onun yerine o kurulumu çalıştırır. Bu yüzden bir kez `npm install -g appdyno` çalıştırın: istemcilerinizin çalıştırdığı sürüm artık yalnızca siz `appdyno update` çalıştırdığınızda değişir.

**Güncellemeden sonra.** Çalışan bir MCP sunucusu, istemcisi onu yeniden başlatana kadar eski kodla devam eder, bu yüzden istemciyi yeniden başlatın. Android ajanı ve iOS runner için bir şey gerekmez: ikisi de bir sonraki bağlantıda hash'lerine göre değişir. Yeni bir iOS runner içeren sürüm onu simulator'da ilk kullanımda bir kez indirir ya da derler, derleme birkaç dakika sürer; ayrıntısı [aşağıda](#iphone-veya-simulator).

## Bu Mac'teki istemciler

`appdyno install`, bu Mac'teki istemcileri bulur ve seçtiklerinize appdyno'yu ekler. Yalnızca o tek girdiyi değiştirir, dosyanın yanına yedek bırakır, `--dry-run` ile hiçbir şey yazmaz.

```sh
appdyno install --dry-run  # neyi değiştireceğini gösterir
appdyno install            # hangilerine ekleneceğini sorar; --yes hepsini seçer
```

Ardından istemciyi yeniden başlatın: çoğu listeyi yalnızca açılışta okur. `appdyno install --remove` girdiyi kaldırır.

Bulunamayan bir istemci klasörünü henüz oluşturmamıştır: bir kez açın ya da girdiyi aşağıdaki gibi elle ekleyin. Hepsi aynı komutu çalıştırır:

```json
{ "command": "npx", "args": ["-y", "appdyno", "mcp"] }
```

Seçenekler `args` dizisinin sonuna eklenir. Örneğin `"--device", "emulator-5554"` ya da `"--allow-apps", "com.example.app"`. Bkz. [Sunucu seçenekleri](../reference/cli.tr.md#sunucu-seçenekleri).

### Hub'dan

Hub'ın kenar çubuğunun üstündeki **+** menüsünde duran **Telefon Bağla**, telefonu USB hata ayıklama ya da Güven adımlarından tek tek, telefonun söylediğine göre geçirir. Yalnızca elinizdeki telefonun gerektirdiğini sorar, bitince Yapay Zekâ İstemcileri'ni önerir. **Araçlar** bu sunucuyu tek seferde tüm istemcilere ekler: Tüm Yapay Zekâ İstemcilerine Ekle önce satırları gösterir.

Hub'ın kenar çubuğundaki **Yapay Zekâ İstemcileri**, buradaki her istemciyi gerçek durumuyla listeler:

| ne der                                           | anlamı                                                                             |
| ------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Son çağrı, ne zaman olduğuyla                    | burada gerçekten bir araç çağırdı. Şu an çalışıp çalışmadığı bilinmez              |
| Eklendi, yeniden başlatın                        | girdisi yerinde, henüz çağrı gelmedi                                               |
| Eklenmedi                                        | bu Mac'te var, appdyno'ya ait bir şey yok                                          |
| Ayar dosyası düzenlenemiyor                      | `install` okuyamadığı dosyaya dokunmaz, nedenini söyler                            |
| Bu Mac'te kurulu değil                           | burada dosyası ya da klasörü yok ve Bu Mac'te Yok altında listelenir: bir kez açın |
| Tarayıcıda çalışır: burada eklenecek bir şey yok | bkz. [Tarayıcıdaki istemciler](#tarayıcıdaki-istemciler)                           |

**Ekle** ve **Kaldır**, `appdyno install` kodunu kullanır. Önce satırların tam hali görünür, ikinci tıklamaya kadar hiçbir şey yazılmaz. Yalnızca o girdi değişir, dosyanın yanında yedek kalır. **Geri Al** yalnızca o girdiyi, seçenekleriyle birlikte eski haline döndürür; yedeği geri yüklemez, çünkü istemci o arada dosyasını yazmış olabilir.

**Test Et** dört şeyi sırayla denetler ve her birini bulduğu anda kendi satırında söyler: Appdyno istemcinin ayar dosyasında kayıtlı mı, o kaydın çalıştırdığı başlayıp araçlarını listeliyor mu, istemci en son ne zaman araç çağırdı ve okuyabileceği boşta bir cihaz var mı. Buraya kadar cihazları yalnızca listeler, hiçbirine dokunmaz. O cihazın adının yanındaki **Ekranını Oku**, yalnızca o ekranı istemcinin kendi sunucusuna okutur; bu da cihaza giden yolun bütünüyle çalıştığını gösterir. Cihaz, kenar çubuğunda en son seçtiğinizdir; o boşta değilse çalışan ve kimsenin tutmadığı bir simulator ya da emulator'dır, seçmediğiniz bir telefon asla değildir. Bir adım başarısız olursa Test Et hangisi olduğunu ve sırada ne yapılacağını söyler. Kendi çağrıları istemcinin çağrısı sayılmaz. Tarayıcıdaki bir istemci için bu Mac'teki sunucudan araçlarını ister ve ekran okumaz, çünkü bir çağrı sunucuyu istemcinizden alırdı.

Dock'tan açılan istemci, Dock'un verdiği kısa `PATH` ile denenir; bir komutu adıyla çalıştıran kayıt orada denenmeden başarısız sayılır ve yanında, komutun tam yolunu ve Node'lu bir `PATH` yazan Güncelle durur. Terminalden başlayan bir istemci terminalinizin `PATH`'i ile denenir: uygulama onu bir kez giriş kabuğunuza sorar, böylece Homebrew'un, nvm'in, mise'ın, Volta'nın ya da Bun'ın koyduğunu bulur. Yine bulamadığı bir komutu adıyla ve nerelere baktığıyla söyler.

Bunu nasıl bilir: sunucu her istemci için verdiği adı ve sürümü, stdio mu HTTP mi kullandığını ve son çağrısının zamanını `~/Library/Caches/appdyno/clients` altında tutar; gönderdiği hiçbir şeyi tutmaz. Listede olmayan bir istemci de çağırdığında kendi satırını alır. Adlar, çağrı yapılabilen yerlerde istemcinin kendi çağrısından okundu: bkz. [Neyle denendi](#neyle-denendi). Bir istemciyi kaldırmak çağrılarını da unutturur.

İstemcinin verdiği ad, bir cihazı yönetirken durum kapsülünde de görünür.

Kenar çubuğundaki **Yardım** ya da command-?, en son önünüzde açık olan cihaz ve uygulamayla doldurulmuş, hedefe göre istemler sunar; her biri cihaza ne yaptığını söyler.

### Claude Code

1. `appdyno install` çalıştırın ya da elle ekleyin: `claude mcp add --scope user --transport stdio appdyno -- npx -y appdyno mcp`
2. Kontrol: `claude mcp list` çıktısında `appdyno: ... ✔ Connected` görünmeli. Güvenmediğiniz bir klasörde `Not checked` der: orada bir kez `claude` başlatıp klasöre güvenin. Oturum içinde `/mcp` yazın.
3. Deneyin: "cihazları listele" deyin.

`--scope user` sunucuyu bütün projelerde kullanılabilir kılar. Bu seçenek olmadan sunucu yalnızca bulunduğunuz klasöre eklenir.

Bir araç için 1.3.0'dan önceki bir adla kaydedilmiş bir izin, örneğin `mcp__appdyno__screen`, artık hiçbir araçla eşleşmez: bunun yerine bütün sunucuya izin verin, `~/.claude/settings.json` dosyasının ya da bir projenin `.claude/settings.json` dosyasının `permissions.allow` alanında `mcp__appdyno` olarak: bkz. [1.2'den geçiş](upgrade-1.3.tr.md#kaydedilmiş-izinler).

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

1. `appdyno install` çalıştırın ya da girdiyi `~/.cursor/mcp.json` dosyasında `mcpServers` altına ekleyin.
2. Kontrol: Cursor'ın Output panelinde (Cmd-Shift-U) MCP Logs'u seçin.

### VS Code

1. `appdyno install` çalıştırın. Elle yapmak için komut paletinden "MCP: Open User Configuration" açıp şunu ekleyin. Burada anahtar `servers`, ayrıca `type` da gerekir:

   ```json
   {
     "servers": {
       "appdyno": { "type": "stdio", "command": "npx", "args": ["-y", "appdyno", "mcp"] }
     }
   }
   ```

2. Sunucuya güvenip güvenmediğinizi soran uyarıyı onaylayın.
3. Kontrol: Chat: Open Customizations, sonra MCP Servers.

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

Kimsenin izlemediği bir sunucuyu `--locked` ile başlatın: bir CI job'ında ya da birkaç kişinin kullandığı bir Mac'te. Orada önerilecek ayar budur. Sunucu yalnızca üç izin listesiyle, `--allow-devices`, `--allow-apps` ve `--allow-urls` ile, ve daha fazlasının sorulmadan yapılmasına izin veren seçeneklerin hiçbiri olmadan başlar. Veri kaybettiren işlemi, derlemeyi, bir flow'un `prepare`'ini, projenin `cleanup`'ını, `inspect_app` `web_eval`'i ve `set_device` `certificate`'ı reddeder ve kimseye sormaz, çünkü orada bir istemci bir soruyu kendi kendine yanıtlayabilir. Her parçanın neyi tuttuğunu [SECURITY](../../SECURITY.tr.md#--locked) söyler.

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

Hub bunların hepsini Yapay Zekâ İstemcileri'nde, HTTP Sunucusu bölümünde yapar. Sunucuyu Başlat aynı komutu kendi sürecinde, 8765 numaralı porttan ya da sonraki boş porttan çalıştırır ve adresi söyler. Token siz istemedikçe gizli kalır, sunucuya ortam değişkeniyle gider ve durum klasöründe 0600 izniyle saklanır, böylece kayıtlı bir bağlayıcı çalışmaya devam eder. Yeni Token, dışarı sızan token'ın yerine yenisini koyar. Sunucu, hub nasıl kapanırsa kapansın onunla birlikte kapanır.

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

**Aynı anda tek istemci.** Bir istemci araç çağırdığı andan itibaren sunucuyu tutar, son çağrısından 10 dakika sonrasına kadar. Başka bir istemci, önce bağlanmış olsa bile çağrısında, sunucuyu tutanın adını söyleyen 409 ile reddedilir. Yalnızca araçları listelemiş bir istemci hiçbir şey tutmaz, yani sağlık kontrolü kimseyi engellemez. 10 dakika dolunca ya da sunucuyu durdurunca, cihazda değiştirdiği her şey eski haline döner; bu Mac'teki bir istemci kapandığında olduğu gibi. Bağlam istemci başına değil, tektir: aynı istemcinin ikinci penceresi onu paylaşır. İki istemciyle iki cihaz kullanmak için iki portta iki sunucu çalıştırın.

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

## Android telefon veya emulator

Android cihazlarla konuşan `adb` aracı gerekir.

1. Kurun. İki yol var: adb'yi appdyno'nun baktığı yere koyan [Android Studio](https://developer.android.com/studio) ya da `appdyno tools install adb --accept-license` ile Google'ın platform-tools paketi; bu seçenek Google'ın koşullarını kabul ettiğinizi söyler.
2. Telefonda geliştirici seçeneklerini açın: Ayarlar, Telefon hakkında, **Derleme numarası**na (bazı telefonlarda Yapım numarası) yedi kez dokunun. Xiaomi'de bu **OS sürümü**dür.
3. Ayarlar, Geliştirici seçenekleri altında **USB hata ayıklama**yı açın. Xiaomi'de **USB ile yükle** ve **USB hata ayıklama (Güvenlik ayarları)** da açılmalı.
4. Kabloyu takın. Telefonun kilidini açın, sorduğu soruya **İzin ver** deyin.
5. Kontrol: `appdyno devices` telefonu `device` olarak listeler. `unauthorized`, sorunun yanıtlanmadığı anlamına gelir: telefona bakın. Liste boşsa kablo büyük olasılıkla yalnızca şarj kablosudur.
6. Bir kontrol daha: `appdyno doctor --serial <serial>`.

Telefon yok mu? Android Studio'nun Device Manager'ında sanal bir cihaz oluşturup başlatın. `appdyno devices` onu `emulator-5554` olarak listeler.

appdyno ilk kullanımda cihaza kendi ajanını kurar. Xiaomi her yeni kurulumda ekranda sorar, appdyno da yalnızca kendi başlattığı kurulumda bu tek soruyu yanıtlar. Bkz. [Bir telefona ulaşmak](../reference/tools.tr.md#bir-telefona-ulaşmak).

## iPhone veya simulator

App Store'dan [Xcode](https://apps.apple.com/app/xcode/id497799835) kurun, bir kez açıp sorduklarını onaylayın. Bulunduğunu görmek için `appdyno doctor` çalıştırın.

**Simulator için başka bir şey gerekmez**: ne hesap ne imzalama. Xcode'un Simulator uygulamasıyla açın ya da istemcinizden başlatmasını isteyin. appdyno'nun yardımcısını gerektiren ilk işlem, sürümün derlediği yardımcıyı (1 MB'tan küçük) sürümün GitHub'daki sayfasından indirir ve yalnızca sha256'sı paketin taşıdığıyla aynıysa kullanır. Mac'te hiç yardımcı yokken bu ilk yanıt 5 s'de geldi; yardımcı indirilmeyip derlendiğinde, Xcode'u onu daha önce derlemiş bir Mac'te 21 s'de. Hiç derlememiş bir Mac'te birkaç dakika sürer.

Sürümün yardımcısı kullanılamıyorsa appdyno yardımcıyı derler ve nedenini tek satırda söyler: indirme başarısız olur ya da sha256'sı farklıdır, Mac Intel'dir, Xcode'u sürümünkinden birden fazla ana sürüm uzaktadır ya da indirilen yardımcı başlamaz. Xcode 26.5'in derlediği Xcode 27.2 altında, 27.2'nin derlediği 26.5 altında çalıştı. Sunucuda ya da `appdyno ios build`'de `--no-fetch`, ya da `APPDYNO_NO_FETCH=1`, ağdan hiçbir şey istemez ve derler. `appdyno doctor` buradaki yardımcının indirildiğini mi derlendiğini mi söyler.

İndirme, herkese açık bir dosyanın indirilmesidir ve sizden hiçbir şey göndermez: GitHub isteğin geldiği adresi, dosyanın adından da sürümü ve yardımcının kaynaklarını görür. Telemetri değildir; yardımcı zaten buradaysa hiçbir şey gönderilmez. Yardımcıyı önceden almak için:

```sh
appdyno ios build
```

**iPhone** biraz daha fazlasını ister, çünkü telefon yalnızca o telefon için imzalanmış kodu çalıştırır.

1. Kabloyla bağlayın, kilidi açın, sorduğu soruya **Güven** deyin.
2. Telefonda: Ayarlar, Gizlilik ve Güvenlik, **Geliştirici Modu**, açın. Telefon yeniden başlar ve onay ister. Bu anahtar, telefon Xcode'a bir kez bağlandıktan sonra görünür.

iOS 27 ve sonrasında bu kadarı yeter. Kendisi için imzalanmış bir runner yoksa telefon, üzerine hiçbir şey kurulmadan sürülür: ekranı resminden okunur, telefonun kendi giriş hizmetleriyle dokunulur ve ilk yanıt bunu söyler. Bir okuma, runner'ın 0,1 s'sine karşı yaklaşık 1,5 s sürer; ölçüm için runner gerekir: bkz. [Hiçbir şey kurulmadan bir iPhone](../reference/tools.tr.md#her-platform-neyi-yapabilir). Runner için, ve iOS 26 ile öncesinde:

3. Xcode'da: Settings, Accounts, +, Apple kimliğinizle giriş yapın. Parolayı Xcode saklar; appdyno onu hiç görmez.
4. `appdyno ios build`. Runner'ı derler ve kabloya bağlı her iPhone için Xcode'un tuttuğu ekiple imzalar, hangisi olduğunu da söyler. Birden çok ekip varsa seçmenizi ister: bkz. [Bir ekiple imzalamak](#bir-ekiple-imzalamak).
5. İstemcinizden ekranı okumasını isteyin. İlk seferde telefonun kilidi açık kalsın. Geliştiriciye güvenilmediğini söylerse: telefonda Ayarlar, Genel, VPN ve Aygıt Yönetimi, geliştirici, **Güven**.
6. Kontrol: `appdyno doctor` telefonu uyarısız listeler.

### İmzalama ne demek

appdyno telefona küçük bir test uygulaması, yani runner yükler. iOS onu ancak Apple'dan gelen iki şeyle çalıştırır:

- **kimlik**: geliştirme sertifikanız ve giriş anahtar zincirindeki özel anahtarı
- **provisioning profile**: kimliği, bu telefonu ve uygulama kimliğini adıyla yazan bir dosya

appdyno kurulu bir profili ya da Xcode'un daha önce appdyno için yaptığı bir profili bulur. Anahtar zincirinin revoked ya da expired diye listelediği bir kimliği ve süresi dolmuş bir profili atlar; geriye hiçbiri kalmazsa yanıtı atladığı her birini nedeniyle söyler. Uyan yoksa, telefon için bir uygulama derlediğinizde Xcode'un yaptığı gibi, ekibin hesabıyla bir tane yapmasını Xcode'dan ister. `appdyno doctor` yalnızca okur: ilk oturumun ne yapacağını söyler, hiçbir şey yapmaz.

### Bir ekiple imzalamak

Runner'ı imzalayan ekip, bu sırayla: bir programın verdiği (`signing: { team }`), `APPDYNO_IOS_TEAM`, ya da sizin seçtiğiniz:

```sh
appdyno ios team             # saklanan ekip ve Xcode'un tuttuğu ekipler, kimlikleriyle
appdyno ios team ABCDE12345  # bundan sonra bununla imzala
appdyno ios team --forget
```

Bunların hiçbiri yoksa appdyno, Xcode hesaplarının tuttuğu tek ekibi kullanır, bunu bir kez söyler ve saklar. Birden çok ekip varsa asla tahmin etmez: yanıt kimliklerini listeler ve seçmenizi ister. Bir ekibin kimliği 10 karakterdir; `appdyno ios team` onları listeler, adlarını değil. appdyno'yu başlatan istemci kabuğunuzun değişkenlerini görmez: bir değişken girdinin `env` alanına yazılır.

Xcode runner'ın profilini bu telefon için yapar ve telefonu ekibe kaydeder. appdyno profili ekibin kendi uygulama kimliğiyle, `dev.appdyno.runner.` ve küçük harfle ekip kimliğiyle ister, çünkü bir uygulama kimliği tek bir ekibindir: ücretli bir ekibin Xcode'u bunun yerine bir yıl süren wildcard ekip profilini verdi; ücretsiz bir Personal Team'inki 7 gün sürer. Bir oturum telefonu açtığında profilin bir günden az süresi kalmışsa appdyno onu Xcode'dan yeniden ister; daha yenisi gelirse runner'ı yeniden imzalar ve bunu tek satırda söyler, gelmezse hâlâ imzalayan profille devam eder, nedenini söyler ve bir sonraki oturumda yeniden ister. Xcode hesabın sınırlarından birine, örneğin ücretsiz ekibin 7 günde 10 yeni uygulama kimliğine takılırsa, yanıt Xcode'un satırını aktarır ve sınırın ne olduğunu söyler. Ücretsiz bir ekibin runner'ı ilk kez başlarken telefon, geliştiricisine güvenene kadar onu reddedebilir: yanıt nerede güvenileceğini söyler, Telefon Bağla da adımı gösterir.

Bu, iOS 27.2'deki bir iPhone'da ücretli bir ekiple çalıştırıldı: profili Xcode yaptı, onunla imzalanan runner yanıt verdi, bir yenileme de Xcode'a yeniden sordu. Ücretsiz bir Apple kimliği henüz denenmedi, süresinin gerçekten sonuna yaklaşmış bir profil de.

### Ücretli Apple Developer hesabıyla, wildcard profil

Xcode'da hesap gerektirmeyen yol budur.

1. Xcode, Settings, Accounts, ekibiniz, Manage Certificates, +, **Apple Development**.
2. [developer.apple.com](https://developer.apple.com/account/resources/devices/list) adresinde Devices altına telefonun kimliğini ekleyin.
3. Identifiers altına **Wildcard** türünde, `*` değerli bir App ID ekleyin.
4. Profiles altına **iOS App Development** ekleyin, wildcard kimliği, sertifikanızı ve telefonu seçin. İndirip çift tıklayın.
5. Kontrol: `appdyno doctor`.

Telefona birden çok ekibin profili uyuyorsa, ekibini `appdyno ios team` ile belirtene kadar hiçbiri alınmaz.

### Profili kendiniz belirtmek

Derleme makinesi ya da birden çok profil olan bir Mac için:

```sh
export APPDYNO_IOS_PROFILE=/path/to/runner.mobileprovision
export APPDYNO_IOS_KEYCHAIN=/path/to/build.keychain-db
export APPDYNO_IOS_KEYCHAIN_PASSWORD=...
```

Böyle belirtilen bir profil olduğu gibi kullanılır, hiç yeniden yapılmaz: bir saatten az süresi kaldığında hiçbir şey imzalamaz ve yanıt bunu söyler.

## Hedefler

Üç hedef, bir ajana gereken çağrıları sırasıyla MCP prompt'ları olarak verir: `reproduce_bug`, `check_slowdown` ve `make_regression_test`. Prompt gösteren bir istemci bunları appdyno altında listeler. Birini istemek o hedefi kullanılan cihazda, ya da `device`'ın adını verdiği cihazda açar, `app`'in adını verdiği uygulamayı `use_device` gibi seçer ve adımlarıyla yanıt verir: her çağrı argümanları doldurulmuş olarak, adımın bittiğini ne gösterdiği ve hangi adımların bir kişiye ait olduğu. `app` uygulamayı, `measure` `check_slowdown`'ın neyi ölçtüğünü (`launch`, `scroll` ya da bir `.flow` dosyası), `flow` da `make_regression_test`'in üzerinde çalıştığı dosyayı adlandırır: bu ikisinin her biri yalnızca kendininkiyle başlar. Bir prompt araç listesinde yer almaz, bu yüzden hiç istemeyen bir istemci bunun için hiçbir şey ödemez. `--toolsets` ile başlatılan bir sunucu, araçlarını listelediği her hedefi sunar: `reproduce_bug` `core`, `device`, `evidence` ve `network` gruplarını, `check_slowdown` `device`, `evidence` ve `perf` gruplarını, `make_regression_test` de `core`, `device` ve `evidence` gruplarını ister.

Prompt'u olmayan bir istemci aynı metni komut satırından alır:

```sh
appdyno goal reproduce_bug --device emulator-5554
appdyno goal check_slowdown --measure launch --app com.example.shop
appdyno goal make_regression_test --flow flows/checkout.flow
```

Bir hedef ürettiklerini projede bir klasörde, `appdyno-repro`, `appdyno-perf` ya da `appdyno-test` içinde başladığı zamanın adıyla tutar; projeye yazamadığı yerde appdyno'nun durum klasöründe. Bir adım, bıraktığı şey orada olduğunda biter ve bu cihazdan ve klasörden okunur: çalışan bir flight recorder, flow olarak okunan bir `repro.flow`, flow son değiştiğinden beri geçen iki çalıştırma. Hiçbir adım biri bitti dediği için işaretlenmez; yalnızca bir kişinin sözü olan adımlar, CI komutunu almak gibi, böyledir. Bir cihazda aynı anda bir hedef açıktır: başka birini ya da aynısını başka bir `flow`, `measure` veya `app` ile istemek hiçbir şey açmaz ve neyin açık olduğunu söyler. Aynısını yeniden istemek onunla devam eder, biten adımları işaretli olarak; `new`'i `yes` yapmak (komut satırında `--new`) açık olanı kapatır ve istenen hedefi başlatır. Reproduce a bug, klasörüne bir `record_session` `write` ile biter; bu, yeniden üretmenin sayfasını ve `run.json`'unu yazar (bkz. [Kanıt](evidence.tr.md)); böylece bir ajanın bıraktığı klasör, bir kişinin hub'da İncele ve Paylaş ile bıraktığının aynısıdır. **Bu değişiklik uygulamayı yavaşlattı mı?**, çalıştırmalarını hedefi üstlenen sunucunun baseline'larına, projesindeki `.appdyno/perf`'e ya da `APPDYNO_PERF_DIR`'in gösterdiği yere göre değerlendirir: hub'ın Karşılaştır ve Nedenini Bul düğmeleri onları, hub nereden açılmış olursa olsun, orada okur.

Bir adım bir cihazın yaptığı bir şeyi adlandırdığında metin, [Araçların nasıl test edildiği](../reference/tools-tested.tr.md) sayfasının o tür cihazda bunun bir çalıştırmasını kaydedip kaydetmediğini söyler, "the flight recorder: verified on an emulator, 2026-11-17" gibi; ya da kodun desteklediğini ve henüz bir çalıştırma kaydedilmediğini, "the flight recorder: supported, not yet run on an iPhone" gibi.

## Çalışmıyorsa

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

| gördüğünüz                                                | anlamı ve yapılacak                                                                                                                                                                                                         |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| istemci araç göstermiyor, hata da vermiyor                | yeniden başlatın, çoğu listeyi bir kez okur. Sonra loguna bakın ve `appdyno doctor` çalıştırın                                                                                                                              |
| `no connected device this server may drive`               | `appdyno devices` hiçbir cihaz listelemiyor ya da `--allow-devices` onu dışarıda bırakıyor                                                                                                                                  |
| `more than one device this server may drive`              | istemcinize hangi cihazı kullanacağını söyleyin ya da girdiye `--device` ekleyin                                                                                                                                            |
| `is held by pid ...`                                      | o cihazı başka bir program kullanıyor. Durdurun ya da `--share` kullanın                                                                                                                                                    |
| `no signing for the iPhone runner`                        | bkz. [iPhone veya simulator](#iphone-veya-simulator)                                                                                                                                                                        |
| `DEVICE_LOCKED`                                           | `list_devices` bir parolanın kayıtlı olduğunu söylüyorsa `set_device unlock`; değilse kişiden telefonun kilidini açmasını ya da parolasını vermesini isteyin ve onu `set_device passcode` ile kaydedin. Asla tahmin etmeyin |
| iOS'ta ilk çağrı hata veriyor ya da zaman aşımına uğruyor | runner hâlâ derleniyor, istemci vazgeçti: `appdyno ios build` çalıştırıp yeniden deneyin                                                                                                                                    |
| Codex'te çağrı 60 saniyede kesiliyor                      | [girdiye](#codex-ve-chatgpt-masaüstü-uygulaması) `tool_timeout_sec` ekleyin                                                                                                                                                 |
| ChatGPT'de çağrı 120 saniyede kesiliyor                   | Secure MCP Tunnel'ın sınırı, artırılamaz: daha kısa bir işlem seçin ya da masaüstü uygulamasını kullanın                                                                                                                    |
| Claude'da çağrı 4 dakika civarında kesiliyor              | barındırılan sürümün sınırı. Daha kısa bir işlem seçin ya da Claude Code kullanın                                                                                                                                           |
| HTTP sunucusunda `401`                                    | token yok ya da yanlış. Token gönderemeyen istemcide token adreste olmalı                                                                                                                                                   |
| `403 requests from ... are not accepted`                  | bir web sayfası ya da bu sunucuya ait olmayan `Origin` başlığı gönderen bir istemci. Değeri sunucunun logunda yazar                                                                                                         |
| `409 this server serves one client at a time`             | iletide adı geçen başka bir istemci tutuyor. Son çağrısından 10 dakika bekleyin ya da sunucuyu yeniden başlatın                                                                                                             |
| `address already in use`                                  | port dolu: başka bir port seçin                                                                                                                                                                                             |
| bağlayıcı eklenmiyor ya da araç görmüyor                  | `curl -i -X POST https://<your tunnel>/mcp` 401 vermeli. Başka bir yanıt, tünelin sunucuya ulaşmadığını gösterir                                                                                                            |
| bağlayıcı çalışıyordu, artık çalışmıyor                   | sunucu üretilmiş bir token ile yeniden başladı ya da tünelin adresi değişti. `APPDYNO_HTTP_TOKEN` saklayın, adlandırılmış tünel kullanın                                                                                    |

## Neyle denendi

macOS'ta, geçici bir ev klasörüyle, npm'den kurulan appdyno 1.6.1 ile, istemciler de npm'den onun yanına kurulup hiçbir hesaba giriş yapılmadan, bütün cihazlar `--allow-devices` ile dışarıda bırakılarak, 2026-12-25 günü:

| denenen                                                                    | sonuç                                                                                                                     |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| listedeki her istemci için `appdyno install`                               | her dosya yazıldı; ikinci kez: hepsi "already right"                                                                      |
| Claude Code 2.1.358, stdio ve HTTP, `claude mcp list` ile                  | iki yoldan da bağlandı; yanlış token 401 ile, ikinci istemci 409 ile reddedildi                                           |
| Gemini CLI 0.74.1, opencode 1.19.6, kendi `mcp list` komutlarıyla          | bağlandı; Gemini CLI, klasörüne güvenildikten sonra                                                                       |
| Codex CLI 0.180.0, `codex mcp list` ve uygulama sunucusuyla                | dosyasını okuyup appdyno'yu listeledi; uygulama sunucusunun `mcpServerStatus/list` çağrısı bağlandı ve 28 aracı listeledi |
| Cline CLI 3.0.77, `cline config --json` ile                                | dosyasını okuyup appdyno'yu listeledi; bağlanmadı, çünkü giriş yapılmadan oturum başlatmıyor                              |
| MCP Inspector 2.20.0 komut satırı, stdio ve token adreste olmak üzere HTTP | iki yoldan da 28 aracı listeledi, HTTP üzerinden `list_devices` çağırdı                                                   |

Yeni bir kurulum ilk ekranını sunucusu başladıktan sonra okudu: iPhone 17 Pro simulator (iOS 27.2) 1,5 sn, sonraki okuma 29 ms; API 37 emulator 834 ms, sonraki okuma 32 ms.

Bunların hiçbirinde bir model çağrılmadı. Claude Code, Gemini CLI ve opencode kendi `mcp list` komutlarıyla soruldu; bu komut Connected der, araç sayısı vermez. Codex CLI'ın, yardım metninde deneysel denen uygulama sunucusuna ise bir betik, hesap olmadan, sunucunun kendi JSON-RPC'siyle sordu; bu, Codex CLI 0.166.0'ın dosyasını okuduğu ve daha ileri gidilmediği 2026-11-04'te denenmemişti. Bir Codex ya da Cline oturumu giriş ister; hiçbiri başlatılmadı.

Yapay Zekâ İstemcileri'nin bir istemcinin çağırdığını bilmesini sağlayan `clientInfo` adı, 2026-12-07'de HTTP sunucusunun her istemcinin isteği için tuttuğu kendi kaydından okundu: Claude Code 2.1.333 `claude-code`, opencode 1.19.6 `opencode`, Codex CLI 0.174.0 `codex-mcp-client`, MCP Inspector 2.18.0 komut satırı da `inspector-cli` diyor. Gemini CLI 0.72.0'ın `mcp list` komutu, o denetimin adı olan `mcp-test-client` diyor; bir oturumunun ne dediği burada görülmedi. Diğer istemciler için `packages/cli/src/clients.ts` içindeki kalıp, gönderdiği bilinen addan gelir ve burada görülmedi. Biri yanlışsa o istemci verdiği adla kendi satırında görünür, başkasının yerine asla Bağlı denmez.

Claude Code 2.1.319 bir aracın yapılandırılmış yanıtını görselleriyle birlikte bütünüyle, bir reddi de kodu ve ipucuyla gösterir. Bu, 2026-11-08 ve 2026-11-09'da arayüzsüz akışından (`claude -p`), iOS 27.2'li bir iPhone 17 Pro simulator'ında ve bir API 34 emulator'ında okundu.

Hesap, lisans ya da pencere gerektirdiği için denenmeyenler: ChatGPT uygulaması ve web sürümü, Claude Desktop ve web'deki Claude, Secure MCP Tunnel, herkese açık herhangi bir tünel, bir Codex ya da Cline oturumu, Cursor, VS Code, Devin Desktop, Antigravity ve Zed'den bağlantı. Buradaki adımlar kendi belgelerinden alındı. `scripts/check-mcpb.mjs` masaüstü eklentisini açar ve sunucusunu manifest dosyasının dediği gibi stdio üzerinden, form boşken ve doluyken çalıştırır; dosyayı uygulamada açmak, formu ve uygulamadan ilk çağrı denenmedi. Ücretsiz Apple kimliğiyle imzalama da denenmedi.
