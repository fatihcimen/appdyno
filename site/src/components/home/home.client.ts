/**
 * The hero's recording: it plays where motion is welcome, over the still of its last moment, and a button stops it.
 * An animated picture cannot pause, so stopping shows the still again: the crash the run ends on.
 */
const run = document.querySelector<HTMLImageElement>('img[data-recording]');
const toggle = document.querySelector<HTMLButtonElement>('[data-toggle]');
const watch = document.querySelector<HTMLAnchorElement>('[data-watch]');
// the verdict the run comes to: shown over its last moment, not over a run still on its way there
const stamp = document.querySelector<HTMLElement>('[data-stamp]');
const still = matchMedia('(prefers-reduced-motion: reduce)');

if (run && toggle) {
  const poster = { src: run.src, srcset: run.srcset };
  let loaded: Promise<void> | undefined;
  const load = () =>
    (loaded ??= new Promise((done, fail) => {
      const next = new Image();
      next.onload = () => done();
      next.onerror = fail;
      next.src = run.dataset['recording'] ?? '';
    }));

  let playing = false;
  const show = (now: boolean) => {
    playing = now;
    toggle.textContent = (now ? toggle.dataset['pause'] : toggle.dataset['play']) ?? '';
  };
  const play = async () => {
    show(true);
    try {
      await load();
    } catch {
      show(false);
      return;
    }
    if (!playing) return;
    if (stamp) stamp.hidden = true;
    run.srcset = '';
    run.src = run.dataset['recording'] ?? poster.src;
  };
  const stop = () => {
    show(false);
    if (stamp) stamp.hidden = false;
    run.srcset = poster.srcset;
    run.src = poster.src;
  };

  toggle.hidden = false;
  toggle.addEventListener('click', () => (playing ? stop() : void play()));
  watch?.addEventListener('click', () => void play());

  // it starts by itself only where nothing asked for stillness or for less data, on a screen wide enough to read it,
  // once the page is in and the picture in view: elsewhere the button plays it
  const start = () => {
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (still.matches || saving || innerWidth < 900) return;
    new IntersectionObserver((seen, observer) => {
      if (!seen.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void play();
    }).observe(run);
  };
  if (document.readyState === 'complete') start();
  else addEventListener('load', start, { once: true });
  still.addEventListener('change', () => {
    if (still.matches) stop();
  });
}
