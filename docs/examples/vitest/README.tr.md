# Vitest: bir mobil uygulamayı TypeScript ile test etmek

[English](README.md)

Bir uygulamanın cihaz testlerini, ekibinizin öteki testlerini yazdığı gibi yazın.

Bir uygulamanın testleri, bir ekibin öteki testlerini yazdığı gibi, [Vitest](https://vitest.dev) 5 ile yazılmış: bir fixture cihazı her dosya için bir kez açar ve sonunda bırakır, bir dosya uygulamayı [`appdyno/device`](../../reference/library.tr.md#cihazın-kendisi) ile sürer, bir başkası `.flow` dosyalarını [`runTests`](../../reference/library.tr.md#test-çalıştırmaları) ile çalıştırır. Testler bir okumanın verdiğine `expect` uygular; bir matcher kütüphanesi yoktur. [CI ve sürümler](../../reference/ci.tr.md) sayfasındaki simulator smoke'u bu klasörü her pull request'te, appdyno'yu kurmuş bir projede olduğu gibi çalıştırır.

## Çalıştırın

Testler, cihaz suite'lerinin kullandığı `dev.appdyno.fixture` uygulamasını sürer. Kendi uygulamanız için `APP`'i, testlerin aradığı sözleri ve flow'u değiştirin. Bu klasörün bir kopyasında:

```sh
npm install
APPDYNO_DEVICE=<serial> npm test
```

Başka cihazlar da bağlı olabileceği için `APPDYNO_DEVICE` cihazı `appdyno devices`'ın listelediği seri numarasıyla adlandırır. `runTests`'in yazdıkları, yani kaydı, sayfası ve her başarısızlığın bıraktıkları, testlerin yanındaki `appdyno-artifacts` klasörüne gider.

## Yapılandırma

Bir seferde bir dosya: ikinci bir dosya da cihazı açar ve `DEVICE_CLAIMED` ile reddedilirdi. Bir dosyanın ilk testi fixture'ını da bekler; bir cihazın ajanının ilk başlatılması yavaş bir makinede bir dakika ya da daha uzun, iOS runner'ı orada derleniyorsa daha da uzun sürebilir; bu yüzden her teste üç dakika verilir.

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // one device: one file at a time, as a second would find it held
    fileParallelism: false,
    // a file's first test waits for its fixture too, and a device's agent can take minutes to start the first time
    testTimeout: 180_000,
  },
});
```

## Fixture

`device`, onu alan her dosya için bir kez kurulur ve son testinden sonra bırakılır; böylece ajan bir kez başlar. Bir emulator'da ya da simulator'da önce uygulamanın verisi silinir, böylece her dosya uygulamanın ilk açılışından başlar; bir telefon `clearData`'yı reddeder.

```ts
import { openDevice } from 'appdyno/device';
import { test as base } from 'vitest';

/** The app the tests drive. */
export const APP = 'dev.appdyno.fixture';

/** The device they drive it on, by the serial `appdyno devices` lists: named, as others may be attached. */
export function serial() {
  const named = process.env.APPDYNO_DEVICE;
  if (!named) throw new Error('APPDYNO_DEVICE names the device, by a serial appdyno devices lists');
  return named;
}

/**
 * `device`: opened once for a file and let go at its end. On an emulator or a simulator the app's data is cleared
 * first, so that each file begins from the app's first start.
 */
export const test = base.extend('device', { scope: 'file' }, async ({}, { onCleanup }) => {
  const device = await openDevice(serial(), { app: APP });
  onCleanup(() => device.close());
  if (device.virtual) await device.clearData(APP);
  await device.launch(APP);
  return device;
});
```

## Cihaz üzerinden testler

Bir test `device`'ı argüman olarak alır. Bir dokunuş önce nişan alır: `aim`, henüz gelmekte olan bir öğe için 1,5 saniyeye kadar bekler; nereye dokunulacağını ve onu bulduğu okuma olan `on`'u verir. `before: form.on`, o okumadan beri öne başka bir pencere geldiyse dokunuşu hiçbir şey göndermeden `STALE` ile reddeder.

```ts
import { expect } from 'vitest';
import { test } from './fixtures.js';

test('lists its screens on the first', async ({ device }) => {
  const { elements } = await device.screen();
  expect(elements.map((e) => e.label)).toContain('Form');
});

test('sends what was typed into the form', async ({ device }) => {
  const form = await device.aim({ text: 'Form' });
  await device.tap(form.point, { before: form.on });
  const name = await device.aim({ id: 'name_input' });
  await device.typeText('Ada Lovelace', { at: name.point, replace: true });
  const send = await device.aim({ id: 'submit' });
  await device.tap(send.point, { before: send.on });
  const result = await device.aim({ id: 'result' });
  expect(result.element.label).toBe('Sent: Ada Lovelace');
});
```

## runTests ile flow'lar

`runTests` klasörü `appdyno test`'in yaptığı gibi çalıştırır ve çalıştırmanın kaydıyla cevap verir. Geçmeyen bir durum, onu tek başına çalıştıran komut olan `rerun`'ı taşır; assertion onu yazdırır.

```ts
import { join } from 'node:path';
import { runTests } from 'appdyno';
import { expect, test } from 'vitest';
import { serial } from './fixtures.js';

test('the flows pass', async () => {
  const run = await runTests({
    files: [join(import.meta.dirname, 'flows')],
    devices: [serial()],
    artifacts: join(import.meta.dirname, 'appdyno-artifacts'),
  });
  // each that did not pass, with the command that runs it alone
  const failed = run.cases.filter((c) => c.outcome !== 'passed');
  expect(failed.map((c) => `${c.label}: ${c.rerun}`)).toEqual([]);
  expect(run.verdict).toBe('PASS');
});
```

[`flows/form.flow`](flows/form.flow):

```text
# The form again, as a flow: what flows.test.ts runs
app dev.appdyno.fixture

stop
launch
tap text="Form"
type "Grace Hopper" id=name_input replace
tap id=submit
assert id=result check=text equals="Sent: Grace Hopper"
```

## CI'da

`node scripts/sim-smoke.mjs` bu klasörü kendine ait bir projeye kopyalar, deponun build ettiği paketi npm'in kurduğu düzende içine koyar ve onu, kendi durumlarından sonra kendi simulator'ında, durumların çalıştığı iOS runner'ıyla çalıştırır; yayımlanmış bir paket kendi runner'ını indirir. Sayıları smoke'un `device-summary.md` dosyasındadır; başarısız olan ya da çalışmayan bir testi job'ı başarısız kılar.
