# Bir ekranı kayıtlı bir resimle ya da tasarımıyla karşılaştırma

[English](compare-a-screen.md)

Bir ekran siz kaydettiğinizden beri değiştiyse denetimi başarısız kılın ya da bir Figma frame'inden nerede ayrıldığını görün.

## Kayıtlı bir resimle

Ekranı açın ve bir kez kaydedin:

```sh
appdyno check-screen visual_baseline --name login
```

Resim `appdyno-baselines/login.png` dosyasına yazılır. Onu projenizle birlikte commit edin. Bundan sonra karşılaştırın:

```sh
appdyno check-screen visual --name login
```

Piksellerin yüzde 0,1'inden fazlası farklıysa `CHECK_FAILED` ile başarısız olur. `--tolerance` başka bir yüzde verir. Renk kanallarından biri 16'dan fazla farklıysa piksel sayılır.

Başarısızlıkta kayıtlı resmin yanında iki dosya durur: farklı olanın kırmızıyla gösterildiği `login.diff.png` ve ekranın o anki hali olan `login.actual.png`. Değişiklik bilerek yapıldıysa resmi yeniden kaydedin.

Durum çubuğu her zaman dışarıda bırakılır. Saat ya da reklam gibi kendiliğinden değişenleri `masks` ile dışarıda bırakın: bir kutu ya da metni, kimliği veya rolüyle bir öğe.

```json
{ "check": "visual", "name": "login", "masks": [{ "id": "clock" }] }
```

Kayıtlı bir resim tek bir ekran boyutu için geçerlidir. Başka bir cihazda ya da cihaz döndürülmüşken denetim başarısız olur ve nedenini söyler.

Bir flow'da bu adım [`visual`](../reference/flow-files.tr.md#resimler) adımıdır.

## Bir tasarımla

Frame'i Figma'dan bir dosya olarak kaydedin ve onu verin:

```sh
appdyno check-screen design --design login.json
```

Dosya, Figma'nın nodes API'sinin JSON'ı ya da `get_metadata` aracının XML'idir. İçinde birden çok frame varsa `--node`, `1:2` gibi kimliğiyle birini seçer.

Yanıtın her satırı bir farktır:

```text
Design "Login" 393×852 on iPhone 17 393×852 (×1, moved 0, +6 pt by 3 texts alike): 4 of 4 matched; 1 differ, 0 missing, 0 extra.
≠ "Sign in" button: 8 pt lower, 10 pt taller. Certain. node 1:4, ref e2
```

| işaret | ne söyler                                   |
| ------ | ------------------------------------------- |
| `≠`    | yer, boyut ya da renk farklı                |
| `−`    | tasarımdaki bir metin ekranda yok           |
| `+`    | adı olan bir öğe ekranda var, tasarımda yok |

`Certain` ölçülmüştür. `Likely` yeriyle eşlenmiştir ya da rengi piksellerden okunmuştur. `Needs a person` kararını size bırakır. Yanıtın sonu, ekranın vermediği yazı boyutları gibi karşılaştıramadıklarını söyler.

Frame önce ekranın genişliğine ölçeklenir; böylece bir telefon için çizilmiş tasarım başka bir telefonla karşılaştırılabilir. Durum çubuğu, ana ekran göstergesi, klavye ve `masks`'ın adlandırdıkları dışarıda bırakılır.

`--dir` ile üç dosya saklar:

- `overlay.png`: ekran; her farkın ekrandaki ve tasarımdaki yeri çizilmiş olarak
- `onion.png`: frame'in resmi, ekranın üstüne yarı saydam yerleştirilmiş olarak
- `diff.json`: her fark, kutularıyla

### Frame'in bağlantısıyla

Bir kez bir Figma token'ı kaydedin; `--design` artık frame'in bağlantısını da alır:

```sh
appdyno figma token
```

Token'ı göstermeden sorar ve yalnızca oturum Anahtar Zinciri'nde saklar. Figma › Settings › Security'de `file_content:read` ve `file_metadata:read` ile bir tane oluşturun. Mac uygulamasından yorum yazmak istiyorsanız `file_comments:write` da ekleyin. Bir token en çok 90 gün geçerlidir.

`appdyno figma status` bir token'ın kayıtlı olup olmadığını ve Figma'nın son yanıtını söyler. Okunan bir frame saklanır; `appdyno figma forget --cache` saklananları siler.

| Figma'nın dediği     | yapılacak                                                                             |
| -------------------- | ------------------------------------------------------------------------------------- |
| token reddedildi     | yenisini oluşturup kaydedin                                                           |
| hız sınırına takıldı | yanıtın söylediği kadar bekleyin ya da bir dosya verin: dosyanın böyle bir sınırı yok |

Token yalnızca Figma'ya gider; hiçbir yanıtta, logda, raporda ya da dosyada yer almaz.

### Mac uygulamasında

Bir cihazın Denetçi › Ekran › Tasarım bölümü aynı biçimde karşılaştırır ve farkları cihazın üstüne çizer. **Figma'da Yorum Yap…** sizin yazdığınız bir yorumu gönderir. Hiçbir araç yorum gönderemez. Bkz. [Tasarım](../reference/inspector.tr.md#tasarım).

## Bir tasarımın erişilebilirliği

Frame'i, kimse onu yapmaya başlamadan değerlendirin:

```json
{ "check": "accessibility", "design": "signup.json" }
```

```text
WCAG 2.2 AA, design frame "Sign up" 393×852 pt: 1 failed, 0 for a person; 2 of 55 criteria tested, 53 not. Not a conformance result.
F 1w4t 1.4.3 certain 2.6791:1 #9E9E9E on #FFFFFF node 1:3 "We never share your email"
also: platform 1 (under 44 pt: node 1:6)
not tested: 1.1.1 1.2.* 1.3.* 1.4.1-2,4-5,10-13 2.1.* 2.2.* 2.3.1 2.4.* 2.5.1-4,7 3.1.* 3.2.* 3.3.* 4.1.*
```

Her metnin kontrastını, bir de adı kontrol olduğunu söyleyen her katmanın boyutunu ve aralığını değerlendirir: `Button`, `Icon button`, `Link`, `Tab`, `Switch`, `Checkbox`, `Radio`, `Chip` ya da `Slider`.

Bir frame'in söyleyemedikleri geçti olarak değil, sınanmadı olarak listelenir: ekran okuyucunun okuduğu ad, bir alanın etiketi, bir simgenin kontrastı, kesilen bir metin. Bir gradyanın ya da resmin üstündeki metin ölçülmedi olarak sayılır.

`settings`, `baseline` ve `dir` bir ekrana aittir ve `design` ile reddedilir. [Erişilebilirlik denetimi](../reference/accessibility.tr.md) bir bulgunun satırını açıklar.
