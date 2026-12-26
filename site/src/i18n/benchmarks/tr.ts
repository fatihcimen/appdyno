import type { BenchWords } from './en.ts';

/** The benchmarks page's words in Turkish, key for key with `en.ts`. */
export const tr: BenchWords = {
  title: 'Ölçümler: appdyno her cihazda ne kadar hızlı yanıt veriyor',
  crumb: 'Ölçümler',
  description:
    'Dört tür cihazda her çağrının süresi, depolarının derlediği gibi ölçülen açık kaynak uygulamalar ve uzun oturumlar; her biri tarihiyle.',
  heading: 'Ölçümler',
  sub: 'Bir simulator’ın ekranını okumak {read} sürer. Bir dokunuş {tap} sürer; bunun çoğu uygulamanızın durulmasını beklemektir.',
  speed: { title: 'Bir çağrı ne kadar sürer' },
  apps: { title: 'Gerçek uygulamalarda ölçtük', link: 'Performans ölçümü' },
  run: {
    sub: 'Çubuklar gerçek süreyle ilerler. Bir cihaz seçip izleyin.',
    go: 'Gerçek hızında çalıştır',
    device: 'Cihaz',
  },
  method: 'Nasıl çalıştırıldı',
  table: 'Aynı süreler, tablo olarak',
  long: 'Yarım saat süren oturumlarda ne oldu',
};
