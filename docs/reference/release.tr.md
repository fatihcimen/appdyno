# Sürüm çıkarmak: cihazlardan kanıt, tag ve Mac uygulaması

[English](release.md)

appdyno'nun bir sürümünü yayımlayacak olan için: sırasıyla adımlar, sonra her denetimin ne istediği ve bir tag'in ne yaptığı.

Denetimlerin kendisi, `scripts/ci.sh` ve cihaz suite'leri, [Denetimler](ci.tr.md) sayfasındadır.

## Sırasıyla adımlar

1. Sürümü yükseltin ve changelog başlığını iki dilde tarihleyin. Bunu, soak'u alınacak geceden önce commit edin.
2. `scripts/ci.sh --quick` çalıştırın.
3. Dalı gönderin ve GitHub'daki çalıştırmasını başlatın: `gh workflow run ci.yml --ref <branch>`.
4. `scripts/ci.sh --release-evidence --all-on <serial>` komutunu bir simulator'da, sonra bir Android emulator'ında çalıştırın. 1.7.0 gibi yeni bir ara sürüm için onu bir iPhone'da ve bir Android telefonda da çalıştırın.
5. Başarısız olanı `--rerun <suite>` ile, her birini bir kez, yeniden çalıştırın.
6. Kanıtı, `docs/reference/evidence/<version>.json` dosyasını, commit edin ve `main`'in onunla yeşil olmasını bekleyin.
7. Tag'i, çalıştırmaların en eskisinin ardından 7 gün içinde gönderin.

Bir yama sürümü araçlara hiçbir şey eklemez ve onlardan hiçbir şey çıkarmaz, bir minor sürüm de hiçbir şey çıkarmaz.

Denetim, kimsenin cihazlarda çalıştırmadığı bir tag'i ve çalıştırması başka bir kodun olan bir tag'i durdurur. Elle yazılmış bir dosyayı durdurmaz: aceleye karşı bir kapıdır.

### Sürüm çıktıktan sonra

`node scripts/try-clients.mjs --ios <udid> --android <serial>`, hesap istemeyen her MCP istemcisini npm'deki yeni sürüme, boş bir ev klasöründe ve bütün cihazlar dışarıda bırakılmış olarak bağlar. İçlerinden bir editörün Mac'te kurulu olması gerekir: kendi ayarlarıyla öteki pencerelerin arkasında açılır ve bir deneme eklentisi bir araç çağırır. Ardından bu kurulumun, adı verilen simulator'da ve emulator'da ilk ekranını ne kadar sürede okuduğunu ölçer.

Ancak hepsi sayfaların söylediğini yaparsa sürümleri, süreleri ve günü README'nin tablosuna, [istemciler kılavuzuna](../guides/clients.tr.md#neyle-denendi) ve `docs/reference/clients-tried.json` dosyasına yazar. Sayfaları bu dosyaya bir test bağlı tutar.

Claude eklentisi [fatihcimen/appdyno-claude-plugin](https://github.com/fatihcimen/appdyno-claude-plugin), çalıştırdığı sürümü `.mcp.json`, `.claude-plugin/plugin.json` ve iki README'de yazar. Dördünü de yükseltin, boş bir ev klasörüne kurup deneyin ve `appdyno <version>` diye commit'leyin. Bunu yapan bir iş yok: 1.6.1'den 1.7.0'a kadarki sürümler atlanmıştı.

## Kanıt

`scripts/ci.sh --release-evidence --all-on <serial>`, bir sürümün tutulduğu şeyi, her çalıştırmada bir cihaz olmak üzere üretir.

`--all-on`'un çalıştırdığı her adımı çalıştırır, fixture'ı cihaza yeniden koyar ve onun üzerinde 30 dakika soak, ardından 20 dakika tek bir MCP sunucusu çalıştırır, tek `soak` adımında; [kendi suite'leri](ci.tr.md#bir-kişinin-kendi-telefonu) olan bir telefonda ise soak yoktur.

`--smoke-android` ile birlikte kullanılmaz, çünkü o cihazlardan önceki adımların hiçbirini çalıştırmaz.

Bu sayfada "yalnızca belgeler değişti", yalnızca `docs/`, `site/`, changelog'lar ve README'lerdeki değişiklikler demektir.

### Ne başlamayı reddeder

- Commit edilmemiş bir değişiklik içeren bir ağaçta başlamayı reddeder, çünkü başka bir kodun çalıştırılması bir commit hakkında hiçbir şey kanıtlamaz; yazılımla çizen (SwiftShader ya da yazılım bir Vulkan) bir emulator'da da başlamaz, çünkü onun kareleri ve açılışları bir telefonunki değildir: o `-gpu host` ile açılır.
- ANGLE ile Vulkan üzerinden çizen (`-feature GuestAngle`) bir emulator `GLES:` satırı yazmaz: EGL'i ANGLE ise ve SurfaceFlinger'ı bir GPU olan bir Vulkan cihazıyla, gfxstream ardındaki host'unkiyle (`Goldfish GFXStream (Apple M1 Pro)`) birleştiriyorsa kabul edilir; SwiftShader'ınkiyle ya da llvmpipe'ınkiyle reddedilir. Nasıl çizdiğini söylemeyen, yani adb'nin ulaşamadığı ya da ikisi de olmayan bir emulator da reddedilir.
- `scripts/ci.sh`'ın ayarladığı gibi çalışır: çağıranın `APPDYNO_IOS_UDID_2` dışındaki bir `APPDYNO_` değişkeni reddedilir, çünkü kısaltılmış bir soak, kapatılmış bir yardımcı ya da daha az tekrarlanan bir ölçüm başarılı görünür; ama iPhone'da reddedilmez, çünkü iPhone çağıranın ekibiyle imzalanır ve çağıranın fixture'ını yükler.
- Simulator'da `APPDYNO_IOS_UDID_2` bu Mac'te `hub-switch`'in geçtiği ikinci bir simulator'ı belirtmelidir, yoksa tarama reddedilir.
- Bir Android cihazındaki her çalıştırma, SDK'nın `platform-tools` klasöründe de `PATH` üzerinde de adb yoksa ilk adımından önce biter.

### Ne yazar

Sonra çalıştırmayı `docs/reference/evidence/<version>.json` dosyasına yazar: commit'in tamamı, cihazın modeli ve OS'u, Xcode, macOS ve Node, her adımın çıkış kodu, her suite'in sayıları ve başarısızlıkları, soak'un oranı ve süresi, ve tek MCP sunucusunun çalıştırmasından (`mcp`) aynıları ile bütçelerinden kaçının yargılandığı ve kaçının aşıldığı, sunucunun ve ajanın ilk ve son üçte birdeki belleği, ve geride kaç şey bıraktığı; ikisinden birinin başarısızlığı `soak` adımınındır.

Hiçbir seri numarasını ve bu Mac'in hiçbir yolunu adlandırmaz.

Cihazın modeli ve OS'u ilk adımdan önce, cihaz yanıt verirken okunur ve çalıştırmanın kaydında saklanır; böylece sondan önce ölen bir cihaz yine olduğu gibi adlandırılır ve onun üzerindeki bir `--rerun` taramasını bulur.

Başka bir cihazın çalıştırması ona eklenir: aynı commit'te ya da aynı [ürünün](#cihazları-yeniden-çalıştıran-nedir) daha sonraki bir commit'inde. Aynı cihazın yeniden çalıştırması onun yerini alır, başka bir ürünün commit'indeki çalıştırma ise dosyayı baştan başlatır. Her çalıştırma üzerinde çalıştığı commit'i, dosya da bunların en eskisini adlandırır.

`node packages/appdyno/scripts/release-evidence.mjs show` onu bir sayfa olarak yazdırır.

### Cihazlardan önceki adımlar, commit başına bir kez

Cihazlardan önceki adımları commit başına bir kez çalıştırır: `.ci/runs` içinde onları çalıştıran son çalıştırma bu commit'te ya da o zamandan beri yalnızca belgeleri değişmiş olan daha önceki bir commit'te, commit edildiği haliyle ağaçta, her biri geçmiş olarak ve 7 gün içinde yapılmışsa, tarama onların hiçbirini çalıştırmaz ve kanıt o çalıştırmayı adımlarıyla birlikte adlandırır.

Bir çalıştırmanın kaydı commit'inin tamamını ve ağacının commit edildiği gibi olup olmadığını söyler; böylece iki taramadan önceki yalın bir `scripts/ci.sh` ikisine de yeter, hiç yoksa ilk taramanın kendi adımları ikincisine yeter.

Cihazlardan önceki kendi adımlarından biri başarısız olursa tarama orada, cihaz suite'lerinden önce, 1 çıkış koduyla durur: çalıştırmanın kaydı bunu `stopped` içinde söyler ve kanıta hiçbir şey yazılmaz, çünkü orada bir cihazın çalıştırması öncekinin yerini alır.

Cihazlardan önceki başarısız bir adım `--rerun` ile yeniden çalıştırılmaz. Yalın bir `scripts/ci.sh` aynı commit'te ya da o zamandan beri yalnızca belgeleri değişmiş olan daha sonraki bir commit'te geçtikten sonra, `node packages/appdyno/scripts/release-evidence.mjs regate` o çalıştırmayı kanıtta her taramanın kendi adımlarının yerine adlandırır.

### Başarısız olan bir suite, yeniden

Suite'lerini çalıştırmış bir tarama, yayımın denetimi onu reddedecek olsa da yazılır, bir `--rerun` onu düzeltebilsin diye. Kaydı başka bir commit'i ya da yolda değişmiş bir ağacı adlandıran bir tarama yazılmaz; öyle bir yeniden çalıştırma da yazılmaz.

Onunla birlikte `--rerun <suite>`, tek bir suite'i, taramanın suite'lerinden önce yerine koyduklarıyla birlikte tek başına çalıştırır ve sonucu, üzerinde çalıştığı commit'le birlikte taramanın kendi sonucunun yanına yazar. Şunları alır:

- o cihazın taramasında başarısız olan bir suite
- dosyası o zamandan beri değişen ya da o zamandan beri yazılan bir suite
- soak'u için `soak`

Bunu suite ve dosyasının her hali başına bir kez yapar; taramanın commit'inde ya da aynı ürünün daha sonraki bir commit'inde. `.ci/runs` içinde cihazlardan önceki adımların son çalıştırması o commit'in değilse, önce onları taramanın yaptığı gibi çalıştırır ve kanıt onları adlandırır: o sırada derlenmiş olan başka bir commit'inki olabilir.

### Lint, tipler ve birim testleri, GitHub'da bir kez

Bunlar bir sürümün Mac'te 16 dakikasını alıyordu, hem de GitHub'ın da çalıştırdığı bir commit'te. Bu yüzden, commit'inin kapılarını hiçbir çalıştırmanın geçmediği bir tarama önce `node packages/appdyno/scripts/release-evidence.mjs hosted <commit>` ile GitHub'a `ci.yml`'in tam o commit'teki en yeni çalıştırmasını sorar.

Onda `check (26)`, `viewer-self-test` ve `linux-unit` geçtiyse ya da çalıştırma hâlâ sürüyor ve üçünden hiçbiri kırmızı değilse, tarama `lint`, `typecheck` ve `unit` adımlarını ona bırakır ve çalıştırmayı adlandırır.

Böyle bir çalıştırma yoksa, üçünden biri başarısız olduysa, iptal edildiyse ya da atlandıysa veya GitHub yanıt vermiyorsa tarama onları kendisi çalıştırır. Bir pull request'in, bir fork'un ya da bir deneme dalının çalıştırması sorulmaz; kırmızı bir çalıştırmanın arkasındaki daha eski yeşil çalıştırma da alınmaz.

İki unit test, GitHub'ın paylaşılan Mac'lerinde bir süreyi daha gevşek yargılar: onları bu Mac `unit-mac` adımında kendisi, eskisi kadar sıkı çalıştırır. Öteki adımlar bu Mac'te kalır: `install`, `format`, `lint-native`, `agent`, `build` ve runner'ın çekirdeği.

Tarama biterken kanıt, çalıştırmanın numarasını ve geçen job'ları `hosted` altına yazar; o zamana kadar üçünü de geçmemiş bir çalıştırma, `node packages/appdyno/scripts/release-evidence.mjs hosted` onun ya da commit'in daha yeni bir çalıştırmasının geçtiğini bulana kadar reddedilir.

Bu yüzden sürümün dalını gönderin ve o çalıştırmayı taramadan önce başlatın: `gh workflow run ci.yml --ref <branch>`. İkisinden de önce `scripts/ci.sh --quick` çalıştırın, çünkü bir tarama bu arada GitHub'da başarısız olan bir job için durmaz.

### Aynı içerik, başka bir commit'te

Merge'leri olmadan yeniden yazılan bir geçmiş her dosyayı olduğu gibi, ama kendi commit'lerinde tutar; bunun için cihazların yeniden çalışması gerekmez. Bu yüzden her çalıştırma, her yeniden çalıştırma ve kapıların her çalıştırması commit'inin yanında `tree` değerini de adlandırır: o commit'in, bir çalıştırmadan sonra değişebilecek olanlar (`docs/`, `site/`, changelog'lar ve README'ler) dışındaki her dosyasının yolu, kipi ve içeriği üzerinden tek bir hash.

Tag'in commit'i de ondan önceki bir commit de olmayan bir commit, iki hash aynıysa onun yerini tutar: denetim, sonraki taramanın kapıları, yeniden çalıştırma ve öteki cihazın çalıştırması için aynı biçimde. O içerik tag'in commit'inin kendi çizgisinde daha geride duruyorsa, o zamandan beri neyin değiştiği, tag'inkinden önceki bir commit'te olduğu gibi oradan okunur.

Hash git'ten alınır; dosyadan yalnızca git'te o commit yoksa alınır, yeri değiştirilmiş bir commit'in hiç gönderilmediği GitHub'da olduğu gibi.

Bir kaynağın, testin, betiğin, workflow'un ya da lockfile'ın tek bir baytı başka bir hash verir; fazla, eksik ya da adı değişmiş bir dosya da öyle: o zaman cihazlar yeniden çalışır.

Bundan önceki, `tree` içermeyen kanıt yalnızca kendi commit çizgisinin yerini tutar.

## Cihazları yeniden çalıştıran nedir

Bir cihazın taraması ve soak'u bir ürünündür ve aynı ürünün daha sonraki her commit'inde geçerlidir.

Şu dosyalar ürünün parçası değildir:

- `docs/`, `site/`, changelog'lar ve README'ler, bir de `.github/`
- `packages/*/test/` içindeki birim testleri
- kanıtı değerlendirenler, `packages/appdyno/scripts/release-evidence*.mjs`
- tek tek her cihaz testi

Başka her dosya parçasıdır, birinin değişmesi kanıtı baştan başlatır. `scripts/`, lockfile ve yapılandırmalar, `docs/examples/`, `docs/images/social.png`, `soak.test.ts`, `soak-mcp.test.ts` ve cihaz testlerinin ortak dosyaları da buna girer.

### Değişen bir cihaz testi

Taramadan sonra değişen ya da yazılan bir cihaz testi, onu alan her cihazda `--rerun <suite>` ile tek başına çalıştırılır; denetim, o geçene kadar çalıştırmayı reddeder: bir testin düzeltilmesi bir testtir, bir tarama değil.

Dosyasının her hali için böyle bir çalıştırması vardır, başarısız bir suite'in tek yeniden çalıştırması olduğu gibi; meşgul makinenin ertelediği çalıştırma hiçbir şey ölçmemiştir ve sayılmaz.

Suite, dosyası değişmeden önce başarısız olduysa, tek başına çalıştırması başarısız olan çalıştırmadan daha çok test atlayamaz; yoksa bir kelimenin değişmesi, hiçbir şeyin yeniden çalıştırmadığı bir testi temize çıkarırdı.

### Cihazlardan önceki adımlar, yeni bir commit'te

Cihazlardan önceki adımlar, belgeler dışındaki her değişikliğe bağlı tutulur, çünkü `lint`, `typecheck` ve `unit` bu dosyaların hepsini okur: cihaz verilmeden `scripts/ci.sh --release-evidence` onları yeni commit'te, GitHub'ınkileri bir taramadaki gibi ona bırakarak çalıştırır, `node packages/appdyno/scripts/release-evidence.mjs regate` de o çalıştırmayı kanıtta adlandırır.

## Denetim ne ister

Hiçbir şey yayımlanmadan önce `node packages/appdyno/scripts/release-evidence.mjs check` bu sürümün kanıtını ister:

- bir simulator'ın ve bir Android emulator'ının taraması, her birinin aldığı her suite ile ve hiçbiri başarısız olmadan
- 1.7.0'dan başlayarak yeni bir ara sürüm için bir iPhone'un ve bir Android telefonun taraması; her biri kendi listesinin suite'leriyle, hiçbiri başarısız olmadan ve telefon bulunduğu gibi bırakılarak; bir yama sürümü onlarsız çıkar
- simulator'ın ve emulator'ın, kendisinin ya da daha önceki, 30 dakika ya da daha uzun ve %99 ya da daha yükseğe bağlı tutulan bir soak'u
- her birinde tek bir MCP sunucusunun, 20 dakika ya da daha uzun ve aynı %99'a bağlı tutulan bir çalışması; en az bir ölçütü değerlendirilmiş, hiçbiri aşılmamış ve geride bir şey bırakılmamış olarak
- cihazlardan önceki adımlar, her biri geçmiş: `install`, `format`, `lint`, `lint-native`, `typecheck`, `unit`, `agent`, `build`

`APPDYNO_SOAK_MCP_MINUTES` 0 olduğunda `soak` adımı geçer ve sunucunun çalışmasını bırakmaz; denetim o zaman onu bulamaz.

### Değerlendiremeyen ya da çalışmayan bir test

Çalışıp ölçtüğünü değerlendiremeyen bir test, meşgul bir Mac'te olduğu gibi, bunu `device-tests/helpers.ts` içindeki `notJudged` ile söyler ve suite'i başarısız olmuş gibi reddedilir; vitest onu, gate'inin çalıştırmadığı bir test gibi atlanmış sayar, o ise reddedilmez.

Hiçbir şey çalıştırmayan bir suite, meşgul bir host'ta ertelenen de, reddedilir; hiçbir sürüm cihazının açmadıkları dışında: `flutter` ve `fold`, bir simulator'da `clipboard.simulator`, Android'de ayrıca `mirror.window.android`.

### Kimin adımları sayılır

Cihazlardan önceki adımlar taramanın kendisinindir ya da adlandırdığı çalıştırmanındır. O çalıştırma şunlardan biri doğruysa reddedilir:

- ne tag'lenen commit'e ne de o zamandan beri yalnızca `docs/`, `site/`, changelog'lar ve README'lerde değişiklik olan daha önceki bir commit'e ait
- ağacında commit edilmemiş bir değişiklik var
- 7 günden eski

`lint`, `typecheck` ve `unit` bunun yerine [GitHub'ınki](#lint-tipler-ve-birim-testleri-githubda-bir-kez) olabilir.

### Yeniden çalıştırma

Başarısız olan bir suite ya da bir soak, tek yeniden çalıştırması sonradan geçtiyse geçer; bir suite'in yeniden çalıştırması, taramasında geçen ve başarısız olan test sayısı kadar test geçmiş olmalıdır, çünkü orada atlanan bir test başarı değildir: iki sonuç da dosyada ve sayfadadır, ve bir suite'in ikinci bir yeniden çalıştırması reddedilir.

Dosyası taramasından sonra değişen bir suite, dosyanın şimdiki haliyle tek başına çalıştırılmasıyla geçer.

### Ne kadar eski, hangi commit'in

Hepsi denetimin kendisinin çalıştığı andan önceki 7 gün içinde çalıştırılmıştır; ölçü commit'in tarihi değil, saattir: tag, iki çalıştırmadan eskisinin ardından 7 gün içinde push edilir, ve bundan sonra yeniden çalıştırılan bir sürüm job'ı, cihazlar yeniden çalıştırılana kadar reddedilir.

Her çalıştırma ve her yeniden çalıştırma kendi commit'ine göre böyle tutulur: tag'lenen commit'te ya da aynı ürünün daha önceki bir commit'inde yapılmıştır; bu yüzden iki tarama böyle iki ayrı commit'e ait olabilir, örneğin ilkinin kanıtı ikincisi çalışmadan önce commit edildiğinde.

`docs/` içinden, bir cihaz suite'inin okuduğu şey kod sayılır: `docs/examples/` ve `docs/images/social.png`.

Sürüm onu `release-evidence.md` olarak ekler.

## Bir tag ne yapar

Bir tag yayımlar, başka hiçbir şey yayımlamaz. `.github/workflows/release.yml`, `v1.2.3` üzerinde şu sırayla çalışır:

1. Kapı, içinde simulator smoke'u ve Android smoke'u olan `ci.yml`. Commit'i bunlardan birinde başarısız olan bir tag hiçbir şey yayımlamaz.
2. Tag'in `packages/appdyno/package.json` içindeki sürüm olduğuna, [denetimlerle](#checks-jobı-neye-bakar) de önceki sürüme uyduğuna bakılır.
3. Ajan ve paket derlenir; simulator runner'ı, sha256'sı pakette adı geçerek `scripts/build-runner.mjs` ile, [örnek uygulama](#örnek-uygulama) `scripts/build-samples.mjs` ile, pencerenin görüntüleyicisi ve metin tarayıcısı `scripts/build-helpers.mjs` ile derlenir.
4. Masaüstü eklentisi derlenip çalıştırılır, Mac uygulaması derlenir. Paketin programları için Apple'ın taraması beklenir.
5. Sürüm notları, geri alınamayan her şeyden önce yazılır.
6. Disk imajı ve masaüstü eklentisi birer derleme provenance'ı alır.
7. `npm publish --provenance --access public`.
8. GitHub sürümü yapılır, sonra cask [Homebrew tap'ine](#homebrew-tapi), sürüm de [MCP kayıt defterine](#mcp-kayıt-defteri) gider.

Sonraki bir adım başarısız olduktan sonra yeniden çalıştırılan bir çalışma sürümü npm'de bulur ve GitHub sürümüne geçer.

Sürümde disk imajı, masaüstü eklentisi, simulator runner'ının zip'i, Android ve simulator için örnek uygulama, cask, appcast, `SHA256SUMS` ve iki smoke'un özetleri, `device-summary.md` ile `device-summary-android.md` vardır. Simulator'ın özeti smoke'un son denemesinindir.

Disk imajı iki kez eklenir, ikincisi `Appdyno-arm64.dmg` adıyla; böylece `releases/latest/download/Appdyno-arm64.dmg` her zaman en yenisini indirir.

Actions sekmesinden elle çalıştırılan `release.yml` bir provadır: kapı, imzalanıp noter onayından geçmiş Mac uygulaması ve masaüstü eklentisi, açıp bakmak için çalışmayla birlikte 3 gün tutulur; hiçbir şey yayımlanmaz ve hiçbir şey için provenance kaydedilmez.

### main'in çalıştırması kapının yerine geçer

Tag, `main`'in zaten çalıştırdığı bir commit'e konur; bu yüzden `passed` job'ı önce `node packages/appdyno/scripts/hosted-run.mjs main` ile GitHub'a main'in tam o commit'teki en yeni çalıştırmasını sorar. O çalıştırma başarıyla bittiyse, `ci.yml`'in her job'ı adıyla geçtiyse ve iki smoke'un artifact'leri hâlâ duruyorsa kapı atlanır ve sürüme o çalıştırmanın özetleri eklenir.

Böyle bir çalıştırma yoksa, hâlâ sürüyorsa, başarısız olduysa, iptal edildiyse, bir job'ı atlandıysa ya da GitHub yanıt vermiyorsa kapı çalışır; 1.6.1'de bu 51 dakika sürdü: bu yüzden tag'i `main` yeşile döndükten sonra gönderin.

Bir pull request'in, bir fork'un, bir deneme dalının ya da başka bir commit'in çalıştırması neyi geçmiş olursa olsun alınmaz; en yeni çalıştırma kırmızıysa daha eski bir geçiş de alınmaz.

`publish` yalnızca kapı geçtiyse ya da bulunan bir çalıştırma için atlandıysa çalışır.

### Homebrew tap'i

Sürüm herkese açık olunca `tap` job'ı onun cask'ını Homebrew tap'ine, [fatihcimen/homebrew-appdyno](https://github.com/fatihcimen/homebrew-appdyno) deposuna koyar; `brew install --cask fatihcimen/appdyno/appdyno` oradan kurar.

`appdyno.rb` ve `SHA256SUMS` dosyalarını sürümden alır ve `scripts/homebrew-tap.sh`, sha256'sı `SHA256SUMS`'ın adlandırdığı olmayan bir cask'ı reddeder. Cask'ı `Casks/appdyno.rb` olarak yazar, tag'in commit'inin yazarı adına `appdyno <version>` olarak commit eder ve tap'in deploy key'iyle push eder; bu anahtar yalnızca bu job'a ve yalnızca bir tag'de verilir.

O cask'ı zaten tutan bir tap olduğu gibi bırakılır, böylece push'u başarısız olduğunda job tek başına yeniden çalıştırılabilir.

Bir prova cask'ı kendi çalışmasından alır, onu aynı şekilde kendi `SHA256SUMS`'ına bağlı tutar ve bir tag'in ne yazacağını yazdırır; hiçbir şey push edilmez.

### MCP kayıt defteri

Tap'in yanında `registry` job'ı sürümü resmî MCP kayıt defterine `scripts/mcp-registry.sh` ile yazar: npm paketi sunana kadar bekler, bu 1.6.1'de 8 dakika sürdü, ve `server.json`'ı bir token'la değil, GitHub'ın çalışmaya verdiği kimlikle, deponun kendisi olarak yayımlar.

Kayıt defterinde zaten bulunan bir sürüm olduğu gibi bırakılır, böylece job tek başına yeniden çalıştırılabilir. Bir prova bir tag'in ne yayımlayacağını yazdırır. Bu daha önce elle yapılıyordu ve 1.6.1 atlanmıştı.

### checks job'ı neye bakar

Kapının yanında `checks` job'ı, bir Linux runner'ında deponun geçmişiyle, tag'in commit'ini ondan önceki sürüme bağlı tutar.

`node packages/appdyno/scripts/catalog-diff.mjs`, [Araçlar](tools.tr.md#her-araç) sayfasındaki her aracın tablosunu bu sürümün altındaki en yeni sürüm tag'indekiyle karşılaştırır.

Bir araç, bir girdi ya da bir girdinin aldığı bir değer ekleyen bir yama sürümü hiçbir şey yayımlamaz; bunlardan birini çıkaran ya da bir girdiyi zorunlu kılan, major olmayan bir sürüm de.

Bir prova bulduğunu söyler ve devam eder.

Sürüm notları, changelog'un `## <version> - YYYY-MM-DD` başlığı altındaki bölümüdür ve onları `node packages/appdyno/scripts/release-notes.mjs` yazar; iki dilin changelog'unda da bu başlık tarihiyle bulunmalıdır. Başlığında tarih olmayan bir sürümün tag'i hiçbir şey yayımlamaz, bir prova da bunu söyler ve devam eder.

## Bir sürüm neye bağlıdır

- Depo herkese açıktır. npm, paket herkese açık olsa bile özel bir depodan provenance üretmez ve `appdyno update` provenance'ı olmayan bir sürümü reddeder.
- `packages/appdyno/package.json` içindeki `repository` onunla, büyük-küçük harf dahil, eşleşir. npm bunu yayımlarken denetler, `update` de her sürümü o adrese bağlı tutar, bu yüzden başka yerde derlenmiş bir sürüm reddedilir.
- npm yayımlamayı paketin [güvenilir yayımcısı](#bir-kez-yapılan-ayarlar) olarak `release.yml`'den kabul eder, başka hiçbir yoldan değil: workflow'da token yoktur. npm 11.5.1 ya da daha yenisi gerekir; yayımlama job'ı bunu Node 26'sının npm'inde denetler.
- Tap'in yazabilen bir [deploy key'i](#bir-kez-yapılan-ayarlar) vardır; özel yarısı deponun `HOMEBREW_TAP_DEPLOY_KEY` secret'ıdır.

### Bir kez yapılan ayarlar

**Güvenilir yayımcı.** npmjs.com'da paketi elinde tutan kişi `appdyno` paketinin Settings sayfasını açar ve Trusted Publisher altında GitHub Actions'ı seçer: kullanıcı `fatihcimen`, depo `appdyno`, workflow dosyası `release.yml`, environment boş. npm bunların hiçbirini kaydederken denetlemez, bu yüzden yanlış bir harf ancak bir sonraki yayımlamada görünür. Sürümler 1.3.0'dan beri bu yolla çıkar. Paketin yayımlama erişimi ayrıca iki adımlı doğrulama isteyecek ve token'ları reddedecek şekilde ayarlanabilir.

**Tap'in anahtar çifti.** Açık yarısı, `fatihcimen/homebrew-appdyno` deposunun Settings, Deploy keys bölümündeki yazma izinli bir deploy key'idir. Tap'ten başka hiçbir yere yazamaz ve `release.yml` özel yarısını yalnızca bir tag'de tap'i checkout eden adıma verir.

## Bir sürümün dosyalarını doğrulamak

`SHA256SUMS` bir sürümün diğer her dosyasını SHA-256'sıyla adlandırır, GitHub da disk imajı ve masaüstü eklentisi için, her birini derleyen workflow çalışmasını söyleyen bir derleme provenance'ı tutar. Bir sürümün dosyaları, hangilerini aldıysanız, tek bir klasördeyken:

```sh
shasum -a 256 --ignore-missing -c SHA256SUMS
gh attestation verify appdyno-<version>.mcpb --repo fatihcimen/appdyno
```

## Paketin programları

`node scripts/build-helpers.mjs`, `pnpm build`'den sonra ve paketi paketleyen her şeyden önce, pencerenin görüntüleyicisini ve metin tarayıcısını Apple silicon ve Intel için tek dosyada, `packages/appdyno/agents/mac` içine derler ve görüntüleyiciyi ikisinde de birer kez başlatır. Yanlarındaki `prebuilt.json` her birinin hangi kaynaklardan derlendiğini söyler: kaynakları başka olan bir paket, bir checkout gibi, ilk kullanımda kendisininkini derler. Pakete yaklaşık 2 MB eklerler. Bir sürümde imzalanıp Apple'a gönderilirler; `--accepted`, bir şey yayımlanmadan önce taramanın bitmesini bekler.

Bir tag'den önce, klasöründe pnpm olmayan bir node'dan, `node scripts/check-package.mjs` tarball'ı boş bir ev klasörüne kurar ve taşıdığı programların yanlarındaki kaynaklardan derlendiğini doğrular. Workflow'un dışında kalır, çünkü yolunda bir JDK olan yerde çalışmayı reddeder.

## Örnek uygulama

`node scripts/build-samples.mjs`, `pnpm build`'den sonra ve paketi paketleyen her şeyden önce, `appdyno demo`'nun kurduğu [mağazayı](../examples/shop/README.tr.md) simulator ve Android için derler. İkisini `packages/appdyno/agents/samples` içine, her birinin sha256'sını söyleyen `samples.json`'ın yanına koyar. Pakete yaklaşık 0,2 MB eklerler.

npm paketi ve masaüstü eklentisi ikisini de taşır. Mac uygulaması Android için olanı taşır, `demo` orada simulator'ınkini sürümden indirir: Apple'ın taraması bir uygulamadaki her programda Developer ID imzası ister, simulator için derlenmiş olanda ise bu imza yoktur.

`node scripts/build-mcpb.mjs` masaüstü eklentisini, `.app-build/appdyno-<version>.mcpb` dosyasını üretir: `npm pack`'in ürettiği paket, paketlenen sunucunun listelediği araçlarla `packages/appdyno/mcpb/manifest.json` ve 512 px boyutunda Mac uygulamasının simgesi, manifest dosyasını doğrulayan `mcpb pack` ile paketlenir. `node scripts/check-mcpb.mjs` onu açar ve sunucusunu manifest dosyasının kendi komutuyla, boş bir ev klasöründe, kurulum formu boşken ve doluyken stdio üzerinden çalıştırır; `tools/list` yanıtının manifest dosyasındaki araçlarla aynı olmasını şart koşar. Dosya imzalı değildir: nerede derlendiğini derleme provenance'ı söyler.

`scripts/check-update.mjs`, `update`'i ve doğrulamasını gerçekten, geçici bir klasörde, herkese açık paketlerle, bu makinede hiçbir şeyi değiştirmeden çalıştırır: provenance'ı olan bir sürüm, olmayan bir sürüm, yalnızca bağımlılığında olan bir sürüm, kurcalanmış bir registry ve npm ile pnpm altında başarısız bir kurulum. Ağ ve npm 11.12 ya da üstü gerektirir.

### Mac uygulaması

`scripts/build-app.mjs`, `.app-build` içinde `Appdyno.app`'i, disk imajını ve bir cask'i yapar ve her parçanın ne kadar yer kapladığını yazdırır. Secret olmadan, `build-helpers.mjs` gibi `scripts/signing.mjs` ile, ad hoc imzalar. Şunlar, deponun aynı adlı secret'ları olarak, gerisini açar:

| secret                                                                      | ne yapar                                                                                            |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `APPDYNO_CERTIFICATE`, `APPDYNO_CERTIFICATE_PASSWORD`                       | sürümün anahtar zinciri için bir Developer ID Application sertifikası, base64 bir `.p12`            |
| `APPDYNO_SIGN_IDENTITY`                                                     | o kimliğin adı, `build-app.mjs`'in aldığı tek kimlik: hardened runtime ile imzalar                  |
| `APPDYNO_NOTARY_APPLE_ID`, `APPDYNO_NOTARY_PASSWORD`, `APPDYNO_NOTARY_TEAM` | uygulamayı ve disk imajını noter onayından geçirir ve staple eder, böylece çift tıklama onları açar |
| `APPDYNO_UPDATE_KEY`                                                        | bir Ed25519 özel anahtarı, PEM: appcast'i imzalar, açık yarısı uygulamaya girer                     |

`release.yml` onu `--release` ile çalıştırır; bu, imzası ya da noter onayı eksik olan her build'i reddeder: bir sürümdeki disk imajı çift tıklamayla açılır. Bir Mac'ten noter onayı almak için `xcrun notarytool store-credentials` parolayı anahtar zincirinde ve süreç listesinin dışında tutar, `APPDYNO_NOTARY_PROFILE` da onun sakladığı profilin adını verir.

#### Disk imajının penceresi

Disk imajına çift tıklamak kendine ait bir pencere açar: `scripts/dmg-art.mjs`'in çizdiği arka planı, uygulama ve Applications onun koyduğu yerlerde, ve birimin üzerinde uygulamanın simgesi.

Finder uygulamanın adındaki `.app` uzantısını kendiliğinden gizler; tüm dosya adı uzantılarını gösterecek şekilde ayarlanmışsa gösterir ve hiçbir imaj bunu geçersiz kılamaz.

Bunu, imajın `.DS_Store`'unda, Finder ve AppleScript olmadan dmgbuild yazar; böylece başında kimsenin olmadığı bir runner da aynısını derler. `uvx` onu kendi wheel'inden ve ihtiyaç duyduğu iki paketinkilerden, her biri PyPI'nin yayımladığı özete bağlı olarak çalıştırır, `build-dmg.mjs` de imaj imzalanmadan önce içinde ne olduğunu denetler. uv `.mise.toml`'dadır, `release.yml` de aynı sürümü, özetine bağlı olarak, `setup-uv` ile alır.

#### Hardened runtime

Her binary onunla imzalanır ve yalnızca biri bir entitlement taşır: Node'da `com.apple.security.cs.allow-jit` vardır, çünkü V8 çalıştırdığı kodu kendisi yazar. Başka hiçbir şeyin buna ihtiyacı yoktur.

Developer ID ile imzalanmış ve noter onayından geçmemiş bir build macOS 27'de, bir simulator'da çalıştırıldı: Node'un JIT'i, WebAssembly ve bir worker; CoreSimulator'ı dosya yolundan yükleyen görüntüleyici (Apple imzaladığı için kütüphane doğrulaması buna izin verir); `TextScan`; yardımcılarıyla birlikte Ayarlar'ı MCP üzerinden yöneten sunucu; ve alt süreç olarak `adb`.

Başka birinin imzaladığı bir kütüphaneyi yüklemek `disable-library-validation` gerektirirdi.

#### Güncelleme anahtarı

`openssl genpkey -algorithm ed25519` bir güncelleme anahtarı yapar. Onu saklayın: bir uygulama yalnızca derlendiği anahtarla imzalanmış sürümleri doğrulayabilir, bu yüzden anahtarı kaybetmek insanların uygulamayı elle yeniden kurması demektir. Bir kimlik yalnızca bu değişkenlerden alınır, asla makinede aranıp bulunmaz.

#### Uygulamayla bir yabancı gibi karşılaşmak

`scripts/check-app.mjs` uygulamayla bir yabancının karşılaştığı gibi karşılaşır: temiz bir ev klasörü ve Node'u ya da geliştirici araçları olmayan bir PATH; burada olası her aracın yerinde, kendisine ulaşılıp ulaşılmadığını bildiren sahte bir kopya durur. adb'yi indirir, hub'ı açar, gerçek bir disk imajından günceller, kurcalanmış olanı reddeder ve uygulamayı taşır. `--android <serial>` o cihazda, kareleri kaydedilen bir pencere ekler, `--iphone <udid>` de aynısını bir iPhone'da yapar. `--keep`, oluşturduğu geçici klasörü, içindeki temiz ev klasörünü ve oraya kurduklarını bırakır ve yerini yazdırır. Ağ gerektirir ve pencereler geride kalır.
