import type { BenchWords } from './en.ts';

/** The benchmarks page's words in Turkish, key for key with `en.ts`. */
export const tr: BenchWords = {
  title: 'Ölçümler: appdyno her cihazda ne kadar hızlı yanıt veriyor',
  crumb: 'Ölçümler',
  description:
    'Dört tür cihazda her çağrının süresi, depolarının derlediği gibi ölçülen açık kaynak uygulamalar ve uzun oturumlar; her biri tarihiyle.',
  heading: 'Ölçümler',
  sub: 'Buradaki her sayı, bu sitenin her derlemesinde README’den okunur; neyde ve ne zaman çalıştırıldığıyla birlikte. Hiçbiri bir karşılaştırma değildir.',
  speed: {
    title: 'Bir çağrı ne kadar hızlı yanıt verir',
    link: 'Her çağrı ve süresinin nereye gittiği',
  },
  apps: { title: 'Gerçek uygulamalar, ölçülmüş', link: 'Performansı ölçmek' },
  method: 'Nasıl çalıştırıldı',
};
