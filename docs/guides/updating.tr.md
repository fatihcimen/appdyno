# appdyno'yu güncellemek: uygulama, komut satırı ve istemcileriniz

[English](updating.md)

Hangi sürümü kullandığınızı ve yenisinin ne olduğunu görün, sonra ona geçin.

```sh
appdyno update --check     # kurulu sürüm, son sürüm, ne olacağı; hiçbir şeyi değiştirmez
appdyno update             # son sürümü doğrular, sonra ona geçer
```

Ardından istemcinizi yeniden başlatın: çalışan bir MCP sunucusu, istemcisi onu yeniden başlatana kadar eski kodla devam eder. Android ajanı ve iOS runner bir sonraki bağlantıda kendiliğinden değişir.

Mac uygulaması kendini günceller: Appdyno menüsünde Güncellemeleri Denetle.

Yeni bir alt sürüme geçmek flow'larınızda ya da CI'ınızda bir değişiklik isteyebilir: [1.8](upgrade-1.8.tr.md), [1.5](upgrade-1.5.tr.md), [1.4](upgrade-1.4.tr.md), [1.3](upgrade-1.3.tr.md).

## Nasıl kurduğunuza göre ne yapar

| neyle kuruldu              | `appdyno update`                                                         |
| -------------------------- | ------------------------------------------------------------------------ |
| `npm install -g`           | npm ile, aynı prefix içinde, doğruladığı kopyadan yükseltir              |
| `pnpm add -g`              | pnpm ile, tam o sürüme yükseltir                                         |
| Mac uygulaması             | uygulamayı değiştirir                                                    |
| başka bir paket yöneticisi | reddeder: o yöneticiyle yükseltin                                        |
| tek seferlik `npx`         | reddeder: bkz. [npx çalıştıran bir istemci](#npx-çalıştıran-bir-istemci) |
| kaynak kod                 | reddeder: `git pull`, ardından `pnpm install && pnpm build`              |
| başka bir şey              | reddeder: kuran araçla yükseltin ya da `npm install -g` ile kurun        |

Bunlardan hangisinin sizde olduğunu, sürümü ve klasörüyle birlikte `appdyno doctor` gösterir. Başarısız bir kurulum eski sürümü çalışır halde bırakır. `update` hiçbir zaman daha eski bir sürüme ya da bir ön sürüme geçmez.

## npx çalıştıran bir istemci

`npx -y appdyno mcp` her açılışta npm'e sorar ve son sürüme, doğrulamadan, kendiliğinden geçer. Ne zaman değişeceğine siz karar vermek isterseniz:

```sh
npm install -g appdyno
```

npx artık o kurulumu çalıştırır ve onu yalnızca `appdyno update` değiştirir.

## Ne doğrulanır

Denetimden önce Mac'inizde hiçbir şey değişmez ve denetimi atlayan bir seçenek yoktur.

- npm: tam sürüm, betiklerinin hiçbiri çalıştırılmadan geçici bir klasöre konur ve `npm audit signatures` onu orada denetler. npm'in o sürümün kendisi için, appdyno'nun kendi deposundan derlendiğini söyleyen bir provenance attestation doğrulamış olması gerekir.
- Mac uygulaması: yalnızca, appdyno'nun güncelleme anahtarıyla imzalı küçük bir dosyanın gösterdiğini indirir. Disk imajının hash'ini ve boyutunu, kod imzasını, imzacıyı ve sürümü denetler; iki kopyayı ancak bundan sonra değiştirir.

Bunlardan biri başarısız olursa sürümünüz yerinde kalır ve yanıt nedenini söyler.

`npm audit signatures` için npm 11.12 ya da üstü gerekir; appdyno'yu pnpm kurmuş olsa bile. Node 22 daha eski bir npm ile gelir: önce `npm install -g npm@latest` çalıştırın.

pnpm'e tam sürüm ve npm'in kendi registry'si (`npm config get registry`) söylenir, bu yüzden pnpm'in ayarlarındaki bir mirror'a sorulmaz. pnpm sürümü kendisi yeniden indirir.

## Güncellemeyi ne arar

Komut satırı ve MCP sunucusu kendiliğinden aramaz, çünkü arama bir ağ çağrısıdır. Mac uygulaması açıldığında, sonra günde bir kez arar. Yalnızca imzalı dosyayı okur ve sizden hiçbir şey göndermez. Disk imajından çalışan bir kopyayı güncelleyemez; güncelleme anahtarı olmadan yapılmış bir build ise güncellemeyi reddeder.
