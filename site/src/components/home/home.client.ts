import { WATCH } from '../mascot/signals.ts';
import { printed } from './printed.ts';

/**
 * The recorded run: a still until a button plays it, and the still again when the button stops it, as an animated
 * picture cannot pause. Nothing of it is fetched before.
 */
const run = document.querySelector<HTMLImageElement>('img[data-recording]');
const toggle = document.querySelector<HTMLButtonElement>('[data-toggle]');
let play: (() => void) | undefined;

if (run && toggle) {
  const still = run.src;
  let playing = false;
  const show = (on: boolean) => {
    playing = on;
    run.src = on ? (run.dataset['recording'] ?? still) : still;
    toggle.textContent = (on ? toggle.dataset['stop'] : toggle.dataset['start']) ?? '';
  };
  toggle.hidden = false;
  toggle.addEventListener('click', () => show(!playing));
  play = () => {
    if (!playing) show(true);
  };
}

/**
 * A visitor who broke the app and asks to watch an agent find the bug comes to a receipt that prints as they arrive,
 * and beside it, where there is a beside, to the recording already running.
 */
const receipt = document.querySelector<HTMLElement>('[data-receipt]');
const moves = matchMedia('(prefers-reduced-motion: no-preference)');
const beside = matchMedia('(min-width: 1081px)');
let done: ReturnType<typeof setTimeout> | undefined;
document.addEventListener(WATCH, () => {
  if (!receipt || !moves.matches) return;
  clearTimeout(done);
  receipt.classList.remove('prints');
  const papers = [...receipt.children].map((paper) => [
    ...paper.querySelectorAll<HTMLElement>('[data-line]'),
  ]);
  const { at, end } = printed(
    papers.map((lines) => lines.map((l) => Number(l.dataset['line']) || 0)),
  );
  papers.forEach((lines, i) => {
    const paper = receipt.children[i];
    if (paper instanceof HTMLElement) paper.style.setProperty('--at', `${at[i]?.[0] ?? 0}ms`);
    lines.forEach((line, j) => line.style.setProperty('--at', `${at[i]?.[j] ?? 0}ms`));
  });
  receipt.classList.add('prints');
  // the paper keeps no animation once it is printed, so that nothing of it can stay hidden
  done = setTimeout(() => receipt.classList.remove('prints'), end);
  if (beside.matches) play?.();
});
