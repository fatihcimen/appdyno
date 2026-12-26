/**
 * The recorded run: a still until a button plays it, and the still again when the button stops it, as an animated
 * picture cannot pause. Nothing of it is fetched before.
 */
const run = document.querySelector<HTMLImageElement>('img[data-recording]');
const toggle = document.querySelector<HTMLButtonElement>('[data-toggle]');

if (run && toggle) {
  const still = run.src;
  let playing = false;
  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    playing = !playing;
    run.src = playing ? (run.dataset['recording'] ?? still) : still;
    toggle.textContent = (playing ? toggle.dataset['pause'] : toggle.dataset['play']) ?? '';
  });
}
