import type { BenchWords } from './en.ts';

/** The benchmarks page's words in Turkish, key for key with `en.ts`. */
export const tr: BenchWords = {
  title: 'Ölçümler: appdyno her cihazda ne kadar hızlı yanıt veriyor',
  crumb: 'Ölçümler',
  description:
    'Dört tür cihazda her çağrının süresi, depolarının derlediği gibi ölçülen açık kaynak uygulamalar ve uzun oturumlar; her biri tarihiyle.',
  heading: 'Ölçümler',
  sub: 'Ne çalıştırıldı, neyde ve ne zaman. Sayılar README’nin kendi sayılarıdır; bu site her derlendiğinde yeniden okunur.',
  speed: { title: 'Bir çağrı ne kadar sürer' },
  apps: { title: 'Gerçek uygulamalar, ölçülmüş', link: 'Performansı ölçmek' },
  run: {
    sub: 'Her çağrı gerçek uzunluğunda. Bir cihaz seçin, sonra çalışmalarını izleyin.',
    go: 'Gerçek hızında çalıştır',
    device: 'Cihaz',
  },
  method: 'Nasıl çalıştırıldı',
};
